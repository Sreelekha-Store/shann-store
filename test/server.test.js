const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const {
  isValidAsin,
  buildAffiliateUrl,
  normalizeAmazonItem,
  createAmazonService,
  createAppServer
} = require("../server.js");

function makeTempPaths() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shanntech-test-"));
  return {
    dir,
    manualPath: path.join(dir, "manual.json"),
    cachePath: path.join(dir, "cache.json")
  };
}

test("ASIN validation and affiliate URL generation", () => {
  assert.equal(isValidAsin("B0H1JG89ZB"), true);
  assert.equal(isValidAsin("invalid"), false);
  assert.equal(
    buildAffiliateUrl("b0h1jg89zb", "tharun36901-21"),
    "https://www.amazon.in/dp/B0H1JG89ZB?tag=tharun36901-21"
  );
  assert.equal(
    buildAffiliateUrl("B0H1JG89ZB", "tharun36901-21", "https://www.amazon.in/dp/B0H1JG89ZB?ref=nosim"),
    "https://www.amazon.in/dp/B0H1JG89ZB?ref=nosim&tag=tharun36901-21"
  );
});

test("normalizeAmazonItem preserves real data and never fabricates missing fields", () => {
  const full = normalizeAmazonItem(
    {
      asin: "B0H1JG89ZB",
      detailPageURL: "https://www.amazon.in/dp/B0H1JG89ZB",
      itemInfo: {
        title: { displayValue: "iQOO Z10 Lite 5G" },
        byLineInfo: { brand: { displayValue: "iQOO" } },
        features: { displayValues: ["Dimensity 6300", "6000mAh Battery"] }
      },
      images: { primary: { large: { url: "https://m.media-amazon.com/images/I/test.jpg" } } },
      offersV2: {
        listings: [{ price: { money: { amount: 16999 } }, savingBasis: { money: { amount: 27999 } } }]
      },
      customerReviews: { starRating: { value: 4.2 }, count: 819 }
    },
    "mobiles",
    "tharun36901-21"
  );

  assert.equal(full.asin, "B0H1JG89ZB");
  assert.equal(full.price, 16999);
  assert.equal(full.originalPrice, 27999);
  assert.equal(full.discountPercent, 39);
  assert.equal(full.rating, 4.2);
  assert.equal(full.affiliateUrl, "https://www.amazon.in/dp/B0H1JG89ZB?tag=tharun36901-21");

  const minimal = normalizeAmazonItem(
    {
      asin: "B09XS7JWHH",
      itemInfo: { title: { displayValue: "Sony WH-1000XM5" } }
    },
    "accessories",
    "tharun36901-21"
  );

  assert.equal(minimal.price, null);
  assert.equal(minimal.originalPrice, null);
  assert.equal(minimal.discountPercent, null);
  assert.equal(minimal.rating, null);
  assert.equal(minimal.imageUrl, null);
});

test("manual product CRUD enforces unique ASIN and non-fabricated fields", () => {
  const { manualPath, cachePath } = makeTempPaths();
  const svc = createAmazonService({ env: { AMAZON_PARTNER_TAG: "tharun36901-21" }, manualPath, cachePath });

  const added = svc.addManualProduct({
    asin: "B0H1JG89ZB",
    title: "iQOO Z10 Lite 5G",
    brand: "iQOO",
    category: "mobiles"
  });

  assert.equal(added.asin, "B0H1JG89ZB");
  assert.equal(added.price, null);
  assert.equal(added.affiliateUrl, "https://www.amazon.in/dp/B0H1JG89ZB?tag=tharun36901-21");

  assert.throws(() => svc.addManualProduct({ asin: "B0H1JG89ZB", title: "Dup" }), /already exists/);
  assert.throws(() => svc.addManualProduct({ asin: "BAD", title: "Bad" }), /unique 10-character/);

  assert.equal(svc.removeManualProduct("B0H1JG89ZB"), true);
  assert.equal(svc.listManualProducts().length, 0);
});

test("returns 503 API_NOT_CONFIGURED when Creators API credentials are missing", async () => {
  const { manualPath, cachePath } = makeTempPaths();
  const svc = createAmazonService({ env: { AMAZON_PARTNER_TAG: "tharun36901-21" }, manualPath, cachePath });
  await assert.rejects(() => svc.searchItems({ keywords: "iQOO" }), (err) => err.code === "API_NOT_CONFIGURED");
});

