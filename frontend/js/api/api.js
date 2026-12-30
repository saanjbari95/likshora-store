/* =========================================================
   LIKSHORA — Base API Client Abstraction
   Timeout, offline handling, GET caching, in-flight deduplication,
   duplicate-submit protection, safe retry & idempotency headers
   ========================================================= */

window.APIClient = (function () {
  const getCache = new Map();
  const inFlightGet = new Map();
  const inFlightMut = new Map();
  const CACHE_TTL_MS = 60000; // 60s fresh cache for public catalog/content
  const STALE_TTL_MS = 300000; // 5m stale fallback on offline/network error
  const DEFAULT_TIMEOUT_MS = 15000;
  let isHandling401 = false;

  function getBaseURL() {
    const configBase = window.RV_CONFIG && window.RV_CONFIG.API_BASE_URL ? window.RV_CONFIG.API_BASE_URL : "";
    return configBase.replace(/\/+$/, "") + "/api/v1";
  }

  function getAuthHeader() {
    const tokenKey = (window.RV_CONFIG && window.RV_CONFIG.STORAGE_KEYS && window.RV_CONFIG.STORAGE_KEYS.TOKEN) || "rv_access_token";
    let token = null;
    try {
      const raw = localStorage.getItem(tokenKey);
      if (raw) token = JSON.parse(raw);
    } catch (e) {
      token = localStorage.getItem(tokenKey);
    }
    return token ? { "Authorization": `Bearer ${token}` } : {};
  }

  function cloneData(obj) {
    if (obj === null || typeof obj !== "object") return obj;
    try {
      if (typeof structuredClone === "function") return structuredClone(obj);
    } catch (e) {}
    try {
      return JSON.parse(JSON.stringify(obj));
    } catch (e) {
      return obj;
    }
  }

  function createResponse(success, data, error = null, status = 200, meta = null) {
    const res = {
      success: !!success,
      data: data !== undefined ? data : null,
      error: error,
      status: status,
      timestamp: new Date().toISOString()
    };
    if (meta) res.meta = meta;
    return res;
  }

  function isCatalogMutation(endpoint) {
    const e = String(endpoint || "").toLowerCase();
    return e.includes("/products") || e.includes("/categories") || e.includes("/content") || e.includes("/banners") || e.includes("/admin");
  }

  function handle401Once() {
    if (isHandling401) return;
    isHandling401 = true;
    console.warn("APIClient: 401 Unauthorized encountered.");
    if (window.Toast) {
      window.Toast.show("Your session has expired. Please log in again to continue.", "error", 3500);
    }
    setTimeout(() => {
      isHandling401 = false;
      if (!window.location.pathname.includes("login")) {
        const p = window.location.pathname.replace(/\\/g, "/");
        const loginUrl = (p.indexOf("/admin/pages/") !== -1 || p.indexOf("/pages/") !== -1)
          ? "../../pages/auth/login.html?session_expired=true"
          : (p.indexOf("/admin/") !== -1 ? "../pages/auth/login.html?session_expired=true" : "pages/auth/login.html?session_expired=true");
        window.location.href = loginUrl;
      }
    }, 2200);
  }

  function createIdempotencyKey() {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    return "lk_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 10);
  }

  async function request(endpoint, options = {}) {
    const url = getBaseURL() + (endpoint.startsWith("/") ? endpoint : "/" + endpoint);
    const method = (options.method || "GET").toUpperCase();
    const timeoutMs = typeof options.timeout === "number" ? options.timeout : DEFAULT_TIMEOUT_MS;
    const isPrivate = Object.keys(getAuthHeader()).length > 0 && !/\/(products|categories|content|banners)(\?|$|\/)/.test(endpoint);

    // Offline guard
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      if (method === "GET" && !options.noCache) {
        const stale = getCache.get(url);
        if (stale && (Date.now() - stale.timestamp < STALE_TTL_MS)) {
          return cloneData(stale.data);
        }
      }
      return createResponse(false, null, "You appear to be offline. Please check your internet connection and try again.", 0, { offline: true });
    }

    // Cache lookup & in-flight deduplication for safe public GET requests
    if (method === "GET" && !options.noCache && !isPrivate) {
      const cached = getCache.get(url);
      if (cached && (Date.now() - cached.timestamp < CACHE_TTL_MS)) {
        return cloneData(cached.data);
      }
      if (inFlightGet.has(url)) {
        const shared = await inFlightGet.get(url);
        return cloneData(shared);
      }
    }

    // Duplicate mutation protection for identical in-flight POST/PUT/PATCH/DELETE calls
    const mutKey = method !== "GET" ? `${method}:${url}:${typeof options.body === "string" ? options.body : ""}` : null;
    if (mutKey && !options.allowDuplicate && inFlightMut.has(mutKey)) {
      const sharedMut = await inFlightMut.get(mutKey);
      return cloneData(sharedMut);
    }

    const headers = Object.assign(
      {
        "Content-Type": "application/json",
        "Accept": "application/json"
      },
      getAuthHeader(),
      options.headers || {}
    );

    if (options.idempotencyKey) {
      headers["Idempotency-Key"] = options.idempotencyKey;
      headers["X-Idempotency-Key"] = options.idempotencyKey;
    }

    const controller = new AbortController();
    const externalSignal = options.signal;
    if (externalSignal) {
      if (externalSignal.aborted) {
        return createResponse(false, null, "Request cancelled.", 0, { aborted: true });
      }
      externalSignal.addEventListener("abort", () => controller.abort(), { once: true });
    }
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    const config = Object.assign({}, options, { headers, signal: controller.signal });
    delete config.timeout;
    delete config.noCache;
    delete config.allowDuplicate;
    delete config.idempotencyKey;
    delete config.retries;
    delete config.skipCacheInvalidation;

    const executeFetch = async (attempt) => {
      try {
        const res = await fetch(url, config);
        let resData = null;
        const contentType = res.headers.get("content-type") || "";
        if (contentType.includes("application/json")) {
          resData = await res.json();
        } else {
          const text = await res.text();
          resData = { message: text };
        }

        if (!res.ok) {
          const normalizeFn = window.normalizeAuthError || (window.Helpers && window.Helpers.normalizeError);
          const rawErr = (resData && (resData.error !== undefined ? resData.error : resData.message)) || resData;
          let errMsg = res.status >= 500
            ? "Our server is temporarily busy. Please try again in a moment."
            : (normalizeFn ? normalizeFn(rawErr, `Request failed with status ${res.status}`) : `Request failed with status ${res.status}`);

          if (res.status === 401) {
            handle401Once();
          }

          // Safe retry ONLY for idempotent GET requests on transient 502/503/504
          if (method === "GET" && (res.status === 502 || res.status === 503 || res.status === 504) && attempt < (options.retries || 1)) {
            await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
            return executeFetch(attempt + 1);
          }

          console.error(`[APIClient] ${method} ${endpoint} failed (${res.status}):`, resData);
          return createResponse(false, resData, errMsg, res.status);
        }

        let finalRes;
        if (resData && typeof resData === "object" && "success" in resData) {
          const normalizeFn = window.normalizeAuthError || (window.Helpers && window.Helpers.normalizeError);
          const normErr = resData.error ? (normalizeFn ? normalizeFn(resData.error) : resData.error) : null;
          finalRes = createResponse(resData.success, resData.data !== undefined ? resData.data : resData, normErr, res.status);
          if (resData.pagination) finalRes.pagination = resData.pagination;
        } else {
          finalRes = createResponse(true, resData, null, res.status);
        }

        // Only cache public non-private GET responses
        if (method === "GET" && finalRes.success && !isPrivate) {
          getCache.set(url, { timestamp: Date.now(), data: finalRes });
        }

        return finalRes;
      } catch (err) {
        if (err && err.name === "AbortError") {
          const abortedByUser = externalSignal && externalSignal.aborted;
          return createResponse(
            false,
            null,
            abortedByUser ? "Request cancelled." : "The request timed out. Please check your connection and try again.",
            abortedByUser ? 0 : 408,
            { aborted: !!abortedByUser, timeout: !abortedByUser }
          );
        }
        // Serve stale public cache if available on transient failure
        if (method === "GET" && !isPrivate && !options.noCache) {
          const stale = getCache.get(url);
          if (stale && (Date.now() - stale.timestamp < STALE_TTL_MS)) {
            console.warn(`[APIClient] Serving stale cache for ${endpoint} due to network error.`);
            return cloneData(stale.data);
          }
        }
        console.error("[APIClient] Network Error:", err);
        const userMsg = "Unable to reach the server right now. Please check your connection and try again.";
        return createResponse(false, null, userMsg, 0, { networkError: true });
      }
    };

    const fetchPromise = executeFetch(0).finally(() => {
      clearTimeout(timer);
      if (method === "GET") inFlightGet.delete(url);
      if (mutKey) inFlightMut.delete(mutKey);
    });

    if (method === "GET" && !options.noCache && !isPrivate) {
      inFlightGet.set(url, fetchPromise);
    } else if (mutKey && !options.allowDuplicate) {
      inFlightMut.set(mutKey, fetchPromise);
    }

    const result = await fetchPromise;
    return cloneData(result);
  }

  function invalidateCache(prefix) {
    if (!prefix) {
      getCache.clear();
      return;
    }
    const target = String(prefix).toLowerCase();
    for (const key of getCache.keys()) {
      if (key.toLowerCase().includes(target)) getCache.delete(key);
    }
  }

  return {
    getBaseURL: getBaseURL,
    response: createResponse,
    request: request,
    clearCache: invalidateCache,
    createIdempotencyKey: createIdempotencyKey,
    get: function (endpoint, params = {}, options = {}) {
      let queryString = "";
      if (params && Object.keys(params).length > 0) {
        const queryParts = [];
        for (const key in params) {
          if (params[key] !== undefined && params[key] !== null && params[key] !== "") {
            queryParts.push(`${encodeURIComponent(key)}=${encodeURIComponent(params[key])}`);
          }
        }
        if (queryParts.length > 0) {
          queryString = "?" + queryParts.join("&");
        }
      }
      return request(endpoint + queryString, Object.assign({ method: "GET" }, options));
    },
    post: function (endpoint, body = {}, options = {}) {
      if (!options.skipCacheInvalidation && isCatalogMutation(endpoint)) invalidateCache();
      return request(endpoint, Object.assign({ method: "POST", body: JSON.stringify(body) }, options));
    },
    put: function (endpoint, body = {}, options = {}) {
      if (!options.skipCacheInvalidation && isCatalogMutation(endpoint)) invalidateCache();
      return request(endpoint, Object.assign({ method: "PUT", body: JSON.stringify(body) }, options));
    },
    patch: function (endpoint, body = {}, options = {}) {
      if (!options.skipCacheInvalidation && isCatalogMutation(endpoint)) invalidateCache();
      return request(endpoint, Object.assign({ method: "PATCH", body: JSON.stringify(body) }, options));
    },
    delete: function (endpoint, body = null, options = {}) {
      if (!options.skipCacheInvalidation && isCatalogMutation(endpoint)) invalidateCache();
      const reqOptions = Object.assign({ method: "DELETE" }, options);
      if (body) reqOptions.body = JSON.stringify(body);
      return request(endpoint, reqOptions);
    }
  };
})();
