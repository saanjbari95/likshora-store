/* =========================================================
   LIKSHORA — Admin Dashboard Analytics Controller
   Populates summary metrics & interactive Stock Orders Overview graph
   using real order timestamps from AdminAPI.getAdminOrders
   ========================================================= */

window.AdminDashboardAdapter = (function() {
  return {
    getMetrics: async function(callback) {
      let metrics = {
        totalOrders: 0,
        totalCustomers: 0,
        totalProducts: 0,
        totalRevenue: 0,
        pendingOrders: 0,
        cancelledOrders: 0,
        newCustomers7d: 0,
        logins7d: 0,
        lowStockItems: [],
        bestSellingProducts: [],
        paymentBreakdown: [],
        recentActivity: []
      };

      if (window.AdminAPI && window.AdminAPI.getDashboardMetrics) {
        try {
          const res = await window.AdminAPI.getDashboardMetrics();
          if (res.success && res.data) {
            const data = res.data;
            metrics.totalOrders = data.total_orders !== undefined ? data.total_orders : (data.totalOrders || 0);
            metrics.totalCustomers = data.total_customers !== undefined ? data.total_customers : (data.totalCustomers || 0);
            metrics.totalProducts = data.total_products !== undefined ? data.total_products : (data.totalProducts || 0);
            metrics.totalRevenue = data.total_revenue !== undefined ? data.total_revenue : (data.totalRevenue || 0);
            metrics.pendingOrders = data.pending_orders || 0;
            metrics.cancelledOrders = data.cancelled_orders || 0;
            metrics.newCustomers7d = data.new_customers_7d || 0;
            metrics.logins7d = data.logins_7d || 0;
            metrics.lowStockItems = Array.isArray(data.low_stock_items) ? data.low_stock_items : [];
            metrics.bestSellingProducts = Array.isArray(data.best_selling_products) ? data.best_selling_products : [];
            metrics.paymentBreakdown = Array.isArray(data.payment_breakdown) ? data.payment_breakdown : [];
            metrics.recentActivity = Array.isArray(data.recent_activity) ? data.recent_activity : [];
          }
        } catch (e) {
          console.warn("Could not fetch metrics from AdminAPI:", e);
        }
      }

      if (typeof callback === "function") {
        callback(metrics);
      }
    },

    getAllOrders: async function() {
      if (!window.AdminAPI || !window.AdminAPI.getAdminOrders) {
        return { success: false, data: [], error: "Admin orders API is unavailable." };
      }

      const allOrders = [];
      let page = 1;
      const perPage = 100;
      const maxPages = 20;

      while (page <= maxPages) {
        const res = await window.AdminAPI.getAdminOrders({ page: page, per_page: perPage });
        if (!res || !res.success) {
          return {
            success: false,
            data: [],
            error: (res && res.error) ? (res.error.message || res.error) : "Failed to load orders from server."
          };
        }

        const batch = Array.isArray(res.data)
          ? res.data
          : (res.data && Array.isArray(res.data.orders) ? res.data.orders : []);

        batch.forEach(function(order) {
          allOrders.push(order);
        });

        const pagination = res.pagination || (res.data && res.data.pagination) || null;
        if (batch.length < perPage) {
          break;
        }
        if (pagination && pagination.total_pages && page >= pagination.total_pages) {
          break;
        }
        page++;
      }

      return { success: true, data: allOrders, error: null };
    }
  };
})();

