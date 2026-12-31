(() => {
  const STORAGE_KEYS = {
    TAG: "shanntech_associate_tag",
    LOCAL_MANUAL: "shanntech_local_manual_products",
    SAVED: "shanntech_saved_ids",
    COMPARE: "shanntech_compare_ids",
    THEME: "shanntech_theme"
  };

  const state = {
    tag: localStorage.getItem(STORAGE_KEYS.TAG) || "tharun36901-21",
    products: [],
    loading: true,
    backendOnline: false,
    apiConfigured: false,
    apiError: null,
    savedIds: new Set(loadJson(STORAGE_KEYS.SAVED, [])),
    compareIds: loadJson(STORAGE_KEYS.COMPARE, []),
    theme: localStorage.getItem(STORAGE_KEYS.THEME) || "auto",
    category: "all",
    brand: "all",
    priceRange: "all",
    sort: "featured",
    search: "",
    apiOp: "search"
  };

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function extractAsin(input) {
    const trimmed = String(input || "").trim();
    const match =
      trimmed.match(/(?:\/dp\/|\/gp\/product\/|\/ASIN\/)([A-Z0-9]{10})/i) ||
      trimmed.match(/\b([A-Z0-9]{10})\b/i);
    return match ? match[1].toUpperCase() : "";
  }

  function buildAffiliateUrl(product) {
    const tag = encodeURIComponent(state.tag.trim() || "tharun36901-21");
    if (product.affiliateUrl) {
      try {
        const u = new URL(product.affiliateUrl);
        u.searchParams.set("tag", state.tag.trim() || "tharun36901-21");
        return u.toString();
      } catch {
        // fall through
      }
    }
    return `https://www.amazon.in/dp/${encodeURIComponent(product.asin)}?tag=${tag}`;
  }

  function formatPrice(amount) {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 0
    }).format(amount);
  }

  function showToast(message) {
    const toast = $("#toast");
    toast.textContent = message;
    toast.hidden = false;
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => {
      toast.hidden = true;
    }, 3000);
  }

  // === Theme ===
  function applyTheme() {
    document.documentElement.setAttribute("data-theme", state.theme);
    const icons = { auto: "🌓", light: "☀️", dark: "🌙" };
    $("#themeIcon").textContent = icons[state.theme] || "🌓";
  }

  function cycleTheme() {
    const order = ["auto", "light", "dark"];
    const next = order[(order.indexOf(state.theme) + 1) % order.length];
    state.theme = next;
    localStorage.setItem(STORAGE_KEYS.THEME, next);
    applyTheme();
    showToast(`Theme: ${next}`);
  }

  // === Backend Sync ===
  async function loadProducts() {
    state.loading = true;
    state.apiError = null;
    renderCatalog();

    try {
      const res = await fetch("/api/products");
      if (!res.ok) throw new Error(`Backend responded with HTTP ${res.status}`);
      const data = await res.json();
      state.backendOnline = true;
      state.apiConfigured = Boolean(data.apiConfigured);
      if (data.partnerTag && !localStorage.getItem(STORAGE_KEYS.TAG)) {
        state.tag = data.partnerTag;
      }
      state.products = (Array.isArray(data.products) ? data.products : []).filter((p) => /^[A-Z0-9]{10}$/i.test(p.asin || ""));
      if (data.refreshError) {
        state.apiError = `Auto-refresh warning: ${data.refreshError}`;
      }
    } catch {
      state.backendOnline = false;
      state.apiConfigured = false;
      let staticProducts = Array.isArray(window.VERIFIED_MANUAL_PRODUCTS) ? window.VERIFIED_MANUAL_PRODUCTS : [];
      try {
        const staticRes = await fetch("data/manual-products.json");
        if (staticRes.ok) {
          const fetched = await staticRes.json();
          if (Array.isArray(fetched) && fetched.length > 0) staticProducts = fetched;
        }
      } catch {
        // file:// or offline: keep window.VERIFIED_MANUAL_PRODUCTS
      }
      const localManual = loadJson(STORAGE_KEYS.LOCAL_MANUAL, []);
      const byAsin = new Map();
      for (const p of [...staticProducts, ...localManual]) {
        if (/^[A-Z0-9]{10}$/i.test(p.asin || "")) byAsin.set(p.asin.toUpperCase(), p);
      }
      state.products = Array.from(byAsin.values());
      state.apiError =
        "Backend server is not connected. Start `node server.js` for Amazon Creators API & server persistence; verified manual ASINs are shown below.";
    } finally {
      state.loading = false;
      renderStatusBanner();
      renderBrandPills();
      renderSpotlight();
      renderCatalog();
      updateBadgesAndTray();
    }
  }

  function renderStatusBanner() {
    const banner = $("#apiStatusBanner");
    if (state.apiError) {
      banner.className = "api-banner api-banner-warn";
      banner.innerHTML = `<strong>Notice:</strong> ${escapeHtml(state.apiError)}`;
      banner.hidden = false;
      return;
    }

    if (state.backendOnline && !state.apiConfigured) {
      banner.className = "api-banner api-banner-warn";
      banner.innerHTML = `<strong>Amazon Creators API Not Configured:</strong> Set <code>AMAZON_CREATOR_CLIENT_ID</code> and <code>AMAZON_CREATOR_CLIENT_SECRET</code> in your backend <code>.env</code> to fetch live Amazon.in products. Until approved, use <strong>+ Add Product</strong> to add verified ASINs manually.`;
      banner.hidden = false;
      return;
    }

    if (state.backendOnline && state.apiConfigured) {
      banner.className = "api-banner api-banner-ok";
      banner.innerHTML = `<strong>Amazon Creators API Connected:</strong> Live Amazon.in catalog queries enabled with tag <code>${escapeHtml(state.tag)}</code>.`;
      banner.hidden = false;
      return;
    }

    banner.hidden = true;
  }

  // === Filtering & Sorting ===
  function getFilteredProducts() {
    const q = state.search.trim().toLowerCase();
    const list = state.products.filter((p) => {
      if (state.category !== "all" && p.category !== state.category) return false;
      if (state.brand !== "all" && (p.brand || "").toLowerCase() !== state.brand.toLowerCase()) return false;
      if (state.priceRange === "under20k" && (p.price == null || p.price >= 20000)) return false;
      if (state.priceRange === "20kto50k" && (p.price == null || p.price < 20000 || p.price > 50000)) return false;
      if (state.priceRange === "over50k" && (p.price == null || p.price <= 50000)) return false;
      if (q) {
        const hay = `${p.title} ${p.brand || ""} ${p.asin} ${p.category} ${(p.highlights || []).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    switch (state.sort) {
      case "price-asc":
        list.sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity));
        break;
      case "price-desc":
        list.sort((a, b) => (b.price ?? -1) - (a.price ?? -1));
        break;
      case "rating":
        list.sort((a, b) => (b.rating ?? -1) - (a.rating ?? -1));
        break;
      case "discount":
        list.sort((a, b) => (b.discountPercent ?? -1) - (a.discountPercent ?? -1));
        break;
      default:
        break;
    }
    return list;
  }

  // === Image Helper (Real Amazon Image or Neutral Fallback) ===
  function renderProductImage(product) {
    if (!product.imageUrl) {
      return `<div class="img-fallback"><span>📷</span><small>Image unavailable</small></div>`;
    }
    return `<img src="${escapeHtml(product.imageUrl)}" alt="${escapeHtml(product.title)}" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('div'),{className:'img-fallback',innerHTML:'<span>📷</span><small>Image unavailable</small>'}))" />`;
  }

  function renderPricingBlock(product) {
    if (product.price == null) {
      return `<div class="card-pricing"><span class="price-pending">Check live price on Amazon.in</span></div>`;
    }
    return `
      <div class="card-pricing">
        <span class="price-now">${formatPrice(product.price)}</span>
        ${product.originalPrice != null && product.originalPrice > product.price ? `<span class="price-was">${formatPrice(product.originalPrice)}</span>` : ""}
      </div>`;
  }

  function renderRatingBlock(product) {
    if (product.rating == null) return "";
    const stars = "★".repeat(Math.round(product.rating)) + "☆".repeat(5 - Math.round(product.rating));
    return `
      <div class="card-rating">
        <span class="stars" aria-label="${product.rating} out of 5 stars">${stars}</span>
        <span>${product.rating.toFixed(1)}</span>
        ${product.reviews != null ? `<span class="rating-count">(${product.reviews.toLocaleString("en-IN")})</span>` : ""}
      </div>`;
  }

  // === Renderers ===
  function renderBrandPills() {
    const uniqueBrands = [...new Set(state.products.map((p) => p.brand).filter(Boolean))];
    const brands = ["all", ...uniqueBrands];
    $("#brandPills").innerHTML = brands
      .map((brand) => {
        const active = state.brand.toLowerCase() === brand.toLowerCase() ? "active" : "";
        const label = brand === "all" ? "All Brands" : escapeHtml(brand);
        return `<button type="button" class="brand-pill ${active}" data-brand="${escapeHtml(brand)}">${label}</button>`;
      })
      .join("");
  }

  function renderSpotlight() {
    $("#statTotalCount").textContent = String(state.products.length);
    const featured = state.products[0];
    if (!featured) {
      $("#spotlightCard").innerHTML = `
        <div class="spotlight-top">
          <span class="badge">Amazon Creators API Ready</span>
        </div>
        <div class="spotlight-visual">
          <div class="img-fallback">
            <span>⚡</span>
            <small>Query the Creators API or add a verified ASIN manually to showcase products here.</small>
          </div>
        </div>
        <p class="card-specs">Zero placeholder or fabricated products are displayed. Every item uses its real Amazon ASIN and affiliate tag <code>${escapeHtml(state.tag)}</code>.</p>
      `;
      return;
    }

    const url = buildAffiliateUrl(featured);
    $("#spotlightCard").innerHTML = `
      <div class="spotlight-top">
        <span class="badge">${featured.source === "creators-api" ? "Live Amazon.in" : "Verified ASIN"}</span>
        ${featured.discountPercent ? `<span class="badge badge-deal">-${featured.discountPercent}%</span>` : ""}
      </div>
      <div class="spotlight-visual" data-open-product="${escapeHtml(featured.asin)}" role="button" tabindex="0">
        ${renderProductImage(featured)}
      </div>
      <div>
        <div class="card-meta">
          <span>${escapeHtml(featured.brand || featured.category.toUpperCase())}</span>
          <span>ASIN: ${escapeHtml(featured.asin)}</span>
        </div>
        <h3 class="card-title" style="margin-top:0.25rem">${escapeHtml(featured.title)}</h3>
      </div>
      ${renderPricingBlock(featured)}
      <div class="card-actions">
        <a href="${escapeHtml(url)}" target="_blank" rel="sponsored noopener noreferrer" class="btn btn-amazon">Buy on Amazon ↗</a>
        <button type="button" class="btn btn-secondary" data-open-product="${escapeHtml(featured.asin)}">Details</button>
      </div>
    `;
  }

  function renderCatalog() {
    const grid = $("#productGrid");
    const empty = $("#emptyState");

    if (state.loading) {
      $("#resultsSummary").textContent = "Loading Amazon.in catalog...";
      empty.hidden = true;
      grid.innerHTML = Array.from({ length: 4 })
        .map(
          () => `
        <div class="product-card skeleton-card" aria-hidden="true">
          <div class="skeleton-box" style="height:175px"></div>
          <div class="skeleton-box" style="height:18px;width:75%"></div>
          <div class="skeleton-box" style="height:14px;width:50%"></div>
          <div class="skeleton-box" style="height:36px"></div>
        </div>`
        )
        .join("");
      return;
    }

    const filtered = getFilteredProducts();
    $("#resultsSummary").textContent = `Showing ${filtered.length} of ${state.products.length} verified products`;

    if (filtered.length === 0) {
      grid.innerHTML = "";
      empty.hidden = false;
      $("#resetFiltersBtn").hidden = state.products.length === 0;
      const catLink = $("#emptyCategoryAmazonLink");
      if (catLink) {
        const qMap = {
          groceries: "amazon+fresh+groceries",
          clothing: "mens+womens+clothing",
          laptops: "laptops",
          electronics: "electronics",
          accessories: "mobile+accessories",
          mobiles: "5g+mobiles",
          all: "deals"
        };
        catLink.href = `https://www.amazon.in/s?k=${qMap[state.category] || "deals"}&tag=${encodeURIComponent(state.tag)}`;
        catLink.textContent = `Shop ${state.category === "all" ? "Amazon.in" : state.category} on Amazon.in ↗`;
      }
      return;
    }

    empty.hidden = true;
    grid.innerHTML = filtered
      .map((p) => {
        const isSaved = state.savedIds.has(p.asin);
        const isCompare = state.compareIds.includes(p.asin);
        const affUrl = buildAffiliateUrl(p);

        return `
          <article class="product-card" data-asin="${escapeHtml(p.asin)}">
            <div class="card-top">
              <div style="display:flex;gap:0.35rem;flex-wrap:wrap">
                <span class="badge">${p.source === "creators-api" ? "Amazon API" : "Manual ASIN"}</span>
                ${p.discountPercent ? `<span class="badge badge-deal">-${p.discountPercent}%</span>` : ""}
              </div>
              <div class="card-icon-actions">
                <button type="button" class="mini-btn ${isCompare ? "active" : ""}" data-toggle-compare="${escapeHtml(p.asin)}">
                  ⇄ ${isCompare ? "Added" : "Compare"}
                </button>
                <button type="button" class="mini-btn ${isSaved ? "saved-active" : ""}" data-toggle-save="${escapeHtml(p.asin)}" aria-label="Save ${escapeHtml(p.title)}">
                  ${isSaved ? "♥" : "♡"}
                </button>
              </div>
            </div>

            <div class="card-visual" data-open-product="${escapeHtml(p.asin)}" role="button" tabindex="0">
              ${renderProductImage(p)}
            </div>

            <div class="card-meta">
              <span>${escapeHtml(p.brand || p.category)}</span>
              <span>ASIN: ${escapeHtml(p.asin)}</span>
            </div>

            <h3 class="card-title">${escapeHtml(p.title)}</h3>
            ${p.highlights?.length ? `<p class="card-specs">${escapeHtml(p.highlights.join(" • "))}</p>` : ""}

            ${renderRatingBlock(p)}
            ${renderPricingBlock(p)}

            <div class="card-actions">
              <a href="${escapeHtml(affUrl)}" target="_blank" rel="sponsored noopener noreferrer" class="btn btn-amazon">
                Buy on Amazon ↗
              </a>
              <button type="button" class="btn btn-secondary" data-open-product="${escapeHtml(p.asin)}">
                Details
              </button>
            </div>
          </article>
        `;
      })
      .join("");
  }

  function updateBadgesAndTray() {
    $("#savedCount").textContent = String(state.savedIds.size);
    $("#compareCount").textContent = String(state.compareIds.length);
    $("#activeTagBadge").innerHTML = `Tag: <code>${escapeHtml(state.tag)}</code>`;

    const tray = $("#compareTray");
    if (state.compareIds.length === 0) {
      tray.hidden = true;
      return;
    }

    tray.hidden = false;
    $("#compareTrayItems").innerHTML = state.compareIds
      .map((asin) => {
        const p = state.products.find((item) => item.asin === asin);
        if (!p) return "";
        return `
          <span class="tray-chip">
            ${escapeHtml(p.title.slice(0, 26))}${p.title.length > 26 ? "…" : ""}
            <button type="button" data-toggle-compare="${escapeHtml(p.asin)}" aria-label="Remove">✕</button>
          </span>
        `;
      })
      .join("");
  }

  // === Modals ===
  function openProductModal(asin) {
    const product = state.products.find((p) => p.asin === asin);
    if (!product) return;

    const affUrl = buildAffiliateUrl(product);
    const gallery = Array.isArray(product.images) && product.images.length > 1 ? product.images : [];
    $("#modalTitle").textContent = product.title;
    $("#productModalBody").innerHTML = `
      <div class="detail-grid">
        <div>
          <div class="detail-visual" id="detailMainVisual">${renderProductImage(product)}</div>
          ${
            gallery.length
              ? `<div class="detail-thumbs">${gallery
                  .map(
                    (src, idx) =>
                      `<button type="button" class="thumb-btn ${idx === 0 ? "active" : ""}" data-thumb-src="${escapeHtml(src)}"><img src="${escapeHtml(src)}" alt="" loading="lazy" /></button>`
                  )
                  .join("")}</div>`
              : ""
          }
        </div>
        <div>
          <div style="display:flex;gap:0.4rem;flex-wrap:wrap;margin-bottom:0.5rem">
            ${product.brand ? `<span class="badge">${escapeHtml(product.brand)}</span>` : ""}
            <span class="badge">ASIN: ${escapeHtml(product.asin)}</span>
            ${product.discountPercent ? `<span class="badge badge-deal">Save ${product.discountPercent}%</span>` : ""}
          </div>
          ${renderRatingBlock(product)}
          ${renderPricingBlock(product)}
          ${product.highlights?.length ? `<ul class="spec-list">${product.highlights.map((h) => `<li>✓ ${escapeHtml(h)}</li>`).join("")}</ul>` : ""}
          <div class="link-preview-box" style="margin:1rem 0">
            <span class="preview-label">Amazon.in Affiliate Link:</span>
            <code>${escapeHtml(affUrl)}</code>
          </div>
          <div style="display:flex;gap:0.6rem;flex-wrap:wrap">
            <a href="${escapeHtml(affUrl)}" target="_blank" rel="sponsored noopener noreferrer" class="btn btn-amazon" style="flex:1">
              Buy on Amazon ↗
            </a>
            ${product.source === "manual" ? `<button type="button" class="btn btn-secondary" data-delete-manual="${escapeHtml(product.asin)}">Remove</button>` : ""}
          </div>
        </div>
      </div>
    `;
    $("#productModal").showModal();
  }

  function openCompareModal() {
    const products = state.products.filter((p) => state.compareIds.includes(p.asin));
    if (products.length < 2) {
      showToast("Select at least 2 products to compare.");
      return;
    }

    $("#compareModalBody").innerHTML = `
      <div class="compare-table-wrap">
        <table class="compare-table">
          <thead>
            <tr>
              <th>Attribute</th>
              ${products.map((p) => `<th>${escapeHtml(p.title)}</th>`).join("")}
            </tr>
          </thead>
          <tbody>
            <tr>
              <th>ASIN</th>
              ${products.map((p) => `<td><code>${escapeHtml(p.asin)}</code></td>`).join("")}
            </tr>
            <tr>
              <th>Brand</th>
              ${products.map((p) => `<td>${escapeHtml(p.brand || "—")}</td>`).join("")}
            </tr>
            <tr>
              <th>Price</th>
              ${products.map((p) => `<td>${p.price != null ? `<strong>${formatPrice(p.price)}</strong>` : "Check on Amazon.in"}</td>`).join("")}
            </tr>
            <tr>
              <th>Rating</th>
              ${products.map((p) => `<td>${p.rating != null ? `★ ${p.rating.toFixed(1)}` : "—"}</td>`).join("")}
            </tr>
            <tr>
              <th>Buy</th>
              ${products.map((p) => `<td><a href="${escapeHtml(buildAffiliateUrl(p))}" target="_blank" rel="sponsored noopener noreferrer" class="btn btn-amazon btn-sm">Buy on Amazon ↗</a></td>`).join("")}
            </tr>
          </tbody>
        </table>
      </div>
    `;
    $("#compareModal").showModal();
  }

  function openSavedModal() {
    const saved = state.products.filter((p) => state.savedIds.has(p.asin));
    $("#savedModalBody").innerHTML =
      saved.length === 0
        ? `<p class="form-help">No saved items yet. Click ♡ on any product card to save it.</p>`
        : `<div class="form-stack">${saved
            .map(
              (p) => `
            <div style="display:flex;align-items:center;justify-content:space-between;gap:1rem;padding:0.75rem;border:1px solid var(--border);border-radius:10px">
              <div>
                <strong>${escapeHtml(p.title)}</strong>
                <div class="field-hint">ASIN: ${escapeHtml(p.asin)} • ${p.price != null ? formatPrice(p.price) : "Check on Amazon.in"}</div>
              </div>
              <div style="display:flex;gap:0.5rem">
                <a href="${escapeHtml(buildAffiliateUrl(p))}" target="_blank" rel="sponsored noopener noreferrer" class="btn btn-amazon btn-sm">Buy ↗</a>
                <button type="button" class="btn btn-secondary btn-sm" data-toggle-save="${escapeHtml(p.asin)}">Remove</button>
              </div>
            </div>`
            )
            .join("")}</div>`;
    $("#savedModal").showModal();
  }

  function openApiModal() {
    const statusEl = $("#apiModalStatus");
    if (!state.backendOnline) {
      statusEl.className = "api-banner api-banner-warn";
      statusEl.innerHTML = "Backend server is offline. Run <code>node server.js</code> with your Creators API credentials in <code>.env</code>.";
      statusEl.hidden = false;
    } else if (!state.apiConfigured) {
      statusEl.className = "api-banner api-banner-warn";
      statusEl.innerHTML = "Set <code>AMAZON_CREATOR_CLIENT_ID</code> and <code>AMAZON_CREATOR_CLIENT_SECRET</code> in <code>.env</code> and restart <code>node server.js</code>.";
      statusEl.hidden = false;
    } else {
      statusEl.hidden = true;
    }
    $("#apiModal").showModal();
  }

  function updateApiOpTab(op) {
    state.apiOp = op;
    $$("#apiOpTabs .tab-btn").forEach((b) => b.classList.toggle("active", b.dataset.apiOp === op));
    const labels = {
      search: ["Search Keywords *", "e.g., iQOO 5G mobile or Sony headphones", "Calls Amazon Creators API SearchItems."],
      items: ["ASIN(s) (comma-separated, up to 10) *", "e.g., B0H1JG89ZB, B09XS7JWHH", "Calls Amazon Creators API GetItems."],
      variations: ["Parent ASIN *", "e.g., B0H1JG89ZB", "Calls Amazon Creators API GetVariations."]
    };
    const [lbl, ph, hint] = labels[op];
    $("#apiInputLabel").textContent = lbl;
    $("#apiInputValue").placeholder = ph;
    $("#apiInputHint").innerHTML = hint;
  }

  // === Events ===
  function bindEvents() {
    $("#themeToggleBtn").addEventListener("click", cycleTheme);

    $("#searchInput").addEventListener("input", (e) => {
      state.search = e.target.value;
      $("#clearSearchBtn").hidden = !state.search;
      renderCatalog();
    });

    $("#clearSearchBtn").addEventListener("click", () => {
      state.search = "";
      $("#searchInput").value = "";
      $("#clearSearchBtn").hidden = true;
      renderCatalog();
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "/" && document.activeElement.tagName !== "INPUT" && document.activeElement.tagName !== "TEXTAREA") {
        e.preventDefault();
        $("#searchInput").focus();
      }
    });

    $("#categoryTabs").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-category]");
      if (!btn) return;
      state.category = btn.dataset.category;
      $$("#categoryTabs .tab-btn").forEach((b) => {
        const active = b === btn;
        b.classList.toggle("active", active);
        b.setAttribute("aria-selected", String(active));
      });
      renderCatalog();
    });

    $("#brandPills").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-brand]");
      if (!btn) return;
      state.brand = btn.dataset.brand;
      renderBrandPills();
      renderCatalog();
    });

    $("#priceFilter").addEventListener("change", (e) => {
      state.priceRange = e.target.value;
      renderCatalog();
    });

    $("#sortSelect").addEventListener("change", (e) => {
      state.sort = e.target.value;
      renderCatalog();
    });

    $("#resetFiltersBtn").addEventListener("click", () => {
      state.category = "all";
      state.brand = "all";
      state.priceRange = "all";
      state.sort = "featured";
      state.search = "";
      $("#searchInput").value = "";
      $("#clearSearchBtn").hidden = true;
      $("#priceFilter").value = "all";
      $("#sortSelect").value = "featured";
      $$("#categoryTabs .tab-btn").forEach((b) => b.classList.toggle("active", b.dataset.category === "all"));
      renderBrandPills();
      renderCatalog();
    });

    document.addEventListener("click", async (e) => {
      const quick = e.target.closest("[data-quick-cat]");
      if (quick) $(`#categoryTabs [data-category="${quick.dataset.quickCat}"]`)?.click();

      const openProd = e.target.closest("[data-open-product]");
      if (openProd) openProductModal(openProd.dataset.openProduct);

      const saveBtn = e.target.closest("[data-toggle-save]");
      if (saveBtn) {
        const asin = saveBtn.dataset.toggleSave;
        if (state.savedIds.has(asin)) state.savedIds.delete(asin);
        else state.savedIds.add(asin);
        localStorage.setItem(STORAGE_KEYS.SAVED, JSON.stringify([...state.savedIds]));
        updateBadgesAndTray();
        renderCatalog();
        if ($("#savedModal").open) openSavedModal();
      }

      const compBtn = e.target.closest("[data-toggle-compare]");
      if (compBtn) {
        const asin = compBtn.dataset.toggleCompare;
        if (state.compareIds.includes(asin)) {
          state.compareIds = state.compareIds.filter((i) => i !== asin);
        } else {
          if (state.compareIds.length >= 3) return showToast("Compare up to 3 products.");
          state.compareIds.push(asin);
        }
        localStorage.setItem(STORAGE_KEYS.COMPARE, JSON.stringify(state.compareIds));
        updateBadgesAndTray();
        renderCatalog();
      }

      const delBtn = e.target.closest("[data-delete-manual]");
      if (delBtn) {
        const asin = delBtn.dataset.deleteManual;
        if (state.backendOnline) {
          await fetch(`/api/manual-products/${encodeURIComponent(asin)}`, { method: "DELETE" });
        } else {
          const list = loadJson(STORAGE_KEYS.LOCAL_MANUAL, []).filter((p) => p.asin !== asin);
          localStorage.setItem(STORAGE_KEYS.LOCAL_MANUAL, JSON.stringify(list));
        }
        $("#productModal").close();
        showToast(`Removed ${asin}`);
        await loadProducts();
      }

      const thumbBtn = e.target.closest("[data-thumb-src]");
      if (thumbBtn) {
        const src = thumbBtn.dataset.thumbSrc;
        const main = $("#detailMainVisual");
        if (main) main.innerHTML = `<img src="${escapeHtml(src)}" alt="Product view" />`;
        $$(".thumb-btn").forEach((b) => b.classList.toggle("active", b === thumbBtn));
      }

      const closeModalBtn = e.target.closest("[data-close-modal]");
      if (closeModalBtn) document.getElementById(closeModalBtn.dataset.closeModal)?.close();
    });

    $$("dialog.modal").forEach((dlg) => {
      dlg.addEventListener("click", (e) => {
        if (e.target === dlg) dlg.close();
      });
    });

    $("#openCompareBtn").addEventListener("click", openCompareModal);
    $("#launchCompareBtn").addEventListener("click", openCompareModal);
    $("#clearCompareBtn").addEventListener("click", () => {
      state.compareIds = [];
      localStorage.setItem(STORAGE_KEYS.COMPARE, "[]");
      updateBadgesAndTray();
      renderCatalog();
    });

    $("#openSavedBtn").addEventListener("click", openSavedModal);
    $("#openApiModalBtn").addEventListener("click", openApiModal);
    $("#heroApiBtn").addEventListener("click", openApiModal);
    $("#footerApiBtn").addEventListener("click", openApiModal);

    $("#openManualBtn").addEventListener("click", () => $("#manualModal").showModal());
    $("#heroManualBtn").addEventListener("click", () => $("#manualModal").showModal());
    $("#emptyManualBtn").addEventListener("click", () => $("#manualModal").showModal());
    $("#footerManualBtn").addEventListener("click", () => $("#manualModal").showModal());

    const openSettings = () => {
      $("#associateTagInput").value = state.tag;
      $("#sampleLinkPreview").textContent = `https://www.amazon.in/dp/B0H1JG89ZB?tag=${encodeURIComponent(state.tag)}`;
      $("#settingsModal").showModal();
    };
    $("#openAffiliateSettingsBtn").addEventListener("click", openSettings);
    $("#footerSettingsBtn").addEventListener("click", openSettings);

    $("#associateTagInput").addEventListener("input", (e) => {
      const t = encodeURIComponent(e.target.value.trim() || "tharun36901-21");
      $("#sampleLinkPreview").textContent = `https://www.amazon.in/dp/B0H1JG89ZB?tag=${t}`;
    });

    $("#settingsForm").addEventListener("submit", (e) => {
      e.preventDefault();
      state.tag = $("#associateTagInput").value.trim() || "tharun36901-21";
      localStorage.setItem(STORAGE_KEYS.TAG, state.tag);
      $("#settingsModal").close();
      updateBadgesAndTray();
      renderStatusBanner();
      renderSpotlight();
      renderCatalog();
      showToast(`Saved tag: ${state.tag}`);
    });

    $("#apiOpTabs").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-api-op]");
      if (btn) updateApiOpTab(btn.dataset.apiOp);
    });

    $("#apiForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const val = $("#apiInputValue").value.trim();
      const category = $("#apiCategory").value;
      const btn = $("#apiSubmitBtn");
      btn.disabled = true;
      btn.textContent = "Querying Amazon...";

      try {
        let endpoint = "/api/amazon/search";
        let payload = { keywords: val, category };
        if (state.apiOp === "items") {
          endpoint = "/api/amazon/items";
          payload = { asins: val.split(",").map((s) => s.trim()), category };
        } else if (state.apiOp === "variations") {
          endpoint = "/api/amazon/variations";
          payload = { asin: val, category };
        }

        const res = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || `API Error (${res.status})`);

        $("#apiModal").close();
        showToast(`Imported ${data.items?.length || 0} live Amazon products`);
        await loadProducts();
      } catch (err) {
        const statusEl = $("#apiModalStatus");
        statusEl.className = "api-banner api-banner-warn";
        statusEl.textContent = err.message;
        statusEl.hidden = false;
      } finally {
        btn.disabled = false;
        btn.textContent = "Run Creators API";
      }
    });

    $("#manualUrlOrAsin").addEventListener("input", (e) => {
      const asin = extractAsin(e.target.value);
      $("#asinDetectedHint").textContent = asin
        ? `Detected unique ASIN: ${asin}`
        : "Enter a valid Amazon.in /dp/ URL or 10-character ASIN.";
    });

    let uploadedImageDataUrl = null;

    $("#manualImageUrl").addEventListener("input", (e) => {
      uploadedImageDataUrl = null;
      const url = e.target.value.trim();
      const box = $("#manualImagePreview");
      if (!url) {
        box.hidden = true;
        box.innerHTML = "";
        return;
      }
      box.hidden = false;
      box.innerHTML = `<img src="${escapeHtml(url)}" alt="Image preview" onerror="this.replaceWith(Object.assign(document.createElement('small'),{textContent:'Could not load image from this URL.'}))" />`;
    });

    $("#manualImageFile").addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        uploadedImageDataUrl = String(reader.result || "");
        $("#manualImageUrl").value = "";
        const box = $("#manualImagePreview");
        box.hidden = false;
        box.innerHTML = `<img src="${escapeHtml(uploadedImageDataUrl)}" alt="Uploaded mobile preview" />`;
      };
      reader.readAsDataURL(file);
    });

    $("#manualForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const asin = extractAsin($("#manualUrlOrAsin").value);
      if (!asin) return showToast("Valid 10-character ASIN is required.");

      const payload = {
        asin,
        title: $("#manualTitle").value.trim(),
        brand: $("#manualBrand").value.trim(),
        category: $("#manualCategory").value,
        price: $("#manualPrice").value ? Number($("#manualPrice").value) : null,
        originalPrice: $("#manualOriginalPrice").value ? Number($("#manualOriginalPrice").value) : null,
        rating: $("#manualRating").value ? Number($("#manualRating").value) : null,
        imageUrl: uploadedImageDataUrl || $("#manualImageUrl").value.trim() || null,
        highlights: $("#manualHighlights").value.split(",").map((s) => s.trim()).filter(Boolean)
      };

      try {
        if (state.backendOnline) {
          const res = await fetch("/api/manual-products", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || "Failed to save product.");
        } else {
          const existing = loadJson(STORAGE_KEYS.LOCAL_MANUAL, []);
          if (existing.some((p) => p.asin === asin)) throw new Error(`ASIN ${asin} already exists.`);
          existing.unshift({
            ...payload,
            discountPercent:
              payload.price && payload.originalPrice && payload.originalPrice > payload.price
                ? Math.round(((payload.originalPrice - payload.price) / payload.originalPrice) * 100)
                : null,
            affiliateUrl: `https://www.amazon.in/dp/${asin}?tag=${encodeURIComponent(state.tag)}`,
            source: "manual"
          });
          localStorage.setItem(STORAGE_KEYS.LOCAL_MANUAL, JSON.stringify(existing));
        }

        uploadedImageDataUrl = null;
        $("#manualForm").reset();
        $("#manualImagePreview").hidden = true;
        $("#manualImagePreview").innerHTML = "";
        $("#asinDetectedHint").textContent = "10-character ASIN will be extracted automatically.";
        $("#manualModal").close();
        showToast(`Added ${payload.title} (${asin})`);
        await loadProducts();
      } catch (err) {
        showToast(err.message);
      }
    });
  }

  applyTheme();
  bindEvents();
  loadProducts();
})();
