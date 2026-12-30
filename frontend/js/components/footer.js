/* =========================================================
   LIKSHORA — Footer Component Controller
   Footer links, dynamic year & reserved section placeholders
   ========================================================= */

window.FooterComponent = (function() {
  function updateYear() {
    const yearEl = document.getElementById("year");
    if (yearEl) {
      yearEl.textContent = new Date().getFullYear();
    }
  }

  function initShippingLink() {
    document.addEventListener("click", function(e) {
      const link = e.target.closest("a[href*='shipping-returns']");
      if (link) {
        const targetEl = document.getElementById("shipping-returns");
        if (targetEl) {
          e.preventDefault();
          targetEl.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      }
    });
  }

  function initSizeGuideLink() {
    document.addEventListener("click", function(e) {
      const link = e.target.closest("a[href*='size-guide'], .size-guide-trigger, a");
      if (link && ((link.getAttribute("href") && link.getAttribute("href").includes("size-guide")) || (link.textContent || "").trim().toLowerCase() === "size guide")) {
        e.preventDefault();
        if (window.Modal && typeof window.Modal.openSizeGuide === "function") {
          window.Modal.openSizeGuide();
        }
      }
    });
  }

  function initPlaceholderLinks() {
    document.addEventListener("click", function(e) {
      const link = e.target.closest("a[href^='javascript:void']");
      if (link) {
        e.preventDefault();
      }
    });
  }

  function syncGlobalStorefrontBar() {
    const apply = function(siteContent) {
      if (!siteContent) return;
      const announceEl = document.querySelector(".announce-bar p");
      const announceWrap = document.querySelector(".announce-bar");
      if (announceEl && siteContent.announcementText) {
        announceEl.textContent = siteContent.announcementText;
      }
      if (announceWrap) {
        announceWrap.style.display = siteContent.announcementActive === false ? "none" : "";
      }
      document.querySelectorAll(".site-footer .footer-col a").forEach(function(a) {
        const txt = (a.textContent || "").trim().toLowerCase();
        if (txt === "instagram" && siteContent.socialInstagram) a.setAttribute("href", siteContent.socialInstagram);
        if (txt === "facebook" && siteContent.socialFacebook) a.setAttribute("href", siteContent.socialFacebook);
        if (txt === "whatsapp" && siteContent.socialWhatsapp) a.setAttribute("href", siteContent.socialWhatsapp);
      });
      // Live Contact page sync
      const addrEl = document.getElementById("liveStudioAddress");
      const emailEl = document.getElementById("liveContactEmail");
      const phoneEl = document.getElementById("liveContactPhone");
      const hoursEl = document.getElementById("liveContactHours");
      const waBtn = document.getElementById("liveWhatsappBtn");
      const igBtn = document.getElementById("liveInstagramBtn");
      if (addrEl && siteContent.studioAddress) addrEl.textContent = siteContent.studioAddress;
      if (emailEl && siteContent.contactEmail) emailEl.textContent = siteContent.contactEmail;
      if (phoneEl && siteContent.contactPhone) phoneEl.textContent = siteContent.contactPhone;
      if (hoursEl && siteContent.contactHours) hoursEl.textContent = siteContent.contactHours;
      if (waBtn && siteContent.socialWhatsapp) {
        waBtn.setAttribute("href", siteContent.socialWhatsapp);
        if (siteContent.contactPhone) waBtn.textContent = `Chat on WhatsApp (${siteContent.contactPhone}) →`;
      }
      if (igBtn && siteContent.socialInstagram) igBtn.setAttribute("href", siteContent.socialInstagram);
    };

    const cached = window.StorageUtils ? window.StorageUtils.readJSON("rv_site_content", null) : null;
    if (cached) apply(cached);

    if (window.ProductAPI && window.ProductAPI.getSiteContent) {
      window.ProductAPI.getSiteContent().then(function(res) {
        if (res && res.success && res.data) {
          if (window.StorageUtils) window.StorageUtils.writeJSON("rv_site_content", res.data);
          apply(res.data);
        }
      }).catch(function() {});
    }
  }

  return {
    init: function() {
      updateYear();
      initShippingLink();
      initSizeGuideLink();
      initPlaceholderLinks();
      syncGlobalStorefrontBar();
    }
  };
})();
