/* =========================================================
   LIKSHORA — Customer Wishlist Controller
   Keeps Wishlist and Shopping Cart strictly separate:
   - Viewing a product only opens its Product Details page.
   - Adding a product to Cart NEVER removes it from Wishlist.
   - Items are removed from Wishlist ONLY on explicit user action.
   ========================================================= */

(function () {
  const WISHLIST_KEY = "rv_wishlist";
  const CART_KEY = "rv_cart";
  const DEFAULT_PRODUCTS = (window.RV_CONFIG && Array.isArray(window.RV_CONFIG.DEFAULT_PRODUCTS)) ? window.RV_CONFIG.DEFAULT_PRODUCTS : [];

  function loadProducts() {
    const stored = window.StorageUtils ? window.StorageUtils.readJSON(window.RV_CONFIG.STORAGE_KEYS.PRODUCTS, []) : [];
    return (Array.isArray(stored) && stored.length > 0 && stored[0] && stored[0].name) ? stored : DEFAULT_PRODUCTS.slice();
  }

  function getProductDetailsUrl(productId) {
    const path = (window.location.pathname || "").replace(/\\/g, "/");
    const encoded = encodeURIComponent(productId);
    if (path.includes("/pages/customer/")) return "product-details.html?id=" + encoded;
    if (path.includes("/pages/profile/") || path.includes("/pages/auth/")) return "../customer/product-details.html?id=" + encoded;
    return "pages/customer/product-details.html?id=" + encoded;
  }

  let PRODUCTS = loadProducts();
  let wishlist = readWishlist();
  let cart = window.StorageUtils ? window.StorageUtils.readJSON(CART_KEY, []) : [];
  let selectedIds = new Set();

  function readWishlist() {
    const raw = window.StorageUtils ? window.StorageUtils.readJSON(WISHLIST_KEY, []) : [];
    if (Array.isArray(raw)) return Array.from(new Set(raw.map(String)));
    if (raw && typeof raw === "object") return Object.keys(raw).filter(function (k) { return raw[k]; }).map(String);
    return [];
  }

  function saveWishlist() {
    wishlist = Array.from(new Set(wishlist.map(String)));
    if (window.StorageUtils) window.StorageUtils.writeJSON(WISHLIST_KEY, wishlist);
  }

  function saveCart() {
    if (window.StorageUtils) {
      window.StorageUtils.writeJSON(CART_KEY, cart);
      const user = window.StorageUtils.readJSON("rv_current_user", null) || window.StorageUtils.readJSON("rv_user", null);
      if (user && user.email) window.StorageUtils.writeJSON("rv_cart_" + user.email, cart);
    }
  }

  function ensureBulkBar() {
    let bar = document.getElementById("wishlistBulkBar");
    const grid = document.getElementById("wishlistGrid");
    if (!bar && grid && grid.parentNode) {
      bar = document.createElement("div");
      bar.id = "wishlistBulkBar";
      bar.className = "lk-bulk-bar hidden";
      bar.setAttribute("role", "region");
      bar.setAttribute("aria-label", "Wishlist bulk actions");
      bar.innerHTML = `
        <div style="display:flex;align-items:center;gap:0.75em;flex-wrap:wrap;">
          <strong id="wlBulkCount" style="font-size:0.88rem;">0 selected</strong>
          <button type="button" class="btn btn-outline" id="wlSelectAllBtn" style="padding:0.4em 0.85em;font-size:0.74rem;">Select All</button>
          <button type="button" class="btn btn-outline" id="wlDeselectAllBtn" style="padding:0.4em 0.85em;font-size:0.74rem;">Deselect All</button>
        </div>
        <div style="display:flex;gap:0.55em;flex-wrap:wrap;">
          <button type="button" class="btn btn-primary" id="wlBulkAddCartBtn" style="padding:0.45em 0.95em;font-size:0.74rem;">Add Selected to Bag</button>
          <button type="button" class="btn btn-outline" id="wlBulkRemoveBtn" style="padding:0.45em 0.95em;font-size:0.74rem;color:var(--danger);border-color:var(--danger);">Remove Selected</button>
        </div>
      `;
      grid.parentNode.insertBefore(bar, grid);

      bar.querySelector("#wlSelectAllBtn").addEventListener("click", function () {
        getVisibleWishlistProducts().forEach(function (p) { selectedIds.add(String(p.id)); });
        renderWishlistPage();
      });
      bar.querySelector("#wlDeselectAllBtn").addEventListener("click", function () {
        selectedIds.clear();
        renderWishlistPage();
      });
      bar.querySelector("#wlBulkAddCartBtn").addEventListener("click", bulkAddToCart);
      bar.querySelector("#wlBulkRemoveBtn").addEventListener("click", bulkRemove);
    }
    return bar;
  }

  function getVisibleWishlistProducts() {
    wishlist = readWishlist();
    return PRODUCTS.filter(function (p) { return wishlist.includes(String(p.id)); });
  }

  function renderProductCard(p) {
    const sellingPrice = p.selling_price !== undefined ? p.selling_price : p.price;
    const listPrice = p.list_price !== undefined ? p.list_price : (p.was !== undefined ? p.was : p.compare_at_price);
    const priceHTML = (listPrice && listPrice > sellingPrice)
      ? '<span class="was">' + window.Formatters.formatINR(listPrice) + '</span>' + window.Formatters.formatINR(sellingPrice)
      : window.Formatters.formatINR(sellingPrice);
    const rawImg = p.image || p.primary_image_url || (p.images && p.images.length > 0 ? (typeof p.images[0] === "string" ? p.images[0] : (p.images[0].image_url || p.images[0].url)) : "");
    const imgPath = window.Formatters && window.Formatters.formatProductImage ? window.Formatters.formatProductImage(rawImg, true) : rawImg;
    const safeName = window.Formatters.escapeHTML(p.name);
    const detailUrl = getProductDetailsUrl(p.id);
    const checked = selectedIds.has(String(p.id));
    const stockQty = p.stock_quantity !== undefined ? p.stock_quantity : (p.stock !== undefined ? p.stock : 0);
    const isOutOfStock = stockQty <= 0;

    return `
      <article class="product-card" data-id="${window.Formatters.escapeHTML(p.id)}">
        <div class="product-media" style="position:relative;">
          <label class="lk-bulk-select-wrap" aria-label="Select ${safeName}">
            <input type="checkbox" data-wl-select="${window.Formatters.escapeHTML(p.id)}" ${checked ? "checked" : ""}>
          </label>
          <button type="button" class="wishlist-btn active" data-remove-wishlist="${window.Formatters.escapeHTML(p.id)}" aria-label="Remove ${safeName} from wishlist">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7.5-4.6-10-9.2C.4 8.1 2 4.5 5.6 4c2.1-.3 4 .8 6.4 3.5C14.4 4.8 16.3 3.7 18.4 4c3.6.5 5.2 4.1 3.6 7.8C19.5 16.4 12 21 12 21z"></path></svg>
          </button>
          <a href="${detailUrl}" style="display:block;width:100%;height:100%;" aria-label="View details for ${safeName}">
            ${imgPath ? '<img src="' + imgPath + '" alt="' + safeName + '" width="300" height="400" loading="lazy" decoding="async">' : ""}
          </a>
        </div>
        <h3 class="product-name"><a href="${detailUrl}">${safeName}</a></h3>
        <p class="product-price">${priceHTML}</p>
        <div class="product-rating"><span aria-hidden="true">★</span> <span>${p.rating || "4.8"}</span></div>
        <div style="margin-top:.8em;">
          <button type="button" class="btn btn-primary product-btn" data-add-to-cart="${window.Formatters.escapeHTML(p.id)}" ${isOutOfStock ? "disabled" : ""} style="padding:.55em .6em;font-size:.76rem;">${isOutOfStock ? "Out of Stock" : "Add to Bag"}</button>
        </div>
      </article>
    `;
  }

  function renderWishlistPage() {
    const grid = document.getElementById("wishlistGrid");
    const emptyNotice = document.getElementById("wishlistEmptyNotice");
    const countEl = document.getElementById("wishlistCount");
    const bar = ensureBulkBar();
    if (!grid || !emptyNotice) return;

    const wishlistProducts = getVisibleWishlistProducts();
    if (countEl) {
      countEl.textContent = `${wishlistProducts.length} ${wishlistProducts.length === 1 ? "saved item" : "saved items"}`;
    }

    if (wishlistProducts.length === 0) {
      grid.style.display = "none";
      emptyNotice.classList.remove("hidden");
      if (bar) bar.classList.add("hidden");
      selectedIds.clear();
      return;
    }

    grid.style.display = "grid";
    emptyNotice.classList.add("hidden");
    if (bar) {
      bar.classList.remove("hidden");
      const cnt = bar.querySelector("#wlBulkCount");
      if (cnt) cnt.textContent = `${selectedIds.size} selected`;
    }
    grid.innerHTML = wishlistProducts.map(renderProductCard).join("");
  }

  // Adds item to Cart WITHOUT removing it from Wishlist
  function addToCartFromWishlist(id) {
    const strId = String(id);
    const product = PRODUCTS.find(function (p) { return String(p.id) === strId; });
    if (!product) return false;
    const stockQty = product.stock_quantity !== undefined ? product.stock_quantity : (product.stock !== undefined ? product.stock : 0);
    if (stockQty <= 0) return false;

    const itemToAdd = Object.assign({}, product, { qty: 1, size: "M" });
    let localCart = window.StorageUtils ? window.StorageUtils.readJSON(CART_KEY, []) : cart;
    if (!Array.isArray(localCart)) localCart = [];
    const existing = localCart.find(function (item) { return String(item.id) === strId && (item.size || "M") === "M"; });
    if (existing) existing.qty = Math.max(1, Number(existing.qty) || 1) + 1;
    else localCart.push(itemToAdd);
    cart = localCart;
    saveCart();
    return true;
  }

  function bulkAddToCart() {
    if (!selectedIds.size) {
      if (window.Toast) window.Toast.show("Select items to add to your bag.", "warning");
      return;
    }
    const ids = Array.from(selectedIds);
    let added = 0;
    let failed = 0;
    ids.forEach(function (id) {
      if (addToCartFromWishlist(id)) added++;
      else failed++;
    });
    selectedIds.clear();
    renderWishlistPage();
    if (typeof window.renderCart === "function") window.renderCart();
    window.dispatchEvent(new Event("cartUpdated"));
    if (failed > 0) {
      if (window.Toast) window.Toast.show(`Added ${added} item(s) to bag. ${failed} unavailable/out-of-stock skipped.`, "warning", 3600);
    } else {
      if (window.Toast) window.Toast.show(`Added ${added} item(s) to your bag!`, "success");
    }
  }

  function bulkRemove() {
    if (!selectedIds.size) {
      if (window.Toast) window.Toast.show("Select items to remove.", "warning");
      return;
    }
    const count = selectedIds.size;
    if (!window.confirm(`Remove ${count} selected item(s) from your wishlist?`)) return;
    wishlist = readWishlist().filter(function (id) { return !selectedIds.has(String(id)); });
    selectedIds.clear();
    saveWishlist();
    renderWishlistPage();
    if (window.Toast) window.Toast.show(`Removed ${count} item(s) from wishlist.`, "info");
  }

  function removeFromWishlist(id) {
    const strId = String(id);
    wishlist = readWishlist().filter(function (item) { return String(item) !== strId; });
    selectedIds.delete(strId);
    saveWishlist();
    renderWishlistPage();
    if (window.Toast) window.Toast.show("Removed from wishlist", "info");
  }

  document.addEventListener("DOMContentLoaded", function () {
    if (window.NavbarComponent) window.NavbarComponent.init();
    if (window.FooterComponent) window.FooterComponent.init();

    renderWishlistPage();

    const grid = document.getElementById("wishlistGrid");
    if (grid && !grid.dataset.bound) {
      grid.dataset.bound = "true";
      grid.addEventListener("click", function (e) {
        const addBtn = e.target.closest("[data-add-to-cart]");
        const removeBtn = e.target.closest("[data-remove-wishlist]");
        const selectWrap = e.target.closest(".lk-bulk-select-wrap");
        if (selectWrap) {
          e.stopPropagation();
          return;
        }
        if (addBtn) {
          e.preventDefault();
          e.stopPropagation();
          if (addToCartFromWishlist(addBtn.dataset.addToCart)) {
            if (typeof window.renderCart === "function") window.renderCart();
            window.dispatchEvent(new Event("cartUpdated"));
            if (window.Toast) window.Toast.show("Added to bag! Item remains in your wishlist.", "success");
          } else {
            if (window.Toast) window.Toast.show("Item is currently out of stock.", "warning");
          }
          return;
        }
        if (removeBtn) {
          e.preventDefault();
          e.stopPropagation();
          removeFromWishlist(removeBtn.dataset.removeWishlist);
        }
      });
      grid.addEventListener("change", function (e) {
        const cb = e.target.closest("[data-wl-select]");
        if (!cb) return;
        const id = String(cb.dataset.wlSelect);
        if (cb.checked) selectedIds.add(id);
        else selectedIds.delete(id);
        renderWishlistPage();
      });
    }

    window.addEventListener("storage", function (e) {
      if (e.key === WISHLIST_KEY) {
        wishlist = readWishlist();
        renderWishlistPage();
      }
    });

    window.addEventListener("localeChanged", renderWishlistPage);
  });
})();
