/* =========================================================
   LIKSHORA — Customer Profile Controller
   User info sync, personal info updates, address CRUD, order history,
   review submissions & session logout
   ========================================================= */

(function() {
  const CURRENT_USER_KEY = "rv_current_user";
  let currentUser = window.StorageUtils ? window.StorageUtils.readJSON(CURRENT_USER_KEY, null) : null;
  const ADDRESSES_KEY = currentUser && currentUser.email ? "rv_addresses_" + currentUser.email : "rv_addresses";
  const ORDERS_KEY = "rv_orders";
  const REVIEWS_KEY = "rv_reviews";
  const WISHLIST_KEY = "rv_wishlist";

  let addresses = window.StorageUtils ? window.StorageUtils.readJSON(ADDRESSES_KEY, []) : [];
  let orders = window.StorageUtils ? window.StorageUtils.readJSON(ORDERS_KEY, []) : [];
  let reviews = window.StorageUtils ? window.StorageUtils.readJSON(REVIEWS_KEY, []) : [];

  function syncProfileSidebar() {
    if (!currentUser) return;
    const avatarEl = document.getElementById("sidebarInitials") || document.getElementById("profileAvatar");
    const nameEl = document.getElementById("sidebarName") || document.getElementById("profileSidebarName");
    const emailEl = document.getElementById("sidebarEmail") || document.getElementById("profileSidebarEmail");

    const initials = window.Formatters ? window.Formatters.getInitials(currentUser.name || "Customer") : "C";

    if (nameEl) nameEl.textContent = currentUser.name || "Customer";
    if (emailEl) emailEl.textContent = currentUser.email || "customer@example.com";
    if (avatarEl) avatarEl.textContent = initials;
  }

  function initPersonalInformationPage() {
    const form = document.getElementById("personalInfoForm");
    if (!form) return;

    const firstNameInput = document.getElementById("infoFirstName");
    const lastNameInput = document.getElementById("infoLastName");
    const emailInput = document.getElementById("infoEmail");
    const phoneInput = document.getElementById("infoPhone");

    if (currentUser) {
      const nameParts = (currentUser.name || "").split(" ");
      if (firstNameInput) firstNameInput.value = nameParts[0] || "";
      if (lastNameInput) lastNameInput.value = nameParts.slice(1).join(" ") || "";
      if (emailInput) emailInput.value = currentUser.email || "";
      if (phoneInput) phoneInput.value = currentUser.phone || "";
    }

    form.addEventListener("submit", function(e) {
      e.preventDefault();

      const fn = firstNameInput ? firstNameInput.value.trim() : "";
      const ln = lastNameInput ? lastNameInput.value.trim() : "";
      const email = emailInput ? emailInput.value.trim() : "";
      const phone = phoneInput ? phoneInput.value.trim() : "";

      if (!fn || !email || !phone) {
        if (window.Toast) window.Toast.show("Please fill out required fields.");
        return;
      }

      currentUser.name = (fn + (ln ? " " + ln : "")).trim();
      currentUser.email = email;
      currentUser.phone = phone;

      if (window.StorageUtils) {
        window.StorageUtils.writeJSON(CURRENT_USER_KEY, currentUser);
        const registered = window.StorageUtils.readJSON("rv_registered_users", []);
        const idx = registered.findIndex(function(u) { return u.id === currentUser.id || u.email === currentUser.email; });
        if (idx !== -1) {
          registered[idx] = Object.assign({}, registered[idx], currentUser);
          window.StorageUtils.writeJSON("rv_registered_users", registered);
        }
      }

      syncProfileSidebar();
      if (window.NavbarComponent) {
        window.NavbarComponent.updateUserAvatar(currentUser);
      }

      if (window.Toast) window.Toast.show("Personal information updated successfully!", "success");
      if (personalAutosave) personalAutosave.clear();
    });
    var personalAutosave = null;
    setTimeout(function() {
      if (window.Autosave && currentUser) {
        personalAutosave = window.Autosave.attach(form, { key: "lk_draft_profile_" + (currentUser.id || currentUser.email || "user") });
      }
    }, 100);
  }

  function renderAddressesPage() {
    const grid = document.getElementById("addressGrid") || document.getElementById("addressesGrid");
    if (!grid) return;

    if (!addresses || addresses.length === 0) {
      grid.innerHTML = `<p style="grid-column:1/-1; color:var(--ink-soft); font-size:.9rem;">No saved addresses found. Add a new delivery destination below.</p>`;
      return;
    }

    grid.innerHTML = addresses.map(function(addr) {
      const fullStreet = addr.street + (addr.flat ? ", " + addr.flat : "");
      return `
        <div class="address-box ${addr.isDefault ? 'default-address' : ''}" style="border:1px solid var(--stone); border-radius:var(--radius-sm); padding:1.2em; background:var(--white);">
          ${addr.isDefault ? '<span class="default-badge" style="background:var(--gold); color:var(--white); font-size:.72rem; padding:.2em .6em; border-radius:var(--radius-xs); text-transform:uppercase; font-weight:600;">Default</span>' : ''}
          <div style="margin-top:.4em;">
            <h4 style="margin:0 0 .3em; font-size:1rem; font-family:var(--font-display);">${window.Formatters ? window.Formatters.escapeHTML(addr.name || 'Address') : addr.name} — ${window.Formatters ? window.Formatters.escapeHTML(addr.recipient || currentUser.name) : addr.recipient}</h4>
            <p style="margin:0; font-size:.86rem; color:var(--ink-soft); line-height:1.45;">
              ${window.Formatters ? window.Formatters.escapeHTML(fullStreet) : fullStreet}, ${window.Formatters ? window.Formatters.escapeHTML(addr.city) : addr.city}, ${window.Formatters ? window.Formatters.escapeHTML(addr.state) : addr.state} - ${window.Formatters ? window.Formatters.escapeHTML(addr.pincode) : addr.pincode}
            </p>
            <p style="margin-top:.3em; font-size:.78rem; color:var(--stone);">Mobile: +91 ${window.Formatters ? window.Formatters.escapeHTML(addr.phone || currentUser.phone) : addr.phone}</p>
          </div>
          <div style="display:flex; gap:.6em; margin-top:.8em;">
            ${!addr.isDefault ? '<button class="btn btn-outline" style="padding:.3em .7em; font-size:.78rem;" data-set-default="' + addr.id + '">Set Default</button>' : ''}
            <button class="btn btn-outline" style="padding:.3em .7em; font-size:.78rem; color:var(--rust); border-color:var(--stone);" data-delete-addr="${addr.id}">Delete</button>
          </div>
        </div>
      `;
    }).join("");
  }

  function initAddressesPage() {
    renderAddressesPage();

    const grid = document.getElementById("addressGrid") || document.getElementById("addressesGrid");
    if (grid) {
      grid.addEventListener("click", function(e) {
        const defaultBtn = e.target.closest("[data-set-default]");
        const deleteBtn = e.target.closest("[data-delete-addr]");

        if (defaultBtn) {
          const id = defaultBtn.dataset.setDefault;
          addresses.forEach(function(a) { a.isDefault = (a.id === id); });
          if (window.StorageUtils) window.StorageUtils.writeJSON(ADDRESSES_KEY, addresses);
          renderAddressesPage();
          if (window.Toast) window.Toast.show("Default address updated!");
        }

        if (deleteBtn) {
          const id = deleteBtn.dataset.deleteAddr;
          addresses = addresses.filter(function(a) { return a.id !== id; });
          if (window.StorageUtils) window.StorageUtils.writeJSON(ADDRESSES_KEY, addresses);
          renderAddressesPage();
          if (window.Toast) window.Toast.show("Address deleted");
        }
      });
    }

    const addBtn = document.getElementById("addAddressBtn") || document.getElementById("addAddressModalBtn");
    const modalId = document.getElementById("addressModalOverlay") ? "addressModalOverlay" : "addAddressModal";

    if (addBtn) {
      addBtn.addEventListener("click", function() {
        if (window.Modal) window.Modal.open(modalId);
      });
    }

    const closeBtn = document.getElementById("addressModalClose");
    if (closeBtn) {
      closeBtn.addEventListener("click", function() {
        if (window.Modal) window.Modal.close(modalId);
      });
    }

    const form = document.getElementById("addressForm");
    const saveBtn = document.getElementById("saveAddressModalBtn");

    function saveAddress(e) {
      if (e) e.preventDefault();

      const label = (document.getElementById("addrLabel") || document.getElementById("modalAddrTitle")).value.trim() || "Saved Address";
      const recipient = (document.getElementById("addrName") || document.getElementById("modalAddrRecipient")).value.trim() || currentUser.name;
      const phone = (document.getElementById("addrPhone") || document.getElementById("modalAddrPhone")).value.trim() || currentUser.phone;
      const flat = document.getElementById("addrFlat") ? document.getElementById("addrFlat").value.trim() : "";
      const street = (document.getElementById("addrStreet") || document.getElementById("modalAddrStreet")).value.trim();
      const city = (document.getElementById("addrCity") || document.getElementById("modalAddrCity")).value.trim();
      const state = (document.getElementById("addrState") || document.getElementById("modalAddrState")).value.trim();
      const pincode = (document.getElementById("addrPincode") || document.getElementById("modalAddrPincode")).value.trim();
      const isDefaultCheckbox = document.getElementById("addrDefault");
      const setAsDefault = isDefaultCheckbox ? isDefaultCheckbox.checked : (addresses.length === 0);

      if (!street || !city || !state || !pincode) {
        if (window.Toast) window.Toast.show("Please fill out all required address fields.");
        return;
      }

      if (setAsDefault) {
        addresses.forEach(function(a) { a.isDefault = false; });
      }

      const newAddr = {
        id: "addr_" + Date.now(),
        name: label,
        recipient: recipient,
        phone: phone,
        flat: flat,
        street: street,
        city: city,
        state: state,
        pincode: pincode,
        isDefault: setAsDefault || addresses.length === 0
      };

      addresses.push(newAddr);
      if (window.StorageUtils) window.StorageUtils.writeJSON(ADDRESSES_KEY, addresses);
      renderAddressesPage();
      if (window.Modal) window.Modal.close(modalId);
      if (window.Toast) window.Toast.show("Address saved successfully!");
    }

    if (form) {
      form.addEventListener("submit", saveAddress);
    } else if (saveBtn) {
      saveBtn.addEventListener("click", saveAddress);
    }
  }

  async function renderOrdersPage() {
    const listWrap = document.getElementById("ordersContainer") || document.getElementById("ordersListWrap");
    const emptyNotice = document.getElementById("emptyOrdersState");

    if (!listWrap) return;

    listWrap.innerHTML = `
      <div style="text-align:center; padding:2.5em 0; color:var(--ink-soft);">
        <p style="font-size:.92rem;">Fetching your order history...</p>
      </div>
    `;

    let customerOrders = [];

    // 1. Fetch real orders from backend API
    if (window.OrderAPI && window.OrderAPI.getUserOrders) {
      try {
        const res = await window.OrderAPI.getUserOrders();
        if (res && res.success && Array.isArray(res.data)) {
          customerOrders = res.data;
        }
      } catch (err) {
        console.warn("Could not fetch user orders from API:", err);
      }
    }

    // 2. Fallback to local stored orders if API returned empty / unavailable
    if ((!customerOrders || customerOrders.length === 0) && currentUser) {
      const storedOrders = window.StorageUtils ? window.StorageUtils.readJSON(ORDERS_KEY, []) : [];
      customerOrders = storedOrders.filter(function(o) {
        return !o.user_id || !currentUser.id || String(o.user_id) === String(currentUser.id) || o.userEmail === currentUser.email;
      });

      const lastOrder = window.StorageUtils ? window.StorageUtils.readJSON("rv_last_order", null) : null;
      if (lastOrder && customerOrders.length === 0) {
        customerOrders = [lastOrder];
      }
    }

    // Update Overview Stats order count
    const statOrders = document.getElementById("statOrdersCount");
    if (statOrders) statOrders.textContent = customerOrders.length;

    if (!customerOrders || customerOrders.length === 0) {
      if (emptyNotice) {
        emptyNotice.classList.remove("hidden");
        listWrap.innerHTML = "";
      } else {
        listWrap.innerHTML = `
          <div class="empty-cart-state" style="padding:2.5em 0; text-align:center;">
            <div class="empty-cart-icon"></div>
            <h2 class="empty-cart-title" style="font-family:var(--font-display); font-size:1.3rem; margin-bottom:.4em;">No orders placed yet</h2>
            <p class="empty-cart-text" style="color:var(--ink-soft); font-size:.88rem;">Explore our collection of handpicked kurtas to place your first order.</p>
            <a href="../customer/products.html" class="btn btn-primary" style="margin-top:1.2em; display:inline-block; padding:.6em 1.4em;">Browse Catalog</a>
          </div>
        `;
      }
      return;
    }

    if (emptyNotice) {
      emptyNotice.classList.add("hidden");
    }

    listWrap.innerHTML = customerOrders.map(function(order) {
      const orderNum = order.order_number || order.orderNumber || ("ORD-" + (order.id || "1001"));

      // Format Order Date (locale & timezone aware)
      let orderDate = "Recent";
      if (order.created_at) {
        try {
          orderDate = window.Formatters && window.Formatters.formatDate
            ? window.Formatters.formatDate(order.created_at)
            : new Date(order.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
        } catch (e) {
          orderDate = order.created_at;
        }
      } else if (order.date) {
        orderDate = order.date;
      }

      // Format Order Total
      const totalVal = order.total_amount !== undefined ? order.total_amount : (order.grandTotal !== undefined ? order.grandTotal : 0);
      const totalFormatted = window.Formatters ? window.Formatters.formatINR(totalVal) : "₹" + totalVal;

      // Payment Method Display
      let rawMethod = (order.payment_method || order.paymentMethod || "").toLowerCase();
      let paymentLabel = "Cash on Delivery (COD)";
      if (rawMethod.includes("online") || rawMethod.includes("razorpay")) {
        paymentLabel = "Razorpay / Online Payment";
      } else if (rawMethod.includes("cod")) {
        paymentLabel = "Cash on Delivery (COD)";
      } else if (rawMethod) {
        paymentLabel = rawMethod.toUpperCase();
      }

      // Order Status Display
      const statusRaw = order.order_status || order.status || "confirmed";
      const statusFormatted = statusRaw.charAt(0).toUpperCase() + statusRaw.slice(1);

      // Render Order Items
      let itemsArray = order.items || order.order_items || [];
      let itemsHTML = "";

      if (itemsArray && itemsArray.length > 0) {
        itemsHTML = itemsArray.map(function(item) {
          const itemName = item.product_name || item.name || "Kurta Item";
          const itemQty = item.quantity || item.qty || 1;
          const itemPrice = item.unit_price !== undefined ? item.unit_price : (item.price !== undefined ? item.price : 0);
          const itemPriceFormatted = window.Formatters ? window.Formatters.formatINR(itemPrice) : "₹" + itemPrice;
          const itemSubtotal = item.subtotal !== undefined ? item.subtotal : (itemPrice * itemQty);
          const itemSubtotalFormatted = window.Formatters ? window.Formatters.formatINR(itemSubtotal) : "₹" + itemSubtotal;

          // Source Product Image Extraction
          let rawImg = item.image_url || item.image || item.primary_image_url || "";
          let imgPath = window.Formatters && window.Formatters.formatProductImage ? window.Formatters.formatProductImage(rawImg, true) : rawImg;

          if (!imgPath) {
            const storedProds = window.StorageUtils ? window.StorageUtils.readJSON("rv_products", []) : [];
            const matchedProd = storedProds.find(function(p) { return p.id === item.product_id || p.sku === item.sku; });
            if (matchedProd && matchedProd.image) {
              imgPath = window.Formatters && window.Formatters.formatProductImage ? window.Formatters.formatProductImage(matchedProd.image, true) : matchedProd.image;
            }
          }

          if (!imgPath) {
            imgPath = "../../assets/images/products/product-kurti-1.jpg";
          }

          return `
            <div style="display:flex; align-items:center; gap:1em; padding:.7em 0; border-bottom:1px dashed var(--sand-deep);">
              <div style="width:52px; height:66px; border-radius:6px; overflow:hidden; flex-shrink:0; background:var(--sand-deep); border:1px solid var(--stone);">
                <img src="${imgPath}" alt="${window.Formatters ? window.Formatters.escapeHTML(itemName) : itemName}" style="width:100%; height:100%; object-fit:cover; display:block;">
              </div>
              <div style="flex:1; min-width:0;">
                <h5 style="margin:0 0 .2em; font-size:.92rem; font-family:var(--font-display); color:var(--ink); line-height:1.2;">${window.Formatters ? window.Formatters.escapeHTML(itemName) : itemName}</h5>
                <p style="margin:0; font-size:.82rem; color:var(--ink-soft);">Qty: <strong>${itemQty}</strong> &bull; ${itemPriceFormatted} each</p>
              </div>
              <div style="text-align:right; font-size:.88rem; font-weight:600; color:var(--ink); white-space:nowrap;">
                ${itemSubtotalFormatted}
              </div>
            </div>
          `;
        }).join("");
      } else {
        itemsHTML = `<p style="font-size:.88rem; color:var(--ink-soft); margin:0;">Order details saved successfully.</p>`;
      }

      const estDelivery = order.estimated_delivery || order.estimatedDelivery || "3–5 Business Days";

      return `
        <div class="checkout-section-box" style="margin-bottom:1.4em; border:1px solid var(--stone); border-radius:var(--radius-sm); padding:1.2em; background:var(--white); box-shadow:0 2px 10px rgba(52,11,16,0.04);">
          <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid var(--sand-deep); padding-bottom:.8em; margin-bottom:.8em; flex-wrap:wrap; gap:.5em;">
            <div>
              <h4 style="margin:0 0 .2em; font-size:1.05rem; font-family:var(--font-display); color:var(--ink);">Order #${window.Formatters ? window.Formatters.escapeHTML(orderNum) : orderNum}</h4>
              <span style="font-size:.78rem; color:var(--ink-soft);">Placed on ${orderDate}</span>
            </div>
            <div style="text-align:right;">
              <span class="tracking-status-badge" style="background:var(--sand-deep); color:var(--ink); padding:.25em .65em; font-size:.78rem; border-radius:var(--radius-xs); font-weight:600; border:1px solid var(--stone);">${statusFormatted}</span>
              <div style="font-family:var(--font-display); font-size:1.15rem; color:var(--gold); font-weight:600; margin-top:.2em;">${totalFormatted}</div>
            </div>
          </div>
          
          <div style="margin-bottom:.8em;">
            ${itemsHTML}
          </div>

          <div style="display:flex; justify-content:space-between; align-items:center; margin-top:.8em; padding-top:.6em; border-top:1px solid var(--sand-deep); flex-wrap:wrap; gap:.6em;">
            <div style="font-size:.82rem; color:var(--ink-soft);">
              Payment Method: <strong style="color:var(--ink);">${paymentLabel}</strong> &bull; Est. Delivery: <strong style="color:var(--ink);">${window.Formatters ? window.Formatters.escapeHTML(estDelivery) : estDelivery}</strong>
            </div>
            <div>
              <a href="../customer/order-tracking.html?order=${orderNum}" class="btn btn-outline" style="padding:.35em .9em; font-size:.82rem;">Track Package &rarr;</a>
            </div>
          </div>
        </div>
      `;
    }).join("");
  }

  function renderReviewsPage() {
    const listWrap = document.getElementById("reviewsContainer") || document.getElementById("reviewsListWrap");
    if (!listWrap) return;

    if (!reviews || reviews.length === 0) {
      listWrap.innerHTML = `<p style="color:var(--ink-soft); font-size:.9rem;">No reviews submitted yet.</p>`;
      return;
    }

    listWrap.innerHTML = reviews.map(function(r) {
      const stars = "★".repeat(r.rating || 5);
      const title = r.title ? `<h5 style="margin:.3em 0; font-size:.92rem;">${window.Formatters ? window.Formatters.escapeHTML(r.title) : r.title}</h5>` : '';
      return `
        <div class="user-review-card" style="border:1px solid var(--stone); border-radius:var(--radius-sm); padding:1.2em; background:var(--white); margin-bottom:1em;">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <h4 class="review-product-title" style="margin:0; font-size:1rem; font-family:var(--font-display);">${window.Formatters ? window.Formatters.escapeHTML(r.productName) : r.productName}</h4>
            <span style="font-size:.76rem; color:var(--stone);">${r.date}</span>
          </div>
          <div class="rating-stars" style="color:var(--gold); font-size:1rem; margin:.3em 0;">${stars}</div>
          ${title}
          <p class="review-body" style="margin:0; font-size:.88rem; color:var(--ink-soft); line-height:1.45;">${window.Formatters ? window.Formatters.escapeHTML(r.comment) : r.comment}</p>
        </div>
      `;
    }).join("");
  }

  function initReviewsPage() {
    renderReviewsPage();

    const form = document.getElementById("reviewForm");
    const writeBtn = document.getElementById("writeReviewModalBtn");
    const saveBtn = document.getElementById("saveReviewModalBtn");

    if (writeBtn) writeBtn.addEventListener("click", function() { if (window.Modal) window.Modal.open("addReviewModal"); });

    function submitReview(e) {
      if (e) e.preventDefault();

      const prodSelect = document.getElementById("reviewProduct") || document.getElementById("modalReviewProduct");
      const ratingSelect = document.getElementById("reviewRating") || document.getElementById("modalReviewRating");
      const titleInput = document.getElementById("reviewTitle");
      const commentInput = document.getElementById("reviewComment") || document.getElementById("modalReviewComment");

      const prodName = prodSelect ? prodSelect.value : "Kurta Set";
      const rating = ratingSelect ? parseInt(ratingSelect.value, 10) : 5;
      const title = titleInput ? titleInput.value.trim() : "";
      const comment = commentInput ? commentInput.value.trim() : "";

      if (!comment) {
        if (window.Toast) window.Toast.show("Please enter your review details.");
        return;
      }

      const newReview = {
        id: "rev_" + Date.now(),
        productName: prodName,
        rating: rating || 5,
        title: title,
        date: "Today",
        comment: comment
      };

      reviews.unshift(newReview);
      if (window.StorageUtils) window.StorageUtils.writeJSON(REVIEWS_KEY, reviews);
      renderReviewsPage();
      if (window.Modal) window.Modal.close("addReviewModal");
      if (window.Toast) window.Toast.show("Thank you for your feedback!");

      if (form) form.reset();
    }

    if (form) {
      form.addEventListener("submit", submitReview);
    } else if (saveBtn) {
      saveBtn.addEventListener("click", submitReview);
    }
  }

  function updateOverviewStats() {
    const statOrders = document.getElementById("statOrdersCount");
    const statWishlist = document.getElementById("statWishlistCount");
    const statCart = document.getElementById("statCartCount");
    const statAddresses = document.getElementById("statAddressesCount");

    const wishlist = window.StorageUtils ? window.StorageUtils.readJSON(WISHLIST_KEY, []) : [];
    const cart = window.StorageUtils ? window.StorageUtils.readJSON("rv_cart", []) : [];

    if (statOrders) statOrders.textContent = orders.length;
    if (statWishlist) statWishlist.textContent = wishlist.length;
    if (statCart) statCart.textContent = cart.length;
    if (statAddresses) statAddresses.textContent = addresses.length;
  }

  function checkAuthProtection() {
    if (!currentUser && window.location.pathname.includes("/pages/profile/")) {
      window.location.href = "../auth/login.html";
      return false;
    }
    return true;
  }

  function initLogout() {
    const logoutBtns = document.querySelectorAll(".logout-trigger, .logout-btn-trigger, .logout-link, #signOutBtn");
    logoutBtns.forEach(function(btn) {
      btn.addEventListener("click", function(e) {
        e.preventDefault();
        if (window.StorageUtils) {
          window.StorageUtils.writeJSON(CURRENT_USER_KEY, null);
          const CONFIG_USER_KEY = (window.RV_CONFIG && window.RV_CONFIG.STORAGE_KEYS && window.RV_CONFIG.STORAGE_KEYS.USER) || "rv_current_user";
          window.StorageUtils.writeJSON(CONFIG_USER_KEY, null);
          window.StorageUtils.writeJSON("rv_cart", []);
        }
        if (window.NavbarComponent && window.NavbarComponent.updateCartBadge) {
          window.NavbarComponent.updateCartBadge(0);
        }
        if (window.Toast) window.Toast.show("Logged out successfully.");
        setTimeout(function() {
          if (window.location.pathname.includes("/pages/profile/") || window.location.pathname.includes("/pages/customer/")) {
            window.location.href = "../../index.html";
          } else {
            window.location.href = "index.html";
          }
        }, 500);
      });
    });
  }

  document.addEventListener("DOMContentLoaded", function() {
    if (!checkAuthProtection()) return;
    if (window.NavbarComponent) window.NavbarComponent.init();
    if (window.FooterComponent) window.FooterComponent.init();

    syncProfileSidebar();
    updateOverviewStats();
    initPersonalInformationPage();
    initAddressesPage();
    renderOrdersPage();
    initReviewsPage();
    initLogout();
  });
})();

