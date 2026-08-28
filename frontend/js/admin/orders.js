/* =========================================================
   LIKSHORA — Admin Orders & Fulfillment Controller
   Order table, search, filter, pagination & order detail status updates
   Connected directly to real database order records via REST API
   ========================================================= */

(function() {
  let currentPage = 1;
  const itemsPerPage = 10;

  function getOrderIdFromURL() {
    const params = new URLSearchParams(window.location.search);
    return params.get("id");
  }

  async function renderOrdersTable() {
    const tableBody = document.getElementById("adminOrdersTableBody");
    const countEl = document.getElementById("adminOrdersCount");
    if (!tableBody) return;

    const query = document.getElementById("adminOrderSearch") ? document.getElementById("adminOrderSearch").value.trim().toLowerCase() : "";
    const statusFilter = document.getElementById("adminOrderStatusFilter") ? document.getElementById("adminOrderStatusFilter").value : "all";

    let fetchedOrders = [];
    if (window.AdminAPI && window.AdminAPI.getAdminOrders) {
      try {
        const res = await window.AdminAPI.getAdminOrders();
        if (res.success && res.data) {
          fetchedOrders = Array.isArray(res.data) ? res.data : (res.data.orders || []);
        }
      } catch (err) {
        console.warn("Could not fetch admin orders from API:", err);
      }
    }

    let filtered = fetchedOrders.filter(function(o) {
      const orderNum = o.order_number || o.orderNumber || String(o.id);
      const custName = o.customer ? o.customer.name : (o.user ? o.user.name : (o.shipping_address ? o.shipping_address.full_name : (o.contact ? o.contact.name : "Customer")));
      const matchQ = !query || orderNum.toLowerCase().includes(query) || (custName && custName.toLowerCase().includes(query));
      const matchS = statusFilter === "all" || (o.order_status && o.order_status.toLowerCase() === statusFilter.toLowerCase()) || (o.status && o.status.toLowerCase() === statusFilter.toLowerCase());
      return matchQ && matchS;
    });

    if (countEl) countEl.textContent = `Showing ${filtered.length} orders`;

    if (filtered.length === 0) {
      const emptyText = fetchedOrders.length === 0 ? "No orders yet." : "No orders match the selected search or filter.";
      tableBody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:3em; color:var(--admin-ink-soft);">${emptyText}</td></tr>`;
      return;
    }

    tableBody.innerHTML = filtered.map(function(o) {
      const orderNum = o.order_number || o.orderNumber || String(o.id);
      const orderId = o.id || orderNum;

      // 1. Customer Name & Email
      const custName = o.customer ? o.customer.name : (o.user ? o.user.name : (o.shipping_address ? o.shipping_address.full_name : (o.contact ? o.contact.name : "Customer")));
      const custEmail = o.customer ? o.customer.email : (o.user ? o.user.email : (o.contact ? o.contact.email : ""));

      // 2. Ordered Product(s)
      const items = o.items || o.order_items || [];
      let productsHTML = "<span style='color:var(--admin-ink-soft); font-size:.84rem;'>No products</span>";
      if (items.length > 0) {
        productsHTML = items.map(function(item) {
          const prodName = item.product_name || (item.product ? item.product.name : (item.name || "Product"));
          const qty = item.quantity || item.qty || 1;
          const price = item.unit_price !== undefined ? item.unit_price : (item.price || 0);
          let rawImg = item.image_url || item.image || (item.product ? (item.product.image_url || item.product.image) : null);
          let imgPath = window.Formatters && window.Formatters.formatProductImage ? window.Formatters.formatProductImage(rawImg, true) : rawImg;

          return `
            <div style="display:flex; align-items:center; gap:.6em; margin-bottom:.3em;">
              ${imgPath ? `<div style="width:28px; aspect-ratio:3/4; border-radius:3px; overflow:hidden; background:var(--sand-deep); flex-shrink:0;">
                <img src="${imgPath}" style="width:100%; height:100%; object-fit:cover;">
              </div>` : ''}
              <div style="font-size:.84rem; line-height:1.2;">
                <strong style="color:var(--admin-ink);">${window.Formatters.escapeHTML(prodName)}</strong>
                <span style="color:var(--admin-ink-soft); font-size:.78rem;"> &times; ${qty} (${window.Formatters.formatINR(price)})</span>
              </div>
            </div>
          `;
        }).join("");
      }

      // 3. Price (Total Amount)
      const totalAmount = o.total_amount !== undefined ? o.total_amount : (o.grand_total !== undefined ? o.grand_total : (o.grandTotal || 0));

      // 4. Payment Method
      let payMethod = o.payment_method || (o.payments && o.payments.length > 0 ? o.payments[0].payment_method : "COD");
      payMethod = String(payMethod).toUpperCase();

      // 5. Delivery Address Snapshot
      let addrStr = "No address on file";
      if (o.shipping_address && typeof o.shipping_address === "object") {
        const sa = o.shipping_address;
        const parts = [
          sa.full_name,
          [sa.address_line1, sa.address_line2].filter(Boolean).join(", "),
          sa.city,
          sa.state ? (sa.postal_code ? `${sa.state} - ${sa.postal_code}` : sa.state) : sa.postal_code,
          sa.phone ? `Ph: ${sa.phone}` : ""
        ].filter(Boolean);
        if (parts.length > 0) addrStr = parts.join(", ");
      } else if (o.shipping_address_snapshot) {
        try {
          const snap = typeof o.shipping_address_snapshot === 'string' ? JSON.parse(o.shipping_address_snapshot) : o.shipping_address_snapshot;
          const parts = [
            snap.full_name || snap.recipient,
            [snap.address_line1 || snap.street, snap.address_line2].filter(Boolean).join(", "),
            snap.city,
            snap.state ? (snap.postal_code || snap.pincode ? `${snap.state} - ${snap.postal_code || snap.pincode}` : snap.state) : (snap.postal_code || snap.pincode),
            snap.phone ? `Ph: ${snap.phone}` : ""
          ].filter(Boolean);
          if (parts.length > 0) addrStr = parts.join(", ");
        } catch(e) {
          addrStr = o.shipping_address_snapshot;
        }
      } else if (o.shipping_address_line1) {
        addrStr = `${o.shipping_address_line1}, ${o.shipping_city || ""} ${o.shipping_postal_code || ""}`.trim();
      }

      return `
        <tr data-id="${orderNum}">
          <td><strong style="font-size:.9rem; color:var(--admin-primary);">${window.Formatters.escapeHTML(orderNum)}</strong></td>
          <td>
            <div>
              <strong style="font-size:.88rem;">${window.Formatters.escapeHTML(custName)}</strong>
              ${custEmail ? `<p style="margin:0; font-size:.74rem; color:var(--admin-ink-soft);">${window.Formatters.escapeHTML(custEmail)}</p>` : ''}
            </div>
          </td>
          <td>${productsHTML}</td>
          <td style="font-weight:600; color:var(--admin-ink);">${window.Formatters.formatINR(totalAmount)}</td>
          <td><span class="status-pill success" style="font-size:.76rem;">${window.Formatters.escapeHTML(payMethod)}</span></td>
          <td style="font-size:.82rem; color:var(--admin-ink-soft); max-width:200px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${window.Formatters.escapeHTML(addrStr)}">${window.Formatters.escapeHTML(addrStr)}</td>
          <td style="text-align:right;">
            <a href="order-details.html?id=${orderId}" class="btn-admin-secondary" style="padding:.3em .7em; font-size:.78rem; text-decoration:none;">View Details &rarr;</a>
          </td>
        </tr>
      `;
    }).join("");
  }

  async function renderOrderDetailsPage() {
    const orderId = getOrderIdFromURL();
    if (!orderId) return;

    let order = null;
    if (window.AdminAPI && window.AdminAPI.getAdminOrderById) {
      try {
        const res = await window.AdminAPI.getAdminOrderById(orderId);
        if (res.success && res.data) {
          order = res.data.order || res.data;
        }
      } catch (err) {
        console.warn("Could not fetch order detail from getAdminOrderById API:", err);
      }
    }

    if (!order && window.AdminAPI && window.AdminAPI.getAdminOrders) {
      try {
        const res = await window.AdminAPI.getAdminOrders();
        if (res.success && res.data) {
          const list = Array.isArray(res.data) ? res.data : (res.data.orders || []);
          order = list.find(function(o) { return String(o.id) === String(orderId) || String(o.order_number) === String(orderId); });
        }
      } catch (err) {
        console.warn("Could not fetch admin order detail from list API:", err);
      }
    }

    if (!order && window.OrderAPI && window.OrderAPI.getOrderById) {
      try {
        const res = await window.OrderAPI.getOrderById(orderId);
        if (res.success && res.data) {
          order = res.data.order || res.data;
        }
      } catch (err) {
        console.warn("Could not fetch order detail from API:", err);
      }
    }

    if (!order) return;

    const orderNum = order.order_number || order.orderNumber || String(order.id);
    const numericId = order.id;

    const titleEl = document.getElementById("adminOrderDetailTitle");
    const dateEl = document.getElementById("adminOrderDetailDate");
    const statusSelect = document.getElementById("adminOrderStatusSelect");
    const carrierInput = document.getElementById("adminOrderCarrierInput");
    const customerBox = document.getElementById("adminOrderCustomerBox");
    const addressBox = document.getElementById("adminOrderAddressBox");
    const itemsBody = document.getElementById("adminOrderItemsBody");
    const subtotalEl = document.getElementById("adminOrderSubtotal");
    const shippingEl = document.getElementById("adminOrderShipping");
    const totalEl = document.getElementById("adminOrderGrandTotal");

    if (titleEl) titleEl.textContent = "Order #" + orderNum;
    if (dateEl) dateEl.textContent = "Placed on " + (order.created_at ? new Date(order.created_at).toLocaleDateString("en-IN") : (order.date || "Today"));
    if (statusSelect) statusSelect.value = (order.order_status || order.status || "pending").toLowerCase();
    if (carrierInput) carrierInput.value = order.carrier || (order.shipment ? order.shipment.courier_name : "");

    const custName = order.customer ? order.customer.name : (order.user ? order.user.name : (order.shipping_address ? order.shipping_address.full_name : (order.contact ? order.contact.name : "Customer")));
    const custEmail = order.customer ? order.customer.email : (order.user ? order.user.email : (order.contact ? order.contact.email : ""));
    const custPhone = order.customer ? order.customer.phone : (order.user ? order.user.phone : (order.shipping_address ? order.shipping_address.phone : (order.contact ? order.contact.phone : "")));

    if (customerBox) {
      customerBox.innerHTML = `
        <strong>Name:</strong> ${window.Formatters.escapeHTML(custName)}<br>
        ${custEmail ? `<strong>Email:</strong> ${window.Formatters.escapeHTML(custEmail)}<br>` : ''}
        ${custPhone ? `<strong>Phone:</strong> +91 ${window.Formatters.escapeHTML(custPhone)}` : ''}
      `;
    }

    if (addressBox) {
      if (order.shipping_address && typeof order.shipping_address === "object") {
        const sa = order.shipping_address;
        addressBox.innerHTML = `
          <strong>Recipient:</strong> ${window.Formatters.escapeHTML(sa.full_name || custName)}<br>
          ${window.Formatters.escapeHTML([sa.address_line1, sa.address_line2].filter(Boolean).join(", "))}<br>
          ${window.Formatters.escapeHTML(sa.city)}, ${window.Formatters.escapeHTML(sa.state)} - ${window.Formatters.escapeHTML(sa.postal_code)}<br>
          ${sa.phone ? `<strong>Phone:</strong> +91 ${window.Formatters.escapeHTML(sa.phone)}` : ''}
        `;
      } else if (order.address) {
        const a = order.address;
        addressBox.innerHTML = `
          <strong>Recipient:</strong> ${window.Formatters.escapeHTML(a.recipient || a.name || custName)}<br>
          ${window.Formatters.escapeHTML(a.street || a.address_line1 || '')}, ${window.Formatters.escapeHTML(a.city)}, ${window.Formatters.escapeHTML(a.state)} - ${window.Formatters.escapeHTML(a.pincode)}
        `;
      }
    }

    const orderItemsList = order.items || order.order_items || [];
    if (itemsBody) {
      itemsBody.innerHTML = orderItemsList.map(function(item) {
        const prodName = item.product_name || (item.product ? item.product.name : (item.name || "Product"));
        const price = item.unit_price !== undefined ? item.unit_price : (item.price || 0);
        const qty = item.quantity || item.qty || 1;
        let rawImg = item.image_url || item.image || (item.product ? item.product.image_url : null);
        let imgPath = window.Formatters && window.Formatters.formatProductImage ? window.Formatters.formatProductImage(rawImg, true) : rawImg;

        return `
          <tr>
            <td>
              <div style="display:flex; align-items:center; gap:1em;">
                <div style="width:40px; aspect-ratio:3/4; border-radius:4px; overflow:hidden; background:var(--sand-deep); flex-shrink:0;">
                  ${imgPath ? '<img src="' + imgPath + '" style="width:100%; height:100%; object-fit:cover;">' : ''}
                </div>
                <strong>${window.Formatters.escapeHTML(prodName)}</strong>
              </div>
            </td>
            <td>${window.Formatters.formatINR(price)}</td>
            <td>${qty}</td>
            <td style="text-align:right; font-weight:600;">${window.Formatters.formatINR(price * qty)}</td>
          </tr>
        `;
      }).join("");
    }

    const subtotalAmount = order.subtotal !== undefined ? order.subtotal : order.total_amount;
    const shippingFee = order.shipping_fee !== undefined ? order.shipping_fee : (order.shipping_amount || 0);
    const grandTotalAmount = order.total_amount !== undefined ? order.total_amount : order.grand_total;

    if (subtotalEl) subtotalEl.textContent = window.Formatters.formatINR(subtotalAmount);
    if (shippingEl) shippingEl.textContent = (shippingFee === 0) ? "FREE" : window.Formatters.formatINR(shippingFee);
    if (totalEl) totalEl.textContent = window.Formatters.formatINR(grandTotalAmount);

    // Save status update button & Shiprocket dispatch
    const updateBtn = document.getElementById("updateOrderStatusBtn");
    if (updateBtn) {
      updateBtn.addEventListener("click", async function() {
        const newStatus = statusSelect.value;
        if (window.AdminAPI && window.AdminAPI.updateOrderStatus) {
          const res = await window.AdminAPI.updateOrderStatus(numericId || orderId, newStatus);
          if (res.success) {
            if (window.Toast) window.Toast.show("Order status updated!");
            return;
          } else {
            alert("Status update failed: " + (res.error || res.message || "Invalid status transition"));
          }
        }
      });
    }

    // Shiprocket Order Fulfillment Dispatch button
    const shiprocketBtn = document.getElementById("adminFulfillShiprocketBtn");
    if (shiprocketBtn) {
      shiprocketBtn.addEventListener("click", async function() {
        shiprocketBtn.disabled = true;
        shiprocketBtn.textContent = "Dispatching via Shiprocket...";
        if (window.AdminAPI && window.AdminAPI.fulfillShiprocketOrder) {
          const res = await window.AdminAPI.fulfillShiprocketOrder(numericId || orderId);
          if (res.success) {
            if (window.Toast) window.Toast.show("Shiprocket shipment created & AWB generated!");
            location.reload();
            return;
          } else {
            alert("Shiprocket dispatch error: " + (res.error || "Failed to create shipment"));
          }
        }
        shiprocketBtn.disabled = false;
        shiprocketBtn.textContent = "Dispatch Shiprocket Order";
      });
    }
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
    renderOrdersTable();
    renderOrderDetailsPage();

    const searchInput = document.getElementById("adminOrderSearch");
    const statusSelect = document.getElementById("adminOrderStatusFilter");

    if (searchInput) searchInput.addEventListener("input", window.Helpers ? window.Helpers.debounce(function() { currentPage = 1; renderOrdersTable(); }, 300) : function() { renderOrdersTable(); });
    if (statusSelect) statusSelect.addEventListener("change", function() { currentPage = 1; renderOrdersTable(); });
  });
})();
