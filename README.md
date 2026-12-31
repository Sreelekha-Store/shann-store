# ShannTech — Amazon.in Associates Storefront

A responsive affiliate e-commerce storefront built for **Amazon India Associates** (`tharun36901-21`), featuring a secure Node.js backend for the official **Amazon Creators API** and a manual ASIN product manager until API credentials are approved.

## Key Features
- **Official Amazon Creators API Integration (`server.js`)**:
  - OAuth 2.0 `client_credentials` token flow (`https://api.amazon.co.uk/auth/o2/token`) with automatic token caching.
  - Supports `SearchItems` (`/catalog/v1/searchItems`), `GetItems` (`/catalog/v1/getItems`), and `GetVariations` (`/catalog/v1/getVariations`) for `www.amazon.in`.
  - Automatic background cache refresh (`CACHE_TTL_MINUTES`, default 60 minutes) and 1 req/sec rate limiting.
  - Backend-only credential storage via `.env` (never exposed in frontend JavaScript or GitHub).
- **Zero Fake Data**: All placeholder/SVG product images and fabricated prices, ratings, discounts, and ASINs have been removed. Missing images and prices display honest fallbacks.
- **Manual Affiliate Product Option**: Add real Amazon.in products by unique 10-character ASIN or URL (`+ Add Product`), persisted in `data/manual-products.json` (or `localStorage` when viewing static GitHub Pages).
- **6 Categories**: Mobiles, Laptops, Electronics, Accessories, Clothing, and Groceries.
- **Compliance**: Amazon Associates disclosure in top bar and footer, plus `rel="sponsored noopener noreferrer"` on every outbound `https://www.amazon.in/dp/{ASIN}?tag=tharun36901-21` link.

## Setup & Run Locally
1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. Add your Amazon Creators API credentials from **Amazon.in Associates Central → Tools → Creators API** to `.env`:
   ```env
   AMAZON_CREATOR_CLIENT_ID=your_credential_id
   AMAZON_CREATOR_CLIENT_SECRET=your_credential_secret
   AMAZON_PARTNER_TAG=tharun36901-21
   ```
3. Start the server (Node.js 18+):
   ```bash
   node server.js
   ```
4. Open **http://localhost:8080**.

## Run Tests
```bash
node --test test/server.test.js
```
