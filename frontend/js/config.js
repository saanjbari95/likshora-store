/* =========================================================
   LIKSHORA — App Configuration
   Storage keys, default fallback state & global constants
   ========================================================= */

window.RV_CONFIG = {
  // ──────────────────────────────────────────────────────────
  // API_BASE_URL: Points to your backend server.
  //   • Locally     → http://127.0.0.1:5000
  //   • Production  → https://api.likshora.com (custom domain on Render)
  //                    OR https://likshora-api.onrender.com (Render default)
  // ──────────────────────────────────────────────────────────
  API_BASE_URL: (function() {
    if (typeof window !== "undefined") {
      if (window.ENV_API_BASE_URL) return window.ENV_API_BASE_URL.replace(/\/+$/, "");
      const metaTag = document.querySelector('meta[name="api-base-url"]');
      if (metaTag && metaTag.content) return metaTag.content.replace(/\/+$/, "");
      try {
        const storedOverride = localStorage.getItem("rv_api_base_url");
        if (storedOverride) return storedOverride.replace(/\/+$/, "");
      } catch (e) {}
      const host = window.location.hostname;
      if (host === "localhost" || host === "127.0.0.1") {
        return "http://127.0.0.1:5000";
      }
    }
    return "https://likshora-api.onrender.com";
  })(),

  // ──────────────────────────────────────────────────────────
  // Razorpay Publishable Key (safe to expose in frontend)
  //   • Test mode → rzp_test_XXXXXXXXXX
  //   • Live mode → rzp_live_XXXXXXXXXX (switch after KYC)
  // ──────────────────────────────────────────────────────────
  RAZORPAY_KEY_ID: "rzp_live_TTvXp1d8jFn8Pk",

  // Shared LocalStorage keys (syncs storefront & admin panel)
  STORAGE_KEYS: {
    PRODUCTS: "rv_products",
    HERO: "rv_hero_images",
    MARQUEE: "rv_marquee_images",
    ORDERS: "rv_orders",
    LOGINS: "rv_logins",
    USER: "rv_current_user",
    TOKEN: "rv_access_token",
    REFRESH_TOKEN: "rv_refresh_token"
  },

  // Currency & Locale Constants
  CURRENCY_SYMBOL: "₹",
  LOCALE: "en-IN",

  // Default Products Collection
  DEFAULT_PRODUCTS: []
};