test("HTTP server supports SearchItems, GetItems, GetVariations with mocked Creators API", async () => {
  const { manualPath, cachePath } = makeTempPaths();

  const mockFetch = async (url) => {
    if (String(url).includes("/auth/o2/token")) {
      return new Response(JSON.stringify({ access_token: "tok_123", expires_in: 3600 }), { status: 200 });
    }
    if (String(url).includes("/catalog/v1/searchItems")) {
      return new Response(
        JSON.stringify({
          searchResult: {
            items: [
              {
                asin: "B0H1JG89ZB",
                itemInfo: { title: { displayValue: "iQOO Z10 Lite 5G" } }
              }
            ]
          }
        }),
        { status: 200 }
      );
    }
    if (String(url).includes("/catalog/v1/getItems")) {
      return new Response(
        JSON.stringify({
          itemsResult: {
            items: [
              {
                asin: "B09XS7JWHH",
                itemInfo: { title: { displayValue: "Sony WH-1000XM5" } }
              }
            ]
          }
        }),
        { status: 200 }
      );
    }
    if (String(url).includes("/catalog/v1/getVariations")) {
      return new Response(
        JSON.stringify({
          variationsResult: {
            items: [
              {
                asin: "B0D7VGCPDL",
                itemInfo: { title: { displayValue: "OnePlus Nord 4 5G" } }
              }
            ]
          }
        }),
        { status: 200 }
      );
    }
    return new Response("Not found", { status: 404 });
  };

  const svc = createAmazonService({
    fetch: mockFetch,
    env: {
      AMAZON_CREATOR_CLIENT_ID: "cid",
      AMAZON_CREATOR_CLIENT_SECRET: "csec",
      AMAZON_PARTNER_TAG: "tharun36901-21"
    },
    manualPath,
    cachePath
  });

  const server = createAppServer(svc);
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    const sRes = await fetch(`${base}/api/amazon/search`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ keywords: "iQOO", category: "mobiles" })
    });
    assert.equal(sRes.status, 200);
    const sJson = await sRes.json();
    assert.equal(sJson.items[0].asin, "B0H1JG89ZB");

    const gRes = await fetch(`${base}/api/amazon/items`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ asins: ["B09XS7JWHH"], category: "accessories" })
    });
    assert.equal(gRes.status, 200);

    const vRes = await fetch(`${base}/api/amazon/variations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ asin: "B0D7VGCPDL", category: "mobiles" })
    });
    assert.equal(vRes.status, 200);

    const pRes = await fetch(`${base}/api/products`);
    const pJson = await pRes.json();
    assert.equal(pJson.products.length, 3);
    assert.equal(pJson.apiConfigured, true);
  } finally {
    server.close();
  }
});

test("multi-brand mobile normalization (iQOO, POCO, Vivo, Samsung, OnePlus) preserves unique ASINs & images", () => {
  const samples = [
    { brand: "iQOO", asin: "B0H1JG89ZB", title: "iQOO Z10 Lite 5G (Titanium Blue, 4GB RAM, 64GB)", img: "https://m.media-amazon.com/images/I/iqoo-z10-lite.jpg" },
    { brand: "POCO", asin: "B0DLW1L5PR", title: "POCO C85X 5G (Emerald Green, 4GB RAM, 64GB)", img: "https://m.media-amazon.com/images/I/poco-c85x.jpg" },
    { brand: "vivo", asin: "B0F2HCGXTB", title: "vivo T5 Lite 5G (Twilight Shadow, 4GB RAM, 128GB)", img: "https://m.media-amazon.com/images/I/vivo-t5-lite.jpg" },
    { brand: "Samsung", asin: "B0D7Z8FJZ9", title: "Samsung Galaxy M35 5G (DayBreak Blue, 8GB RAM, 128GB)", img: "https://m.media-amazon.com/images/I/samsung-m35.jpg" },
    { brand: "OnePlus", asin: "B0D7VGCPDL", title: "OnePlus Nord 4 5G (Obsidian Midnight, 12GB RAM, 256GB)", img: null }
  ];

  const normalized = samples.map((s) =>
    normalizeAmazonItem(
      {
        asin: s.asin,
        itemInfo: {
          title: { displayValue: s.title },
          byLineInfo: { brand: { displayValue: s.brand } }
        },
        images: s.img ? { primary: { large: { url: s.img } } } : undefined
      },
      "mobiles",
      "tharun36901-21"
    )
  );

  const asins = new Set(normalized.map((p) => p.asin));
  const imgs = normalized.map((p) => p.imageUrl).filter(Boolean);
  assert.equal(asins.size, 5);
  assert.equal(new Set(imgs).size, 4);
  assert.equal(normalized[4].imageUrl, null);
  for (const p of normalized) {
    assert.match(p.asin, /^[A-Z0-9]{10}$/);
    assert.ok(p.affiliateUrl.includes("tag=tharun36901-21"));
  }
});