/* ---------- Pure Time-Series Aggregation Engine (Exported for testing) ---------- */
window.OrdersAnalyticsEngine = (function() {
  const GRANULARITIES = ["years", "months", "weeks", "days", "hours"];
  const GRANULARITY_LABELS = {
    years: "Years",
    months: "Months",
    weeks: "Weeks",
    days: "Days",
    hours: "Hours"
  };

  const RANGE_LABELS = {
    today: "Today",
    "7d": "Last 7 Days",
    "30d": "Last 30 Days",
    "3m": "Last 3 Months",
    "1y": "Last 1 Year",
    all: "All Time"
  };

  function parseOrderDate(raw) {
    if (!raw) return null;
    if (raw instanceof Date) return isNaN(raw.getTime()) ? null : raw;
    const d = new Date(raw);
    return isNaN(d.getTime()) ? null : d;
  }

  function startOfHour(date) {
    const d = new Date(date.getTime());
    d.setMinutes(0, 0, 0);
    return d;
  }

  function startOfDay(date) {
    const d = new Date(date.getTime());
    d.setHours(0, 0, 0, 0);
    return d;
  }

  function startOfWeek(date) {
    const d = startOfDay(date);
    const day = d.getDay(); // 0 = Sun
    const diff = day === 0 ? -6 : 1 - day; // Monday start
    d.setDate(d.getDate() + diff);
    return d;
  }

  function startOfMonth(date) {
    return new Date(date.getFullYear(), date.getMonth(), 1, 0, 0, 0, 0);
  }

  function startOfYear(date) {
    return new Date(date.getFullYear(), 0, 1, 0, 0, 0, 0);
  }

  function addStep(date, granularity) {
    const d = new Date(date.getTime());
    if (granularity === "hours") d.setHours(d.getHours() + 1);
    else if (granularity === "days") d.setDate(d.getDate() + 1);
    else if (granularity === "weeks") d.setDate(d.getDate() + 7);
    else if (granularity === "months") d.setMonth(d.getMonth() + 1);
    else d.setFullYear(d.getFullYear() + 1);
    return d;
  }

  function bucketStart(date, granularity) {
    if (granularity === "hours") return startOfHour(date);
    if (granularity === "days") return startOfDay(date);
    if (granularity === "weeks") return startOfWeek(date);
    if (granularity === "months") return startOfMonth(date);
    return startOfYear(date);
  }

  function bucketKey(date, granularity) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    const hr = String(date.getHours()).padStart(2, "0");
    if (granularity === "hours") return `${y}-${m}-${day}T${hr}`;
    if (granularity === "days" || granularity === "weeks") return `${y}-${m}-${day}`;
    if (granularity === "months") return `${y}-${m}`;
    return `${y}`;
  }

  function formatShortLabel(date, granularity) {
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    if (granularity === "hours") {
      const hr = date.getHours();
      const suffix = hr >= 12 ? "PM" : "AM";
      const h12 = hr % 12 === 0 ? 12 : hr % 12;
      return `${h12} ${suffix}`;
    }
    if (granularity === "days") {
      return `${date.getDate()} ${months[date.getMonth()]}`;
    }
    if (granularity === "weeks") {
      return `${date.getDate()} ${months[date.getMonth()]}`;
    }
    if (granularity === "months") {
      return `${months[date.getMonth()]} '${String(date.getFullYear()).slice(-2)}`;
    }
    return String(date.getFullYear());
  }

  function formatTooltipLabel(date, granularity) {
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const dStr = `${date.getDate()} ${months[date.getMonth()]} ${date.getFullYear()}`;
    if (granularity === "hours") {
      const hr = date.getHours();
      const nextHr = (hr + 1) % 24;
      const fmt = function(h) {
        const s = h >= 12 ? "PM" : "AM";
        return `${h % 12 === 0 ? 12 : h % 12}:00 ${s}`;
      };
      return `${dStr} · ${fmt(hr)} – ${fmt(nextHr)}`;
    }
    if (granularity === "days") return dStr;
    if (granularity === "weeks") {
      const end = new Date(date.getTime());
      end.setDate(end.getDate() + 6);
      return `Week of ${dStr} – ${end.getDate()} ${months[end.getMonth()]} ${end.getFullYear()}`;
    }
    if (granularity === "months") return `${months[date.getMonth()]} ${date.getFullYear()}`;
    return `Year ${date.getFullYear()}`;
  }

  function getDefaultGranularity(range, orderDates, nowRef) {
    if (range === "today") return "hours";
    if (range === "7d") return "days";
    if (range === "30d") return "days";
    if (range === "3m") return "weeks";
    if (range === "1y") return "months";
    // "all" adapts automatically to span of real orders
    if (!orderDates || orderDates.length === 0) return "months";
    const now = nowRef || new Date();
    const minTime = Math.min.apply(null, orderDates.map(function(d) { return d.getTime(); }));
    const spanDays = Math.max(1, (now.getTime() - minTime) / 86400000);
    if (spanDays <= 2) return "hours";
    if (spanDays <= 45) return "days";
    if (spanDays <= 180) return "weeks";
    if (spanDays <= 730) return "months";
    return "years";
  }

  function getRangeBounds(range, orderDates, nowRef) {
    const now = nowRef ? new Date(nowRef.getTime()) : new Date();
    if (range === "today") {
      return { start: startOfDay(now), end: now };
    }
    if (range === "7d") {
      const s = startOfDay(now);
      s.setDate(s.getDate() - 6);
      return { start: s, end: now };
    }
    if (range === "30d") {
      const s = startOfDay(now);
      s.setDate(s.getDate() - 29);
      return { start: s, end: now };
    }
    if (range === "3m") {
      const s = startOfDay(now);
      s.setMonth(s.getMonth() - 3);
      return { start: s, end: now };
    }
    if (range === "1y") {
      const s = startOfDay(now);
      s.setFullYear(s.getFullYear() - 1);
      return { start: s, end: now };
    }
    // all time
    if (orderDates && orderDates.length > 0) {
      const minDate = new Date(Math.min.apply(null, orderDates.map(function(d) { return d.getTime(); })));
      return { start: minDate, end: now };
    }
    const fallback = startOfDay(now);
    fallback.setMonth(fallback.getMonth() - 5);
    return { start: fallback, end: now };
  }

  function buildSeries(orders, range, granularity, nowRef) {
    const now = nowRef ? new Date(nowRef.getTime()) : new Date();
    const parsedDates = [];
    (orders || []).forEach(function(o) {
      const d = parseOrderDate(o && (o.created_at || o.createdAt || o.order_date || o.date));
      if (d) parsedDates.push(d);
    });

    const activeGranularity = GRANULARITIES.indexOf(granularity) !== -1
      ? granularity
      : getDefaultGranularity(range, parsedDates, now);

    const bounds = getRangeBounds(range, parsedDates, now);
    const filteredDates = parsedDates.filter(function(d) {
      return d.getTime() >= bounds.start.getTime() && d.getTime() <= bounds.end.getTime();
    });

    const counts = Object.create(null);
    filteredDates.forEach(function(d) {
      const key = bucketKey(bucketStart(d, activeGranularity), activeGranularity);
      counts[key] = (counts[key] || 0) + 1;
    });

    // Guard against huge bucket arrays when zooming deeply into wide ranges
    let cursor = bucketStart(bounds.start, activeGranularity);
    const endCursor = bucketStart(bounds.end, activeGranularity);
    const maxBuckets = 180;
    const approx = [];
    let safety = 0;

    while (cursor.getTime() <= endCursor.getTime() && safety < 2000) {
      approx.push(cursor);
      cursor = addStep(cursor, activeGranularity);
      safety++;
    }

    const finalBuckets = approx.length > maxBuckets ? approx.slice(approx.length - maxBuckets) : approx;
    const points = finalBuckets.map(function(date) {
      const key = bucketKey(date, activeGranularity);
      return {
        key: key,
        date: date,
        label: formatShortLabel(date, activeGranularity),
        tooltipLabel: formatTooltipLabel(date, activeGranularity),
        count: counts[key] || 0
      };
    });

    return {
      granularity: activeGranularity,
      granularityLabel: GRANULARITY_LABELS[activeGranularity],
      range: range,
      rangeLabel: RANGE_LABELS[range] || "Selected Period",
      totalOrders: filteredDates.length,
      truncated: approx.length > maxBuckets,
      maxCount: points.reduce(function(m, p) { return Math.max(m, p.count); }, 0),
      points: points
    };
  }

  return {
    GRANULARITIES: GRANULARITIES,
    GRANULARITY_LABELS: GRANULARITY_LABELS,
    RANGE_LABELS: RANGE_LABELS,
    getDefaultGranularity: getDefaultGranularity,
    buildSeries: buildSeries
  };
})();

