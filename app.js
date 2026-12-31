(() => {
  const STORAGE_KEYS = {
    TAG: "shanntech_associate_tag",
    MARKETPLACE: "shanntech_marketplace",
    LINK_MODE: "shanntech_link_mode",
    IMPORTED: "shanntech_imported_products",
    SAVED: "shanntech_saved_ids",
    COMPARE: "shanntech_compare_ids",
    THEME: "shanntech_theme"
  };

  const state = {
    tag: localStorage.getItem(STORAGE_KEYS.TAG) || "tharun36901-21",
    marketplace: localStorage.getItem(STORAGE_KEYS.MARKETPLACE) || "amazon.in",
    linkMode: localStorage.getItem(STORAGE_KEYS.LINK_MODE) || "asin",
    importedProducts: loadJson(STORAGE_KEYS.IMPORTED, []),
    savedIds: new Set(loadJson(STORAGE_KEYS.SAVED, [])),
    compareIds: loadJson(STORAGE_KEYS.COMPARE, []),
    theme: localStorage.getItem(STORAGE_KEYS.THEME) || "auto",
    category: "all",
    brand: "all",
    priceRange: "all",
    sort: "featured",
    search: ""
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

  function getAllProducts() {
    return [...state.importedProducts, ...(window.DEFAULT_PRODUCTS || [])];
  }

  function buildAffiliateUrl(product) {
    const tag = encodeURIComponent(state.tag.trim() || "tharun36901-21");
    const host = `https://www.${state.marketplace}`;
    if (state.linkMode === "asin" && product.asin && /^[A-Z0-9]{10}$/i.test(product.asin)) {
      return `${host}/dp/${product.asin.toUpperCase()}?tag=${tag}`;
    }
    const q = encodeURIComponent(product.searchQuery || product.title);
    return `${host}/s?k=${q}&tag=${tag}`;
  }

  function getDiscountPct(product) {
    if (!product.originalPrice || product.originalPrice <= product.price) return 0;
    return Math.round(((product.originalPrice - product.price) / product.originalPrice) * 100);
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
    }, 2800);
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

  // === Filtering & Sorting ===
  function getFilteredProducts() {
    const q = state.search.trim().toLowerCase();
    let list = getAllProducts().filter((p) => {
      if (state.category !== "all" && p.category !== state.category) return false;
      if (state.brand !== "all" && p.brand.toLowerCase() !== state.brand.toLowerCase()) return false;
      if (state.priceRange === "under25k" && p.price >= 25000) return false;
      if (state.priceRange === "25kto70k" && (p.price < 25000 || p.price > 70000)) return false;
      if (state.priceRange === "over70k" && p.price <= 70000) return false;
      if (q) {
        const hay = `${p.title} ${p.brand} ${p.asin} ${p.category} ${(p.highlights || []).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    switch (state.sort) {
      case "price-asc":
        list.sort((a, b) => a.price - b.price);
        break;
      case "price-desc":
        list.sort((a, b) => b.price - a.price);
        break;
      case "rating":
        list.sort((a, b) => (b.rating || 0) - (a.rating || 0) || (b.reviews || 0) - (a.reviews || 0));
        break;
      case "discount":
        list.sort((a, b) => getDiscountPct(b) - getDiscountPct(a));
        break;
      default:
        break;
    }
    return list;
  }

  // === Renderers ===
  function renderBrandPills() {
    const brands = ["all", ...new Set(getAllProducts().map((p) => p.brand))];
    const container = $("#brandPills");
    container.innerHTML = brands
      .map((brand) => {
        const active = state.brand.toLowerCase() === brand.toLowerCase() ? "active" : "";
        const label = brand === "all" ? "All Brands" : escapeHtml(brand);
        return `<button type="button" class="brand-pill ${active}" data-brand="${escapeHtml(brand)}">${label}</button>`;
      })
      .join("");
  }

  function renderSpotlight() {
    const products = getAllProducts();
    const featured = products.find((p) => p.id === "iqoo-z11-lite-4-64-solar") || products[0];
    if (!featured) return;
    const discount = getDiscountPct(featured);
    const url = buildAffiliateUrl(featured);

    $("#spotlightCard").innerHTML = `
      <div class="spotlight-top">
        <span class="badge">🔥 Featured Deal</span>
        ${discount > 0 ? `<span class="badge badge-deal">Save ${discount}%</span>` : ""}
      </div>
      <div class="spotlight-visual" data-open-product="${escapeHtml(featured.id)}" role="button" tabindex="0" aria-label="View specs for ${escapeHtml(featured.title)}">
        ${window.renderDeviceArtwork(featured)}
      </div>
      <div>
        <div class="card-meta">
          <span>${escapeHtml(featured.brand)} • ${escapeHtml(featured.category.toUpperCase())}</span>
          <span>ASIN: ${escapeHtml(featured.asin)}</span>
        </div>
        <h3 class="card-title" style="margin-top:0.25rem">${escapeHtml(featured.title)}</h3>
        <p class="card-specs">${escapeHtml((featured.highlights || []).slice(0, 2).join(" • "))}</p>
      </div>
      <div class="card-pricing">
        <span class="price-now">${formatPrice(featured.price)}</span>
        ${featured.originalPrice > featured.price ? `<span class="price-was">${formatPrice(featured.originalPrice)}</span>` : ""}
      </div>
      <div class="card-actions">
        <a href="${escapeHtml(url)}" target="_blank" rel="sponsored noopener noreferrer" class="btn btn-amazon">
          Buy on Amazon ↗
        </a>
        <button type="button" class="btn btn-secondary" data-open-product="${escapeHtml(featured.id)}">Specs</button>
      </div>
    `;
  }

  function renderCatalog() {
    const filtered = getFilteredProducts();
    const grid = $("#productGrid");
    const empty = $("#emptyState");

    $("#resultsSummary").textContent = `Showing ${filtered.length} of ${getAllProducts().length} curated products`;

    if (filtered.length === 0) {
      grid.innerHTML = "";
      empty.hidden = false;
      return;
    }

    empty.hidden = true;
    grid.innerHTML = filtered
      .map((p) => {
        const discount = getDiscountPct(p);
        const isSaved = state.savedIds.has(p.id);
        const isCompare = state.compareIds.includes(p.id);
        const affUrl = buildAffiliateUrl(p);
        const stars = "★".repeat(Math.round(p.rating || 4.5)) + "☆".repeat(5 - Math.round(p.rating || 4.5));

        return `
          <article class="product-card" data-product-id="${escapeHtml(p.id)}">
            <div class="card-top">
              <div style="display:flex;gap:0.35rem;flex-wrap:wrap">
                ${p.badge ? `<span class="badge">${escapeHtml(p.badge)}</span>` : ""}
                ${discount > 0 ? `<span class="badge badge-deal">-${discount}%</span>` : ""}
              </div>
              <div class="card-icon-actions">
                <button type="button" class="mini-btn ${isCompare ? "active" : ""}" data-toggle-compare="${escapeHtml(p.id)}" aria-pressed="${isCompare}" title="Compare specs">
                  ⇄ ${isCompare ? "Added" : "Compare"}
                </button>
                <button type="button" class="mini-btn ${isSaved ? "saved-active" : ""}" data-toggle-save="${escapeHtml(p.id)}" aria-pressed="${isSaved}" aria-label="Save ${escapeHtml(p.title)}">
                  ${isSaved ? "♥" : "♡"}
                </button>
              </div>
            </div>

            <div class="card-visual" data-open-product="${escapeHtml(p.id)}" role="button" tabindex="0" aria-label="Inspect ${escapeHtml(p.title)}">
              ${window.renderDeviceArtwork(p)}
            </div>

            <div class="card-meta">
              <span>${escapeHtml(p.brand)}</span>
              <span>ASIN: ${escapeHtml(p.asin || "N/A")}</span>
            </div>

            <h3 class="card-title">${escapeHtml(p.title)}</h3>
            <p class="card-specs">${escapeHtml((p.highlights || []).join(" • "))}</p>

            <div class="card-rating">
              <span class="stars" aria-label="${p.rating || 4.5} out of 5 stars">${stars}</span>
              <span>${(p.rating || 4.5).toFixed(1)}</span>
              <span class="rating-count">(${(p.reviews || 120).toLocaleString()})</span>
            </div>

            <div class="card-pricing">
              <span class="price-now">${formatPrice(p.price)}</span>
              ${p.originalPrice > p.price ? `<span class="price-was">${formatPrice(p.originalPrice)}</span>` : ""}
            </div>

            <div class="card-actions">
              <a href="${escapeHtml(affUrl)}" target="_blank" rel="sponsored noopener noreferrer" class="btn btn-amazon">
                Buy on Amazon ↗
              </a>
              <button type="button" class="btn btn-secondary" data-open-product="${escapeHtml(p.id)}">
                Specs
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
    $("#marketplaceSelect").value = state.marketplace;

    const tray = $("#compareTray");
    const itemsEl = $("#compareTrayItems");
    if (state.compareIds.length === 0) {
      tray.hidden = true;
      return;
    }

    tray.hidden = false;
    const products = getAllProducts();
    itemsEl.innerHTML = state.compareIds
      .map((id) => {
        const p = products.find((item) => item.id === id);
        if (!p) return "";
        return `
          <span class="tray-chip">
            ${escapeHtml(p.title.slice(0, 26))}${p.title.length > 26 ? "…" : ""}
            <button type="button" data-toggle-compare="${escapeHtml(p.id)}" aria-label="Remove ${escapeHtml(p.title)} from compare">✕</button>
          </span>
        `;
      })
      .join("");
  }

  // === Modals ===
  function openProductModal(id) {
    const product = getAllProducts().find((p) => p.id === id);
    if (!product) return;

    const affUrl = buildAffiliateUrl(product);
    const discount = getDiscountPct(product);
    const specsEntries = Object.entries(product.specs || {});

    $("#modalTitle").textContent = product.title;
    $("#productModalBody").innerHTML = `
      <div class="detail-grid">
        <div class="detail-visual">${window.renderDeviceArtwork(product)}</div>
        <div>
          <div style="display:flex;gap:0.4rem;flex-wrap:wrap;margin-bottom:0.5rem">
            <span class="badge">${escapeHtml(product.brand)}</span>
            <span class="badge">ASIN: ${escapeHtml(product.asin)}</span>
            ${discount > 0 ? `<span class="badge badge-deal">Save ${discount}%</span>` : ""}
          </div>
          <div class="card-pricing" style="margin-bottom:0.75rem">
            <span class="price-now" style="font-size:1.6rem">${formatPrice(product.price)}</span>
            ${product.originalPrice > product.price ? `<span class="price-was">${formatPrice(product.originalPrice)}</span>` : ""}
          </div>
          <ul class="spec-list">
            ${(product.highlights || []).map((h) => `<li>✓ ${escapeHtml(h)}</li>`).join("")}
            ${specsEntries.map(([k, v]) => `<li><strong>${escapeHtml(k)}:</strong> ${escapeHtml(v)}</li>`).join("")}
          </ul>
          <div class="link-preview-box" style="margin-bottom:1rem">
            <span class="preview-label">Amazon Associate Link:</span>
            <code>${escapeHtml(affUrl)}</code>
          </div>
          <div style="display:flex;gap:0.6rem;flex-wrap:wrap">
            <a href="${escapeHtml(affUrl)}" target="_blank" rel="sponsored noopener noreferrer" class="btn btn-amazon" style="flex:1">
              Check Live Price on Amazon ↗
            </a>
            <button type="button" class="btn btn-secondary" data-copy-link="${escapeHtml(affUrl)}">
              Copy Link
            </button>
          </div>
        </div>
      </div>
    `;
    $("#productModal").showModal();
  }

  function openCompareModal() {
    const products = getAllProducts().filter((p) => state.compareIds.includes(p.id));
    if (products.length < 2) {
      showToast("Select at least 2 products to compare.");
      return;
    }

    const specKeys = Array.from(new Set(products.flatMap((p) => Object.keys(p.specs || {}))));

    $("#compareModalBody").innerHTML = `
      <div class="compare-table-wrap">
        <table class="compare-table">
          <thead>
            <tr>
              <th>Feature</th>
              ${products.map((p) => `<th>${escapeHtml(p.title)}</th>`).join("")}
            </tr>
          </thead>
          <tbody>
            <tr>
              <th>Brand</th>
              ${products.map((p) => `<td>${escapeHtml(p.brand)}</td>`).join("")}
            </tr>
            <tr>
              <th>Price</th>
              ${products.map((p) => `<td><strong>${formatPrice(p.price)}</strong></td>`).join("")}
            </tr>
            <tr>
              <th>Rating</th>
              ${products.map((p) => `<td>★ ${(p.rating || 4.5).toFixed(1)} (${(p.reviews || 0).toLocaleString()})</td>`).join("")}
            </tr>
            ${specKeys
              .map(
                (key) => `
              <tr>
                <th>${escapeHtml(key)}</th>
                ${products.map((p) => `<td>${escapeHtml((p.specs && p.specs[key]) || "—")}</td>`).join("")}
              </tr>`
              )
              .join("")}
            <tr>
              <th>Amazon Deal</th>
              ${products
                .map(
                  (p) => `<td><a href="${escapeHtml(buildAffiliateUrl(p))}" target="_blank" rel="sponsored noopener noreferrer" class="btn btn-amazon btn-sm">Buy on Amazon ↗</a></td>`
                )
                .join("")}
            </tr>
          </tbody>
        </table>
      </div>
    `;
    $("#compareModal").showModal();
  }

  function openSavedModal() {
    const saved = getAllProducts().filter((p) => state.savedIds.has(p.id));
    if (saved.length === 0) {
      $("#savedModalBody").innerHTML = `<p class="form-help">No saved items yet. Click the ♡ button on any product card to save it here.</p>`;
    } else {
      $("#savedModalBody").innerHTML = `
        <div class="form-stack">
          ${saved
            .map(
              (p) => `
            <div style="display:flex;align-items:center;justify-content:space-between;gap:1rem;padding:0.75rem;border:1px solid var(--border);border-radius:10px">
              <div>
                <strong>${escapeHtml(p.title)}</strong>
                <div class="field-hint">${escapeHtml(p.brand)} • ${formatPrice(p.price)}</div>
              </div>
              <div style="display:flex;gap:0.5rem">
                <a href="${escapeHtml(buildAffiliateUrl(p))}" target="_blank" rel="sponsored noopener noreferrer" class="btn btn-amazon btn-sm">Buy ↗</a>
                <button type="button" class="btn btn-secondary btn-sm" data-toggle-save="${escapeHtml(p.id)}">Remove</button>
              </div>
            </div>
          `
            )
            .join("")}
        </div>
      `;
    }
    $("#savedModal").showModal();
  }

  function openSettingsModal() {
    $("#associateTagInput").value = state.tag;
    $("#settingsMarketplace").value = state.marketplace;
    $("#linkModeSelect").value = state.linkMode;
    updateSampleLinkPreview();
    $("#settingsModal").showModal();
  }

  function updateSampleLinkPreview() {
    const tag = encodeURIComponent($("#associateTagInput").value.trim() || "tharun36901-21");
    const host = `https://www.${$("#settingsMarketplace").value}`;
    const mode = $("#linkModeSelect").value;
    $("#sampleLinkPreview").textContent =
      mode === "asin"
        ? `${host}/dp/B09XS7JWHH?tag=${tag}`
        : `${host}/s?k=Sony+WH-1000XM5&tag=${tag}`;
  }

  function extractAsin(input) {
    const trimmed = input.trim();
    const match = trimmed.match(/(?:\/dp\/|\/gp\/product\/|\/ASIN\/)([A-Z0-9]{10})/i) || trimmed.match(/\b([A-Z0-9]{10})\b/i);
    return match ? match[1].toUpperCase() : "";
  }

  // === Event Wiring ===
  function bindEvents() {
    $("#themeToggleBtn").addEventListener("click", cycleTheme);

    $("#marketplaceSelect").addEventListener("change", (e) => {
      state.marketplace = e.target.value;
      localStorage.setItem(STORAGE_KEYS.MARKETPLACE, state.marketplace);
      renderSpotlight();
      renderCatalog();
      showToast(`Marketplace switched to ${state.marketplace}`);
    });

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
      $$("#categoryTabs .tab-btn").forEach((b) => {
        const active = b.dataset.category === "all";
        b.classList.toggle("active", active);
        b.setAttribute("aria-selected", String(active));
      });
      renderBrandPills();
      renderCatalog();
    });

    // Quick category links in Hero & Footer
    document.addEventListener("click", (e) => {
      const quick = e.target.closest("[data-quick-cat]");
      if (quick) {
        const cat = quick.dataset.quickCat;
        const tab = $(`#categoryTabs [data-category="${cat}"]`);
        if (tab) tab.click();
      }

      const openProd = e.target.closest("[data-open-product]");
      if (openProd) {
        openProductModal(openProd.dataset.openProduct);
      }

      const saveBtn = e.target.closest("[data-toggle-save]");
      if (saveBtn) {
        const id = saveBtn.dataset.toggleSave;
        if (state.savedIds.has(id)) {
          state.savedIds.delete(id);
          showToast("Removed from Saved");
        } else {
          state.savedIds.add(id);
          showToast("Saved to Wishlist");
        }
        localStorage.setItem(STORAGE_KEYS.SAVED, JSON.stringify([...state.savedIds]));
        updateBadgesAndTray();
        renderCatalog();
        if ($("#savedModal").open) openSavedModal();
      }

      const compBtn = e.target.closest("[data-toggle-compare]");
      if (compBtn) {
        const id = compBtn.dataset.toggleCompare;
        if (state.compareIds.includes(id)) {
          state.compareIds = state.compareIds.filter((item) => item !== id);
        } else {
          if (state.compareIds.length >= 3) {
            showToast("Compare up to 3 products at a time.");
            return;
          }
          state.compareIds.push(id);
        }
        localStorage.setItem(STORAGE_KEYS.COMPARE, JSON.stringify(state.compareIds));
        updateBadgesAndTray();
        renderCatalog();
      }

      const copyBtn = e.target.closest("[data-copy-link]");
      if (copyBtn) {
        navigator.clipboard?.writeText(copyBtn.dataset.copyLink).then(() => {
          showToast("Affiliate link copied!");
        });
      }

      const closeModalBtn = e.target.closest("[data-close-modal]");
      if (closeModalBtn) {
        document.getElementById(closeModalBtn.dataset.closeModal)?.close();
      }
    });

    // Light dismiss for all <dialog> elements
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
    $("#openAffiliateSettingsBtn").addEventListener("click", openSettingsModal);
    $("#footerSettingsBtn").addEventListener("click", openSettingsModal);

    $("#openImportBtn").addEventListener("click", () => $("#importModal").showModal());
    $("#footerImportBtn").addEventListener("click", () => $("#importModal").showModal());

    // Auto-extract ASIN on paste/input
    $("#importUrl").addEventListener("input", (e) => {
      const asin = extractAsin(e.target.value);
      $("#asinDetectedHint").textContent = asin
        ? `Detected ASIN: ${asin}`
        : "Enter a valid Amazon /dp/ URL or 10-character ASIN.";
    });

    $("#importForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const rawUrl = $("#importUrl").value;
      const asin = extractAsin(rawUrl);
      if (!asin) {
        showToast("Could not detect a 10-character ASIN.");
        return;
      }

      const title = $("#importTitle").value.trim();
      const brand = $("#importBrand").value.trim();
      const category = $("#importCategory").value;
      const badge = $("#importBadge").value;
      const price = parseFloat($("#importPrice").value);
      const originalPrice = parseFloat($("#importOriginalPrice").value) || price;
      const highlights = $("#importHighlights")
        .value.split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const imageUrl = $("#importImageUrl").value.trim();

      const artworkMap = {
        mobiles: "phone-pro",
        audio: "headphones",
        laptops: "laptop",
        gaming: "monitor",
        accessories: "powerbank"
      };

      const newProduct = {
        id: `imported-${asin.toLowerCase()}-${Date.now()}`,
        asin,
        searchQuery: title,
        title,
        brand,
        category,
        badge,
        price,
        originalPrice,
        rating: 4.7,
        reviews: 125,
        artwork: artworkMap[category] || "phone-pro",
        accent: "#2563eb",
        imageUrl: imageUrl || undefined,
        highlights: highlights.length ? highlights : ["Imported from Amazon"],
        specs: { ASIN: asin, Brand: brand }
      };

      state.importedProducts.unshift(newProduct);
      localStorage.setItem(STORAGE_KEYS.IMPORTED, JSON.stringify(state.importedProducts));
      $("#importForm").reset();
      $("#asinDetectedHint").textContent = "ASIN will be auto-extracted from any Amazon URL.";
      $("#importModal").close();
      renderBrandPills();
      renderCatalog();
      showToast(`Imported ${title}!`);
    });

    // Settings Form
    ["associateTagInput", "settingsMarketplace", "linkModeSelect"].forEach((id) => {
      document.getElementById(id).addEventListener("input", updateSampleLinkPreview);
      document.getElementById(id).addEventListener("change", updateSampleLinkPreview);
    });

    $("#settingsForm").addEventListener("submit", (e) => {
      e.preventDefault();
      state.tag = $("#associateTagInput").value.trim() || "tharun36901-21";
      state.marketplace = $("#settingsMarketplace").value;
      state.linkMode = $("#linkModeSelect").value;
      localStorage.setItem(STORAGE_KEYS.TAG, state.tag);
      localStorage.setItem(STORAGE_KEYS.MARKETPLACE, state.marketplace);
      localStorage.setItem(STORAGE_KEYS.LINK_MODE, state.linkMode);
      $("#settingsModal").close();
      updateBadgesAndTray();
      renderSpotlight();
      renderCatalog();
      showToast(`Saved Associate Tag: ${state.tag}`);
    });

    $("#exportCatalogBtn").addEventListener("click", () => {
      const blob = new Blob([JSON.stringify(getAllProducts(), null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "shanntech-amazon-catalog.json";
      a.click();
      URL.revokeObjectURL(a.href);
      showToast("Exported catalog JSON");
    });

    $("#resetCatalogBtn").addEventListener("click", () => {
      state.importedProducts = [];
      localStorage.removeItem(STORAGE_KEYS.IMPORTED);
      renderBrandPills();
      renderCatalog();
      showToast("Cleared custom imported items");
    });
  }

  // === Init ===
  applyTheme();
  bindEvents();
  updateBadgesAndTray();
  renderBrandPills();
  renderSpotlight();
  renderCatalog();
})();
