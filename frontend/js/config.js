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
    return "https://likshora-store.onrender.com";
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
  DEFAULT_PRODUCTS: [
    {
      id: "CWPTK01",
      name: "Cream/White Paisley Tie-Up Kurti",
      slug: "cream-white-paisley-tie-up-kurti",
      sku: "CWPTK-01",
      price: 899,
      selling_price: 899,
      compare_at_price: 1299,
      list_price: 1299,
      was: 1299,
      rating: 4.9,
      reviews: "24",
      stock_quantity: 50,
      stock: 50,
      in_stock: true,
      category: "neer",
      category_rel: { id: 1, name: "Neer", slug: "neer" },
      description: "Grace your wardrobe with this off-white paisley kurti featuring elegant side tie-up detailing. Crafted in breathable cotton, it blends timeless prints with a modern silhouette for an effortlessly sophisticated look.",
      tagline: "Paisley Tie-Up Kurti",
      tags: "Cream, White, Paisley, Tie-Up, Kurti, Cotton",
      is_active: true,
      is_featured: true,
      is_trending: true,
      is_best_collection: true,
      image: "assets/images/products/cream-white-paisley-kurti-1.png",
      image_url: "assets/images/products/cream-white-paisley-kurti-1.png",
      primary_image_url: "assets/images/products/cream-white-paisley-kurti-1.png",
      images: [
        { id: 1, image_url: "assets/images/products/cream-white-paisley-kurti-1.png", url: "assets/images/products/cream-white-paisley-kurti-1.png", display_order: 0, is_primary: true },
        { id: 2, image_url: "assets/images/products/cream-white-paisley-kurti-2.png", url: "assets/images/products/cream-white-paisley-kurti-2.png", display_order: 1, is_primary: false },
        { id: 3, image_url: "assets/images/products/cream-white-paisley-kurti-3.png", url: "assets/images/products/cream-white-paisley-kurti-3.png", display_order: 2, is_primary: false },
        { id: 4, image_url: "assets/images/products/cream-white-paisley-kurti-4.png", url: "assets/images/products/cream-white-paisley-kurti-4.png", display_order: 3, is_primary: false }
      ]
    },
    {
      id: "BFPSK01",
      name: "Brown Floral Printed Sleeveless Kurti",
      slug: "brown-floral-printed-sleeveless-kurti",
      sku: "BFPSK-01",
      price: 899,
      selling_price: 899,
      compare_at_price: 1299,
      list_price: 1299,
      was: 1299,
      rating: 4.9,
      reviews: "18",
      stock_quantity: 50,
      stock: 50,
      in_stock: true,
      category: "neer",
      category_rel: { id: 1, name: "Neer", slug: "neer" },
      description: "cool and stylish brown floral sleeveless kurti. Featuring a modern square neckline and soft cotton fabric, it's a versatile piece made for sunny days, casual outings, and everyday comfort.",
      tagline: "Floral Sleeveless Kurti",
      tags: "Brown, Floral, Sleeveless, Kurti, Cotton",
      is_active: true,
      is_featured: true,
      is_trending: true,
      is_best_collection: true,
      image: "assets/images/products/image1.1.PNG",
      image_url: "assets/images/products/image1.1.PNG",
      primary_image_url: "assets/images/products/image1.1.PNG",
      images: [
        { id: 1, image_url: "assets/images/products/image1.1.PNG", url: "assets/images/products/image1.1.PNG", display_order: 0, is_primary: true },
        { id: 2, image_url: "assets/images/products/image1.2.PNG", url: "assets/images/products/image1.2.PNG", display_order: 1, is_primary: false },
        { id: 3, image_url: "assets/images/products/image1.3.PNG", url: "assets/images/products/image1.3.PNG", display_order: 2, is_primary: false }
      ]
    },
    {
      id: "RSK01",
      name: "Riva Sleeveless Kurti",
      slug: "riva-sleeveless-kurti",
      sku: "RSK-01",
      price: 799,
      selling_price: 799,
      compare_at_price: 999,
      list_price: 999,
      was: 999,
      rating: 4.8,
      reviews: "32",
      stock_quantity: 50,
      stock: 50,
      in_stock: true,
      category: "neer",
      category_rel: { id: 1, name: "Neer", slug: "neer" },
      description: "Add a vibrant touch to your wardrobe with this orange floral sleeveless kurti. Crafted from soft cotton with a flattering fit, it's perfect for casual days, brunch dates, and effortless everyday style.",
      tagline: "Riva Sleeveless Edit",
      tags: "Riva, Orange, Floral, Sleeveless, Kurti, Cotton",
      is_active: true,
      is_featured: true,
      is_trending: true,
      is_best_collection: true,
      image: "assets/images/products/image2.1.PNG",
      image_url: "assets/images/products/image2.1.PNG",
      primary_image_url: "assets/images/products/image2.1.PNG",
      images: [
        { id: 1, image_url: "assets/images/products/image2.1.PNG", url: "assets/images/products/image2.1.PNG", display_order: 0, is_primary: true },
        { id: 2, image_url: "assets/images/products/image2.2.PNG", url: "assets/images/products/image2.2.PNG", display_order: 1, is_primary: false },
        { id: 3, image_url: "assets/images/products/image2.3.PNG", url: "assets/images/products/image2.3.PNG", display_order: 2, is_primary: false },
        { id: 4, image_url: "assets/images/products/image2.4.PNG", url: "assets/images/products/image2.4.PNG", display_order: 3, is_primary: false }
      ]
    },
    {
      id: "MBSK01",
      name: "Meher Bell Sleeve Kurti",
      slug: "meher-bell-sleeve-kurti",
      sku: "MBSK-01",
      price: 699,
      selling_price: 699,
      compare_at_price: 899,
      list_price: 899,
      was: 899,
      rating: 4.8,
      reviews: "28",
      stock_quantity: 50,
      stock: 50,
      in_stock: true,
      category: "neer",
      category_rel: { id: 1, name: "Neer", slug: "neer" },
      description: "Minimal, elegant, and endlessly versatile. This solid cream cotton kurti features a clean V-neck design and relaxed fit, making it a wardrobe essential for work, casual days, and everyday styling.",
      tagline: "Meher Bell Sleeve Edit",
      tags: "Meher, Cream, V-Neck, Bell Sleeve, Kurti, Cotton",
      is_active: true,
      is_featured: true,
      is_trending: true,
      is_best_collection: true,
      image: "assets/images/products/image3.1.PNG",
      image_url: "assets/images/products/image3.1.PNG",
      primary_image_url: "assets/images/products/image3.1.PNG",
      images: [
        { id: 1, image_url: "assets/images/products/image3.1.PNG", url: "assets/images/products/image3.1.PNG", display_order: 0, is_primary: true },
        { id: 2, image_url: "assets/images/products/image3.2.PNG", url: "assets/images/products/image3.2.PNG", display_order: 1, is_primary: false },
        { id: 3, image_url: "assets/images/products/image3.3.PNG", url: "assets/images/products/image3.3.PNG", display_order: 2, is_primary: false },
        { id: 4, image_url: "assets/images/products/image3.4.PNG", url: "assets/images/products/image3.4.PNG", display_order: 3, is_primary: false }
      ]
    },
    {
      id: "MPPK01",
      name: "Maroon Paisley Printed Kurti",
      slug: "maroon-paisley-printed-kurti",
      sku: "MPPK-01",
      price: 799,
      selling_price: 799,
      compare_at_price: 999,
      list_price: 999,
      was: 999,
      rating: 4.8,
      reviews: "35",
      stock_quantity: 50,
      stock: 50,
      in_stock: true,
      category: "neer",
      category_rel: { id: 1, name: "Neer", slug: "neer" },
      description: "Classic meets contemporary in this maroon paisley cotton kurti. Designed with a flattering square neckline and full sleeves, it's the perfect pick for effortless everyday elegance. Pair it with jeans or straight pants for a chic Indo-western look.",
      tagline: "Maroon Paisley Kurti",
      tags: "Maroon, Paisley, Printed, Kurti, Cotton",
      is_active: true,
      is_featured: true,
      is_trending: true,
      is_best_collection: true,
      image: "assets/images/products/image4.1.PNG",
      image_url: "assets/images/products/image4.1.PNG",
      primary_image_url: "assets/images/products/image4.1.PNG",
      images: [
        { id: 1, image_url: "assets/images/products/image4.1.PNG", url: "assets/images/products/image4.1.PNG", display_order: 0, is_primary: true },
        { id: 2, image_url: "assets/images/products/image4.2.PNG", url: "assets/images/products/image4.2.PNG", display_order: 1, is_primary: false },
        { id: 3, image_url: "assets/images/products/image4.3.PNG", url: "assets/images/products/image4.3.PNG", display_order: 2, is_primary: false }
      ]
    }
  ]
};
