import { jsPDF } from 'jspdf';
import { findLowestCountryCode, formatPrice } from './lidlr-normalizer';
import { BRAND_CATALOG_META, COUNTRY_MAP, doesProductBrandMatch } from './sample-catalog';
import { CatalogProduct, CatalogSettings } from './types';

interface RasterizedImage {
  dataUrl: string;
  width: number;
  height: number;
}

let cachedFontBase64: { regular: string; bold: string } | null = null;

async function arrayBufferToBase64(buf: ArrayBuffer): Promise<string> {
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function loadUnicodeFonts(doc: jsPDF): Promise<string> {
  try {
    if (!cachedFontBase64) {
      const [regRes, boldRes] = await Promise.all([
        fetch('/fonts/DejaVuSans.ttf'),
        fetch('/fonts/DejaVuSans-Bold.ttf'),
      ]);
      if (regRes.ok && boldRes.ok) {
        const [regBuf, boldBuf] = await Promise.all([
          regRes.arrayBuffer(),
          boldRes.arrayBuffer(),
        ]);
        cachedFontBase64 = {
          regular: await arrayBufferToBase64(regBuf),
          bold: await arrayBufferToBase64(boldBuf),
        };
      }
    }

    if (cachedFontBase64) {
      doc.addFileToVFS('DejaVuSans.ttf', cachedFontBase64.regular);
      doc.addFont('DejaVuSans.ttf', 'DejaVuSans', 'normal');
      doc.addFileToVFS('DejaVuSans-Bold.ttf', cachedFontBase64.bold);
      doc.addFont('DejaVuSans-Bold.ttf', 'DejaVuSans', 'bold');
      return 'DejaVuSans';
    }
  } catch {
    // fallback to built-in Helvetica if font files fail
  }
  return 'helvetica';
}

async function rasterizeImageToJpeg(url: string): Promise<RasterizedImage | null> {
  if (!url) return null;

  const resolvedUrl =
    url.startsWith('http://') || url.startsWith('https://')
      ? `/api/lidlr/image?url=${encodeURIComponent(url)}`
      : url;

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';

    const timer = window.setTimeout(() => resolve(null), 9500);

    img.onload = () => {
      window.clearTimeout(timer);
      try {
        const natW = img.naturalWidth || 400;
        const natH = img.naturalHeight || 300;
        const maxSide = 720;
        const ratio = Math.min(maxSide / natW, maxSide / natH, 1.5);
        const canvasW = Math.max(1, Math.round(natW * ratio));
        const canvasH = Math.max(1, Math.round(natH * ratio));

        const canvas = document.createElement('canvas');
        canvas.width = canvasW;
        canvas.height = canvasH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        // Pure white studio surface behind transparent PNG/WEBP images
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvasW, canvasH);
        ctx.drawImage(img, 0, 0, canvasW, canvasH);

        resolve({
          dataUrl: canvas.toDataURL('image/jpeg', 0.92),
          width: canvasW,
          height: canvasH,
        });
      } catch {
        resolve(null);
      }
    };

    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };

    img.src = resolvedUrl;
  });
}

export interface BrandPageGroup {
  brand: string;
  categoryLabel: string;
  items: CatalogProduct[];
  totalSectionCount: number;
  pageIndexInSection: number;
  totalSectionPages: number;
}

