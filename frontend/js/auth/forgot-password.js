/* =========================================================
   LIKSHORA — Forgot Password Controller
   Sends explicit redirect_to pointing to pages/auth/reset-password.html
   ========================================================= */

(function() {
  function getResetRedirectUrl() {
    if (window.location.protocol === "http:" || window.location.protocol === "https:") {
      return window.location.origin + "/pages/auth/reset-password.html";
    }
    // Fallback when opened via file:// during local inspection
    return "https://likshora.com/pages/auth/reset-password.html";
  }

  window.ForgotPasswordHelpers = {
    getResetRedirectUrl: getResetRedirectUrl
  };

  document.addEventListener("DOMContentLoaded", function() {
    const form = document.getElementById("forgotPasswordForm");
    if (!form) return;

    form.addEventListener("submit", async function(e) {
      e.preventDefault();

      const emailEl = document.getElementById("resetIdentity");
      const email = emailEl ? emailEl.value.trim() : "";

      if (!email) {
        if (window.Toast) window.Toast.show("Please enter your registered email address.", "error");
        if (emailEl) emailEl.focus();
        return;
      }

      if (window.Validation && !window.Validation.isValidEmail(email)) {
        if (window.Toast) window.Toast.show("Please enter a valid email address.", "error");
        if (emailEl) emailEl.focus();
        return;
      }

      const submitBtn = form.querySelector("button[type='submit']");
      const origText = submitBtn ? submitBtn.textContent : "";
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = "Sending reset link…";
      }

      try {
        const redirectTo = getResetRedirectUrl();
        const res = await window.AuthAPI.resetPassword({
          email: email,
          redirect_to: redirectTo
        });

        if (res && res.success) {
          if (window.Toast) {
            window.Toast.show("Password recovery link sent! Please check your email inbox.", "success", 5000);
          }
          const noteEl = document.getElementById("forgotStatusMsg");
          if (noteEl) {
            noteEl.textContent = "Reset link sent to " + email + ". Open the email link to set your new password.";
            noteEl.style.display = "block";
          }
          if (emailEl) emailEl.value = "";
        } else {
          const normalizeFn = window.normalizeAuthError || (window.Helpers && window.Helpers.normalizeError);
          const rawErr = res ? (res.error !== undefined ? res.error : res.message) : null;
          const errMsg = normalizeFn ? normalizeFn(rawErr, "Failed to send reset link. Please try again.") : "Failed to send reset link. Please try again.";
          if (window.Toast) window.Toast.show(errMsg, "error");
        }
      } catch (err) {
        const normalizeFn = window.normalizeAuthError || (window.Helpers && window.Helpers.normalizeError);
        const errMsg = normalizeFn ? normalizeFn(err, "Failed to send reset link. Please try again.") : "Failed to send reset link. Please try again.";
        if (window.Toast) window.Toast.show(errMsg, "error");
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = origText;
        }
      }
    });
  });
})();
