/* =========================================================
   LIKSHORA — Shared Admin Session Guard, Logout & Mobile Nav
   Authoritative server-side role verification via GET /api/v1/auth/me
   No separate admin login form — uses unified customer login page
   ========================================================= */

(function () {
  const ADMIN_SESSION_KEY = "rv_admin_session";
  const USER_KEY = "rv_current_user";
  const TOKEN_KEY = "rv_access_token";

  function resolveFromFrontend(relPath) {
    const p = window.location.pathname.replace(/\\/g, "/");
    if (p.indexOf("/admin/pages/") !== -1 || p.indexOf("/pages/") !== -1) {
      return "../../" + relPath;
    }
    if (p.indexOf("/admin/") !== -1) {
      return "../" + relPath;
    }
    return relPath;
  }

  const LOGIN_PAGE_URL = resolveFromFrontend("pages/auth/login.html");
  const HOME_PAGE_URL = resolveFromFrontend("index.html");

  function readTokenSafely() {
    let raw = null;
    try {
      raw = localStorage.getItem(TOKEN_KEY);
    } catch (e) {
      return null;
    }
    if (!raw || raw === "null" || raw === "undefined") return null;
    try {
      const parsed = JSON.parse(raw);
      return typeof parsed === "string" && parsed.trim() ? parsed.trim() : raw.trim();
    } catch (e) {
      return raw.trim();
    }
  }

  function clearSession(clearCustomer) {
    try {
      localStorage.removeItem(ADMIN_SESSION_KEY);
      if (clearCustomer) {
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(USER_KEY);
        localStorage.removeItem("rv_refresh_token");
      }
    } catch (e) {}
  }

  function getBaseURL() {
    const raw = (window.RV_CONFIG && window.RV_CONFIG.API_BASE_URL)
      ? window.RV_CONFIG.API_BASE_URL
      : "https://likshora-store.onrender.com";
    return raw.replace(/\/+$/, "");
  }

  function applyAdminIdentity(user) {
    const nameEl = document.getElementById("adminHeaderName");
    const avatarEl = document.getElementById("adminHeaderAvatar");
    const displayName = (user && user.name) ? user.name : "Admin";
    if (nameEl) nameEl.textContent = displayName;
    if (avatarEl) {
      avatarEl.textContent = (window.Formatters && window.Formatters.getInitials)
        ? window.Formatters.getInitials(displayName)
        : displayName.slice(0, 2).toUpperCase();
    }
  }

  async function verifyAdminSession() {
    const path = window.location.pathname;
    if (!path.includes("/admin")) return;

    const token = readTokenSafely();
    if (!token) {
      clearSession(false);
      window.location.replace(LOGIN_PAGE_URL);
      return;
    }

    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = controller ? setTimeout(function () { controller.abort(); }, 12000) : null;
    try {
      const response = await fetch(getBaseURL() + "/api/v1/auth/me", {
        method: "GET",
        headers: {
          "Authorization": "Bearer " + token,
          "Accept": "application/json"
        },
        cache: "no-store",
        signal: controller ? controller.signal : undefined
      });

      if (response.status === 401 || response.status === 403) {
        clearSession(true);
        window.location.replace(LOGIN_PAGE_URL + "?session_expired=true");
        return;
      }

      if (!response.ok) {
        // Transient server error — keep current check strict if user is not known admin
        return;
      }

      const contentType = response.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) return;

      const resData = await response.json();
      const user = (resData && resData.data && resData.data.user)
        ? resData.data.user
        : (resData && resData.data ? resData.data : null);

      const role = user && user.role ? String(user.role).toLowerCase() : "";
      if (!user || role !== "admin") {
        // Authenticated customer tried to access an admin URL -> deny & redirect
        clearSession(false);
        if (window.Toast && window.Toast.show) {
          window.Toast.show("Access denied: Administrator privileges required.", "error");
        }
        window.location.replace(HOME_PAGE_URL);
        return;
      }

      // Sync verified admin identity from backend response
      const adminSession = {
        adminId: user.id,
        name: user.name,
        email: user.email,
        role: "admin",
        verifiedAt: new Date().toISOString()
      };
      try {
        localStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify(adminSession));
        localStorage.setItem(USER_KEY, JSON.stringify(user));
      } catch (e) {}

      applyAdminIdentity(user);
    } catch (err) {
      console.error("Admin Guard verification error:", err);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  function initAdminLogout() {
    document.querySelectorAll(".admin-logout-trigger").forEach(function (btn) {
      if (btn.dataset.lkLogoutBound) return;
      btn.dataset.lkLogoutBound = "1";
      btn.addEventListener("click", async function (e) {
        e.preventDefault();
        const token = readTokenSafely();
        if (token) {
          const outCtrl = typeof AbortController !== "undefined" ? new AbortController() : null;
          const outTimer = outCtrl ? setTimeout(function () { outCtrl.abort(); }, 6000) : null;
          try {
            await fetch(getBaseURL() + "/api/v1/auth/logout", {
              method: "POST",
              headers: {
                "Authorization": "Bearer " + token,
                "Accept": "application/json"
              },
              signal: outCtrl ? outCtrl.signal : undefined
            });
          } catch (err) {
            // Proceed with local session destruction even if server call fails
          } finally {
            if (outTimer) clearTimeout(outTimer);
          }
        }
        clearSession(true);
        if (window.Toast && window.Toast.show) {
          window.Toast.show("Signed out successfully.", "success");
        }
        setTimeout(function () {
          window.location.replace(LOGIN_PAGE_URL);
        }, 300);
      });
    });
  }

  function initAdminMobileNavigation() {
    const sidebar = document.querySelector(".admin-sidebar");
    if (!sidebar) return;

    let overlay = document.querySelector(".admin-sidebar-overlay");
    if (!overlay) {
      overlay = document.createElement("div");
      overlay.className = "admin-sidebar-overlay";
      overlay.id = "adminSidebarOverlay";
      document.body.appendChild(overlay);
    }

    const headerLeft = document.querySelector(".admin-header-left");
    let toggleBtn = headerLeft ? headerLeft.querySelector(".admin-menu-toggle") : document.getElementById("adminMenuToggle");
    if (headerLeft && !toggleBtn) {
      toggleBtn = document.createElement("button");
      toggleBtn.type = "button";
      toggleBtn.className = "admin-menu-toggle";
      toggleBtn.id = "adminMenuToggle";
      toggleBtn.setAttribute("aria-label", "Toggle Admin Navigation");
      toggleBtn.innerHTML = "<span></span><span></span><span></span>";
      headerLeft.insertBefore(toggleBtn, headerLeft.firstChild);
    }

    if (toggleBtn && !toggleBtn.dataset.lkNavBound) {
      toggleBtn.dataset.lkNavBound = "1";
      toggleBtn.setAttribute("aria-expanded", "false");
      toggleBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        const isOpen = sidebar.classList.toggle("open");
        overlay.classList.toggle("open", isOpen);
        toggleBtn.classList.toggle("open", isOpen);
        toggleBtn.setAttribute("aria-expanded", isOpen ? "true" : "false");
      });
    }

    if (!overlay.dataset.lkNavBound) {
      overlay.dataset.lkNavBound = "1";
      overlay.addEventListener("click", function () {
        sidebar.classList.remove("open");
        overlay.classList.remove("open");
        if (toggleBtn) {
          toggleBtn.classList.remove("open");
          toggleBtn.setAttribute("aria-expanded", "false");
        }
      });
    }

    sidebar.querySelectorAll(".admin-nav-menu a, .admin-logout-trigger").forEach(function (link) {
      if (link.dataset.lkNavBound) return;
      link.dataset.lkNavBound = "1";
      link.addEventListener("click", function () {
        sidebar.classList.remove("open");
        overlay.classList.remove("open");
        if (toggleBtn) {
          toggleBtn.classList.remove("open");
          toggleBtn.setAttribute("aria-expanded", "false");
        }
      });
    });
  }

  window.AdminGuard = {
    readTokenSafely: readTokenSafely,
    clearSession: clearSession,
    LOGIN_PAGE_URL: LOGIN_PAGE_URL
  };

  document.addEventListener("DOMContentLoaded", function () {
    verifyAdminSession();
    initAdminLogout();
    initAdminMobileNavigation();
  });

  // Re-verify session if user returns via browser Back button (bfcache restore)
  if (typeof window.addEventListener === "function") {
    window.addEventListener("pageshow", function (event) {
      if (event.persisted) {
        verifyAdminSession();
      }
    });
  }
})();