export function buildPaginatedFlyerPages(
  products: CatalogProduct[],
  selectedBrands: string[],
  selectedCategories: string[],
  gridDensity: '2x3' | '3x3',
  groupByCategory: boolean
): BrandPageGroup[] {
  const perPage = gridDensity === '3x3' ? 9 : 6;
  const pages: BrandPageGroup[] = [];
  const catFilterActive = selectedCategories.length > 0;
  const catSet = new Set(selectedCategories.map((c) => c.toLowerCase()));

  for (const brand of selectedBrands) {
    const brandItems = products.filter((p) => {
      if (!doesProductBrandMatch(p.brand, brand, selectedBrands)) return false;
      if (!catFilterActive) return true;
      return (
        catSet.has(p.category.toLowerCase()) ||
        (p.categorySlug ? catSet.has(p.categorySlug.toLowerCase()) : false)
      );
    });
    if (brandItems.length === 0) continue;

    if (groupByCategory) {
      const byCategory = new Map<string, CatalogProduct[]>();
      for (const item of brandItems) {
        const key = item.category || 'Assortment';
        const list = byCategory.get(key) ?? [];
        list.push(item);
        byCategory.set(key, list);
      }
      for (const [catName, catItems] of Array.from(byCategory.entries())) {
        const totalSectionPages = Math.ceil(catItems.length / perPage);
        for (let i = 0; i < catItems.length; i += perPage) {
          pages.push({
            brand,
            categoryLabel: catName,
            items: catItems.slice(i, i + perPage),
            totalSectionCount: catItems.length,
            pageIndexInSection: Math.floor(i / perPage) + 1,
            totalSectionPages,
          });
        }
      }
    } else {
      const totalSectionPages = Math.ceil(brandItems.length / perPage);
      const uniqueCats = Array.from(new Set(brandItems.map((b) => b.category)));
      const catSummary =
        uniqueCats.length <= 2
          ? uniqueCats.join(' · ')
          : `${uniqueCats.slice(0, 2).join(' · ')} +${uniqueCats.length - 2}`;

      for (let i = 0; i < brandItems.length; i += perPage) {
        pages.push({
          brand,
          categoryLabel: catSummary,
          items: brandItems.slice(i, i + perPage),
          totalSectionCount: brandItems.length,
          pageIndexInSection: Math.floor(i / perPage) + 1,
          totalSectionPages,
        });
      }
    }
  }

  return pages;
}

