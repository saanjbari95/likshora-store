/* =========================================================
   LIKSHORA — Formatting & Internationalization Utilities
   Locale-aware INR currency, timezone-aware dates, sanitizer
   ========================================================= */

(function () {
  const LOCALE_STORAGE_KEY = "lk_user_locale";
  const SUPPORTED_LOCALES = [
    { code: "en-IN", label: "English (India)", timeZone: "Asia/Kolkata" },
    { code: "hi-IN", label: "हिन्दी (भारत)", timeZone: "Asia/Kolkata" },
    { code: "en-GB", label: "English (UK)", timeZone: "Europe/London" },
    { code: "en-US", label: "English (US)", timeZone: "America/New_York" }
  ];

  function getStoredLocale() {
    try {
      const saved = localStorage.getItem(LOCALE_STORAGE_KEY);
      if (saved && SUPPORTED_LOCALES.some(function (l) { return l.code === saved; })) {
        return saved;
      }
    } catch (e) {}
    const configLocale = window.RV_CONFIG && window.RV_CONFIG.LOCALE;
    if (configLocale) return configLocale;
    if (typeof navigator !== "undefined" && navigator.language) {
      const nav = navigator.language;
      const exact = SUPPORTED_LOCALES.find(function (l) { return l.code.toLowerCase() === nav.toLowerCase(); });
      if (exact) return exact.code;
      if (nav.toLowerCase().startsWith("hi")) return "hi-IN";
    }
    return "en-IN";
  }

  function getLocaleMeta(code) {
    const active = code || getStoredLocale();
    return SUPPORTED_LOCALES.find(function (l) { return l.code === active; }) || SUPPORTED_LOCALES[0];
  }

  window.LocaleManager = {
    STORAGE_KEY: LOCALE_STORAGE_KEY,
    SUPPORTED_LOCALES: SUPPORTED_LOCALES,
    getLocale: function () {
      return getStoredLocale();
    },
    getTimeZone: function () {
      try {
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
        if (tz) return tz;
      } catch (e) {}
      return getLocaleMeta().timeZone || "Asia/Kolkata";
    },
    setLocale: function (code) {
      const valid = SUPPORTED_LOCALES.find(function (l) { return l.code === code; });
      if (!valid) return false;
      try {
        localStorage.setItem(LOCALE_STORAGE_KEY, valid.code);
      } catch (e) {}
      if (window.RV_CONFIG) {
        window.RV_CONFIG.LOCALE = valid.code;
      }
      window.dispatchEvent(new CustomEvent("localeChanged", { detail: { locale: valid.code } }));
      return true;
    }
  };

  window.Formatters = {
    // Formats product/order prices in actual INR without unapproved currency conversion
    formatINR: function (amount) {
      const num = Number(amount) || 0;
      const locale = getStoredLocale();
      try {
        return new Intl.NumberFormat(locale, {
          style: "currency",
          currency: "INR",
          maximumFractionDigits: Number.isInteger(num) ? 0 : 2
        }).format(num);
      } catch (e) {
        const symbol = window.RV_CONFIG ? window.RV_CONFIG.CURRENCY_SYMBOL : "₹";
        return symbol + num.toLocaleString("en-IN");
      }
    },

    formatNumber: function (value) {
      const num = Number(value) || 0;
      try {
        return new Intl.NumberFormat(getStoredLocale()).format(num);
      } catch (e) {
        return num.toLocaleString("en-IN");
      }
    },

    formatDate: function (dateInput, options) {
      if (!dateInput) return "";
      const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
      if (isNaN(d.getTime())) return String(dateInput);
      const opts = Object.assign(
        {
          day: "numeric",
          month: "short",
          year: "numeric",
          timeZone: window.LocaleManager.getTimeZone()
        },
        options || {}
      );
      try {
        return new Intl.DateTimeFormat(getStoredLocale(), opts).format(d);
      } catch (e) {
        return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
      }
    },

    formatDateTime: function (dateInput) {
      return this.formatDate(dateInput, {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
      });
    },

    escapeHTML: function (str) {
      return String(str ?? "").replace(/[&<>"']/g, function (c) {
        return {
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;"
        }[c];
      });
    },

    getInitials: function (name) {
      if (!name) return "?";
      const parts = String(name).trim().split(/\s+/);
      if (parts.length === 1) return parts[0][0].toUpperCase();
      return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    },

    formatProductImage: function (imgInput, isSubpage) {
      let src = imgInput;
      if (src && typeof src === "object") src = src.url || src.image_url;
      if (!src) return "";
      src = String(src).trim();

      if (src.startsWith("data:") || src.startsWith("http://") || src.startsWith("https://") || src.startsWith("blob:")) {
        return src;
      }

      src = src.replace(/\\/g, "/");
      const cleanPath = src.replace(/^(\.\.\/|\.\/|\/)+/, "");

      if (typeof window !== "undefined" && window.location && window.location.protocol && window.location.protocol.startsWith("http")) {
        return "/" + cleanPath;
      }

      if (isSubpage) {
        return "../../" + cleanPath;
      }
      return cleanPath;
    }
  };
})();
