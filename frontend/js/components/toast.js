/* =========================================================
   LIKSHORA — Toast Notification Component
   Accessible toast manager with status types & action/retry support
   ========================================================= */

window.Toast = (function() {
  let toastTimer = null;

  function getToastElement() {
    let toast = document.querySelector(".toast");
    if (!toast) {
      toast = document.createElement("div");
      toast.className = "toast";
      toast.setAttribute("role", "status");
      toast.setAttribute("aria-live", "polite");
      toast.setAttribute("aria-atomic", "true");
      document.body.appendChild(toast);
    }
    return toast;
  }

  return {
    show: function(message, typeOrDuration, maybeDuration) {
      const toast = getToastElement();
      let type = "info";
      let duration = 2600;

      if (typeof typeOrDuration === "number") {
        duration = typeOrDuration;
      } else if (typeof typeOrDuration === "string") {
        type = typeOrDuration;
        if (typeof maybeDuration === "number") duration = maybeDuration;
      }

      toast.setAttribute("data-type", type);
      toast.setAttribute("role", type === "error" ? "alert" : "status");
      toast.setAttribute("aria-live", type === "error" ? "assertive" : "polite");
      toast.textContent = String(message ?? "");
      toast.classList.add("show");

      clearTimeout(toastTimer);
      toastTimer = setTimeout(function() {
        toast.classList.remove("show");
      }, duration);
    },

    hide: function() {
      const toast = document.querySelector(".toast");
      if (toast) toast.classList.remove("show");
      clearTimeout(toastTimer);
    }
  };
})();

// Fallback global helper function
window.showToast = function(msg, typeOrDuration, maybeDuration) {
  window.Toast.show(msg, typeOrDuration, maybeDuration);
};
