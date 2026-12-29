# Project Atlantis

A permanent, zero-cost study materials archive built for the **Faculty of Computers and Information, Mansoura University**, powered by **Cloudflare Pages**, **Cloudflare Workers**, and **Cloudflare R2**.

> **Live Demo:** ([https://project-atlantis.pages.dev/](https://project-atlantis.pages.dev/)) *(replace with your deployed Cloudflare Pages URL)*

---

## Features

- **Zero-Cost Hosting:** Runs entirely on Cloudflare's free tier (Pages + Workers + 10 GB R2 storage).
- **Dark-Slate HUD Interface:** Responsive `#0E1117` glassmorphism UI with smooth English (**LTR**) and Arabic (**RTL**) switching.
- **Dynamic Folder Tree:** Collapsible sidebar tree fetched live from `${API_BASE}/api/tree`.
- **Browser History Guard:** Integrated `popstate` + root sentinel so the Back button closes overlays, clears search, and navigates up folders before leaving the app.
- **Instant In-Browser Previewer:** Preview **PDF**, **SVG**, **images**, **videos** (with HTTP Range streaming), and **Markdown** files without leaving the page.
- **Zoom & Grid Background Controls:** Inspect diagrams and transparent SVGs with zoom controls and a dark/light checkerboard toggle.
- **Auto-Rendered `README.md`:** Any folder containing a `README.md` renders it automatically above the file list.
- **Fast Client-Side Search:** Filter across course names, file names, `README.md` content, and contact cards in real time.
- **Contacts Directory:** Renders structured JSON contact cards from `contacts/` with clickable Email, WhatsApp, Telegram, Phone, and profile links, plus raw JSON inspection.
- **Mobile-First App Shell:** Sticky bottom navigation bar (**Files**, **Tree**, **Search**, **Contacts**) with safe-area inset support.

---

## Architecture (Cloudflare Free Tier)

```mermaid
flowchart LR
    U["Student Browser (Desktop / Mobile)"] --> P["Cloudflare Pages (frontend/index.html)"]
    P -->|"GET /api/tree & /api/file?key=..."| W["Cloudflare Worker (worker/worker.js)"]
    W -->|"env.ATLANTIS_BUCKET"| R["Cloudflare R2 Bucket (content/ & contacts/)"]
    A["Admin Machine"] -->|"rclone sync"| R
```

- **Cloudflare Pages** serves the single-file frontend (`frontend/index.html`) globally over HTTPS.
- **Cloudflare Workers** exposes two read-only CORS-enabled endpoints:
  - `GET /api/tree` — lists `content/` and `contacts/`, parses `README.md` files and contact JSONs, and returns a clean JSON tree.
  - `GET /api/file?key=...` — validates safe paths (`content/` or `contacts/` only) and streams objects with proper `Content-Type` headers and HTTP `Range` support.
- **Cloudflare R2** stores study materials under `content/` and contact cards under `contacts/` with zero egress fees.

---

## Project Structure

```text
project-atlantis/
├── frontend/
│   └── index.html
├── worker/
│   ├── worker.js
│   └── wrangler.toml
├── examples/
│   ├── content/
│   │   ├── README.md
│   │   └── CS2101/
│   │       └── README.md
│   └── contacts/
│       └── example_contact.json
├── .gitignore
└── README.md
```

---

## Contact JSON Schema

Place one `.json` file per instructor or teaching assistant inside `contacts/` in your R2 bucket (see [`examples/contacts/example_contact.json`](examples/contacts/example_contact.json)):

```json
{
  "name": "Dr. Example Name",
  "role": "Course Instructor - Computer Networks",
  "info": "Office 204 - Office hours Monday",
  "links": {
    "email": "example@mans.edu.eg",
    "whatsapp": "https://wa.me/201000000000"
  }
}
```

Supported link keys with automatic styling and URL normalization: `email`, `whatsapp`, `telegram`, `phone`, `linkedin`, `youtube`, and `github`.

---

## Deployment Guide

### 1. Create a Cloudflare R2 Bucket

1. Log in to your Cloudflare dashboard using your account (`YOUR_ACCOUNT_ID`).
2. Navigate to **R2 Object Storage** and create a bucket named `YOUR_BUCKET_NAME`.
3. Create two top-level folders in the bucket: `content/` and `contacts/`.

### 2. Deploy the Cloudflare Worker API

1. Update `worker/wrangler.toml` with your real bucket name:

```toml
name = "atlantis-api"
main = "worker.js"
compatibility_date = "2025-01-01"

[[r2_buckets]]
binding = "ATLANTIS_BUCKET"
bucket_name = "YOUR_BUCKET_NAME"
```

2. Deploy with Wrangler:

```bash
cd worker
npx wrangler login
npx wrangler deploy
```

3. Copy the deployed Worker URL (for example, `https://your-worker.your-subdomain.workers.dev`).

### 3. Deploy the Frontend to Cloudflare Pages

1. Open `frontend/index.html` and replace the placeholder constants:

```js
const API_BASE = "https://your-worker.your-subdomain.workers.dev";
const BUCKET_NAME = "YOUR_BUCKET_NAME";
```

2. Deploy the `frontend/` directory to Cloudflare Pages via the dashboard (Direct Upload or Git integration).

### 4. Sync Study Materials with `rclone`

Configure an `rclone` remote named `r2` pointing to your Cloudflare R2 endpoint, then sync your local archive folder:

```bash
rclone sync ./atlantis-storage r2:YOUR_BUCKET_NAME
```

Your local `./atlantis-storage/` directory should mirror the `examples/` layout:

```text
atlantis-storage/
├── content/
│   ├── README.md
│   └── CS2101/
│       ├── README.md
│       └── ...
└── contacts/
    └── example_contact.json
```

---

## Security Notice

- **Never commit** API tokens, Cloudflare Account IDs, private bucket names, `rclone.conf`, `.env` files, or private keys (`*.key`, `*.pem`).
- **Never commit** real personal phone numbers, private emails, or unconsented instructor/student contact files (`contacts/*.json` is ignored by `.gitignore` while `examples/contacts/*.json` stays tracked).
- Before publishing a fork, search your repository for real URLs, bucket names, and credentials.

---

## Credits

Created and maintained by **Nour Shady (Hackoro) — @NourShady**
