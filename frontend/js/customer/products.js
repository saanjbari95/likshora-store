/* =========================================================
   LIKSHORA — Customer Product Discovery Controller
   Advanced filtering, collapsible options, URL deep linking,
   persistent wishlist, bulk wishlist actions & chunked rendering
   ========================================================= */

(function () {
  const WISHLIST_KEY = "rv_wishlist";
  const ADV_PREF_KEY = "lk_products_adv_open";
  const DEFAULT_PRODUCTS = (window.RV_CONFIG && Array.isArray(window.RV_CONFIG.DEFAULT_PRODUCTS)) ? window.RV_CONFIG.DEFAULT_PRODUCTS : [];

  function loadInitialProducts() {
    const stored = window.StorageUtils ? window.StorageUtils.readJSON(window.RV_CONFIG ? window.RV_CONFIG.STORAGE_KEYS.PRODUCTS : "rv_products", []) : [];
    if (Array.isArray(stored) && stored.length > 0 && stored[0] && stored[0].name) return stored;
    return DEFAULT_PRODUCTS.slice();
  }

  let globalFetchedProducts = loadInitialProducts();
  let cart = [];
  let selectedIds = new Set();
  let bulkMode = false;
  let renderedCount = 0;
  const RENDER_CHUNK_SIZE = 24;
  let chunkObserver = null;
  let lastFilteredList = [];
  const cardQuantities = {};

  function getWishlist() {
    if (!window.StorageUtils) return [];
    const stored = window.StorageUtils.readJSON(WISHLIST_KEY, []);
    if (Array.isArray(stored)) return stored.map(String);
    if (stored && typeof stored === "object") {
      return Object.keys(stored).filter(function (k) { return stored[k]; }).map(String);
    }
    return [];
  }

  function saveWishlist(list) {
    if (window.StorageUtils) {
      window.StorageUtils.writeJSON(WISHLIST_KEY, Array.from(new Set(list.map(String))));
    }
  }

  function isWishlisted(id) {
    return getWishlist().includes(String(id).trim());
  }

  function getQueryParams() {
    const params = new URLSearchParams(window.location.search);
    return {
      category: params.get("category") || "all",
      sort: params.get("sort") || "featured",
      search: params.get("search") || params.get("q") || "",
      minPrice: params.get("minPrice") || "",
      maxPrice: params.get("maxPrice") || "",
      size: params.get("size") || "",
      availability: params.get("availability") || "all"
    };
  }

  function syncURLFromControls() {
    const cat = (document.getElementById("categoryFilter") || {}).value || "all";
    const sort = (document.getElementById("sortSelect") || {}).value || "featured";
    const minP = (document.getElementById("minPriceFilter") || {}).value || "";
    const maxP = (document.getElementById("maxPriceFilter") || {}).value || "";
    const avail = (document.getElementById("availabilityFilter") || {}).value || "all";
    const activeSizeBtn = document.querySelector("#sizeFilterGroup .lk-size-pill.active");
    const size = activeSizeBtn ? (activeSizeBtn.dataset.sizeFilter || "") : "";
    const q = new URLSearchParams(window.location.search).get("search") || new URLSearchParams(window.location.search).get("q") || "";

    const next = new URLSearchParams();
    if (cat && cat !== "all") next.set("category", cat);
    if (sort && sort !== "featured") next.set("sort", sort);
    if (minP) next.set("minPrice", minP);
    if (maxP) next.set("maxPrice", maxP);
    if (size) next.set("size", size);
    if (avail && avail !== "all") next.set("availability", avail);
    if (q) next.set("search", q);

    const qs = next.toString();
    const newUrl = window.location.pathname + (qs ? "?" + qs : "") + window.location.hash;
    try { history.replaceState(null, "", newUrl); } catch (e) {}
  }

  function applyQueryToControls() {
    const q = getQueryParams();
    const catEl = document.getElementById("categoryFilter");
    const sortEl = document.getElementById("sortSelect");
    const minEl = document.getElementById("minPriceFilter");
    const maxEl = document.getElementById("maxPriceFilter");
    const availEl = document.getElementById("availabilityFilter");
    if (catEl) catEl.value = q.category || "all";
    if (sortEl) sortEl.value = q.sort || "featured";
    if (minEl) minEl.value = q.minPrice || "";
    if (maxEl) maxEl.value = q.maxPrice || "";
    if (availEl) availEl.value = q.availability || "all";

    document.querySelectorAll("#sizeFilterGroup .lk-size-pill").forEach(function (btn) {
      btn.classList.toggle("active", (btn.dataset.sizeFilter || "") === (q.size || ""));
    });
  }

  function getActiveState() {
    const catEl = document.getElementById("categoryFilter");
    const sortEl = document.getElementById("sortSelect");
    const minEl = document.getElementById("minPriceFilter");
    const maxEl = document.getElementById("maxPriceFilter");
    const availEl = document.getElementById("availabilityFilter");
    const activeSizeBtn = document.querySelector("#sizeFilterGroup .lk-size-pill.active");
    const qp = getQueryParams();
    return {
      category: catEl ? catEl.value : qp.category,
      sort: sortEl ? sortEl.value : qp.sort,
      minPrice: minEl && minEl.value !== "" ? Number(minEl.value) : null,
      maxPrice: maxEl && maxEl.value !== "" ? Number(maxEl.value) : null,
      size: activeSizeBtn ? (activeSizeBtn.dataset.sizeFilter || "") : qp.size,
      availability: availEl ? availEl.value : qp.availability,
      search: (qp.search || "").trim().toLowerCase()
    };
  }

  function filterAndSort(products) {
    const state = getActiveState();
    let items = (Array.isArray(products) ? products : []).filter(function (p) {
      if (!p) return false;
      const slug = (p.category || (p.category_rel && p.category_rel.slug) || "").toLowerCase();
      if (state.category !== "all" && slug !== state.category.toLowerCase()) return false;

      const price = Number(p.selling_price !== undefined ? p.selling_price : p.price) || 0;
      if (state.minPrice !== null && !isNaN(state.minPrice) && price < state.minPrice) return false;
      if (state.maxPrice !== null && !isNaN(state.maxPrice) && price > state.maxPrice) return false;

      const stockQty = p.stock_quantity !== undefined ? p.stock_quantity : (p.stock !== undefined ? p.stock : 0);
      if (state.availability === "in-stock" && stockQty <= 0) return false;
      if (state.availability === "out-of-stock" && stockQty > 0) return false;

      if (state.size) {
        const sizes = Array.isArray(p.sizes) ? p.sizes.map(String) : ["S", "M", "L", "XL", "XXL"];
        if (!sizes.includes(state.size)) return false;
      }

      if (state.search) {
        const hay = ((p.name || "") + " " + (p.description || "") + " " + (p.tags || "") + " " + slug).toLowerCase();
        if (!hay.includes(state.search)) return false;
      }
      return true;
    });

    if (state.sort === "price-asc") {
      items.sort(function (a, b) { return (a.selling_price ?? a.price) - (b.selling_price ?? b.price); });
    } else if (state.sort === "price-desc") {
      items.sort(function (a, b) { return (b.selling_price ?? b.price) - (a.selling_price ?? a.price); });
    } else if (state.sort === "rating-desc") {
      items.sort(function (a, b) { return (b.rating || 0) - (a.rating || 0); });
    }
    return items;
  }

  function renderFilterChips() {
    const wrap = document.getElementById("activeFilterChips");
    if (!wrap) return;
    const s = getActiveState();
    const chips = [];
    if (s.category && s.category !== "all") chips.push({ key: "category", label: "Collection: " + s.category });
    if (s.minPrice !== null) chips.push({ key: "minPrice", label: "Min: ₹" + s.minPrice });
    if (s.maxPrice !== null) chips.push({ key: "maxPrice", label: "Max: ₹" + s.maxPrice });
    if (s.size) chips.push({ key: "size", label: "Size: " + s.size });
    if (s.availability && s.availability !== "all") chips.push({ key: "availability", label: s.availability === "in-stock" ? "In Stock" : "Out of Stock" });
    if (s.search) chips.push({ key: "search", label: "Search: “" + s.search + "”" });

    if (!chips.length) {
      wrap.classList.add("hidden");
      wrap.innerHTML = "";
      return;
    }
    wrap.classList.remove("hidden");
    wrap.innerHTML = chips.map(function (c) {
      return `<span class="lk-chip">${window.Formatters.escapeHTML(c.label)} <button type="button" data-clear-chip="${c.key}" aria-label="Remove filter ${window.Formatters.escapeHTML(c.label)}">&times;</button></span>`;
    }).join("") + `<button type="button" class="link-btn" data-clear-chip="all" style="font-size:0.78rem;color:var(--ink-soft);">Clear all</button>`;
  }

  function clearSingleFilter(key) {
    if (key === "all" || key === "category") {
      const el = document.getElementById("categoryFilter");
      if (el) el.value = "all";
    }
    if (key === "all" || key === "minPrice") {
      const el = document.getElementById("minPriceFilter");
      if (el) el.value = "";
    }
    if (key === "all" || key === "maxPrice") {
      const el = document.getElementById("maxPriceFilter");
      if (el) el.value = "";
    }
    if (key === "all" || key === "availability") {
      const el = document.getElementById("availabilityFilter");
      if (el) el.value = "all";
    }
    if (key === "all" || key === "size") {
      document.querySelectorAll("#sizeFilterGroup .lk-size-pill").forEach(function (b) {
        b.classList.toggle("active", !b.dataset.sizeFilter);
      });
    }
    if (key === "all" || key === "sort") {
      const el = document.getElementById("sortSelect");
      if (el) el.value = "featured";
    }
    if (key === "all" || key === "search") {
      const p = new URLSearchParams(window.location.search);
      p.delete("search");
      p.delete("q");
      const qs = p.toString();
      try { history.replaceState(null, "", window.location.pathname + (qs ? "?" + qs : "")); } catch (e) {}
    }
    syncURLFromControls();
    drawItems(globalFetchedProducts);
  }

  function renderProductCard(p) {
    const sellingPrice = p.selling_price !== undefined ? p.selling_price : p.price;
    const listPrice = p.list_price !== undefined ? p.list_price : (p.was !== undefined ? p.was : p.compare_at_price);
    const priceHTML = (listPrice && listPrice > sellingPrice)
      ? '<span class="was">' + window.Formatters.formatINR(listPrice) + '</span>' + window.Formatters.formatINR(sellingPrice)
      : window.Formatters.formatINR(sellingPrice);

    const rawImg = p.image || p.primary_image_url || (p.images && p.images.length > 0 ? (typeof p.images[0] === "string" ? p.images[0] : (p.images[0].image_url || p.images[0].url)) : "");
    const imgPath = window.Formatters && window.Formatters.formatProductImage ? window.Formatters.formatProductImage(rawImg, true) : rawImg;
    const fallbackImgPath = window.Formatters && window.Formatters.formatProductImage ? window.Formatters.formatProductImage("assets/images/products/cream-white-paisley-kurti-1.png", true) : "../../assets/images/products/cream-white-paisley-kurti-1.png";

    const safeName = window.Formatters.escapeHTML(p.name);
    const mediaHTML = imgPath
      ? '<img src="' + imgPath + '" alt="' + safeName + '" width="300" height="400" loading="lazy" decoding="async" onerror="this.onerror=null; this.src=\'' + fallbackImgPath + '\';">'
      : '<div class="media-slot" data-placeholder="Add product image"></div>';

    const wishlisted = isWishlisted(p.id);
    const stockQty = p.stock_quantity !== undefined ? p.stock_quantity : (p.stock !== undefined ? p.stock : 0);
    const isOutOfStock = stockQty <= 0;
    const isChecked = selectedIds.has(String(p.id));
    if (!cardQuantities[p.id]) cardQuantities[p.id] = 1;

    return `
      <article class="product-card" data-id="${window.Formatters.escapeHTML(p.id)}">
        <div class="product-media" style="position:relative;">
          ${bulkMode ? `<label class="lk-bulk-select-wrap" aria-label="Select ${safeName}"><input type="checkbox" data-bulk-select="${window.Formatters.escapeHTML(p.id)}" ${isChecked ? "checked" : ""}></label>` : ""}
          <button type="button" class="wishlist-btn ${wishlisted ? "active" : ""}" data-wishlist="${window.Formatters.escapeHTML(p.id)}" aria-label="${wishlisted ? "Remove from" : "Add to"} wishlist" aria-pressed="${wishlisted ? "true" : "false"}">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7.5-4.6-10-9.2C.4 8.1 2 4.5 5.6 4c2.1-.3 4 .8 6.4 3.5C14.4 4.8 16.3 3.7 18.4 4c3.6.5 5.2 4.1 3.6 7.8C19.5 16.4 12 21 12 21z"></path></svg>
          </button>
          <a href="product-details.html?id=${encodeURIComponent(p.id)}" style="display:block;width:100%;height:100%;" aria-label="View ${safeName}">
            ${mediaHTML}
          </a>
          ${isOutOfStock ? '<span style="position:absolute; top:.6em; left:.6em; background:rgba(0,0,0,.78); color:#fff; font-size:.68rem; font-weight:600; padding:.2em .6em; border-radius:3px; text-transform:uppercase;">Out of Stock</span>' : ""}
        </div>
        <h3 class="product-name"><a href="product-details.html?id=${encodeURIComponent(p.id)}">${safeName}</a></h3>
        <p class="product-price">${priceHTML}</p>
        <div class="product-rating" aria-label="Rated ${p.rating || "4.9"} out of 5">
          <span aria-hidden="true">★</span> <span>${p.rating || "4.9"}</span> <span style="color:var(--ink-muted); font-weight:normal;">(${p.reviews || "24"})</span>
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:.5em; margin-top:.8em;">
          <button type="button" class="btn btn-outline product-btn" data-add="${window.Formatters.escapeHTML(p.id)}" ${isOutOfStock ? "disabled" : ""} style="padding:.5em .3em; font-size:.76rem;">${isOutOfStock ? "Out of Stock" : "Add to Bag"}</button>
          <button type="button" class="btn btn-primary product-btn" data-buy="${window.Formatters.escapeHTML(p.id)}" ${isOutOfStock ? "disabled" : ""} style="padding:.5em .3em; font-size:.76rem;">Buy Now</button>
        </div>
      </article>
    `;
  }

  function appendNextChunk(grid) {
    const slice = lastFilteredList.slice(renderedCount, renderedCount + RENDER_CHUNK_SIZE);
    if (!slice.length) return;
    grid.insertAdjacentHTML("beforeend", slice.map(renderProductCard).join(""));
    renderedCount += slice.length;

    const oldSentinel = document.getElementById("lkGridSentinel");
    if (oldSentinel) oldSentinel.remove();

    if (renderedCount < lastFilteredList.length) {
      const sentinel = document.createElement("div");
      sentinel.id = "lkGridSentinel";
      sentinel.style.cssText = "grid-column:1/-1;height:1px;";
      grid.appendChild(sentinel);
      if ("IntersectionObserver" in window) {
        if (chunkObserver) chunkObserver.disconnect();
        chunkObserver = new IntersectionObserver(function (entries) {
          if (entries.some(function (e) { return e.isIntersecting; })) {
            appendNextChunk(grid);
          }
        }, { rootMargin: "200px" });
        chunkObserver.observe(sentinel);
      }
    }
  }

  function drawItems(productsToDraw) {
    const grid = document.getElementById("productGrid");
    const countEl = document.getElementById("resultsCount");
    if (!grid) return;

    renderFilterChips();
    const items = filterAndSort(productsToDraw);
    lastFilteredList = items;
    renderedCount = 0;

    if (countEl) {
      countEl.textContent = `Showing ${items.length} ${items.length === 1 ? "item" : "items"}`;
    }

    if (items.length === 0) {
      grid.innerHTML = `
        <div class="empty-products-notice">
          <h3>No products match these filters</h3>
          <p>Try widening your price range, switching collections, or clearing your filters to explore all kurtis.</p>
          <button type="button" class="btn btn-primary" id="lkEmptyClearBtn" style="margin-top:0.8em;">Clear All Filters</button>
        </div>
      `;
      const clearBtn = document.getElementById("lkEmptyClearBtn");
      if (clearBtn) clearBtn.addEventListener("click", function () { clearSingleFilter("all"); });
      return;
    }

    grid.innerHTML = "";
    appendNextChunk(grid);
    updateBulkUI();
  }

  function updateBulkUI() {
    const bar = document.getElementById("productBulkBar");
    const countEl = document.getElementById("productBulkCount");
    const toggleBtn = document.getElementById("lkToggleBulkMode");
    if (toggleBtn) {
      toggleBtn.setAttribute("aria-pressed", bulkMode ? "true" : "false");
      toggleBtn.textContent = bulkMode ? "Done Selecting" : "Select Multiple";
    }
    if (bar) bar.classList.toggle("hidden", !bulkMode);
    if (countEl) countEl.textContent = `${selectedIds.size} selected`;
  }

  function renderErrorState(grid, msg) {
    grid.innerHTML = `
      <div class="lk-error-state" role="alert">
        <h3>Couldn't refresh the catalog</h3>
        <p>${window.Formatters.escapeHTML(msg || "Please check your internet connection and try again.")}</p>
        <button type="button" class="btn btn-primary" id="lkRetryProductsBtn">Retry</button>
      </div>
    `;
    const retryBtn = document.getElementById("lkRetryProductsBtn");
    if (retryBtn) retryBtn.addEventListener("click", fetchAndRender);
  }

  async function fetchAndRender() {
    const grid = document.getElementById("productGrid");
    if (!grid) return;

    if (globalFetchedProducts.length > 0) {
      drawItems(globalFetchedProducts);
    } else if (window.Loader) {
      window.Loader.show(grid);
    }

    if (window.ProductAPI && window.ProductAPI.getProducts) {
      try {
        const res = await window.ProductAPI.getProducts({ per_page: 100 });
        if (res.success && res.data) {
          const list = Array.isArray(res.data) ? res.data : (res.data.products || []);
          if (Array.isArray(list) && list.length > 0) {
            globalFetchedProducts = list;
            if (window.StorageUtils) {
              window.StorageUtils.writeJSON(window.RV_CONFIG ? window.RV_CONFIG.STORAGE_KEYS.PRODUCTS : "rv_products", list);
            }
            drawItems(globalFetchedProducts);
          }
        } else if (globalFetchedProducts.length === 0) {
          renderErrorState(grid, res.error);
        }
      } catch (err) {
        console.warn("Could not fetch products from API, using cached data:", err);
        if (globalFetchedProducts.length === 0) renderErrorState(grid);
      }
    }
  }

  function findProductById(id) {
    if (!id) return null;
    const strId = String(id).trim();
    return globalFetchedProducts.find(function (p) { return String(p.id).trim() === strId; }) ||
      DEFAULT_PRODUCTS.find(function (p) { return String(p.id).trim() === strId; }) || null;
  }

  function addToCart(id, btnEl) {
    const product = findProductById(id);
    if (!product) return;

    const stockQty = product.stock_quantity !== undefined ? product.stock_quantity : (product.stock !== undefined ? product.stock : 0);
    if (stockQty <= 0) {
      if (window.Toast) window.Toast.show("Sorry, this item is currently out of stock.", "warning");
      return;
    }

    const itemToAdd = Object.assign({}, product, { qty: 1, size: "M" });
    const isLoggedIn = window.NavbarComponent && window.NavbarComponent.isLoggedIn
      ? window.NavbarComponent.isLoggedIn()
      : Boolean(window.StorageUtils && (window.StorageUtils.readJSON("rv_current_user", null) || window.StorageUtils.readJSON("rv_user", null)));

    if (!isLoggedIn) {
      if (window.StorageUtils) {
        window.StorageUtils.writeJSON("rv_pending_add_to_bag", { item: itemToAdd, returnUrl: window.location.href });
      }
      const loginPath = window.NavbarComponent && window.NavbarComponent.getLoginRedirectPath ? window.NavbarComponent.getLoginRedirectPath() : "../auth/login.html";
      window.location.href = loginPath;
      return;
    }

    let localCart = window.StorageUtils ? window.StorageUtils.readJSON("rv_cart", []) : cart;
    const existing = localCart.find(function (item) { return String(item.id).trim() === String(product.id).trim() && (item.size || "M") === "M"; });
    if (existing) existing.qty = (existing.qty || 1) + 1;
    else localCart.push(itemToAdd);
    cart = localCart;

    if (window.StorageUtils) {
      window.StorageUtils.writeJSON("rv_cart", cart);
      const user = window.StorageUtils.readJSON("rv_current_user", null) || window.StorageUtils.readJSON("rv_user", null);
      if (user && user.email) window.StorageUtils.writeJSON("rv_cart_" + user.email, cart);
    }

    if (window.ButtonFeedback && btnEl) window.ButtonFeedback.setState(btnEl, "success", "Added ✓");
    if (typeof window.renderCart === "function") window.renderCart();
    openDrawer();
    if (window.Toast) window.Toast.show(product.name + " added to bag", "success");
  }

  function buyNow(id) {
    const product = findProductById(id);
    if (!product) return;
    const checkoutContext = Object.assign({}, product, { qty: 1, size: "M" });
    if (window.StorageUtils) {
      window.StorageUtils.writeJSON("rv_buy_now_item", checkoutContext);
    }
    window.location.href = `checkout.html?buy_now=true&id=${encodeURIComponent(product.id)}&qty=1`;
  }

  function toggleWishlist(id) {
    const strId = String(id).trim();
    let wl = getWishlist();
    if (wl.includes(strId)) {
      wl = wl.filter(function (x) { return x !== strId; });
      if (window.Toast) window.Toast.show("Removed from wishlist", "info");
    } else {
      wl.push(strId);
      if (window.Toast) window.Toast.show("Saved to wishlist", "success");
    }
    saveWishlist(wl);
    drawItems(globalFetchedProducts);
  }

  function openDrawer() {
    if (typeof window.renderCart === "function") window.renderCart();
    if (window.Modal) window.Modal.open("cartDrawer");
    const ov = document.getElementById("drawerOverlay");
    if (ov) ov.classList.add("open");
  }

  document.addEventListener("DOMContentLoaded", function () {
    if (window.NavbarComponent) window.NavbarComponent.init();
    if (window.FooterComponent) window.FooterComponent.init();

    // Responsive Filter Controls: Desktop inline collapsible / Mobile slide-up popup overlay
    const advBtn = document.getElementById("lkAdvFilterToggle");
    const advPanel = document.getElementById("lkAdvFilterPanel");
    const filterOverlay = document.getElementById("lkMobileFilterOverlay");
    const mobileCloseBtn = document.getElementById("lkMobileFilterClose");
    const mobileClearBtn = document.getElementById("lkMobileClearFiltersBtn");
    const applyFiltersBtn = document.getElementById("lkApplyFiltersBtn");
    const filterGroupsEl = document.querySelector(".filter-groups");
    const filterActionsCol = document.querySelector(".filter-actions-col");
    const mobileMQ = window.matchMedia ? window.matchMedia("(max-width: 768px)") : { matches: window.innerWidth <= 768 };

    let mobileSheetOpen = false;
    let savedSnapshot = null;

    function isMobileView() {
      return mobileMQ.matches;
    }

    function snapshotAdvancedControls() {
      const sizeBtn = document.querySelector("#sizeFilterGroup .lk-size-pill.active");
      return {
        minPrice: (document.getElementById("minPriceFilter") || {}).value || "",
        maxPrice: (document.getElementById("maxPriceFilter") || {}).value || "",
        size: sizeBtn ? (sizeBtn.dataset.sizeFilter || "") : "",
        availability: (document.getElementById("availabilityFilter") || {}).value || "all"
      };
    }

    function restoreAdvancedControls(snap) {
      if (!snap) return;
      const minEl = document.getElementById("minPriceFilter");
      const maxEl = document.getElementById("maxPriceFilter");
      const availEl = document.getElementById("availabilityFilter");
      if (minEl) minEl.value = snap.minPrice;
      if (maxEl) maxEl.value = snap.maxPrice;
      if (availEl) availEl.value = snap.availability;
      document.querySelectorAll("#sizeFilterGroup .lk-size-pill").forEach(function (b) {
        b.classList.toggle("active", (b.dataset.sizeFilter || "") === snap.size);
      });
    }

    function updateFilterButtonBadge() {
      if (!advBtn) return;
      const snap = snapshotAdvancedControls();
      let activeCount = 0;
      if (snap.minPrice) activeCount++;
      if (snap.maxPrice) activeCount++;
      if (snap.size) activeCount++;
      if (snap.availability && snap.availability !== "all") activeCount++;
      const arrow = isMobileView() ? "" : ' <span aria-hidden="true">▾</span>';
      advBtn.innerHTML = activeCount > 0 ? `Filters (${activeCount})${arrow}` : `Filters${arrow}`;
    }

    // Reposition ONLY the single Filters button directly below Select Multiple on mobile,
    // and back to its original desktop spot above 768px — zero duplicated controls.
    function syncFilterButtonPlacement() {
      if (!advBtn || !filterGroupsEl || !filterActionsCol) return;
      if (isMobileView()) {
        if (advBtn.parentNode !== filterActionsCol) {
          filterActionsCol.appendChild(advBtn);
        }
        advBtn.classList.add("lk-filter-btn-mobile");
        if (!mobileSheetOpen && advPanel) {
          advPanel.classList.add("hidden");
          advPanel.classList.remove("is-mobile-sheet-open");
          advPanel.setAttribute("role", "dialog");
          advPanel.setAttribute("aria-modal", "true");
          if (filterOverlay) filterOverlay.classList.remove("open");
          document.body.style.overflow = "";
        }
      } else {
        if (advBtn.parentNode !== filterGroupsEl) {
          filterGroupsEl.appendChild(advBtn);
        }
        advBtn.classList.remove("lk-filter-btn-mobile");
        mobileSheetOpen = false;
        document.body.style.overflow = "";
        if (filterOverlay) filterOverlay.classList.remove("open");
        if (advPanel) {
          advPanel.classList.remove("is-mobile-sheet-open");
          advPanel.setAttribute("role", "region");
          advPanel.removeAttribute("aria-modal");
          try {
            const savedOpen = localStorage.getItem(ADV_PREF_KEY) === "true";
            advPanel.classList.toggle("hidden", !savedOpen);
            advBtn.setAttribute("aria-expanded", savedOpen ? "true" : "false");
          } catch (e) {}
        }
      }
      updateFilterButtonBadge();
    }

    function openMobileFilterSheet() {
      if (!advPanel) return;
      savedSnapshot = snapshotAdvancedControls();
      mobileSheetOpen = true;
      advPanel.classList.remove("hidden");
      if (filterOverlay) filterOverlay.classList.add("open");
      requestAnimationFrame(function () {
        advPanel.classList.add("is-mobile-sheet-open");
      });
      if (advBtn) advBtn.setAttribute("aria-expanded", "true");
      document.body.style.overflow = "hidden";
    }

    function closeMobileFilterSheet(discardChanges) {
      if (!advPanel || !mobileSheetOpen) return;
      if (discardChanges && savedSnapshot) {
        restoreAdvancedControls(savedSnapshot);
      }
      mobileSheetOpen = false;
      advPanel.classList.remove("is-mobile-sheet-open");
      if (filterOverlay) filterOverlay.classList.remove("open");
      if (advBtn) advBtn.setAttribute("aria-expanded", "false");
      document.body.style.overflow = "";
      setTimeout(function () {
        if (!mobileSheetOpen && isMobileView()) {
          advPanel.classList.add("hidden");
        }
      }, 240);
      savedSnapshot = null;
    }

    if (advBtn && advPanel) {
      advBtn.addEventListener("click", function () {
        if (isMobileView()) {
          if (mobileSheetOpen) closeMobileFilterSheet(true);
          else openMobileFilterSheet();
          return;
        }
        const isHidden = advPanel.classList.toggle("hidden");
        advBtn.setAttribute("aria-expanded", isHidden ? "false" : "true");
        try { localStorage.setItem(ADV_PREF_KEY, isHidden ? "false" : "true"); } catch (e) {}
      });
    }

    if (mobileCloseBtn) {
      mobileCloseBtn.addEventListener("click", function () { closeMobileFilterSheet(true); });
    }
    if (filterOverlay) {
      filterOverlay.addEventListener("click", function () { closeMobileFilterSheet(true); });
    }
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && mobileSheetOpen) {
        closeMobileFilterSheet(true);
      }
    });

    applyQueryToControls();
    syncFilterButtonPlacement();
    if (mobileMQ && mobileMQ.addEventListener) {
      mobileMQ.addEventListener("change", syncFilterButtonPlacement);
    } else if (mobileMQ && mobileMQ.addListener) {
      mobileMQ.addListener(syncFilterButtonPlacement);
    }
    fetchAndRender();

    const triggerUpdate = function () {
      syncURLFromControls();
      drawItems(globalFetchedProducts);
      updateFilterButtonBadge();
    };

    // Desktop bar controls (Collection & Sort) always apply immediately
    ["categoryFilter", "sortSelect"].forEach(function (id) {
      const el = document.getElementById(id);
      if (el) el.addEventListener("change", triggerUpdate);
    });

    // Advanced panel controls apply immediately on desktop, or wait for "Apply Filters" on mobile
    const availEl = document.getElementById("availabilityFilter");
    if (availEl) {
      availEl.addEventListener("change", function () {
        if (!isMobileView()) triggerUpdate();
      });
    }
    const debouncedPrice = window.Helpers ? window.Helpers.debounce(triggerUpdate, 220) : triggerUpdate;
    ["minPriceFilter", "maxPriceFilter"].forEach(function (id) {
      const el = document.getElementById(id);
      if (el) {
        el.addEventListener("input", function () {
          if (!isMobileView()) debouncedPrice();
        });
      }
    });

    const sizeGroup = document.getElementById("sizeFilterGroup");
    if (sizeGroup) {
      sizeGroup.addEventListener("click", function (e) {
        const pill = e.target.closest(".lk-size-pill");
        if (!pill) return;
        sizeGroup.querySelectorAll(".lk-size-pill").forEach(function (b) { b.classList.remove("active"); });
        pill.classList.add("active");
        if (!isMobileView()) triggerUpdate();
      });
    }

    if (applyFiltersBtn) {
      applyFiltersBtn.addEventListener("click", function () {
        triggerUpdate();
        closeMobileFilterSheet(false);
      });
    }

    const handleClearAll = function () {
      clearSingleFilter("all");
      updateFilterButtonBadge();
      if (mobileSheetOpen) {
        savedSnapshot = snapshotAdvancedControls();
      }
    };

    const clearBtn = document.getElementById("clearFiltersBtn");
    if (clearBtn) clearBtn.addEventListener("click", handleClearAll);
    if (mobileClearBtn) mobileClearBtn.addEventListener("click", handleClearAll);

    const chipWrap = document.getElementById("activeFilterChips");
    if (chipWrap) {
      chipWrap.addEventListener("click", function (e) {
        const btn = e.target.closest("[data-clear-chip]");
        if (btn) {
          clearSingleFilter(btn.dataset.clearChip);
          updateFilterButtonBadge();
        }
      });
    }

    // Bulk mode controls
    const toggleBulk = document.getElementById("lkToggleBulkMode");
    if (toggleBulk) {
      toggleBulk.addEventListener("click", function () {
        bulkMode = !bulkMode;
        if (!bulkMode) selectedIds.clear();
        updateBulkUI();
        drawItems(globalFetchedProducts);
      });
    }
    const selAllBtn = document.getElementById("bulkSelectAllProducts");
    if (selAllBtn) {
      selAllBtn.addEventListener("click", function () {
        lastFilteredList.forEach(function (p) { selectedIds.add(String(p.id)); });
        updateBulkUI();
        drawItems(globalFetchedProducts);
      });
    }
    const deselAllBtn = document.getElementById("bulkDeselectAllProducts");
    if (deselAllBtn) {
      deselAllBtn.addEventListener("click", function () {
        selectedIds.clear();
        updateBulkUI();
        drawItems(globalFetchedProducts);
      });
    }
    const bulkWishBtn = document.getElementById("bulkAddToWishlistBtn");
    if (bulkWishBtn) {
      bulkWishBtn.addEventListener("click", function () {
        if (!selectedIds.size) {
          if (window.Toast) window.Toast.show("Select at least one product first.", "warning");
          return;
        }
        const wl = getWishlist();
        let added = 0;
        selectedIds.forEach(function (id) {
          if (!wl.includes(id)) { wl.push(id); added++; }
        });
        saveWishlist(wl);
        if (window.ButtonFeedback) window.ButtonFeedback.setState(bulkWishBtn, "success", `Saved ${added}`);
        if (window.Toast) window.Toast.show(added > 0 ? `Added ${added} item(s) to wishlist.` : "Selected items are already in your wishlist.", "success");
        selectedIds.clear();
        bulkMode = false;
        updateBulkUI();
        drawItems(globalFetchedProducts);
      });
    }

    // Grid event delegation
    const grid = document.getElementById("productGrid");
    if (grid) {
      grid.addEventListener("click", function (e) {
        const addBtn = e.target.closest("[data-add]");
        const buyBtn = e.target.closest("[data-buy]");
        const wishBtn = e.target.closest("[data-wishlist]");
        if (addBtn) { e.stopPropagation(); addToCart(addBtn.dataset.add, addBtn); }
        if (buyBtn) { e.stopPropagation(); buyNow(buyBtn.dataset.buy); }
        if (wishBtn) { e.stopPropagation(); toggleWishlist(wishBtn.dataset.wishlist); }
      });
      grid.addEventListener("change", function (e) {
        const cb = e.target.closest("[data-bulk-select]");
        if (!cb) return;
        const id = String(cb.dataset.bulkSelect);
        if (cb.checked) selectedIds.add(id);
        else selectedIds.delete(id);
        updateBulkUI();
      });
    }

    // Browser back/forward deep link sync
    window.addEventListener("popstate", function () {
      applyQueryToControls();
      drawItems(globalFetchedProducts);
    });

    // Locale currency format update
    window.addEventListener("localeChanged", function () {
      drawItems(globalFetchedProducts);
    });
  });
})();
