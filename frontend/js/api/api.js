/* =========================================================
   LIKSHORA — Base API Client Abstraction
   Standard response wrapper & simulated async fetch helper
   Designed for seamless future backend/Flask/Supabase integration
   ========================================================= */

window.APIClient = (function () {
  const getCache = new Map();
  const inFlightRequests = new Map();
  const CACHE_TTL_MS = 60000; // 60s cache for catalog/content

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

  function createResponse(success, data, error = null, status = 200) {
    return {
      success: !!success,
      data: data !== undefined ? data : null,
      error: error,
      status: status,
      timestamp: new Date().toISOString()
    };
  }

  async function request(endpoint, options = {}) {
    const url = getBaseURL() + (endpoint.startsWith("/") ? endpoint : "/" + endpoint);
    const method = (options.method || "GET").toUpperCase();

    // Cache lookup for GET requests
    if (method === "GET" && !options.noCache) {
      const cached = getCache.get(url);
      if (cached && (Date.now() - cached.timestamp < CACHE_TTL_MS)) {
        return JSON.parse(JSON.stringify(cached.data));
      }
      if (inFlightRequests.has(url)) {
        return inFlightRequests.get(url);
      }
    }

    const headers = Object.assign(
      {
        "Content-Type": "application/json",
        "Accept": "application/json"
      },
      getAuthHeader(),
      options.headers || {}
    );

    const config = Object.assign({}, options, { headers });

    const fetchPromise = (async () => {
      try {
        const res = await fetch(url, config);
        let resData = null;
        const contentType = res.headers.get("content-type");
        if (contentType && contentType.includes("application/json")) {
          resData = await res.json();
        } else {
          const text = await res.text();
          resData = { message: text };
        }

        if (!res.ok) {
          const normalizeFn = window.normalizeAuthError || (window.Helpers && window.Helpers.normalizeError);
          const rawErr = (resData && (resData.error !== undefined ? resData.error : resData.message)) || resData;
          const errMsg = normalizeFn ? normalizeFn(rawErr, `Request failed with status ${res.status}`) : `Request failed with status ${res.status}`;
          if (res.status === 401) {
            console.warn("APIClient: 401 Unauthorized encountered.");
            if (window.Toast) {
              window.Toast.show("Your session has securely expired. Please log in again to continue.", "error");
            } else {
              alert("Your session has securely expired. Please log in again to continue.");
            }
            setTimeout(() => {
              if (!window.location.pathname.includes("login")) {
                if (window.location.pathname.includes("/admin")) {
                  window.location.href = "/admin/pages/login.html?session_expired=true";
                } else {
                  window.location.href = "/pages/auth/login.html?session_expired=true";
                }
              }
            }, 2500);
          }
          return createResponse(false, resData, errMsg, res.status);
        }

        let finalRes;
        if (resData && typeof resData === "object" && "success" in resData) {
          const normalizeFn = window.normalizeAuthError || (window.Helpers && window.Helpers.normalizeError);
          const normErr = resData.error ? (normalizeFn ? normalizeFn(resData.error) : resData.error) : null;
          finalRes = createResponse(resData.success, resData.data !== undefined ? resData.data : resData, normErr, res.status);
        } else {
          finalRes = createResponse(true, resData, null, res.status);
        }

        // Cache successful GET responses for catalog and content
        if (method === "GET" && finalRes.success) {
          getCache.set(url, { timestamp: Date.now(), data: finalRes });
        }

        return finalRes;
      } catch (err) {
        console.error("APIClient Network Error:", err);
        const isConnError = err && err.message && (err.message.includes("Failed to fetch") || err.message.includes("NetworkError"));
        const userMsg = isConnError
          ? `Unable to connect to backend server at ${getBaseURL()}. Please ensure the Flask server is running.`
          : (err.message || "Network connection failed");
        return createResponse(false, null, userMsg, 500);
      } finally {
        inFlightRequests.delete(url);
      }
    })();

    if (method === "GET" && !options.noCache) {
      inFlightRequests.set(url, fetchPromise);
    }

    return fetchPromise;
  }

  function invalidateCache() {
    getCache.clear();
  }

  return {
    getBaseURL: getBaseURL,
    response: createResponse,
    request: request,
    clearCache: invalidateCache,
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
      invalidateCache();
      return request(endpoint, Object.assign({ method: "POST", body: JSON.stringify(body) }, options));
    },
    put: function (endpoint, body = {}, options = {}) {
      invalidateCache();
      return request(endpoint, Object.assign({ method: "PUT", body: JSON.stringify(body) }, options));
    },
    patch: function (endpoint, body = {}, options = {}) {
      invalidateCache();
      return request(endpoint, Object.assign({ method: "PATCH", body: JSON.stringify(body) }, options));
    },
    delete: function (endpoint, body = null, options = {}) {
      invalidateCache();
      const reqOptions = Object.assign({ method: "DELETE" }, options);
      if (body) reqOptions.body = JSON.stringify(body);
      return request(endpoint, reqOptions);
    }
  };
})();

