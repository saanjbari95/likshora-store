/* =========================================================
   LIKSHORA — Customer Home Page Script Logic
   Product catalog management, hero slider, category filters & cart
   ========================================================= */

(function() {
  // Use storage or default catalog fallback
  const PRODUCTS = window.StorageUtils.readJSON(
    window.RV_CONFIG.STORAGE_KEYS.PRODUCTS,
    window.RV_CONFIG.DEFAULT_PRODUCTS
  );

  let cart = window.StorageUtils ? window.StorageUtils.readJSON("rv_cart", []) : [];
  let checkoutContext = null;
  let currentUser = window.StorageUtils.readJSON(window.RV_CONFIG.STORAGE_KEYS.USER, null);
  let activeCategory = "all";

  // Categories metadata
  const CATEGORIES = [];

  async function renderCategories() {
    const grid = document.getElementById("categoryGrid");
    if (!grid) return;

    let catList = CATEGORIES;
    if (window.ProductAPI && window.ProductAPI.getCategories) {
      try {
        const res = await window.ProductAPI.getCategories();
        if (res.success && res.data && Array.isArray(res.data)) {
          catList = res.data.map(function(c) {
            return {
              id: c.slug || c.id,
              name: c.name,
              count: c.description || "Explore Collection",
              image: c.image_url || c.image || "../../assets/images/products/product-kurti-1.jpg"
            };
          });
        }
      } catch (e) {
        console.warn("Could not fetch categories from API, using fallback:", e);
      }
    }

    grid.innerHTML = catList.map(function(cat) {
      const imgPath = window.Formatters && window.Formatters.formatProductImage ? window.Formatters.formatProductImage(cat.image, false) : cat.image;
      const fallbackSrc = window.Formatters && window.Formatters.formatProductImage ? window.Formatters.formatProductImage("assets/images/products/product-kurti-1.jpg", false) : "assets/images/products/product-kurti-1.jpg";
      return `
        <a href="pages/customer/products.html?category=${cat.id}" class="category-card" data-category="${cat.id}">
          <img src="${imgPath}" alt="${window.Formatters ? window.Formatters.escapeHTML(cat.name) : cat.name}" onerror="this.onerror=null; this.src='${fallbackSrc}';">
          <div class="category-overlay">
            <h3 class="category-title">${window.Formatters ? window.Formatters.escapeHTML(cat.name) : cat.name}</h3>
            <p class="category-count">${window.Formatters ? window.Formatters.escapeHTML(cat.count) : cat.count}</p>
          </div>
        </a>
      `;
    }).join("");

    grid.addEventListener("click", function(e) {
      const card = e.target.closest("[data-category]");
      if (card) {
        const catId = card.dataset.category || card.getAttribute("data-category");
        if (catId) {
          window.location.href = `pages/customer/products.html?category=${encodeURIComponent(catId)}`;
        }
      }
    });
  }

  function updateActiveFilterButtons() {
    document.querySelectorAll(".tab-btn").forEach(function(btn) {
      btn.classList.toggle("active", btn.dataset.filter === activeCategory);
    });
  }

  const cardQuantities = {};

  async function renderProducts() {
    const grid = document.getElementById("productGrid");
    if (!grid) return;

    let productList = PRODUCTS;
    if (window.ProductAPI && window.ProductAPI.getProducts) {
      try {
        const res = await window.ProductAPI.getProducts({ category: activeCategory });
        if (res.success && res.data && Array.isArray(res.data.products)) {
          productList = res.data.products;
        }
      } catch (e) {
        console.warn("Could not fetch products from API, using fallback:", e);
      }
    }

    const filtered = activeCategory === "all"
      ? productList
      : productList.filter(function(p) { return p.category === activeCategory || (p.category_rel && p.category_rel.slug === activeCategory); });

    grid.innerHTML = filtered.map(function(p) {
      const pId = p.id;
      if (!cardQuantities[pId]) cardQuantities[pId] = 1;

      const sellingPrice = p.selling_price !== undefined ? p.selling_price : p.price;
      const listPrice = p.list_price !== undefined ? p.list_price : p.was;

      const priceHTML = listPrice && listPrice > sellingPrice
        ? '<span class="was">' + window.Formatters.formatINR(listPrice) + '</span>' + window.Formatters.formatINR(sellingPrice)
        : window.Formatters.formatINR(sellingPrice);

      let rawImg = p.image_url || p.image || (p.images && p.images.length > 0 ? (typeof p.images[0] === 'string' ? p.images[0] : p.images[0].image_url || p.images[0].url) : "");
      let imgPath = window.Formatters && window.Formatters.formatProductImage ? window.Formatters.formatProductImage(rawImg, true) : rawImg;

      const mediaHTML = imgPath
        ? '<img src="' + imgPath + '" alt="' + window.Formatters.escapeHTML(p.name) + '">'
        : '<div class="media-slot" data-placeholder="Add product image"></div>';

      const stockQty = p.stock_quantity !== undefined ? p.stock_quantity : (p.stock !== undefined ? p.stock : 0);
      const isOutOfStock = stockQty <= 0;

      return `
        <article class="product-card" data-id="${pId}">
          <div class="product-media" onclick="window.location.href='pages/customer/product-details.html?id=${pId}'" style="cursor:pointer; position:relative;">
            ${mediaHTML}
            ${isOutOfStock ? '<span style="position:absolute; top:.6em; left:.6em; background:rgba(0,0,0,.75); color:#fff; font-size:.68rem; font-weight:600; padding:.2em .6em; border-radius:3px; text-transform:uppercase;">Out of Stock</span>' : ''}
          </div>
          <h3 class="product-name" onclick="window.location.href='pages/customer/product-details.html?id=${pId}'" style="cursor:pointer;">${window.Formatters.escapeHTML(p.name)}</h3>
          <p class="product-price">${priceHTML}</p>

          <div style="display:grid; grid-template-columns:1fr 1fr; gap:.5em; margin-top:.8em;">
            <button type="button" class="btn btn-outline product-btn" data-add="${pId}" ${isOutOfStock ? 'disabled style="opacity:.5; cursor:not-allowed;"' : ''} style="padding:.5em .3em; font-size:.76rem;">${isOutOfStock ? 'Out of Stock' : 'Add to Bag'}</button>
            <button type="button" class="btn btn-primary product-btn" data-buy="${pId}" ${isOutOfStock ? 'disabled style="opacity:.5; cursor:not-allowed;"' : ''} style="padding:.5em .3em; font-size:.76rem;">Buy Now</button>
          </div>
        </article>
      `;
    }).join("");
  }

  function addToCart(id) {
    const product = PRODUCTS.find(function(p) { return String(p.id).trim() === String(id).trim(); });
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
    const product = PRODUCTS.find(function(p) { return p.id === id; });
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
        let imgPath = item.image;
        if (imgPath && !imgPath.startsWith("http") && !imgPath.startsWith("../")) {
          imgPath = "../../" + imgPath;
        }

        return `
          <div class="drawer-item" data-id="${item.id}">
            <div class="media-slot" data-placeholder="Product">${imgPath ? '<img src="' + imgPath + '" alt="' + window.Formatters.escapeHTML(item.name) + '">' : ''}</div>
            <div>
              <p class="drawer-item-name">${window.Formatters.escapeHTML(item.name)}</p>
              <p class="drawer-item-price">${window.Formatters.formatINR(item.price)}</p>
            </div>
            <button class="drawer-item-remove" data-remove="${item.id}">Remove</button>
          </div>
        `;
      }).join("");
    }

    const total = cart.reduce(function(sum, item) { return sum + item.price * item.qty; }, 0);
    const count = cart.reduce(function(sum, item) { return sum + item.qty; }, 0);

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

  function initHeroSlider(slidesData, defaultContent) {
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
      const currentSlide = slidesData && slidesData[i] ? slidesData[i] : null;

      const fallbackTitle = (defaultContent && defaultContent.heroTitle) || "Kurtas cut for colour, comfort and everyday.";
      const fallbackSub = (defaultContent && defaultContent.heroSubtitle) || "Handpicked kurtas and kurta sets in fabrics chosen for how they feel against skin, not just how they photograph.";
      const fallbackCtaText = (defaultContent && defaultContent.heroCtaText) || "Shop the edit";

      if (heroH1) {
        const slideTitle = currentSlide && currentSlide.title ? currentSlide.title : fallbackTitle;
        heroH1.innerHTML = window.Formatters ? window.Formatters.escapeHTML(slideTitle) : slideTitle;
      }
      if (heroSub) {
        const slideSub = currentSlide ? (currentSlide.caption || currentSlide.subtitle || currentSlide.description || fallbackSub) : fallbackSub;
        heroSub.textContent = slideSub;
      }
      if (heroCta) {
        const slideCtaText = currentSlide ? (currentSlide.ctaText || currentSlide.cta_text || fallbackCtaText) : fallbackCtaText;
        const slideCtaLink = currentSlide ? (currentSlide.ctaLink || currentSlide.cta_link || "#shop") : "#shop";
        heroCta.textContent = slideCtaText;
        heroCta.setAttribute("href", slideCtaLink);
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

    const prevBtn = document.getElementById("heroPrev");
    const nextBtn = document.getElementById("heroNext");
    if (prevBtn) prevBtn.onclick = function() { goTo(index - 1); };
    if (nextBtn) nextBtn.onclick = function() { goTo(index + 1); };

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

    const matches = PRODUCTS.filter(function(p) { return p.name.toLowerCase().includes(q); });
    if (matches.length === 0) {
      resultsWrap.innerHTML = '<p class="search-no-results">No results found for “' + window.Formatters.escapeHTML(q) + '”.</p>';
      resultsWrap.classList.add("open");
      return;
    }

    resultsWrap.innerHTML = matches.map(function(p) {
      const priceHTML = p.was
        ? '<span class="was">' + window.Formatters.formatINR(p.was) + '</span>' + window.Formatters.formatINR(p.price)
        : window.Formatters.formatINR(p.price);

      let imgPath = p.image;
      if (imgPath && !imgPath.startsWith("http") && !imgPath.startsWith("../")) {
        imgPath = "../../" + imgPath;
      }

      return `
        <a href="product-details.html?id=${p.id}" class="search-result-item" style="text-decoration:none;">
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

    // 1. Announcement Bar
    const announceEl = document.querySelector(".announce-bar p");
    const announceWrap = document.querySelector(".announce-bar");
    if (announceEl && siteContent.announcementText) {
      announceEl.textContent = siteContent.announcementText;
    }
    if (announceWrap) {
      announceWrap.style.display = siteContent.announcementActive === false ? "none" : "";
    }

    // 2. Global Hero Headline, Subtitle, CTA Fallbacks
    const heroH1 = document.querySelector(".hero-content h1");
    const heroSub = document.querySelector(".hero-content .hero-sub");
    const heroCta = document.querySelector(".hero-content .btn-primary");

    if (heroH1 && siteContent.heroTitle) {
      heroH1.innerHTML = window.Formatters ? window.Formatters.escapeHTML(siteContent.heroTitle) : siteContent.heroTitle;
    }
    if (heroSub && siteContent.heroSubtitle) {
      heroSub.textContent = siteContent.heroSubtitle;
    }
    if (heroCta && siteContent.heroCtaText) {
      heroCta.textContent = siteContent.heroCtaText;
    }

    // 3. Hero Slides
    if (siteContent.heroSlides && Array.isArray(siteContent.heroSlides) && siteContent.heroSlides.length > 0) {
      const heroSlidesWrap = document.getElementById("heroSlides");
      if (heroSlidesWrap) {
        heroSlidesWrap.innerHTML = siteContent.heroSlides.map(function(slide, idx) {
          let src = slide.image || slide.image_url;
          src = window.Formatters && window.Formatters.formatProductImage ? window.Formatters.formatProductImage(src, false) : src;
          const rawFallbackNum = [1, 2, 4, 7][idx % 4] || 1;
          const rawFallback = `assets/images/products/model-photo-${rawFallbackNum}.jpg`;
          const fallbackSrc = window.Formatters && window.Formatters.formatProductImage ? window.Formatters.formatProductImage(rawFallback, false) : rawFallback;
          return `
            <div class="hero-slide ${idx === 0 ? 'active' : ''}">
              <img src="${src}" alt="${window.Formatters ? window.Formatters.escapeHTML(slide.title || slide.caption || '') : (slide.title || slide.caption || '')}" onerror="this.onerror=null; this.src='${fallbackSrc}';">
            </div>
          `;
        }).join("");

        const dotsWrap = document.getElementById("heroDots");
        if (dotsWrap) {
          dotsWrap.innerHTML = siteContent.heroSlides.map(function(_, idx) {
            return `<button class="hero-dot ${idx === 0 ? 'active' : ''}" data-slide="${idx}"></button>`;
          }).join("");
        }
        initHeroSlider(siteContent.heroSlides, siteContent);
      }
    }

    // 4. Banner 1 Section
    if (siteContent.banner1) {
      const b1 = siteContent.banner1;
      const b1Sec = document.getElementById("banner1Section");
      const b1Div = document.getElementById("banner1Divider");
      const b1Eyebrow = document.getElementById("banner1Eyebrow");
      const b1Title = document.getElementById("banner1Title");
      const b1Desc = document.getElementById("banner1Description");
      const b1Cta = document.getElementById("banner1Cta");
      const b1Media = document.getElementById("banner1Media");

      if (b1Sec) b1Sec.style.display = b1.isActive !== false ? "" : "none";
      if (b1Div) b1Div.style.display = b1.isActive !== false ? "" : "none";
      if (b1Eyebrow && b1.eyebrow) b1Eyebrow.textContent = b1.eyebrow;
      if (b1Title && b1.title) b1Title.textContent = b1.title;
      if (b1Desc && b1.description) b1Desc.textContent = b1.description;
      if (b1Cta) {
        if (b1.ctaText || b1.cta_text) b1Cta.textContent = (b1.ctaText || b1.cta_text) + " \u2192";
        if (b1.ctaLink || b1.cta_link) b1Cta.setAttribute("href", b1.ctaLink || b1.cta_link);
      }
      if (b1Media && (b1.image || b1.image_url)) {
        let b1Src = b1.image || b1.image_url;
        b1Src = window.Formatters && window.Formatters.formatProductImage ? window.Formatters.formatProductImage(b1Src, false) : b1Src;
        b1Media.innerHTML = `<img src="${b1Src}" alt="${window.Formatters ? window.Formatters.escapeHTML(b1.title || '') : (b1.title || '')}">`;
      }
    }

    // 5. Banner 2 Section
    if (siteContent.banner2) {
      const b2 = siteContent.banner2;
      const b2Sec = document.getElementById("banner2Section");
      const b2Div = document.getElementById("banner2Divider");
      const b2Eyebrow = document.getElementById("banner2Eyebrow");
      const b2Title = document.getElementById("banner2Title");
      const b2Desc = document.getElementById("banner2Description");
      const b2Cta = document.getElementById("banner2Cta");
      const b2Media = document.getElementById("banner2Media");

      if (b2Sec) b2Sec.style.display = b2.isActive !== false ? "" : "none";
      if (b2Div) b2Div.style.display = b2.isActive !== false ? "" : "none";
      if (b2Eyebrow && b2.eyebrow) b2Eyebrow.textContent = b2.eyebrow;
      if (b2Title && b2.title) b2Title.textContent = b2.title;
      if (b2Desc && b2.description) b2Desc.textContent = b2.description;
      if (b2Cta) {
        if (b2.ctaText || b2.cta_text) b2Cta.textContent = (b2.ctaText || b2.cta_text) + " \u2192";
        if (b2.ctaLink || b2.cta_link) b2Cta.setAttribute("href", b2.ctaLink || b2.cta_link);
      }
      if (b2Media && (b2.image || b2.image_url)) {
        let b2Src = b2.image || b2.image_url;
        b2Src = window.Formatters && window.Formatters.formatProductImage ? window.Formatters.formatProductImage(b2Src, false) : b2Src;
        if (b2Src.endsWith(".mp4")) {
          b2Media.innerHTML = `<video autoplay muted loop playsinline style="width:100%; height:100%; object-fit:cover;"><source src="${b2Src}" type="video/mp4"></video>`;
        } else {
          b2Media.innerHTML = `<img src="${b2Src}" alt="${window.Formatters ? window.Formatters.escapeHTML(b2.title || '') : (b2.title || '')}">`;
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

    // 7. Rotating Models Section (Marquee visual infinite loop track)
    if (siteContent.rotatingModels && Array.isArray(siteContent.rotatingModels) && siteContent.rotatingModels.length > 0) {
      const marqueeTrack = document.getElementById("marqueeTrack");
      if (marqueeTrack) {
        const slots = siteContent.rotatingModels.concat(siteContent.rotatingModels);
        marqueeTrack.innerHTML = slots.map(function(mod, idx) {
          let src = mod.image || mod.image_url;
          src = window.Formatters && window.Formatters.formatProductImage ? window.Formatters.formatProductImage(src, false) : src;
          const fallbackSrc = window.Formatters && window.Formatters.formatProductImage ? window.Formatters.formatProductImage("assets/images/products/model-photo-1.jpg", false) : "assets/images/products/model-photo-1.jpg";
          return `
            <div class="marquee-slot">
              <img src="${src}" alt="${window.Formatters ? window.Formatters.escapeHTML(mod.name || '') : (mod.name || '')}" onerror="this.onerror=null; this.src='${fallbackSrc}';">
            </div>
          `;
        }).join("");
      }
    }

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

  document.addEventListener("DOMContentLoaded", function() {
    if (window.NavbarComponent) window.NavbarComponent.init();
    if (window.FooterComponent) window.FooterComponent.init();
    syncWebsiteContent();
    renderCategories();
    renderProducts();
    renderCart();
    initHeroSlider();

    if (window.NavbarComponent) {
      window.NavbarComponent.updateUserAvatar(currentUser);
    }

    // Category Filter tab events
    document.querySelectorAll(".tab-btn").forEach(function(btn) {
      btn.addEventListener("click", function() {
        activeCategory = btn.dataset.filter || "all";
        updateActiveFilterButtons();
        renderProducts();
      });
    });

    // Product Grid Action click handlers
    const gridEl = document.getElementById("productGrid");
    if (gridEl) {
      gridEl.addEventListener("click", function(e) {
        const up = e.target.closest("[data-qty-card-up]");
        const down = e.target.closest("[data-qty-card-down]");
        const addBtn = e.target.closest("[data-add]");
        const buyBtn = e.target.closest("[data-buy]");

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
      });
    }

    // Cart Drawer & Checkout triggers (if present)
    const cartClose = document.getElementById("cartClose");
    if (cartClose) cartClose.addEventListener("click", closeDrawer);
    const drawerOverlay = document.getElementById("drawerOverlay");
    if (drawerOverlay) {
      drawerOverlay.addEventListener("click", function() {
        closeDrawer();
        window.Modal.close("checkoutOverlay");
      });
    }

    const drawerItems = document.getElementById("drawerItems");
    if (drawerItems) {
      drawerItems.addEventListener("click", function(e) {
        const up = e.target.closest("[data-qty-up]");
        const down = e.target.closest("[data-qty-down]");
        const remove = e.target.closest("[data-remove]");

        let localCart = window.StorageUtils ? window.StorageUtils.readJSON("rv_cart", []) : cart;

        if (up) {
          const id = up.dataset.qtyUp;
          const item = localCart.find(function(i) { return i.id === id; });
          if (item) { item.qty += 1; }
        }

        if (down) {
          const id = down.dataset.qtyDown;
          const item = localCart.find(function(i) { return i.id === id; });
          if (item) {
            item.qty -= 1;
            if (item.qty <= 0) {
              localCart = localCart.filter(function(i) { return i.id !== id; });
            }
          }
        }

        if (remove) {
          const id = remove.dataset.remove;
          localCart = localCart.filter(function(i) { return i.id !== id; });
        }

        cart = localCart;
        if (window.StorageUtils) {
          window.StorageUtils.writeJSON("rv_cart", cart);
        }
        if (typeof window.renderCart === "function") window.renderCart();
        else renderCart();
        window.dispatchEvent(new Event("cartUpdated"));
      });
    }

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
    document.getElementById("navAboutBtn").addEventListener("click", function() { window.Modal.open("aboutOverlay"); });
    const navAboutBtnFooter = document.getElementById("navAboutBtnFooter");
    if (navAboutBtnFooter) navAboutBtnFooter.addEventListener("click", function() { window.Modal.open("aboutOverlay"); });
    document.getElementById("aboutClose").addEventListener("click", function() { window.Modal.close("aboutOverlay"); });

    // Account modal triggers
    document.getElementById("accountToggle").addEventListener("click", function() { window.Modal.open("accountOverlay"); });
    document.getElementById("accountClose").addEventListener("click", function() { window.Modal.close("accountOverlay"); });

    // Auth gate triggers
    document.getElementById("authGateClose").addEventListener("click", function() { window.Modal.close("authGateOverlay"); });
    document.getElementById("authGateContinueGuest").addEventListener("click", function() {
      window.Modal.close("authGateOverlay");
      if (checkoutContext) {
        updateModalTotal();
        window.Modal.open("checkoutOverlay");
      }
    });
  });
})();
