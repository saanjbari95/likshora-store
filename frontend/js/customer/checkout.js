/* =========================================================
   LIKSHORA — Customer Checkout Address & Shipping Controller
   Address selection, saved addresses, delivery option & checkout data
   ========================================================= */

(function () {
  const CART_KEY = "rv_cart";
  const USER_KEY = "rv_current_user";
  const CHECKOUT_INFO_KEY = "rv_checkout_info";

  let cart = window.StorageUtils ? window.StorageUtils.readJSON(CART_KEY, []) : [];
  let currentUser = window.StorageUtils ? window.StorageUtils.readJSON(USER_KEY, null) : null;
  let selectedShippingFee = 0;

  function loadCustomerAddresses() {
    if (currentUser && currentUser.email && window.StorageUtils) {
      return window.StorageUtils.readJSON("rv_addresses_" + currentUser.email, []) || [];
    }
    return window.StorageUtils ? window.StorageUtils.readJSON("rv_addresses", []) : [];
  }

  let addresses = loadCustomerAddresses();
  let selectedAddressId = (function() {
    if (!addresses || addresses.length === 0) return null;
    const def = addresses.find(function(a) { return a.isDefault; });
    return def ? def.id : addresses[0].id;
  })();

  const DEFAULT_CATALOG = (window.RV_CONFIG && Array.isArray(window.RV_CONFIG.DEFAULT_PRODUCTS)) ? window.RV_CONFIG.DEFAULT_PRODUCTS : [
    { id: "CWPTK01", sku: "CWPTK-01", name: "Cream/White Paisley Tie-Up Kurti", price: 899, was: 1299, category: "neer", stock: 50, rating: 4.9, status: "Active", description: "Grace your wardrobe with this off-white paisley kurti featuring elegant side tie-up detailing. Crafted in breathable cotton, it blends timeless prints with a modern silhouette for an effortlessly sophisticated look.", image: "../../assets/images/products/cream-white-paisley-kurti-1.png" }
  ];

  // Check for direct Buy Now item
  const buyNowItem = window.StorageUtils ? window.StorageUtils.readJSON("rv_buy_now_item", null) : null;
  const urlParams = new URLSearchParams(window.location.search);
  const isBuyNowParam = urlParams.get("buy_now") === "true";
  const buyId = urlParams.get("id");
  const buySize = urlParams.get("size") || "M";
  const buyQty = parseInt(urlParams.get("qty") || "1", 10);

  if (isBuyNowParam) {
    if (buyNowItem && String(buyNowItem.id) === String(buyId)) {
      cart = [Object.assign({}, buyNowItem, { size: buySize, qty: buyQty })];
    } else {
      const storedProducts = window.StorageUtils ? window.StorageUtils.readJSON("rv_products", DEFAULT_CATALOG) : DEFAULT_CATALOG;
      const products = (storedProducts && storedProducts.length) ? storedProducts : DEFAULT_CATALOG;
      const found = products.find(function (p) { return String(p.id) === String(buyId); }) || products.find(function (p) { return p.id === buyId; });
      if (found) {
        cart = [Object.assign({}, found, { size: buySize, qty: buyQty })];
      } else if (buyNowItem) {
        cart = [buyNowItem];
      }
    }
  } else if (cart.length === 0 && buyNowItem) {
    cart = [buyNowItem];
  }

  if (cart.length === 0 && (buyNowItem || urlParams.get("buy_now") === "true")) {
    cart = [DEFAULT_CATALOG[0]];
  }

  function renderOrderItemsSummary() {
    const itemsWrap = document.getElementById("checkoutItemsSummary");
    const subtotalEl = document.getElementById("checkoutSubtotal");
    const shippingEl = document.getElementById("checkoutShipping");
    const totalEl = document.getElementById("checkoutTotal");

    if (!itemsWrap || !subtotalEl || !totalEl) return;

    if (cart.length === 0) {
      window.location.href = "cart.html";
      return;
    }

    itemsWrap.innerHTML = cart.map(function (item) {
      let imgPath = item.image;
      if (imgPath && !imgPath.startsWith("http") && !imgPath.startsWith("../")) {
        imgPath = "../../" + imgPath;
      }
      return `
        <div style="display:flex; align-items:center; gap:1em; margin-bottom:.8em;">
          <div style="width:48px; aspect-ratio:3/4; border-radius:4px; overflow:hidden; background:var(--sand-deep); flex-shrink:0;">
            ${imgPath ? '<img src="' + imgPath + '" style="width:100%; height:100%; object-fit:cover;">' : ''}
          </div>
          <div style="flex:1;">
            <p style="margin:0; font-size:.88rem; font-weight:600;">${window.Formatters.escapeHTML(item.name)}</p>
            <p style="margin:0; font-size:.76rem; color:var(--ink-soft);">Size: ${item.size || 'M'}</p>
          </div>
          <span style="font-size:.88rem; font-weight:600;">${window.Formatters.formatINR(item.price * item.qty)}</span>
        </div>
      `;
    }).join("");

    const subtotal = cart.reduce(function (sum, item) { return sum + item.price * item.qty; }, 0);
    const grandTotal = subtotal + selectedShippingFee;

    subtotalEl.textContent = window.Formatters.formatINR(subtotal);
    if (shippingEl) {
      shippingEl.textContent = selectedShippingFee === 0 ? "FREE" : window.Formatters.formatINR(selectedShippingFee);
    }
    totalEl.textContent = window.Formatters.formatINR(grandTotal);
  }

  function renderAddresses() {
    const wrap = document.getElementById("addressCardsWrap");
    const newAddressBox = document.getElementById("newAddressBox");
    if (!wrap) return;

    addresses = loadCustomerAddresses();

    if (!selectedAddressId && addresses.length > 0) {
      const def = addresses.find(function(a) { return a.isDefault; }) || addresses[0];
      selectedAddressId = def ? def.id : null;
    }

    if (addresses.length === 0) {
      wrap.innerHTML = `
        <div style="padding:1em 1.2em; border:1px dashed var(--stone); border-radius:var(--radius-sm); background:var(--sand-deep); margin-bottom:1em; font-size:.88rem; color:var(--ink-soft);">
          No saved delivery addresses found. Please add a new address below.
        </div>
      `;
      if (newAddressBox) newAddressBox.classList.remove("hidden");
      return;
    }

    wrap.innerHTML = addresses.map(function (addr) {
      const isSelected = addr.id === selectedAddressId;
      const fullStreet = addr.street + (addr.flat ? ", " + addr.flat : "");
      return `
        <label class="address-card ${isSelected ? 'selected' : ''}" data-addr-id="${addr.id}">
          <input type="radio" name="addressSelection" value="${addr.id}" ${isSelected ? 'checked' : ''}>
          <div class="address-details">
            <h4>${window.Formatters ? window.Formatters.escapeHTML(addr.name || 'Address') : (addr.name || 'Address')} — ${window.Formatters ? window.Formatters.escapeHTML(addr.recipient || (currentUser ? currentUser.name : 'Customer')) : (addr.recipient || 'Customer')}</h4>
            <p>${window.Formatters ? window.Formatters.escapeHTML(fullStreet) : fullStreet}, ${window.Formatters ? window.Formatters.escapeHTML(addr.city) : addr.city}, ${window.Formatters ? window.Formatters.escapeHTML(addr.state) : addr.state} - ${window.Formatters ? window.Formatters.escapeHTML(addr.pincode) : addr.pincode}</p>
            <p style="margin-top:.2em; font-size:.78rem; color:var(--ink-soft);">Mobile: +91 ${window.Formatters ? window.Formatters.escapeHTML(addr.phone || (currentUser ? currentUser.phone : '')) : (addr.phone || '')}</p>
          </div>
        </label>
      `;
    }).join("");

    wrap.querySelectorAll('input[name="addressSelection"]').forEach(function (radio) {
      radio.addEventListener("change", function () {
        selectedAddressId = radio.value;
        renderAddresses();
      });
    });
  }

  function saveCheckoutInfoAndProceed() {
    addresses = loadCustomerAddresses();
    const selectedAddr = addresses.find(function (a) { return a.id === selectedAddressId; });
    const emailInput = document.getElementById("contactEmail");
    const nameInput = document.getElementById("contactName");
    const phoneInput = document.getElementById("contactPhone");

    const contactEmail = emailInput ? emailInput.value.trim() : (currentUser ? currentUser.email : "customer@example.com");
    const contactName = nameInput ? nameInput.value.trim() : (currentUser ? currentUser.name : "Customer");
    const contactPhone = phoneInput ? phoneInput.value.trim() : "9876543210";

    if (!selectedAddr) {
      if (window.Toast) window.Toast.show("Please add and select a delivery address");
      const newAddressBox = document.getElementById("newAddressBox");
      if (newAddressBox) newAddressBox.classList.remove("hidden");
      return;
    }

    const subtotal = cart.reduce(function (sum, item) { return sum + item.price * item.qty; }, 0);
    const grandTotal = subtotal + selectedShippingFee;

    const checkoutInfo = {
      contact: {
        name: contactName,
        email: contactEmail,
        phone: contactPhone
      },
      address: selectedAddr,
      shippingFee: selectedShippingFee,
      subtotal: subtotal,
      grandTotal: grandTotal,
      items: cart
    };

    if (window.StorageUtils) {
      window.StorageUtils.writeJSON(CHECKOUT_INFO_KEY, checkoutInfo);
    }

    window.location.href = "payment.html";
  }

  // Multi-step progressive checkout enhancement (preserves all existing IDs & behavior)
  function initMultiStepCheckout() {
    const formCol = document.querySelector(".checkout-form-col");
    if (!formCol) return;
    const boxes = Array.from(formCol.querySelectorAll(":scope > .checkout-section-box"));
    const proceedBtn = document.getElementById("proceedToPaymentBtn");
    if (boxes.length < 3 || !proceedBtn) return;

    // Restore contact/address drafts
    const CONTACT_DRAFT_KEY = "lk_checkout_contact_draft";
    const NEW_ADDR_DRAFT_KEY = "lk_checkout_new_addr_draft";
    const contactFields = ["contactEmail", "contactPhone"];
    const addrFields = ["newRecipient", "newPincode", "newStreet", "newCity", "newState"];

    try {
      const savedContact = JSON.parse(localStorage.getItem(CONTACT_DRAFT_KEY) || "null");
      if (savedContact) {
        contactFields.forEach(function (id) {
          const el = document.getElementById(id);
          if (el && !el.value && savedContact[id]) el.value = savedContact[id];
        });
      }
      const savedAddr = JSON.parse(localStorage.getItem(NEW_ADDR_DRAFT_KEY) || "null");
      if (savedAddr) {
        addrFields.forEach(function (id) {
          const el = document.getElementById(id);
          if (el && !el.value && savedAddr[id]) el.value = savedAddr[id];
        });
      }
    } catch (e) {}

    const statusBadge = document.createElement("div");
    statusBadge.className = "lk-autosave-status hidden";
    statusBadge.setAttribute("role", "status");
    formCol.insertBefore(statusBadge, boxes[0]);

    let saveTimer = null;
    function saveDrafts() {
      clearTimeout(saveTimer);
      statusBadge.classList.remove("hidden");
      statusBadge.setAttribute("data-state", "saving");
      statusBadge.textContent = "Saving checkout draft…";
      saveTimer = setTimeout(function () {
        try {
          const cObj = {};
          contactFields.forEach(function (id) { const el = document.getElementById(id); if (el) cObj[id] = el.value; });
          const aObj = {};
          addrFields.forEach(function (id) { const el = document.getElementById(id); if (el) aObj[id] = el.value; });
          localStorage.setItem(CONTACT_DRAFT_KEY, JSON.stringify(cObj));
          localStorage.setItem(NEW_ADDR_DRAFT_KEY, JSON.stringify(aObj));
          statusBadge.setAttribute("data-state", "saved");
          statusBadge.textContent = "Draft saved ✓";
        } catch (e) {
          statusBadge.setAttribute("data-state", "error");
          statusBadge.textContent = "Could not save draft locally";
        }
      }, 450);
    }

    contactFields.concat(addrFields).forEach(function (id) {
      const el = document.getElementById(id);
      if (el) el.addEventListener("input", saveDrafts);
    });

    // Build Final Review Block inside Step 3
    const reviewBox = document.createElement("div");
    reviewBox.id = "lkCheckoutReview";
    reviewBox.className = "lk-review-block";
    boxes[2].insertBefore(reviewBox, boxes[2].firstChild.nextSibling);

    const errBox = document.createElement("div");
    errBox.className = "lk-step-error hidden";
    errBox.setAttribute("role", "alert");

    const navBar = document.createElement("div");
    navBar.className = "lk-step-nav";
    navBar.innerHTML = `
      <button type="button" class="btn btn-outline" id="lkCheckoutPrevBtn">&larr; Previous Step</button>
      <button type="button" class="btn btn-primary" id="lkCheckoutNextBtn">Continue &rarr;</button>
    `;

    formCol.insertBefore(errBox, proceedBtn);
    formCol.insertBefore(navBar, proceedBtn);

    const prevBtn = document.getElementById("lkCheckoutPrevBtn");
    const nextBtn = document.getElementById("lkCheckoutNextBtn");
    const stepIndicator = document.createElement("p");
    stepIndicator.style.cssText = "font-size:0.8rem;font-weight:600;color:var(--ink-soft);margin:0 0 0.7em;text-transform:uppercase;letter-spacing:0.08em;";
    formCol.insertBefore(stepIndicator, statusBadge);

    let step = 0;

    function validateStep(idx) {
      errBox.classList.add("hidden");
      if (idx === 0) {
        const email = ((document.getElementById("contactEmail") || {}).value || "").trim();
        const phone = ((document.getElementById("contactPhone") || {}).value || "").trim();
        if (window.Validation && !window.Validation.isValidEmail(email)) {
          errBox.textContent = "Please enter a valid email address before continuing.";
          errBox.classList.remove("hidden");
          return false;
        }
        if (window.Validation && !window.Validation.isValidPhone(phone)) {
          errBox.textContent = "Please enter a valid 10-digit mobile number before continuing.";
          errBox.classList.remove("hidden");
          return false;
        }
      }
      if (idx === 1) {
        addresses = loadCustomerAddresses();
        const chosen = addresses.find(function (a) { return a.id === selectedAddressId; });
        if (!chosen) {
          errBox.textContent = "Please add and select a delivery address to continue.";
          errBox.classList.remove("hidden");
          const newBox = document.getElementById("newAddressBox");
          if (newBox) newBox.classList.remove("hidden");
          return false;
        }
      }
      return true;
    }

    function updateReviewSummary() {
      const email = ((document.getElementById("contactEmail") || {}).value || "").trim();
      const phone = ((document.getElementById("contactPhone") || {}).value || "").trim();
      addresses = loadCustomerAddresses();
      const addr = addresses.find(function (a) { return a.id === selectedAddressId; });
      const addrText = addr
        ? `${window.Formatters.escapeHTML(addr.recipient || "")}, ${window.Formatters.escapeHTML(addr.street || "")}, ${window.Formatters.escapeHTML(addr.city || "")}, ${window.Formatters.escapeHTML(addr.state || "")} - ${window.Formatters.escapeHTML(addr.pincode || "")}`
        : "No address selected";
      reviewBox.innerHTML = `
        <h4>Review Before Payment</h4>
        <p style="margin:0.25em 0;"><strong>Contact:</strong> ${window.Formatters.escapeHTML(email)} &bull; ${window.Formatters.escapeHTML(phone)}</p>
        <p style="margin:0.25em 0;"><strong>Deliver to:</strong> ${addrText}</p>
        <p style="margin:0.25em 0 0;"><strong>Items:</strong> ${cart.reduce(function (s, i) { return s + (i.qty || 1); }, 0)} item(s)</p>
      `;
    }

    function renderStep() {
      const labels = ["Step 1 of 3 — Contact Information", "Step 2 of 3 — Delivery Address", "Step 3 of 3 — Shipping & Final Review"];
      stepIndicator.textContent = labels[step];
      boxes.forEach(function (box, i) {
        box.classList.toggle("hidden", i !== step);
      });
      prevBtn.style.visibility = step === 0 ? "hidden" : "visible";
      nextBtn.classList.toggle("hidden", step === 2);
      proceedBtn.classList.toggle("hidden", step !== 2);
      if (step === 2) updateReviewSummary();
    }

    prevBtn.addEventListener("click", function () {
      errBox.classList.add("hidden");
      if (step > 0) { step--; renderStep(); }
    });
    nextBtn.addEventListener("click", function () {
      if (!validateStep(step)) return;
      if (step < 2) { step++; renderStep(); }
    });

    // Clear drafts on successful proceed
    proceedBtn.addEventListener("click", function () {
      try {
        localStorage.removeItem(CONTACT_DRAFT_KEY);
        localStorage.removeItem(NEW_ADDR_DRAFT_KEY);
      } catch (e) {}
    });

    renderStep();
  }

  document.addEventListener("DOMContentLoaded", function () {
    if (!currentUser) {
      window.location.href = "../auth/login.html";
      return;
    }
    if (window.NavbarComponent) window.NavbarComponent.init();
    if (window.FooterComponent) window.FooterComponent.init();

    renderOrderItemsSummary();
    renderAddresses();
    initMultiStepCheckout();
    window.addEventListener("localeChanged", renderOrderItemsSummary);

    // Auto-fill user contact fields
    if (currentUser) {
      const emailInput = document.getElementById("contactEmail");
      const nameInput = document.getElementById("contactName");
      const phoneInput = document.getElementById("contactPhone");
      if (emailInput && currentUser.email) emailInput.value = currentUser.email;
      if (nameInput && currentUser.name) nameInput.value = currentUser.name;
      if (phoneInput && currentUser.phone) phoneInput.value = currentUser.phone;
    }

    // Toggle Add New Address form
    const toggleBtn = document.getElementById("toggleAddAddressBtn");
    const newAddressBox = document.getElementById("newAddressBox");
    if (toggleBtn && newAddressBox) {
      toggleBtn.addEventListener("click", function () {
        newAddressBox.classList.toggle("hidden");
      });
    }

    // Save New Address Form submit
    const saveAddrBtn = document.getElementById("saveNewAddressBtn");
    if (saveAddrBtn) {
      saveAddrBtn.addEventListener("click", function (e) {
        e.preventDefault();
        const street = document.getElementById("newStreet").value.trim();
        const city = document.getElementById("newCity").value.trim();
        const state = document.getElementById("newState").value.trim();
        const pincode = document.getElementById("newPincode").value.trim();
        const recipientInput = document.getElementById("newRecipient");
        const recipient = recipientInput ? recipientInput.value.trim() : (currentUser ? currentUser.name : "Customer");

        if (!street || !city || !state || !pincode) {
          if (window.Toast) window.Toast.show("Please fill out required address fields");
          return;
        }

        const newAddr = {
          id: window.Helpers ? window.Helpers.uid("addr") : "addr_" + Date.now(),
          name: "Delivery Address",
          recipient: recipient || (currentUser ? currentUser.name : "Customer"),
          phone: currentUser ? currentUser.phone : "9876543210",
          street: street,
          city: city,
          state: state,
          pincode: pincode,
          isDefault: addresses.length === 0
        };

        addresses.push(newAddr);
        if (window.StorageUtils) {
          if (currentUser && currentUser.email) {
            window.StorageUtils.writeJSON("rv_addresses_" + currentUser.email, addresses);
          } else {
            window.StorageUtils.writeJSON("rv_addresses", addresses);
          }
        }
        selectedAddressId = newAddr.id;
        renderAddresses();
        if (newAddressBox) newAddressBox.classList.add("hidden");
        if (window.Toast) window.Toast.show("New address saved and selected!");
      });
    }

    // Shipping options selection
    document.querySelectorAll('input[name="deliveryOption"]').forEach(function (radio) {
      radio.addEventListener("change", function () {
        selectedShippingFee = radio.value === "express" ? 150 : 0;
        renderOrderItemsSummary();
      });
    });

    // Continue to Payment button
    const btnProceed = document.getElementById("proceedToPaymentBtn");
    if (btnProceed) {
      btnProceed.addEventListener("click", saveCheckoutInfoAndProceed);
    }
  });
})();
