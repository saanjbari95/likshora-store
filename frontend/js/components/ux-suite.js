/* =========================================================
   LIKSHORA — Global UX Enhancement Suite
   Command Palette (Ctrl/Cmd+K), Onboarding Tour, Tooltips,
   Autosave Helper, Button Feedback, Scroll Restoration,
   Offline Indicator & Skip Link
   ========================================================= */

(function () {
  if (window.__LK_UX_LOADED) return;
  window.__LK_UX_LOADED = true;

  const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent || "");
  const modKeyLabel = isMac ? "⌘K" : "Ctrl+K";

  function resolvePath(relFromRoot) {
    const p = (window.location.pathname || "").replace(/\\/g, "/");
    if (p.includes("/pages/customer/") || p.includes("/pages/profile/") || p.includes("/pages/auth/")) {
      return "../../" + relFromRoot;
    }
    if (p.includes("/admin/pages/")) {
      return "../../" + relFromRoot;
    }
    if (p.includes("/admin/")) {
      return "../" + relFromRoot;
    }
    return relFromRoot;
  }

  function escapeHTML(str) {
    if (window.Formatters && window.Formatters.escapeHTML) return window.Formatters.escapeHTML(str);
    return String(str ?? "").replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  /* =========================================================
     1. INSTANT BUTTON FEEDBACK HELPER
     ========================================================= */
  window.ButtonFeedback = {
    setState: function (btn, state, tempText) {
      if (!btn) return;
      if (!btn.dataset.lkOrigText) btn.dataset.lkOrigText = btn.textContent;
      btn.classList.remove("is-loading", "is-success", "is-error");
      if (state === "loading") {
        btn.disabled = true;
        btn.classList.add("is-loading");
        btn.setAttribute("aria-busy", "true");
      } else if (state === "success") {
        btn.disabled = false;
        btn.classList.add("is-success");
        btn.setAttribute("aria-busy", "false");
        if (tempText) btn.textContent = tempText;
        setTimeout(function () {
          btn.classList.remove("is-success");
          if (btn.dataset.lkOrigText) btn.textContent = btn.dataset.lkOrigText;
        }, 1600);
      } else if (state === "error") {
        btn.disabled = false;
        btn.classList.add("is-error");
        btn.setAttribute("aria-busy", "false");
        if (tempText) btn.textContent = tempText;
        setTimeout(function () {
          btn.classList.remove("is-error");
          if (btn.dataset.lkOrigText) btn.textContent = btn.dataset.lkOrigText;
        }, 2000);
      } else {
        btn.disabled = false;
        btn.setAttribute("aria-busy", "false");
        if (tempText) btn.textContent = tempText;
        else if (btn.dataset.lkOrigText) btn.textContent = btn.dataset.lkOrigText;
      }
    }
  };

  /* =========================================================
     2. AUTOSAVE DRAFT MANAGER
     ========================================================= */
  window.Autosave = {
    attach: function (formEl, options) {
      if (!formEl) return null;
      const opts = Object.assign({
        key: "lk_draft_" + (window.location.pathname + "_" + (formEl.id || "form")).replace(/[^a-zA-Z0-9_-]/g, "_"),
        debounceMs: 600,
        excludeTypes: ["password", "file", "submit", "button", "reset"],
        onRemoteSave: null
      }, options || {});

      let statusEl = formEl.querySelector(".lk-autosave-status");
      if (!statusEl) {
        statusEl = document.createElement("div");
        statusEl.className = "lk-autosave-status hidden";
        statusEl.setAttribute("role", "status");
        statusEl.setAttribute("aria-live", "polite");
        formEl.appendChild(statusEl);
      }

      let isSaving = false;
      let pendingSave = false;
      let timer = null;

      function setStatus(state, message) {
        if (!state) {
          statusEl.classList.add("hidden");
          return;
        }
        statusEl.classList.remove("hidden");
        statusEl.setAttribute("data-state", state);
        statusEl.textContent = message;
      }

      function serializeForm() {
        const data = {};
        const fields = formEl.querySelectorAll("input, select, textarea");
        fields.forEach(function (el) {
          const type = (el.type || "").toLowerCase();
          if (opts.excludeTypes.includes(type)) return;
          const fieldKey = el.id || el.name;
          if (!fieldKey) return;
          if (type === "checkbox") data[fieldKey] = el.checked;
          else if (type === "radio") { if (el.checked) data[fieldKey] = el.value; }
          else data[fieldKey] = el.value;
        });
        return data;
      }

      function restoreDraft() {
        try {
          const raw = localStorage.getItem(opts.key);
          if (!raw) return false;
          const draft = JSON.parse(raw);
          if (!draft || !draft.data || typeof draft.data !== "object") return false;
          let restoredCount = 0;
          Object.keys(draft.data).forEach(function (fieldKey) {
            const el = formEl.querySelector("#" + CSS.escape(fieldKey)) || formEl.querySelector('[name="' + fieldKey + '"]');
            if (!el) return;
            const type = (el.type || "").toLowerCase();
            if (opts.excludeTypes.includes(type)) return;
            if (type === "checkbox") el.checked = Boolean(draft.data[fieldKey]);
            else if (type === "radio") {
              const target = formEl.querySelector('[name="' + fieldKey + '"][value="' + draft.data[fieldKey] + '"]');
              if (target) target.checked = true;
            } else if (!el.value && draft.data[fieldKey]) {
              el.value = draft.data[fieldKey];
              restoredCount++;
            }
          });
          if (restoredCount > 0) {
            const when = window.Formatters && window.Formatters.formatDateTime ? window.Formatters.formatDateTime(draft.savedAt) : "recently";
            statusEl.classList.remove("hidden");
            statusEl.setAttribute("data-state", "recovered");
            statusEl.innerHTML = 'Draft restored (' + escapeHTML(when) + ') <button type="button" class="link-btn" style="margin-left:8px;color:inherit;" data-lk-discard-draft="1">Discard</button>';
            const discardBtn = statusEl.querySelector("[data-lk-discard-draft]");
            if (discardBtn) {
              discardBtn.addEventListener("click", function () {
                clearDraft();
                formEl.reset();
                setStatus("", "");
              });
            }
            return true;
          }
        } catch (e) {
          console.warn("[Autosave] Restore failed:", e);
        }
        return false;
      }

      async function performSave() {
        if (isSaving) {
          pendingSave = true;
          return;
        }
        isSaving = true;
        setStatus("saving", "Saving draft…");
        const snapshot = serializeForm();
        try {
          localStorage.setItem(opts.key, JSON.stringify({ data: snapshot, savedAt: new Date().toISOString() }));
          if (typeof opts.onRemoteSave === "function") {
            if (typeof navigator !== "undefined" && navigator.onLine === false) {
              setStatus("error", "Offline — draft saved locally");
              return;
            }
            await opts.onRemoteSave(snapshot);
          }
          setStatus("saved", "Saved ✓");
        } catch (err) {
          console.error("[Autosave] Save error:", err);
          setStatus("error", "Save failed — will retry");
        } finally {
          isSaving = false;
          if (pendingSave) {
            pendingSave = false;
            performSave();
          }
        }
      }

      function scheduleSave() {
        clearTimeout(timer);
        timer = setTimeout(performSave, opts.debounceMs);
      }

      function clearDraft() {
        clearTimeout(timer);
        try { localStorage.removeItem(opts.key); } catch (e) {}
        setStatus("", "");
      }

      formEl.addEventListener("input", scheduleSave);
      formEl.addEventListener("change", scheduleSave);
      restoreDraft();

      return { saveNow: performSave, clear: clearDraft, restore: restoreDraft };
    }
  };

  /* =========================================================
     3. GLOBAL COMMAND PALETTE (Ctrl+K / Cmd+K)
     ========================================================= */
  const RECENT_KEY = "lk_cmd_recent";

  function getRecentCommands() {
    try {
      const list = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
      return Array.isArray(list) ? list.slice(0, 4) : [];
    } catch (e) { return []; }
  }

  function recordRecentCommand(id) {
    try {
      const next = [id].concat(getRecentCommands().filter(function (x) { return x !== id; })).slice(0, 4);
      localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    } catch (e) {}
  }

  function getCatalogProductsForCmd() {
    try {
      const stored = JSON.parse(localStorage.getItem("rv_products") || "[]");
      if (Array.isArray(stored) && stored.length > 0) return stored;
    } catch (e) {}
    return (window.RV_CONFIG && Array.isArray(window.RV_CONFIG.DEFAULT_PRODUCTS)) ? window.RV_CONFIG.DEFAULT_PRODUCTS : [];
  }

  const CMD_ICONS = {
    home: '<svg viewBox="0 0 24 24"><path d="M3 10.5 12 3l9 7.5"></path><path d="M5 9.5V20h14V9.5"></path></svg>',
    shop: '<svg viewBox="0 0 24 24"><path d="M6 8h12l-1 12H7L6 8Z"></path><path d="M9 8V6a3 3 0 0 1 6 0v2"></path></svg>',
    grid: '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="6.5" height="6.5" rx="0.5"></rect><rect x="13.5" y="4" width="6.5" height="6.5" rx="0.5"></rect><rect x="4" y="13.5" width="6.5" height="6.5" rx="0.5"></rect><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="0.5"></rect></svg>',
    search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"></circle><line x1="20" y1="20" x2="15.8" y2="15.8"></line></svg>',
    heart: '<svg viewBox="0 0 24 24"><path d="M12 20.5s-7.2-4.4-9.5-8.8C.7 8 2.2 4.8 5.6 4.4c2-.2 3.8.8 6.4 3.4 2.6-2.6 4.4-3.6 6.4-3.4 3.4.4 4.9 3.6 3.1 7.3C19.2 16.1 12 20.5 12 20.5Z"></path></svg>',
    bag: '<svg viewBox="0 0 24 24"><path d="M5 8h14l-1.2 12H6.2L5 8Z"></path><path d="M9 8a3 3 0 0 1 6 0"></path></svg>',
    box: '<svg viewBox="0 0 24 24"><path d="M21 8.5 12 4 3 8.5v7L12 20l9-4.5v-7Z"></path><path d="M3 8.5 12 13l9-4.5"></path><path d="M12 13v7"></path></svg>',
    track: '<svg viewBox="0 0 24 24"><rect x="2.5" y="6.5" width="12.5" height="9.5" rx="0.5"></rect><path d="M15 9.5h3.5l3 3.2V16H15"></path><circle cx="7" cy="17.5" r="1.8"></circle><circle cx="17.5" cy="17.5" r="1.8"></circle></svg>',
    user: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8.2" r="3.6"></circle><path d="M4.8 19.8c1.3-3.4 4.1-5.2 7.2-5.2s5.9 1.8 7.2 5.2"></path></svg>',
    mail: '<svg viewBox="0 0 24 24"><rect x="3" y="5.5" width="18" height="13" rx="1"></rect><path d="m3.5 6.5 8.5 6.5 8.5-6.5"></path></svg>',
    diamond: '<svg viewBox="0 0 24 24"><path d="M12 3.5 20.5 12 12 20.5 3.5 12 12 3.5Z"></path></svg>',
    ruler: '<svg viewBox="0 0 24 24"><path d="m4 15 11-11 5 5-11 11-5-5Z"></path><path d="m11 8 2 2"></path><path d="m8 11 2 2"></path><path d="m14 5 2 2"></path></svg>',
    compass: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"></circle><polygon points="10.3,10.3 15.8,8.2 13.7,13.7 8.2,15.8"></polygon></svg>',
    sliders: '<svg viewBox="0 0 24 24"><line x1="4" y1="7" x2="20" y2="7"></line><line x1="4" y1="12" x2="20" y2="12"></line><line x1="4" y1="17" x2="20" y2="17"></line><circle cx="9" cy="7" r="1.8" fill="#F5EFE6"></circle><circle cx="15" cy="12" r="1.8" fill="#F5EFE6"></circle><circle cx="10" cy="17" r="1.8" fill="#F5EFE6"></circle></svg>',
    chart: '<svg viewBox="0 0 24 24"><line x1="4" y1="19" x2="20" y2="19"></line><rect x="6" y="11" width="2.8" height="8"></rect><rect x="10.6" y="7" width="2.8" height="12"></rect><rect x="15.2" y="13" width="2.8" height="6"></rect></svg>',
    receipt: '<svg viewBox="0 0 24 24"><path d="M6 3.5h12v17l-2.5-1.5L13 20.5 11 19l-2.5 1.5L6 19V3.5Z"></path><line x1="9" y1="8.5" x2="15" y2="8.5"></line><line x1="9" y1="12.5" x2="15" y2="12.5"></line></svg>'
  };

  function resolveCmdThumb(rawImg) {
    if (!rawImg) return "";
    let src = String(rawImg).trim();
    if (src.startsWith("http://") || src.startsWith("https://") || src.startsWith("data:") || src.startsWith("blob:")) {
      return src;
    }
    const clean = src.replace(/\\/g, "/").replace(/^(\.\.\/|\.\/|\/)+/, "");
    return resolvePath(clean);
  }

  function buildCommandItems() {
    const isAdmin = (window.location.pathname || "").includes("/admin/");
    const baseItems = [
      { id: "nav-home", group: "Pages", icon: CMD_ICONS.home, title: "Home", sub: "Go to storefront homepage", shortcut: "G H", action: function () { window.location.href = resolvePath("index.html"); } },
      { id: "nav-shop", group: "Pages", icon: CMD_ICONS.shop, title: "Shop All Products", sub: "Browse kurtis with filters & sorting", shortcut: "G P", action: function () { window.location.href = resolvePath("pages/customer/products.html"); } },
      { id: "nav-cats", group: "Pages", icon: CMD_ICONS.grid, title: "Collections & Categories", sub: "Explore Neer, Noor, Preet & Reet", action: function () { window.location.href = resolvePath("pages/customer/categories.html"); } },
      { id: "nav-search", group: "Pages", icon: CMD_ICONS.search, title: "Advanced Search", sub: "Filter by price, size & availability", shortcut: "/", action: function () { window.location.href = resolvePath("pages/customer/search.html"); } },
      { id: "nav-wishlist", group: "Pages", icon: CMD_ICONS.heart, title: "Wishlist", sub: "View saved items & bulk actions", action: function () { window.location.href = resolvePath("pages/customer/wishlist.html"); } },
      { id: "nav-cart", group: "Pages", icon: CMD_ICONS.bag, title: "Shopping Bag", sub: "View cart & apply coupon", action: function () { window.location.href = resolvePath("pages/customer/cart.html"); } },
      { id: "nav-orders", group: "Pages", icon: CMD_ICONS.box, title: "My Orders", sub: "Order history & invoices", action: function () { window.location.href = resolvePath("pages/profile/orders.html"); } },
      { id: "nav-track", group: "Pages", icon: CMD_ICONS.track, title: "Track Order", sub: "Live shipment tracking", action: function () { window.location.href = resolvePath("pages/customer/order-tracking.html"); } },
      { id: "nav-profile", group: "Pages", icon: CMD_ICONS.user, title: "Account & Profile", sub: "Personal info, addresses & reviews", action: function () { window.location.href = resolvePath("pages/profile/profile.html"); } },
      { id: "nav-contact", group: "Pages", icon: CMD_ICONS.mail, title: "Contact Support", sub: "Email, WhatsApp & studio address", action: function () { window.location.href = resolvePath("pages/customer/contact.html"); } },

      { id: "col-neer", group: "Collections", icon: CMD_ICONS.diamond, title: "Collection: Neer (Dailywear)", sub: "Filter products in Neer", action: function () { window.location.href = resolvePath("pages/customer/products.html?category=neer"); } },
      { id: "col-noor", group: "Collections", icon: CMD_ICONS.diamond, title: "Collection: Noor (Simple Fit)", sub: "Filter products in Noor", action: function () { window.location.href = resolvePath("pages/customer/products.html?category=noor"); } },
      { id: "col-preet", group: "Collections", icon: CMD_ICONS.diamond, title: "Collection: Preet (Corset Fit)", sub: "Filter products in Preet", action: function () { window.location.href = resolvePath("pages/customer/products.html?category=preet"); } },
      { id: "col-reet", group: "Collections", icon: CMD_ICONS.diamond, title: "Collection: Reet (Heritage)", sub: "Filter products in Reet", action: function () { window.location.href = resolvePath("pages/customer/products.html?category=reet"); } },

      { id: "act-size-guide", group: "Actions", icon: CMD_ICONS.ruler, title: "Open Size Guide", sub: "Check kurti measurements in inches", action: function () { if (window.Modal && window.Modal.openSizeGuide) window.Modal.openSizeGuide(); } },
      { id: "act-tour", group: "Actions", icon: CMD_ICONS.compass, title: "Restart Product Discovery Tour", sub: "Replay the interactive onboarding guide", action: function () { if (window.LikshoraOnboarding) window.LikshoraOnboarding.start(true); } },
      { id: "act-clear-filters", group: "Actions", icon: CMD_ICONS.sliders, title: "View All In-Stock Under ₹850", sub: "Quick filtered deep link", action: function () { window.location.href = resolvePath("pages/customer/products.html?maxPrice=850&availability=in-stock"); } }
    ];

    if (isAdmin) {
      baseItems.unshift(
        { id: "adm-dash", group: "Admin", icon: CMD_ICONS.chart, title: "Admin Dashboard", sub: "Overview & metrics", action: function () { window.location.href = resolvePath("admin/pages/dashboard.html"); } },
        { id: "adm-prod", group: "Admin", icon: CMD_ICONS.shop, title: "Admin Products", sub: "Manage catalog & bulk actions", action: function () { window.location.href = resolvePath("admin/pages/products.html"); } },
        { id: "adm-inv", group: "Admin", icon: CMD_ICONS.box, title: "Admin Inventory", sub: "Stock quantities & alerts", action: function () { window.location.href = resolvePath("admin/pages/inventory.html"); } },
        { id: "adm-ord", group: "Admin", icon: CMD_ICONS.receipt, title: "Admin Orders", sub: "Fulfillment & shipments", action: function () { window.location.href = resolvePath("admin/pages/orders.html"); } }
      );
    }

    const products = getCatalogProductsForCmd().map(function (p) {
      const price = p.selling_price !== undefined ? p.selling_price : p.price;
      const rawImg = p.image_url || p.image || (p.images && p.images[0] ? (typeof p.images[0] === "string" ? p.images[0] : (p.images[0].image_url || p.images[0].url)) : "");
      const img = resolveCmdThumb(rawImg);
      return {
        id: "prod-" + p.id,
        group: "Products",
        thumb: img,
        title: p.name,
        sub: (window.Formatters ? window.Formatters.formatINR(price) : "₹" + price) + (p.category ? " · " + p.category : ""),
        keywords: (p.tags || "") + " " + (p.description || ""),
        action: function () { window.location.href = resolvePath("pages/customer/product-details.html?id=" + encodeURIComponent(p.id)); }
      };
    });

    return baseItems.concat(products);
  }

  let cmdOverlay = null;
  let cmdActiveIndex = 0;
  let cmdFiltered = [];
  let cmdLastFocus = null;

  function ensureCommandPalette() {
    if (cmdOverlay) return cmdOverlay;
    cmdOverlay = document.createElement("div");
    cmdOverlay.id = "lkCommandOverlay";
    cmdOverlay.className = "lk-cmd-overlay";
    cmdOverlay.setAttribute("role", "dialog");
    cmdOverlay.setAttribute("aria-modal", "true");
    cmdOverlay.setAttribute("aria-label", "Command Palette");
    cmdOverlay.innerHTML = `
      <div class="lk-cmd-dialog">
        <div class="lk-cmd-header">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"></circle><line x1="20" y1="20" x2="15.8" y2="15.8"></line></svg>
          <input type="text" class="lk-cmd-input" id="lkCmdInput" placeholder="Search collections, pieces, pages or actions…" autocomplete="off" aria-label="Search commands" role="combobox" aria-expanded="true" aria-controls="lkCmdList">
          <button type="button" class="lk-cmd-close" id="lkCmdClose" aria-label="Close search"><svg viewBox="0 0 24 24" aria-hidden="true"><line x1="6" y1="6" x2="18" y2="18"></line><line x1="18" y1="6" x2="6" y2="18"></line></svg></button>
        </div>
        <div class="lk-cmd-list" id="lkCmdList" role="listbox"></div>
        <div class="lk-cmd-footer">
          <span class="lk-cmd-brand">LIKSHORA</span>
        </div>
      </div>
    `;
    document.body.appendChild(cmdOverlay);

    const input = cmdOverlay.querySelector("#lkCmdInput");
    const closeBtn = cmdOverlay.querySelector("#lkCmdClose");
    if (closeBtn) {
      closeBtn.addEventListener("click", closeCommandPalette);
    }
    cmdOverlay.addEventListener("click", function (e) {
      if (e.target === cmdOverlay) closeCommandPalette();
    });
    input.addEventListener("input", function () {
      cmdActiveIndex = 0;
      renderCommandList(input.value);
    });
    input.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        if (cmdFiltered.length) {
          cmdActiveIndex = (cmdActiveIndex + 1) % cmdFiltered.length;
          updateActiveCmdItem();
        }
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        if (cmdFiltered.length) {
          cmdActiveIndex = (cmdActiveIndex - 1 + cmdFiltered.length) % cmdFiltered.length;
          updateActiveCmdItem();
        }
      } else if (e.key === "Enter") {
        e.preventDefault();
        const chosen = cmdFiltered[cmdActiveIndex];
        if (chosen) executeCmd(chosen);
      } else if (e.key === "Escape") {
        e.preventDefault();
        closeCommandPalette();
      }
    });
    return cmdOverlay;
  }

  function executeCmd(item) {
    recordRecentCommand(item.id);
    closeCommandPalette();
    if (typeof item.action === "function") item.action();
  }

  function updateActiveCmdItem() {
    const listEl = document.getElementById("lkCmdList");
    if (!listEl) return;
    const buttons = listEl.querySelectorAll(".lk-cmd-item");
    buttons.forEach(function (btn, idx) {
      const isAct = idx === cmdActiveIndex;
      btn.classList.toggle("active", isAct);
      btn.setAttribute("aria-selected", isAct ? "true" : "false");
      if (isAct && btn.scrollIntoView) btn.scrollIntoView({ block: "nearest" });
    });
  }

  function renderCommandList(rawQuery) {
    const listEl = document.getElementById("lkCmdList");
    if (!listEl) return;
    const q = (rawQuery || "").trim().toLowerCase();
    const allItems = buildCommandItems();
    let results;

    if (!q) {
      const recentIds = getRecentCommands();
      const recents = recentIds.map(function (rid) {
        const found = allItems.find(function (i) { return i.id === rid; });
        return found ? Object.assign({}, found, { group: "Recently Used" }) : null;
      }).filter(Boolean);
      results = recents.concat(allItems);
    } else {
      results = allItems.filter(function (item) {
        const hay = (item.title + " " + (item.sub || "") + " " + (item.group || "") + " " + (item.keywords || "")).toLowerCase();
        return hay.includes(q);
      });
    }

    cmdFiltered = results;
    if (!results.length) {
      listEl.innerHTML = '<div class="lk-cmd-empty"><strong>No matching results</strong>Try searching for a collection, kurti, or page.</div>';
      return;
    }

    let html = "";
    let lastGroup = "";
    results.forEach(function (item, idx) {
      if (item.group !== lastGroup) {
        lastGroup = item.group;
        html += `<div class="lk-cmd-group-label">${escapeHTML(lastGroup)}</div>`;
      }
      const visual = item.thumb
        ? `<img src="${escapeHTML(item.thumb)}" alt="" class="lk-cmd-thumb" loading="lazy" data-cmd-thumb-fallback="1">`
        : `<span class="lk-cmd-icon" aria-hidden="true">${item.icon || CMD_ICONS.diamond}</span>`;
      const shortcut = item.shortcut ? `<kbd class="lk-kbd">${escapeHTML(item.shortcut)}</kbd>` : "";
      html += `
        <button type="button" class="lk-cmd-item ${idx === cmdActiveIndex ? "active" : ""}" role="option" aria-selected="${idx === cmdActiveIndex ? "true" : "false"}" data-cmd-idx="${idx}">
          ${visual}
          <span class="lk-cmd-meta">
            <span class="lk-cmd-title">${escapeHTML(item.title)}</span>
            <span class="lk-cmd-sub">${escapeHTML(item.sub || "")}</span>
          </span>
          ${shortcut}
        </button>
      `;
    });
    listEl.innerHTML = html;

    // Graceful luxury monogram fallback if any product thumbnail fails to load
    listEl.querySelectorAll("img[data-cmd-thumb-fallback]").forEach(function (imgEl) {
      imgEl.addEventListener("error", function () {
        const fallback = document.createElement("span");
        fallback.className = "lk-cmd-icon";
        fallback.setAttribute("aria-hidden", "true");
        fallback.innerHTML = CMD_ICONS.shop;
        if (imgEl.parentNode) imgEl.parentNode.replaceChild(fallback, imgEl);
      }, { once: true });
    });

    listEl.querySelectorAll(".lk-cmd-item").forEach(function (btn) {
      btn.addEventListener("click", function () {
        const idx = parseInt(btn.dataset.cmdIdx, 10);
        if (cmdFiltered[idx]) executeCmd(cmdFiltered[idx]);
      });
      btn.addEventListener("mouseenter", function () {
        cmdActiveIndex = parseInt(btn.dataset.cmdIdx, 10);
        updateActiveCmdItem();
      });
    });
  }

  function openCommandPalette() {
    const ov = ensureCommandPalette();
    cmdLastFocus = document.activeElement;
    cmdActiveIndex = 0;
    ov.classList.add("open");
    const input = ov.querySelector("#lkCmdInput");
    input.value = "";
    renderCommandList("");
    setTimeout(function () { input.focus(); }, 20);
  }

  function closeCommandPalette() {
    if (!cmdOverlay) return;
    cmdOverlay.classList.remove("open");
    if (cmdLastFocus && typeof cmdLastFocus.focus === "function" && document.body.contains(cmdLastFocus)) {
      try { cmdLastFocus.focus(); } catch (e) {}
    }
  }

  window.CommandPalette = { open: openCommandPalette, close: closeCommandPalette };

  /* =========================================================
     4. CONTEXTUAL USER ONBOARDING TOUR
     ========================================================= */
  const ONBOARD_KEY = "lk_onboarding_done";
  const TOUR_STEPS = [
    {
      eyebrow: "Welcome to Likshora",
      title: "Effortless Indian elegance",
      body: "Take a quick 20-second tour to discover smart search, curated filters, wishlist management, and fast checkout.",
      selector: null
    },
    {
      eyebrow: "Step 1 of 4 · Search",
      title: "Instant search & Ctrl+K palette",
      body: "Click the search icon anytime — or press " + modKeyLabel + " — to jump straight to any kurti, collection, or order page.",
      selector: "#searchToggle"
    },
    {
      eyebrow: "Step 2 of 4 · Collections",
      title: "Filter by collection, price & size",
      body: "Explore our curated edits like Neer, Noor, Preet, and Reet. Shareable filter links let you save your exact view.",
      selector: "#mainNav"
    },
    {
      eyebrow: "Step 3 of 4 · Wishlist & Bag",
      title: "Save favorites & move in bulk",
      body: "Heart any piece to save it to your Wishlist. From there you can select multiple favorites to move to your bag together.",
      selector: "#wishToggle"
    },
    {
      eyebrow: "Step 4 of 4 · Account",
      title: "Track orders & saved drafts",
      body: "Sign in to manage addresses, track deliveries live, and pick up right where you left off with automatic form draft recovery.",
      selector: "#accountToggle"
    }
  ];

  let tourIdx = 0;
  let tourOverlay = null;
  let highlightedEl = null;

  function clearTourHighlight() {
    if (highlightedEl) {
      highlightedEl.classList.remove("lk-onboard-highlight");
      highlightedEl = null;
    }
  }

  function finishTour() {
    clearTourHighlight();
    if (tourOverlay) { tourOverlay.remove(); tourOverlay = null; }
    try { localStorage.setItem(ONBOARD_KEY, "true"); } catch (e) {}
  }

  function renderTourStep() {
    clearTourHighlight();
    const step = TOUR_STEPS[tourIdx];
    if (!step) return finishTour();

    if (step.selector) {
      const target = document.querySelector(step.selector);
      if (target && target.offsetParent !== null) {
        highlightedEl = target;
        target.classList.add("lk-onboard-highlight");
        try { target.scrollIntoView({ block: "center", behavior: "smooth" }); } catch (e) {}
      }
    }

    if (!tourOverlay) {
      tourOverlay = document.createElement("div");
      tourOverlay.className = "lk-onboard-overlay";
      tourOverlay.setAttribute("role", "dialog");
      tourOverlay.setAttribute("aria-modal", "true");
      tourOverlay.setAttribute("aria-label", "Welcome tour");
      document.body.appendChild(tourOverlay);
    }

    const dots = TOUR_STEPS.map(function (_, i) {
      return `<span class="lk-onboard-dot ${i <= tourIdx ? "active" : ""}"></span>`;
    }).join("");

    const isFirst = tourIdx === 0;
    const isLast = tourIdx === TOUR_STEPS.length - 1;

    tourOverlay.innerHTML = `
      <div class="lk-onboard-card">
        <div class="lk-onboard-progress" aria-hidden="true">${dots}</div>
        <p class="eyebrow">${escapeHTML(step.eyebrow)}</p>
        <h3>${escapeHTML(step.title)}</h3>
        <p>${escapeHTML(step.body)}</p>
        <div class="lk-onboard-actions">
          <button type="button" class="btn btn-outline" id="lkTourSkip" style="padding:0.55em 1em;font-size:0.76rem;">Skip Tour</button>
          <div style="display:flex;gap:0.5em;">
            ${!isFirst ? '<button type="button" class="btn btn-outline" id="lkTourPrev" style="padding:0.55em 1em;font-size:0.76rem;">Back</button>' : ""}
            <button type="button" class="btn btn-primary" id="lkTourNext" style="padding:0.55em 1.2em;font-size:0.76rem;">${isLast ? "Start Shopping" : "Next →"}</button>
          </div>
        </div>
      </div>
    `;

    tourOverlay.querySelector("#lkTourSkip").addEventListener("click", finishTour);
    const prevBtn = tourOverlay.querySelector("#lkTourPrev");
    if (prevBtn) prevBtn.addEventListener("click", function () { tourIdx = Math.max(0, tourIdx - 1); renderTourStep(); });
    tourOverlay.querySelector("#lkTourNext").addEventListener("click", function () {
      if (isLast) finishTour();
      else { tourIdx++; renderTourStep(); }
    });
  }

  window.LikshoraOnboarding = {
    start: function (force) {
      try {
        if (!force && localStorage.getItem(ONBOARD_KEY) === "true") return;
      } catch (e) {}
      tourIdx = 0;
      renderTourStep();
    },
    reset: function () {
      try { localStorage.removeItem(ONBOARD_KEY); } catch (e) {}
      this.start(true);
    }
  };

  /* =========================================================
     5. CONTEXTUAL TOOLTIPS (hover + focus + accessible)
     ========================================================= */
  let tooltipEl = null;

  function showTooltip(target) {
    const text = target.getAttribute("data-tooltip");
    if (!text) return;
    if (!tooltipEl) {
      tooltipEl = document.createElement("div");
      tooltipEl.className = "lk-tooltip-el";
      tooltipEl.id = "lkTooltipPortal";
      tooltipEl.setAttribute("role", "tooltip");
      document.body.appendChild(tooltipEl);
    }
    tooltipEl.textContent = text;
    target.setAttribute("aria-describedby", "lkTooltipPortal");
    tooltipEl.classList.add("visible");
    const rect = target.getBoundingClientRect();
    const tw = tooltipEl.offsetWidth || 160;
    const th = tooltipEl.offsetHeight || 28;
    let left = rect.left + rect.width / 2 - tw / 2;
    left = Math.max(8, Math.min(left, window.innerWidth - tw - 8));
    let top = rect.bottom + 8;
    if (top + th > window.innerHeight - 8) top = rect.top - th - 8;
    tooltipEl.style.left = left + "px";
    tooltipEl.style.top = Math.max(8, top) + "px";
  }

  function hideTooltip(target) {
    if (tooltipEl) tooltipEl.classList.remove("visible");
    if (target && target.getAttribute("aria-describedby") === "lkTooltipPortal") {
      target.removeAttribute("aria-describedby");
    }
  }

  function initTooltips() {
    const defaultTips = [
      ["#searchToggle", "Search products (" + modKeyLabel + ")"],
      ["#accountToggle", "Account, profile & orders"],
      ["#wishToggle", "Saved wishlist items"],
      ["#cartToggle", "Open shopping bag"],
      ["#menuToggle", "Open navigation menu"]
    ];
    defaultTips.forEach(function (pair) {
      const el = document.querySelector(pair[0]);
      if (el && !el.getAttribute("data-tooltip")) el.setAttribute("data-tooltip", pair[1]);
    });

    document.addEventListener("pointerenter", function (e) {
      if (e.pointerType === "touch") return;
      const t = e.target.closest && e.target.closest("[data-tooltip]");
      if (t) showTooltip(t);
    }, true);
    document.addEventListener("pointerleave", function (e) {
      const t = e.target.closest && e.target.closest("[data-tooltip]");
      if (t) hideTooltip(t);
    }, true);
    document.addEventListener("focusin", function (e) {
      const t = e.target.closest && e.target.closest("[data-tooltip]");
      if (t) showTooltip(t);
    });
    document.addEventListener("focusout", function (e) {
      const t = e.target.closest && e.target.closest("[data-tooltip]");
      if (t) hideTooltip(t);
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") hideTooltip(document.activeElement);
    });
  }

  /* =========================================================
     6. SCROLL POSITION RESTORATION
     ========================================================= */
  function initScrollRestoration() {
    const key = "lk_scroll_" + window.location.pathname + window.location.search;
    if ("scrollRestoration" in history) {
      try { history.scrollRestoration = "manual"; } catch (e) {}
    }

    function saveScroll() {
      try { sessionStorage.setItem(key, String(window.scrollY || window.pageYOffset || 0)); } catch (e) {}
    }

    window.addEventListener("pagehide", saveScroll);
    window.addEventListener("beforeunload", saveScroll);

    const navEntries = performance && performance.getEntriesByType ? performance.getEntriesByType("navigation") : [];
    const navType = navEntries && navEntries[0] ? navEntries[0].type : "";
    if (navType === "back_forward") {
      try {
        const savedY = parseInt(sessionStorage.getItem(key) || "0", 10);
        if (savedY > 0) {
          setTimeout(function () { window.scrollTo({ top: savedY, behavior: "auto" }); }, 120);
        }
      } catch (e) {}
    }
  }

  /* =========================================================
     7. OFFLINE INDICATOR, SKIP LINK, HEADER HINT & FOOTER CONTROLS
     ========================================================= */
  function initOfflineBanner() {
    let banner = null;
    function sync() {
      if (typeof navigator === "undefined") return;
      if (navigator.onLine === false) {
        if (!banner) {
          banner = document.createElement("div");
          banner.className = "lk-offline-banner";
          banner.setAttribute("role", "alert");
          banner.textContent = "You are offline — showing saved content";
          document.body.appendChild(banner);
        }
      } else if (banner) {
        banner.remove();
        banner = null;
        if (window.Toast) window.Toast.show("Back online", "success", 2000);
      }
    }
    window.addEventListener("offline", sync);
    window.addEventListener("online", sync);
    sync();
  }

  function injectSkipLink() {
    const main = document.querySelector("main");
    if (!main || document.querySelector(".skip-link")) return;
    if (!main.id) main.id = "mainContent";
    const link = document.createElement("a");
    link.href = "#" + main.id;
    link.className = "skip-link";
    link.textContent = "Skip to main content";
    document.body.insertBefore(link, document.body.firstChild);
  }

  function injectFooterControls() {
    const footerBottom = document.querySelector(".footer-bottom");
    if (!footerBottom || document.getElementById("lkFooterExtras")) return;
    const wrap = document.createElement("div");
    wrap.id = "lkFooterExtras";
    wrap.style.cssText = "display:flex;align-items:center;justify-content:center;gap:1em;flex-wrap:wrap;margin-top:0.6em;";

    const locales = (window.LocaleManager && window.LocaleManager.SUPPORTED_LOCALES) || [];
    const current = window.LocaleManager ? window.LocaleManager.getLocale() : "en-IN";
    const optionsHTML = locales.map(function (l) {
      return `<option value="${l.code}" ${l.code === current ? "selected" : ""}>${escapeHTML(l.label)}</option>`;
    }).join("");

    wrap.innerHTML = `
      <label class="lk-locale-switcher">
        <span>Region:</span>
        <select id="lkLocaleSelect" aria-label="Display locale">${optionsHTML}</select>
      </label>
      <button type="button" id="lkRestartTourBtn" class="footer-link-btn" style="font-size:0.78rem;text-decoration:underline;cursor:pointer;">Restart Tour</button>
    `;
    footerBottom.appendChild(wrap);

    const localeSelect = wrap.querySelector("#lkLocaleSelect");
    if (localeSelect) {
      localeSelect.addEventListener("change", function () {
        if (window.LocaleManager) {
          window.LocaleManager.setLocale(localeSelect.value);
          if (window.Toast) window.Toast.show("Formatting updated (prices remain in INR)", "success", 2400);
        }
      });
    }
    const tourBtn = wrap.querySelector("#lkRestartTourBtn");
    if (tourBtn) {
      tourBtn.addEventListener("click", function () {
        window.LikshoraOnboarding.start(true);
      });
    }
  }

  function bindGlobalShortcuts() {
    document.addEventListener("keydown", function (e) {
      const key = (e.key || "").toLowerCase();
      if ((e.ctrlKey || e.metaKey) && key === "k") {
        e.preventDefault();
        if (cmdOverlay && cmdOverlay.classList.contains("open")) closeCommandPalette();
        else openCommandPalette();
      } else if (e.key === "Escape" && tourOverlay) {
        finishTour();
      }
    });
  }

  function init() {
    injectSkipLink();
    injectFooterControls();
    initTooltips();
    initOfflineBanner();
    initScrollRestoration();
    bindGlobalShortcuts();

    // Auto-launch onboarding once for first-time storefront visitors on homepage
    const path = (window.location.pathname || "").toLowerCase();
    const isHome = path === "/" || path.endsWith("/index.html") || path.endsWith("/frontend/");
    const isAdmin = path.includes("/admin/");
    if (isHome && !isAdmin) {
      setTimeout(function () {
        try {
          if (localStorage.getItem(ONBOARD_KEY) !== "true" && !document.querySelector(".modal-overlay.open")) {
            window.LikshoraOnboarding.start(false);
          }
        } catch (e) {}
      }, 900);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
