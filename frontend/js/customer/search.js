/* =========================================================
   LIKSHORA — Dedicated Search Page Controller
   Search suggestions, persistent history, advanced filters,
   deep-linked URL params, active chips & empty-state recovery
   ========================================================= */

(function () {
  const HISTORY_KEY = "lk_search_history";
  const SUGGESTED_TERMS = ["Paisley", "Cotton", "Sleeveless", "Floral", "Cream", "Maroon"];
  const DEFAULT_PRODUCTS = (window.RV_CONFIG && Array.isArray(window.RV_CONFIG.DEFAULT_PRODUCTS)) ? window.RV_CONFIG.DEFAULT_PRODUCTS : [];

  let liveSearchProducts = (function () {
    const stored = window.StorageUtils ? window.StorageUtils.readJSON(window.RV_CONFIG.STORAGE_KEYS.PRODUCTS, []) : [];
    return (Array.isArray(stored) && stored.length > 0 && stored[0] && stored[0].name) ? stored : DEFAULT_PRODUCTS.slice();
  })();

  let currentPage = 1;
  const itemsPerPage = 8;

  function getSearchHistory() {
    const list = window.StorageUtils ? window.StorageUtils.readJSON(HISTORY_KEY, []) : [];
    return Array.isArray(list) ? list.slice(0, 6) : [];
  }

  function recordSearchTerm(term) {
    const clean = (term || "").trim();
    if (clean.length < 2) return;
    const next = [clean].concat(getSearchHistory().filter(function (x) { return x.toLowerCase() !== clean.toLowerCase(); })).slice(0, 6);
    if (window.StorageUtils) window.StorageUtils.writeJSON(HISTORY_KEY, next);
    renderSuggestions();
  }

  function renderSuggestions() {
    const wrap = document.getElementById("lkSearchSuggestions");
    if (!wrap) return;
    const history = getSearchHistory();
    let html = "";
    if (history.length > 0) {
      html += '<span style="font-size:0.74rem;color:var(--ink-muted);">Recent:</span>';
      html += history.map(function (t) {
        return `<button type="button" class="lk-suggestion-btn" data-suggest="${window.Formatters.escapeHTML(t)}">${window.Formatters.escapeHTML(t)}</button>`;
      }).join("");
      html += '<button type="button" class="link-btn" id="lkClearSearchHistory" style="font-size:0.72rem;color:var(--ink-muted);margin-left:4px;">Clear</button>';
    } else {
      html += '<span style="font-size:0.74rem;color:var(--ink-muted);">Try:</span>';
      html += SUGGESTED_TERMS.map(function (t) {
        return `<button type="button" class="lk-suggestion-btn" data-suggest="${window.Formatters.escapeHTML(t)}">${window.Formatters.escapeHTML(t)}</button>`;
      }).join("");
    }
    wrap.innerHTML = html;
    const clearBtn = document.getElementById("lkClearSearchHistory");
    if (clearBtn) {
      clearBtn.addEventListener("click", function () {
        if (window.StorageUtils) window.StorageUtils.remove(HISTORY_KEY);
        renderSuggestions();
      });
    }
  }

  function applyParamsFromURL() {
    const p = new URLSearchParams(window.location.search);
    const input = document.getElementById("searchPageInput");
    const cat = document.getElementById("searchCategoryFilter");
    const sort = document.getElementById("searchSortSelect");
    const minP = document.getElementById("searchMinPrice");
    const maxP = document.getElementById("searchMaxPrice");
    const avail = document.getElementById("searchAvailability");

    if (input) input.value = p.get("q") || "";
    if (cat) cat.value = p.get("category") || "all";
    if (sort) sort.value = p.get("sort") || "featured";
    if (minP) minP.value = p.get("minPrice") || "";
    if (maxP) maxP.value = p.get("maxPrice") || "";
    if (avail) avail.value = p.get("availability") || "all";
    currentPage = Math.max(1, parseInt(p.get("page") || "1", 10) || 1);

    const activeSize = p.get("size") || "";
    document.querySelectorAll("#searchSizeGroup .lk-size-pill").forEach(function (b) {
      b.classList.toggle("active", (b.dataset.searchSize || "") === activeSize);
    });
  }

  function syncURL() {
    const next = new URLSearchParams();
    const q = (document.getElementById("searchPageInput") || {}).value || "";
    const cat = (document.getElementById("searchCategoryFilter") || {}).value || "all";
    const sort = (document.getElementById("searchSortSelect") || {}).value || "featured";
    const minP = (document.getElementById("searchMinPrice") || {}).value || "";
    const maxP = (document.getElementById("searchMaxPrice") || {}).value || "";
    const avail = (document.getElementById("searchAvailability") || {}).value || "all";
    const sizeBtn = document.querySelector("#searchSizeGroup .lk-size-pill.active");
    const size = sizeBtn ? (sizeBtn.dataset.searchSize || "") : "";

    if (q.trim()) next.set("q", q.trim());
    if (cat && cat !== "all") next.set("category", cat);
    if (sort && sort !== "featured") next.set("sort", sort);
    if (minP) next.set("minPrice", minP);
    if (maxP) next.set("maxPrice", maxP);
    if (avail && avail !== "all") next.set("availability", avail);
    if (size) next.set("size", size);
    if (currentPage > 1) next.set("page", String(currentPage));

    const qs = next.toString();
    try { history.replaceState(null, "", window.location.pathname + (qs ? "?" + qs : "")); } catch (e) {}
  }

  function renderChips() {
    const wrap = document.getElementById("searchFilterChips");
    if (!wrap) return;
    const cat = (document.getElementById("searchCategoryFilter") || {}).value || "all";
    const minP = (document.getElementById("searchMinPrice") || {}).value || "";
    const maxP = (document.getElementById("searchMaxPrice") || {}).value || "";
    const avail = (document.getElementById("searchAvailability") || {}).value || "all";
    const sizeBtn = document.querySelector("#searchSizeGroup .lk-size-pill.active");
    const size = sizeBtn ? (sizeBtn.dataset.searchSize || "") : "";
    const chips = [];
    if (cat !== "all") chips.push({ key: "category", label: "Collection: " + cat });
    if (minP) chips.push({ key: "minPrice", label: "Min: ₹" + minP });
    if (maxP) chips.push({ key: "maxPrice", label: "Max: ₹" + maxP });
    if (avail !== "all") chips.push({ key: "availability", label: "In Stock Only" });
    if (size) chips.push({ key: "size", label: "Size: " + size });

    if (!chips.length) { wrap.classList.add("hidden"); wrap.innerHTML = ""; return; }
    wrap.classList.remove("hidden");
    wrap.innerHTML = chips.map(function (c) {
      return `<span class="lk-chip">${window.Formatters.escapeHTML(c.label)} <button type="button" data-sclear="${c.key}" aria-label="Remove filter">&times;</button></span>`;
    }).join("") + `<button type="button" class="link-btn" data-sclear="all" style="font-size:0.78rem;color:var(--ink-soft);">Clear all</button>`;
  }

  function clearFilters(key) {
    if (key === "all" || key === "q") { const el = document.getElementById("searchPageInput"); if (el) el.value = ""; }
    if (key === "all" || key === "category") { const el = document.getElementById("searchCategoryFilter"); if (el) el.value = "all"; }
    if (key === "all" || key === "minPrice") { const el = document.getElementById("searchMinPrice"); if (el) el.value = ""; }
    if (key === "all" || key === "maxPrice") { const el = document.getElementById("searchMaxPrice"); if (el) el.value = ""; }
    if (key === "all" || key === "availability") { const el = document.getElementById("searchAvailability"); if (el) el.value = "all"; }
    if (key === "all" || key === "sort") { const el = document.getElementById("searchSortSelect"); if (el) el.value = "featured"; }
    if (key === "all" || key === "size") {
      document.querySelectorAll("#searchSizeGroup .lk-size-pill").forEach(function (b) { b.classList.toggle("active", !b.dataset.searchSize); });
    }
    currentPage = 1;
    syncURL();
    executeSearch();
  }

  function renderProductCard(p) {
    const sellingPrice = p.selling_price !== undefined ? p.selling_price : p.price;
    const listPrice = p.list_price !== undefined ? p.list_price : (p.was !== undefined ? p.was : p.compare_at_price);
    const priceHTML = (listPrice && listPrice > sellingPrice)
      ? '<span class="was">' + window.Formatters.formatINR(listPrice) + '</span>' + window.Formatters.formatINR(sellingPrice)
      : window.Formatters.formatINR(sellingPrice);
    const rawImg = p.image || p.primary_image_url || (p.images && p.images.length > 0 ? (typeof p.images[0] === "string" ? p.images[0] : (p.images[0].image_url || p.images[0].url)) : "");
    const imgPath = window.Formatters && window.Formatters.formatProductImage ? window.Formatters.formatProductImage(rawImg, true) : rawImg;
    const stockQty = p.stock_quantity !== undefined ? p.stock_quantity : (p.stock !== undefined ? p.stock : 0);
    const isOutOfStock = stockQty <= 0;
    const safeName = window.Formatters.escapeHTML(p.name);

    return `
      <article class="product-card" data-id="${window.Formatters.escapeHTML(p.id)}">
        <div class="product-media" style="position:relative;">
          <a href="product-details.html?id=${encodeURIComponent(p.id)}" style="display:block;width:100%;height:100%;">
            ${imgPath ? '<img src="' + imgPath + '" alt="' + safeName + '" width="300" height="400" loading="lazy" decoding="async">' : ""}
          </a>
          ${isOutOfStock ? '<span style="position:absolute; top:.6em; left:.6em; background:rgba(0,0,0,.78); color:#fff; font-size:.68rem; font-weight:600; padding:.2em .6em; border-radius:3px; text-transform:uppercase;">Out of Stock</span>' : ""}
          <div class="product-actions">
            <a href="product-details.html?id=${encodeURIComponent(p.id)}" class="product-btn buy-now">View Details</a>
            <button type="button" class="product-btn add-cart" data-add="${window.Formatters.escapeHTML(p.id)}" ${isOutOfStock ? "disabled" : ""}>${isOutOfStock ? "Out of Stock" : "Add to Bag"}</button>
          </div>
        </div>
        <h3 class="product-name"><a href="product-details.html?id=${encodeURIComponent(p.id)}">${safeName}</a></h3>
        <p class="product-price">${priceHTML}</p>
        <div class="product-rating"><span aria-hidden="true">★</span> <span>${p.rating || "4.8"}</span></div>
      </article>
    `;
  }

  async function fetchSearchProducts() {
    if (window.ProductAPI && window.ProductAPI.getProducts) {
      try {
        const res = await window.ProductAPI.getProducts({ per_page: 100 });
        if (res.success && res.data) {
          const list = Array.isArray(res.data.products) ? res.data.products : (Array.isArray(res.data) ? res.data : []);
          if (list.length > 0) liveSearchProducts = list;
        }
      } catch (e) {
        console.warn("Could not fetch products for search page:", e);
      }
    }
  }

  function executeSearch() {
    const query = ((document.getElementById("searchPageInput") || {}).value || "").trim().toLowerCase();
    const cat = (document.getElementById("searchCategoryFilter") || {}).value || "all";
    const sortVal = (document.getElementById("searchSortSelect") || {}).value || "featured";
    const minPVal = (document.getElementById("searchMinPrice") || {}).value;
    const maxPVal = (document.getElementById("searchMaxPrice") || {}).value;
    const minP = minPVal !== "" && minPVal !== undefined ? Number(minPVal) : null;
    const maxP = maxPVal !== "" && maxPVal !== undefined ? Number(maxPVal) : null;
    const avail = (document.getElementById("searchAvailability") || {}).value || "all";
    const sizeBtn = document.querySelector("#searchSizeGroup .lk-size-pill.active");
    const size = sizeBtn ? (sizeBtn.dataset.searchSize || "") : "";
    const grid = document.getElementById("searchResultsGrid");
    const countEl = document.getElementById("searchResultCount");
    if (!grid) return;

    renderChips();

    let matches = liveSearchProducts.filter(function (p) {
      if (!p) return false;
      const slug = (p.category || (p.category_rel && p.category_rel.slug) || "").toLowerCase();
      if (query) {
        const hay = ((p.name || "") + " " + (p.description || "") + " " + (p.tags || "") + " " + slug).toLowerCase();
        if (!hay.includes(query)) return false;
      }
      if (cat !== "all" && slug !== cat.toLowerCase()) return false;
      const price = Number(p.selling_price !== undefined ? p.selling_price : p.price) || 0;
      if (minP !== null && !isNaN(minP) && price < minP) return false;
      if (maxP !== null && !isNaN(maxP) && price > maxP) return false;
      const stockQty = p.stock_quantity !== undefined ? p.stock_quantity : (p.stock !== undefined ? p.stock : 0);
      if (avail === "in-stock" && stockQty <= 0) return false;
      if (size) {
        const sizes = Array.isArray(p.sizes) ? p.sizes.map(String) : ["S", "M", "L", "XL", "XXL"];
        if (!sizes.includes(size)) return false;
      }
      return true;
    });

    if (sortVal === "price-asc") matches.sort(function (a, b) { return (a.selling_price ?? a.price) - (b.selling_price ?? b.price); });
    else if (sortVal === "price-desc") matches.sort(function (a, b) { return (b.selling_price ?? b.price) - (a.selling_price ?? a.price); });
    else if (sortVal === "rating-desc") matches.sort(function (a, b) { return (b.rating || 0) - (a.rating || 0); });

    if (countEl) {
      countEl.textContent = `Found ${matches.length} ${matches.length === 1 ? "result" : "results"}${query ? " for “" + query + "”" : ""}`;
    }

    if (matches.length === 0) {
      const suggBtns = SUGGESTED_TERMS.slice(0, 4).map(function (t) {
        return `<button type="button" class="lk-suggestion-btn" data-empty-suggest="${t}">${t}</button>`;
      }).join("");
      grid.innerHTML = `
        <div class="empty-products-notice">
          <h3>No results found</h3>
          <p>Try searching for a fabric, print, or style — or clear your active filters.</p>
          <div style="display:flex;gap:0.5em;justify-content:center;flex-wrap:wrap;margin:1em 0;">${suggBtns}</div>
          <button type="button" class="btn btn-outline" id="lkSearchResetBtn">Reset Search &amp; Filters</button>
        </div>
      `;
      const resetBtn = document.getElementById("lkSearchResetBtn");
      if (resetBtn) resetBtn.addEventListener("click", function () { clearFilters("all"); });
      grid.querySelectorAll("[data-empty-suggest]").forEach(function (b) {
        b.addEventListener("click", function () {
          const inp = document.getElementById("searchPageInput");
          if (inp) inp.value = b.dataset.emptySuggest;
          recordSearchTerm(b.dataset.emptySuggest);
          currentPage = 1;
          syncURL();
          executeSearch();
        });
      });
      if (window.Pagination) window.Pagination.render({ totalItems: 0, containerId: "searchPaginationContainer" });
      return;
    }

    const start = (currentPage - 1) * itemsPerPage;
    grid.innerHTML = matches.slice(start, start + itemsPerPage).map(renderProductCard).join("");

    if (window.Pagination) {
      window.Pagination.render({
        totalItems: matches.length,
        itemsPerPage: itemsPerPage,
        currentPage: currentPage,
        containerId: "searchPaginationContainer",
        onPageChange: function (newPage) {
          currentPage = newPage;
          syncURL();
          executeSearch();
          if (window.Helpers) window.Helpers.scrollToElement(grid);
        }
      });
    }
  }

  function addToCart(id, btnEl) {
    const product = liveSearchProducts.find(function (p) { return String(p.id).trim() === String(id).trim(); }) ||
      DEFAULT_PRODUCTS.find(function (p) { return String(p.id).trim() === String(id).trim(); });
    if (!product) return;

    const itemToAdd = Object.assign({}, product, { qty: 1, size: "M" });
    const isLoggedIn = window.NavbarComponent && window.NavbarComponent.isLoggedIn
      ? window.NavbarComponent.isLoggedIn()
      : Boolean(window.StorageUtils && (window.StorageUtils.readJSON("rv_current_user", null) || window.StorageUtils.readJSON("rv_user", null)));

    if (!isLoggedIn) {
      if (window.StorageUtils) window.StorageUtils.writeJSON("rv_pending_add_to_bag", { item: itemToAdd, returnUrl: window.location.href });
      window.location.href = "../auth/login.html";
      return;
    }

    let localCart = window.StorageUtils ? window.StorageUtils.readJSON("rv_cart", []) : [];
    const existing = localCart.find(function (item) { return String(item.id).trim() === String(id).trim() && (item.size || "M") === "M"; });
    if (existing) existing.qty = (existing.qty || 1) + 1;
    else localCart.push(itemToAdd);
    if (window.StorageUtils) {
      window.StorageUtils.writeJSON("rv_cart", localCart);
      const user = window.StorageUtils.readJSON("rv_current_user", null) || window.StorageUtils.readJSON("rv_user", null);
      if (user && user.email) window.StorageUtils.writeJSON("rv_cart_" + user.email, localCart);
    }
    if (window.ButtonFeedback && btnEl) window.ButtonFeedback.setState(btnEl, "success", "Added ✓");
    if (typeof window.renderCart === "function") window.renderCart();
    window.dispatchEvent(new Event("cartUpdated"));
    if (window.Toast) window.Toast.show(product.name + " added to bag", "success");
    if (window.Modal && document.getElementById("cartDrawer")) {
      window.Modal.open("cartDrawer");
      const ov = document.getElementById("drawerOverlay");
      if (ov) ov.classList.add("open");
    }
  }

  document.addEventListener("DOMContentLoaded", function () {
    if (window.NavbarComponent) window.NavbarComponent.init();
    if (window.FooterComponent) window.FooterComponent.init();

    applyParamsFromURL();
    renderSuggestions();
    executeSearch();
    fetchSearchProducts().then(executeSearch);

    const inputEl = document.getElementById("searchPageInput");
    const runSearch = function (saveHist) {
      if (saveHist && inputEl && inputEl.value.trim()) recordSearchTerm(inputEl.value);
      currentPage = 1;
      syncURL();
      executeSearch();
    };

    if (inputEl) {
      inputEl.addEventListener("input", window.Helpers.debounce(function () { runSearch(false); }, 250));
      inputEl.addEventListener("keydown", function (e) {
        if (e.key === "Enter") { e.preventDefault(); runSearch(true); }
      });
    }
    const btnSubmit = document.getElementById("searchPageBtn");
    if (btnSubmit) btnSubmit.addEventListener("click", function () { runSearch(true); });

    const advToggle = document.getElementById("searchAdvToggle");
    const advPanel = document.getElementById("searchAdvPanel");
    if (advToggle && advPanel) {
      advToggle.addEventListener("click", function () {
        const isHidden = advPanel.classList.toggle("hidden");
        advToggle.setAttribute("aria-expanded", isHidden ? "false" : "true");
      });
    }

    ["searchCategoryFilter", "searchSortSelect", "searchAvailability"].forEach(function (id) {
      const el = document.getElementById(id);
      if (el) el.addEventListener("change", function () { runSearch(false); });
    });
    const debouncedPrice = window.Helpers.debounce(function () { runSearch(false); }, 220);
    ["searchMinPrice", "searchMaxPrice"].forEach(function (id) {
      const el = document.getElementById(id);
      if (el) el.addEventListener("input", debouncedPrice);
    });

    const sizeGroup = document.getElementById("searchSizeGroup");
    if (sizeGroup) {
      sizeGroup.addEventListener("click", function (e) {
        const b = e.target.closest(".lk-size-pill");
        if (!b) return;
        sizeGroup.querySelectorAll(".lk-size-pill").forEach(function (x) { x.classList.remove("active"); });
        b.classList.add("active");
        runSearch(false);
      });
    }

    const clearAll = document.getElementById("searchClearAllBtn");
    if (clearAll) clearAll.addEventListener("click", function () { clearFilters("all"); });

    const chipsWrap = document.getElementById("searchFilterChips");
    if (chipsWrap) {
      chipsWrap.addEventListener("click", function (e) {
        const b = e.target.closest("[data-sclear]");
        if (b) clearFilters(b.dataset.sclear);
      });
    }

    const suggWrap = document.getElementById("lkSearchSuggestions");
    if (suggWrap) {
      suggWrap.addEventListener("click", function (e) {
        const b = e.target.closest("[data-suggest]");
        if (!b) return;
        if (inputEl) inputEl.value = b.dataset.suggest;
        runSearch(true);
      });
    }

    const grid = document.getElementById("searchResultsGrid");
    if (grid) {
      grid.addEventListener("click", function (e) {
        const addBtn = e.target.closest("[data-add]");
        if (addBtn) addToCart(addBtn.dataset.add, addBtn);
      });
    }

    window.addEventListener("popstate", function () { applyParamsFromURL(); executeSearch(); });
    window.addEventListener("localeChanged", executeSearch);
  });
})();
