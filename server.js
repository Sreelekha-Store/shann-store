const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const ROOT_DIR = __dirname;
const DATA_DIR = path.join(ROOT_DIR, "data");
const MANUAL_PRODUCTS_PATH = path.join(DATA_DIR, "manual-products.json");
const CACHE_PATH = path.join(DATA_DIR, "cache.json");

const CATEGORY_TO_SEARCH_INDEX = {
  all: "All",
  mobiles: "Electronics",
  laptops: "Computers",
  electronics: "Electronics",
  accessories: "Electronics",
  clothing: "Apparel",
  groceries: "GroceryAndGourmetFood"
};

const VALID_CATEGORIES = new Set([
  "mobiles",
  "laptops",
  "electronics",
  "accessories",
  "clothing",
  "groceries"
]);

const CREATORS_RESOURCES = [
  "images.primary.large",
  "images.primary.medium",
  "images.variants.large",
  "images.variants.medium",
  "itemInfo.title",
  "itemInfo.byLineInfo",
  "itemInfo.features",
  "offers.listings.price",
  "offers.listings.savingBasis",
  "offersV2.listings.price",
  "customerReviews.starRating",
  "customerReviews.count",
  "detailPageURL"
];

/**
 * Load simple KEY=VALUE pairs from .env if present (without overriding existing process.env).
 */
function loadDotEnv(envPath = path.join(ROOT_DIR, ".env")) {
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, "");
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

function isValidAsin(asin) {
  return typeof asin === "string" && /^[A-Z0-9]{10}$/i.test(asin.trim());
}

function normalizeAsin(asin) {
  return String(asin || "").trim().toUpperCase();
}

function buildAffiliateUrl(asin, partnerTag, detailPageUrl) {
  const cleanAsin = normalizeAsin(asin);
  const tag = encodeURIComponent(partnerTag || "tharun36901-21");
  if (detailPageUrl) {
    try {
      const parsed = new URL(detailPageUrl);
      parsed.searchParams.set("tag", partnerTag || "tharun36901-21");
      return parsed.toString();
    } catch {
      // Fall through to canonical /dp/ link
    }
  }
  return `https://www.amazon.in/dp/${cleanAsin}?tag=${tag}`;
}

/**
 * Normalize a raw Amazon Creators API item into a clean storefront product.
 * Never fabricates missing prices, discounts, ratings, or images.
 */
function normalizeAmazonItem(item, category = "electronics", partnerTag = "tharun36901-21") {
  const asin = normalizeAsin(item?.asin || item?.ASIN);
  if (!isValidAsin(asin)) return null;

  const title = item?.itemInfo?.title?.displayValue || item?.ItemInfo?.Title?.DisplayValue || null;
  if (!title) return null;

  const brand =
    item?.itemInfo?.byLineInfo?.brand?.displayValue ||
    item?.ItemInfo?.ByLineInfo?.Brand?.DisplayValue ||
    "";

  const variantImages = (item?.images?.variants || item?.Images?.Variants || [])
    .map((v) => v?.large?.url || v?.medium?.url || v?.Large?.URL || v?.Medium?.URL)
    .filter(Boolean);

  const primaryImageUrl =
    item?.images?.primary?.large?.url ||
    item?.images?.primary?.medium?.url ||
    item?.Images?.Primary?.Large?.URL ||
    item?.Images?.Primary?.Medium?.URL ||
    variantImages[0] ||
    null;

  const images = [...new Set([primaryImageUrl, ...variantImages].filter(Boolean))];

  const listing =
    item?.offersV2?.listings?.[0] ||
    item?.offers?.listings?.[0] ||
    item?.Offers?.Listings?.[0] ||
    null;

  const priceAmount =
    listing?.price?.money?.amount ??
    listing?.price?.amount ??
    listing?.Price?.Amount ??
    null;

  const mrpAmount =
    listing?.savingBasis?.money?.amount ??
    listing?.savingBasis?.amount ??
    listing?.SavingBasis?.Amount ??
    null;

  const discountPct =
    listing?.price?.savings?.percentage ??
    listing?.Price?.Savings?.Percentage ??
    (priceAmount != null && mrpAmount != null && mrpAmount > priceAmount
      ? Math.round(((mrpAmount - priceAmount) / mrpAmount) * 100)
      : null);

  const rating = item?.customerReviews?.starRating?.value ?? null;
  const reviews = item?.customerReviews?.count ?? null;
  const features = item?.itemInfo?.features?.displayValues || item?.ItemInfo?.Features?.DisplayValues || [];

  return {
    asin,
    title,
    brand,
    category: VALID_CATEGORIES.has(category) ? category : "electronics",
    imageUrl: primaryImageUrl,
    images,
    price: typeof priceAmount === "number" ? priceAmount : null,
    originalPrice: typeof mrpAmount === "number" && mrpAmount > priceAmount ? mrpAmount : null,
    discountPercent: typeof discountPct === "number" && discountPct > 0 ? discountPct : null,
    rating: typeof rating === "number" ? rating : null,
    reviews: typeof reviews === "number" ? reviews : null,
    highlights: Array.isArray(features) ? features.slice(0, 4) : [],
    affiliateUrl: buildAffiliateUrl(asin, partnerTag, item?.detailPageURL || item?.DetailPageURL),
    source: "creators-api",
    updatedAt: new Date().toISOString()
  };
}

