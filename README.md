# Lidlr Catalog Studio

A Next.js web application and multi-platform desktop packager that connects to a [Lidlr](https://github.com/Zoe8338/Lidlr) instance (such as `https://lidlr.unifiedberets.com`), fetches full paginated product assortments across selected brands, sub-brands, categories, and European markets, translates titles to English, and generates print-ready A4 retail flyer PDF catalogues—plus downloadable **`.deb`**, **`.AppImage`**, and **`.exe`** desktop builds.

---

## Features

- **Live Lidlr API Sync (Full Pagination + Image & Title Enrichment)**
  - Supports Lidlr's 19-brand/sub-brand hierarchy (`Parkside`, `Parkside Green`, `Parkside Performance`, `Silvercrest`, `Esmara`, `Crivit`, `Livergy`, `Cien`, `Dentalux`, `Livarno`, `Ultimate Speed`, etc.), product categories, and up to 26 European country markets.
  - Paginates across all available pages per `(category, country)` market (capturing full assortments rather than page 1 alone).
  - Scrapes listing cards and product detail pages to resolve missing product photos and retrieve English headlines (`<h1>` vs native `.orig` titles).
  - Includes a built-in sample catalogue fallback and JSON/CSV paste/upload importer.
- **Retail Flyer PDF Export (Web & Desktop)**
  - Browser export powered by `jspdf` (`A4`, `2x3` or `3x3` grid, cover directory page, category & brand banners, aspect-safe image framing, and bold lowest-price country badges in EUR-equivalent).
  - Desktop export powered by Python + ReportLab + Pillow with `DejaVuSans` Unicode font support (`€`, `zł`, `Kč`, `лв`, `£`).
- **One-Click Native Desktop Package Builders (Pure Node.js)**
  - **Linux `.deb`** (`POST /api/deb`): Debian `ar` + `.tar.gz` package with `DEBIAN/control` (`Replaces:` for seamless in-place upgrades), AppStream `.metainfo.xml`, MIT `copyright`, `.desktop` entry, and GTK3/Tkinter desktop GUI.
  - **Linux `.AppImage`** (`POST /api/appimage`): Zero-FUSE ELF64 `x86_64` self-extracting runtime (`--appimage-version`, `--appimage-extract`, automatic `~/.local/share/lidlr-catalog/appimage-venv` dependency fallback if `reportlab`/`Pillow` are not installed system-wide).
  - **Windows `.exe`** (`POST /api/exe`): Native Windows x64 PE32+ launcher that unpacks the desktop app into `%LOCALAPPDATA%\LidlrCatalogStudio`, verifies/installs Python 3 + `reportlab` + `pillow` cleanly into a local venv on first launch, and opens the Tkinter GUI.

---

## Project Structure

```text
├── app/
│   ├── api/
│   │   ├── appimage/route.ts       # Builds downloadable x86_64 .AppImage binaries
│   │   ├── deb/route.ts            # Builds downloadable Debian/Ubuntu .deb packages
│   │   ├── exe/route.ts            # Builds downloadable Windows x64 PE32+ .exe binaries
│   │   └── lidlr/
│   │       ├── fetch/route.ts      # Paginated Lidlr JSON + HTML scraper & facet resolver
│   │       ├── enrich/route.ts     # Batched product detail English title & image lookup
│   │       └── image/route.ts      # Same-origin CORS-safe product image proxy
│   ├── layout.tsx                  # Root layout & Google Fonts (Plus Jakarta Sans, Inter, JetBrains Mono)
│   └── page.tsx                    # Studio entry page
├── components/
│   ├── CatalogStudio.tsx           # Main workspace state, filters, sync orchestrator & localStorage persistence
│   ├── FlyerPreview.tsx            # Interactive A4 retail flyer sheet preview
│   ├── ApiDataPanel.tsx            # Lidlr API endpoint configuration & custom JSON/CSV loader
│   └── DebPackagePanel.tsx         # Desktop packager UI (.deb, .AppImage, .exe) & source inspector
├── lib/
│   ├── appimage-builder.ts         # ELF64 + tar.gz AppImage binary generator
│   ├── deb-builder.ts              # Pure TypeScript ar/tar.gz .deb archive builder
│   ├── exe-builder.ts              # Pure TypeScript PE32+ x86_64 .exe builder
│   ├── deb-python-templates.ts     # Desktop Python GTK3/Tkinter app, ReportLab PDF generator, AppRun, PS1 & Debian metadata
│   ├── lidlr-normalizer.ts         # Generic JSON/CSV Lidlr feed normalizer & currency helper
│   ├── lidlr-scraper.ts            # Shared URL validator, HTML entity decoder & Lidlr parser
│   ├── package-config.ts           # Shared desktop package config sanitizer
│   ├── pdf-exporter.ts             # Client-side jsPDF A4 retail catalogue renderer
│   ├── sample-catalog.ts           # Brand hierarchy, EU country matrix, categories & offline sample items
│   └── types.ts                    # Shared TypeScript interfaces
├── .env.example                    # Environment variable template
├── next.config.ts                  # Next.js configuration
└── package.json                    # Dependencies and scripts
```

---

## Prerequisites & Environment Setup

### Web Application
- **Node.js** 20+ and **npm** (or **bun**)
- No API keys are required for core operation (`lidlr.unifiedberets.com` and `.deb`/`.AppImage`/`.exe` builders run without external binaries or secrets).

Copy `.env.example` if deploying custom environment variables:

```bash
cp .env.example .env.local
```

---

## Local Development

Install dependencies and start the development server on port `3000`:

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

Verify TypeScript build and linting before pushing:

```bash
npm run lint
npm run build
```

---

## Deployment Guide

Because `.deb`, `.AppImage`, and `.exe` packaging is implemented in pure TypeScript (`Buffer` + Node `zlib`), **no system tools (`dpkg-deb`, `mksquashfs`, `mingw`, or `gcc`) are required at runtime**. You can deploy anywhere Node.js runs.

### 1. Deploy as a Node.js Server / VM / Docker Container

```bash
npm ci
npm run build
PORT=3000 npm run start
```

Example `Dockerfile`:

```dockerfile
FROM node:20-slim AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:20-slim
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/public ./public
COPY --from=builder /app/package*.json ./
COPY --from=builder /app/node_modules ./node_modules
EXPOSE 3000
CMD ["npm", "run", "start"]
```

### 2. Deploy to Cloud Run

```bash
gcloud run deploy lidlr-catalog-studio \
  --source . \
  --platform managed \
  --region europe-west1 \
  --allow-unauthenticated \
  --port 3000
```

> **Note on timeouts:** Large multi-country Lidlr syncs fetch paginated pages gently to avoid rate limits. Set your server/Cloud Run request timeout to at least `60s` (Cloud Run default is `300s`).

### 3. Deploy to Vercel

1. Push this repository to GitHub.
2. Import the repository in [Vercel](https://vercel.com) (framework preset: **Next.js**).
3. Deploy — all `/api/*` routes run as Node.js serverless functions (`app/api/lidlr/*`, `app/api/deb`, `app/api/appimage`, `app/api/exe`).
   - If you sync very large brands across many countries on Vercel Hobby (10s default function timeout), either upgrade to Pro (`maxDuration = 60`) or narrow categories/countries per sync—or use the downloaded desktop app (`.deb` / `.AppImage` / `.exe`), which queries Lidlr directly from your computer with no serverless timeout!

---

## Connecting to Lidlr

1. Open the **API & Data** tab (or **Lidlr API Source** card in **Catalog Builder**).
2. Enter your Lidlr URL (default: `https://lidlr.unifiedberets.com`, products path: `/api/products`).
3. Select the **Brands**, **Categories** (optional), and **Country Prices** you want, then click **Sync Live Data**.
4. Switch to **Flyer Preview** to inspect pages, or click **Export Catalog PDF** to download the A4 catalogue.

---

## Installing & Using Desktop Packages

Go to the **Desktop App** tab in the web UI, review your package name, version, maintainer, and active Lidlr presets, and download any format:

### Ubuntu / Debian (`.deb`)
```bash
sudo apt install ./lidlr-catalog-studio_1.2.0_all.deb
```
Launch from your application menu (**Lidlr Catalog Studio**) or run `lidlr-catalog` in a terminal. Downloading a newer version with the same package name upgrades in place while preserving saved settings in `~/.config/lidlr-catalog/settings.json`.

### Universal Linux (`.AppImage`)
```bash
chmod +x lidlr-catalog-studio_1.2.0_x86_64.AppImage
./lidlr-catalog-studio_1.2.0_x86_64.AppImage
```
Supported flags:
- `--appimage-version` — prints runtime version
- `--appimage-extract` — extracts AppDir files into `./squashfs-root/`

Does **not** require `libfuse2`. If `python3-reportlab` or `python3-pil` are missing globally, it automatically provisions a user-local virtual environment in `~/.local/share/lidlr-catalog/appimage-venv` on first launch.

### Windows 10 / 11 (`.exe`)
Double-click `lidlr-catalog-studio_1.2.0_win64.exe` (or run `.\lidlr-catalog-studio_1.2.0_win64.exe` from PowerShell):
- Extracts desktop files into `%LOCALAPPDATA%\LidlrCatalogStudio`.
- Locates Python 3 (or prompts/attempts automatic installation via `winget` if absent).
- Installs `reportlab` and `pillow` into a local virtual environment on first run and opens the Tkinter GUI.

---

## Pushing to GitHub

Before pushing, ensure no temporary build artifacts are committed (`.next/` and `node_modules/` are ignored via `.gitignore`):

```bash
git status
git add .
git commit -m "Add multi-platform desktop packagers (.deb, .AppImage, .exe) and README"
git push origin main
```

---

## License

MIT
