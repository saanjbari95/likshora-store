/* =========================================================
   LIKSHORA — Admin Payments & Transactions Controller
   Real payment gateway transaction log, status filters & metrics
   ========================================================= */

(function() {
  let payments = [];

  async function loadPaymentsFromAPI() {
    if (window.AdminAPI && window.AdminAPI.getAdminPayments) {
      try {
        const res = await window.AdminAPI.getAdminPayments();
        if (res && res.success && res.data) {
          payments = Array.isArray(res.data) ? res.data : (res.data.payments || []);
        }
      } catch (err) {
        console.warn("Could not load payment transactions from API:", err);
      }
    }
    renderPaymentsMetrics();
    renderPaymentsTable();
  }

  function renderPaymentsMetrics() {
    const totalRevEl = document.getElementById("payStatTotalRevenue");
    const totalTxnEl = document.getElementById("payStatTotalTxn");
    const totalRefundEl = document.getElementById("payStatTotalRefund");

    const totalCaptured = payments.filter(function(p) { return p.status === "Captured" || p.status === "Paid"; }).reduce(function(sum, p) { return sum + p.amount; }, 0);
    const totalRefunded = payments.filter(function(p) { return p.status === "Refunded"; }).reduce(function(sum, p) { return sum + p.amount; }, 0);

    if (totalRevEl) totalRevEl.textContent = window.Formatters ? window.Formatters.formatINR(totalCaptured) : `₹${totalCaptured}`;
    if (totalTxnEl) totalTxnEl.textContent = payments.length;
    if (totalRefundEl) totalRefundEl.textContent = window.Formatters ? window.Formatters.formatINR(totalRefunded) : `₹${totalRefunded}`;
  }

  function renderPaymentsTable() {
    const tableBody = document.getElementById("adminPaymentsTableBody");
    const countEl = document.getElementById("adminPaymentsCount");
    if (!tableBody) return;

    const query = document.getElementById("adminPaymentSearch") ? document.getElementById("adminPaymentSearch").value.trim().toLowerCase() : "";
    const methodFilter = document.getElementById("adminPaymentMethodFilter") ? document.getElementById("adminPaymentMethodFilter").value : "all";
    const statusFilter = document.getElementById("adminPaymentStatusFilter") ? document.getElementById("adminPaymentStatusFilter").value : "all";

    let filtered = payments.filter(function(p) {
      const txn = (p.txnId || "").toLowerCase();
      const ord = (p.orderId || "").toLowerCase();
      const cust = (p.customer || "").toLowerCase();
      const matchQ = !query || txn.includes(query) || ord.includes(query) || cust.includes(query);
      const matchM = methodFilter === "all" || (p.method || "").toLowerCase().includes(methodFilter.toLowerCase());
      const matchS = statusFilter === "all" || (p.status || "").toLowerCase() === statusFilter.toLowerCase();
      return matchQ && matchM && matchS;
    });

    if (countEl) countEl.textContent = `Showing ${filtered.length} transactions`;

    if (filtered.length === 0) {
      tableBody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:3em; color:var(--admin-ink-soft);">No payment transactions found</td></tr>`;
      return;
    }

    tableBody.innerHTML = filtered.map(function(p) {
      let statusClass = "success";
      const st = (p.status || "").toLowerCase();
      if (st === "pending") statusClass = "pending";
      if (st === "refunded" || st === "failed") statusClass = "alert";

      return `
        <tr>
          <td><code style="font-size:.82rem; font-weight:600;">${window.Formatters ? window.Formatters.escapeHTML(p.txnId || '') : p.txnId}</code></td>
          <td style="font-weight:600;"><a href="order-details.html?id=${p.orderId}" style="color:var(--admin-gold); text-decoration:none;">${window.Formatters ? window.Formatters.escapeHTML(p.orderId || '') : p.orderId}</a></td>
          <td>${window.Formatters ? window.Formatters.escapeHTML(p.customer || 'Customer') : p.customer}</td>
          <td style="color:var(--admin-ink-soft); font-size:.82rem;">${p.date || 'N/A'}</td>
          <td><span style="font-size:.82rem; background:var(--admin-bg); padding:.2em .6em; border-radius:4px; border:1px solid var(--admin-border);">${p.method || 'Online'}</span></td>
          <td style="font-weight:600;">${window.Formatters ? window.Formatters.formatINR(p.amount) : `₹${p.amount}`}</td>
          <td><span class="status-pill ${statusClass}">${p.status || 'Pending'}</span></td>
        </tr>
      `;
    }).join("");
  }

  document.addEventListener("DOMContentLoaded", function() {
    loadPaymentsFromAPI();

    const searchInput = document.getElementById("adminPaymentSearch");
    const methodSelect = document.getElementById("adminPaymentMethodFilter");
    const statusSelect = document.getElementById("adminPaymentStatusFilter");

    if (searchInput) searchInput.addEventListener("input", window.Helpers ? window.Helpers.debounce(function() { renderPaymentsTable(); }, 300) : function() { renderPaymentsTable(); });
    if (methodSelect) methodSelect.addEventListener("change", function() { renderPaymentsTable(); });
    if (statusSelect) statusSelect.addEventListener("change", function() { renderPaymentsTable(); });
  });
})();

