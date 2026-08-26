/* =========================================================
   LIKSHORA — Admin Shipping & Logistics Controller
   Shipment orders, courier assignment, AWB tracking & timeline
   ========================================================= */

(function() {
  let shipments = [];
  let editingShipmentId = null;

  async function loadShipmentsFromAPI() {
    if (window.AdminAPI && window.AdminAPI.getAdminShipments) {
      try {
        const res = await window.AdminAPI.getAdminShipments();
        if (res && res.success && res.data) {
          shipments = Array.isArray(res.data) ? res.data : (res.data.shipments || []);
        }
      } catch (err) {
        console.warn("Could not load shipments from API:", err);
      }
    }
    renderShipmentsTable();
  }

  function renderShipmentsTable() {
    const tableBody = document.getElementById("adminShippingTableBody");
    const countEl = document.getElementById("adminShippingCount");
    if (!tableBody) return;

    const query = document.getElementById("adminShippingSearch") ? document.getElementById("adminShippingSearch").value.trim().toLowerCase() : "";
    const statusFilter = document.getElementById("adminShippingStatusFilter") ? document.getElementById("adminShippingStatusFilter").value : "all";

    let filtered = shipments.filter(function(s) {
      const ord = (s.orderNumber || "").toLowerCase();
      const cust = (s.customer || "").toLowerCase();
      const awb = (s.awb || "").toLowerCase();
      const matchQ = !query || ord.includes(query) || cust.includes(query) || awb.includes(query);
      const matchS = statusFilter === "all" || (s.status || "").toLowerCase() === statusFilter.toLowerCase();
      return matchQ && matchS;
    });

    if (countEl) countEl.textContent = `Showing ${filtered.length} shipments`;

    if (filtered.length === 0) {
      tableBody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:3em; color:var(--admin-ink-soft);">No shipment orders found</td></tr>`;
      return;
    }

    tableBody.innerHTML = filtered.map(function(s) {
      let statusPillClass = "pending";
      const st = (s.status || "").toLowerCase();
      if (st === "delivered" || st === "shipped") statusPillClass = "success";
      if (st === "processing" || st === "pickup_scheduled") statusPillClass = "alert";

      return `
        <tr data-id="${s.orderNumber}">
          <td><strong style="font-size:.9rem;">${window.Formatters ? window.Formatters.escapeHTML(s.orderNumber || '') : s.orderNumber}</strong></td>
          <td>${window.Formatters ? window.Formatters.escapeHTML(s.customer || 'Customer') : s.customer}</td>
          <td>
            <div style="font-size:.86rem; font-weight:600;">${window.Formatters ? window.Formatters.escapeHTML(s.courier || 'Shiprocket Partner') : s.courier}</div>
            <div style="font-size:.76rem; color:var(--admin-ink-soft);">AWB: ${window.Formatters ? window.Formatters.escapeHTML(s.awb || 'Pending AWB') : s.awb}</div>
          </td>
          <td style="font-size:.84rem;">${s.estDelivery || 'Pending'}</td>
          <td style="max-width:220px; font-size:.8rem; color:var(--admin-ink-soft);">${window.Formatters ? window.Formatters.escapeHTML(s.address || 'N/A') : s.address}</td>
          <td><span class="status-pill ${statusPillClass}">${s.status || 'Processing'}</span></td>
          <td style="text-align:right;">
            <div style="display:flex; gap:.4em; justify-content:flex-end;">
              <button type="button" class="btn-admin-secondary" style="padding:.3em .6em; font-size:.76rem;" data-timeline="${s.orderNumber}">Timeline</button>
              <button type="button" class="btn-admin-secondary" style="padding:.3em .6em; font-size:.76rem;" data-edit-shipment="${s.orderNumber}">Update AWB</button>
            </div>
          </td>
        </tr>
      `;
    }).join("");
  }

  function initEditShipmentModal() {
    const saveBtn = document.getElementById("saveShipmentDetailsBtn");
    if (!saveBtn) return;

    saveBtn.addEventListener("click", function() {
      if (!editingShipmentId) return;

      const s = shipments.find(function(item) { return item.orderNumber === editingShipmentId; });
      if (s) {
        s.courier = document.getElementById("editCourierPartner").value.trim();
        s.awb = document.getElementById("editAwbNumber").value.trim();
        s.estDelivery = document.getElementById("editEstDelivery").value.trim();
        s.status = document.getElementById("editShipmentStatus").value;

        renderShipmentsTable();
        if (window.Modal) window.Modal.close("editShippingModal");
        if (window.Toast) window.Toast.show(`Shipment details updated for ${s.orderNumber}`);
      }
    });
  }

  document.addEventListener("DOMContentLoaded", function() {
    loadShipmentsFromAPI();
    initEditShipmentModal();

    const searchInput = document.getElementById("adminShippingSearch");
    const statusSelect = document.getElementById("adminShippingStatusFilter");

    if (searchInput) searchInput.addEventListener("input", window.Helpers ? window.Helpers.debounce(function() { renderShipmentsTable(); }, 300) : function() { renderShipmentsTable(); });
    if (statusSelect) statusSelect.addEventListener("change", function() { renderShipmentsTable(); });

    const tableBody = document.getElementById("adminShippingTableBody");
    if (tableBody) {
      tableBody.addEventListener("click", function(e) {
        const timelineBtn = e.target.closest("[data-timeline]");
        const editBtn = e.target.closest("[data-edit-shipment]");

        if (timelineBtn) {
          const id = timelineBtn.dataset.timeline;
          const s = shipments.find(function(item) { return item.orderNumber === id; });
          if (s && window.Modal) {
            const titleEl = document.getElementById("timelineModalTitle");
            const bodyEl = document.getElementById("timelineModalBody");
            if (titleEl) titleEl.textContent = `Shipment Timeline — ${s.orderNumber}`;
            if (bodyEl) {
              const timelineList = s.timeline || [
                { title: "Order Placed", date: s.created_at ? new Date(s.created_at).toLocaleString() : "Confirmed", completed: true },
                { title: "Processing & Fulfillment", date: s.status || "In Progress", completed: s.status !== "Processing" },
                { title: "Out for Delivery", date: "Pending", completed: s.status === "Delivered" },
                { title: "Delivered", date: s.estDelivery || "Pending", completed: s.status === "Delivered" }
              ];
              bodyEl.innerHTML = `
                <p style="font-size:.88rem; margin-bottom:1.5em;"><strong>Courier:</strong> ${s.courier} | <strong>AWB:</strong> ${s.awb}</p>
                <div style="display:flex; flex-direction:column; gap:1em;">
                  ${timelineList.map(function(t, idx) {
                    const stepNum = idx + 1;
                    const isCompleted = t.completed;
                    const circleBg = isCompleted ? 'var(--admin-success)' : 'var(--admin-border)';
                    const textColor = isCompleted ? 'var(--admin-ink)' : 'var(--admin-ink-soft)';
                    return `
                      <div style="display:flex; items-center; gap:1em;">
                        <div style="width:28px; height:28px; border-radius:50%; background:${circleBg}; color:white; font-size:.8rem; font-weight:600; display:flex; align-items:center; justify-content:center; flex-shrink:0;">${stepNum}</div>
                        <div style="color:${textColor};">
                          <strong style="font-size:.9rem;">${t.title}</strong>
                          <p style="margin:0; font-size:.76rem;">${t.date}</p>
                        </div>
                      </div>
                    `;
                  }).join("")}
                </div>
              `;
            }
            window.Modal.open("shippingTimelineModal");
          }
        }

        if (editBtn) {
          editingShipmentId = editBtn.dataset.editShipment;
          const s = shipments.find(function(item) { return item.orderNumber === editingShipmentId; });
          if (s) {
            document.getElementById("editCourierPartner").value = s.courier || "";
            document.getElementById("editAwbNumber").value = s.awb || "";
            document.getElementById("editEstDelivery").value = s.estDelivery || "";
            document.getElementById("editShipmentStatus").value = s.status || "Processing";
            if (window.Modal) window.Modal.open("editShippingModal");
          }
        }
      });
    }
  });
})();

