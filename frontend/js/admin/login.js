/* =========================================================
   LIKSHORA — Admin Login & Session Controller
   Credential checking, protected route guard & session termination
   ========================================================= */

(function () {
  const ADMIN_ACCOUNT_KEY = "rv_admin_account";
  const ADMIN_SESSION_KEY = "rv_admin_session";

  async function checkAdminSession() {
    const session = window.StorageUtils ? window.StorageUtils.readJSON(ADMIN_SESSION_KEY, null) : null;
    const token = window.StorageUtils ? window.StorageUtils.readJSON("rv_access_token", null) : null;
    const path = window.location.pathname;

    const baseUrl = (window.RV_CONFIG && window.RV_CONFIG.API_BASE_URL ? window.RV_CONFIG.API_BASE_URL : "https://likshora-store.onrender.com").replace(/\/+$/, "");

    // Secure all routes containing /admin, blocking unauthenticated access unconditionally
    if (path.includes("/admin") && !path.includes("login")) {
      if (!session || !token) {
        window.location.replace("/admin/pages/login.html");
        return;
      }

      try {
        const response = await fetch(baseUrl + "/api/v1/auth/me", {
          headers: { "Authorization": "Bearer " + token, "Accept": "application/json" }
        });

        if (!response.ok) {
          // Token invalid or expired, force logout
          if (window.StorageUtils) {
            window.StorageUtils.writeJSON(ADMIN_SESSION_KEY, null);
            window.StorageUtils.writeJSON("rv_access_token", null);
          }
          window.location.replace("/admin/pages/login.html");
          return;
        }

        const contentType = response.headers.get("content-type");
        if (contentType && contentType.includes("application/json")) {
          const resData = await response.json();
          if (resData.data && resData.data.role !== "admin") {
            // Role is not admin, deny access
            if (window.StorageUtils) {
              window.StorageUtils.writeJSON(ADMIN_SESSION_KEY, null);
              window.StorageUtils.writeJSON("rv_access_token", null);
            }
            window.location.replace("/admin/pages/login.html");
            return;
          }
        }
      } catch (err) {
        console.error("Auth Guard Error:", err);
      }
    } else if (path.includes("/admin/pages/login")) {
      // If user hits login page and IS authenticated, send to dashboard
      if (session && token) {
        try {
          const response = await fetch(baseUrl + "/api/v1/auth/me", {
            headers: { "Authorization": "Bearer " + token, "Accept": "application/json" }
          });
          if (response.ok) {
            const contentType = response.headers.get("content-type");
            if (contentType && contentType.includes("application/json")) {
              const resData = await response.json();
              if (resData.data && resData.data.role === "admin") {
                window.location.replace("/admin/pages/dashboard.html");
              }
            }
          }
        } catch (e) { }
      }
    }
  }

  function initAdminLogin() {
    const loginForm = document.getElementById("adminLoginForm");
    if (!loginForm) return;

    loginForm.addEventListener("submit", async function (e) {
      e.preventDefault();

      const identity = document.getElementById("adminIdentity").value.trim();
      const pwd = document.getElementById("adminPassword").value;

      if (!identity || !pwd) {
        if (window.Toast) window.Toast.show("Please enter both Admin ID/Email and password.");
        return;
      }

      const baseUrl = (window.RV_CONFIG && window.RV_CONFIG.API_BASE_URL ? window.RV_CONFIG.API_BASE_URL : "https://likshora-store.onrender.com").replace(/\/+$/, "");
      
      try {
        let loginUrl = baseUrl + "/api/v1/admin/login";
        let response = await fetch(loginUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Accept": "application/json"
          },
          body: JSON.stringify({ email: identity, password: pwd })
        });

        if (response.status === 404) {
          loginUrl = baseUrl + "/api/v1/auth/login";
          response = await fetch(loginUrl, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Accept": "application/json"
            },
            body: JSON.stringify({ email: identity, password: pwd })
          });
        }

        let resData = null;
        const contentType = response.headers.get("content-type");
        if (contentType && contentType.includes("application/json")) {
          resData = await response.json();
        } else {
          const rawText = await response.text();
          resData = { message: response.status === 502 || response.status === 503 ? "Backend server is waking up. Please try logging in again in a few seconds." : `Server returned status ${response.status}` };
        }

        if (!response.ok || !resData.success) {
          const errMsg = (resData && (resData.message || (resData.error && resData.error.message) || resData.error)) || `Login failed with status ${response.status}`;
          if (window.Toast) window.Toast.show(errMsg, "error");
          return;
        }

        const dataObj = resData.data || {};
        const token = dataObj.access_token || dataObj.token || resData.access_token || resData.token;
        const user = dataObj.user || resData.user || dataObj;

        if (!user || user.role !== "admin") {
          if (window.Toast) window.Toast.show("Access Denied: You do not have administrator permissions.", "error");
          return;
        }

        const adminSession = {
          adminId: user.id,
          name: user.name,
          email: user.email,
          loggedInAt: new Date().toISOString()
        };

        if (window.StorageUtils) {
          window.StorageUtils.writeJSON(ADMIN_SESSION_KEY, adminSession);
          window.StorageUtils.writeJSON("rv_access_token", token);
        } else {
          localStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify(adminSession));
          localStorage.setItem("rv_access_token", JSON.stringify(token));
        }

        if (window.Toast) window.Toast.show(`Welcome to Admin Panel, ${user.name || 'Admin'}`, "success");
        setTimeout(function () {
          if (window.location.pathname.includes("/admin/pages/") || window.location.pathname.includes("admin/pages/")) {
            window.location.href = "dashboard.html";
          } else {
            window.location.href = "/admin/pages/dashboard.html";
          }
        }, 500);
      } catch (err) {
        console.error("Login Error:", err);
        const isConnErr = err && err.message && (err.message.includes("Failed to fetch") || err.message.includes("NetworkError"));
        const userMsg = isConnErr
          ? `Unable to connect to backend server at ${baseUrl}. Please ensure the backend is running.`
          : (err.message || "Network connection failed");
        if (window.Toast) window.Toast.show(userMsg, "error");
      }
    });
  }

  function initAdminLogout() {
    document.querySelectorAll(".admin-logout-trigger").forEach(function (btn) {
      btn.addEventListener("click", function (e) {
        e.preventDefault();
        const token = window.StorageUtils ? window.StorageUtils.readJSON("rv_access_token", null) : localStorage.getItem("rv_access_token");
        if (token && window.APIClient) {
          window.APIClient.post("/auth/logout", {}).catch(function() {});
        }
        if (window.StorageUtils) {
          window.StorageUtils.writeJSON(ADMIN_SESSION_KEY, null);
          window.StorageUtils.writeJSON("rv_access_token", null);
        } else {
          localStorage.removeItem(ADMIN_SESSION_KEY);
          localStorage.removeItem("rv_access_token");
        }
        if (window.Toast) window.Toast.show("Logged out of Admin Portal.");
        setTimeout(function () {
          window.location.href = "/admin/pages/login.html";
        }, 500);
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
      document.body.appendChild(overlay);
    }

    const headerLeft = document.querySelector(".admin-header-left");
    if (headerLeft && !headerLeft.querySelector(".admin-menu-toggle")) {
      const toggleBtn = document.createElement("button");
      toggleBtn.className = "admin-menu-toggle";
      toggleBtn.id = "adminMenuToggle";
      toggleBtn.setAttribute("aria-label", "Toggle Admin Navigation");
      toggleBtn.innerHTML = "<span></span><span></span><span></span>";
      headerLeft.insertBefore(toggleBtn, headerLeft.firstChild);

      toggleBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        const isOpen = sidebar.classList.toggle("open");
        overlay.classList.toggle("open", isOpen);
        toggleBtn.classList.toggle("open", isOpen);
      });

      overlay.addEventListener("click", function () {
        sidebar.classList.remove("open");
        overlay.classList.remove("open");
        toggleBtn.classList.remove("open");
      });

      sidebar.querySelectorAll(".admin-nav-menu a, .admin-logout-trigger").forEach(function (link) {
        link.addEventListener("click", function () {
          sidebar.classList.remove("open");
          overlay.classList.remove("open");
          toggleBtn.classList.remove("open");
        });
      });
    }
  }

  document.addEventListener("DOMContentLoaded", function () {
    checkAdminSession();
    initAdminLogin();
    initAdminLogout();
    initAdminMobileNavigation();
  });
})();