function readJsonArray(filePath) {
  try {
    if (!fs.existsSync(filePath)) return [];
    const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeJsonFile(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
}

function createAmazonService(options = {}) {
  const fetchImpl = options.fetch || globalThis.fetch;
  const env = options.env || process.env;
  const manualPath = options.manualPath || MANUAL_PRODUCTS_PATH;
  const cachePath = options.cachePath || CACHE_PATH;

  let tokenCache = { token: null, expiresAt: 0 };
  let lastRequestTime = 0;

  function getConfig() {
    return {
      clientId: (env.AMAZON_CREATOR_CLIENT_ID || "").trim(),
      clientSecret: (env.AMAZON_CREATOR_CLIENT_SECRET || "").trim(),
      partnerTag: (env.AMAZON_PARTNER_TAG || "tharun36901-21").trim(),
      marketplace: (env.AMAZON_MARKETPLACE || "www.amazon.in").trim(),
      tokenUrl: (env.AMAZON_TOKEN_URL || "https://api.amazon.co.uk/auth/o2/token").trim(),
      apiBase: (env.AMAZON_CREATORS_API_BASE || "https://creatorsapi.amazon").trim(),
      cacheTtlMs: Math.max(5, Number(env.CACHE_TTL_MINUTES || 60)) * 60 * 1000
    };
  }

  function isConfigured() {
    const cfg = getConfig();
    return Boolean(cfg.clientId && cfg.clientSecret && cfg.partnerTag);
  }

  async function respectRateLimit() {
    const now = Date.now();
    const waitMs = Math.max(0, 1050 - (now - lastRequestTime));
    if (waitMs > 0) {
      await new Promise((r) => setTimeout(r, waitMs));
    }
    lastRequestTime = Date.now();
  }

  async function getAccessToken() {
    const cfg = getConfig();
    if (!cfg.clientId || !cfg.clientSecret) {
      const err = new Error("Amazon Creators API credentials are not configured in backend environment variables.");
      err.statusCode = 503;
      err.code = "API_NOT_CONFIGURED";
      throw err;
    }

    if (tokenCache.token && Date.now() < tokenCache.expiresAt - 60_000) {
      return tokenCache.token;
    }

    const res = await fetchImpl(cfg.tokenUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        grant_type: "client_credentials",
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        scope: "creatorsapi::default"
      })
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.access_token) {
      const err = new Error(data.error_description || data.message || `OAuth token error (${res.status})`);
      err.statusCode = res.status || 502;
      err.code = "AMAZON_AUTH_FAILED";
      throw err;
    }

    const expiresInMs = (Number(data.expires_in) || 3600) * 1000;
    tokenCache = {
      token: data.access_token,
      expiresAt: Date.now() + expiresInMs
    };
    return tokenCache.token;
  }

  async function callCreatorsApi(apiPath, payload) {
    const cfg = getConfig();
    const token = await getAccessToken();
    await respectRateLimit();

    const res = await fetchImpl(`${cfg.apiBase}${apiPath}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "x-marketplace": cfg.marketplace
      },
      body: JSON.stringify({
        ...payload,
        partnerTag: cfg.partnerTag,
        marketplace: cfg.marketplace,
        resources: payload.resources || CREATORS_RESOURCES
      })
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = data?.errors?.[0]?.message || data?.message || `Amazon Creators API error (${res.status})`;
      const err = new Error(msg);
      err.statusCode = res.status;
      err.code = data?.errors?.[0]?.code || "AMAZON_API_ERROR";
      throw err;
    }
    return data;
  }

  function readCache() {
    try {
      if (!fs.existsSync(cachePath)) return { items: [], lastRefreshedAt: 0 };
      const parsed = JSON.parse(fs.readFileSync(cachePath, "utf8"));
      return {
        items: Array.isArray(parsed.items) ? parsed.items : [],
        lastRefreshedAt: Number(parsed.lastRefreshedAt || 0)
      };
    } catch {
      return { items: [], lastRefreshedAt: 0 };
    }
  }

  function upsertCacheItems(newItems) {
    const current = readCache();
    const byAsin = new Map();
    for (const item of current.items) {
      if (isValidAsin(item.asin)) byAsin.set(normalizeAsin(item.asin), item);
    }
    for (const item of newItems) {
      if (item && isValidAsin(item.asin)) byAsin.set(normalizeAsin(item.asin), item);
    }
    const updated = {
      items: Array.from(byAsin.values()),
      lastRefreshedAt: Date.now()
    };
    writeJsonFile(cachePath, updated);
    return updated;
  }

  async function searchItems({ keywords, category = "electronics", itemCount = 10 }) {
    if (!keywords || !String(keywords).trim()) {
      const err = new Error("Search keywords are required.");
      err.statusCode = 400;
      throw err;
    }
    const cfg = getConfig();
    const data = await callCreatorsApi("/catalog/v1/searchItems", {
      keywords: String(keywords).trim(),
      searchIndex: CATEGORY_TO_SEARCH_INDEX[category] || "All",
      itemCount: Math.min(10, Math.max(1, Number(itemCount) || 10))
    });

    const rawItems = data?.searchResult?.items || data?.SearchResult?.Items || [];
    const normalized = rawItems
      .map((item) => normalizeAmazonItem(item, category, cfg.partnerTag))
      .filter(Boolean);

    upsertCacheItems(normalized);
    return normalized;
  }

  async function getItems({ asins, category = "electronics" }) {
    const cleanAsins = [...new Set((asins || []).map(normalizeAsin).filter(isValidAsin))].slice(0, 10);
    if (cleanAsins.length === 0) {
      const err = new Error("Provide at least one valid 10-character ASIN.");
      err.statusCode = 400;
      throw err;
    }
    const cfg = getConfig();
    const data = await callCreatorsApi("/catalog/v1/getItems", {
      itemIds: cleanAsins,
      itemIdType: "ASIN"
    });

    const rawItems = data?.itemsResult?.items || data?.ItemsResult?.Items || [];
    const normalized = rawItems
      .map((item) => normalizeAmazonItem(item, category, cfg.partnerTag))
      .filter(Boolean);

    upsertCacheItems(normalized);
    return normalized;
  }

  async function getVariations({ asin, category = "electronics" }) {
    const cleanAsin = normalizeAsin(asin);
    if (!isValidAsin(cleanAsin)) {
      const err = new Error("A valid 10-character parent ASIN is required.");
      err.statusCode = 400;
      throw err;
    }
    const cfg = getConfig();
    const data = await callCreatorsApi("/catalog/v1/getVariations", {
      asin: cleanAsin
    });

    const rawItems = data?.variationsResult?.items || data?.VariationsResult?.Items || [];
    const normalized = rawItems
      .map((item) => normalizeAmazonItem(item, category, cfg.partnerTag))
      .filter(Boolean);

    upsertCacheItems(normalized);
    return normalized;
  }

  async function refreshStaleCacheIfNeeded() {
    if (!isConfigured()) return;
    const cfg = getConfig();
    const cache = readCache();
    if (cache.items.length === 0) return;
    if (Date.now() - cache.lastRefreshedAt < cfg.cacheTtlMs) return;

    const asins = cache.items.map((i) => i.asin).filter(isValidAsin);
    for (let i = 0; i < asins.length; i += 10) {
      const batch = asins.slice(i, i + 10);
      await getItems({ asins: batch });
    }
  }

  function listManualProducts() {
    const cfg = getConfig();
    return readJsonArray(manualPath).map((p) => ({
      ...p,
      asin: normalizeAsin(p.asin),
      affiliateUrl: buildAffiliateUrl(p.asin, cfg.partnerTag, p.affiliateUrl),
      source: "manual"
    }));
  }

  function addManualProduct(input) {
    const asin = normalizeAsin(input.asin);
    if (!isValidAsin(asin)) {
      const err = new Error("A unique 10-character Amazon ASIN (e.g. B0H1JG89ZB) is required.");
      err.statusCode = 400;
      throw err;
    }
    const title = String(input.title || "").trim();
    if (!title) {
      const err = new Error("Product title is required.");
      err.statusCode = 400;
      throw err;
    }
    const category = VALID_CATEGORIES.has(input.category) ? input.category : "mobiles";
    const existing = readJsonArray(manualPath);
    if (existing.some((p) => normalizeAsin(p.asin) === asin)) {
      const err = new Error(`Product with ASIN ${asin} already exists.`);
      err.statusCode = 409;
      throw err;
    }

    const price = input.price !== "" && input.price != null ? Number(input.price) : null;
    const originalPrice = input.originalPrice !== "" && input.originalPrice != null ? Number(input.originalPrice) : null;
    const rating = input.rating !== "" && input.rating != null ? Number(input.rating) : null;
    const reviews = input.reviews !== "" && input.reviews != null ? Number(input.reviews) : null;

    if (price != null && (!Number.isFinite(price) || price <= 0)) {
      const err = new Error("Price must be a positive number when provided.");
      err.statusCode = 400;
      throw err;
    }

    const discountPercent =
      price != null && originalPrice != null && originalPrice > price
        ? Math.round(((originalPrice - price) / originalPrice) * 100)
        : null;

    const cfg = getConfig();
    const record = {
      asin,
      title,
      brand: String(input.brand || "").trim(),
      category,
      imageUrl: String(input.imageUrl || "").trim() || null,
      price,
      originalPrice: originalPrice != null && price != null && originalPrice > price ? originalPrice : null,
      discountPercent,
      rating: rating != null && Number.isFinite(rating) && rating >= 0 && rating <= 5 ? rating : null,
      reviews: reviews != null && Number.isFinite(reviews) && reviews >= 0 ? reviews : null,
      highlights: Array.isArray(input.highlights)
        ? input.highlights.map((s) => String(s).trim()).filter(Boolean).slice(0, 4)
        : [],
      affiliateUrl: buildAffiliateUrl(asin, cfg.partnerTag),
      source: "manual",
      updatedAt: new Date().toISOString()
    };

    existing.unshift(record);
    writeJsonFile(manualPath, existing);
    return record;
  }

  function removeManualProduct(asin) {
    const clean = normalizeAsin(asin);
    const existing = readJsonArray(manualPath);
    const next = existing.filter((p) => normalizeAsin(p.asin) !== clean);
    if (next.length === existing.length) return false;
    writeJsonFile(manualPath, next);
    return true;
  }

  async function getAllCatalogProducts() {
    let refreshError = null;
    try {
      await refreshStaleCacheIfNeeded();
    } catch (err) {
      refreshError = err.message;
    }

    const cache = readCache();
    const manual = listManualProducts();
    const byAsin = new Map();

    // Live API items take precedence over manual duplicates by ASIN
    for (const item of manual) {
      if (isValidAsin(item.asin)) byAsin.set(item.asin, item);
    }
    for (const item of cache.items) {
      if (isValidAsin(item.asin)) byAsin.set(normalizeAsin(item.asin), item);
    }

    return {
      products: Array.from(byAsin.values()),
      apiConfigured: isConfigured(),
      partnerTag: getConfig().partnerTag,
      lastRefreshedAt: cache.lastRefreshedAt || null,
      refreshError
    };
  }

  return {
    getConfig,
    isConfigured,
    searchItems,
    getItems,
    getVariations,
    listManualProducts,
    addManualProduct,
    removeManualProduct,
    getAllCatalogProducts
  };
}

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml"
};

function sendJson(res, statusCode, data) {
  res.writeHead(statusCode, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 1_000_000) {
        reject(Object.assign(new Error("Payload too large"), { statusCode: 413 }));
        req.destroy();
      }
    });
    req.on("end", () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(Object.assign(new Error("Invalid JSON body"), { statusCode: 400 }));
      }
    });
    req.on("error", reject);
  });
}

function createAppServer(service = createAmazonService()) {
  return http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    const pathname = reqUrl.pathname;

    try {
      if (pathname === "/api/health" && req.method === "GET") {
        const cfg = service.getConfig();
        return sendJson(res, 200, {
          ok: true,
          apiConfigured: service.isConfigured(),
          partnerTag: cfg.partnerTag,
          marketplace: cfg.marketplace
        });
      }

      if (pathname === "/api/products" && req.method === "GET") {
        const result = await service.getAllCatalogProducts();
        return sendJson(res, 200, result);
      }

      if (pathname === "/api/amazon/search" && req.method === "POST") {
        const body = await readBody(req);
        const items = await service.searchItems(body);
        return sendJson(res, 200, { items });
      }

      if (pathname === "/api/amazon/items" && req.method === "POST") {
        const body = await readBody(req);
        const items = await service.getItems(body);
        return sendJson(res, 200, { items });
      }

      if (pathname === "/api/amazon/variations" && req.method === "POST") {
        const body = await readBody(req);
        const items = await service.getVariations(body);
        return sendJson(res, 200, { items });
      }

      if (pathname === "/api/manual-products" && req.method === "POST") {
        const body = await readBody(req);
        const product = service.addManualProduct(body);
        return sendJson(res, 201, { product });
      }

      if (pathname.startsWith("/api/manual-products/") && req.method === "DELETE") {
        const asin = pathname.split("/").pop();
        const removed = service.removeManualProduct(asin);
        if (!removed) return sendJson(res, 404, { error: "Manual product not found." });
        return sendJson(res, 200, { removed: true });
      }

      // Static file serving for frontend assets
      const safePath = pathname === "/" ? "/index.html" : pathname;
      const fullPath = path.resolve(ROOT_DIR, `.${safePath}`);
      if (!fullPath.startsWith(ROOT_DIR) || fullPath.includes(`${path.sep}.env`) || fullPath.includes(`${path.sep}server.js`)) {
        return sendJson(res, 403, { error: "Forbidden" });
      }

      if (fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
        const ext = path.extname(fullPath);
        res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
        return fs.createReadStream(fullPath).pipe(res);
      }

      return sendJson(res, 404, { error: "Not found" });
    } catch (err) {
      const status = err.statusCode || 500;
      return sendJson(res, status, {
        error: err.message || "Internal server error",
        code: err.code || "INTERNAL_ERROR"
      });
    }
  });
}

if (require.main === module) {
  loadDotEnv();
  const port = Number(process.env.PORT || 8080);
  const server = createAppServer();
  server.listen(port, () => {
    console.log(`ShannTech server listening on http://localhost:${port}`);
  });
}

module.exports = {
  loadDotEnv,
  isValidAsin,
  normalizeAsin,
  buildAffiliateUrl,
  normalizeAmazonItem,
  createAmazonService,
  createAppServer
};
