/* =========================================================
   LIKSHORA — Admin Dashboard Analytics Controller
   Populates the 6 key summary metric boxes for Admin Overview
   ========================================================= */

window.AdminDashboardAdapter = (function() {
  return {
    getMetrics: async function(callback) {
      let metrics = {
        totalOrders: 0,
        totalCustomers: 0,
        totalProducts: 0,
        totalRevenue: 0,
        shippingCount: 0,
        paymentLogsCount: 0
      };

      if (window.AdminAPI && window.AdminAPI.getDashboardMetrics) {
        try {
          const res = await window.AdminAPI.getDashboardMetrics();
          if (res.success && res.data) {
            const data = res.data;
            metrics.totalOrders = data.total_orders !== undefined ? data.total_orders : (data.totalOrders || 0);
            metrics.totalCustomers = data.total_customers !== undefined ? data.total_customers : (data.totalCustomers || 0);
            metrics.totalProducts = data.total_products !== undefined ? data.total_products : (data.totalProducts || 0);
            metrics.totalRevenue = data.total_revenue !== undefined ? data.total_revenue : (data.totalRevenue || 0);
            metrics.shippingCount = data.shipping_count !== undefined ? data.shipping_count : (data.shippingCount || 0);
            metrics.paymentLogsCount = data.payment_logs_count !== undefined ? data.payment_logs_count : (data.paymentLogsCount || 0);
          }
        } catch (e) {
          console.warn("Could not fetch metrics from AdminAPI:", e);
        }
      }

      if (typeof callback === "function") {
        callback(metrics);
      }
    }
  };
})();

(function() {
  function renderMetrics(data) {
    const totalRevenueEl = document.getElementById("metricTotalRevenue");
    const totalOrdersEl = document.getElementById("metricTotalOrders");
    const totalCustomersEl = document.getElementById("metricTotalCustomers");
    const totalProductsEl = document.getElementById("metricTotalProducts");
    const shippingCountEl = document.getElementById("metricShippingCount");
    const paymentLogsCountEl = document.getElementById("metricPaymentLogsCount");

    if (totalRevenueEl) totalRevenueEl.textContent = window.Formatters ? window.Formatters.formatINR(data.totalRevenue || 0) : `₹${data.totalRevenue || 0}`;
    if (totalOrdersEl) totalOrdersEl.textContent = data.totalOrders || 0;
    if (totalCustomersEl) totalCustomersEl.textContent = data.totalCustomers || 0;
    if (totalProductsEl) totalProductsEl.textContent = data.totalProducts || 0;
    if (shippingCountEl) shippingCountEl.textContent = data.shippingCount || 0;
    if (paymentLogsCountEl) paymentLogsCountEl.textContent = data.paymentLogsCount || 0;
  }

  function initAdminSidebarToggle() {
    const toggleBtn = document.getElementById("adminMenuToggle");
    const sidebar = document.getElementById("adminSidebar");
    const overlay = document.getElementById("adminSidebarOverlay");

    if (toggleBtn && sidebar) {
      toggleBtn.addEventListener("click", function(e) {
        e.stopPropagation();
        sidebar.classList.toggle("open");
        toggleBtn.classList.toggle("open");
        if (overlay) overlay.classList.toggle("open");
      });
    }

    if (overlay && sidebar) {
      overlay.addEventListener("click", function() {
        sidebar.classList.remove("open");
        if (toggleBtn) toggleBtn.classList.remove("open");
        overlay.classList.remove("open");
      });
    }
  }

  document.addEventListener("DOMContentLoaded", function() {
    initAdminSidebarToggle();
    window.AdminDashboardAdapter.getMetrics(function(metrics) {
      renderMetrics(metrics);
    });
  });
})();
