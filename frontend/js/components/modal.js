/* =========================================================
   LIKSHORA — Accessible Modal Component System
   Reusable modal manager with focus trapping, ARIA roles,
   Escape closing & focus restoration
   ========================================================= */

window.Modal = (function () {
  const lastFocusedMap = new Map();
  const FOCUSABLE_SELECTOR = 'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

  function getOpenOverlays() {
    return Array.from(document.querySelectorAll(".modal-overlay.open, .login-overlay.open, .cart-drawer.open"));
  }

  function applyDialogA11y(el) {
    if (!el) return;
    if (!el.hasAttribute("role")) el.setAttribute("role", "dialog");
    el.setAttribute("aria-modal", "true");
    el.setAttribute("aria-hidden", "false");
    const heading = el.querySelector("h2, h3");
    if (heading && !el.hasAttribute("aria-labelledby")) {
      if (!heading.id) heading.id = "lk_dlg_title_" + Math.random().toString(36).slice(2, 8);
      el.setAttribute("aria-labelledby", heading.id);
    }
  }

  function trapFocus(e, container) {
    const focusables = Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR)).filter(function (node) {
      return node.offsetParent !== null && !node.closest(".hidden");
    });
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  function focusFirstInside(container) {
    const target = container.querySelector('[autofocus], input:not([disabled]), button.modal-close, ' + FOCUSABLE_SELECTOR);
    if (target && typeof target.focus === "function") {
      setTimeout(function () {
        try { target.focus(); } catch (err) {}
      }, 30);
    }
  }

  function switchAuthTab(tabName) {
    const tabLogin = document.getElementById("tabLogin");
    const tabSignup = document.getElementById("tabSignup");
    const formOtp = document.getElementById("loginFormOtp");
    const formEmail = document.getElementById("loginFormEmail") || document.getElementById("loginForm");
    const formSignup = document.getElementById("signupForm");

    if (tabName === "signup") {
      if (tabSignup) tabSignup.classList.add("active");
      if (tabLogin) tabLogin.classList.remove("active");
      if (formSignup) formSignup.classList.remove("hidden");
      if (formOtp) formOtp.classList.add("hidden");
      if (formEmail) formEmail.classList.add("hidden");
    } else if (tabName === "login") {
      if (tabLogin) tabLogin.classList.add("active");
      if (tabSignup) tabSignup.classList.remove("active");
      if (formSignup) formSignup.classList.add("hidden");
      if (formEmail) formEmail.classList.remove("hidden");
      if (formOtp) formOtp.classList.add("hidden");
    }
  }

  function closeElement(el) {
    if (!el) return;
    el.classList.remove("open");
    el.setAttribute("aria-hidden", "true");
    if (el.id === "cartDrawer") {
      const drawerOverlay = document.getElementById("drawerOverlay");
      if (drawerOverlay) drawerOverlay.classList.remove("open");
    }
    const prev = lastFocusedMap.get(el.id);
    if (prev && typeof prev.focus === "function" && document.body.contains(prev)) {
      try { prev.focus(); } catch (err) {}
      lastFocusedMap.delete(el.id);
    }
  }

  function initListeners() {
    document.addEventListener("keydown", function (e) {
      const openList = getOpenOverlays();
      if (!openList.length) return;
      const topOverlay = openList[openList.length - 1];

      if (e.key === "Escape") {
        // Don't double-close if Command Palette handled Escape
        const cmd = document.getElementById("lkCommandOverlay");
        if (cmd && cmd.classList.contains("open")) return;
        closeElement(topOverlay);
        return;
      }

      if (e.key === "Tab") {
        const dialogNode = topOverlay.querySelector(".modal, .login-shell") || topOverlay;
        trapFocus(e, dialogNode);
      }
    });

    document.addEventListener("click", function (e) {
      if (e.target.classList.contains("modal-overlay") || e.target.classList.contains("login-overlay")) {
        closeElement(e.target);
      }

      const tabBtn = e.target.closest("[data-tab]");
      if (tabBtn) {
        const tab = tabBtn.dataset.tab;
        if (tab) {
          e.preventDefault();
          switchAuthTab(tab);
          const accountOverlay = document.getElementById("accountOverlay");
          if (accountOverlay) window.Modal.open("accountOverlay");
        }
      }

      const gateSignup = e.target.closest("#authGateSignup");
      if (gateSignup) {
        window.Modal.close("authGateOverlay");
        switchAuthTab("signup");
        window.Modal.open("accountOverlay");
      }

      const gateLogin = e.target.closest("#authGateLogin");
      if (gateLogin) {
        window.Modal.close("authGateOverlay");
        switchAuthTab("login");
        window.Modal.open("accountOverlay");
      }

      const useEmail = e.target.closest("#useEmailBtn");
      if (useEmail) {
        const formOtp = document.getElementById("loginFormOtp");
        const formEmail = document.getElementById("loginFormEmail") || document.getElementById("loginForm");
        if (formOtp) formOtp.classList.add("hidden");
        if (formEmail) formEmail.classList.remove("hidden");
      }

      const usePhone = e.target.closest("#usePhoneBtn");
      if (usePhone) {
        const formOtp = document.getElementById("loginFormOtp");
        const formEmail = document.getElementById("loginFormEmail") || document.getElementById("loginForm");
        if (formEmail) formEmail.classList.add("hidden");
        if (formOtp) formOtp.classList.remove("hidden");
      }

      const sizeGuideTrigger = e.target.closest(".size-guide-link, #pdpSizeGuideBtn, a[href*='size-guide']");
      if (sizeGuideTrigger) {
        e.preventDefault();
        window.Modal.openSizeGuide();
      } else if (e.target.tagName === "A" && (e.target.textContent || "").trim().toLowerCase().includes("size guide")) {
        e.preventDefault();
        window.Modal.openSizeGuide();
      }
    });
  }

  function getSizeGuideImagePath() {
    const isSubpage = window.location.pathname.includes("/pages/");
    return window.Formatters && window.Formatters.formatProductImage
      ? window.Formatters.formatProductImage("assets/images/website/size-guide.jpg", isSubpage)
      : (isSubpage ? "../../assets/images/website/size-guide.jpg" : "assets/images/website/size-guide.jpg");
  }

  function ensureSizeGuideModal() {
    let overlay = document.getElementById("sizeGuideOverlay");
    const imgSrc = getSizeGuideImagePath();

    if (!overlay) {
      overlay = document.createElement("div");
      overlay.className = "modal-overlay";
      overlay.id = "sizeGuideOverlay";
      overlay.innerHTML = `
        <div class="modal modal-size-guide" style="max-width: 680px; width: 92vw; padding: 1.5em 1.2em; text-align: center; max-height: 90vh; display: flex; flex-direction: column; align-items: center; justify-content: center; position: relative;">
          <button class="icon-btn modal-close" id="sizeGuideClose" aria-label="Close Size Guide" style="position: absolute; top: 1em; right: 1em; z-index: 10;">&times;</button>
          <h3 style="font-family: var(--font-display); font-size: 1.3rem; margin-top: 0; margin-bottom: 0.8em; color: var(--ink);">Likshora Size Guide</h3>
          <div class="size-guide-img-wrap" style="max-height: 75vh; overflow-y: auto; width: 100%; text-align: center; -webkit-overflow-scrolling: touch;">
            <img id="sizeGuideImg" src="${imgSrc}" alt="Likshora Size Guide — All measurements in inches" loading="lazy" decoding="async" style="max-width: 100%; height: auto; object-fit: contain; border-radius: var(--radius-sm); display: block; margin: 0 auto;">
          </div>
        </div>
      `;
      document.body.appendChild(overlay);

      const closeBtn = overlay.querySelector("#sizeGuideClose");
      if (closeBtn) {
        closeBtn.addEventListener("click", function () {
          closeElement(overlay);
        });
      }

      overlay.addEventListener("click", function (e) {
        if (e.target === overlay) closeElement(overlay);
      });
    } else {
      const img = overlay.querySelector("#sizeGuideImg");
      if (img) img.src = imgSrc;
    }

    return overlay;
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initListeners);
  } else {
    initListeners();
  }

  return {
    open: function (overlayId) {
      if (overlayId === "sizeGuideOverlay") {
        const modal = ensureSizeGuideModal();
        lastFocusedMap.set(modal.id, document.activeElement);
        modal.classList.add("open");
        applyDialogA11y(modal);
        focusFirstInside(modal);
        return;
      }
      const overlay = document.getElementById(overlayId);
      if (overlay) {
        if (overlay.id) lastFocusedMap.set(overlay.id, document.activeElement);
        overlay.classList.add("open");
        applyDialogA11y(overlay);
        focusFirstInside(overlay);
      }
    },
    close: function (overlayId) {
      closeElement(document.getElementById(overlayId));
    },
    closeAll: function () {
      getOpenOverlays().forEach(closeElement);
    },
    switchAuthTab: switchAuthTab,
    openSizeGuide: function () {
      this.open("sizeGuideOverlay");
    }
  };
})();
