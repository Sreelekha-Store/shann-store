# ShannTech — Amazon Associate Electronics & Mobile Storefront

A responsive, zero-dependency affiliate shopping website built for **Amazon Associates**, pre-loaded with curated flagship smartphones and top-brand electronics.

## Features
- **Amazon Associate Link Engine**: Automatically appends your Associate Tracking ID (`?tag=yourtag-20`) to every product link, with support for `amazon.com`, `amazon.in`, `amazon.co.uk`, `amazon.de`, and `amazon.ca`.
- **Direct ASIN & Smart Search Modes**: Switch between direct `/dp/ASIN` links and regional `/s?k=...` search links in **Affiliate Settings**.
- **Pre-Imported Catalog (`products.js`)**: Includes 16 flagship Mobiles (iPhone 16 Pro Max, Galaxy S25 Ultra, Pixel 9 Pro, OnePlus 13, Galaxy Z Flip6) and Top Brand Electronics (Sony WH-1000XM5, AirPods Pro 2, Bose QC Ultra, MacBook Air M3, iPad Air M2, PS5 Slim, LG UltraGear OLED, Anker Prime 250W, Logitech MX Master 3S, Canon EOS R50).
- **Import from Amazon Modal**: Paste any Amazon product URL or 10-character ASIN to auto-extract the ASIN and add new products to your storefront.
- **Side-by-Side Comparison & Wishlist**: Compare up to 3 products' specs and pricing, save favorites, and filter by category, brand, price range, or search keyword (`/`).
- **Amazon Associates Compliance**: Includes the required Associate disclosure in both the top bar and footer, plus `rel="sponsored noopener noreferrer"` on all outbound affiliate links.

## Quick Start
Open `index.html` in a browser or serve the folder locally:
```bash
python3 -m http.server 8080
```
Then click **⚙ Affiliate Settings** in the top bar to set your real Amazon Associate Tracking ID.
