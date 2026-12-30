/* =========================================================
   LIKSHORA — Admin Portal API Abstraction
   Direct REST backend API communication for catalog CRUD, content & settings
   ========================================================= */

window.AdminAPI = (function() {
  return {
    getDashboardMetrics: async function() {
      return await window.APIClient.get("/admin/dashboard");
    },

    getAdminProducts: async function() {
      const res = await window.APIClient.get("/products", { include_inactive: "true", per_page: 100 }, { noCache: true });
      if (res.success && res.data) {
        const products = Array.isArray(res.data) ? res.data : (res.data.products || []);
        return window.APIClient.response(true, products, null, res.status);
      }
      return res;
    },

    getProductById: async function(id) {
      const res = await window.APIClient.get(`/products/${encodeURIComponent(id)}`, {}, { noCache: true });
      if (res.success && res.data) {
        const product = res.data.product || res.data;
        return window.APIClient.response(true, product, null, res.status);
      }
      return res;
    },

    createProduct: async function(productData) {
      return await window.APIClient.post("/products", productData);
    },

    updateProduct: async function(id, productData) {
      return await window.APIClient.put(`/products/${id}`, productData);
    },

    deleteProduct: async function(id) {
      return await window.APIClient.delete(`/products/${id}`);
    },

    getInventoryProducts: async function() {
      const res = await window.APIClient.get("/products/inventory");
      if (res.success && res.data) {
        const products = Array.isArray(res.data) ? res.data : (res.data.products || []);
        return window.APIClient.response(true, products, null, res.status);
      }
      return res;
    },

    updateStock: async function(id, stockQuantity) {
      return await window.APIClient.patch(`/products/${id}/stock`, { stock_quantity: stockQuantity });
    },

    updateBatchStock: async function(updates) {
      return await window.APIClient.put("/products/inventory", { updates: updates });
    },

    uploadImage: async function(file, folder = "products") {
      const formData = new FormData();
      formData.append("file", file);
      if (folder) formData.append("folder", folder);

      let controller = null;
      let timeoutId = null;
      try {
        const headers = {};
        let token = null;
        try {
          const raw = localStorage.getItem("rv_access_token");
          if (raw) token = JSON.parse(raw);
        } catch (e) {
          token = localStorage.getItem("rv_access_token");
        }
        if (token) {
          headers["Authorization"] = `Bearer ${token}`;
        }

        const baseUrl = window.APIClient ? window.APIClient.getBaseURL() : "/api/v1";
        if (typeof AbortController !== "undefined") {
          controller = new AbortController();
          timeoutId = setTimeout(function() { controller.abort(); }, 30000);
        }

        const response = await fetch(`${baseUrl}/admin/upload`, {
          method: "POST",
          headers: headers,
          body: formData,
          signal: controller ? controller.signal : undefined
        });

        let data = {};
        try {
          data = await response.json();
        } catch (e) {
          data = {};
        }

        const errMsg = !response.ok
          ? ((data.error && (data.error.message || data.error)) || data.message || `Upload failed (HTTP ${response.status})`)
          : null;

        return window.APIClient.response(response.ok, response.ok ? (data.data || data) : null, errMsg, response.status);
      } catch (err) {
        const msg = err && err.name === "AbortError"
          ? "Image upload timed out. Please try again."
          : (err && err.message ? err.message : "Image upload failed");
        return window.APIClient.response(false, null, msg, 0);
      } finally {
        if (timeoutId) clearTimeout(timeoutId);
      }
    },

    uploadVideo: async function(file) {
      const formData = new FormData();
      formData.append("file", file);

      let controller = null;
      let timeoutId = null;
      try {
        const headers = {};
        let token = null;
        try {
          const raw = localStorage.getItem("rv_access_token");
          if (raw) token = JSON.parse(raw);
        } catch (e) {
          token = localStorage.getItem("rv_access_token");
        }
        if (token) {
          headers["Authorization"] = `Bearer ${token}`;
        }

        const baseUrl = window.APIClient ? window.APIClient.getBaseURL() : "/api/v1";
        if (typeof AbortController !== "undefined") {
          controller = new AbortController();
          timeoutId = setTimeout(function() { controller.abort(); }, 90000);
        }

        const response = await fetch(`${baseUrl}/admin/upload-video`, {
          method: "POST",
          headers: headers,
          body: formData,
          signal: controller ? controller.signal : undefined
        });

        let data = {};
        try {
          data = await response.json();
        } catch (e) {
          data = {};
        }

        const errMsg = !response.ok
          ? ((data.error && (data.error.message || data.error)) || data.message || `Video upload failed (HTTP ${response.status})`)
          : null;

        return window.APIClient.response(response.ok, response.ok ? (data.data || data) : null, errMsg, response.status);
      } catch (err) {
        const msg = err && err.name === "AbortError"
          ? "Video upload timed out. Please try a smaller file."
          : (err && err.message ? err.message : "Video upload failed");
        return window.APIClient.response(false, null, msg, 0);
      } finally {
        if (timeoutId) clearTimeout(timeoutId);
      }
    },

    getCategories: async function() {
      const res = await window.APIClient.get("/categories", { include_inactive: "true" });
      if (res.success && res.data) {
        const categories = Array.isArray(res.data) ? res.data : (res.data.categories || []);
        return window.APIClient.response(true, categories, null, res.status);
      }
      return res;
    },

    createCategory: async function(categoryData) {
      return await window.APIClient.post("/categories", categoryData);
    },

    updateCategory: async function(id, categoryData) {
      return await window.APIClient.put(`/categories/${id}`, categoryData);
    },

    deleteCategory: async function(id) {
      return await window.APIClient.delete(`/categories/${id}`);
    },

    getSiteContent: async function() {
      return await window.APIClient.get("/content");
    },

    updateSiteContent: async function(contentData) {
      return await window.APIClient.put("/admin/content", contentData);
    },

    getAdminOrders: async function(params = {}) {
      return await window.APIClient.get("/admin/orders", params);
    },

    getAdminOrderById: async function(orderId) {
      return await window.APIClient.get(`/admin/orders/${orderId}`);
    },

    getAdminPayments: async function(params = {}) {
      return await window.APIClient.get("/admin/payments", params);
    },

    getAdminShipments: async function(params = {}) {
      return await window.APIClient.get("/admin/shipments", params);
    },

    updateOrderStatus: async function(orderId, status) {
      return await window.APIClient.patch(`/admin/orders/${orderId}/status`, { status });
    },

    fulfillShiprocketOrder: async function(orderId, weight = 0.5, length = 10, breadth = 10, height = 10) {
      return await window.APIClient.post(`/admin/orders/${orderId}/fulfill-shiprocket`, {
        weight, length, breadth, height
      });
    },

    getCustomers: async function(params = {}) {
      return await window.APIClient.get("/admin/customers", params);
    },

    getCustomerById: async function(id) {
      return await window.APIClient.get(`/admin/customers/${id}`);
    },

    getCustomerOrders: async function(id, params = {}) {
      return await window.APIClient.get(`/admin/customers/${id}/orders`, params);
    },

    getCustomerPayments: async function(id) {
      return await window.APIClient.get(`/admin/customers/${id}/payments`);
    },

    getCustomerAddresses: async function(id) {
      return await window.APIClient.get(`/admin/customers/${id}/addresses`);
    },

    getCustomerCart: async function(id) {
      return await window.APIClient.get(`/admin/customers/${id}/cart`);
    },

    getCustomerWishlist: async function(id) {
      return await window.APIClient.get(`/admin/customers/${id}/wishlist`);
    },

    getCustomerSearchHistory: async function(id) {
      return await window.APIClient.get(`/admin/customers/${id}/search-history`);
    },

    getCustomerReviews: async function(id) {
      return await window.APIClient.get(`/admin/customers/${id}/reviews`);
    },

    getCustomerLoginLogs: async function(id) {
      return await window.APIClient.get(`/admin/customers/${id}/login-logs`);
    },

    updateCustomerStatus: async function(id, is_active) {
      return await window.APIClient.patch(`/admin/customers/${id}/status`, { is_active });
    },

    getAdminReviews: async function(params = {}) {
      return await window.APIClient.get("/admin/reviews", params);
    },

    updateReviewStatus: async function(id, status) {
      return await window.APIClient.patch(`/admin/reviews/${id}/status`, { status });
    },

    deleteReview: async function(id) {
      return await window.APIClient.delete(`/admin/reviews/${id}`);
    },

    getAdminProfile: async function() {
      return await window.APIClient.get("/admin/profile");
    },

    updateAdminProfile: async function(profileData) {
      return await window.APIClient.put("/admin/profile", profileData);
    },

    updateAdminPassword: async function(passwordData) {
      return await window.APIClient.put("/admin/password", passwordData);
    }
  };
})();