function drawCoverPage(
  doc: jsPDF,
  fontName: string,
  settings: CatalogSettings,
  selectedBrands: string[],
  selectedCategories: string[],
  selectedCountries: string[],
  pages: BrandPageGroup[],
  totalProducts: number
) {
  const pageW = 210;
  const pageH = 297;
  const margin = 16;

  // Architectural Cobalt Hero Cover Block
  doc.setFillColor(0, 80, 170);
  doc.rect(0, 0, pageW, 118, 'F');

  // Flyer Yellow Ribbon Bar
  doc.setFillColor(250, 204, 21);
  doc.rect(0, 114, pageW, 4, 'F');

  doc.setTextColor(219, 234, 254);
  doc.setFont(fontName, 'bold');
  doc.setFontSize(9);
  doc.text('EUROPEAN RETAIL PRODUCT CATALOGUE', margin, 26);

  doc.setTextColor(255, 255, 255);
  doc.setFont(fontName, 'bold');
  doc.setFontSize(26);
  const titleLines = doc.splitTextToSize(
    settings.catalogTitle || 'Lidlr Multi-Country Brand Catalogue',
    pageW - margin * 2
  );
  doc.text(titleLines.slice(0, 2), margin, 42);

  doc.setTextColor(226, 232, 240);
  doc.setFont(fontName, 'normal');
  doc.setFontSize(11);
  doc.text(
    `${totalProducts} Products  ·  ${selectedBrands.length} Brands  ·  ${selectedCountries.length} Country Markets`,
    margin,
    78
  );

  // Market Tags Strip on Cover
  let mx = margin;
  const my = 90;
  selectedCountries.slice(0, 10).forEach((code) => {
    const info = COUNTRY_MAP[code];
    const label = info ? `${code} ${info.symbol}` : code;
    const tagW = Math.max(15, label.length * 2.2 + 5);
    if (mx + tagW > pageW - margin) return;
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(mx, my, tagW, 7.5, 1.5, 1.5, 'F');
    doc.setTextColor(0, 80, 170);
    doc.setFont(fontName, 'bold');
    doc.setFontSize(7.5);
    doc.text(label, mx + tagW / 2, my + 5.1, { align: 'center' });
    mx += tagW + 2.5;
  });

  // Lower Editorial Index Table
  let curY = 138;
  doc.setTextColor(15, 23, 42);
  doc.setFont(fontName, 'bold');
  doc.setFontSize(12);
  doc.text('Catalogue Directory', margin, curY);

  curY += 4;
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.35);
  doc.line(margin, curY, pageW - margin, curY);
  curY += 8;

  // Summarize unique brand/category sections with starting page numbers
  const sectionRows: Array<{ label: string; count: number; startPage: number }> = [];
  const seen = new Set<string>();
  pages.forEach((pg, idx) => {
    const key = settings.groupByCategory ? `${pg.brand} — ${pg.categoryLabel}` : pg.brand;
    if (!seen.has(key)) {
      seen.add(key);
      sectionRows.push({
        label: key,
        count: pg.totalSectionCount,
        startPage: idx + 2,
      });
    }
  });

  sectionRows.slice(0, 16).forEach((row, idx) => {
    if (idx % 2 === 0) {
      doc.setFillColor(248, 250, 252);
      doc.rect(margin, curY - 4.8, pageW - margin * 2, 7.5, 'F');
    }
    doc.setTextColor(0, 80, 170);
    doc.setFont(fontName, 'bold');
    doc.setFontSize(9);
    doc.text(String(idx + 1).padStart(2, '0'), margin + 2, curY);

    doc.setTextColor(15, 23, 42);
    doc.setFont(fontName, 'bold');
    doc.text(row.label.slice(0, 56), margin + 12, curY);

    doc.setTextColor(100, 116, 139);
    doc.setFont(fontName, 'normal');
    doc.text(`${row.count} items`, pageW - margin - 24, curY, { align: 'right' });

    doc.setTextColor(15, 23, 42);
    doc.setFont(fontName, 'bold');
    doc.text(`p. ${row.startPage}`, pageW - margin - 2, curY, { align: 'right' });

    curY += 8.2;
  });

  if (selectedCategories.length > 0) {
    doc.setTextColor(71, 85, 105);
    doc.setFont(fontName, 'normal');
    doc.setFontSize(8.5);
    doc.text(
      `Categories Included: ${selectedCategories.join(', ')}`,
      margin,
      pageH - 22,
      { maxWidth: pageW - margin * 2 }
    );
  }

  doc.setTextColor(100, 116, 139);
  doc.setFont(fontName, 'normal');
  doc.setFontSize(8);
  doc.text(
    `Generated by Lidlr Catalog Studio  ·  ${new Date().toISOString().slice(0, 10)}`,
    margin,
    pageH - 12
  );
}

