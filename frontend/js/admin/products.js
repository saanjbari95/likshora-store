/* =========================================================
   LIKSHORA — Admin Products & Inventory Controller
   Catalog CRUD, direct device image upload, Edit Product flow,
   search, filter, sort, bulk actions & stock updates
   ========================================================= */

(function() {
  const PRODUCTS_KEY = "rv_products";
  const ALLOWED_IMAGE_EXTS = ["jpg", "jpeg", "png", "webp"];
  const ALLOWED_IMAGE_MIMES = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
  const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5MB

  const DEFAULT_PRODUCTS = (window.RV_CONFIG && Array.isArray(window.RV_CONFIG.DEFAULT_PRODUCTS))
    ? window.RV_CONFIG.DEFAULT_PRODUCTS
    : [];

  let storedAdminProds = window.StorageUtils ? window.StorageUtils.readJSON(PRODUCTS_KEY, DEFAULT_PRODUCTS) : DEFAULT_PRODUCTS;
  let products = Array.isArray(storedAdminProds) && storedAdminProds.length > 0 ? storedAdminProds : DEFAULT_PRODUCTS;
  let pendingDeleteId = null;
  let pendingStockChanges = {};
  let adminSelectedIds = new Set();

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

  function initSidebarToggleFallback() {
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

  function normalizeProduct(p) {
    const stockQty = p.stock_quantity !== undefined ? Number(p.stock_quantity) : Number(p.stock || 0);
    let derivedStatus = "Active";
    if (p.is_active === false) {
      derivedStatus = p.status === "Inactive" ? "Inactive" : "Draft";
    } else if (stockQty === 0) {
      derivedStatus = "Out of Stock";
    } else if (p.status) {
      derivedStatus = p.status;
    }

    const rawImages = Array.isArray(p.images) ? p.images : [];
    const primary = p.primary_image_url || p.image || (rawImages.length > 0 ? (typeof rawImages[0] === "string" ? rawImages[0] : (rawImages[0].url || rawImages[0].image_url)) : "");

    return {
      id: p.id,
      sku: p.sku || ("PROD-" + p.id),
      name: p.name || "",
      price: p.selling_price !== undefined ? Number(p.selling_price) : Number(p.price || 0),
      was: p.list_price !== undefined ? p.list_price : (p.compare_at_price !== undefined ? p.compare_at_price : (p.was !== undefined ? p.was : null)),
      category: typeof p.category === "object" ? (p.category ? p.category.slug : "neer") : (p.category || "neer"),
      stock: isNaN(stockQty) ? 0 : stockQty,
      status: derivedStatus,
      is_active: p.is_active !== undefined ? !!p.is_active : (derivedStatus !== "Draft" && derivedStatus !== "Inactive"),
      is_featured: !!p.is_featured,
      is_trending: !!p.is_trending,
      weight: p.weight !== undefined && p.weight !== null ? Number(p.weight) : 0.5,
      description: p.description || "",
      tagline: p.tagline || "",
      tags: p.tags || "",
      rating: p.rating !== undefined && p.rating !== null ? Number(p.rating) : 4.8,
      image: primary || "",
      images: rawImages
    };
  }

  function updateAdminBulkBar() {
    const bar = document.getElementById("adminBulkActionsBar");
    const cnt = document.getElementById("adminBulkCount");
    const selectAllCb = document.getElementById("adminSelectAllProducts");
    if (cnt) cnt.textContent = `${adminSelectedIds.size} selected`;
    if (bar) bar.classList.toggle("hidden", adminSelectedIds.size === 0);
    if (selectAllCb && products.length > 0) {
      selectAllCb.checked = adminSelectedIds.size === products.length;
    }
  }

  function saveProducts() {
    if (window.StorageUtils) {
      window.StorageUtils.writeJSON(PRODUCTS_KEY, products);
    }
  }

  function getProductIdFromURL() {
    const params = new URLSearchParams(window.location.search);
    return params.get("id");
  }

  function resolveAdminImageSrc(url) {
    if (!url) return "";
    const trimmed = String(url).trim();
    if (!trimmed) return "";
    if (trimmed.startsWith("http://") || trimmed.startsWith("https://") || trimmed.startsWith("data:") || trimmed.startsWith("blob:")) {
      return trimmed;
    }
    if (window.Formatters && window.Formatters.formatProductImage) {
      return window.Formatters.formatProductImage(trimmed, true);
    }
    if (trimmed.startsWith("../")) return trimmed;
    if (trimmed.startsWith("/")) return "../.." + trimmed;
    return "../../" + trimmed;
  }

  function validateImageFile(file) {
    if (!file) return "No file selected.";
    const nameParts = String(file.name || "").split(".");
    const ext = nameParts.length > 1 ? nameParts.pop().toLowerCase() : "";
    const mime = String(file.type || "").toLowerCase();

    if (ALLOWED_IMAGE_EXTS.indexOf(ext) === -1 && (!mime || ALLOWED_IMAGE_MIMES.indexOf(mime) === -1)) {
      return "Unsupported format. Please upload JPG, JPEG, PNG, or WEBP images.";
    }
    if (file.size > MAX_IMAGE_BYTES) {
      return "File exceeds the 5MB upload limit.";
    }
    return null;
  }

  async function populateCategorySelect(selectEl, includeAllOption) {
    if (!selectEl || !window.AdminAPI || !window.AdminAPI.getCategories) return;
    try {
      const res = await window.AdminAPI.getCategories();
      if (res && res.success && res.data) {
        const list = Array.isArray(res.data) ? res.data : (res.data.categories || []);
        if (list.length > 0) {
          const prevVal = selectEl.value;
          const options = includeAllOption ? ['<option value="all">All Categories</option>'] : [];
          list.forEach(function(c) {
            options.push(`<option value="${escapeHTML(c.slug)}">${escapeHTML(c.name)}</option>`);
          });
          selectEl.innerHTML = options.join("");
          if (prevVal && Array.from(selectEl.options).some(function(opt) { return opt.value === prevVal; })) {
            selectEl.value = prevVal;
          }
        }
      }
    } catch (e) {
      console.warn("Could not load categories from API:", e);
    }
  }

  /* ---------- Build Submit Payload (exported helper on window for verification) ---------- */
  function buildProductPayload(fields, imageItems, options) {
    const opts = options || {};
    const status = fields.status || "Active";
    const isActive = status !== "Draft" && status !== "Inactive";
    const weightNum = fields.weight !== "" && fields.weight !== null && fields.weight !== undefined
      ? parseFloat(fields.weight)
      : 0.5;

    const payload = {
      name: String(fields.name || "").trim(),
      sku: String(fields.sku || "").trim().toUpperCase(),
      category: fields.category || "neer",
      status: status,
      price: Number(fields.price),
      selling_price: Number(fields.price),
      was: fields.was !== null && fields.was !== "" && !isNaN(fields.was) ? Number(fields.was) : null,
      compare_at_price: fields.was !== null && fields.was !== "" && !isNaN(fields.was) ? Number(fields.was) : null,
      stock: parseInt(fields.stock, 10),
      stock_quantity: parseInt(fields.stock, 10),
      weight: !isNaN(weightNum) && weightNum >= 0 ? weightNum : 0.5,
      description: String(fields.description || "").trim(),
      tagline: String(fields.tagline || "").trim(),
      tags: String(fields.tags || "").trim(),
      is_active: isActive,
      is_featured: !!fields.is_featured,
      is_trending: !!fields.is_trending
    };

    const uploadedItems = (imageItems || []).filter(function(img) {
      return img && img.status === "uploaded" && img.url && !String(img.url).startsWith("blob:");
    });

    // On Edit: preserve existing DB images untouched when admin made no image changes
    if (opts.isEdit && !opts.imagesModified) {
      return payload;
    }

    if (uploadedItems.length > 0) {
      payload.images = uploadedItems.map(function(img, idx) {
        return {
          url: img.url.trim(),
          position: idx + 1,
          is_primary: idx === 0
        };
      });
      payload.image = payload.images[0].url;
    }

    return payload;
  }

  window.AdminProductHelpers = {
    validateImageFile: validateImageFile,
    buildProductPayload: buildProductPayload,
    normalizeProduct: normalizeProduct
  };

  /* ---------- Products Table Catalog Rendering ---------- */
  function renderProductsCatalog() {
    const tableBody = document.getElementById("adminProductsTableBody");
    const countEl = document.getElementById("adminProductCount");
    if (!tableBody) return;

    const categoryFilter = document.getElementById("adminProdCategoryFilter") ? document.getElementById("adminProdCategoryFilter").value : "all";
    const statusFilter = document.getElementById("adminProdStatusFilter") ? document.getElementById("adminProdStatusFilter").value : "all";
    const sortVal = document.getElementById("adminProdSortSelect") ? document.getElementById("adminProdSortSelect").value : "name";

    let filtered = products.filter(function(p) {
      const matchC = categoryFilter === "all" || p.category === categoryFilter;
      const matchS = statusFilter === "all" || p.status === statusFilter;
      return matchC && matchS;
    });

    if (sortVal === "price-asc") filtered.sort(function(a, b) { return a.price - b.price; });
    if (sortVal === "price-desc") filtered.sort(function(a, b) { return b.price - a.price; });
    if (sortVal === "stock-asc") filtered.sort(function(a, b) { return a.stock - b.stock; });
    if (sortVal === "name") filtered.sort(function(a, b) { return String(a.name).localeCompare(String(b.name)); });

    if (countEl) countEl.textContent = `Showing ${filtered.length} product${filtered.length === 1 ? "" : "s"}`;

    if (filtered.length === 0) {
      tableBody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:3em; color:var(--admin-ink-soft);">No products match the selected criteria.</td></tr>`;
      return;
    }

    tableBody.innerHTML = filtered.map(function(p) {
      const rawImg = p.image || (p.images && p.images.length > 0 ? (typeof p.images[0] === "string" ? p.images[0] : (p.images[0].url || p.images[0].image_url)) : "");
      const imgPath = resolveAdminImageSrc(rawImg);

      let statusPillClass = "success";
      if (p.status === "Draft" || p.status === "Inactive") statusPillClass = "pending";
      if (p.status === "Out of Stock" || p.stock === 0) statusPillClass = "alert";

      const editUrl = `edit-product.html?id=${encodeURIComponent(p.id)}`;

      return `
        <tr data-id="${escapeHTML(p.id)}">
          <td style="width:36px;text-align:center;">
            <input type="checkbox" data-admin-select="${escapeHTML(p.id)}" ${adminSelectedIds.has(String(p.id)) ? "checked" : ""} aria-label="Select ${escapeHTML(p.name)}">
          </td>
          <td>
            <div style="display:flex; align-items:center; gap:1em;">
              <div style="width:40px; aspect-ratio:3/4; border-radius:4px; overflow:hidden; background:var(--sand-deep); flex-shrink:0;">
                ${imgPath ? '<img src="' + escapeHTML(imgPath) + '" loading="lazy" decoding="async" style="width:100%; height:100%; object-fit:cover;">' : ""}
              </div>
              <div>
                <strong style="font-size:.9rem;">${escapeHTML(p.name)}</strong>
                <p style="margin:0; font-size:.74rem; color:var(--admin-ink-soft);">${escapeHTML(p.sku || "SKU-N/A")}</p>
              </div>
            </div>
          </td>
          <td><span style="text-transform:capitalize;">${escapeHTML(p.category)}</span></td>
          <td style="font-weight:600;">${window.Formatters ? window.Formatters.formatINR(p.price) : ("₹" + p.price)}</td>
          <td><strong>${p.stock}</strong> units</td>
          <td><span class="status-pill ${statusPillClass}">${escapeHTML(p.status || "Active")}</span></td>
          <td style="text-align:right;">
            <div style="display:flex; gap:.4em; justify-content:flex-end;">
              <button type="button" class="btn-admin-secondary" style="padding:.3em .6em; font-size:.76rem;" data-view="${escapeHTML(p.id)}">View</button>
              <a href="${editUrl}" class="btn-admin-secondary" style="padding:.3em .6em; font-size:.76rem; text-decoration:none;">Edit</a>
              <button type="button" class="btn-admin-danger" style="padding:.3em .6em; font-size:.76rem;" data-delete="${escapeHTML(p.id)}">Delete</button>
            </div>
          </td>
        </tr>
      `;
    }).join("");
    updateAdminBulkBar();
  }

  async function loadProductsFromAPI() {
    if (!window.AdminAPI) return;
    try {
      const isInventoryPage = window.location.pathname.includes("inventory.html");
      const apiFunc = (isInventoryPage && window.AdminAPI.getInventoryProducts)
        ? window.AdminAPI.getInventoryProducts
        : window.AdminAPI.getAdminProducts;

      const res = await apiFunc();
      if (res && res.success && res.data) {
        const list = Array.isArray(res.data) ? res.data : (res.data.products || []);
        if (Array.isArray(list)) {
          products = list.map(normalizeProduct);
          saveProducts();
          renderProductsCatalog();
          renderInventoryPage();
        }
      }
    } catch (err) {
      console.warn("Could not fetch products from REST API, using local fallback:", err);
    }
  }

  /* ---------- Product Form Handler (Compact Add & Edit with Direct Upload) ---------- */
  function initProductFormHandler() {
    const form = document.getElementById("productForm");
    if (!form) return;

    const editId = getProductIdFromURL();
    const isEditMode = window.location.pathname.includes("edit-product.html") || !!editId;
    let existingProd = null;
    let imageState = []; // { id, url, previewUrl, file, status: 'uploaded'|'uploading'|'error', errorMsg }
    let imagesModified = false;
    let replaceTargetIndex = null;
    let isSubmitting = false;

    const uploadBtn = document.getElementById("uploadImageTriggerBtn");
    const fileInput = document.getElementById("productImageFileInput");
    const replaceInput = document.getElementById("productImageReplaceInput");
    const dropZone = document.getElementById("productGalleryDropZone");
    const imageListEl = document.getElementById("productImageList");
    const imageCountEl = document.getElementById("productImageCount");
    const stockInput = document.getElementById("prodStock");
    const stockBadge = document.getElementById("prodStockStatusBadge");
    const submitBtn = document.getElementById("saveProductFormBtn");
    const saveDraftBtn = document.getElementById("saveDraftBtn");
    const resetBtn = document.getElementById("resetProductFormBtn");
    const loadBanner = document.getElementById("editLoadStatusBanner");

    function updateStockBadge() {
      if (!stockBadge || !stockInput) return;
      const val = parseInt(stockInput.value, 10);
      if (isNaN(val) || val <= 0) {
        stockBadge.className = "prod-stock-badge out-stock";
        stockBadge.textContent = "Out of Stock";
      } else if (val <= 4) {
        stockBadge.className = "prod-stock-badge low-stock";
        stockBadge.textContent = "Low Stock";
      } else {
        stockBadge.className = "prod-stock-badge in-stock";
        stockBadge.textContent = "In Stock";
      }
    }

    function setBanner(msg, isError) {
      if (!loadBanner) return;
      if (!msg) {
        loadBanner.classList.add("hidden");
        loadBanner.classList.remove("is-error");
        loadBanner.textContent = "";
        return;
      }
      loadBanner.textContent = msg;
      loadBanner.classList.toggle("is-error", !!isError);
      loadBanner.classList.remove("hidden");
    }

    function renderImageGallery() {
      if (!imageListEl) return;
      const uploadedCount = imageState.filter(function(i) { return i.status === "uploaded" && i.url; }).length;
      if (imageCountEl) {
        imageCountEl.textContent = `${imageState.length} image${imageState.length === 1 ? "" : "s"}${uploadedCount !== imageState.length ? ` (${uploadedCount} ready)` : ""}`;
      }

      if (imageState.length === 0) {
        imageListEl.innerHTML = `
          <div class="prod-gallery-empty">
            <span>No product images selected yet.</span>
            <span style="font-size:.7rem;">Click <strong>Upload Image</strong> above or drop JPG, PNG, or WEBP files here.</span>
          </div>
        `;
        return;
      }

      imageListEl.innerHTML = `
        <div class="prod-gallery-grid">
          ${imageState.map(function(item, idx) {
            const isPrimary = idx === 0;
            const src = item.previewUrl || resolveAdminImageSrc(item.url);
            let overlayHTML = "";
            if (item.status === "uploading") {
              overlayHTML = `<div class="prod-thumb-overlay"><span class="orders-chart-spinner" style="width:18px;height:18px;border-width:2px;"></span><span>Uploading…</span></div>`;
            } else if (item.status === "error") {
              overlayHTML = `<div class="prod-thumb-overlay error"><span>Upload Failed</span></div>`;
            }

            return `
              <div class="prod-thumb-card ${isPrimary ? "is-primary" : ""} ${item.status === "error" ? "is-error" : ""}" data-img-idx="${idx}" title="${escapeHTML(item.errorMsg || (isPrimary ? "Primary Cover Image" : "Gallery Image " + (idx + 1)))}">
                <div class="prod-thumb-media">
                  ${src ? `<img src="${escapeHTML(src)}" alt="Product image ${idx + 1}">` : ""}
                  ${isPrimary ? '<span class="prod-thumb-primary-tag">Primary</span>' : ""}
                  ${overlayHTML}
                </div>
                <div class="prod-thumb-actions">
                  ${!isPrimary && item.status === "uploaded"
                    ? `<button type="button" class="prod-thumb-act-btn" data-action="primary" data-idx="${idx}" title="Set as primary image">Main</button>`
                    : ""}
                  ${item.status === "error" && item.file
                    ? `<button type="button" class="prod-thumb-act-btn" data-action="retry" data-idx="${idx}" title="Retry upload">Retry</button>`
                    : `<button type="button" class="prod-thumb-act-btn" data-action="replace" data-idx="${idx}" title="Replace image from device">Replace</button>`}
                  <button type="button" class="prod-thumb-act-btn danger" data-action="remove" data-idx="${idx}" aria-label="Remove image ${idx + 1}" title="Remove image">&times;</button>
                </div>
              </div>
            `;
          }).join("")}
        </div>
      `;
    }

    async function uploadSingleItem(item) {
      if (!item || !item.file) return;
      if (!window.AdminAPI || !window.AdminAPI.uploadImage) {
        item.status = "error";
        item.errorMsg = "Upload API is unavailable.";
        renderImageGallery();
        showNotice("Image upload API is unavailable. Please reload the page.", "error");
        return;
      }

      item.status = "uploading";
      item.errorMsg = "";
      renderImageGallery();

      try {
        const res = await window.AdminAPI.uploadImage(item.file);
        if (res && res.success && res.data && res.data.url) {
          item.url = res.data.url;
          item.status = "uploaded";
          item.errorMsg = "";
          imagesModified = true;
          renderImageGallery();
          showNotice("Image uploaded successfully.", "success");
        } else {
          item.status = "error";
          item.errorMsg = (res && res.error) ? String(res.error) : "Upload failed.";
          renderImageGallery();
          showNotice(item.errorMsg, "error");
        }
      } catch (err) {
        item.status = "error";
        item.errorMsg = (err && err.message) ? err.message : "Network error while uploading image.";
        renderImageGallery();
        showNotice(item.errorMsg, "error");
      }
    }

    async function handleSelectedFiles(fileList, replaceIndex) {
      if (!fileList || fileList.length === 0) return;

      const files = Array.from(fileList);
      if (replaceIndex !== null && replaceIndex !== undefined && imageState[replaceIndex]) {
        const file = files[0];
        const validationErr = validateImageFile(file);
        if (validationErr) {
          showNotice(validationErr, "error");
          return;
        }
        const prev = imageState[replaceIndex];
        if (prev.previewUrl && prev.previewUrl.startsWith("blob:")) {
          try { URL.revokeObjectURL(prev.previewUrl); } catch (e) {}
        }
        const nextItem = {
          id: "img_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6),
          url: "",
          previewUrl: typeof URL !== "undefined" && URL.createObjectURL ? URL.createObjectURL(file) : "",
          file: file,
          status: "uploading",
          errorMsg: ""
        };
        imageState[replaceIndex] = nextItem;
        imagesModified = true;
        renderImageGallery();
        await uploadSingleItem(nextItem);
        return;
      }

      const itemsToUpload = [];
      files.forEach(function(file) {
        const validationErr = validateImageFile(file);
        if (validationErr) {
          showNotice(`${file.name}: ${validationErr}`, "error");
          return;
        }
        const item = {
          id: "img_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6),
          url: "",
          previewUrl: typeof URL !== "undefined" && URL.createObjectURL ? URL.createObjectURL(file) : "",
          file: file,
          status: "uploading",
          errorMsg: ""
        };
        imageState.push(item);
        itemsToUpload.push(item);
      });

      if (itemsToUpload.length > 0) {
        imagesModified = true;
        renderImageGallery();
        for (let i = 0; i < itemsToUpload.length; i++) {
          await uploadSingleItem(itemsToUpload[i]);
        }
      }
    }

    function applyProductToForm(prod) {
      document.getElementById("prodName").value = prod.name || "";
      document.getElementById("prodSKU").value = prod.sku || "";

      const catSelect = document.getElementById("prodCategory");
      if (catSelect && prod.category) {
        if (!Array.from(catSelect.options).some(function(o) { return o.value === prod.category; })) {
          const opt = document.createElement("option");
          opt.value = prod.category;
          opt.textContent = prod.category.charAt(0).toUpperCase() + prod.category.slice(1);
          catSelect.appendChild(opt);
        }
        catSelect.value = prod.category;
      }

      const statusEl = document.getElementById("prodStatus");
      if (statusEl) statusEl.value = prod.status || (prod.is_active === false ? "Draft" : "Active");

      document.getElementById("prodPrice").value = prod.price !== undefined && prod.price !== null ? prod.price : "";
      document.getElementById("prodWasPrice").value = prod.was !== null && prod.was !== undefined && prod.was !== "" ? prod.was : "";
      document.getElementById("prodStock").value = prod.stock !== undefined && prod.stock !== null ? prod.stock : 0;
      document.getElementById("prodDescription").value = prod.description || "";

      const weightEl = document.getElementById("prodWeight");
      if (weightEl) weightEl.value = prod.weight !== undefined && prod.weight !== null ? prod.weight : 0.5;
      const taglineEl = document.getElementById("prodTagline");
      if (taglineEl) taglineEl.value = prod.tagline || "";
      const tagsEl = document.getElementById("prodTags");
      if (tagsEl) tagsEl.value = prod.tags || "";
      const featEl = document.getElementById("prodFeatured");
      if (featEl) featEl.checked = !!prod.is_featured;
      const trendEl = document.getElementById("prodTrending");
      if (trendEl) trendEl.checked = !!prod.is_trending;

      const accordion = document.getElementById("additionalDetailsAccordion");
      if (accordion && (prod.tagline || prod.tags || prod.is_featured || prod.is_trending)) {
        accordion.open = true;
      }

      // Load existing images as compact previews (unchanged unless user edits them)
      imageState = [];
      if (Array.isArray(prod.images) && prod.images.length > 0) {
        prod.images.forEach(function(imgItem, idx) {
          const url = typeof imgItem === "string" ? imgItem : (imgItem.url || imgItem.image_url);
          if (url && String(url).trim()) {
            imageState.push({
              id: typeof imgItem === "object" && imgItem.id ? imgItem.id : "existing_" + idx,
              url: String(url).trim(),
              previewUrl: resolveAdminImageSrc(url),
              file: null,
              status: "uploaded",
              errorMsg: ""
            });
          }
        });
      } else if (prod.image) {
        imageState.push({
          id: "existing_0",
          url: String(prod.image).trim(),
          previewUrl: resolveAdminImageSrc(prod.image),
          file: null,
          status: "uploaded",
          errorMsg: ""
        });
      }

      imagesModified = false;
      updateStockBadge();
      renderImageGallery();

      const heading = document.getElementById("formPageTitle");
      if (heading) heading.textContent = `Edit Product — ${prod.name}`;
      if (submitBtn) submitBtn.textContent = "Update Product";
    }

    async function loadFormData() {
      await populateCategorySelect(document.getElementById("prodCategory"), false);

      if (isEditMode) {
        if (!editId) {
          setBanner("No product ID specified. Please choose a product from the catalog to edit.", true);
          if (submitBtn) submitBtn.disabled = true;
          if (saveDraftBtn) saveDraftBtn.disabled = true;
          return;
        }

        setBanner("Loading product details…", false);
        let fetched = null;

        if (window.AdminAPI && window.AdminAPI.getProductById) {
          try {
            const apiRes = await window.AdminAPI.getProductById(editId);
            if (apiRes && apiRes.success && apiRes.data) {
              fetched = normalizeProduct(apiRes.data);
            }
          } catch (e) {
            console.warn("Could not fetch product detail by ID:", e);
          }
        }

        // Fallback: check admin products list (includes inactive/draft)
        if (!fetched && window.AdminAPI && window.AdminAPI.getAdminProducts) {
          try {
            const listRes = await window.AdminAPI.getAdminProducts();
            if (listRes && listRes.success && Array.isArray(listRes.data)) {
              const hit = listRes.data.find(function(p) { return String(p.id) === String(editId); });
              if (hit) fetched = normalizeProduct(hit);
            }
          } catch (e) {}
        }

        if (!fetched) {
          const cached = products.find(function(p) { return String(p.id) === String(editId); });
          if (cached) fetched = normalizeProduct(cached);
        }

        if (!fetched) {
          setBanner(`Could not find product with ID "${editId}". It may have been removed.`, true);
          if (submitBtn) submitBtn.disabled = true;
          if (saveDraftBtn) saveDraftBtn.disabled = true;
          renderImageGallery();
          return;
        }

        existingProd = fetched;
        setBanner("", false);
        applyProductToForm(existingProd);
      } else {
        updateStockBadge();
        renderImageGallery();
      }
    }

    function setSubmittingState(busy, label) {
      isSubmitting = busy;
      if (submitBtn) {
        submitBtn.disabled = busy;
        if (busy && label) submitBtn.textContent = label;
        else submitBtn.textContent = isEditMode ? "Update Product" : "Save Product";
      }
      if (saveDraftBtn) saveDraftBtn.disabled = busy;
      if (resetBtn) resetBtn.disabled = busy;
    }

    async function handleSave(forcedStatus) {
      if (isSubmitting) return;

      const nameEl = document.getElementById("prodName");
      const skuEl = document.getElementById("prodSKU");
      const catEl = document.getElementById("prodCategory");
      const statusEl = document.getElementById("prodStatus");
      const priceEl = document.getElementById("prodPrice");
      const wasEl = document.getElementById("prodWasPrice");
      const stockEl = document.getElementById("prodStock");
      const descEl = document.getElementById("prodDescription");
      const weightEl = document.getElementById("prodWeight");
      const taglineEl = document.getElementById("prodTagline");
      const tagsEl = document.getElementById("prodTags");
      const featEl = document.getElementById("prodFeatured");
      const trendEl = document.getElementById("prodTrending");

      if (forcedStatus && statusEl) {
        statusEl.value = forcedStatus;
      }

      const name = nameEl.value.trim();
      const sku = skuEl.value.trim().toUpperCase();
      const category = catEl.value;
      const status = forcedStatus || statusEl.value;
      const price = parseFloat(priceEl.value);
      const was = wasEl.value !== "" ? parseFloat(wasEl.value) : null;
      const stock = parseInt(stockEl.value, 10);
      const description = descEl.value.trim();

      if (!name) {
        showNotice("Please enter a valid product name.", "error");
        nameEl.focus();
        return;
      }
      if (!sku) {
        showNotice("Please enter a valid SKU / product code.", "error");
        skuEl.focus();
        return;
      }
      if (isNaN(price) || price < 0) {
        showNotice("Please enter a valid selling price.", "error");
        priceEl.focus();
        return;
      }
      if (was !== null && (isNaN(was) || was < 0)) {
        showNotice("Regular price / MRP must be zero or positive.", "error");
        wasEl.focus();
        return;
      }
      if (isNaN(stock) || stock < 0) {
        showNotice("Please enter a valid stock quantity.", "error");
        stockEl.focus();
        return;
      }

      const stillUploading = imageState.some(function(img) { return img.status === "uploading"; });
      if (stillUploading) {
        showNotice("Please wait for image uploads to finish before saving.", "warning");
        return;
      }

      const failedUploads = imageState.some(function(img) { return img.status === "error"; });
      if (failedUploads) {
        showNotice("One or more images failed to upload. Please retry or remove them before saving.", "error");
        return;
      }

      const readyImages = imageState.filter(function(img) {
        return img.status === "uploaded" && img.url && !String(img.url).startsWith("blob:");
      });
      if (readyImages.length === 0) {
        showNotice("Please upload at least one product image from your device.", "error");
        if (uploadBtn) uploadBtn.focus();
        return;
      }

      const payload = buildProductPayload({
        name: name,
        sku: sku,
        category: category,
        status: status,
        price: price,
        was: was,
        stock: stock,
        weight: weightEl ? weightEl.value : 0.5,
        description: description,
        tagline: taglineEl ? taglineEl.value : "",
        tags: tagsEl ? tagsEl.value : "",
        is_featured: featEl ? featEl.checked : false,
        is_trending: trendEl ? trendEl.checked : false
      }, imageState, {
        isEdit: isEditMode && !!existingProd,
        imagesModified: imagesModified
      });

      setSubmittingState(true, isEditMode ? "Updating…" : "Saving…");

      try {
        if (isEditMode) {
          if (!existingProd || !existingProd.id) {
            throw new Error("Missing product ID for update.");
          }
          if (!window.AdminAPI || !window.AdminAPI.updateProduct) {
            throw new Error("Admin update API is unavailable.");
          }

          const res = await window.AdminAPI.updateProduct(existingProd.id, payload);
          if (!res || !res.success) {
            throw new Error((res && res.error) ? String(res.error) : "Failed to update product.");
          }

          const updatedRecord = res.data ? normalizeProduct(res.data) : normalizeProduct(Object.assign({}, existingProd, payload));
          const existingIdx = products.findIndex(function(p) { return String(p.id) === String(existingProd.id); });
          if (existingIdx !== -1) products[existingIdx] = updatedRecord;
          else products.unshift(updatedRecord);
          saveProducts();

          showNotice("Product updated successfully!", "success");
        } else {
          if (!window.AdminAPI || !window.AdminAPI.createProduct) {
            throw new Error("Admin create API is unavailable.");
          }

          const res = await window.AdminAPI.createProduct(payload);
          if (!res || !res.success) {
            throw new Error((res && res.error) ? String(res.error) : "Failed to create product.");
          }

          const createdRecord = res.data ? normalizeProduct(res.data) : normalizeProduct(payload);
          products.unshift(createdRecord);
          saveProducts();

          showNotice(status === "Draft" ? "Product saved as draft!" : "New product added to catalog!", "success");
        }

        setTimeout(function() {
          window.location.href = "products.html";
        }, 550);
      } catch (err) {
        console.error("Product save error:", err);
        showNotice((err && err.message) ? err.message : "Could not save product. Please try again.", "error");
        setSubmittingState(false);
      }
    }

    // Bind events
    if (stockInput) {
      stockInput.addEventListener("input", updateStockBadge);
    }

    if (uploadBtn && fileInput) {
      uploadBtn.addEventListener("click", function() {
        fileInput.value = "";
        fileInput.click();
      });
    }

    if (fileInput) {
      fileInput.addEventListener("change", async function() {
        await handleSelectedFiles(fileInput.files, null);
        fileInput.value = "";
      });
    }

    if (replaceInput) {
      replaceInput.addEventListener("change", async function() {
        if (replaceTargetIndex !== null && replaceInput.files && replaceInput.files[0]) {
          await handleSelectedFiles(replaceInput.files, replaceTargetIndex);
        }
        replaceTargetIndex = null;
        replaceInput.value = "";
      });
    }

    if (imageListEl) {
      imageListEl.addEventListener("click", async function(e) {
        const actBtn = e.target.closest("[data-action]");
        if (!actBtn) return;
        const action = actBtn.dataset.action;
        const idx = parseInt(actBtn.dataset.idx, 10);
        if (isNaN(idx) || !imageState[idx]) return;

        if (action === "remove") {
          const removed = imageState.splice(idx, 1)[0];
          if (removed && removed.previewUrl && removed.previewUrl.startsWith("blob:")) {
            try { URL.revokeObjectURL(removed.previewUrl); } catch (err) {}
          }
          imagesModified = true;
          renderImageGallery();
          showNotice("Image removed.", "info");
        } else if (action === "primary") {
          const picked = imageState.splice(idx, 1)[0];
          imageState.unshift(picked);
          imagesModified = true;
          renderImageGallery();
          showNotice("Primary cover image updated.", "info");
        } else if (action === "replace" && replaceInput) {
          replaceTargetIndex = idx;
          replaceInput.value = "";
          replaceInput.click();
        } else if (action === "retry") {
          await uploadSingleItem(imageState[idx]);
        }
      });
    }

    if (dropZone) {
      dropZone.addEventListener("dragover", function(e) {
        e.preventDefault();
        dropZone.classList.add("drag-over");
      });
      dropZone.addEventListener("dragleave", function() {
        dropZone.classList.remove("drag-over");
      });
      dropZone.addEventListener("drop", async function(e) {
        e.preventDefault();
        dropZone.classList.remove("drag-over");
        if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          await handleSelectedFiles(e.dataTransfer.files, null);
        }
      });
    }

    if (saveDraftBtn) {
      saveDraftBtn.addEventListener("click", function() {
        handleSave("Draft");
      });
    }

    if (resetBtn) {
      resetBtn.addEventListener("click", function() {
        form.reset();
        imageState.forEach(function(item) {
          if (item.previewUrl && item.previewUrl.startsWith("blob:")) {
            try { URL.revokeObjectURL(item.previewUrl); } catch (e) {}
          }
        });
        imageState = [];
        imagesModified = false;
        updateStockBadge();
        renderImageGallery();
        showNotice("Form cleared.", "info");
      });
    }

    form.addEventListener("submit", function(e) {
      e.preventDefault();
      handleSave(null);
    });

    loadFormData();
  }

  /* ---------- Inventory Management Page ---------- */
  function renderInventoryPage() {
    const tableBody = document.getElementById("adminInventoryTableBody");
    const statTotalEl = document.getElementById("invStatTotal");
    const statInStockEl = document.getElementById("invStatInStock");
    const statLowStockEl = document.getElementById("invStatLowStock");
    const statOutStockEl = document.getElementById("invStatOutStock");
    const pendingBadge = document.getElementById("pendingStockBadge");

    if (!tableBody) return;

    const effectiveProducts = products.map(function(p) {
      const effectiveStock = pendingStockChanges.hasOwnProperty(p.id) ? pendingStockChanges[p.id] : p.stock;
      return { product: p, stock: effectiveStock };
    });

    const inStockCount = effectiveProducts.filter(function(item) { return item.stock > 4; }).length;
    const lowStockCount = effectiveProducts.filter(function(item) { return item.stock > 0 && item.stock <= 4; }).length;
    const outStockCount = effectiveProducts.filter(function(item) { return item.stock === 0; }).length;

    if (statTotalEl) statTotalEl.textContent = products.length;
    if (statInStockEl) statInStockEl.textContent = inStockCount;
    if (statLowStockEl) statLowStockEl.textContent = lowStockCount;
    if (statOutStockEl) statOutStockEl.textContent = outStockCount;

    const pendingCount = Object.keys(pendingStockChanges).length;
    if (pendingBadge) {
      if (pendingCount > 0) {
        pendingBadge.innerHTML = `<strong style="color:var(--admin-gold);">${pendingCount}</strong> product${pendingCount > 1 ? "s" : ""} modified (unsaved)`;
      } else {
        pendingBadge.textContent = "No unsaved changes";
      }
    }

    if (products.length === 0) {
      tableBody.innerHTML = `<tr><td colspan="5" style="text-align:center; padding:3em; color:var(--admin-ink-soft);">No inventory products found in database catalog.</td></tr>`;
      return;
    }

    tableBody.innerHTML = products.map(function(p) {
      const effectiveStock = pendingStockChanges.hasOwnProperty(p.id) ? pendingStockChanges[p.id] : p.stock;
      const isModified = pendingStockChanges.hasOwnProperty(p.id) && pendingStockChanges[p.id] !== p.stock;

      let statusClass = "success";
      let statusLabel = "In Stock";
      if (effectiveStock > 0 && effectiveStock <= 4) { statusClass = "pending"; statusLabel = "Low Stock"; }
      if (effectiveStock === 0) { statusClass = "alert"; statusLabel = "Out of Stock"; }

      const rowBg = isModified ? 'style="background-color: rgba(200, 155, 60, 0.08);"' : "";
      const modBadge = isModified ? `<span style="font-size:.74rem; color:var(--admin-gold); font-weight:600; margin-left:.5em;">(Modified)</span>` : "";

      const rawImg = p.image || (p.images && p.images.length > 0 ? (typeof p.images[0] === "string" ? p.images[0] : (p.images[0].image_url || p.images[0].url)) : "");
      const imgPath = resolveAdminImageSrc(rawImg);

      return `
        <tr data-id="${escapeHTML(p.id)}" ${rowBg}>
          <td style="font-weight:600; vertical-align:middle;">${escapeHTML(p.sku || ("PROD-" + p.id))}</td>
          <td style="vertical-align:middle;">
            <div style="display:flex; align-items:center; gap:0.8em;">
              <div style="width:36px; height:36px; border-radius:4px; overflow:hidden; background:var(--sand-deep); flex-shrink:0;">
                ${imgPath ? '<img src="' + escapeHTML(imgPath) + '" style="width:100%; height:100%; object-fit:cover;" onerror="this.style.display=\'none\';">' : ""}
              </div>
              <div>
                <strong style="font-size:.9rem;">${escapeHTML(p.name)}</strong>${modBadge}
                <p style="margin:0; font-size:.74rem; color:var(--admin-ink-soft);">ID: #${escapeHTML(p.id)}</p>
              </div>
            </div>
          </td>
          <td style="text-transform:capitalize; vertical-align:middle;">${escapeHTML(p.category)}</td>
          <td style="vertical-align:middle;"><span class="status-pill ${statusClass}">${statusLabel}</span></td>
          <td style="vertical-align:middle;">
            <div class="cart-qty-wrap" style="height:34px;">
              <button type="button" class="qty-btn" data-inv-adjust="${escapeHTML(p.id)}" data-delta="-1">–</button>
              <input type="number" class="qty-val-input" data-inv-input="${escapeHTML(p.id)}" value="${effectiveStock}" min="0" style="width:55px; text-align:center; border:1px solid var(--admin-border); border-radius:4px; font-weight:600; font-size:.88rem; color:var(--admin-ink); margin:0 .2em; background:var(--white);">
              <button type="button" class="qty-btn" data-inv-adjust="${escapeHTML(p.id)}" data-delta="1">+</button>
            </div>
          </td>
        </tr>
      `;
    }).join("");
  }

  function initInventoryPage() {
    renderInventoryPage();

    const tableBody = document.getElementById("adminInventoryTableBody");
    if (tableBody) {
      tableBody.addEventListener("click", function(e) {
        const adjustBtn = e.target.closest("[data-inv-adjust]");
        if (adjustBtn) {
          const id = adjustBtn.dataset.invAdjust;
          const delta = parseInt(adjustBtn.dataset.delta, 10);
          const prod = products.find(function(p) { return String(p.id) === String(id); });
          if (prod) {
            const currentVal = pendingStockChanges.hasOwnProperty(id) ? pendingStockChanges[id] : prod.stock;
            const newVal = Math.max(0, currentVal + delta);
            if (newVal === prod.stock) delete pendingStockChanges[id];
            else pendingStockChanges[id] = newVal;
            renderInventoryPage();
          }
        }
      });

      tableBody.addEventListener("input", function(e) {
        const inputEl = e.target.closest("[data-inv-input]");
        if (inputEl) {
          const id = inputEl.dataset.invInput;
          const prod = products.find(function(p) { return String(p.id) === String(id); });
          if (prod) {
            let val = parseInt(inputEl.value, 10);
            if (isNaN(val) || val < 0) val = 0;
            if (val === prod.stock) delete pendingStockChanges[id];
            else pendingStockChanges[id] = val;
            renderInventoryPage();
          }
        }
      });
    }

    const saveBtn = document.getElementById("btnSaveInventoryChanges");
    if (saveBtn) {
      saveBtn.addEventListener("click", async function() {
        const modifiedIds = Object.keys(pendingStockChanges);
        if (modifiedIds.length === 0) {
          showNotice("No stock changes to save.", "info");
          return;
        }

        const updates = modifiedIds.map(function(id) {
          return { id: parseInt(id, 10), stock_quantity: pendingStockChanges[id] };
        });

        try {
          let res;
          if (window.AdminAPI && window.AdminAPI.updateBatchStock) {
            res = await window.AdminAPI.updateBatchStock(updates);
          } else {
            let count = 0;
            for (let i = 0; i < updates.length; i++) {
              const u = updates[i];
              if (window.AdminAPI && window.AdminAPI.updateStock) {
                await window.AdminAPI.updateStock(u.id, u.stock_quantity);
                count++;
              }
            }
            res = { success: true, count: count };
          }

          if (res && res.success) {
            const updatedCount = updates.length;
            pendingStockChanges = {};
            await loadProductsFromAPI();
            showNotice(`Successfully saved stock changes for ${updatedCount} product${updatedCount > 1 ? "s" : ""}!`, "success");
          } else {
            throw new Error(res ? res.message : "Stock update failed");
          }
        } catch (err) {
          console.error("Error saving inventory changes:", err);
          showNotice("Failed to save stock changes. Please try again.", "error");
        }
      });
    }
  }

  document.addEventListener("DOMContentLoaded", function() {
    initSidebarToggleFallback();

    const categorySelect = document.getElementById("adminProdCategoryFilter");
    if (categorySelect) populateCategorySelect(categorySelect, true);

    loadProductsFromAPI();
    renderProductsCatalog();
    initProductFormHandler();
    initInventoryPage();

    const statusSelect = document.getElementById("adminProdStatusFilter");
    const sortSelect = document.getElementById("adminProdSortSelect");

    if (categorySelect) categorySelect.addEventListener("change", renderProductsCatalog);
    if (statusSelect) statusSelect.addEventListener("change", renderProductsCatalog);
    if (sortSelect) sortSelect.addEventListener("change", renderProductsCatalog);

    const tableBody = document.getElementById("adminProductsTableBody");
    if (tableBody) {
      tableBody.addEventListener("click", function(e) {
        const viewBtn = e.target.closest("[data-view]");
        const deleteBtn = e.target.closest("[data-delete]");

        if (viewBtn) {
          const prod = products.find(function(p) { return String(p.id) === String(viewBtn.dataset.view); });
          if (prod && window.Modal) {
            const modalTitle = document.getElementById("viewModalTitle");
            const modalBody = document.getElementById("viewModalBody");
            if (modalTitle) modalTitle.textContent = prod.name;
            if (modalBody) {
              const allImages = prod.images && Array.isArray(prod.images) && prod.images.length > 0
                ? prod.images.map(function(img) { return typeof img === "string" ? img : (img.url || img.image_url); })
                : (prod.image ? [prod.image] : []);

              const imageGalleryHTML = allImages.map(function(src, i) {
                const formattedSrc = resolveAdminImageSrc(src);
                return `
                  <div style="display:flex; align-items:center; gap:.8em; background:var(--admin-bg); padding:.6em; border-radius:var(--radius-sm); border:1px solid var(--admin-border);">
                    <img src="${escapeHTML(formattedSrc)}" style="width:48px; height:60px; object-fit:cover; border-radius:4px;" alt="Image ${i + 1}">
                    <div style="min-width:0; flex:1;">
                      <span style="font-size:.76rem; font-weight:600; color:var(--admin-ink);">Image ${i + 1} ${i === 0 ? "(Primary)" : ""}</span>
                      <p style="margin:0; font-size:.72rem; color:var(--admin-ink-soft); word-break:break-all;">${escapeHTML(src)}</p>
                    </div>
                  </div>
                `;
              }).join("");

              modalBody.innerHTML = `
                <p><strong>SKU:</strong> ${escapeHTML(prod.sku || "")}</p>
                <p><strong>Category:</strong> <span style="text-transform:capitalize;">${escapeHTML(prod.category || "")}</span></p>
                <p><strong>Price:</strong> ${window.Formatters ? window.Formatters.formatINR(prod.price) : ("₹" + prod.price)} ${prod.was ? `<span style="text-decoration:line-through; color:var(--admin-ink-soft); margin-left:.4em;">${window.Formatters ? window.Formatters.formatINR(prod.was) : ("₹" + prod.was)}</span>` : ""}</p>
                <p><strong>Stock Level:</strong> ${prod.stock} units</p>
                <p><strong>Weight:</strong> ${prod.weight !== undefined ? prod.weight : 0.5} kg</p>
                <p><strong>Status:</strong> ${escapeHTML(prod.status || "Active")}</p>
                <p><strong>Description:</strong> ${escapeHTML(prod.description || "")}</p>
                <div style="margin-top:1em;">
                  <strong>Product Images (${allImages.length}):</strong>
                  <div style="display:flex; flex-direction:column; gap:.5em; margin-top:.5em;">
                    ${imageGalleryHTML || '<p style="font-size:.8rem; color:var(--admin-ink-soft);">No images attached.</p>'}
                  </div>
                </div>
              `;
            }
            window.Modal.open("adminProductViewModal");
          }
        }

        if (deleteBtn) {
          pendingDeleteId = deleteBtn.dataset.delete;
          if (window.Modal) window.Modal.open("adminConfirmModal");
        }
      });
    }

    const confirmActionBtn = document.getElementById("adminConfirmModalActionBtn");
    if (confirmActionBtn) {
      confirmActionBtn.addEventListener("click", async function() {
        if (pendingDeleteId) {
          if (window.AdminAPI && window.AdminAPI.deleteProduct) {
            await window.AdminAPI.deleteProduct(pendingDeleteId);
          }
          products = products.filter(function(p) { return String(p.id) !== String(pendingDeleteId); });
          adminSelectedIds.delete(String(pendingDeleteId));
          saveProducts();
          renderProductsCatalog();
          if (window.Modal) window.Modal.close("adminConfirmModal");
          showNotice("Product deactivated from catalog.", "success");
          pendingDeleteId = null;
        }
      });
    }

    // Authorized Admin Bulk Actions Handlers
    const adminTableBody = document.getElementById("adminProductsTableBody");
    if (adminTableBody) {
      adminTableBody.addEventListener("change", function(e) {
        const cb = e.target.closest("[data-admin-select]");
        if (!cb) return;
        const id = String(cb.dataset.adminSelect);
        if (cb.checked) adminSelectedIds.add(id);
        else adminSelectedIds.delete(id);
        updateAdminBulkBar();
      });
    }

    const selectAllCb = document.getElementById("adminSelectAllProducts");
    if (selectAllCb) {
      selectAllCb.addEventListener("change", function() {
        if (selectAllCb.checked) products.forEach(function(p) { adminSelectedIds.add(String(p.id)); });
        else adminSelectedIds.clear();
        renderProductsCatalog();
      });
    }

    const bulkClearBtn = document.getElementById("adminBulkClearBtn");
    if (bulkClearBtn) {
      bulkClearBtn.addEventListener("click", function() {
        adminSelectedIds.clear();
        renderProductsCatalog();
      });
    }

    const bulkStatusBtn = document.getElementById("adminBulkApplyStatusBtn");
    if (bulkStatusBtn) {
      bulkStatusBtn.addEventListener("click", async function() {
        const sel = document.getElementById("adminBulkStatusSelect");
        const nextStatus = sel ? sel.value : "";
        if (!nextStatus) {
          showNotice("Choose a status first.", "warning");
          return;
        }
        const ids = Array.from(adminSelectedIds);
        if (!ids.length) return;
        bulkStatusBtn.disabled = true;
        let okCount = 0;
        let failCount = 0;
        for (const id of ids) {
          const prod = products.find(function(p) { return String(p.id) === id; });
          if (!prod) { failCount++; continue; }
          try {
            if (window.AdminAPI && window.AdminAPI.updateProduct) {
              const res = await window.AdminAPI.updateProduct(id, {
                is_active: nextStatus !== "Draft" && nextStatus !== "Inactive",
                status: nextStatus
              });
              if (!res || !res.success) { failCount++; continue; }
            }
            prod.status = nextStatus;
            okCount++;
          } catch (err) {
            failCount++;
          }
        }
        saveProducts();
        adminSelectedIds.clear();
        renderProductsCatalog();
        bulkStatusBtn.disabled = false;
        showNotice(
          failCount > 0
            ? `Updated ${okCount} product(s); ${failCount} failed.`
            : `Updated ${okCount} product(s) to ${nextStatus}.`,
          failCount > 0 ? "warning" : "success"
        );
      });
    }

    const bulkDeleteBtn = document.getElementById("adminBulkDeleteBtn");
    if (bulkDeleteBtn) {
      bulkDeleteBtn.addEventListener("click", async function() {
        const ids = Array.from(adminSelectedIds);
        if (!ids.length) return;
        if (!window.confirm(`Permanently deactivate ${ids.length} selected product(s)?`)) return;
        bulkDeleteBtn.disabled = true;
        let okCount = 0;
        let failCount = 0;
        for (const id of ids) {
          try {
            if (window.AdminAPI && window.AdminAPI.deleteProduct) {
              const res = await window.AdminAPI.deleteProduct(id);
              if (!res || !res.success) { failCount++; continue; }
            }
            products = products.filter(function(p) { return String(p.id) !== id; });
            adminSelectedIds.delete(id);
            okCount++;
          } catch (err) {
            failCount++;
          }
        }
        saveProducts();
        renderProductsCatalog();
        bulkDeleteBtn.disabled = false;
        showNotice(
          failCount > 0
            ? `Deactivated ${okCount} product(s); ${failCount} failed.`
            : `Deactivated ${okCount} product(s).`,
          failCount > 0 ? "warning" : "info"
        );
      });
    }
  });
})();
