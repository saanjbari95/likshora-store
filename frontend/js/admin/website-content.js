/* =========================================================
   LIKSHORA — Admin Website Content Controller
   Homepage banners, hero slider CRUD, rotating models CRUD & REST API integration
   ========================================================= */

(function() {
  const SITE_CONTENT_KEY = "rv_site_content";

  const DEFAULT_CONTENT = {
    heroTitle: "Kurtas, coloured for everyday wear.",
    heroSubtitle: "Handcrafted cotton kurtas, tunic sets, and breezy co-ords designed for effortless modern lifestyle.",
    heroCtaText: "Explore Collection",
    announcementText: "Complimentary shipping on prepaid orders, across India",
    announcementActive: true,
    categoriesEyebrow: "Explore Collections",
    categoriesTitle: "Curated Categories",
    bestCollectionEyebrow: "Handpicked Selection",
    bestCollectionTitle: "OUR BEST COLLECTION",
    newArrivalsEyebrow: "New Arrivals",
    newArrivalsTitle: "This week's kurta edit",
    banner1: {
      title: "Festive Kurta Edit",
      eyebrow: "Handcrafted Selection",
      description: "Discover handcrafted cotton kurtas with authentic embroidery and rich artisanal tones.",
      image: "assets/images/products/model-photo-1.jpg",
      ctaText: "Explore Edit",
      ctaLink: "pages/customer/products.html?category=festive",
      isActive: true
    },
    banner2: {
      title: "The Craft & Silhouette Edit",
      eyebrow: "Behind The Scenes",
      description: "Designed for effortless movement, breathable elegance, and everyday modern luxury.",
      image: "assets/images/products/model-photo-6.jpg",
      ctaText: "Shop Collection",
      ctaLink: "#shop",
      isActive: true
    },
    contactEmail: "care@LIKSHORA.com",
    contactPhone: "+91 8446664361",
    studioAddress: "Flat No. 401/402, Building No. 7B, Sector-2, Roop Rajat Park, Maan, Boisar (East) – 401501",
    footerBrandBio: "Kurtas, coloured for everyday wear.",
    copyrightText: "© 2026 Likshora. All rights reserved.",
    heroSlides: [
      { id: "slide_1", title: "Kurtas cut for colour, comfort and everyday.", caption: "Handcrafted cotton kurtas, tunic sets, and breezy co-ords designed for effortless modern lifestyle.", image: "assets/images/products/model-photo-1.jpg", ctaText: "Shop the edit", ctaLink: "#shop", displayOrder: 0 },
      { id: "slide_2", title: "Courtyard Serenade Edit", caption: "Embroidered stoles and rich textured fabrics designed for warm Indian afternoons.", image: "assets/images/products/model-photo-2.jpg", ctaText: "Shop Kurta Sets", ctaLink: "pages/customer/products.html?category=sets", displayOrder: 1 },
      { id: "slide_3", title: "Timeless Pillars of Grace", caption: "Breezy silhouettes and traditional artistry crafted for contemporary wear.", image: "assets/images/products/model-photo-4.jpg", ctaText: "Discover Co-ords", ctaLink: "pages/customer/products.html?category=coords", displayOrder: 2 },
      { id: "slide_4", title: "Pure White Artisanal Story", caption: "Lightweight cottons and crisp tailored details for everyday elegance.", image: "assets/images/products/model-photo-7.jpg", ctaText: "View New Arrivals", ctaLink: "#shop", displayOrder: 3 }
    ],
    rotatingModels: [
      { id: "mod_1", name: "Model photo 1", image: "assets/images/products/model-photo-1.jpg", displayOrder: 0 },
      { id: "mod_2", name: "Model photo 2", image: "assets/images/products/model-photo-2.jpg", displayOrder: 1 },
      { id: "mod_3", name: "Model photo 3", image: "assets/images/products/model-photo-3.jpg", displayOrder: 2 },
      { id: "mod_4", name: "Model photo 4", image: "assets/images/products/model-photo-4.jpg", displayOrder: 3 },
      { id: "mod_5", name: "Model photo 6", image: "assets/images/products/model-photo-6.jpg", displayOrder: 4 },
      { id: "mod_6", name: "Model photo 7", image: "assets/images/products/model-photo-7.jpg", displayOrder: 5 }
    ]
  };

  let content = window.StorageUtils ? window.StorageUtils.readJSON(SITE_CONTENT_KEY, DEFAULT_CONTENT) : DEFAULT_CONTENT;

  async function loadContentFromAPI() {
    if (window.AdminAPI && window.AdminAPI.getSiteContent) {
      try {
        const res = await window.AdminAPI.getSiteContent();
        if (res.success && res.data) {
          content = Object.assign({}, DEFAULT_CONTENT, res.data);
          if (window.StorageUtils) {
            window.StorageUtils.writeJSON(SITE_CONTENT_KEY, content);
          }
          populateFormFields();
        }
      } catch (err) {
        console.warn("Could not fetch site content from REST API:", err);
      }
    }
  }

  function populateFormFields() {
    // Hero & announcement
    const heroTitleInput = document.getElementById("contentHeroTitle");
    const heroSubtitleInput = document.getElementById("contentHeroSubtitle");
    const heroCtaInput = document.getElementById("contentHeroCta");
    const announceTextInput = document.getElementById("contentAnnounceText");
    const announceToggleInput = document.getElementById("contentAnnounceToggle");

    // Banner 1 fields
    const b1Eyebrow = document.getElementById("contentBanner1Eyebrow");
    const b1Title = document.getElementById("contentBanner1Title");
    const b1Desc = document.getElementById("contentBanner1Description");
    const b1CtaText = document.getElementById("contentBanner1CtaText");
    const b1CtaLink = document.getElementById("contentBanner1CtaLink");
    const b1Img = document.getElementById("contentBanner1Image");
    const b1Active = document.getElementById("contentBanner1Active");

    // Banner 2 fields
    const b2Eyebrow = document.getElementById("contentBanner2Eyebrow");
    const b2Title = document.getElementById("contentBanner2Title");
    const b2Desc = document.getElementById("contentBanner2Description");
    const b2CtaText = document.getElementById("contentBanner2CtaText");
    const b2CtaLink = document.getElementById("contentBanner2CtaLink");
    const b2Img = document.getElementById("contentBanner2Image");
    const b2Active = document.getElementById("contentBanner2Active");

    // Section headings
    const catEyebrow = document.getElementById("contentCategoriesEyebrow");
    const catTitle = document.getElementById("contentCategoriesTitle");
    const bestEyebrow = document.getElementById("contentBestColEyebrow");
    const bestTitle = document.getElementById("contentBestColTitle");
    const newEyebrow = document.getElementById("contentNewArrivalsEyebrow");
    const newTitle = document.getElementById("contentNewArrivalsTitle");

    // Contact & Footer
    const emailInput = document.getElementById("contentContactEmail");
    const phoneInput = document.getElementById("contentContactPhone");
    const addressInput = document.getElementById("contentStudioAddress");
    const footerBioInput = document.getElementById("contentFooterBio");
    const copyrightInput = document.getElementById("contentCopyright");

    if (heroTitleInput) heroTitleInput.value = content.heroTitle || "";
    if (heroSubtitleInput) heroSubtitleInput.value = content.heroSubtitle || "";
    if (heroCtaInput) heroCtaInput.value = content.heroCtaText || "";
    if (announceTextInput) announceTextInput.value = content.announcementText || "";
    if (announceToggleInput) announceToggleInput.checked = content.announcementActive !== false;

    // Banner 1 population
    const b1Data = content.banner1 || {};
    if (b1Eyebrow) b1Eyebrow.value = b1Data.eyebrow || "";
    if (b1Title) b1Title.value = b1Data.title || "";
    if (b1Desc) b1Desc.value = b1Data.description || "";
    if (b1CtaText) b1CtaText.value = b1Data.ctaText || b1Data.cta_text || "";
    if (b1CtaLink) b1CtaLink.value = b1Data.ctaLink || b1Data.cta_link || "";
    if (b1Img) b1Img.value = b1Data.image || b1Data.image_url || "";
    if (b1Active) b1Active.checked = b1Data.isActive !== false;

    // Banner 2 population
    const b2Data = content.banner2 || {};
    if (b2Eyebrow) b2Eyebrow.value = b2Data.eyebrow || "";
    if (b2Title) b2Title.value = b2Data.title || "";
    if (b2Desc) b2Desc.value = b2Data.description || "";
    if (b2CtaText) b2CtaText.value = b2Data.ctaText || b2Data.cta_text || "";
    if (b2CtaLink) b2CtaLink.value = b2Data.ctaLink || b2Data.cta_link || "";
    if (b2Img) b2Img.value = b2Data.image || b2Data.image_url || "";
    if (b2Active) b2Active.checked = b2Data.isActive !== false;

    // Section headings population
    if (catEyebrow) catEyebrow.value = content.categoriesEyebrow || "";
    if (catTitle) catTitle.value = content.categoriesTitle || "";
    if (bestEyebrow) bestEyebrow.value = content.bestCollectionEyebrow || "";
    if (bestTitle) bestTitle.value = content.bestCollectionTitle || "";
    if (newEyebrow) newEyebrow.value = content.newArrivalsEyebrow || "";
    if (newTitle) newTitle.value = content.newArrivalsTitle || "";

    // Contact & Footer population
    if (emailInput) emailInput.value = content.contactEmail || "";
    if (phoneInput) phoneInput.value = content.contactPhone || "";
    if (addressInput) addressInput.value = content.studioAddress || "";
    if (footerBioInput) footerBioInput.value = content.footerBrandBio || "";
    if (copyrightInput) copyrightInput.value = content.copyrightText || "";

    renderHeroSlidesAdmin();
    renderRotatingModelsAdmin();
  }

  function renderHeroSlidesAdmin() {
    const wrap = document.getElementById("heroSlidesAdminList");
    if (!wrap) return;

    if (!content.heroSlides || content.heroSlides.length === 0) {
      wrap.innerHTML = `<p style="font-size:.84rem; color:var(--admin-ink-soft); margin:0;">No slides available. Click "+ Add New Slide" above.</p>`;
      return;
    }

    wrap.innerHTML = content.heroSlides.map(function(slide, idx) {
      let src = slide.image || slide.image_url;
      if (src && !src.startsWith("http") && !src.startsWith("data:") && !src.startsWith("../")) {
        src = "../../" + src;
      }
      return `
        <div style="display:flex; flex-direction:column; gap:.6em; background:var(--white); border:1px solid var(--admin-border); padding:1em; border-radius:var(--radius-sm);" data-slide-idx="${idx}">
          <div style="display:flex; gap:1em; align-items:flex-start;">
            <div style="width:70px; aspect-ratio:3/4; border-radius:4px; overflow:hidden; background:var(--sand-deep); flex-shrink:0;">
              <img src="${src}" style="width:100%; height:100%; object-fit:cover;">
            </div>

            <div style="flex:1; display:flex; flex-direction:column; gap:.6em;">
              <div style="display:grid; grid-template-columns:2fr 1fr; gap:.6em;">
                <label style="font-size:.78rem; font-weight:600; color:var(--admin-ink-soft);">Slide Heading / Title
                  <input type="text" class="auth-input slide-title-input" data-idx="${idx}" value="${window.Formatters ? window.Formatters.escapeHTML(slide.title || '') : (slide.title || '')}" style="font-size:.84rem;">
                </label>
                <label style="font-size:.78rem; font-weight:600; color:var(--admin-ink-soft);">Sort Order
                  <input type="number" class="auth-input slide-order-input" data-idx="${idx}" value="${slide.displayOrder !== undefined ? slide.displayOrder : idx}" style="font-size:.84rem;">
                </label>
              </div>

              <label style="font-size:.78rem; font-weight:600; color:var(--admin-ink-soft);">Subtitle / Description / Caption
                <textarea class="auth-input slide-caption-input" data-idx="${idx}" rows="2" style="font-size:.84rem; font-family:var(--font-body);">${window.Formatters ? window.Formatters.escapeHTML(slide.caption || slide.subtitle || '') : (slide.caption || slide.subtitle || '')}</textarea>
              </label>

              <div style="display:grid; grid-template-columns:1fr 1fr; gap:.6em;">
                <label style="font-size:.78rem; font-weight:600; color:var(--admin-ink-soft);">Button Label
                  <input type="text" class="auth-input slide-cta-input" data-idx="${idx}" value="${window.Formatters ? window.Formatters.escapeHTML(slide.ctaText || slide.cta_text || '') : (slide.ctaText || slide.cta_text || '')}" style="font-size:.84rem;">
                </label>
                <label style="font-size:.78rem; font-weight:600; color:var(--admin-ink-soft);">Button Target URL / Link
                  <input type="text" class="auth-input slide-link-input" data-idx="${idx}" value="${window.Formatters ? window.Formatters.escapeHTML(slide.ctaLink || slide.cta_link || '') : (slide.ctaLink || slide.cta_link || '')}" style="font-size:.84rem;">
                </label>
              </div>

              <div style="display:flex; gap:.6em; align-items:center; margin-top:.2em;">
                <label class="btn-admin-secondary" style="font-size:.72rem; padding:.3em .7em; cursor:pointer;">
                  📁 Browse &amp; Replace Image
                  <input type="file" class="slide-file-input" accept="image/*" style="display:none;" data-idx="${idx}">
                </label>
                <button type="button" class="btn-admin-secondary preview-slide-btn" style="font-size:.72rem; padding:.3em .7em;" data-idx="${idx}">🔍 Preview Image</button>
                <button type="button" class="btn-admin-danger delete-slide-btn" data-idx="${idx}" style="padding:.3em .7em; font-size:.72rem; margin-left:auto;">✕ Delete Slide</button>
              </div>
            </div>
          </div>
        </div>
      `;
    }).join("");
  }

  function renderRotatingModelsAdmin() {
    const wrap = document.getElementById("rotatingModelsAdminList");
    if (!wrap) return;

    if (!content.rotatingModels || content.rotatingModels.length === 0) {
      wrap.innerHTML = `<p style="font-size:.84rem; color:var(--admin-ink-soft); margin:0;">No model photos added. Click "+ Add Model Photo" above.</p>`;
      return;
    }

    wrap.innerHTML = content.rotatingModels.map(function(mod, idx) {
      let src = mod.image || mod.image_url;
      if (src && !src.startsWith("http") && !src.startsWith("data:") && !src.startsWith("../")) {
        src = "../../" + src;
      }
      return `
        <div style="display:flex; gap:1em; align-items:center; background:var(--white); border:1px solid var(--admin-border); padding:.8em; border-radius:var(--radius-sm);" data-model-idx="${idx}">
          <div style="width:50px; aspect-ratio:3/4; border-radius:4px; overflow:hidden; background:var(--sand-deep); flex-shrink:0;">
            <img src="${src}" style="width:100%; height:100%; object-fit:cover;">
          </div>
          <div style="flex:1;">
            <label style="font-size:.78rem; font-weight:600; color:var(--admin-ink-soft); display:block; margin-bottom:.3em;">Model Name / Label</label>
            <input type="text" class="auth-input model-name-input" data-idx="${idx}" value="${window.Formatters ? window.Formatters.escapeHTML(mod.name || '') : (mod.name || '')}" style="font-size:.84rem;">
            <div style="display:flex; gap:.6em; align-items:center; margin-top:.4em;">
              <label class="btn-admin-secondary" style="font-size:.72rem; padding:.2em .6em; cursor:pointer;">
                📁 Browse &amp; Replace Image
                <input type="file" class="model-file-input" accept="image/*" style="display:none;" data-idx="${idx}">
              </label>
              <button type="button" class="btn-admin-secondary preview-model-btn" style="font-size:.72rem; padding:.2em .6em;" data-idx="${idx}">🔍 Preview</button>
            </div>
          </div>
          <button type="button" class="btn-admin-danger delete-model-btn" data-idx="${idx}" style="padding:.4em .8em; font-size:.78rem;">✕ Delete</button>
        </div>
      `;
    }).join("");
  }

  async function handleImageFileUpload(file, type, idx) {
    if (!file) return;
    let url = "";

    if (window.AdminAPI && window.AdminAPI.uploadImage) {
      try {
        const uploadRes = await window.AdminAPI.uploadImage(file);
        if (uploadRes.success && uploadRes.data && uploadRes.data.url) {
          url = uploadRes.data.url;
        }
      } catch (e) {
        console.warn("Upload via AdminAPI failed, falling back to local DataURL reader:", e);
      }
    }

    if (!url) {
      url = await new Promise(function(resolve) {
        const reader = new FileReader();
        reader.onload = function(evt) { resolve(evt.target.result); };
        reader.readAsDataURL(file);
      });
    }

    if (type === "slide" && content.heroSlides && content.heroSlides[idx]) {
      content.heroSlides[idx].image = url;
      renderHeroSlidesAdmin();
      if (window.Toast) window.Toast.show("Hero slide image updated successfully!");
    } else if (type === "model" && content.rotatingModels && content.rotatingModels[idx]) {
      content.rotatingModels[idx].image = url;
      renderRotatingModelsAdmin();
      if (window.Toast) window.Toast.show("Model photo updated successfully!");
    } else if (type === "banner1") {
      if (!content.banner1) content.banner1 = {};
      content.banner1.image = url;
      const b1Input = document.getElementById("contentBanner1Image");
      if (b1Input) b1Input.value = url;
      if (window.Toast) window.Toast.show("Banner 1 image uploaded successfully!");
    } else if (type === "banner2") {
      if (!content.banner2) content.banner2 = {};
      content.banner2.image = url;
      const b2Input = document.getElementById("contentBanner2Image");
      if (b2Input) b2Input.value = url;
      if (window.Toast) window.Toast.show("Banner 2 image uploaded successfully!");
    }
  }

  function initSlidersAndModelsEvents() {
    const addSlideBtn = document.getElementById("addHeroSlideBtn");
    if (addSlideBtn) {
      addSlideBtn.addEventListener("click", function() {
        if (!content.heroSlides) content.heroSlides = [];
        content.heroSlides.push({
          id: "slide_" + Date.now(),
          title: "New Hero Slide Title",
          caption: "New Hero Slide Subtitle / Description",
          image: "assets/images/products/model-photo-1.jpg",
          ctaText: "Shop the edit",
          ctaLink: "#shop",
          displayOrder: content.heroSlides.length
        });
        renderHeroSlidesAdmin();
        if (window.Toast) window.Toast.show("New hero slide added!");
      });
    }

    const addModelBtn = document.getElementById("addModelPhotoBtn");
    if (addModelBtn) {
      addModelBtn.addEventListener("click", function() {
        if (!content.rotatingModels) content.rotatingModels = [];
        content.rotatingModels.push({
          id: "mod_" + Date.now(),
          name: "New Model Photo",
          image: "assets/images/products/model-photo-2.jpg",
          displayOrder: content.rotatingModels.length
        });
        renderRotatingModelsAdmin();
        if (window.Toast) window.Toast.show("New model photo added!");
      });
    }

    // Banner 1 & Banner 2 File Upload listeners
    const b1File = document.getElementById("contentBanner1File");
    if (b1File) {
      b1File.addEventListener("change", async function(e) {
        if (e.target.files && e.target.files[0]) {
          await handleImageFileUpload(e.target.files[0], "banner1");
        }
      });
    }

    const b2File = document.getElementById("contentBanner2File");
    if (b2File) {
      b2File.addEventListener("change", async function(e) {
        if (e.target.files && e.target.files[0]) {
          await handleImageFileUpload(e.target.files[0], "banner2");
        }
      });
    }

    const slidesList = document.getElementById("heroSlidesAdminList");
    if (slidesList) {
      slidesList.addEventListener("click", function(e) {
        const deleteBtn = e.target.closest(".delete-slide-btn");
        const previewBtn = e.target.closest(".preview-slide-btn");

        if (deleteBtn) {
          const idx = parseInt(deleteBtn.dataset.idx, 10);
          content.heroSlides.splice(idx, 1);
          renderHeroSlidesAdmin();
          if (window.Toast) window.Toast.show("Slide deleted");
        }

        if (previewBtn) {
          const idx = parseInt(previewBtn.dataset.idx, 10);
          const slide = content.heroSlides[idx];
          if (slide) {
            let src = slide.image || slide.image_url;
            if (src && !src.startsWith("http") && !src.startsWith("data:") && !src.startsWith("../")) src = "../../" + src;
            window.open(src, '_blank');
          }
        }
      });

      slidesList.addEventListener("change", async function(e) {
        const fileInput = e.target.closest(".slide-file-input");
        const titleInput = e.target.closest(".slide-title-input");
        const captionInput = e.target.closest(".slide-caption-input");
        const ctaInput = e.target.closest(".slide-cta-input");
        const linkInput = e.target.closest(".slide-link-input");
        const orderInput = e.target.closest(".slide-order-input");

        if (titleInput) {
          const idx = parseInt(titleInput.dataset.idx, 10);
          if (content.heroSlides[idx]) content.heroSlides[idx].title = titleInput.value.trim();
        }
        if (captionInput) {
          const idx = parseInt(captionInput.dataset.idx, 10);
          if (content.heroSlides[idx]) content.heroSlides[idx].caption = captionInput.value.trim();
        }
        if (ctaInput) {
          const idx = parseInt(ctaInput.dataset.idx, 10);
          if (content.heroSlides[idx]) content.heroSlides[idx].ctaText = ctaInput.value.trim();
        }
        if (linkInput) {
          const idx = parseInt(linkInput.dataset.idx, 10);
          if (content.heroSlides[idx]) content.heroSlides[idx].ctaLink = linkInput.value.trim();
        }
        if (orderInput) {
          const idx = parseInt(orderInput.dataset.idx, 10);
          if (content.heroSlides[idx]) content.heroSlides[idx].displayOrder = parseInt(orderInput.value, 10) || 0;
        }

        if (fileInput && fileInput.files && fileInput.files[0]) {
          const idx = parseInt(fileInput.dataset.idx, 10);
          await handleImageFileUpload(fileInput.files[0], "slide", idx);
        }
      });
    }

    const modelsList = document.getElementById("rotatingModelsAdminList");
    if (modelsList) {
      modelsList.addEventListener("click", function(e) {
        const deleteBtn = e.target.closest(".delete-model-btn");
        const previewBtn = e.target.closest(".preview-model-btn");

        if (deleteBtn) {
          const idx = parseInt(deleteBtn.dataset.idx, 10);
          content.rotatingModels.splice(idx, 1);
          renderRotatingModelsAdmin();
          if (window.Toast) window.Toast.show("Model photo deleted");
        }

        if (previewBtn) {
          const idx = parseInt(previewBtn.dataset.idx, 10);
          const mod = content.rotatingModels[idx];
          if (mod) {
            let src = mod.image || mod.image_url;
            if (src && !src.startsWith("http") && !src.startsWith("data:") && !src.startsWith("../")) src = "../../" + src;
            window.open(src, '_blank');
          }
        }
      });

      modelsList.addEventListener("change", async function(e) {
        const fileInput = e.target.closest(".model-file-input");
        const nameInput = e.target.closest(".model-name-input");

        if (nameInput) {
          const idx = parseInt(nameInput.dataset.idx, 10);
          if (content.rotatingModels[idx]) {
            content.rotatingModels[idx].name = nameInput.value.trim();
          }
        }

        if (fileInput && fileInput.files && fileInput.files[0]) {
          const idx = parseInt(fileInput.dataset.idx, 10);
          await handleImageFileUpload(fileInput.files[0], "model", idx);
        }
      });
    }
  }

  function initContentSaveForm() {
    const form = document.getElementById("websiteContentForm");
    if (!form) return;

    form.addEventListener("submit", async function(e) {
      e.preventDefault();

      content.heroTitle = document.getElementById("contentHeroTitle").value.trim();
      content.heroSubtitle = document.getElementById("contentHeroSubtitle").value.trim();
      content.heroCtaText = document.getElementById("contentHeroCta").value.trim();
      content.announcementText = document.getElementById("contentAnnounceText").value.trim();
      content.announcementActive = document.getElementById("contentAnnounceToggle").checked;

      // Banner 1 gathering
      content.banner1 = {
        eyebrow: document.getElementById("contentBanner1Eyebrow").value.trim(),
        title: document.getElementById("contentBanner1Title").value.trim(),
        description: document.getElementById("contentBanner1Description").value.trim(),
        ctaText: document.getElementById("contentBanner1CtaText").value.trim(),
        ctaLink: document.getElementById("contentBanner1CtaLink").value.trim(),
        image: document.getElementById("contentBanner1Image").value.trim(),
        isActive: document.getElementById("contentBanner1Active").checked
      };

      // Banner 2 gathering
      content.banner2 = {
        eyebrow: document.getElementById("contentBanner2Eyebrow").value.trim(),
        title: document.getElementById("contentBanner2Title").value.trim(),
        description: document.getElementById("contentBanner2Description").value.trim(),
        ctaText: document.getElementById("contentBanner2CtaText").value.trim(),
        ctaLink: document.getElementById("contentBanner2CtaLink").value.trim(),
        image: document.getElementById("contentBanner2Image").value.trim(),
        isActive: document.getElementById("contentBanner2Active").checked
      };

      // Section headings gathering
      content.categoriesEyebrow = document.getElementById("contentCategoriesEyebrow").value.trim();
      content.categoriesTitle = document.getElementById("contentCategoriesTitle").value.trim();
      content.bestCollectionEyebrow = document.getElementById("contentBestColEyebrow").value.trim();
      content.bestCollectionTitle = document.getElementById("contentBestColTitle").value.trim();
      content.newArrivalsEyebrow = document.getElementById("contentNewArrivalsEyebrow").value.trim();
      content.newArrivalsTitle = document.getElementById("contentNewArrivalsTitle").value.trim();

      // Contact & footer gathering
      content.contactEmail = document.getElementById("contentContactEmail").value.trim();
      content.contactPhone = document.getElementById("contentContactPhone").value.trim();
      content.studioAddress = document.getElementById("contentStudioAddress").value.trim();
      content.footerBrandBio = document.getElementById("contentFooterBio").value.trim();
      content.copyrightText = document.getElementById("contentCopyright").value.trim();

      if (window.AdminAPI && window.AdminAPI.updateSiteContent) {
        try {
          const res = await window.AdminAPI.updateSiteContent(content);
          if (res.success) {
            await loadContentFromAPI();
          }
        } catch (err) {
          console.warn("Could not save site content to API:", err);
        }
      }

      if (window.StorageUtils) {
        window.StorageUtils.writeJSON(SITE_CONTENT_KEY, content);
      }

      if (window.Toast) window.Toast.show("Website content configuration saved successfully!");
    });
  }

  document.addEventListener("DOMContentLoaded", function() {
    loadContentFromAPI();
    populateFormFields();
    initSlidersAndModelsEvents();
    initContentSaveForm();
  });
})();
