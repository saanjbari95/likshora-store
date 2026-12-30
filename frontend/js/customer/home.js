/* =========================================================
   LIKSHORA — Customer Home Page Script Logic
   Product catalog management, hero slider, category filters & cart
   ========================================================= */

(function() {
  // Recovery-link safety net: if an older email link lands on the homepage with
  // Supabase password recovery parameters, forward straight to reset-password.html
  (function redirectRecoveryLinkIfNeeded() {
    const hash = window.location.hash || "";
    const search = window.location.search || "";
    const hParams = new URLSearchParams(hash.startsWith("#") ? hash.slice(1) : hash);
    const qParams = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
    const type = (hParams.get("type") || qParams.get("type") || "").toLowerCase();
    const hasRecoveryToken = Boolean(hParams.get("access_token") || qParams.get("token_hash") || hParams.get("error_code") === "otp_expired");
    if (type === "recovery" && hasRecoveryToken) {
      window.location.replace("pages/auth/reset-password.html" + search + hash);
    }
  })();

  const initialCache = window.StorageUtils ? window.StorageUtils.readJSON(window.RV_CONFIG ? window.RV_CONFIG.STORAGE_KEYS.PRODUCTS : "rv_products", []) : [];
  let liveProducts = (Array.isArray(initialCache) && initialCache.length > 0) ? initialCache : ((window.RV_CONFIG && window.RV_CONFIG.DEFAULT_PRODUCTS) ? window.RV_CONFIG.DEFAULT_PRODUCTS : []);
  let cart = window.StorageUtils ? window.StorageUtils.readJSON("rv_cart", []) : [];
  let checkoutContext = null;
  let currentUser = window.StorageUtils ? window.StorageUtils.readJSON(window.RV_CONFIG ? window.RV_CONFIG.STORAGE_KEYS.USER : "rv_current_user", null) : null;
  let activeCategory = "all";
  let liveSiteContent = null;
  const cardQuantities = {};

  function getWishlist() {
    if (!window.StorageUtils) return [];
    const stored = window.StorageUtils.readJSON("rv_wishlist", []);
    if (Array.isArray(stored)) return stored;
    if (stored && typeof stored === "object") {
      return Object.keys(stored).filter(function(k) { return stored[k]; });
    }
    return [];
  }

  function isWishlisted(id) {
    const wl = getWishlist();
    const strId = String(id).trim();
    return wl.some(function(item) { return String(item).trim() === strId; });
  }

  function toggleWishlist(id) {
    const product = (liveProducts && liveProducts.find(function(p) { return String(p.id).trim() === String(id).trim(); })) ||
      (window.StorageUtils ? (window.StorageUtils.readJSON("rv_products", []) || []).find(function(p) { return String(p.id).trim() === String(id).trim(); }) : null);
    if (!product) return;

    let wl = getWishlist();
    const strId = String(id).trim();
    if (wl.some(function(item) { return String(item).trim() === strId; })) {
      wl = wl.filter(function(item) { return String(item).trim() !== strId; });
      if (window.Toast) window.Toast.show("Removed from wishlist");
    } else {
      wl.push(strId);
      if (window.Toast) window.Toast.show("Saved to wishlist");
    }
    if (window.StorageUtils) {
      window.StorageUtils.writeJSON("rv_wishlist", wl);
    }
    renderProducts();
    renderBestCollection();
  }

  let productsPromise = null;

  function isValidCatalog(list) {
    return Array.isArray(list) && list.length > 0 && list.every(function(p) { return p && p.id && p.name && (p.price !== undefined || p.selling_price !== undefined); });
  }

  async function fetchProductsFromAPI(forceFresh) {
    if (productsPromise) return await productsPromise;

    productsPromise = (async function() {
      if (window.ProductAPI && window.ProductAPI.getProducts) {
        try {
          const res = await window.ProductAPI.getProducts({ per_page: 100 });
          if (res.success && res.data) {
            const list = Array.isArray(res.data.products) ? res.data.products : (Array.isArray(res.data) ? res.data : []);
            if (Array.isArray(list)) {
              liveProducts = list;
              if (window.StorageUtils) {
                window.StorageUtils.writeJSON(window.RV_CONFIG.STORAGE_KEYS.PRODUCTS, liveProducts);
              }
              return liveProducts;
            }
          }
        } catch (e) {
          console.warn("[home.js] Could not fetch products from API:", e);
        }
      }
      if (!forceFresh && isValidCatalog(liveProducts)) return liveProducts;
      const fallbackProducts = window.StorageUtils ? window.StorageUtils.readJSON(window.RV_CONFIG.STORAGE_KEYS.PRODUCTS, []) : [];
      liveProducts = isValidCatalog(fallbackProducts) ? fallbackProducts : (window.RV_CONFIG ? window.RV_CONFIG.DEFAULT_PRODUCTS : []);
      if (window.StorageUtils && isValidCatalog(liveProducts)) {
        window.StorageUtils.writeJSON(window.RV_CONFIG.STORAGE_KEYS.PRODUCTS, liveProducts);
      }
      return liveProducts;
    })();

    const result = await productsPromise;
    productsPromise = null;
    if (window.setSearchProducts) window.setSearchProducts(result);
    return result;
  }

  function createProductCardHTML(p) {
    const pId = p.id;
    if (!cardQuantities[pId]) cardQuantities[pId] = 1;

    const sellingPrice = p.selling_price !== undefined ? p.selling_price : p.price;
    const listPrice = p.list_price !== undefined ? p.list_price : (p.was !== undefined ? p.was : p.compare_at_price);

    const priceHTML = (listPrice && listPrice > sellingPrice)
      ? '<span class="was">' + window.Formatters.formatINR(listPrice) + '</span>' + window.Formatters.formatINR(sellingPrice)
      : window.Formatters.formatINR(sellingPrice);

    let rawImg = p.image_url || p.image || (p.images && p.images.length > 0 ? (typeof p.images[0] === 'string' ? p.images[0] : (p.images[0].image_url || p.images[0].url)) : "");
    let imgPath = window.Formatters && window.Formatters.formatProductImage ? window.Formatters.formatProductImage(rawImg, false) : rawImg;

    const fallbackImgPath = window.Formatters && window.Formatters.formatProductImage ? window.Formatters.formatProductImage("assets/images/products/cream-white-paisley-kurti-1.png", false) : "assets/images/products/cream-white-paisley-kurti-1.png";

    const mediaHTML = imgPath
      ? '<img src="' + imgPath + '" alt="' + window.Formatters.escapeHTML(p.name) + '" loading="lazy" decoding="async" onerror="this.onerror=null; this.src=\'' + fallbackImgPath + '\';">'
      : '<div class="media-slot" data-placeholder="Add product image"></div>';

    const wishlisted = isWishlisted(pId);
    const stockQty = p.stock_quantity !== undefined ? p.stock_quantity : (p.stock !== undefined ? p.stock : 0);
    const isOutOfStock = stockQty <= 0;

    return `
      <article class="product-card" data-id="${pId}">
        <div class="product-media" onclick="window.location.href='pages/customer/product-details.html?id=${pId}'" style="cursor:pointer; position:relative;">
          <button type="button" class="wishlist-btn ${wishlisted ? 'active' : ''}" data-wishlist="${pId}" aria-label="Toggle Wishlist">
            <svg viewBox="0 0 24 24"><path d="M12 21s-7.5-4.6-10-9.2C.4 8.1 2 4.5 5.6 4c2.1-.3 4 .8 6.4 3.5C14.4 4.8 16.3 3.7 18.4 4c3.6.5 5.2 4.1 3.6 7.8C19.5 16.4 12 21 12 21z"></path></svg>
          </button>
          ${mediaHTML}
          ${isOutOfStock ? '<span style="position:absolute; top:.6em; left:.6em; background:rgba(0,0,0,.75); color:#fff; font-size:.68rem; font-weight:600; padding:.2em .6em; border-radius:3px; text-transform:uppercase;">Out of Stock</span>' : ''}
        </div>
        <h3 class="product-name" onclick="window.location.href='pages/customer/product-details.html?id=${pId}'" style="cursor:pointer;">${window.Formatters.escapeHTML(p.name)}</h3>
        <p class="product-price">${priceHTML}</p>
        <div class="product-rating">
          <span>★</span> <span>${p.rating !== undefined && p.rating !== null ? p.rating : "4.9"}</span> <span style="color:var(--ink-soft); font-weight:normal;">(${p.reviews || "24"})</span>
        </div>

        <div style="display:grid; grid-template-columns:1fr 1fr; gap:.5em; margin-top:.8em;">
          <button type="button" class="btn btn-outline product-btn" data-add="${pId}" ${isOutOfStock ? 'disabled style="opacity:.5; cursor:not-allowed;"' : ''} style="padding:.5em .3em; font-size:.76rem;">${isOutOfStock ? 'Out of Stock' : 'Add to Bag'}</button>
          <button type="button" class="btn btn-primary product-btn" data-buy="${pId}" ${isOutOfStock ? 'disabled style="opacity:.5; cursor:not-allowed;"' : ''} style="padding:.5em .3em; font-size:.76rem;">Buy Now</button>
        </div>
      </article>
    `;
  }

  async function renderProducts() {
    const grid = document.getElementById("productGrid");
    if (!grid) return;

    if (!liveProducts || liveProducts.length === 0) {
      await fetchProductsFromAPI();
    }

    const categoryMatches = liveProducts.filter(function(p) { return p.category === activeCategory || (p.category_rel && p.category_rel.slug === activeCategory); });
    let filtered = activeCategory === "all" ? liveProducts : (categoryMatches.length > 0 ? categoryMatches : liveProducts);

    if (activeCategory === "all" && liveSiteContent && Array.isArray(liveSiteContent.weekKurtaProductIds) && liveSiteContent.weekKurtaProductIds.length > 0) {
      const curated = liveSiteContent.weekKurtaProductIds
        .map(function(id) { return liveProducts.find(function(p) { return String(p.id) === String(id); }); })
        .filter(Boolean);
      if (curated.length > 0) filtered = curated;
    }

    if (filtered.length === 0) {
      grid.innerHTML = '<div style="grid-column: 1/-1; text-align: center; padding: 3em 1em; color: var(--text-soft); font-family: var(--font-body);"><p style="font-size: 1.1rem;">No products available in this category.</p></div>';
      return;
    }

    grid.innerHTML = filtered.map(createProductCardHTML).join("");
  }

  async function renderBestCollection() {
    const grid = document.getElementById("bestCollectionGrid");
    if (!grid) return;

    if (!liveProducts || liveProducts.length === 0) {
      await fetchProductsFromAPI();
    }

    let displayList = [];
    if (liveSiteContent && Array.isArray(liveSiteContent.bestCollectionProductIds) && liveSiteContent.bestCollectionProductIds.length > 0) {
      displayList = liveSiteContent.bestCollectionProductIds
        .map(function(id) { return liveProducts.find(function(p) { return String(p.id) === String(id); }); })
        .filter(Boolean);
    }

    if (displayList.length === 0) {
      const bestItems = liveProducts.filter(function(p) {
        return p.is_best_collection || p.featured || p.is_featured;
      });
      displayList = bestItems.length > 0 ? bestItems : liveProducts;
    }

    if (displayList.length === 0) {
      grid.innerHTML = '<div style="grid-column: 1/-1; text-align: center; padding: 3em 1em; color: var(--text-soft); font-family: var(--font-body);"><p style="font-size: 1.1rem;">No products in collection.</p></div>';
      return;
    }

    grid.innerHTML = displayList.map(createProductCardHTML).join("");
  }

  function addToCart(id) {
    const product = (liveProducts && liveProducts.find(function(p) { return String(p.id).trim() === String(id).trim(); })) ||
      (window.StorageUtils ? (window.StorageUtils.readJSON("rv_products", []) || []).find(function(p) { return String(p.id).trim() === String(id).trim(); }) : null);
    if (!product) return;

    const stockQty = product.stock_quantity !== undefined ? product.stock_quantity : (product.stock !== undefined ? product.stock : 0);
    if (stockQty <= 0) {
      if (window.Toast) window.Toast.show("Sorry, this item is currently out of stock.");
      return;
    }

    const qty = 1;
    const itemToAdd = Object.assign({}, product, { qty: 1, size: 'M' });

    const isLoggedIn = window.NavbarComponent && window.NavbarComponent.isLoggedIn
      ? window.NavbarComponent.isLoggedIn()
      : Boolean(window.StorageUtils && (window.StorageUtils.readJSON("rv_current_user", null) || window.StorageUtils.readJSON("rv_user", null)));

    if (!isLoggedIn) {
      if (window.StorageUtils) {
        window.StorageUtils.writeJSON("rv_pending_add_to_bag", { item: itemToAdd, returnUrl: window.location.href });
      }
      const loginPath = window.NavbarComponent && window.NavbarComponent.getLoginRedirectPath ? window.NavbarComponent.getLoginRedirectPath() : "pages/auth/login.html";
      window.location.href = loginPath;
      return;
    }

    let localCart = window.StorageUtils ? window.StorageUtils.readJSON("rv_cart", []) : cart;
    const existing = localCart.find(function(item) { return String(item.id).trim() === String(id).trim() && (item.size || 'M') === 'M'; });
    if (existing) {
      existing.qty = (existing.qty || 1) + 1;
    } else {
      localCart.push(itemToAdd);
    }
    cart = localCart;
    if (window.StorageUtils) {
      window.StorageUtils.writeJSON("rv_cart", cart);
      const user = window.StorageUtils.readJSON("rv_current_user", null) || window.StorageUtils.readJSON("rv_user", null);
      if (user && user.email) {
        window.StorageUtils.writeJSON("rv_cart_" + user.email, cart);
      }
    }
    renderCart();
    openDrawer();
    if (window.Toast) window.Toast.show(product.name + " added to bag");
  }

  function buyNow(id) {
    const product = (liveProducts && liveProducts.find(function(p) { return String(p.id).trim() === String(id).trim(); })) ||
      (window.StorageUtils ? (window.StorageUtils.readJSON("rv_products", []) || []).find(function(p) { return String(p.id).trim() === String(id).trim(); }) : null);
    if (!product) return;
    const qty = 1;
    const checkoutContext = Object.assign({}, product, { qty: 1, size: 'M' });
    const checkoutInfo = {
      contact: { name: "Customer", email: "customer@example.com", phone: "9876543210" },
      address: { recipient: "Valued Customer", street: "Flat 402, Lotus Apartments, MG Road", city: "Bengaluru", state: "Karnataka", pincode: "560001" },
      shippingFee: 0,
      subtotal: product.price,
      grandTotal: product.price,
      items: [checkoutContext]
    };
    if (window.StorageUtils) {
      window.StorageUtils.writeJSON("rv_buy_now_item", checkoutContext);
      window.StorageUtils.writeJSON("rv_checkout_info", checkoutInfo);
    }
    window.location.href = `pages/customer/checkout.html?buy_now=true&id=${product.id}&qty=1`;
  }

  function renderCart() {
    cart = window.StorageUtils ? window.StorageUtils.readJSON("rv_cart", []) : cart;
    const itemsWrap = document.getElementById("drawerItems");
    const totalEl = document.getElementById("drawerTotal");

    if (!itemsWrap || !totalEl) return;

    if (cart.length === 0) {
      itemsWrap.innerHTML = '<p class="drawer-empty" id="drawerEmpty">Your bag is empty — the edit is waiting.</p>';
    } else {
      itemsWrap.innerHTML = cart.map(function(item) {
        let rawImg = item.image || (item.images && item.images.length > 0 ? (typeof item.images[0] === 'string' ? item.images[0] : item.images[0].url) : "");
        let imgPath = window.Formatters && window.Formatters.formatProductImage ? window.Formatters.formatProductImage(rawImg, false) : rawImg;
        let itemTotal = item.price * (item.qty || 1);

        return `
          <div class="drawer-item" data-id="${item.id}" data-size="${item.size || 'M'}">
            <div class="media-slot" data-placeholder="Product">${imgPath ? '<img src="' + imgPath + '" alt="' + window.Formatters.escapeHTML(item.name) + '">' : ''}</div>
            <div class="drawer-item-info" style="display:flex; flex-direction:column; gap:.2em;">
              <p class="drawer-item-name" style="font-family:var(--font-display); font-size:.92rem; margin:0;">${window.Formatters.escapeHTML(item.name)}</p>
              ${item.size ? `<p class="drawer-item-size" style="font-size:.78rem; color:var(--ink-soft); margin:0;">Size: <strong>${item.size}</strong></p>` : ''}
              <p class="drawer-item-price" style="font-size:.8rem; color:var(--ink-soft); margin:0;">Price: ${window.Formatters.formatINR(item.price)}</p>
              <div class="drawer-item-qty" style="display:flex; align-items:center; gap:.4em; margin-top:.3em;">
                <button type="button" class="qty-btn" data-qty-down="${item.id}" data-size="${item.size || 'M'}">-</button>
                <span style="font-size:.82rem; font-weight:500;">Qty: ${item.qty || 1}</span>
                <button type="button" class="qty-btn" data-qty-up="${item.id}" data-size="${item.size || 'M'}">+</button>
              </div>
              <p class="drawer-item-total" style="font-size:.82rem; font-weight:600; color:var(--ink); margin-top:.2em;">Total: ${window.Formatters.formatINR(itemTotal)}</p>
            </div>
            <button class="drawer-item-remove" data-remove="${item.id}" data-size="${item.size || 'M'}">Remove</button>
          </div>
        `;
      }).join("");
    }

    const total = cart.reduce(function(sum, item) { return sum + item.price * (item.qty || 1); }, 0);
    const count = cart.reduce(function(sum, item) { return sum + (item.qty || 1); }, 0);

    totalEl.textContent = window.Formatters.formatINR(total);
    if (window.NavbarComponent) {
      window.NavbarComponent.updateCartBadge(count);
    }
    if (!checkoutContext) updateModalTotal();
  }

  function updateModalTotal() {
    const modalTotalEl = document.getElementById("modalTotal");
    if (!modalTotalEl) return;
    const total = checkoutContext 
      ? checkoutContext.price * checkoutContext.qty 
      : cart.reduce(function(sum, item) { return sum + item.price * item.qty; }, 0);
    modalTotalEl.textContent = window.Formatters.formatINR(total);
  }

  function openDrawer() {
    renderCart();
    window.Modal.open("cartDrawer");
    document.getElementById("drawerOverlay").classList.add("open");
  }

  function closeDrawer() {
    window.Modal.close("cartDrawer");
    document.getElementById("drawerOverlay").classList.remove("open");
  }



  let heroSliderTimer = null;

  const DEFAULT_HERO_SLIDES = [
    { title: "Welcome to Likshora", description: "Where elegance meets effortless style.", image: "assets/images/hero-slide-1.jpg" },
    { title: "Elegance, Made for You", description: "Timeless styles designed to make every moment beautiful.", image: "assets/images/hero-slide-2.jpg" },
    { title: "Where Tradition Meets Trend", description: "Contemporary fashion inspired by timeless Indian elegance.", image: "assets/images/hero-slide-3.jpg" },
    { title: "Timeless Looks, Modern You", description: "Classic charm with a modern touch.", image: "assets/images/hero-slide-4.jpg" },
    { title: "Everyday, But Effortless", description: "Comfortable styles made for your everyday moments.", image: "assets/images/hero-slide-5.jpg" }
  ];

  function initHeroSlider() {
    const slides = Array.from(document.querySelectorAll(".hero-slide"));
    const dotsWrap = document.getElementById("heroDots");
    if (!slides.length || !dotsWrap) return;

    if (heroSliderTimer) {
      clearInterval(heroSliderTimer);
      heroSliderTimer = null;
    }

    let index = 0;
    dotsWrap.innerHTML = "";
    slides.forEach(function(_, i) {
      const dot = document.createElement("button");
      dot.className = "hero-dot" + (i === 0 ? " active" : "");
      dot.addEventListener("click", function() { goTo(i); });
      dotsWrap.appendChild(dot);
    });

    const dots = Array.from(dotsWrap.children);

    function updateHeroOverlay(i) {
      const heroH1 = document.querySelector(".hero-content h1");
      const heroSub = document.querySelector(".hero-content .hero-sub");
      const heroCta = document.querySelector(".hero-content .btn-primary");
      const currentSlide = DEFAULT_HERO_SLIDES[i] || DEFAULT_HERO_SLIDES[0];

      if (heroH1) {
        heroH1.innerHTML = window.Formatters ? window.Formatters.escapeHTML(currentSlide.title) : currentSlide.title;
      }
      if (heroSub) {
        heroSub.textContent = currentSlide.description;
      }
      if (heroCta) {
        heroCta.textContent = "Shop the edit";
        heroCta.setAttribute("href", "#shop");
      }
    }

    function goTo(i) {
      if (!slides[index] || !slides[(i + slides.length) % slides.length]) return;
      slides[index].classList.remove("active");
      if (dots[index]) dots[index].classList.remove("active");
      index = (i + slides.length) % slides.length;
      slides[index].classList.add("active");
      if (dots[index]) dots[index].classList.add("active");
      updateHeroOverlay(index);
    }

    updateHeroOverlay(0);
    heroSliderTimer = setInterval(function() { goTo(index + 1); }, 4500);
  }

  window.renderSearchResults = function(query) {
    const resultsWrap = document.getElementById("searchResults");
    if (!resultsWrap) return;
    const q = (query || "").trim().toLowerCase();
    if (!q) {
      resultsWrap.classList.remove("open");
      resultsWrap.innerHTML = "";
      return;
    }

    const matches = liveProducts.filter(function(p) {
      return p.name.toLowerCase().includes(q) ||
        (p.description && p.description.toLowerCase().includes(q)) ||
        (p.tags && p.tags.toLowerCase().includes(q));
    });
    if (matches.length === 0) {
      resultsWrap.innerHTML = '<p class="search-no-results">No results found for “' + window.Formatters.escapeHTML(q) + '”.</p>';
      resultsWrap.classList.add("open");
      return;
    }

    resultsWrap.innerHTML = matches.map(function(p) {
      const priceHTML = p.was
        ? '<span class="was">' + window.Formatters.formatINR(p.was) + '</span>' + window.Formatters.formatINR(p.price)
        : window.Formatters.formatINR(p.price);

      let rawImg = p.image_url || p.image || (p.images && p.images.length > 0 ? (typeof p.images[0] === 'string' ? p.images[0] : p.images[0].url) : "");
      let imgPath = window.Formatters && window.Formatters.formatProductImage ? window.Formatters.formatProductImage(rawImg, false) : rawImg;

      return `
        <a href="pages/customer/product-details.html?id=${p.id}" class="search-result-item" style="text-decoration:none;">
          <span class="search-result-thumb">${imgPath ? '<img src="' + imgPath + '">' : ''}</span>
          <span class="search-result-name">${window.Formatters.escapeHTML(p.name)}</span>
          <span class="search-result-price">${priceHTML}</span>
        </a>
      `;
    }).join("");
    resultsWrap.classList.add("open");
  };

  async function syncWebsiteContent() {
    let siteContent = null;
    if (window.ProductAPI && window.ProductAPI.getSiteContent) {
      try {
        const res = await window.ProductAPI.getSiteContent();
        if (res.success && res.data) {
          siteContent = res.data;
          if (window.StorageUtils) {
            window.StorageUtils.writeJSON("rv_site_content", siteContent);
          }
        }
      } catch (e) {
        console.warn("Could not fetch site content from API, using fallback:", e);
      }
    }

    if (!siteContent && window.StorageUtils) {
      siteContent = window.StorageUtils.readJSON("rv_site_content", null);
    }

    if (!siteContent) return;
    liveSiteContent = siteContent;

    // 1. Announcement Bar
    const announceEl = document.querySelector(".announce-bar p");
    const announceWrap = document.querySelector(".announce-bar");
    if (announceEl && siteContent.announcementText) {
      announceEl.textContent = siteContent.announcementText;
    }
    if (announceWrap) {
      announceWrap.style.display = siteContent.announcementActive === false ? "none" : "";
    }

    // 2. Homepage Hero Banner (supports all 5+ banners with images, order & taglines)
    if (Array.isArray(siteContent.heroSlides) && siteContent.heroSlides.length > 0) {
      const sortedSlides = siteContent.heroSlides.slice().sort(function(a, b) {
        return Number(a.displayOrder !== undefined ? a.displayOrder : 0) - Number(b.displayOrder !== undefined ? b.displayOrder : 0);
      }).filter(function(s) { return s && (s.image || s.image_url); });

      if (sortedSlides.length > 0) {
        const heroWrap = document.getElementById("heroSlides");
        if (heroWrap) {
          heroWrap.innerHTML = sortedSlides.map(function(s, i) {
            const rawImg = s.image || s.image_url;
            const safeImg = window.Formatters ? window.Formatters.escapeHTML(rawImg) : rawImg;
            const safeAlt = window.Formatters ? window.Formatters.escapeHTML(s.caption || s.title || ("Hero Banner " + (i + 1))) : (s.caption || s.title || "");
            return `<div class="hero-slide${i === 0 ? " active" : ""}"><img src="${safeImg}" alt="${safeAlt}" loading="${i === 0 ? "eager" : "lazy"}" decoding="async"></div>`;
          }).join("");
        }
        DEFAULT_HERO_SLIDES.length = 0;
        sortedSlides.forEach(function(s, i) {
          DEFAULT_HERO_SLIDES.push({
            title: s.title || ("Likshora"),
            description: s.caption || s.subtitle || "",
            image: s.image || s.image_url
          });
        });
        initHeroSlider();
      }
    } else {
      if (siteContent.heroImage) {
        const firstHeroImg = document.querySelector("#heroSlides .hero-slide img");
        if (firstHeroImg) firstHeroImg.src = siteContent.heroImage;
      }
      if (siteContent.heroTagline) {
        DEFAULT_HERO_SLIDES[0].description = siteContent.heroTagline;
        const heroSub = document.querySelector(".hero-content .hero-sub");
        const firstDot = document.querySelector("#heroDots .hero-dot.active");
        if (heroSub && (!firstDot || firstDot === document.querySelector("#heroDots .hero-dot"))) {
          heroSub.textContent = siteContent.heroTagline;
        }
      }
    }

    // 3. Categories Management cards
    if (Array.isArray(siteContent.categoryItems) && siteContent.categoryItems.length > 0) {
      const visibleCats = siteContent.categoryItems.filter(function(c) { return c && c.hidden !== true; });
      const catGrid = document.getElementById("categoryGrid");
      if (catGrid) {
        catGrid.innerHTML = visibleCats.map(function(c) {
          const slug = c.slug || "neer";
          const img = c.image_url || "";
          const title = c.name || slug.toUpperCase();
          const subtitle = c.tags || c.type || "";
          return `
            <a href="pages/customer/products.html?category=${encodeURIComponent(slug)}" class="category-card" data-category="${window.Formatters ? window.Formatters.escapeHTML(slug) : slug}">
              ${img ? `<img src="${window.Formatters ? window.Formatters.escapeHTML(img) : img}" alt="${window.Formatters ? window.Formatters.escapeHTML(title) : title}" loading="lazy" decoding="async">` : ""}
              <div class="category-overlay">
                <h3 class="category-title">${window.Formatters ? window.Formatters.escapeHTML(title) : title}</h3>
                ${subtitle ? `<p class="category-count">${window.Formatters ? window.Formatters.escapeHTML(subtitle) : subtitle}</p>` : ""}
              </div>
            </a>
          `;
        }).join("");
      }
    }

    // 4. Video Content
    if (siteContent.videoUrl) {
      const videoEl = document.querySelector("#photoshootVideo video");
      if (videoEl) {
        const currentSrc = videoEl.querySelector("source") ? videoEl.querySelector("source").getAttribute("src") : videoEl.getAttribute("src");
        if (currentSrc !== siteContent.videoUrl) {
          videoEl.innerHTML = `<source src="${window.Formatters ? window.Formatters.escapeHTML(siteContent.videoUrl) : siteContent.videoUrl}" type="video/mp4">`;
          if (typeof videoEl.load === "function") videoEl.load();
        }
      }
    }

    // 5. Nonstop Sliding Images (Marquee)
    if (Array.isArray(siteContent.rotatingModels) && siteContent.rotatingModels.length > 0) {
      const track = document.querySelector("#infiniteImageLoop .marquee-track");
      if (track) {
        const imgs = siteContent.rotatingModels.filter(function(m) { return m && (m.image || m.image_url); });
        if (imgs.length > 0) {
          const doubled = imgs.concat(imgs);
          track.innerHTML = doubled.map(function(m, i) {
            const src = m.image || m.image_url;
            const alt = m.name || ("Likshora Collection " + (i + 1));
            return `<div class="marquee-slot"><img src="${window.Formatters ? window.Formatters.escapeHTML(src) : src}" alt="${window.Formatters ? window.Formatters.escapeHTML(alt) : alt}" loading="lazy" decoding="async"></div>`;
          }).join("");
        }
      }
    }

    // 6. Section Titles (Categories, Best Collection, New Arrivals)
    const catEyebrowEl = document.getElementById("categoriesEyebrow");
    const catTitleEl = document.getElementById("categoriesTitle");
    if (catEyebrowEl && siteContent.categoriesEyebrow) catEyebrowEl.textContent = siteContent.categoriesEyebrow;
    if (catTitleEl && siteContent.categoriesTitle) catTitleEl.textContent = siteContent.categoriesTitle;

    const bestEyebrowEl = document.getElementById("bestColEyebrow");
    const bestTitleEl = document.getElementById("bestColTitle");
    if (bestEyebrowEl && siteContent.bestCollectionEyebrow) bestEyebrowEl.textContent = siteContent.bestCollectionEyebrow;
    if (bestTitleEl && siteContent.bestCollectionTitle) bestTitleEl.textContent = siteContent.bestCollectionTitle;

    const newEyebrowEl = document.getElementById("newArrivalsEyebrow");
    const newTitleEl = document.getElementById("newArrivalsTitle");
    if (newEyebrowEl && siteContent.newArrivalsEyebrow) newEyebrowEl.textContent = siteContent.newArrivalsEyebrow;
    if (newTitleEl && siteContent.newArrivalsTitle) newTitleEl.textContent = siteContent.newArrivalsTitle;

    // 7. Re-render curated product sections using latest siteContent IDs
    renderBestCollection();
    renderProducts();

    // 8. Footer Social Links, Bio & Copyright
    const followLinks = document.querySelectorAll(".site-footer .footer-col a");
    followLinks.forEach(function(a) {
      const txt = (a.textContent || "").trim().toLowerCase();
      if (txt === "instagram" && siteContent.socialInstagram) a.setAttribute("href", siteContent.socialInstagram);
      if (txt === "facebook" && siteContent.socialFacebook) a.setAttribute("href", siteContent.socialFacebook);
      if (txt === "whatsapp" && siteContent.socialWhatsapp) a.setAttribute("href", siteContent.socialWhatsapp);
    });

    // 8. Footer Bio & Copyright
    const footerBio = document.querySelector(".footer-brand p");
    if (footerBio && siteContent.footerBrandBio) {
      footerBio.textContent = siteContent.footerBrandBio;
    }

    const footerCopyright = document.querySelector(".footer-bottom p");
    if (footerCopyright && siteContent.copyrightText) {
      footerCopyright.innerHTML = window.Formatters ? window.Formatters.escapeHTML(siteContent.copyrightText) : siteContent.copyrightText;
    }
  }

  window.addEventListener("storage", function(e) {
    if (e.key === "rv_site_content") {
      syncWebsiteContent();
    }
  });

  function initCarouselNav() {
    function setupCarousel(prevId, nextId, trackContainerId) {
      const prevBtn = document.getElementById(prevId);
      const nextBtn = document.getElementById(nextId);
      const container = document.getElementById(trackContainerId);
      if (!container) return;

      if (prevBtn) {
        prevBtn.addEventListener("click", function() {
          container.scrollBy({ left: -320, behavior: "smooth" });
        });
      }
      if (nextBtn) {
        nextBtn.addEventListener("click", function() {
          container.scrollBy({ left: 320, behavior: "smooth" });
        });
      }
    }

    setupCarousel("bestColPrev", "bestColNext", "bestCollectionTrack");
    setupCarousel("shopColPrev", "shopColNext", "shopCollectionTrack");
  }

  document.addEventListener("DOMContentLoaded", function() {
    if (window.NavbarComponent) window.NavbarComponent.init();
    if (window.FooterComponent) window.FooterComponent.init();
    syncWebsiteContent();
    renderCart();
    initHeroSlider();
    initCarouselNav();
    renderProducts();
    renderBestCollection();

    fetchProductsFromAPI().then(function() {
      renderProducts();
      renderBestCollection();
    });

    if (window.NavbarComponent) {
      window.NavbarComponent.updateUserAvatar(currentUser);
    }

    // Helper for product grid action clicks
    function setupGridClickListener(gridId) {
      const gridEl = document.getElementById(gridId);
      if (!gridEl) return;
      gridEl.addEventListener("click", function(e) {
        const up = e.target.closest("[data-qty-card-up]");
        const down = e.target.closest("[data-qty-card-down]");
        const addBtn = e.target.closest("[data-add]");
        const buyBtn = e.target.closest("[data-buy]");
        const wishBtn = e.target.closest("[data-wishlist]");

        if (up) {
          e.stopPropagation();
          const id = up.dataset.qtyCardUp;
          cardQuantities[id] = (cardQuantities[id] || 1) + 1;
          const valEl = document.getElementById("cardQtyVal_" + id);
          if (valEl) valEl.textContent = cardQuantities[id];
        }

        if (down) {
          e.stopPropagation();
          const id = down.dataset.qtyCardDown;
          let q = cardQuantities[id] || 1;
          if (q > 1) q -= 1;
          cardQuantities[id] = q;
          const valEl = document.getElementById("cardQtyVal_" + id);
          if (valEl) valEl.textContent = q;
        }

        if (addBtn) {
          e.stopPropagation();
          addToCart(addBtn.dataset.add);
        }

        if (buyBtn) {
          e.stopPropagation();
          buyNow(buyBtn.dataset.buy);
        }

        if (wishBtn) {
          e.stopPropagation();
          toggleWishlist(wishBtn.dataset.wishlist);
        }
      });
    }

    setupGridClickListener("productGrid");
    setupGridClickListener("bestCollectionGrid");

    // Re-render prices when locale changes (keeps INR values unchanged)
    window.addEventListener("localeChanged", function() {
      renderProducts();
      renderBestCollection();
      renderCart();
    });

    // Cart Drawer & Checkout triggers
    const cartClose = document.getElementById("cartClose");
    if (cartClose) cartClose.addEventListener("click", closeDrawer);
    const drawerOverlay = document.getElementById("drawerOverlay");
    if (drawerOverlay) {
      drawerOverlay.addEventListener("click", function() {
        closeDrawer();
        window.Modal.close("checkoutOverlay");
      });
    }

    // Cart drawer item qty/remove events are handled solely by NavbarComponent
    // to prevent duplicate listeners (which caused qty to jump by +2/-2).

    const checkoutBtn = document.getElementById("checkoutBtn");
    if (checkoutBtn) {
      checkoutBtn.addEventListener("click", function(e) {
        e.preventDefault();
        e.stopPropagation();
        const localCart = window.StorageUtils ? window.StorageUtils.readJSON("rv_cart", []) : cart;
        if (localCart.length === 0) {
          if (window.Toast) window.Toast.show("Your bag is empty");
          return;
        }
        const redirectPath = window.NavbarComponent && window.NavbarComponent.getCheckoutRedirectPath ? window.NavbarComponent.getCheckoutRedirectPath() : "pages/customer/checkout.html";
        window.location.href = redirectPath;
      });
    }

    const checkoutClose = document.getElementById("checkoutClose");
    if (checkoutClose) {
      checkoutClose.addEventListener("click", function() {
        window.Modal.close("checkoutOverlay");
      });
    }

    const placeOrderBtn = document.getElementById("placeOrderBtn");
    if (placeOrderBtn) {
      placeOrderBtn.addEventListener("click", function() {
        window.Toast.show("Order placed successfully!");
        cart = [];
        renderCart();
        window.Modal.close("checkoutOverlay");
      });
    }

    // Modal triggers
    const navAboutBtn = document.getElementById("navAboutBtn");
    if (navAboutBtn) navAboutBtn.addEventListener("click", function() { window.Modal.open("aboutOverlay"); });
    const navAboutBtnFooter = document.getElementById("navAboutBtnFooter");
    if (navAboutBtnFooter) navAboutBtnFooter.addEventListener("click", function() { window.Modal.open("aboutOverlay"); });
    const aboutClose = document.getElementById("aboutClose");
    if (aboutClose) aboutClose.addEventListener("click", function() { window.Modal.close("aboutOverlay"); });

    // Category Card click interaction — Redirect to Products page filtered by category
    const categoryGrid = document.getElementById("categoryGrid");
    if (categoryGrid) {
      categoryGrid.addEventListener("click", function(e) {
        const card = e.target.closest("[data-category]");
        if (card) {
          const catId = card.dataset.category || card.getAttribute("data-category");
          if (catId) {
            window.location.href = "pages/customer/products.html?category=" + encodeURIComponent(catId);
          }
        }
      });
    }

    // Account modal triggers
    const accountToggle = document.getElementById("accountToggle");
    if (accountToggle) accountToggle.addEventListener("click", function() { window.Modal.open("accountOverlay"); });
    const accountClose = document.getElementById("accountClose");
    if (accountClose) accountClose.addEventListener("click", function() { window.Modal.close("accountOverlay"); });

    // Auth gate triggers
    const authGateClose = document.getElementById("authGateClose");
    if (authGateClose) authGateClose.addEventListener("click", function() { window.Modal.close("authGateOverlay"); });
    const authGateContinueGuest = document.getElementById("authGateContinueGuest");
    if (authGateContinueGuest) {
      authGateContinueGuest.addEventListener("click", function() {
        window.Modal.close("authGateOverlay");
        if (checkoutContext) {
          updateModalTotal();
          window.Modal.open("checkoutOverlay");
        }
      });
    }
  });
})();
