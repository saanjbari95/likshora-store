/* =========================================================
   LIKSHORA — Admin Website Content Controller (9-Section Clean Build)
   1. Homepage Hero Banner        6. This Week's Kurta
   2. Categories Management       7. Promotional Announcement Bar
   3. Our Best Collection         8. Contact and Studio Details
   4. Video Content               9. Save Changes
   5. Nonstop Sliding Images
   ========================================================= */

(function() {
  const SITE_CONTENT_KEY = "rv_site_content";
  const ALLOWED_IMAGE_EXTS = ["jpg", "jpeg", "png", "webp"];
  const ALLOWED_VIDEO_EXTS = ["mp4", "webm", "mov"];
  const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
  const MAX_VIDEO_BYTES = 50 * 1024 * 1024;

  const DEFAULT_HOMEPAGE_BANNERS = [
    { id: "hero_1", title: "Welcome to Likshora", caption: "Where elegance meets effortless style.", image: "assets/images/hero-slide-1.jpg", ctaText: "Shop the edit", ctaLink: "#shop", displayOrder: 0 },
    { id: "hero_2", title: "Elegance, Made for You", caption: "Timeless styles designed to make every moment beautiful.", image: "assets/images/hero-slide-2.jpg", ctaText: "Shop the edit", ctaLink: "#shop", displayOrder: 1 },
    { id: "hero_3", title: "Where Tradition Meets Trend", caption: "Contemporary fashion inspired by timeless Indian elegance.", image: "assets/images/hero-slide-3.jpg", ctaText: "Shop the edit", ctaLink: "#shop", displayOrder: 2 },
    { id: "hero_4", title: "Timeless Looks, Modern You", caption: "Classic charm with a modern touch.", image: "assets/images/hero-slide-4.jpg", ctaText: "Shop the edit", ctaLink: "#shop", displayOrder: 3 },
    { id: "hero_5", title: "Everyday, But Effortless", caption: "Comfortable styles made for your everyday moments.", image: "assets/images/hero-slide-5.jpg", ctaText: "Shop the edit", ctaLink: "#shop", displayOrder: 4 }
  ];

  const state = {
    content: {},
    heroBanners: [],      // [{ id, title, caption, image, ctaText, ctaLink, displayOrder, _previewBlob, _uploading }]
    heroBannersModified: false,
    replaceHeroIdx: null,
    categories: [],       // live DB categories enriched with type/tags metadata
    modifiedCatIds: new Set(),
    deletedCatIds: new Set(), // removed from homepage display only (never deletes products!)
    categoriesModified: false,
    newCatImageUrl: "",
    newCatPreviewBlob: null,
    products: [],         // live DB products (single source for selectors)
    bestIds: [],          // selected product IDs (strings)
    weekIds: [],          // selected product IDs (strings)
    slides: [],           // rotatingModels array [{ id, name, image, displayOrder }]
    heroImage: "",
    videoUrl: "",
    slidesModified: false,
    isUploading: false,
    isSaving: false,
    replaceCategoryIdx: null,
    replaceSlideIdx: null,
    heroPreviewBlob: null,
    videoPreviewBlob: null
  };

  function escapeHTML(str) {
    if (window.Formatters && window.Formatters.escapeHTML) {
      return window.Formatters.escapeHTML(String(str || ""));
    }
    return String(str || "").replace(/[&<>"']/g, function(ch) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[ch];
    });
  }

  function showNotice(msg, type) {
    if (window.Toast && window.Toast.show) {
      window.Toast.show(msg, type || "info");
    }
  }

  function formatINR(val) {
    if (window.Formatters && window.Formatters.formatINR) {
      return window.Formatters.formatINR(Number(val) || 0);
    }
    return "₹" + (Number(val) || 0);
  }

  function resolveMediaSrc(url) {
    if (!url) return "";
    const trimmed = String(url).trim();
    if (!trimmed) return "";
    if (
      trimmed.startsWith("http://") ||
      trimmed.startsWith("https://") ||
      trimmed.startsWith("blob:") ||
      trimmed.startsWith("data:")
    ) {
      return trimmed;
    }
    if (trimmed.startsWith("../")) return trimmed;
    if (trimmed.startsWith("/")) return "../.." + trimmed;
    return "../../" + trimmed;
  }

  function validateFile(file, allowedExts, maxBytes, label) {
    if (!file) return `No ${label} selected.`;
    const parts = String(file.name || "").split(".");
    const ext = parts.length > 1 ? parts.pop().toLowerCase() : "";
    if (allowedExts.indexOf(ext) === -1) {
      return `Invalid ${label} format. Allowed: ${allowedExts.map(function(e) { return e.toUpperCase(); }).join(", ")}.`;
    }
    if (file.size > maxBytes) {
      return `${label.charAt(0).toUpperCase() + label.slice(1)} exceeds ${Math.round(maxBytes / (1024 * 1024))}MB limit.`;
    }
    return null;
  }

  function dedupeIds(list) {
    const seen = new Set();
    const out = [];
    (list || []).forEach(function(raw) {
      const id = String(raw).trim();
      if (id && !seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    });
    return out;
  }

  window.WebsiteContentHelpers = {
    dedupeIds: dedupeIds,
    validateFile: validateFile,
    resolveMediaSrc: resolveMediaSrc
  };

  function setStatusBanner(msg, isError) {
    const el = document.getElementById("wcStatusBanner");
    if (!el) return;
    if (!msg) {
      el.classList.add("hidden");
      el.classList.remove("is-error");
      el.textContent = "";
      return;
    }
    el.textContent = msg;
    el.classList.toggle("is-error", !!isError);
    el.classList.remove("hidden");
  }

  function markDirty(text) {
    const hint = document.getElementById("wcDirtyHint");
    if (hint) {
      hint.textContent = text || "Unsaved changes — click Save Changes to publish.";
    }
  }

  function initSidebarToggle() {
    const toggleBtn = document.getElementById("adminMenuToggle");
    const sidebar = document.getElementById("adminSidebar");
    const overlay = document.getElementById("adminSidebarOverlay");
    if (toggleBtn && sidebar && !toggleBtn.dataset.lkNavBound) {
      toggleBtn.dataset.lkNavBound = "1";
      toggleBtn.addEventListener("click", function(e) {
        e.stopPropagation();
        sidebar.classList.toggle("open");
        toggleBtn.classList.toggle("open");
        if (overlay) overlay.classList.toggle("open");
      });
    }
    if (overlay && sidebar && !overlay.dataset.lkNavBound) {
      overlay.dataset.lkNavBound = "1";
      overlay.addEventListener("click", function() {
        sidebar.classList.remove("open");
        if (toggleBtn) toggleBtn.classList.remove("open");
        overlay.classList.remove("open");
      });
    }
  }

  /* ---------- Rendering Functions ---------- */

  function renderHero() {
    const wrap = document.getElementById("wcHeroBannersList");
    const countEl = document.getElementById("wcHeroCount");
    if (!wrap) return;

    if (countEl) {
      countEl.textContent = `${state.heroBanners.length} ${state.heroBanners.length === 1 ? "banner" : "banners"}`;
    }

    if (state.heroBanners.length === 0) {
      wrap.innerHTML = `<div class="wc-empty-box">No hero banners configured. Click <strong>+ Add Banner</strong> above to add one.</div>`;
      return;
    }

    wrap.innerHTML = state.heroBanners.map(function(banner, idx) {
      const thumb = banner._previewBlob || resolveMediaSrc(banner.image);
      return `
        <div class="wc-hero-card" data-hero-idx="${idx}">
          <div class="wc-hero-card-thumb">
            ${thumb ? `<img src="${escapeHTML(thumb)}" alt="Hero banner ${idx + 1}">` : `<span class="wc-preview-empty">No image</span>`}
            <span class="wc-slide-order-tag">#${idx + 1}</span>
          </div>
          <div class="wc-hero-card-body">
            <label class="prod-field" style="font-size:.68rem;">Banner ${idx + 1} Tagline
              <input type="text" class="prod-input wc-hero-tagline-input" data-idx="${idx}" value="${escapeHTML(banner.caption || banner.title || "")}" style="height:32px; font-size:.78rem;" placeholder="Enter banner tagline…">
            </label>
            <div class="wc-hero-card-actions">
              <button type="button" class="wc-btn-mini" data-hero-action="replace" data-idx="${idx}">Replace Image</button>
              <button type="button" class="wc-btn-mini" data-hero-action="left" data-idx="${idx}" title="Move earlier" aria-label="Move banner ${idx + 1} earlier" ${idx === 0 ? "disabled" : ""}>←</button>
              <button type="button" class="wc-btn-mini" data-hero-action="right" data-idx="${idx}" title="Move later" aria-label="Move banner ${idx + 1} later" ${idx === state.heroBanners.length - 1 ? "disabled" : ""}>→</button>
              <button type="button" class="wc-btn-mini danger" data-hero-action="delete" data-idx="${idx}" title="Delete banner">Delete Banner</button>
              ${banner._uploading ? `<span class="wc-meta">Uploading…</span>` : ""}
            </div>
          </div>
        </div>
      `;
    }).join("");
  }

  function renderCategories() {
    const wrap = document.getElementById("wcCategoriesList");
    const countEl = document.getElementById("wcCategoriesCount");
    if (!wrap) return;

    if (countEl) {
      countEl.textContent = `${state.categories.length} ${state.categories.length === 1 ? "category" : "categories"}`;
    }

    if (state.categories.length === 0) {
      wrap.innerHTML = `<div class="wc-empty-box">No categories displayed on the homepage. Click <strong>+ Add Category</strong> above to add one.</div>`;
      return;
    }

    wrap.innerHTML = state.categories.map(function(cat, idx) {
      const thumb = cat._previewBlob || resolveMediaSrc(cat.image_url);
      return `
        <div class="wc-cat-card" data-cat-idx="${idx}">
          <div class="wc-cat-thumb">
            ${thumb ? `<img src="${escapeHTML(thumb)}" alt="${escapeHTML(cat.name)}">` : ""}
          </div>
          <div class="wc-cat-fields">
            <label class="prod-field" style="font-size:.68rem;">Category Name
              <input type="text" class="prod-input wc-cat-name-input" data-idx="${idx}" value="${escapeHTML(cat.name || "")}" style="height:29px; font-size:.78rem;" placeholder="e.g. Neer">
            </label>
            <label class="prod-field" style="font-size:.68rem;">Category Type
              <input type="text" class="prod-input wc-cat-type-input" data-idx="${idx}" value="${escapeHTML(cat.type || "")}" style="height:29px; font-size:.78rem;" placeholder="e.g. Dailywear">
            </label>
            <label class="prod-field" style="font-size:.68rem;">Category Tags
              <input type="text" class="prod-input wc-cat-tags-input" data-idx="${idx}" value="${escapeHTML(cat.tags || "")}" style="height:29px; font-size:.78rem;" placeholder="e.g. Cotton, Everyday">
            </label>
            <div class="wc-inline-actions" style="gap:.35em; margin-top:.1em;">
              <button type="button" class="wc-btn-mini" data-cat-replace="${idx}">Replace Category</button>
              <button type="button" class="wc-btn-mini danger" data-cat-delete="${idx}">Delete Category</button>
              ${cat._uploading ? `<span class="wc-meta">Uploading…</span>` : ""}
            </div>
          </div>
        </div>
      `;
    }).join("");
  }

  function populateProductSelects() {
    const optionsHTML = ['<option value="">Choose a product from database…</option>']
      .concat(state.products.map(function(p) {
        return `<option value="${escapeHTML(p.id)}">${escapeHTML(p.name)} — ${escapeHTML(formatINR(p.price))}</option>`;
      }))
      .join("");

    const bestSel = document.getElementById("wcBestColSelect");
    const weekSel = document.getElementById("wcWeekKurtaSelect");
    if (bestSel) bestSel.innerHTML = optionsHTML;
    if (weekSel) weekSel.innerHTML = optionsHTML;
  }

  function getProductById(id) {
    return state.products.find(function(p) { return String(p.id) === String(id); }) || null;
  }

  function renderSelectedProducts(containerId, countId, idList, keyName) {
    const wrap = document.getElementById(containerId);
    const countEl = document.getElementById(countId);
    if (!wrap) return;

    const validIds = idList.filter(function(id) { return !!getProductById(id); });
    if (countEl) {
      countEl.textContent = `${validIds.length} selected`;
    }

    if (validIds.length === 0) {
      wrap.innerHTML = `<div class="wc-empty-box">No products selected yet. Choose existing products above to curate this section.</div>`;
      return;
    }

    wrap.innerHTML = validIds.map(function(id, idx) {
      const p = getProductById(id);
      const rawImg = p.primary_image_url || p.image || (Array.isArray(p.images) && p.images[0] ? (typeof p.images[0] === "string" ? p.images[0] : (p.images[0].url || p.images[0].image_url)) : "");
      const thumb = resolveMediaSrc(rawImg);

      // Build inline replace dropdown excluding already-selected products (except current)
      const replaceOptions = state.products.filter(function(cand) {
        return String(cand.id) === String(id) || validIds.indexOf(String(cand.id)) === -1;
      }).map(function(cand) {
        const sel = String(cand.id) === String(id) ? "selected" : "";
        return `<option value="${escapeHTML(cand.id)}" ${sel}>${escapeHTML(cand.name)}</option>`;
      }).join("");

      return `
        <div class="wc-prod-item" data-list="${keyName}" data-idx="${idx}">
          <div class="wc-prod-thumb">
            ${thumb ? `<img src="${escapeHTML(thumb)}" alt="${escapeHTML(p.name)}">` : ""}
          </div>
          <div class="wc-prod-info">
            <p class="wc-prod-name" title="${escapeHTML(p.name)}">${escapeHTML(p.name)}</p>
            <p class="wc-prod-price">${escapeHTML(formatINR(p.price))}</p>
            <div class="wc-prod-actions">
              <select class="prod-input wc-replace-prod-select" data-list="${keyName}" data-idx="${idx}" aria-label="Replace ${escapeHTML(p.name)}" style="height:26px; font-size:.68rem; padding:0 .4em; flex:1; min-width:0;">
                ${replaceOptions}
              </select>
              <button type="button" class="wc-btn-mini danger" data-remove-prod="${keyName}" data-idx="${idx}" title="Remove product" aria-label="Remove ${escapeHTML(p.name)}">&times;</button>
            </div>
          </div>
        </div>
      `;
    }).join("");
  }

  function renderVideo() {
    const videoEl = document.getElementById("wcVideoPreview");
    const emptyEl = document.getElementById("wcVideoEmpty");
    const labelEl = document.getElementById("wcVideoFileLabel");
    if (!videoEl || !emptyEl) return;

    const src = state.videoPreviewBlob || resolveMediaSrc(state.videoUrl);
    if (src) {
      videoEl.src = src;
      videoEl.classList.remove("hidden");
      emptyEl.classList.add("hidden");
      if (labelEl) {
        labelEl.textContent = state.videoPreviewBlob
          ? "Previewing newly uploaded video — click Save Changes to publish."
          : `Current video: ${state.videoUrl}`;
      }
    } else {
      videoEl.removeAttribute("src");
      videoEl.classList.add("hidden");
      emptyEl.classList.remove("hidden");
      if (labelEl) labelEl.textContent = "No published video configured.";
    }
  }

  function renderSlides() {
    const wrap = document.getElementById("wcSlidesList");
    const countEl = document.getElementById("wcSlidesCount");
    if (!wrap) return;

    if (countEl) {
      countEl.textContent = `${state.slides.length} ${state.slides.length === 1 ? "image" : "images"}`;
    }

    if (state.slides.length === 0) {
      wrap.innerHTML = `<div class="wc-empty-box">No sliding images configured. Click <strong>Add Images</strong> to upload.</div>`;
      return;
    }

    wrap.innerHTML = state.slides.map(function(slide, idx) {
      const thumb = slide._previewBlob || resolveMediaSrc(slide.image || slide.image_url);
      return `
        <div class="wc-slide-tile" data-slide-idx="${idx}">
          <div class="wc-slide-media">
            ${thumb ? `<img src="${escapeHTML(thumb)}" alt="Sliding image ${idx + 1}">` : ""}
            <span class="wc-slide-order-tag">#${idx + 1}</span>
          </div>
          <div class="wc-slide-controls">
            <button type="button" data-slide-action="left" data-idx="${idx}" title="Move earlier" aria-label="Move image ${idx + 1} left" ${idx === 0 ? "disabled" : ""}>←</button>
            <button type="button" data-slide-action="right" data-idx="${idx}" title="Move later" aria-label="Move image ${idx + 1} right" ${idx === state.slides.length - 1 ? "disabled" : ""}>→</button>
            <button type="button" data-slide-action="replace" data-idx="${idx}" title="Replace image" aria-label="Replace image ${idx + 1}">↻</button>
            <button type="button" class="danger" data-slide-action="remove" data-idx="${idx}" title="Remove image" aria-label="Remove image ${idx + 1}">&times;</button>
          </div>
        </div>
      `;
    }).join("");
  }

  function renderAnnouncement() {
    const textEl = document.getElementById("wcAnnounceText");
    const toggleEl = document.getElementById("wcAnnounceActive");
    const labelEl = document.getElementById("wcAnnounceStateLabel");
    const previewEl = document.getElementById("wcAnnouncePreview");
    const previewTextEl = document.getElementById("wcAnnouncePreviewText");

    if (textEl) textEl.value = state.content.announcementText || "";
    const isVisible = state.content.announcementActive !== false;
    if (toggleEl) toggleEl.checked = isVisible;
    if (labelEl) labelEl.textContent = isVisible ? "Show" : "Hide";
    if (previewEl) previewEl.classList.toggle("is-hidden", !isVisible);
    if (previewTextEl) previewTextEl.textContent = (state.content.announcementText || "").trim() || "(Empty announcement message)";
  }

  function renderContact() {
    const c = state.content;
    const setVal = function(id, val) {
      const el = document.getElementById(id);
      if (el) el.value = val || "";
    };
    setVal("wcContactPhone", c.contactPhone);
    setVal("wcContactEmail", c.contactEmail);
    setVal("wcStudioAddress", c.studioAddress);
    setVal("wcContactHours", c.contactHours);
    setVal("wcSocialInstagram", c.socialInstagram);
    setVal("wcSocialFacebook", c.socialFacebook);
    setVal("wcSocialWhatsapp", c.socialWhatsapp);
  }

  function renderAll() {
    renderHero();
    renderCategories();
    populateProductSelects();
    renderSelectedProducts("wcBestColList", "wcBestColCount", state.bestIds, "best");
    renderVideo();
    renderSlides();
    renderSelectedProducts("wcWeekKurtaList", "wcWeekKurtaCount", state.weekIds, "week");
    renderAnnouncement();
    renderContact();
  }

  /* ---------- Load Live Data From Backend ---------- */
  async function loadAllData() {
    setStatusBanner("Loading live website content…", false);

    try {
      const results = await Promise.all([
        window.AdminAPI && window.AdminAPI.getSiteContent ? window.AdminAPI.getSiteContent() : Promise.resolve({ success: false }),
        window.AdminAPI && window.AdminAPI.getCategories ? window.AdminAPI.getCategories() : Promise.resolve({ success: false }),
        window.AdminAPI && window.AdminAPI.getAdminProducts ? window.AdminAPI.getAdminProducts() : Promise.resolve({ success: false })
      ]);

      const contentRes = results[0];
      const catRes = results[1];
      const prodRes = results[2];

      if (contentRes && contentRes.success && contentRes.data) {
        state.content = Object.assign({}, contentRes.data);
      } else if (window.StorageUtils) {
        state.content = window.StorageUtils.readJSON(SITE_CONTENT_KEY, {}) || {};
      }

      // Load ALL existing hero banners (preserves existing order & count; falls back to the 5 homepage banners ONLY when none exist)
      const incomingSlides = Array.isArray(state.content.heroSlides) ? state.content.heroSlides : [];
      if (incomingSlides.length > 0) {
        state.heroBanners = incomingSlides
          .slice()
          .sort(function(a, b) {
            return (Number(a.displayOrder !== undefined ? a.displayOrder : 0)) - (Number(b.displayOrder !== undefined ? b.displayOrder : 0));
          })
          .map(function(s, idx) {
            return {
              id: s.id || ("hero_" + idx),
              title: s.title || "",
              caption: s.caption || s.subtitle || s.title || "",
              image: s.image || s.image_url || "",
              ctaText: s.ctaText || s.cta_text || "Shop the edit",
              ctaLink: s.ctaLink || s.cta_link || "#shop",
              displayOrder: idx
            };
          });
      } else {
        state.heroBanners = DEFAULT_HOMEPAGE_BANNERS.map(function(b) { return Object.assign({}, b); });
      }
      state.heroBannersModified = false;

      state.heroImage = state.heroBanners[0] ? state.heroBanners[0].image : (state.content.heroImage || "");
      state.videoUrl = state.content.videoUrl || "";

      state.bestIds = dedupeIds(Array.isArray(state.content.bestCollectionProductIds) ? state.content.bestCollectionProductIds : []);
      state.weekIds = dedupeIds(Array.isArray(state.content.weekKurtaProductIds) ? state.content.weekKurtaProductIds : []);

      state.slides = Array.isArray(state.content.rotatingModels)
        ? state.content.rotatingModels.map(function(m, idx) {
            return {
              id: m.id || ("mod_" + idx),
              name: m.name || ("Slide " + (idx + 1)),
              image: m.image || m.image_url || "",
              displayOrder: m.displayOrder !== undefined ? m.displayOrder : idx
            };
          })
        : [];
      state.slidesModified = false;

      // Enrich DB categories with saved homepage visibility, type & tags metadata
      const savedMeta = Array.isArray(state.content.categoryItems) ? state.content.categoryItems : [];
      const hasSavedList = savedMeta.length > 0;
      if (catRes && catRes.success && Array.isArray(catRes.data)) {
        state.categories = catRes.data.filter(function(cat) {
          // If admin previously removed a category from homepage display, respect it without deleting DB record
          if (!hasSavedList) return true;
          const match = savedMeta.find(function(m) {
            return (m.id && String(m.id) === String(cat.id)) || (m.slug && m.slug === cat.slug);
          });
          return match ? match.hidden !== true : true;
        }).map(function(cat) {
          const meta = savedMeta.find(function(m) {
            return (m.id && String(m.id) === String(cat.id)) || (m.slug && m.slug === cat.slug);
          }) || {};
          return {
            id: cat.id,
            slug: cat.slug,
            name: meta.name || cat.name,
            type: meta.type !== undefined ? meta.type : "",
            description: cat.description || "",
            image_url: meta.image_url || cat.image_url || "",
            tags: meta.tags !== undefined ? meta.tags : (cat.description || ""),
            is_active: cat.is_active !== false
          };
        });
      }
      state.modifiedCatIds.clear();
      state.deletedCatIds.clear();
      state.categoriesModified = false;

      if (prodRes && prodRes.success && Array.isArray(prodRes.data)) {
        state.products = prodRes.data.map(function(p) {
          return {
            id: String(p.id),
            name: p.name,
            price: p.selling_price !== undefined ? Number(p.selling_price) : Number(p.price || 0),
            primary_image_url: p.primary_image_url || p.image || "",
            images: p.images || []
          };
        });
      }

      if (!contentRes || !contentRes.success) {
        setStatusBanner("Could not reach the content API. Showing cached content until connection is restored.", true);
      } else {
        setStatusBanner("", false);
      }
    } catch (err) {
      console.error("Failed loading website content:", err);
      setStatusBanner("Error loading website content. Please refresh or retry.", true);
    }

    renderAll();
  }

  /* ---------- Upload Helpers (No Silent Base64 Fallbacks) ---------- */
  async function uploadImageToBackend(file, folder) {
    const err = validateFile(file, ALLOWED_IMAGE_EXTS, MAX_IMAGE_BYTES, "image");
    if (err) {
      showNotice(err, "error");
      return null;
    }
    if (!window.AdminAPI || !window.AdminAPI.uploadImage) {
      showNotice("Image upload API is unavailable.", "error");
      return null;
    }
    const res = await window.AdminAPI.uploadImage(file, folder || "website-content");
    if (!res || !res.success || !res.data || !res.data.url) {
      showNotice((res && res.error) ? String(res.error) : "Image upload failed.", "error");
      return null;
    }
    return res.data.url;
  }

  async function uploadVideoToBackend(file) {
    const err = validateFile(file, ALLOWED_VIDEO_EXTS, MAX_VIDEO_BYTES, "video");
    if (err) {
      showNotice(err, "error");
      return null;
    }
    if (!window.AdminAPI || !window.AdminAPI.uploadVideo) {
      showNotice("Video upload API is unavailable.", "error");
      return null;
    }
    const res = await window.AdminAPI.uploadVideo(file);
    if (!res || !res.success || !res.data || !res.data.url) {
      showNotice((res && res.error) ? String(res.error) : "Video upload failed.", "error");
      return null;
    }
    return res.data.url;
  }

  /* ---------- Event Wiring ---------- */
  function bindEvents() {
    // 1. Homepage Hero Banner Management (5+ banners, Replace, Edit Tagline, Add, Reorder, Delete)
    const heroAddBtn = document.getElementById("wcHeroAddBtn");
    const heroListEl = document.getElementById("wcHeroBannersList");
    const heroReplaceInput = document.getElementById("wcHeroReplaceInput");

    if (heroAddBtn) {
      heroAddBtn.addEventListener("click", function() {
        state.heroBanners.push({
          id: "hero_" + Date.now().toString(36),
          title: "Likshora",
          caption: "",
          image: "",
          ctaText: "Shop the edit",
          ctaLink: "#shop",
          displayOrder: state.heroBanners.length
        });
        state.heroBannersModified = true;
        renderHero();
        markDirty();
        const inputs = heroListEl ? heroListEl.querySelectorAll(".wc-hero-tagline-input") : [];
        if (inputs.length > 0) inputs[inputs.length - 1].focus();
        showNotice("New hero banner added. Upload an image and enter a tagline.", "info");
      });
    }

    if (heroListEl) {
      heroListEl.addEventListener("input", function(e) {
        const tagInput = e.target.closest(".wc-hero-tagline-input");
        if (!tagInput) return;
        const idx = parseInt(tagInput.dataset.idx, 10);
        if (!isNaN(idx) && state.heroBanners[idx]) {
          state.heroBanners[idx].caption = tagInput.value;
          state.heroBannersModified = true;
          markDirty();
        }
      });

      heroListEl.addEventListener("click", function(e) {
        const btn = e.target.closest("[data-hero-action]");
        if (!btn) return;
        const action = btn.dataset.heroAction;
        const idx = parseInt(btn.dataset.idx, 10);
        if (isNaN(idx) || !state.heroBanners[idx]) return;

        if (action === "replace" && heroReplaceInput) {
          state.replaceHeroIdx = idx;
          heroReplaceInput.value = "";
          heroReplaceInput.click();
        } else if (action === "left" && idx > 0) {
          const tmp = state.heroBanners[idx - 1];
          state.heroBanners[idx - 1] = state.heroBanners[idx];
          state.heroBanners[idx] = tmp;
          state.heroBannersModified = true;
          renderHero();
          markDirty();
        } else if (action === "right" && idx < state.heroBanners.length - 1) {
          const tmp = state.heroBanners[idx + 1];
          state.heroBanners[idx + 1] = state.heroBanners[idx];
          state.heroBanners[idx] = tmp;
          state.heroBannersModified = true;
          renderHero();
          markDirty();
        } else if (action === "delete") {
          if (!window.confirm(`Remove Hero Banner #${idx + 1} from the homepage?`)) return;
          const removed = state.heroBanners.splice(idx, 1)[0];
          if (removed && removed._previewBlob) { try { URL.revokeObjectURL(removed._previewBlob); } catch (err) {} }
          state.heroBannersModified = true;
          renderHero();
          markDirty();
          showNotice("Hero banner removed. Click Save Changes to publish.", "info");
        }
      });
    }

    if (heroReplaceInput) {
      heroReplaceInput.addEventListener("change", async function() {
        const idx = state.replaceHeroIdx;
        state.replaceHeroIdx = null;
        const file = heroReplaceInput.files && heroReplaceInput.files[0];
        if (idx === null || !state.heroBanners[idx] || !file) return;

        const vErr = validateFile(file, ALLOWED_IMAGE_EXTS, MAX_IMAGE_BYTES, "image");
        if (vErr) { showNotice(vErr, "error"); return; }

        const banner = state.heroBanners[idx];
        if (banner._previewBlob) { try { URL.revokeObjectURL(banner._previewBlob); } catch (e) {} }
        banner._previewBlob = URL.createObjectURL(file);
        banner._uploading = true;
        renderHero();

        state.isUploading = true;
        const url = await uploadImageToBackend(file, "banners");
        state.isUploading = false;
        banner._uploading = false;

        if (url) {
          banner.image = url;
          state.heroBannersModified = true;
          if (idx === 0) state.heroImage = url;
          markDirty();
          showNotice(`Banner #${idx + 1} image uploaded.`, "success");
        } else {
          if (banner._previewBlob) { try { URL.revokeObjectURL(banner._previewBlob); } catch (e) {} }
          banner._previewBlob = null;
        }
        renderHero();
      });
    }

    // 2. Categories Management (Add, Replace, Delete)
    const catList = document.getElementById("wcCategoriesList");
    const catFileInput = document.getElementById("wcCategoryFileInput");
    const catAddToggleBtn = document.getElementById("wcCatAddToggleBtn");
    const catCreatorCard = document.getElementById("wcCatCreatorCard");
    const newCatUploadBtn = document.getElementById("wcNewCatUploadBtn");
    const newCatFileInput = document.getElementById("wcNewCatFileInput");
    const newCatSaveBtn = document.getElementById("wcNewCatSaveBtn");
    const newCatCancelBtn = document.getElementById("wcNewCatCancelBtn");
    const newCatPreviewImg = document.getElementById("wcNewCatPreviewImg");
    const newCatPreviewEmpty = document.getElementById("wcNewCatPreviewEmpty");
    const newCatUploadState = document.getElementById("wcNewCatUploadState");

    function resetCategoryCreator() {
      const nEl = document.getElementById("wcNewCatName");
      const tEl = document.getElementById("wcNewCatType");
      const gEl = document.getElementById("wcNewCatTags");
      if (nEl) nEl.value = "";
      if (tEl) tEl.value = "";
      if (gEl) gEl.value = "";
      if (state.newCatPreviewBlob) { try { URL.revokeObjectURL(state.newCatPreviewBlob); } catch (e) {} }
      state.newCatPreviewBlob = null;
      state.newCatImageUrl = "";
      if (newCatPreviewImg) { newCatPreviewImg.removeAttribute("src"); newCatPreviewImg.classList.add("hidden"); }
      if (newCatPreviewEmpty) newCatPreviewEmpty.classList.remove("hidden");
      if (newCatUploadState) newCatUploadState.textContent = "";
    }

    if (catAddToggleBtn && catCreatorCard) {
      catAddToggleBtn.addEventListener("click", function() {
        catCreatorCard.classList.toggle("hidden");
        if (!catCreatorCard.classList.contains("hidden")) {
          const nEl = document.getElementById("wcNewCatName");
          if (nEl) nEl.focus();
        }
      });
    }

    if (newCatCancelBtn && catCreatorCard) {
      newCatCancelBtn.addEventListener("click", function() {
        resetCategoryCreator();
        catCreatorCard.classList.add("hidden");
      });
    }

    if (newCatUploadBtn && newCatFileInput) {
      newCatUploadBtn.addEventListener("click", function() {
        newCatFileInput.value = "";
        newCatFileInput.click();
      });
      newCatFileInput.addEventListener("change", async function() {
        const file = newCatFileInput.files && newCatFileInput.files[0];
        if (!file) return;
        const vErr = validateFile(file, ALLOWED_IMAGE_EXTS, MAX_IMAGE_BYTES, "image");
        if (vErr) { showNotice(vErr, "error"); return; }

        if (state.newCatPreviewBlob) { try { URL.revokeObjectURL(state.newCatPreviewBlob); } catch (e) {} }
        state.newCatPreviewBlob = URL.createObjectURL(file);
        if (newCatPreviewImg) { newCatPreviewImg.src = state.newCatPreviewBlob; newCatPreviewImg.classList.remove("hidden"); }
        if (newCatPreviewEmpty) newCatPreviewEmpty.classList.add("hidden");
        if (newCatUploadState) newCatUploadState.textContent = "Uploading…";

        state.isUploading = true;
        const url = await uploadImageToBackend(file, "categories");
        state.isUploading = false;

        if (url) {
          state.newCatImageUrl = url;
          if (newCatUploadState) newCatUploadState.textContent = "Image ready";
          showNotice("Category image uploaded.", "success");
        } else {
          state.newCatImageUrl = "";
          if (newCatPreviewImg) { newCatPreviewImg.removeAttribute("src"); newCatPreviewImg.classList.add("hidden"); }
          if (newCatPreviewEmpty) newCatPreviewEmpty.classList.remove("hidden");
          if (newCatUploadState) newCatUploadState.textContent = "";
        }
      });
    }

    if (newCatSaveBtn) {
      newCatSaveBtn.addEventListener("click", async function() {
        if (state.isUploading) {
          showNotice("Please wait for the category image upload to finish.", "warning");
          return;
        }
        const name = (document.getElementById("wcNewCatName").value || "").trim();
        const type = (document.getElementById("wcNewCatType").value || "").trim();
        const tags = (document.getElementById("wcNewCatTags").value || "").trim();
        if (!name) {
          showNotice("Please enter a category name.", "error");
          document.getElementById("wcNewCatName").focus();
          return;
        }
        if (!state.newCatImageUrl) {
          showNotice("Please upload a category image from your device.", "error");
          return;
        }

        newCatSaveBtn.disabled = true;
        newCatSaveBtn.textContent = "Adding…";
        try {
          let created = null;
          if (window.AdminAPI && window.AdminAPI.createCategory) {
            const res = await window.AdminAPI.createCategory({
              name: name,
              description: tags || type,
              image_url: state.newCatImageUrl,
              is_active: true
            });
            if (!res || !res.success || !res.data) {
              throw new Error((res && res.error) ? String(res.error) : "Failed to create category.");
            }
            created = res.data;
          } else {
            throw new Error("Category API is unavailable.");
          }

          state.categories.push({
            id: created.id,
            slug: created.slug,
            name: created.name,
            type: type,
            tags: tags,
            description: created.description || tags || type,
            image_url: created.image_url || state.newCatImageUrl,
            is_active: true
          });
          state.categoriesModified = true;
          renderCategories();
          resetCategoryCreator();
          if (catCreatorCard) catCreatorCard.classList.add("hidden");
          markDirty("Category added — click Save Changes to publish to homepage.");
          showNotice(`Category "${name}" created! Click Save Changes to publish.`, "success");
        } catch (err) {
          showNotice((err && err.message) ? err.message : "Could not add category.", "error");
        } finally {
          newCatSaveBtn.disabled = false;
          newCatSaveBtn.textContent = "Add Category";
        }
      });
    }

    if (catList) {
      catList.addEventListener("input", function(e) {
        const nameEl = e.target.closest(".wc-cat-name-input");
        const typeEl = e.target.closest(".wc-cat-type-input");
        const tagsEl = e.target.closest(".wc-cat-tags-input");
        if (nameEl) {
          const idx = parseInt(nameEl.dataset.idx, 10);
          if (state.categories[idx]) {
            state.categories[idx].name = nameEl.value;
            state.modifiedCatIds.add(String(state.categories[idx].id));
            state.categoriesModified = true;
            markDirty();
          }
        }
        if (typeEl) {
          const idx = parseInt(typeEl.dataset.idx, 10);
          if (state.categories[idx]) {
            state.categories[idx].type = typeEl.value;
            state.modifiedCatIds.add(String(state.categories[idx].id));
            state.categoriesModified = true;
            markDirty();
          }
        }
        if (tagsEl) {
          const idx = parseInt(tagsEl.dataset.idx, 10);
          if (state.categories[idx]) {
            state.categories[idx].tags = tagsEl.value;
            state.modifiedCatIds.add(String(state.categories[idx].id));
            state.categoriesModified = true;
            markDirty();
          }
        }
      });

      catList.addEventListener("click", function(e) {
        const repBtn = e.target.closest("[data-cat-replace]");
        if (repBtn && catFileInput) {
          state.replaceCategoryIdx = parseInt(repBtn.dataset.catReplace, 10);
          catFileInput.value = "";
          catFileInput.click();
          return;
        }
        const delBtn = e.target.closest("[data-cat-delete]");
        if (delBtn) {
          const idx = parseInt(delBtn.dataset.catDelete, 10);
          const cat = state.categories[idx];
          if (!cat) return;
          if (!window.confirm(`Remove category "${cat.name}" from the homepage display? Existing products will NOT be deleted.`)) return;
          state.deletedCatIds.add(String(cat.id));
          state.categories.splice(idx, 1);
          state.categoriesModified = true;
          renderCategories();
          markDirty();
          showNotice(`Category "${cat.name}" removed from homepage. Click Save Changes to publish.`, "info");
        }
      });
    }
    if (catFileInput) {
      catFileInput.addEventListener("change", async function() {
        const idx = state.replaceCategoryIdx;
        state.replaceCategoryIdx = null;
        const file = catFileInput.files && catFileInput.files[0];
        if (idx === null || !state.categories[idx] || !file) return;

        const vErr = validateFile(file, ALLOWED_IMAGE_EXTS, MAX_IMAGE_BYTES, "image");
        if (vErr) { showNotice(vErr, "error"); return; }

        const cat = state.categories[idx];
        if (cat._previewBlob) { try { URL.revokeObjectURL(cat._previewBlob); } catch (e) {} }
        cat._previewBlob = URL.createObjectURL(file);
        cat._uploading = true;
        renderCategories();

        state.isUploading = true;
        const url = await uploadImageToBackend(file, "categories");
        state.isUploading = false;
        cat._uploading = false;

        if (url) {
          cat.image_url = url;
          state.modifiedCatIds.add(String(cat.id));
          state.categoriesModified = true;
          markDirty();
          showNotice(`${cat.name} image uploaded.`, "success");
        } else {
          if (cat._previewBlob) { try { URL.revokeObjectURL(cat._previewBlob); } catch (e) {} }
          cat._previewBlob = null;
        }
        renderCategories();
      });
    }

    // 3 & 6. Product Collection Pickers (Our Best Collection & This Week's Kurta)
    function bindProductAdder(selectId, btnId, listKey, containerId, countId) {
      const sel = document.getElementById(selectId);
      const btn = document.getElementById(btnId);
      if (btn && sel) {
        btn.addEventListener("click", function() {
          const pickedId = String(sel.value || "").trim();
          if (!pickedId) {
            showNotice("Select a product first.", "warning");
            return;
          }
          const arr = listKey === "best" ? state.bestIds : state.weekIds;
          if (arr.indexOf(pickedId) !== -1) {
            showNotice("That product is already added.", "warning");
            return;
          }
          arr.push(pickedId);
          sel.value = "";
          markDirty();
          renderSelectedProducts(containerId, countId, arr, listKey);
        });
      }
    }
    bindProductAdder("wcBestColSelect", "wcBestColAddBtn", "best", "wcBestColList", "wcBestColCount");
    bindProductAdder("wcWeekKurtaSelect", "wcWeekKurtaAddBtn", "week", "wcWeekKurtaList", "wcWeekKurtaCount");

    function bindProductListActions(containerId, countId, listKey) {
      const wrap = document.getElementById(containerId);
      if (!wrap) return;

      wrap.addEventListener("click", function(e) {
        const remBtn = e.target.closest("[data-remove-prod]");
        if (!remBtn) return;
        const idx = parseInt(remBtn.dataset.idx, 10);
        const arr = listKey === "best" ? state.bestIds : state.weekIds;
        if (!isNaN(idx) && arr[idx] !== undefined) {
          arr.splice(idx, 1);
          markDirty();
          renderSelectedProducts(containerId, countId, arr, listKey);
        }
      });

      wrap.addEventListener("change", function(e) {
        const repSel = e.target.closest(".wc-replace-prod-select");
        if (!repSel) return;
        const idx = parseInt(repSel.dataset.idx, 10);
        const nextId = String(repSel.value || "").trim();
        const arr = listKey === "best" ? state.bestIds : state.weekIds;
        if (!isNaN(idx) && nextId) {
          if (arr.some(function(id, i) { return i !== idx && id === nextId; })) {
            showNotice("Duplicate product prevented.", "warning");
          } else {
            arr[idx] = nextId;
            markDirty();
          }
          renderSelectedProducts(containerId, countId, arr, listKey);
        }
      });
    }
    bindProductListActions("wcBestColList", "wcBestColCount", "best");
    bindProductListActions("wcWeekKurtaList", "wcWeekKurtaCount", "week");

    // 4. Video Content
    const vidBtn = document.getElementById("wcVideoReplaceBtn");
    const vidInput = document.getElementById("wcVideoFileInput");
    const vidState = document.getElementById("wcVideoUploadState");
    if (vidBtn && vidInput) {
      vidBtn.addEventListener("click", function() {
        vidInput.value = "";
        vidInput.click();
      });
      vidInput.addEventListener("change", async function() {
        const file = vidInput.files && vidInput.files[0];
        if (!file) return;
        const vErr = validateFile(file, ALLOWED_VIDEO_EXTS, MAX_VIDEO_BYTES, "video");
        if (vErr) { showNotice(vErr, "error"); return; }

        if (state.videoPreviewBlob) { try { URL.revokeObjectURL(state.videoPreviewBlob); } catch (e) {} }
        state.videoPreviewBlob = URL.createObjectURL(file);
        renderVideo();

        if (vidState) vidState.textContent = "Uploading…";
        state.isUploading = true;
        const url = await uploadVideoToBackend(file);
        state.isUploading = false;

        if (url) {
          state.videoUrl = url;
          if (vidState) vidState.textContent = "Uploaded — Save Changes";
          markDirty();
          showNotice("Video uploaded. Preview ready — click Save Changes to publish.", "success");
        } else {
          if (state.videoPreviewBlob) { try { URL.revokeObjectURL(state.videoPreviewBlob); } catch (e) {} }
          state.videoPreviewBlob = null;
          if (vidState) vidState.textContent = "";
          renderVideo();
        }
      });
    }

    // 5. Nonstop Sliding Images
    const slidesAddBtn = document.getElementById("wcSlidesAddBtn");
    const slidesAddInput = document.getElementById("wcSlidesAddInput");
    const slidesReplaceInput = document.getElementById("wcSlidesReplaceInput");
    const slidesList = document.getElementById("wcSlidesList");

    if (slidesAddBtn && slidesAddInput) {
      slidesAddBtn.addEventListener("click", function() {
        slidesAddInput.value = "";
        slidesAddInput.click();
      });
      slidesAddInput.addEventListener("change", async function() {
        const files = Array.from(slidesAddInput.files || []);
        if (!files.length) return;
        state.isUploading = true;
        let added = 0;
        for (const file of files) {
          const url = await uploadImageToBackend(file, "website-content");
          if (url) {
            state.slides.push({
              id: "mod_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 5),
              name: file.name.replace(/\.[^.]+$/, "") || "Sliding Image",
              image: url,
              displayOrder: state.slides.length
            });
            state.slidesModified = true;
            added++;
          }
        }
        state.isUploading = false;
        if (added > 0) {
          renderSlides();
          markDirty();
          showNotice(`Added ${added} sliding image${added === 1 ? "" : "s"}.`, "success");
        }
      });
    }

    if (slidesList) {
      slidesList.addEventListener("click", function(e) {
        const btn = e.target.closest("[data-slide-action]");
        if (!btn) return;
        const action = btn.dataset.slideAction;
        const idx = parseInt(btn.dataset.idx, 10);
        if (isNaN(idx) || !state.slides[idx]) return;

        if (action === "left" && idx > 0) {
          const tmp = state.slides[idx - 1];
          state.slides[idx - 1] = state.slides[idx];
          state.slides[idx] = tmp;
          state.slidesModified = true;
          renderSlides();
          markDirty();
        } else if (action === "right" && idx < state.slides.length - 1) {
          const tmp = state.slides[idx + 1];
          state.slides[idx + 1] = state.slides[idx];
          state.slides[idx] = tmp;
          state.slidesModified = true;
          renderSlides();
          markDirty();
        } else if (action === "replace" && slidesReplaceInput) {
          state.replaceSlideIdx = idx;
          slidesReplaceInput.value = "";
          slidesReplaceInput.click();
        } else if (action === "remove") {
          state.slides.splice(idx, 1);
          state.slidesModified = true;
          renderSlides();
          markDirty();
        }
      });
    }

    if (slidesReplaceInput) {
      slidesReplaceInput.addEventListener("change", async function() {
        const idx = state.replaceSlideIdx;
        state.replaceSlideIdx = null;
        const file = slidesReplaceInput.files && slidesReplaceInput.files[0];
        if (idx === null || !state.slides[idx] || !file) return;

        state.isUploading = true;
        const url = await uploadImageToBackend(file, "website-content");
        state.isUploading = false;
        if (url) {
          state.slides[idx].image = url;
          state.slidesModified = true;
          renderSlides();
          markDirty();
          showNotice("Sliding image replaced.", "success");
        }
      });
    }

    // 7. Announcement live preview
    const annText = document.getElementById("wcAnnounceText");
    const annToggle = document.getElementById("wcAnnounceActive");
    if (annText) {
      annText.addEventListener("input", function() {
        state.content.announcementText = annText.value;
        const previewText = document.getElementById("wcAnnouncePreviewText");
        if (previewText) previewText.textContent = annText.value.trim() || "(Empty announcement message)";
        markDirty();
      });
    }
    if (annToggle) {
      annToggle.addEventListener("change", function() {
        state.content.announcementActive = annToggle.checked;
        const label = document.getElementById("wcAnnounceStateLabel");
        const preview = document.getElementById("wcAnnouncePreview");
        if (label) label.textContent = annToggle.checked ? "Show" : "Hide";
        if (preview) preview.classList.toggle("is-hidden", !annToggle.checked);
        markDirty();
      });
    }

    // 8. Contact inputs dirty hint
    ["wcContactPhone", "wcContactEmail", "wcStudioAddress", "wcContactHours", "wcSocialInstagram", "wcSocialFacebook", "wcSocialWhatsapp"].forEach(function(id) {
      const el = document.getElementById(id);
      if (el) el.addEventListener("input", function() { markDirty(); });
    });

    // 9. Save Changes handler
    const form = document.getElementById("websiteContentForm");
    if (form) {
      form.addEventListener("submit", handleSave);
    }
  }

  async function handleSave(e) {
    e.preventDefault();
    if (state.isSaving) return;
    if (state.isUploading) {
      showNotice("Please wait for current uploads to finish before saving.", "warning");
      return;
    }

    const saveBtn = document.getElementById("saveWebsiteContentBtn");
    state.isSaving = true;
    if (saveBtn) {
      saveBtn.disabled = true;
      saveBtn.textContent = "Saving…";
    }

    try {
      // Validate no hero banner was added without an uploaded image
      if (state.heroBannersModified) {
        const missingBannerIdx = state.heroBanners.findIndex(function(b) { return !b.image || !String(b.image).trim(); });
        if (missingBannerIdx !== -1) {
          throw new Error(`Please upload an image for Hero Banner #${missingBannerIdx + 1} or delete it before saving.`);
        }
      }

      const visibleItems = state.categories.map(function(c) {
        return {
          id: c.id,
          slug: c.slug,
          name: (c.name || "").trim(),
          type: (c.type || "").trim(),
          tags: (c.tags || "").trim(),
          image_url: c.image_url || ""
        };
      });
      // Remember categories hidden from homepage display without deleting DB records or products
      const hiddenMeta = (Array.isArray(state.content.categoryItems) ? state.content.categoryItems : [])
        .filter(function(m) {
          return m && m.hidden === true && !visibleItems.some(function(v) { return String(v.id) === String(m.id); });
        });
      state.deletedCatIds.forEach(function(delId) {
        if (!hiddenMeta.some(function(h) { return String(h.id) === String(delId); }) && !visibleItems.some(function(v) { return String(v.id) === String(delId); })) {
          hiddenMeta.push({ id: delId, hidden: true });
        }
      });

      // Build partial-safe payload so unchanged server content is preserved
      const payload = {
        categoryItems: visibleItems.concat(hiddenMeta),
        bestCollectionProductIds: dedupeIds(state.bestIds),
        videoUrl: state.videoUrl,
        weekKurtaProductIds: dedupeIds(state.weekIds),
        announcementText: (document.getElementById("wcAnnounceText").value || "").trim(),
        announcementActive: document.getElementById("wcAnnounceActive").checked,
        contactPhone: (document.getElementById("wcContactPhone").value || "").trim(),
        contactEmail: (document.getElementById("wcContactEmail").value || "").trim(),
        studioAddress: (document.getElementById("wcStudioAddress").value || "").trim(),
        contactHours: (document.getElementById("wcContactHours").value || "").trim(),
        socialInstagram: (document.getElementById("wcSocialInstagram").value || "").trim(),
        socialFacebook: (document.getElementById("wcSocialFacebook").value || "").trim(),
        socialWhatsapp: (document.getElementById("wcSocialWhatsapp").value || "").trim()
      };

      // Only send heroSlides if admin actually modified banners (never overwrite existing DB banners unnecessarily)
      if (state.heroBannersModified) {
        payload.heroSlides = state.heroBanners.map(function(b, idx) {
          return {
            title: b.title || "Likshora",
            caption: (b.caption || "").trim(),
            image: b.image,
            ctaText: b.ctaText || "Shop the edit",
            ctaLink: b.ctaLink || "#shop",
            displayOrder: idx
          };
        });
        if (state.heroBanners[0]) {
          payload.heroImage = state.heroBanners[0].image;
          payload.heroTagline = (state.heroBanners[0].caption || "").trim();
        }
      }

      if (state.slidesModified) {
        payload.rotatingModels = state.slides.map(function(s, idx) {
          return {
            name: s.name || ("Slide " + (idx + 1)),
            image: s.image || s.image_url || "",
            displayOrder: idx
          };
        });
      }

      if (!window.AdminAPI || !window.AdminAPI.updateSiteContent) {
        throw new Error("Admin content API is unavailable.");
      }

      const contentRes = await window.AdminAPI.updateSiteContent(payload);
      if (!contentRes || !contentRes.success) {
        throw new Error((contentRes && contentRes.error) ? String(contentRes.error) : "Failed to save website content.");
      }

      // Also update existing DB category description when tags changed? Keep record untouched on delete
      if (state.modifiedCatIds.size > 0 && window.AdminAPI.updateCategory) {
        const failedCats = [];
        for (const cat of state.categories) {
          if (!state.modifiedCatIds.has(String(cat.id))) continue;
          const res = await window.AdminAPI.updateCategory(cat.id, {
            name: (cat.name || "").trim() || cat.slug,
            description: (cat.tags || "").trim() || (cat.type || "").trim(),
            image_url: cat.image_url || ""
          });
          if (!res || !res.success) {
            failedCats.push(cat.name || cat.id);
          }
        }
        if (failedCats.length > 0) {
          throw new Error(`Content saved, but failed updating categories: ${failedCats.join(", ")}`);
        }
      }

      // Update local cache so live storefront reflects immediately on same browser too
      const merged = Object.assign({}, state.content, payload);
      if (window.StorageUtils) {
        window.StorageUtils.writeJSON(SITE_CONTENT_KEY, merged);
      }
      state.content = merged;
      state.modifiedCatIds.clear();
      state.deletedCatIds.clear();
      state.categoriesModified = false;
      state.heroBannersModified = false;
      state.slidesModified = false;

      const heroState = document.getElementById("wcHeroUploadState");
      const vidState = document.getElementById("wcVideoUploadState");
      if (heroState) heroState.textContent = "";
      if (vidState) vidState.textContent = "";

      const hint = document.getElementById("wcDirtyHint");
      if (hint) hint.textContent = "All changes saved and published to storefront.";

      showNotice("Website content saved successfully!", "success");
    } catch (err) {
      console.error("Save website content error:", err);
      showNotice((err && err.message) ? err.message : "Failed to save website content.", "error");
    } finally {
      state.isSaving = false;
      if (saveBtn) {
        saveBtn.disabled = false;
        saveBtn.textContent = "Save Changes";
      }
    }
  }

  document.addEventListener("DOMContentLoaded", function() {
    initSidebarToggle();
    bindEvents();
    loadAllData();
  });
})();
