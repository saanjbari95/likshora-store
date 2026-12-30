/* =========================================================
   LIKSHORA — Reset Password Controller
   Parses Supabase recovery hash/query tokens, validates password strength,
   updates actual Supabase Auth password via backend PUT /auth/v1/user,
   clears recovery session safely, and redirects to login.html
   ========================================================= */

(function() {
  function parseRecoveryParams(searchStr, hashStr) {
    const cleanSearch = (searchStr || "").startsWith("?") ? searchStr.slice(1) : (searchStr || "");
    const cleanHash = (hashStr || "").startsWith("#") ? hashStr.slice(1) : (hashStr || "");
    const q = new URLSearchParams(cleanSearch);
    const h = new URLSearchParams(cleanHash);

    const getParam = function(key) {
      return h.get(key) || q.get(key) || "";
    };

    const error = getParam("error");
    const errorCode = getParam("error_code");
    const errorDescription = getParam("error_description");
    const type = getParam("type").toLowerCase();
    const accessToken = getParam("access_token");
    const tokenHash = getParam("token_hash") || getParam("token");
    const refreshToken = getParam("refresh_token");

    if (error || errorCode) {
      const desc = errorDescription
        ? decodeURIComponent(errorDescription.replace(/\+/g, " "))
        : "This password reset link is invalid or has expired. Please request a new reset link.";
      return { valid: false, reason: desc, errorCode: errorCode || error };
    }

    if (type && type !== "recovery") {
      return { valid: false, reason: "Invalid recovery link type. Please request a new password reset email." };
    }

    if (!accessToken && !tokenHash) {
      return {
        valid: false,
        reason: "No valid password recovery token was found in this link. It may have expired or already been used."
      };
    }

    return {
      valid: true,
      accessToken: accessToken,
      tokenHash: tokenHash,
      refreshToken: refreshToken,
      type: type || "recovery"
    };
  }

  function clearLocalSession() {
    const keys = [
      "rv_access_token",
      "rv_refresh_token",
      "rv_current_user",
      "rv_admin_session"
    ];
    keys.forEach(function(k) {
      try { localStorage.removeItem(k); } catch (e) {}
    });
  }

  window.ResetPasswordHelpers = {
    parseRecoveryParams: parseRecoveryParams,
    clearLocalSession: clearLocalSession
  };

  document.addEventListener("DOMContentLoaded", function() {
    const form = document.getElementById("resetPasswordForm");
    if (!form) return;

    const bannerEl = document.getElementById("resetStatusBanner");
    const invalidBox = document.getElementById("resetInvalidBox");
    const pwdInput = document.getElementById("resetNewPassword");
    const confirmInput = document.getElementById("resetConfirmPassword");
    const strengthFill = document.getElementById("resetStrengthFill");
    const submitBtn = document.getElementById("resetSubmitBtn") || form.querySelector("button[type='submit']");
    const toggleBtns = document.querySelectorAll(".eye-toggle-btn");

    function showBanner(msg, type) {
      if (!bannerEl) return;
      bannerEl.textContent = msg;
      bannerEl.style.display = "block";
      if (type === "success") {
        bannerEl.style.background = "rgba(46,107,64,.1)";
        bannerEl.style.border = "1px solid rgba(46,107,64,.3)";
        bannerEl.style.color = "#2E6B40";
      } else {
        bannerEl.style.background = "rgba(168,78,51,.1)";
        bannerEl.style.border = "1px solid rgba(168,78,51,.35)";
        bannerEl.style.color = "#A84E33";
      }
    }

    function showInvalidLinkState(reason) {
      showBanner(reason || "This password reset link is invalid or has expired. Please request a new reset link.", "error");
      form.style.display = "none";
      if (invalidBox) invalidBox.style.display = "block";
    }

    const recovery = parseRecoveryParams(window.location.search, window.location.hash);

    if (!recovery.valid) {
      showInvalidLinkState(recovery.reason);
      return;
    }

    // Show/hide password toggle for both fields
    toggleBtns.forEach(function(btn) {
      btn.addEventListener("click", function() {
        const input = btn.previousElementSibling || btn.parentElement.querySelector("input");
        if (input) {
          const isPwd = input.type === "password";
          input.type = isPwd ? "text" : "password";
          btn.textContent = isPwd ? "🙈" : "👁️";
          btn.setAttribute("aria-label", isPwd ? "Hide password" : "Show password");
        }
      });
    });

    // Live strength bar
    if (pwdInput && strengthFill) {
      pwdInput.addEventListener("input", function() {
        const val = pwdInput.value;
        let score = 0;
        if (val.length >= 8) score += 33;
        if (/[A-Za-z]/.test(val) && /[0-9]/.test(val)) score += 34;
        if (/[^A-Za-z0-9]/.test(val)) score += 33;

        strengthFill.style.width = Math.min(score, 100) + "%";
        if (score <= 33) strengthFill.style.background = "var(--rust)";
        else if (score <= 67) strengthFill.style.background = "var(--gold)";
        else strengthFill.style.background = "var(--success)";
      });
    }

    form.addEventListener("submit", async function(e) {
      e.preventDefault();

      const pwd = pwdInput ? pwdInput.value : "";
      const confirmPwd = confirmInput ? confirmInput.value : "";

      if (!pwd || pwd.length < 8) {
        const msg = "Password must be at least 8 characters long.";
        showBanner(msg, "error");
        if (window.Toast) window.Toast.show(msg, "error");
        if (pwdInput) pwdInput.focus();
        return;
      }

      if (!/[A-Za-z]/.test(pwd) || !/[0-9]/.test(pwd)) {
        const msg = "Password must contain both letters and numbers.";
        showBanner(msg, "error");
        if (window.Toast) window.Toast.show(msg, "error");
        if (pwdInput) pwdInput.focus();
        return;
      }

      if (pwd !== confirmPwd) {
        const msg = "Passwords do not match. Please re-enter matching passwords.";
        showBanner(msg, "error");
        if (window.Toast) window.Toast.show(msg, "error");
        if (confirmInput) confirmInput.focus();
        return;
      }

      if (!window.AuthAPI || !window.AuthAPI.updatePassword) {
        const msg = "Authentication service is unavailable. Please refresh the page and try again.";
        showBanner(msg, "error");
        if (window.Toast) window.Toast.show(msg, "error");
        return;
      }

      const origText = submitBtn ? submitBtn.textContent : "";
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = "Updating password…";
      }

      try {
        const payload = { password: pwd };
        if (recovery.accessToken) payload.access_token = recovery.accessToken;
        else if (recovery.tokenHash) payload.token_hash = recovery.tokenHash;

        const res = await window.AuthAPI.updatePassword(payload);

        if (res && res.success) {
          // Clear any active/recovery session so user signs in fresh with new password
          clearLocalSession();

          // Scrub sensitive recovery token from browser address bar
          if (window.history && window.history.replaceState) {
            window.history.replaceState(null, "", window.location.pathname);
          }

          const successMsg = "Password updated successfully! Redirecting you to login…";
          showBanner(successMsg, "success");
          if (window.Toast) window.Toast.show(successMsg, "success");
          form.querySelectorAll("input, button").forEach(function(el) { el.disabled = true; });

          setTimeout(function() {
            window.location.replace("login.html");
          }, 1500);
        } else {
          const normalizeFn = window.normalizeAuthError || (window.Helpers && window.Helpers.normalizeError);
          const rawErr = res ? (res.error !== undefined && res.error !== null ? res.error : res.message) : null;
          const errMsg = String(normalizeFn ? normalizeFn(rawErr, "Failed to update password. Please try again.") : "Failed to update password. Please try again.");

          if (res && (res.status === 401 || /expired|invalid/i.test(errMsg))) {
            showInvalidLinkState(errMsg);
          } else {
            showBanner(errMsg, "error");
          }
          if (window.Toast) window.Toast.show(errMsg, "error");
        }
      } catch (err) {
        const normalizeFn = window.normalizeAuthError || (window.Helpers && window.Helpers.normalizeError);
        const errMsg = String(normalizeFn ? normalizeFn(err, "Network error while updating password. Please try again.") : "Network error while updating password. Please try again.");
        showBanner(errMsg, "error");
        if (window.Toast) window.Toast.show(errMsg, "error");
      } finally {
        if (submitBtn && form.style.display !== "none" && !submitBtn.closest("form")?.querySelector("input:disabled")) {
          submitBtn.disabled = false;
          submitBtn.textContent = origText;
        }
      }
    });
  });
})();