(function() {
  const Engine = window.OrdersAnalyticsEngine;

  const state = {
    orders: [],
    range: "30d",
    granularity: "days",
    zoomMultiplier: 1, // expands point spacing once at finest granularity
    loading: false,
    error: null,
    activePointIndex: null,
    lastSeries: null
  };

  let resizeObserver = null;
  let resizeTimer = null;

  function renderMetrics(data) {
    const totalRevenueEl = document.getElementById("metricTotalRevenue");
    const totalOrdersEl = document.getElementById("metricTotalOrders");
    const totalCustomersEl = document.getElementById("metricTotalCustomers");
    const totalProductsEl = document.getElementById("metricTotalProducts");

    if (totalRevenueEl) totalRevenueEl.textContent = window.Formatters ? window.Formatters.formatINR(data.totalRevenue || 0) : `₹${data.totalRevenue || 0}`;
    if (totalOrdersEl) totalOrdersEl.textContent = data.totalOrders || 0;
    if (totalCustomersEl) totalCustomersEl.textContent = data.totalCustomers || 0;
    if (totalProductsEl) totalProductsEl.textContent = data.totalProducts || 0;

    const ordersSub = document.getElementById("dashOrdersSubStats");
    if (ordersSub) ordersSub.textContent = `${data.pendingOrders || 0} pending · ${data.cancelledOrders || 0} cancelled`;
    const custSub = document.getElementById("dashCustomersSubStats");
    if (custSub) custSub.textContent = `+${data.newCustomers7d || 0} new · ${data.logins7d || 0} logins (7d)`;

    const fmtINR = function(v) { return window.Formatters ? window.Formatters.formatINR(v || 0) : `₹${v || 0}`; };
    const esc = escapeText;

    const lowEl = document.getElementById("dashLowStockList");
    if (lowEl) {
      lowEl.innerHTML = data.lowStockItems && data.lowStockItems.length
        ? data.lowStockItems.map(function(i) {
            return `<div style="display:flex;justify-content:space-between;padding:.45em 0;border-bottom:1px solid rgba(52,11,16,.06);"><span><strong>${esc(i.name)}</strong> <small>(${esc(i.sku || "")})</small></span><span class="status-pill ${i.stock_quantity === 0 ? "alert" : "pending"}">${i.stock_quantity} left</span></div>`;
          }).join("")
        : "<p style='margin:0;'>All active products are well stocked.</p>";
    }

    const bestEl = document.getElementById("dashBestSellingList");
    if (bestEl) {
      bestEl.innerHTML = data.bestSellingProducts && data.bestSellingProducts.length
        ? data.bestSellingProducts.map(function(b) {
            return `<div style="display:flex;justify-content:space-between;padding:.45em 0;border-bottom:1px solid rgba(52,11,16,.06);"><span><strong>${esc(b.product_name)}</strong></span><span>${b.units_sold} sold · ${esc(fmtINR(b.revenue))}</span></div>`;
          }).join("")
        : "<p style='margin:0;'>No completed sales recorded yet.</p>";
    }

    const payEl = document.getElementById("dashPaymentBreakdown");
    if (payEl) {
      payEl.innerHTML = data.paymentBreakdown && data.paymentBreakdown.length
        ? data.paymentBreakdown.map(function(p) {
            return `<div style="display:flex;justify-content:space-between;padding:.45em 0;border-bottom:1px solid rgba(52,11,16,.06);"><span style="text-transform:uppercase;"><strong>${esc(p.method)}</strong> · ${esc(p.status)}</span><span>${p.count} txns · ${esc(fmtINR(p.amount))}</span></div>`;
          }).join("")
        : "<p style='margin:0;'>No payment records found yet.</p>";
    }

    const actEl = document.getElementById("dashActivityList");
    if (actEl) {
      actEl.innerHTML = data.recentActivity && data.recentActivity.length
        ? data.recentActivity.map(function(a) {
            const label = String(a.event_type || "").replace(/_/g, " ");
            return `<div style="display:flex;justify-content:space-between;gap:.6em;padding:.45em 0;border-bottom:1px solid rgba(52,11,16,.06);"><span><strong>${esc(a.customer_name || "Customer")}</strong> · ${esc(label)}</span><small style="white-space:nowrap;">${a.created_at ? esc(new Date(a.created_at).toLocaleDateString()) : ""}</small></div>`;
          }).join("")
        : "<p style='margin:0;'>No customer activity recorded yet.</p>";
    }
  }

  function updateZoomButtonStates() {
    const zoomInBtn = document.getElementById("ordersZoomInBtn");
    const zoomOutBtn = document.getElementById("ordersZoomOutBtn");
    const gIdx = Engine.GRANULARITIES.indexOf(state.granularity);

    const canZoomIn = gIdx < Engine.GRANULARITIES.length - 1 || state.zoomMultiplier < 2.2;
    const canZoomOut = gIdx > 0 || state.zoomMultiplier > 1;

    if (zoomInBtn) zoomInBtn.disabled = !canZoomIn || state.loading || !!state.error;
    if (zoomOutBtn) zoomOutBtn.disabled = !canZoomOut || state.loading || !!state.error;
  }

  function hideTooltip() {
    const tip = document.getElementById("ordersChartTooltip");
    if (tip) tip.classList.add("hidden");
    state.activePointIndex = null;
  }

  function showTooltipForPoint(point, dotEl) {
    const shell = document.getElementById("ordersChartShell");
    const tip = document.getElementById("ordersChartTooltip");
    if (!shell || !tip || !dotEl || !point) return;

    const unit = point.count === 1 ? "order" : "orders";
    tip.innerHTML = `<div class="orders-tip-date">${escapeText(point.tooltipLabel)}</div><div class="orders-tip-val">${point.count} ${unit}</div>`;
    tip.classList.remove("hidden");

    const shellRect = shell.getBoundingClientRect();
    const dotRect = dotEl.getBoundingClientRect();
    const rawX = dotRect.left + dotRect.width / 2 - shellRect.left;
    const rawY = dotRect.top - shellRect.top;

    const tipW = tip.offsetWidth || 150;
    const tipH = tip.offsetHeight || 48;

    let left = rawX - tipW / 2;
    left = Math.max(8, Math.min(left, shell.clientWidth - tipW - 8));
    let top = rawY - tipH - 12;
    if (top < 6) top = rawY + 18;

    tip.style.left = `${left}px`;
    tip.style.top = `${top}px`;
  }

  function escapeText(str) {
    return String(str || "").replace(/[&<>"']/g, function(ch) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[ch];
    });
  }

  function buildNiceYAxis(maxCount) {
    if (maxCount <= 4) {
      return { max: Math.max(4, maxCount), ticks: [0, 1, 2, 3, Math.max(4, maxCount)] };
    }
    const rawStep = Math.ceil(maxCount / 4);
    const ticks = [];
    for (let i = 0; i <= 4; i++) {
      ticks.push(i * rawStep);
    }
    return { max: ticks[ticks.length - 1], ticks: ticks };
  }

  function renderChart() {
    const loadingEl = document.getElementById("ordersChartLoading");
    const errorEl = document.getElementById("ordersChartError");
    const errorMsgEl = document.getElementById("ordersChartErrorMsg");
    const emptyEl = document.getElementById("ordersChartEmpty");
    const scrollWrap = document.getElementById("ordersChartScrollWrap");
    const stage = document.getElementById("ordersChartStage");
    const totalEl = document.getElementById("ordersChartTotal");
    const totalLabelEl = document.getElementById("ordersChartTotalLabel");
    const granBadge = document.getElementById("ordersChartGranularity");
    const hintEl = document.getElementById("ordersChartHint");

    if (!stage || !scrollWrap) return;

    hideTooltip();

    if (state.loading) {
      loadingEl && loadingEl.classList.remove("hidden");
      errorEl && errorEl.classList.add("hidden");
      emptyEl && emptyEl.classList.add("hidden");
      scrollWrap.classList.add("hidden");
      if (totalEl) totalEl.textContent = "—";
      updateZoomButtonStates();
      return;
    }

    loadingEl && loadingEl.classList.add("hidden");

    if (state.error) {
      errorEl && errorEl.classList.remove("hidden");
      emptyEl && emptyEl.classList.add("hidden");
      scrollWrap.classList.add("hidden");
      if (errorMsgEl) errorMsgEl.textContent = state.error;
      if (totalEl) totalEl.textContent = "—";
      updateZoomButtonStates();
      return;
    }

    errorEl && errorEl.classList.add("hidden");

    const series = Engine.buildSeries(state.orders, state.range, state.granularity);
    state.lastSeries = series;

    if (totalEl) totalEl.textContent = String(series.totalOrders);
    if (totalLabelEl) {
      totalLabelEl.textContent = `${series.totalOrders === 1 ? "order" : "orders"} · ${series.rangeLabel}`;
    }
    if (granBadge) granBadge.textContent = series.granularityLabel;
    if (hintEl) {
      hintEl.textContent = series.truncated
        ? `Showing most recent ${series.points.length} ${series.granularityLabel.toLowerCase()} buckets. Zoom out for a broader timeline.`
        : "Use + / − to switch between Years, Months, Weeks, Days, and Hours. Hover or tap points for exact counts.";
    }

    if (series.totalOrders === 0) {
      emptyEl && emptyEl.classList.remove("hidden");
      scrollWrap.classList.add("hidden");
      updateZoomButtonStates();
      return;
    }

    emptyEl && emptyEl.classList.add("hidden");
    scrollWrap.classList.remove("hidden");

    const containerW = Math.max(scrollWrap.clientWidth || 640, 300);
    const isMobile = containerW < 560;
    const svgH = isMobile ? 230 : 270;
    const padLeft = isMobile ? 36 : 44;
    const padRight = 22;
    const padTop = 20;
    const padBottom = 42;
    const plotH = svgH - padTop - padBottom;

    const baseGap = isMobile ? 44 : 58;
    const stepPx = Math.max(baseGap * state.zoomMultiplier, series.points.length > 1 ? (containerW - padLeft - padRight) / (series.points.length - 1) : (containerW - padLeft - padRight));
    const svgW = Math.max(
      containerW,
      padLeft + padRight + Math.max(series.points.length - 1, 1) * stepPx
    );
    const plotW = svgW - padLeft - padRight;

    const yAxis = buildNiceYAxis(series.maxCount);
    const yFor = function(val) {
      return padTop + plotH - (val / yAxis.max) * plotH;
    };
    const xFor = function(i) {
      if (series.points.length === 1) return padLeft + plotW / 2;
      return padLeft + (i / (series.points.length - 1)) * plotW;
    };

    const coords = series.points.map(function(pt, idx) {
      return { x: xFor(idx), y: yFor(pt.count), point: pt, index: idx };
    });

    // Smooth monotonic-friendly path
    const lineD = coords.map(function(c, i) {
      if (i === 0) return `M ${c.x.toFixed(1)} ${c.y.toFixed(1)}`;
      const prev = coords[i - 1];
      const cx = (prev.x + c.x) / 2;
      return `C ${cx.toFixed(1)} ${prev.y.toFixed(1)}, ${cx.toFixed(1)} ${c.y.toFixed(1)}, ${c.x.toFixed(1)} ${c.y.toFixed(1)}`;
    }).join(" ");

    const baselineY = padTop + plotH;
    const areaD = coords.length > 1
      ? `${lineD} L ${coords[coords.length - 1].x.toFixed(1)} ${baselineY.toFixed(1)} L ${coords[0].x.toFixed(1)} ${baselineY.toFixed(1)} Z`
      : "";

    // Thin X-axis labels cleanly so text never overlaps
    const minLabelSpacing = isMobile ? 54 : 66;
    const approxSpacing = coords.length > 1 ? plotW / (coords.length - 1) : plotW;
    const labelEvery = Math.max(1, Math.ceil(minLabelSpacing / Math.max(approxSpacing, 1)));

    const gridSVG = yAxis.ticks.map(function(tick) {
      const y = yFor(tick).toFixed(1);
      return `
        <line x1="${padLeft}" y1="${y}" x2="${svgW - padRight}" y2="${y}" class="orders-grid-line" />
        <text x="${padLeft - 8}" y="${(parseFloat(y) + 4).toFixed(1)}" text-anchor="end" class="orders-axis-label">${tick}</text>
      `;
    }).join("");

    const xLabelsSVG = coords.map(function(c, i) {
      const show = i === 0 || i === coords.length - 1 || i % labelEvery === 0;
      if (!show) return "";
      return `<text x="${c.x.toFixed(1)}" y="${svgH - 14}" text-anchor="middle" class="orders-axis-label">${escapeText(c.point.label)}</text>`;
    }).join("");

    const dotsSVG = coords.map(function(c) {
      const aria = `${c.point.tooltipLabel}: ${c.point.count} ${c.point.count === 1 ? "order" : "orders"}`;
      return `
        <g class="orders-point-group" data-pt-index="${c.index}" tabindex="0" role="button" aria-label="${escapeText(aria)}">
          <circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="14" class="orders-dot-hit" />
          <circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="${c.point.count > 0 ? 4.5 : 3}" class="orders-dot ${c.point.count > 0 ? 'has-orders' : ''}" />
        </g>
      `;
    }).join("");

    stage.style.width = `${Math.ceil(svgW)}px`;
    stage.innerHTML = `
      <svg class="orders-line-svg" viewBox="0 0 ${Math.ceil(svgW)} ${svgH}" width="${Math.ceil(svgW)}" height="${svgH}" preserveAspectRatio="none" role="img" aria-label="Stock orders over time line graph">
        <defs>
          <linearGradient id="lkOrdersAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#C89B3C" stop-opacity="0.30" />
            <stop offset="100%" stop-color="#C89B3C" stop-opacity="0.02" />
          </linearGradient>
        </defs>
        ${gridSVG}
        ${areaD ? `<path d="${areaD}" class="orders-area-path" fill="url(#lkOrdersAreaGrad)" />` : ""}
        ${coords.length > 1 ? `<path d="${lineD}" class="orders-line-path" />` : ""}
        ${xLabelsSVG}
        ${dotsSVG}
      </svg>
    `;

    // Bind tooltip hover, focus & touch interactions
    stage.querySelectorAll(".orders-point-group").forEach(function(groupEl) {
      const idx = parseInt(groupEl.dataset.ptIndex, 10);
      const pt = series.points[idx];
      const dot = groupEl.querySelector(".orders-dot");

      const activate = function() {
        stage.querySelectorAll(".orders-dot.active").forEach(function(d) { d.classList.remove("active"); });
        if (dot) dot.classList.add("active");
        state.activePointIndex = idx;
        showTooltipForPoint(pt, dot);
      };

      groupEl.addEventListener("mouseenter", activate);
      groupEl.addEventListener("focus", activate);
      groupEl.addEventListener("click", function(e) {
        e.stopPropagation();
        activate();
      });
      groupEl.addEventListener("mouseleave", function() {
        if (dot) dot.classList.remove("active");
        hideTooltip();
      });
      groupEl.addEventListener("blur", function() {
        if (dot) dot.classList.remove("active");
        hideTooltip();
      });
    });

    // Keep view scrolled to most recent orders when overflowing
    if (svgW > containerW) {
      scrollWrap.scrollLeft = scrollWrap.scrollWidth;
    }

    updateZoomButtonStates();
  }

  function applyRange(nextRange) {
    state.range = nextRange;
    const dates = state.orders.map(function(o) {
      return o && o.created_at ? new Date(o.created_at) : null;
    }).filter(function(d) { return d && !isNaN(d.getTime()); });
    state.granularity = Engine.getDefaultGranularity(nextRange, dates);
    state.zoomMultiplier = 1;

    document.querySelectorAll(".orders-range-btn").forEach(function(btn) {
      btn.classList.toggle("active", btn.dataset.range === nextRange);
    });
    renderChart();
  }

  function zoomIn() {
    const idx = Engine.GRANULARITIES.indexOf(state.granularity);
    if (idx < Engine.GRANULARITIES.length - 1) {
      state.granularity = Engine.GRANULARITIES[idx + 1];
      state.zoomMultiplier = 1;
    } else if (state.zoomMultiplier < 2.2) {
      state.zoomMultiplier = Math.min(2.2, +(state.zoomMultiplier + 0.4).toFixed(2));
    }
    renderChart();
  }

  function zoomOut() {
    if (state.zoomMultiplier > 1) {
      state.zoomMultiplier = Math.max(1, +(state.zoomMultiplier - 0.4).toFixed(2));
    } else {
      const idx = Engine.GRANULARITIES.indexOf(state.granularity);
      if (idx > 0) {
        state.granularity = Engine.GRANULARITIES[idx - 1];
      }
    }
    renderChart();
  }

  function resetZoom() {
    applyRange(state.range);
  }

  async function loadOrdersAnalytics() {
    state.loading = true;
    state.error = null;
    renderChart();

    try {
      const res = await window.AdminDashboardAdapter.getAllOrders();
      if (!res.success) {
        state.orders = [];
        state.error = res.error || "Unable to load order data.";
      } else {
        state.orders = Array.isArray(res.data) ? res.data : [];
        const dates = state.orders.map(function(o) {
          return o && o.created_at ? new Date(o.created_at) : null;
        }).filter(function(d) { return d && !isNaN(d.getTime()); });
        state.granularity = Engine.getDefaultGranularity(state.range, dates);
        const updatedEl = document.getElementById("ordersChartUpdated");
        if (updatedEl) {
          const nowStr = window.Formatters && window.Formatters.formatTime
            ? window.Formatters.formatTime(new Date())
            : new Date().toLocaleTimeString();
          updatedEl.textContent = `Updated ${nowStr}`;
        }
      }
    } catch (err) {
      state.orders = [];
      state.error = err && err.message ? err.message : "Network error while loading orders.";
    } finally {
      state.loading = false;
      renderChart();
    }
  }

  function initOrdersAnalytics() {
    const card = document.getElementById("stockOrdersAnalyticsCard");
    if (!card) return;

    card.querySelectorAll(".orders-range-btn").forEach(function(btn) {
      btn.addEventListener("click", function() {
        applyRange(btn.dataset.range);
      });
    });

    const zoomInBtn = document.getElementById("ordersZoomInBtn");
    const zoomOutBtn = document.getElementById("ordersZoomOutBtn");
    const resetBtn = document.getElementById("ordersZoomResetBtn");
    const retryBtn = document.getElementById("ordersChartRetryBtn");
    const scrollWrap = document.getElementById("ordersChartScrollWrap");

    if (zoomInBtn) zoomInBtn.addEventListener("click", zoomIn);
    if (zoomOutBtn) zoomOutBtn.addEventListener("click", zoomOut);
    if (resetBtn) resetBtn.addEventListener("click", resetZoom);
    if (retryBtn) retryBtn.addEventListener("click", loadOrdersAnalytics);

    if (scrollWrap) {
      scrollWrap.addEventListener("scroll", hideTooltip, { passive: true });
      scrollWrap.addEventListener("wheel", function(e) {
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault();
          if (e.deltaY < 0) zoomIn();
          else zoomOut();
        }
      }, { passive: false });
    }

    document.addEventListener("click", function(e) {
      if (!e.target.closest(".orders-point-group")) hideTooltip();
    });

    if (typeof ResizeObserver !== "undefined" && scrollWrap) {
      resizeObserver = new ResizeObserver(function() {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(function() {
          if (!state.loading && !state.error) renderChart();
        }, 120);
      });
      resizeObserver.observe(scrollWrap);
    } else {
      window.addEventListener("resize", function() {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(function() {
          if (!state.loading && !state.error) renderChart();
        }, 150);
      });
    }

    loadOrdersAnalytics();
  }

  function initAdminSidebarToggle() {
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

  document.addEventListener("DOMContentLoaded", function() {
    initAdminSidebarToggle();
    window.AdminDashboardAdapter.getMetrics(function(metrics) {
      renderMetrics(metrics);
    });
    initOrdersAnalytics();
  });
})();