export async function exportRetailFlyerPdf(params: {
  products: CatalogProduct[];
  selectedBrands: string[];
  selectedCategories: string[];
  selectedCountries: string[];
  settings: CatalogSettings;
  onProgress?: (pct: number, label: string) => void;
}): Promise<{ pageCount: number; filename: string }> {
  const {
    products,
    selectedBrands,
    selectedCategories,
    selectedCountries,
    settings,
    onProgress,
  } = params;

  const pages = buildPaginatedFlyerPages(
    products,
    selectedBrands,
    selectedCategories,
    settings.gridDensity,
    settings.groupByCategory
  );

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  onProgress?.(5, 'Loading European Unicode typography...');
  const fontName = await loadUnicodeFonts(doc);

  const pageW = 210;
  const pageH = 297;
  const margin = 12;
  const cols = settings.gridDensity === '3x3' ? 3 : 2;
  const rows = 3;
  const gap = 4;

  // Pre-rasterize unique product images cleanly in concurrent batches
  const uniqueUrls = Array.from(
    new Set(pages.flatMap((pg) => pg.items.map((item) => item.imageUrl)).filter(Boolean))
  );

  const imageCache = new Map<string, RasterizedImage | null>();
  let finishedImgs = 0;
  const batchSize = 6;
  for (let i = 0; i < uniqueUrls.length; i += batchSize) {
    const batch = uniqueUrls.slice(i, i + batchSize);
    await Promise.all(
      batch.map(async (url) => {
        const res = await rasterizeImageToJpeg(url);
        imageCache.set(url, res);
        finishedImgs += 1;
        onProgress?.(
          10 + Math.round((finishedImgs / Math.max(1, uniqueUrls.length)) * 45),
          `Preparing product imagery (${finishedImgs}/${uniqueUrls.length})...`
        );
      })
    );
  }

  let totalRenderedPages = 0;
  const totalProductCount = pages.reduce((acc, p) => acc + p.items.length, 0);

  if (settings.showCoverBanner && pages.length > 0) {
    drawCoverPage(
      doc,
      fontName,
      settings,
      selectedBrands,
      selectedCategories,
      selectedCountries,
      pages,
      totalProductCount
    );
    totalRenderedPages += 1;
  }

  const totalPageDisplay = pages.length + (settings.showCoverBanner && pages.length > 0 ? 1 : 0);

  for (let pIdx = 0; pIdx < pages.length; pIdx++) {
    const pg = pages[pIdx];
    if (totalRenderedPages > 0) doc.addPage();
    totalRenderedPages += 1;

    onProgress?.(
      55 + Math.round(((pIdx + 1) / Math.max(1, pages.length)) * 40),
      `Rendering catalogue page ${totalRenderedPages} of ${totalPageDisplay}...`
    );

    // Crisp warm-white print sheet
    doc.setFillColor(248, 250, 252);
    doc.rect(0, 0, pageW, pageH, 'F');

    // Top editorial folio bar
    doc.setTextColor(71, 85, 105);
    doc.setFont(fontName, 'normal');
    doc.setFontSize(7.5);
    doc.text(
      `${settings.catalogTitle || 'Lidlr Brand Catalogue'}  ·  ${pg.brand.toUpperCase()}`,
      margin,
      9
    );
    doc.text(`PAGE ${totalRenderedPages} OF ${totalPageDisplay}`, pageW - margin, 9, {
      align: 'right',
    });

    let gridTopY = 12.5;

    if (settings.showBrandHeader) {
      const bannerH = 18.5;
      const bannerW = pageW - margin * 2;
      const brandMeta = BRAND_CATALOG_META[pg.brand];

      // Deep Cobalt Masthead
      doc.setFillColor(0, 80, 170);
      doc.roundedRect(margin, gridTopY, bannerW, bannerH, 2, 2, 'F');

      // Flyer Yellow Left Accent Strip
      doc.setFillColor(250, 204, 21);
      doc.rect(margin, gridTopY, 3.8, bannerH, 'F');

      // Brand + Category Headline
      doc.setTextColor(255, 255, 255);
      doc.setFont(fontName, 'bold');
      doc.setFontSize(14.5);
      const headerHeadline = settings.groupByCategory
        ? `${pg.brand.toUpperCase()}  /  ${pg.categoryLabel.toUpperCase()}`
        : pg.brand.toUpperCase();
      doc.text(headerHeadline.slice(0, 48), margin + 7.5, gridTopY + 8.2);

      // Subtitle
      doc.setTextColor(219, 234, 254);
      doc.setFont(fontName, 'normal');
      doc.setFontSize(7.8);
      const subText = settings.groupByCategory
        ? `${pg.totalSectionCount} products  ·  Markets: ${selectedCountries.slice(0, 10).join(' · ')}`
        : `${brandMeta ? `${brandMeta.tagline}  ·  ` : ''}${pg.categoryLabel}  ·  ${pg.totalSectionCount} items`;
      doc.text(subText.slice(0, 86), margin + 7.5, gridTopY + 14.3);

      // Section page counter badge
      doc.setFillColor(250, 204, 21);
      doc.roundedRect(pageW - margin - 22, gridTopY + 5, 18.5, 8.2, 1.5, 1.5, 'F');
      doc.setTextColor(15, 23, 42);
      doc.setFont(fontName, 'bold');
      doc.setFontSize(7.5);
      doc.text(
        `${pg.pageIndexInSection}/${pg.totalSectionPages}`,
        pageW - margin - 12.75,
        gridTopY + 10.4,
        { align: 'center' }
      );

      gridTopY += bannerH + 4;
    }

    const gridBottomY = pageH - 11;
    const availW = pageW - margin * 2 - (cols - 1) * gap;
    const availH = gridBottomY - gridTopY - (rows - 1) * gap;
    const cardW = availW / cols;
    const cardH = availH / rows;

    pg.items.forEach((item, idx) => {
      const r = Math.floor(idx / cols);
      const c = idx % cols;
      const cx = margin + c * (cardW + gap);
      const cy = gridTopY + r * (cardH + gap);

      // Card outer border
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.3);
      doc.roundedRect(cx, cy, cardW, cardH, 2, 2, 'FD');

      const pad = 2.8;
      const imgH = cardH * 0.41;
      const imgW = cardW - pad * 2;
      const imgX = cx + pad;
      const imgY = cy + pad;

      // Pure white studio image stage with subtle inner hairline
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(241, 245, 249);
      doc.setLineWidth(0.25);
      doc.roundedRect(imgX, imgY, imgW, imgH, 1.2, 1.2, 'FD');

      const raster = imageCache.get(item.imageUrl);
      if (raster) {
        // Strict aspect-ratio containment (never squashes!)
        const innerPad = 1.5;
        const maxBoxW = imgW - innerPad * 2;
        const maxBoxH = imgH - innerPad * 2;
        const scale = Math.min(maxBoxW / raster.width, maxBoxH / raster.height);
        const drawW = raster.width * scale;
        const drawH = raster.height * scale;
        const ox = imgX + (imgW - drawW) / 2;
        const oy = imgY + (imgH - drawH) / 2;
        doc.addImage(raster.dataUrl, 'JPEG', ox, oy, drawW, drawH);
      } else {
        doc.setFillColor(248, 250, 252);
        doc.roundedRect(imgX, imgY, imgW, imgH, 1.2, 1.2, 'F');
        doc.setTextColor(0, 80, 170);
        doc.setFont(fontName, 'bold');
        doc.setFontSize(8.5);
        doc.text(item.brand.toUpperCase(), imgX + imgW / 2, imgY + imgH / 2 - 1, {
          align: 'center',
        });
        doc.setTextColor(100, 116, 139);
        doc.setFont(fontName, 'normal');
        doc.setFontSize(6.5);
        doc.text(item.unitSize.slice(0, 24), imgX + imgW / 2, imgY + imgH / 2 + 4, {
          align: 'center',
        });
      }

      // Optional Discount Corner Callout
      const lowestCode = settings.highlightLowestPrice
        ? findLowestCountryCode(item, selectedCountries)
        : null;
      const lowestEntry = lowestCode ? item.prices[lowestCode] : undefined;
      if (
        lowestEntry &&
        lowestEntry.originalAmount &&
        lowestEntry.originalAmount > lowestEntry.amount
      ) {
        const pct = Math.round(
          ((lowestEntry.originalAmount - lowestEntry.amount) / lowestEntry.originalAmount) * 100
        );
        if (pct >= 3 && pct <= 90) {
          doc.setFillColor(220, 38, 38);
          doc.roundedRect(imgX + imgW - 12, imgY + 1, 11, 5, 1, 1, 'F');
          doc.setTextColor(255, 255, 255);
          doc.setFont(fontName, 'bold');
          doc.setFontSize(6.5);
          doc.text(`-${pct}%`, imgX + imgW - 6.5, imgY + 4.5, { align: 'center' });
        }
      }

      // Metadata Kicker (Category + SKU)
      let cursorY = imgY + imgH + 3.8;
      doc.setTextColor(100, 116, 139);
      doc.setFont(fontName, 'bold');
      doc.setFontSize(6.2);
      const kickerParts = [item.category.toUpperCase()];
      if (settings.showSku) kickerParts.push(item.unitSize);
      const kickerLine = doc.splitTextToSize(kickerParts.join(' · '), imgW)[0] || '';
      doc.text(kickerLine, cx + pad, cursorY);

      // Product Title (strictly bounded to 2 lines)
      cursorY += 3.8;
      doc.setTextColor(15, 23, 42);
      doc.setFont(fontName, 'bold');
      doc.setFontSize(cols === 3 ? 7.6 : 8.6);
      const titleLines = doc.splitTextToSize(item.name, imgW).slice(0, 2);
      doc.text(titleLines, cx + pad, cursorY);

      // Bounded 2-Column Country Price Matrix (zero overflow!)
      const maxBadges = cols === 3 ? 6 : 8;
      const visibleCountries = selectedCountries.slice(0, maxBadges);
      const bCols = 2;
      const bGap = 1.6;
      const bW = (imgW - bGap) / bCols;
      const bH = cols === 3 ? 5.3 : 6.1;
      const bRows = Math.ceil(visibleCountries.length / bCols);
      const badgesBlockH = bRows * bH + Math.max(0, bRows - 1) * 1.2;
      const badgesStartY = cy + cardH - pad - badgesBlockH;

      visibleCountries.forEach((code, bIdx) => {
        const entry = item.prices[code];
        const bRow = Math.floor(bIdx / bCols);
        const bCol = bIdx % bCols;
        const bx = cx + pad + bCol * (bW + bGap);
        const by = badgesStartY + bRow * (bH + 1.2);

        const isBest = code === lowestCode && entry !== undefined;
        const isPromo = Boolean(entry?.promo);

        if (isBest) {
          doc.setFillColor(220, 38, 38);
        } else if (isPromo) {
          doc.setFillColor(250, 204, 21);
        } else {
          doc.setFillColor(241, 245, 249);
        }
        doc.roundedRect(bx, by, bW, bH, 1, 1, 'F');

        const tagW = cols === 3 ? 6.4 : 7.0;
        doc.setFillColor(isBest ? 153 : 0, isBest ? 27 : 80, isBest ? 27 : 170);
        doc.roundedRect(bx, by, tagW, bH, 1, 1, 'F');

        doc.setTextColor(255, 255, 255);
        doc.setFont(fontName, 'bold');
        doc.setFontSize(cols === 3 ? 5.8 : 6.2);
        doc.text(code, bx + tagW / 2, by + bH / 2 + 1.0, { align: 'center' });

        doc.setTextColor(isBest ? 255 : 15, isBest ? 255 : 23, isBest ? 255 : 42);
        doc.setFont(fontName, 'bold');
        const rawLabel = entry ? formatPrice(entry) : '—';
        // Shrink font subtly for longer currencies like "3690.00 Kč" so it never clips
        const fontSize =
          rawLabel.length > 9 ? (cols === 3 ? 5.6 : 6.2) : cols === 3 ? 6.6 : 7.2;
        doc.setFontSize(fontSize);
        doc.text(rawLabel, bx + bW - 1.3, by + bH / 2 + 1.05, {
          align: 'right',
          maxWidth: bW - tagW - 2.2,
        });
      });
    });

    // Bottom Folio Footer
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.line(margin, pageH - 8.5, pageW - margin, pageH - 8.5);

    doc.setTextColor(100, 116, 139);
    doc.setFont(fontName, 'normal');
    doc.setFontSize(6.8);
    doc.text(
      `Lidlr Catalog Studio  ·  ${selectedCountries.length} EU markets compared`,
      margin,
      pageH - 4.8
    );
    if (settings.highlightLowestPrice) {
      doc.setTextColor(220, 38, 38);
      doc.setFont(fontName, 'bold');
      doc.text('Red badge = Lowest EUR-equivalent price', pageW - margin, pageH - 4.8, {
        align: 'right',
      });
    }
  }

  if (pages.length === 0) {
    doc.setFont(fontName, 'bold');
    doc.setFontSize(14);
    doc.text('No products matched the selected brands and categories.', 20, 40);
  }

  const slug =
    selectedBrands.length === 1
      ? selectedBrands[0].toLowerCase().replace(/[^a-z0-9]+/g, '-')
      : 'multi-brand';
  const filename = `lidlr-catalog-${slug}.pdf`;

  onProgress?.(100, 'Downloading PDF...');
  doc.save(filename);

  return { pageCount: Math.max(1, totalRenderedPages), filename };
}
