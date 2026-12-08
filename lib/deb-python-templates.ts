import { DebPackageConfig, CatalogProduct } from './types';

export function generateDefaultsJson(
  config: DebPackageConfig,
  products: CatalogProduct[]
): string {
  const portableProducts = products.map((p) => ({
    ...p,
    imageUrl: p.imageUrl.startsWith('/images/') ? '' : p.imageUrl,
  }));

  return JSON.stringify(
    {
      apiBaseUrl: config.defaultApiUrl,
      productsPath: config.productsPath,
      presetBrands: config.presetBrands,
      presetCategories: config.presetCategories,
      presetCountries: config.presetCountries,
      gridDensity: config.gridDensity,
      groupByCategory: config.groupByCategory,
      showCoverBanner: config.showCoverBanner,
      fallbackProducts: portableProducts,
    },
    null,
    2
  );
}

export function generatePdfGeneratorPy(): string {
  return `#!/usr/bin/env python3
"""
Lidlr Catalog Studio - ReportLab Editorial & Retail Catalogue PDF Generator
Generates A4 multi-brand, multi-category, multi-country retail catalogues
with Unicode currency typography (DejaVuSans) and zero-squash image framing.
"""

import datetime
import hashlib
import io
import os
import urllib.request
from typing import Any, Dict, List, Optional, Tuple

from PIL import Image as PILImage
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

COBALT = colors.HexColor("#0050AA")
FLYER_YELLOW = colors.HexColor("#FACC15")
PRICE_CRIMSON = colors.HexColor("#DC2626")
CRIMSON_DARK = colors.HexColor("#991B1B")
INK_DARK = colors.HexColor("#0F172A")
INK_MUTED = colors.HexColor("#475569")
BORDER_SLATE = colors.HexColor("#CBD5E1")
CARD_BG = colors.HexColor("#FFFFFF")
PAGE_BG = colors.HexColor("#F8FAFC")

EUR_RATES = {
    "DE": 1.0, "FR": 1.0, "ES": 1.0, "IT": 1.0, "NL": 1.0,
    "BE": 1.0, "AT": 1.0, "PT": 1.0, "IE": 1.0, "FI": 1.0,
    "GR": 1.0, "SK": 1.0, "SI": 1.0, "HR": 1.0, "MT": 1.0,
    "LT": 1.0, "LV": 1.0, "EE": 1.0,
    "PL": 0.232, "CZ": 0.04, "HU": 0.0025, "RO": 0.20,
    "BG": 0.511, "DK": 0.134, "SE": 0.088, "UK": 1.18,
}

CACHE_DIR = os.path.expanduser("~/.cache/lidlr-catalog/images")


def register_unicode_fonts() -> Tuple[str, str]:
    candidates = [
        (
            "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
            "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
            "DejaVuSans",
        ),
        (
            "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
            "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
            "LiberationSans",
        ),
    ]
    for reg_path, bold_path, family in candidates:
        if os.path.exists(reg_path) and os.path.exists(bold_path):
            try:
                if family not in pdfmetrics.getRegisteredFontNames():
                    pdfmetrics.registerFont(TTFont(family, reg_path))
                    pdfmetrics.registerFont(TTFont(f"{family}-Bold", bold_path))
                return family, f"{family}-Bold"
            except Exception:
                continue
    return "Helvetica", "Helvetica-Bold"


def fetch_aspect_safe_image(url: str) -> Optional[Tuple[ImageReader, int, int]]:
    if not url or not (url.startswith("http://") or url.startswith("https://")):
        return None
    os.makedirs(CACHE_DIR, exist_ok=True)
    digest = hashlib.sha256(url.encode("utf-8")).hexdigest()[:24]
    cache_path = os.path.join(CACHE_DIR, f"{digest}.jpg")

    try:
        if not (os.path.exists(cache_path) and os.path.getsize(cache_path) > 0):
            req = urllib.request.Request(
                url,
                headers={"User-Agent": "Lidlr-Catalog-Studio/1.0"},
            )
            with urllib.request.urlopen(req, timeout=7) as resp:
                raw_bytes = resp.read()
            pil_img = PILImage.open(io.BytesIO(raw_bytes))
            if pil_img.mode in ("RGBA", "LA", "P"):
                rgba = pil_img.convert("RGBA")
                bg = PILImage.new("RGB", rgba.size, (255, 255, 255))
                bg.paste(rgba, mask=rgba.split()[3])
                pil_img = bg
            elif pil_img.mode != "RGB":
                pil_img = pil_img.convert("RGB")
            pil_img.thumbnail((800, 800), PILImage.Resampling.LANCZOS)
            pil_img.save(cache_path, format="JPEG", quality=92)

        with PILImage.open(cache_path) as im:
            nat_w, nat_h = im.size
        with open(cache_path, "rb") as fh:
            reader = ImageReader(io.BytesIO(fh.read()))
        return reader, max(1, nat_w), max(1, nat_h)
    except Exception:
        return None


def format_price(entry: Dict[str, Any], unicode_ok: bool) -> str:
    amount = float(entry.get("amount", 0.0))
    currency = str(entry.get("currency", "EUR")).upper()
    sym_map = {
        "EUR": "€",
        "GBP": "£",
        "PLN": "zł" if unicode_ok else "zl",
        "CZK": "Kč" if unicode_ok else "Kc",
        "HUF": "Ft",
        "RON": "lei",
        "BGN": "лв" if unicode_ok else "lv",
        "DKK": "kr",
        "SEK": "kr",
    }
    symbol = entry.get("symbol") or sym_map.get(currency, currency)
    if not unicode_ok:
        symbol = symbol.replace("č", "c").replace("ł", "l")
    if currency in ("PLN", "CZK", "HUF", "RON", "BGN", "DKK", "SEK"):
        return f"{amount:.2f} {symbol}"
    return f"{symbol}{amount:.2f}"


def find_lowest_country(product: Dict[str, Any], countries: List[str]) -> Optional[str]:
    prices = product.get("prices", {})
    best_code = None
    best_eur = float("inf")
    for code in countries:
        entry = prices.get(code)
        if not entry:
            continue
        eur_val = entry.get("priceEur")
        if eur_val is None:
            eur_val = float(entry.get("amount", 0.0)) * EUR_RATES.get(code, 1.0)
        if float(eur_val) < best_eur:
            best_eur = float(eur_val)
            best_code = code
    return best_code


def wrap_text_to_width(
    c: canvas.Canvas, text: str, font_name: str, font_size: float, max_w: float, max_lines: int = 2
) -> List[str]:
    words = text.split()
    lines: List[str] = []
    cur = ""
    for w in words:
        trial = f"{cur} {w}".strip()
        if c.stringWidth(trial, font_name, font_size) <= max_w:
            cur = trial
        else:
            if cur:
                lines.append(cur)
                cur = w
            else:
                lines.append(w[:28])
                cur = ""
            if len(lines) >= max_lines:
                break
    if cur and len(lines) < max_lines:
        lines.append(cur)
    return lines[:max_lines]


def draw_cover_page(
    c: canvas.Canvas,
    font_reg: str,
    font_bold: str,
    catalog_title: str,
    sections: List[Dict[str, Any]],
    selected_countries: List[str],
    total_items: int,
) -> None:
    page_w, page_h = A4
    margin = 16 * mm

    c.setFillColor(COBALT)
    c.rect(0, page_h - 118 * mm, page_w, 118 * mm, stroke=0, fill=1)
    c.setFillColor(FLYER_YELLOW)
    c.rect(0, page_h - 118 * mm, page_w, 4 * mm, stroke=0, fill=1)

    c.setFillColor(colors.HexColor("#DBEAFE"))
    c.setFont(font_bold, 9)
    c.drawString(margin, page_h - 24 * mm, "EUROPEAN RETAIL PRODUCT CATALOGUE")

    c.setFillColor(colors.white)
    c.setFont(font_bold, 24)
    title_lines = wrap_text_to_width(c, catalog_title, font_bold, 24, page_w - 2 * margin, 2)
    ty = page_h - 40 * mm
    for line in title_lines:
        c.drawString(margin, ty, line)
        ty -= 10 * mm

    c.setFillColor(colors.HexColor("#E2E8F0"))
    c.setFont(font_reg, 10.5)
    c.drawString(
        margin,
        page_h - 74 * mm,
        f"{total_items} Products  ·  {len(selected_countries)} Country Markets",
    )

    cur_y = page_h - 138 * mm
    c.setFillColor(INK_DARK)
    c.setFont(font_bold, 12)
    c.drawString(margin, cur_y, "Catalogue Directory")
    cur_y -= 4 * mm
    c.setStrokeColor(BORDER_SLATE)
    c.setLineWidth(0.75)
    c.line(margin, cur_y, page_w - margin, cur_y)
    cur_y -= 8 * mm

    for idx, sec in enumerate(sections[:16]):
        if idx % 2 == 0:
            c.setFillColor(PAGE_BG)
            c.rect(margin, cur_y - 2 * mm, page_w - 2 * margin, 7.5 * mm, stroke=0, fill=1)
        c.setFillColor(COBALT)
        c.setFont(font_bold, 9)
        c.drawString(margin + 2 * mm, cur_y, str(idx + 1).zfill(2))

        c.setFillColor(INK_DARK)
        c.drawString(margin + 12 * mm, cur_y, sec["label"][:52])

        c.setFillColor(INK_MUTED)
        c.setFont(font_reg, 8.5)
        c.drawRightString(page_w - margin - 22 * mm, cur_y, f"{sec['count']} items")

        c.setFillColor(INK_DARK)
        c.setFont(font_bold, 9)
        c.drawRightString(page_w - margin - 2 * mm, cur_y, f"p. {sec['start_page']}")
        cur_y -= 8.2 * mm

    c.setFillColor(INK_MUTED)
    c.setFont(font_reg, 8)
    c.drawString(
        margin,
        12 * mm,
        f"Generated by Lidlr Catalog Studio  ·  {datetime.date.today().isoformat()}",
    )
    c.showPage()


def draw_brand_banner(
    c: canvas.Canvas,
    font_reg: str,
    font_bold: str,
    title: str,
    subtitle: str,
    section_page: int,
    section_total_pages: int,
    page_w: float,
    top_y: float,
) -> float:
    margin = 12 * mm
    banner_h = 18.5 * mm
    banner_w = page_w - 2 * margin
    y = top_y - banner_h

    c.setFillColor(COBALT)
    c.roundRect(margin, y, banner_w, banner_h, 2.2 * mm, stroke=0, fill=1)

    c.setFillColor(FLYER_YELLOW)
    c.rect(margin, y, 4 * mm, banner_h, stroke=0, fill=1)

    c.setFillColor(colors.white)
    c.setFont(font_bold, 14)
    c.drawString(margin + 8 * mm, y + 9.5 * mm, title[:48])

    c.setFont(font_reg, 7.8)
    c.setFillColor(colors.HexColor("#DBEAFE"))
    c.drawString(margin + 8 * mm, y + 3.8 * mm, subtitle[:88])

    c.setFillColor(FLYER_YELLOW)
    c.roundRect(page_w - margin - 22 * mm, y + 5 * mm, 18.5 * mm, 8.2 * mm, 1.5 * mm, stroke=0, fill=1)
    c.setFillColor(INK_DARK)
    c.setFont(font_bold, 7.8)
    c.drawCentredString(
        page_w - margin - 12.75 * mm,
        y + 7.8 * mm,
        f"{section_page}/{section_total_pages}",
    )

    return y - 4.5 * mm


def draw_product_card(
    c: canvas.Canvas,
    font_reg: str,
    font_bold: str,
    unicode_ok: bool,
    product: Dict[str, Any],
    countries: List[str],
    x: float,
    y: float,
    w: float,
    h: float,
    cols: int,
    highlight_lowest: bool = True,
) -> None:
    c.setFillColor(CARD_BG)
    c.setStrokeColor(BORDER_SLATE)
    c.setLineWidth(0.75)
    c.roundRect(x, y, w, h, 2.2 * mm, stroke=1, fill=1)

    pad = 2.8 * mm
    img_h = h * 0.41
    img_y = y + h - pad - img_h
    img_w = w - 2 * pad

    c.setFillColor(colors.white)
    c.setStrokeColor(colors.HexColor("#F1F5F9"))
    c.setLineWidth(0.5)
    c.roundRect(x + pad, img_y, img_w, img_h, 1.5 * mm, stroke=1, fill=1)

    img_data = fetch_aspect_safe_image(str(product.get("imageUrl", "")))
    if img_data is not None:
        reader, nat_w, nat_h = img_data
        inner_pad = 1.5 * mm
        max_w = img_w - 2 * inner_pad
        max_h = img_h - 2 * inner_pad
        scale = min(max_w / nat_w, max_h / nat_h)
        draw_w = nat_w * scale
        draw_h = nat_h * scale
        ox = x + pad + (img_w - draw_w) / 2
        oy = img_y + (img_h - draw_h) / 2
        c.drawImage(reader, ox, oy, width=draw_w, height=draw_h)
    else:
        c.setFillColor(PAGE_BG)
        c.roundRect(x + pad, img_y, img_w, img_h, 1.5 * mm, stroke=0, fill=1)
        c.setFillColor(COBALT)
        c.setFont(font_bold, 9)
        c.drawCentredString(x + w / 2, img_y + img_h / 2 + 2, str(product.get("brand", "LIDLR")).upper())
        c.setFillColor(INK_MUTED)
        c.setFont(font_reg, 7)
        c.drawCentredString(x + w / 2, img_y + img_h / 2 - 8, str(product.get("unitSize", ""))[:24])

    lowest_code = find_lowest_country(product, countries) if highlight_lowest else None
    prices = product.get("prices", {})
    lowest_entry = prices.get(lowest_code) if lowest_code else None
    if lowest_entry and lowest_entry.get("originalAmount"):
        orig = float(lowest_entry["originalAmount"])
        curr = float(lowest_entry.get("amount", 0))
        if orig > curr > 0:
            pct = int(round(((orig - curr) / orig) * 100))
            if 3 <= pct <= 90:
                c.setFillColor(PRICE_CRIMSON)
                c.roundRect(x + pad + img_w - 11.5 * mm, img_y + img_h - 6 * mm, 10.5 * mm, 5 * mm, 1 * mm, stroke=0, fill=1)
                c.setFillColor(colors.white)
                c.setFont(font_bold, 6.5)
                c.drawCentredString(x + pad + img_w - 6.25 * mm, img_y + img_h - 4.5 * mm, f"-{pct}%")

    cursor_y = img_y - 3.8 * mm
    c.setFillColor(INK_MUTED)
    c.setFont(font_bold, 6.3)
    kicker = f"{str(product.get('category', 'Assortment')).upper()} · {product.get('unitSize', '')}"
    while c.stringWidth(kicker, font_bold, 6.3) > img_w and len(kicker) > 8:
        kicker = kicker[:-2]
    c.drawString(x + pad, cursor_y, kicker)

    cursor_y -= 4.2 * mm
    c.setFillColor(INK_DARK)
    title_font_sz = 7.6 if cols == 3 else 8.6
    c.setFont(font_bold, title_font_sz)
    title_lines = wrap_text_to_width(
        c, str(product.get("name", "Product")), font_bold, title_font_sz, img_w, 2
    )
    for tl in title_lines:
        c.drawString(x + pad, cursor_y, tl)
        cursor_y -= 3.6 * mm

    max_badges = 6 if cols == 3 else 8
    visible_countries = countries[:max_badges]
    badge_cols = 2
    badge_gap = 1.6 * mm
    badge_w = (img_w - badge_gap) / badge_cols
    badge_h = (5.3 * mm) if cols == 3 else (6.1 * mm)
    badge_rows = (len(visible_countries) + 1) // 2
    badges_top = y + pad + badge_rows * badge_h + max(0, badge_rows - 1) * 1.2 * mm

    for idx, code in enumerate(visible_countries):
        entry = prices.get(code)
        row = idx // badge_cols
        col = idx % badge_cols
        bx = x + pad + col * (badge_w + badge_gap)
        by = badges_top - (row + 1) * badge_h - row * 1.2 * mm
        if by < y + pad - 0.2:
            break

        is_best = (code == lowest_code) and (entry is not None)
        is_promo = bool(entry and entry.get("promo"))

        if is_best:
            c.setFillColor(PRICE_CRIMSON)
            txt_color = colors.white
            code_bg = CRIMSON_DARK
        elif is_promo:
            c.setFillColor(FLYER_YELLOW)
            txt_color = INK_DARK
            code_bg = COBALT
        else:
            c.setFillColor(colors.HexColor("#F1F5F9"))
            txt_color = INK_DARK
            code_bg = COBALT

        tag_w = (6.4 * mm) if cols == 3 else (7.0 * mm)
        c.roundRect(bx, by, badge_w, badge_h, 1 * mm, stroke=0, fill=1)
        c.setFillColor(code_bg)
        c.roundRect(bx, by, tag_w, badge_h, 1 * mm, stroke=0, fill=1)

        c.setFillColor(colors.white)
        c.setFont(font_bold, 5.8 if cols == 3 else 6.2)
        c.drawCentredString(bx + tag_w / 2, by + badge_h / 2 - 2, code)

        price_str = format_price(entry, unicode_ok) if entry else "—"
        p_sz = 6.6 if cols == 3 else 7.2
        avail_txt_w = badge_w - tag_w - 2.2 * mm
        while c.stringWidth(price_str, font_bold, p_sz) > avail_txt_w and p_sz > 5.0:
            p_sz -= 0.4

        c.setFillColor(txt_color)
        c.setFont(font_bold, p_sz)
        c.drawRightString(bx + badge_w - 1.3 * mm, by + badge_h / 2 - 2, price_str)


def generate_catalog_pdf(
    output_path: str,
    products: List[Dict[str, Any]],
    selected_brands: List[str],
    selected_countries: List[str],
    selected_categories: Optional[List[str]] = None,
    grid_density: str = "2x3",
    catalog_title: str = "Lidlr Multi-Country Brand Catalogue",
    highlight_lowest: bool = True,
    group_by_category: bool = True,
    show_cover: bool = True,
) -> int:
    font_reg, font_bold = register_unicode_fonts()
    unicode_ok = font_reg != "Helvetica"

    page_w, page_h = A4
    cols = 3 if grid_density == "3x3" else 2
    rows = 3
    per_page = cols * rows
    margin = 12 * mm
    gap = 4 * mm

    cat_filter = {c.lower() for c in (selected_categories or []) if c}
    clean_brands = [b.lstrip("↳ ").replace("®", "").strip() for b in selected_brands]
    selected_brand_set = {b.lower() for b in clean_brands}
    subbrand_to_parent = {
        "parkside green": "parkside",
        "parkside performance": "parkside",
        "silvercrest kitchen tools": "silvercrest",
        "silvercrest personal care": "silvercrest",
        "esmara men": "esmara",
        "esmara lingerie": "esmara",
        "crivit performance": "crivit",
        "crivit by jette sport": "crivit",
        "livarno home": "livarno",
        "livarno lux": "livarno",
    }

    def brand_matches(prod_brand: str, target_brand: str) -> bool:
        pb = prod_brand.replace("®", "").strip().lower()
        tb = target_brand.lower()
        if pb == tb:
            return True
        return subbrand_to_parent.get(pb) == tb and pb not in selected_brand_set

    # Build paginated sections
    pages: List[Dict[str, Any]] = []
    sections_index: List[Dict[str, Any]] = []

    for brand in clean_brands:
        brand_items = [
            p
            for p in products
            if brand_matches(str(p.get("brand", "")), brand)
            and (
                not cat_filter
                or str(p.get("category", "")).lower() in cat_filter
                or str(p.get("categorySlug", "")).lower() in cat_filter
            )
        ]
        if not brand_items:
            continue

        if group_by_category:
            by_cat: Dict[str, List[Dict[str, Any]]] = {}
            for item in brand_items:
                cname = str(item.get("category") or "Assortment")
                by_cat.setdefault(cname, []).append(item)
            for cname, citems in by_cat.items():
                sec_total = (len(citems) + per_page - 1) // per_page
                sections_index.append({
                    "label": f"{brand} — {cname}",
                    "count": len(citems),
                    "start_page": len(pages) + (2 if show_cover else 1),
                })
                for offset in range(0, len(citems), per_page):
                    pages.append({
                        "title": f"{brand.upper()}  /  {cname.upper()}",
                        "subtitle": f"{len(citems)} products  ·  Markets: {', '.join(selected_countries[:10])}",
                        "items": citems[offset : offset + per_page],
                        "sec_page": (offset // per_page) + 1,
                        "sec_total": sec_total,
                    })
        else:
            sec_total = (len(brand_items) + per_page - 1) // per_page
            sections_index.append({
                "label": brand,
                "count": len(brand_items),
                "start_page": len(pages) + (2 if show_cover else 1),
            })
            for offset in range(0, len(brand_items), per_page):
                pages.append({
                    "title": brand.upper(),
                    "subtitle": f"{len(brand_items)} products  ·  Markets: {', '.join(selected_countries[:10])}",
                    "items": brand_items[offset : offset + per_page],
                    "sec_page": (offset // per_page) + 1,
                    "sec_total": sec_total,
                })

    c = canvas.Canvas(output_path, pagesize=A4)
    c.setTitle(catalog_title)
    rendered_pages = 0
    total_pages_expected = len(pages) + (1 if (show_cover and pages) else 0)

    if show_cover and pages:
        total_items = sum(len(pg["items"]) for pg in pages)
        draw_cover_page(
            c, font_reg, font_bold, catalog_title, sections_index, selected_countries, total_items
        )
        rendered_pages += 1

    for pg in pages:
        rendered_pages += 1
        c.setFillColor(PAGE_BG)
        c.rect(0, 0, page_w, page_h, stroke=0, fill=1)

        c.setFillColor(INK_MUTED)
        c.setFont(font_reg, 7.5)
        c.drawString(margin, page_h - 9 * mm, f"{catalog_title}  ·  {pg['title']}")
        c.drawRightString(
            page_w - margin,
            page_h - 9 * mm,
            f"PAGE {rendered_pages} OF {total_pages_expected}",
        )

        grid_top = draw_brand_banner(
            c,
            font_reg,
            font_bold,
            pg["title"],
            pg["subtitle"],
            pg["sec_page"],
            pg["sec_total"],
            page_w,
            page_h - 12 * mm,
        )
        grid_bottom = 11 * mm
        avail_w = page_w - 2 * margin - (cols - 1) * gap
        avail_h = grid_top - grid_bottom - (rows - 1) * gap
        card_w = avail_w / cols
        card_h = avail_h / rows

        for i, item in enumerate(pg["items"]):
            r = i // cols
            col = i % cols
            cx = margin + col * (card_w + gap)
            cy = grid_top - (r + 1) * card_h - r * gap
            draw_product_card(
                c,
                font_reg,
                font_bold,
                unicode_ok,
                item,
                selected_countries,
                cx,
                cy,
                card_w,
                card_h,
                cols,
                highlight_lowest,
            )

        c.setStrokeColor(BORDER_SLATE)
        c.setLineWidth(0.5)
        c.line(margin, 8.5 * mm, page_w - margin, 8.5 * mm)
        c.setFillColor(INK_MUTED)
        c.setFont(font_reg, 7)
        c.drawString(
            margin,
            5 * mm,
            f"Lidlr Catalog Studio  ·  {len(selected_countries)} EU markets compared",
        )
        if highlight_lowest:
            c.setFillColor(PRICE_CRIMSON)
            c.setFont(font_bold, 7)
            c.drawRightString(
                page_w - margin, 5 * mm, "Red badge = Lowest EUR-equivalent price"
            )
        c.showPage()

    if rendered_pages == 0:
        c.setFont(font_bold, 14)
        c.drawString(20 * mm, page_h - 30 * mm, "No matching products for selected brands and categories.")
        c.showPage()
        rendered_pages = 1

    c.save()
    return rendered_pages
`;
}

export function generateDesktopAppPy(): string {
  return `#!/usr/bin/env python3
"""
Lidlr Catalog Studio - Native Linux Desktop Application
Supports GTK3 (PyGObject) with automatic Tkinter fallback.
Includes native lidlr.unifiedberets.com multi-country, category, brand & image sync.
"""

from concurrent.futures import ThreadPoolExecutor
import html as html_lib
import json
import os
import re
import threading
import urllib.parse
import urllib.request
from typing import Any, Dict, List, Set, Tuple

from pdf_generator import generate_catalog_pdf

APP_DIR = os.path.dirname(os.path.abspath(__file__))
DEFAULTS_PATH = os.path.join(APP_DIR, "defaults.json")
USER_CONFIG_PATH = os.path.expanduser("~/.config/lidlr-catalog/settings.json")
ALL_COUNTRIES = [
    "DE", "FR", "ES", "IT", "NL", "BE", "AT", "PT", "PL", "CZ",
    "SK", "HU", "HR", "RO", "BG", "SI", "DK", "SE", "IE", "FI",
    "GR", "MT", "LT", "LV", "EE", "UK",
]
DEFAULT_CATEGORIES = [
    ("tools-machinery", "Tools and Machinery"),
    ("power-tools", "Power Tools"),
    ("hand-tools", "Hand Tools"),
    ("kitchen", "Kitchen"),
    ("kitchen-appliances", "Kitchen Appliances"),
    ("lighting-electrical", "Lighting and Electrical"),
    ("automotive", "Automotive"),
    ("sports-fitness", "Sports and Fitness"),
    ("electronics-technology", "Electronics and Technology"),
    ("baby-children", "Baby and Children"),
    ("toys", "Toys"),
]

# Exact 19-item brand & sub-brand hierarchy from Lidlr (slug, display name, is_subbrand)
LIDLR_BRAND_TREE: List[Tuple[str, str, bool]] = [
    ("parkside", "Parkside", False),
    ("parkside-green", "Parkside Green", True),
    ("parkside-performance", "Parkside Performance", True),
    ("silvercrest", "Silvercrest", False),
    ("silvercrest-kitchen-tools", "Silvercrest Kitchen Tools", True),
    ("silvercrest-personal-care", "Silvercrest Personal Care", True),
    ("esmara", "Esmara", False),
    ("esmara-men", "Esmara Men", True),
    ("esmara-lingerie", "Esmara Lingerie", True),
    ("crivit", "Crivit", False),
    ("crivit-performance", "Crivit Performance", True),
    ("crivit-by-jette-sport", "Crivit by Jette Sport", True),
    ("livery", "Livergy", False),
    ("cien", "Cien", False),
    ("dentalux", "Dentalux", False),
    ("livarno", "Livarno", False),
    ("livarno-home", "Livarno Home", True),
    ("livarno-lux", "Livarno Lux", True),
    ("ultimate-speed", "Ultimate Speed", False),
]
BRAND_NAME_TO_SLUG: Dict[str, str] = {
    name.lower(): slug for slug, name, _ in LIDLR_BRAND_TREE
}
SUBBRAND_SET: Set[str] = {name for _, name, is_sub in LIDLR_BRAND_TREE if is_sub}


def load_defaults() -> Dict[str, Any]:
    cfg: Dict[str, Any] = {
        "apiBaseUrl": "https://lidlr.unifiedberets.com",
        "productsPath": "/api/products",
        "presetBrands": ["Parkside", "Silvercrest"],
        "presetCategories": [],
        "presetCountries": ["DE", "FR", "ES", "CZ", "PL"],
        "gridDensity": "2x3",
        "groupByCategory": True,
        "showCoverBanner": True,
        "fallbackProducts": [],
    }
    if os.path.exists(DEFAULTS_PATH):
        with open(DEFAULTS_PATH, "r", encoding="utf-8") as fh:
            cfg.update(json.load(fh))
    if os.path.exists(USER_CONFIG_PATH):
        try:
            with open(USER_CONFIG_PATH, "r", encoding="utf-8") as fh:
                user_cfg = json.load(fh)
            for k in (
                "apiBaseUrl", "productsPath", "presetBrands", "presetCategories",
                "presetCountries", "gridDensity", "groupByCategory", "showCoverBanner",
            ):
                if k in user_cfg:
                    cfg[k] = user_cfg[k]
        except Exception:
            pass
    return cfg


def save_user_settings(
    api_url: str,
    products_path: str,
    brands: List[str],
    categories: List[str],
    countries: List[str],
    grid_density: str,
    group_by_category: bool,
    show_cover: bool,
) -> None:
    try:
        os.makedirs(os.path.dirname(USER_CONFIG_PATH), exist_ok=True)
        with open(USER_CONFIG_PATH, "w", encoding="utf-8") as fh:
            json.dump(
                {
                    "apiBaseUrl": api_url,
                    "productsPath": products_path,
                    "presetBrands": brands,
                    "presetCategories": categories,
                    "presetCountries": countries,
                    "gridDensity": grid_density,
                    "groupByCategory": group_by_category,
                    "showCoverBanner": show_cover,
                },
                fh,
                indent=2,
            )
    except Exception:
        pass


def slugify(val: str) -> str:
    clean_text = val.lstrip("↳ ").replace("®", "").strip()
    known = BRAND_NAME_TO_SLUG.get(clean_text.lower())
    if known:
        return known
    cleaned = re.sub(r"[^a-z0-9]+", "-", clean_text.lower())
    return cleaned.strip("-")


def http_get_text(url: str, accept: str = "application/json", retries: int = 1) -> Tuple[str, str, str]:
    last_err: Exception = RuntimeError("Request failed")
    for attempt in range(retries + 1):
        try:
            req = urllib.request.Request(
                url,
                headers={"Accept": accept, "User-Agent": "Lidlr-Catalog-Studio/1.2"},
            )
            with urllib.request.urlopen(req, timeout=14) as resp:
                ctype = resp.headers.get("Content-Type", "")
                final_url = resp.geturl() or url
                return resp.read().decode("utf-8", errors="replace"), ctype, final_url
        except Exception as exc:
            last_err = exc
            if attempt < retries:
                import time
                time.sleep(0.35)
    raise last_err


def parse_html_cards_and_cats(html_text: str, origin: str) -> Tuple[Dict[str, str], List[Tuple[str, str]]]:
    images_by_erp: Dict[str, str] = {}
    categories: List[Tuple[str, str]] = []
    seen_cats: Set[str] = set()

    for m in re.finditer(
        r'name="category"[^>]*value="([^"]+)"[\\s\\S]{0,220}?<span class="facet-label">([^<]+)</span>',
        html_text,
    ):
        slug = m.group(1).strip()
        name = html_lib.unescape(m.group(2)).lstrip("↳ ").strip()
        if slug and name and slug not in seen_cats:
            seen_cats.add(slug)
            categories.append((slug, name))

    if not categories:
        for m in re.finditer(
            r'name="category"[^>]*value="([^"]+)"[\\s\\S]{0,220}?<span[^>]*>([^<]+)</span>',
            html_text,
        ):
            slug = m.group(1).strip()
            name = html_lib.unescape(m.group(2)).lstrip("↳ ").strip()
            if slug and name and slug not in seen_cats:
                seen_cats.add(slug)
                categories.append((slug, name))

    for m in re.finditer(
        r'href="/products/([0-9]+)"[\\s\\S]{0,600}?<img[^>]*src="([^"]+)"',
        html_text,
    ):
        erp = m.group(1).strip()
        src = html_lib.unescape(m.group(2)).strip()
        if erp and src:
            full = src if src.startswith("http") else f"{origin}{'' if src.startswith('/') else '/'}{src}"
            images_by_erp[erp] = full

    return images_by_erp, categories


NON_ENGLISH_RE = re.compile(
    r"\\b(?:für|mit|und|aus|oder|zum|zur|bei|damen|herren|kinder|akku|bohrkronen|schrauber|set di|con|per|senza|ricaricabile|combinato|cacciaviti|scalpello|seghetto|pialla|smerigliatrice|angolare|pezzi|pour|avec|sans|homme|femme|enfant|acier|inoxydable|batería|inteligente|taladro|sierra|juego|conjunto|brocas|pontas|rebarbadora|aparafusadora|percussão|acessórios|acessorios|voor|met|zonder|sada|vrtačka|zestaw|piła)\\b",
    re.I,
)
FOREIGN_CHAR_RE = re.compile(r"[äöüßáéíóúñçãõłżźćńśěščřžů]", re.I)


def needs_english_translation(title: str, title_orig: str = "") -> bool:
    clean = title.strip()
    if not clean:
        return False
    if NON_ENGLISH_RE.search(clean) or FOREIGN_CHAR_RE.search(clean):
        return True
    if not title_orig or clean.lower() == title_orig.strip().lower():
        return True
    return False


def parse_product_detail_page(html_text: str, origin: str) -> Tuple[str, str, str]:
    en_title = ""
    orig_title = ""
    h1_m = re.search(r"<h1[^>]*>([\\s\\S]*?)</h1>", html_text, re.I)
    if h1_m:
        h1_inner = h1_m.group(1)
        orig_m = re.search(r'<span[^>]*class="orig"[^>]*>([\\s\\S]*?)</span>', h1_inner, re.I)
        if orig_m:
            orig_title = html_lib.unescape(re.sub(r"<[^>]+>", "", orig_m.group(1))).strip()
        cleaned_main = re.sub(r'<span[^>]*class="orig"[^>]*>[\\s\\S]*?</span>', "", h1_inner, flags=re.I)
        cleaned_main = html_lib.unescape(re.sub(r"<[^>]+>", "", cleaned_main)).strip()
        en_title = cleaned_main

    img_url = ""
    img_m = re.search(r'<img[^>]*src="(/api/(?:images|img)[^"]+)"', html_text, re.I)
    if img_m:
        src = html_lib.unescape(img_m.group(1)).strip()
        img_url = src if src.startswith("http") else f"{origin}{'' if src.startswith('/') else '/'}{src}"

    return en_title, orig_title, img_url


MAX_PAGES_PER_COUNTRY = 15


def fetch_lidlr_catalog(
    base_url: str,
    path: str,
    selected_brands: List[str],
    selected_categories: List[str],
    selected_countries: List[str],
    progress_cb: Any = None,
) -> Dict[str, Any]:
    clean_base = base_url.strip().rstrip("/")
    clean_path = path.strip() if path.strip().startswith("/") else "/" + path.strip()
    probe_url = f"{clean_base}{clean_path}"

    text, ctype, final_url = http_get_text(probe_url)
    origin = "{0.scheme}://{0.netloc}".format(urllib.parse.urlparse(final_url))

    if "application/json" not in ctype and clean_path == "/products":
        text, ctype, final_url = http_get_text(f"{origin}/api/products")
        origin = "{0.scheme}://{0.netloc}".format(urllib.parse.urlparse(final_url))

    data = json.loads(text)

    # Faceted Lidlr API (e.g. lidlr.unifiedberets.com)
    if isinstance(data, dict) and "facets" in data and isinstance(data.get("products"), list):
        raw_brands = data["facets"].get("brands", [])
        live_by_slug = {str(b.get("slug", "")): b for b in raw_brands}
        brand_facets: List[str] = []
        brand_slug_lookup: Dict[str, str] = dict(BRAND_NAME_TO_SLUG)
        for slug_k, disp_name, _ in LIDLR_BRAND_TREE:
            live_entry = live_by_slug.get(slug_k)
            resolved_name = str(live_entry.get("name") or disp_name) if live_entry else disp_name
            brand_facets.append(resolved_name)
            brand_slug_lookup[resolved_name.lower()] = slug_k
        for b in raw_brands:
            b_slug = str(b.get("slug", ""))
            b_name = str(b.get("name", b_slug))
            if b_name and b_name not in brand_facets:
                brand_facets.append(b_name)
                if b_slug:
                    brand_slug_lookup[b_name.lower()] = b_slug

        country_facets = [c.get("code", "").upper() for c in data["facets"].get("countries", []) if c.get("code")]

        try:
            root_html, _, _ = http_get_text(f"{origin}/products", "text/html")
            img_map, cat_facets = parse_html_cards_and_cats(root_html, origin)
        except Exception:
            img_map, cat_facets = {}, []

        if not cat_facets:
            cat_facets = list(DEFAULT_CATEGORIES)
        cat_name_by_slug = dict(cat_facets)

        def to_brand_slug(label: str) -> str:
            clean = label.lstrip("↳ ").replace("®", "").strip().lower()
            return brand_slug_lookup.get(clean) or slugify(clean)

        brand_slugs = [to_brand_slug(b) for b in selected_brands] if selected_brands else [to_brand_slug(b) for b in brand_facets[:3]]
        cat_slugs = [slugify(c) for c in selected_categories] if selected_categories else [""]
        countries = [c.upper() for c in selected_countries[:8]] if selected_countries else country_facets[:5]

        merged: Dict[str, Dict[str, Any]] = {}
        translation_needed: Set[str] = set()

        def ingest_json_page(payload: Dict[str, Any], cat_slug: str, c_code: str) -> None:
            cat_label = cat_name_by_slug.get(cat_slug, "Assortment") if cat_slug else "Assortment"
            for raw in payload.get("products", []):
                erp = str(raw.get("erpNumber") or "").strip()
                title = html_lib.unescape(str(raw.get("title") or "").strip())
                if not erp or not title:
                    continue
                title_orig = html_lib.unescape(str(raw.get("titleOriginal") or "").strip())
                if needs_english_translation(title, title_orig):
                    translation_needed.add(erp)
                else:
                    translation_needed.discard(erp)

                brand_name = str(raw.get("brandName") or "Lidl").replace("®", "").strip()
                listing = raw.get("listing") or {}
                p_code = str(listing.get("country") or c_code).upper()
                amt = listing.get("price")
                price_entry = None
                if isinstance(amt, (int, float)):
                    old_p = listing.get("oldPrice")
                    price_entry = {
                        "amount": float(amt),
                        "priceEur": listing.get("priceEur"),
                        "currency": str(listing.get("currency") or "EUR").upper(),
                        "promo": bool(listing.get("promo")) or (isinstance(old_p, (int, float)) and old_p > amt),
                        "originalAmount": float(old_p) if isinstance(old_p, (int, float)) else None,
                    }
                if erp in merged:
                    if price_entry:
                        merged[erp]["prices"][p_code] = price_entry
                    if not needs_english_translation(title, title_orig):
                        merged[erp]["name"] = title
                    if cat_slug and merged[erp]["category"] == "Assortment":
                        merged[erp]["category"] = cat_label
                        merged[erp]["categorySlug"] = cat_slug
                else:
                    merged[erp] = {
                        "id": erp,
                        "sku": erp,
                        "name": title,
                        "brand": brand_name,
                        "category": cat_label,
                        "categorySlug": cat_slug or "assortment",
                        "unitSize": f"ERP {erp}",
                        "imageUrl": img_map.get(erp, ""),
                        "prices": {p_code: price_entry} if price_entry else {},
                    }

        def fetch_country_json(cat_slug: str, c_code: str, page_num: int) -> Tuple[str, str, Dict[str, Any]]:
            params: Dict[str, Any] = {"country": c_code, "page": page_num}
            if brand_slugs:
                params["brand"] = ",".join(brand_slugs)
            if cat_slug:
                params["category"] = cat_slug
            q = urllib.parse.urlencode(params)
            try:
                raw_txt, _, _ = http_get_text(f"{origin}/api/products?{q}")
                return cat_slug, c_code, json.loads(raw_txt)
            except Exception:
                return cat_slug, c_code, {}

        def fetch_html_images(cat_slug: str, c_code: str, page_num: int) -> Dict[str, str]:
            params: Dict[str, Any] = {"country": c_code}
            if brand_slugs:
                params["brand"] = ",".join(brand_slugs)
            if cat_slug:
                params["category"] = cat_slug
            if page_num > 1:
                params["page"] = page_num
            q = urllib.parse.urlencode(params)
            try:
                html_txt, _, _ = http_get_text(f"{origin}/products?{q}", "text/html")
                cards, _ = parse_html_cards_and_cats(html_txt, origin)
                return cards
            except Exception:
                return {}

        page1_pairs = [(cs, cc) for cs in cat_slugs[:4] for cc in countries]
        extra_json_tasks: List[Tuple[str, str, int]] = []
        html_tasks: List[Tuple[str, str, int]] = []

        if progress_cb:
            progress_cb(f"Scanning {len(page1_pairs)} market feeds from Lidlr...")

        with ThreadPoolExecutor(max_workers=6) as pool:
            p1_futs = [pool.submit(fetch_country_json, cs, cc, 1) for cs, cc in page1_pairs]
            for f in p1_futs:
                cs, cc, payload = f.result()
                if payload:
                    ingest_json_page(payload, cs, cc)
                    html_tasks.append((cs, cc, 1))
                    tp = min(max(1, int(payload.get("totalPages") or 1)), MAX_PAGES_PER_COUNTRY)
                    for pg_n in range(2, tp + 1):
                        extra_json_tasks.append((cs, cc, pg_n))
                        html_tasks.append((cs, cc, pg_n))

        if extra_json_tasks:
            if progress_cb:
                progress_cb(f"Fetching {len(extra_json_tasks)} additional product pages...")
            with ThreadPoolExecutor(max_workers=6) as pool:
                for idx, res_tup in enumerate(pool.map(lambda args: fetch_country_json(*args), extra_json_tasks), 1):
                    cs, cc, payload = res_tup
                    if payload:
                        ingest_json_page(payload, cs, cc)
                    if progress_cb and idx % 6 == 0:
                        progress_cb(f"Fetched page {idx}/{len(extra_json_tasks)} ({len(merged)} unique products)...")

        if html_tasks:
            if progress_cb:
                progress_cb(f"Collecting card images across {len(html_tasks)} listing pages ({len(merged)} products)...")
            with ThreadPoolExecutor(max_workers=6) as pool:
                for cards in pool.map(lambda args: fetch_html_images(*args), html_tasks):
                    for erp_k, im_u in cards.items():
                        if erp_k not in img_map:
                            img_map[erp_k] = im_u

        for erp, item in merged.items():
            if not item["imageUrl"] and erp in img_map:
                item["imageUrl"] = img_map[erp]

        detail_targets = [
            prod for prod in merged.values()
            if (not prod.get("imageUrl")) or (prod["sku"] in translation_needed)
        ]
        detail_targets.sort(key=lambda p: 0 if not p.get("imageUrl") else 1)

        def fetch_detail_for_prod(prod: Dict[str, Any]) -> None:
            sku_code = prod["sku"]
            try:
                d_html, _, _ = http_get_text(f"{origin}/products/{sku_code}", "text/html")
                en_t, _, det_img = parse_product_detail_page(d_html, origin)
                if det_img and not prod.get("imageUrl"):
                    prod["imageUrl"] = det_img
                if en_t:
                    prod["name"] = en_t
            except Exception:
                pass

        if detail_targets:
            total_dt = len(detail_targets)
            with ThreadPoolExecutor(max_workers=8) as pool:
                for idx, _ in enumerate(pool.map(fetch_detail_for_prod, detail_targets), 1):
                    if progress_cb and (idx % 12 == 0 or idx == total_dt):
                        progress_cb(f"Translating titles & verifying images ({idx}/{total_dt})...")

        known_names = [b for b in brand_facets]
        for p in merged.values():
            if not any(kb.lower() == p["brand"].lower() for kb in known_names):
                known_names.append(p["brand"])

        return {
            "products": list(merged.values()),
            "brands": known_names,
            "categories": [name for _, name in cat_facets],
            "countries": country_facets or ALL_COUNTRIES,
        }

    # Generic REST Lidlr array/object
    raw_items = data if isinstance(data, list) else (
        data.get("products") or data.get("items") or data.get("data") or []
        if isinstance(data, dict) else []
    )
    normalized: List[Dict[str, Any]] = []
    for idx, item in enumerate(raw_items):
        if not isinstance(item, dict):
            continue
        name = str(item.get("name") or item.get("title") or "").strip()
        if not name:
            continue
        normalized.append({
            "id": str(item.get("id", f"item-{idx}")),
            "sku": str(item.get("sku", item.get("ean", f"SKU-{idx}"))),
            "name": name,
            "brand": str(item.get("brand", "Lidl")).replace("®", "").strip(),
            "category": str(item.get("category", "General Assortment")).strip(),
            "unitSize": str(item.get("unitSize", item.get("unit", "Standard"))),
            "imageUrl": str(item.get("imageUrl", item.get("image_url", item.get("image", "")))),
            "prices": item.get("prices") or {},
        })
    return {
        "products": normalized,
        "brands": sorted({p["brand"] for p in normalized}),
        "categories": sorted({p["category"] for p in normalized}),
        "countries": ALL_COUNTRIES,
    }


def run_gtk_app(defaults: Dict[str, Any]) -> None:
    import gi
    gi.require_version("Gtk", "3.0")
    from gi.repository import Gtk, GLib

    class LidlrWindow(Gtk.Window):
        def __init__(self) -> None:
            super().__init__(title="Lidlr Catalog Studio")
            self.set_default_size(940, 620)
            self.set_border_width(14)

            self.products: List[Dict[str, Any]] = defaults.get("fallbackProducts", [])
            self.brand_checks: Dict[str, Gtk.CheckButton] = {}
            self.category_checks: Dict[str, Gtk.CheckButton] = {}
            self.country_checks: Dict[str, Gtk.CheckButton] = {}

            root = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=12)
            self.add(root)

            # API Bar
            api_row = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=8)
            self.url_entry = Gtk.Entry()
            self.url_entry.set_text(defaults.get("apiBaseUrl", "https://lidlr.unifiedberets.com"))
            self.path_entry = Gtk.Entry()
            self.path_entry.set_text(defaults.get("productsPath", "/api/products"))
            self.path_entry.set_width_chars(16)
            sync_btn = Gtk.Button(label="Sync Lidlr API")
            sync_btn.connect("clicked", self.on_sync_clicked)
            api_row.pack_start(Gtk.Label(label="Lidlr URL:"), False, False, 0)
            api_row.pack_start(self.url_entry, True, True, 0)
            api_row.pack_start(self.path_entry, False, False, 0)
            api_row.pack_start(sync_btn, False, False, 0)
            root.pack_start(api_row, False, False, 0)

            self.status_label = Gtk.Label(
                label=f"Loaded {len(self.products)} sample products. Click Sync Lidlr API to pull live items, categories & prices."
            )
            self.status_label.set_xalign(0)
            root.pack_start(self.status_label, False, False, 0)

            # 3-Column Selection Grid: Brands | Categories | Countries
            cols = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=12)
            root.pack_start(cols, True, True, 0)

            brand_frame = Gtk.Frame(label="1. Select Brands")
            self.brand_box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=5)
            self.brand_box.set_border_width(10)
            b_scroll = Gtk.ScrolledWindow()
            b_scroll.add(self.brand_box)
            brand_frame.add(b_scroll)
            cols.pack_start(brand_frame, True, True, 0)

            cat_frame = Gtk.Frame(label="2. Select Categories")
            self.cat_box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=5)
            self.cat_box.set_border_width(10)
            cat_scroll = Gtk.ScrolledWindow()
            cat_scroll.add(self.cat_box)
            cat_frame.add(cat_scroll)
            cols.pack_start(cat_frame, True, True, 0)

            country_frame = Gtk.Frame(label="3. Country Prices")
            self.country_box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=5)
            self.country_box.set_border_width(10)
            c_scroll = Gtk.ScrolledWindow()
            c_scroll.add(self.country_box)
            country_frame.add(c_scroll)
            cols.pack_start(country_frame, True, True, 0)

            tree_names = [name for _, name, _ in LIDLR_BRAND_TREE]
            sample_extra = sorted(
                {
                    str(p.get("brand", "Lidl"))
                    for p in self.products
                    if str(p.get("brand", "Lidl")).lower() not in {n.lower() for n in tree_names}
                }
            )
            init_brands = tree_names + sample_extra
            init_cats = [name for _, name in DEFAULT_CATEGORIES]
            for p in self.products:
                pc = str(p.get("category", "Assortment"))
                if pc and pc not in init_cats:
                    init_cats.append(pc)
            self.rebuild_checks(
                self.brand_box,
                self.brand_checks,
                init_brands,
                set(defaults.get("presetBrands", [])),
                sub_items=SUBBRAND_SET,
            )
            self.rebuild_checks(
                self.cat_box,
                self.category_checks,
                init_cats,
                set(defaults.get("presetCategories", [])),
                default_all_when_empty=False,
            )
            self.rebuild_checks(
                self.country_box,
                self.country_checks,
                ALL_COUNTRIES,
                set(defaults.get("presetCountries", ["DE", "FR", "ES", "CZ", "PL"])),
            )

            # Footer Options + Export
            footer = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=12)
            self.density_combo = Gtk.ComboBoxText()
            self.density_combo.append("2x3", "2x3 Catalogue Grid (6/page)")
            self.density_combo.append("3x3", "3x3 Compact Grid (9/page)")
            self.density_combo.set_active_id(defaults.get("gridDensity", "2x3"))

            self.group_cat_cb = Gtk.CheckButton(label="Group by category")
            self.group_cat_cb.set_active(bool(defaults.get("groupByCategory", True)))

            self.cover_cb = Gtk.CheckButton(label="Cover page")
            self.cover_cb.set_active(bool(defaults.get("showCoverBanner", True)))

            export_btn = Gtk.Button(label="Generate Catalog PDF...")
            export_btn.connect("clicked", self.on_export_clicked)

            footer.pack_start(Gtk.Label(label="Layout:"), False, False, 0)
            footer.pack_start(self.density_combo, False, False, 0)
            footer.pack_start(self.group_cat_cb, False, False, 0)
            footer.pack_start(self.cover_cb, False, False, 0)
            footer.pack_end(export_btn, False, False, 0)
            root.pack_start(footer, False, False, 0)

        def rebuild_checks(
            self,
            container: Gtk.Box,
            store: Dict[str, Gtk.CheckButton],
            labels: List[str],
            active_set: set,
            default_all_when_empty: bool = True,
            sub_items: Set[str] = frozenset(),
        ) -> None:
            for child in container.get_children():
                container.remove(child)
            store.clear()
            active_lower = {str(x).lstrip("↳ ").lower() for x in active_set}
            for lbl in labels:
                display_lbl = f"   ↳ {lbl}" if lbl in sub_items else lbl
                cb = Gtk.CheckButton(label=display_lbl)
                cb.set_active((default_all_when_empty and not active_lower) or (lbl.lower() in active_lower))
                store[lbl] = cb
                container.pack_start(cb, False, False, 0)
            container.show_all()

        def on_sync_clicked(self, _btn: Gtk.Button) -> None:
            base = self.url_entry.get_text()
            path = self.path_entry.get_text()
            sel_b = [b for b, cb in self.brand_checks.items() if cb.get_active()]
            sel_cat = [c for c, cb in self.category_checks.items() if cb.get_active()]
            sel_c = [c for c, cb in self.country_checks.items() if cb.get_active()]
            save_user_settings(
                base,
                path,
                sel_b,
                sel_cat,
                sel_c,
                self.density_combo.get_active_id() or "2x3",
                self.group_cat_cb.get_active(),
                self.cover_cb.get_active(),
            )
            self.status_label.set_text("Syncing brands, categories, images & country prices from Lidlr...")

            def worker() -> None:
                try:
                    def report_prog(msg: str) -> None:
                        GLib.idle_add(lambda m=msg: self.status_label.set_text(m) or False)

                    res = fetch_lidlr_catalog(base, path, sel_b, sel_cat, sel_c, progress_cb=report_prog)

                    def done() -> bool:
                        fetched = res["products"]
                        if fetched:
                            self.products = fetched
                            merged_brands = list(res["brands"])
                            for _, tname, _ in LIDLR_BRAND_TREE:
                                if not any(mb.lower() == tname.lower() for mb in merged_brands):
                                    merged_brands.append(tname)
                            self.rebuild_checks(
                                self.brand_box,
                                self.brand_checks,
                                merged_brands,
                                set(sel_b) or {p["brand"] for p in fetched},
                                sub_items=SUBBRAND_SET,
                            )
                            self.rebuild_checks(
                                self.cat_box,
                                self.category_checks,
                                res["categories"],
                                set(sel_cat),
                                default_all_when_empty=False,
                            )
                            self.status_label.set_text(
                                f"Synced {len(fetched)} live products across {len(sel_c or res['countries'])} markets."
                            )
                        else:
                            self.status_label.set_text("Connected, but 0 products matched those filters.")
                        return False

                    GLib.idle_add(done)
                except Exception as exc:
                    def fail() -> bool:
                        self.status_label.set_text(f"API error ({exc}); keeping current dataset.")
                        return False

                    GLib.idle_add(fail)

            threading.Thread(target=worker, daemon=True).start()

        def on_export_clicked(self, _btn: Gtk.Button) -> None:
            selected_brands = [b for b, cb in self.brand_checks.items() if cb.get_active()]
            selected_cats = [c for c, cb in self.category_checks.items() if cb.get_active()]
            selected_countries = [c for c, cb in self.country_checks.items() if cb.get_active()]
            if not selected_brands or not selected_countries:
                self.status_label.set_text("Select at least one brand and one country first.")
                return

            save_user_settings(
                self.url_entry.get_text(),
                self.path_entry.get_text(),
                selected_brands,
                selected_cats,
                selected_countries,
                self.density_combo.get_active_id() or "2x3",
                self.group_cat_cb.get_active(),
                self.cover_cb.get_active(),
            )

            dialog = Gtk.FileChooserDialog(
                title="Save Catalog PDF",
                parent=self,
                action=Gtk.FileChooserAction.SAVE,
            )
            dialog.add_buttons(
                Gtk.STOCK_CANCEL, Gtk.ResponseType.CANCEL,
                Gtk.STOCK_SAVE, Gtk.ResponseType.OK,
            )
            dialog.set_current_name("lidlr-brand-catalogue.pdf")
            if dialog.run() == Gtk.ResponseType.OK:
                out_path = dialog.get_filename()
                pages = generate_catalog_pdf(
                    out_path,
                    self.products,
                    selected_brands,
                    selected_countries,
                    selected_categories=selected_cats,
                    grid_density=self.density_combo.get_active_id() or "2x3",
                    group_by_category=self.group_cat_cb.get_active(),
                    show_cover=self.cover_cb.get_active(),
                )
                self.status_label.set_text(f"Exported {pages} pages to {out_path}")
            dialog.destroy()

    win = LidlrWindow()
    win.connect("destroy", Gtk.main_quit)
    win.show_all()
    Gtk.main()


def run_tk_app(defaults: Dict[str, Any]) -> None:
    import tkinter as tk
    from tkinter import filedialog, messagebox

    root = tk.Tk()
    root.title("Lidlr Catalog Studio")
    root.geometry("940x620")

    products: List[Dict[str, Any]] = list(defaults.get("fallbackProducts", []))
    brand_vars: Dict[str, tk.BooleanVar] = {}
    cat_vars: Dict[str, tk.BooleanVar] = {}
    country_vars: Dict[str, tk.BooleanVar] = {}

    top = tk.Frame(root, padx=12, pady=10)
    top.pack(fill="x")
    tk.Label(top, text="Lidlr API URL:").pack(side="left")
    url_var = tk.StringVar(value=defaults.get("apiBaseUrl", "https://lidlr.unifiedberets.com"))
    tk.Entry(top, textvariable=url_var, width=38).pack(side="left", padx=6)
    path_var = tk.StringVar(value=defaults.get("productsPath", "/api/products"))
    tk.Entry(top, textvariable=path_var, width=16).pack(side="left", padx=4)

    status_var = tk.StringVar(
        value=f"Loaded {len(products)} sample products. Click Sync API to pull live items, categories & prices."
    )
    tk.Label(root, textvariable=status_var, anchor="w", padx=12).pack(fill="x")

    mid = tk.Frame(root, padx=12, pady=8)
    mid.pack(fill="both", expand=True)

    def make_scrollable_box(parent: tk.Widget, title: str) -> tk.Frame:
        outer = tk.LabelFrame(parent, text=title, padx=4, pady=4)
        outer.pack(side="left", fill="both", expand=True, padx=4)
        canvas = tk.Canvas(outer, highlightthickness=0)
        sb_scroll = tk.Scrollbar(outer, orient="vertical", command=canvas.yview)
        inner = tk.Frame(canvas, padx=4, pady=4)
        inner.bind(
            "<Configure>",
            lambda _e: canvas.configure(scrollregion=canvas.bbox("all")),
        )
        canvas.create_window((0, 0), window=inner, anchor="nw")
        canvas.configure(yscrollcommand=sb_scroll.set)
        canvas.pack(side="left", fill="both", expand=True)
        sb_scroll.pack(side="right", fill="y")
        return inner

    b_frame = make_scrollable_box(mid, "1. Select Brands")
    cat_frame = make_scrollable_box(mid, "2. Select Categories")
    c_frame = make_scrollable_box(mid, "3. Country Prices")

    def populate_checks(
        container: tk.Frame,
        var_store: Dict[str, tk.BooleanVar],
        labels: List[str],
        active_set: Set[str],
        default_all_when_empty: bool = True,
        sub_items: Set[str] = frozenset(),
    ) -> None:
        for w in container.winfo_children():
            w.destroy()
        var_store.clear()
        active_lower = {str(x).lstrip("↳ ").lower() for x in active_set}
        for lbl in labels:
            checked = (default_all_when_empty and not active_lower) or (lbl.lower() in active_lower)
            var = tk.BooleanVar(value=checked)
            var_store[lbl] = var
            disp = f"   ↳ {lbl}" if lbl in sub_items else lbl
            tk.Checkbutton(container, text=disp, variable=var, anchor="w").pack(fill="x", anchor="w")

    preset_b = set(defaults.get("presetBrands", []))
    tk_brands = [name for _, name, _ in LIDLR_BRAND_TREE]
    for p in products:
        pb = str(p.get("brand", "Lidl"))
        if pb and not any(pb.lower() == b.lower() for b in tk_brands):
            tk_brands.append(pb)
    populate_checks(b_frame, brand_vars, tk_brands, preset_b, sub_items=SUBBRAND_SET)

    preset_cat = set(defaults.get("presetCategories", []))
    tk_cats = [cname for _, cname in DEFAULT_CATEGORIES]
    for p in products:
        pc = str(p.get("category", "Assortment"))
        if pc and pc not in tk_cats:
            tk_cats.append(pc)
    populate_checks(cat_frame, cat_vars, tk_cats, preset_cat, default_all_when_empty=False)

    preset_c = set(defaults.get("presetCountries", ["DE", "FR", "ES", "CZ", "PL"]))
    populate_checks(c_frame, country_vars, ALL_COUNTRIES, preset_c)

    def on_sync() -> None:
        sb = [b for b, v in brand_vars.items() if v.get()]
        scat = [c for c, v in cat_vars.items() if v.get()]
        sc = [c for c, v in country_vars.items() if v.get()]
        save_user_settings(
            url_var.get(),
            path_var.get(),
            sb,
            scat,
            sc,
            defaults.get("gridDensity", "2x3"),
            bool(defaults.get("groupByCategory", True)),
            bool(defaults.get("showCoverBanner", True)),
        )
        status_var.set("Syncing brands, categories, images & country prices from Lidlr...")

        def worker() -> None:
            try:
                def report_prog(msg: str) -> None:
                    root.after(0, lambda m=msg: status_var.set(m))

                res = fetch_lidlr_catalog(
                    url_var.get(), path_var.get(), sb, scat, sc, progress_cb=report_prog
                )

                def finish() -> None:
                    fetched = res["products"]
                    if fetched:
                        products.clear()
                        products.extend(fetched)
                        merged_brands = list(res["brands"])
                        for _, tname, _ in LIDLR_BRAND_TREE:
                            if not any(mb.lower() == tname.lower() for mb in merged_brands):
                                merged_brands.append(tname)
                        populate_checks(
                            b_frame,
                            brand_vars,
                            merged_brands,
                            set(sb) or {p["brand"] for p in fetched},
                            sub_items=SUBBRAND_SET,
                        )
                        populate_checks(
                            cat_frame,
                            cat_vars,
                            res["categories"],
                            set(scat),
                            default_all_when_empty=False,
                        )
                        status_var.set(
                            f"Synced {len(fetched)} live products across {len(sc or res['countries'])} markets."
                        )
                    else:
                        status_var.set("Connected, but 0 products matched those filters.")

                root.after(0, finish)
            except Exception as exc:
                root.after(0, lambda e=exc: messagebox.showwarning("Sync Failed", str(e)))

        threading.Thread(target=worker, daemon=True).start()

    def on_export() -> None:
        sb = [b for b, v in brand_vars.items() if v.get()]
        scat = [c for c, v in cat_vars.items() if v.get()]
        sc = [c for c, v in country_vars.items() if v.get()]
        if not sb or not sc:
            messagebox.showinfo("Selection Required", "Choose at least one brand and country.")
            return
        save_user_settings(
            url_var.get(),
            path_var.get(),
            sb,
            scat,
            sc,
            defaults.get("gridDensity", "2x3"),
            bool(defaults.get("groupByCategory", True)),
            bool(defaults.get("showCoverBanner", True)),
        )
        out = filedialog.asksaveasfilename(defaultextension=".pdf", initialfile="lidlr-catalogue.pdf")
        if out:
            pages = generate_catalog_pdf(
                out,
                products,
                sb,
                sc,
                selected_categories=scat,
                grid_density=defaults.get("gridDensity", "2x3"),
                group_by_category=bool(defaults.get("groupByCategory", True)),
                show_cover=bool(defaults.get("showCoverBanner", True)),
            )
            status_var.set(f"Exported {pages} pages to {out}")

    tk.Button(top, text="Sync API", command=on_sync).pack(side="left", padx=4)

    footer = tk.Frame(root, padx=12, pady=10)
    footer.pack(fill="x")
    tk.Button(footer, text="Generate Catalog PDF...", command=on_export, padx=14, pady=6).pack(
        side="right"
    )
    root.mainloop()


if __name__ == "__main__":
    cfg = load_defaults()
    try:
        run_gtk_app(cfg)
    except Exception:
        run_tk_app(cfg)
`;
}

export function generateLauncherScript(): string {
  return `#!/bin/sh
exec python3 /usr/share/lidlr-catalog/app.py "$@"
`;
}

export function generateAppRunScript(): string {
  return `#!/bin/sh
set -e
APPDIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
export APPDIR

if ! command -v python3 >/dev/null 2>&1; then
  echo "Python 3 is required to run Lidlr Catalog Studio." >&2
  exit 1
fi

if ! python3 -c "import reportlab, PIL" >/dev/null 2>&1; then
  VENV_DIR="\${XDG_DATA_HOME:-$HOME/.local/share}/lidlr-catalog/appimage-venv"
  if [ ! -x "$VENV_DIR/bin/python3" ]; then
    echo "Installing first-time Python PDF dependencies (reportlab, pillow) into $VENV_DIR..."
    python3 -m venv --system-site-packages "$VENV_DIR" 2>/dev/null || python3 -m venv "$VENV_DIR"
    "$VENV_DIR/bin/pip" install --quiet reportlab pillow
  fi
  exec "$VENV_DIR/bin/python3" "$APPDIR/usr/share/lidlr-catalog/app.py" "$@"
fi

exec python3 "$APPDIR/usr/share/lidlr-catalog/app.py" "$@"
`;
}

export function generateAppIconSvg(): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">
  <rect width="128" height="128" rx="24" fill="#0050AA"/>
  <rect x="0" y="106" width="128" height="22" rx="0" fill="#FACC15"/>
  <rect x="24" y="22" width="80" height="72" rx="8" fill="#FFFFFF"/>
  <rect x="34" y="34" width="60" height="10" rx="3" fill="#0050AA"/>
  <rect x="34" y="52" width="26" height="26" rx="4" fill="#F1F5F9"/>
  <rect x="66" y="52" width="28" height="10" rx="3" fill="#DC2626"/>
  <rect x="66" y="68" width="28" height="10" rx="3" fill="#CBD5E1"/>
</svg>
`;
}

export function generateWindowsLaunchPs1(
  appPy: string,
  pdfGenPy: string,
  defaultsJson: string
): string {
  const appB64 = Buffer.from(appPy, 'utf8').toString('base64');
  const pdfB64 = Buffer.from(pdfGenPy, 'utf8').toString('base64');
  const defB64 = Buffer.from(defaultsJson, 'utf8').toString('base64');

  return `$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$AppDir = Join-Path $env:LOCALAPPDATA "LidlrCatalogStudio"
New-Item -ItemType Directory -Force -Path $AppDir | Out-Null

$AppB64 = "${appB64}"
$PdfB64 = "${pdfB64}"
$DefB64 = "${defB64}"

[System.IO.File]::WriteAllBytes((Join-Path $AppDir "app.py"), [System.Convert]::FromBase64String($AppB64))
[System.IO.File]::WriteAllBytes((Join-Path $AppDir "pdf_generator.py"), [System.Convert]::FromBase64String($PdfB64))
[System.IO.File]::WriteAllBytes((Join-Path $AppDir "defaults.json"), [System.Convert]::FromBase64String($DefB64))

function Find-Python {
  foreach ($cmd in @("python.exe", "python3.exe", "py.exe")) {
    $found = Get-Command $cmd -ErrorAction SilentlyContinue
    if ($found) {
      if ($cmd -eq "py.exe") {
        try { & py -3 -c "import sys" 2>$null; if ($LASTEXITCODE -eq 0) { return @("py", "-3") } } catch {}
      } else {
        try { & $found.Source -c "import sys; assert sys.version_info[0]==3" 2>$null; if ($LASTEXITCODE -eq 0) { return @($found.Source) } } catch {}
      }
    }
  }
  $candidates = Get-ChildItem -Path (Join-Path $env:LOCALAPPDATA "Programs\\Python") -Filter "python.exe" -Recurse -ErrorAction SilentlyContinue
  if ($candidates) { return @($candidates[0].FullName) }
  return $null
}

$PyCmd = Find-Python
if (-not $PyCmd) {
  Write-Host "Python 3 not detected. Attempting automatic install via winget..."
  $winget = Get-Command winget.exe -ErrorAction SilentlyContinue
  if ($winget) {
    & winget install -e --id Python.Python.3.12 --accept-package-agreements --accept-source-agreements
    $env:Path = [System.Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path", "User")
    $PyCmd = Find-Python
  }
}

if (-not $PyCmd) {
  Write-Host "Please install Python 3 from https://www.python.org/downloads/ and re-run this executable." -ForegroundColor Yellow
  Read-Host "Press Enter to exit"
  exit 1
}

$PyExe = $PyCmd[0]
$PyArgs = if ($PyCmd.Length -gt 1) { $PyCmd[1..($PyCmd.Length - 1)] } else { @() }

& $PyExe @PyArgs -c "import reportlab, PIL" 2>$null
$HasSysLibs = ($LASTEXITCODE -eq 0)

if (-not $HasSysLibs) {
  $VenvDir = Join-Path $AppDir "venv"
  $VenvPy = Join-Path $VenvDir "Scripts\\python.exe"
  if (-not (Test-Path $VenvPy)) {
    Write-Host "Installing first-time PDF dependencies (reportlab, pillow)..."
    & $PyExe @PyArgs -m venv $VenvDir
    & $VenvPy -m pip install --quiet --upgrade pip
    & $VenvPy -m pip install --quiet reportlab pillow
  }
  $RunPy = Join-Path $VenvDir "Scripts\\pythonw.exe"
  if (-not (Test-Path $RunPy)) { $RunPy = $VenvPy }
  Start-Process -FilePath $RunPy -ArgumentList (Join-Path $AppDir "app.py")
} else {
  $PyW = $PyExe -replace "python\\.exe$", "pythonw.exe"
  if (($PyArgs.Count -eq 0) -and (Test-Path $PyW)) {
    Start-Process -FilePath $PyW -ArgumentList (Join-Path $AppDir "app.py")
  } else {
    & $PyExe @PyArgs (Join-Path $AppDir "app.py")
  }
}
`;
}

export function generateDesktopEntry(): string {
  return `[Desktop Entry]
Type=Application
Name=Lidlr Catalog Studio
Comment=Generate multi-country retail flyer PDF catalogs from the Lidlr API
Exec=/usr/bin/lidlr-catalog
Icon=lidlr-catalog
Terminal=false
Categories=Office;Utility;
`;
}

export function generateDebianControl(config: DebPackageConfig, installedSizeKb: number): string {
  return `Package: ${config.packageName}
Version: ${config.version}
Section: utils
Priority: optional
Architecture: all
Installed-Size: ${installedSizeKb}
Replaces: ${config.packageName} (<< ${config.version})
Depends: python3, python3-reportlab, python3-requests, python3-pil, fonts-dejavu-core, python3-gi | python3-tk
Maintainer: ${config.maintainer}
Description: ${config.description}
 Desktop utility that connects to a Lidlr API server, lets users select
 brands, categories, and European country price lists, and renders retail
 catalogue PDFs using ReportLab with Unicode fonts and aspect-safe imagery.
`;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function extractAuthorName(maintainer: string): string {
  const withoutEmail = maintainer.replace(/<[^>]*>/g, '').trim();
  return withoutEmail || maintainer.trim() || 'Lidlr Catalog Studio';
}

export function generateAppStreamMetainfo(config: DebPackageConfig): string {
  const author = escapeXml(extractAuthorName(config.maintainer));
  const summary = escapeXml(config.description);
  const pkgId = escapeXml(config.packageName);
  const version = escapeXml(config.version);
  const today = new Date().toISOString().slice(0, 10);

  return `<?xml version="1.0" encoding="UTF-8"?>
<component type="desktop-application">
  <id>${pkgId}</id>
  <name>Lidlr Catalog Studio</name>
  <summary>${summary}</summary>
  <metadata_license>MIT</metadata_license>
  <project_license>MIT</project_license>
  <developer_name>${author}</developer_name>
  <developer id="io.lidlr.${pkgId.replace(/[^a-z0-9]/g, '')}">
    <name>${author}</name>
  </developer>
  <launchable type="desktop-id">lidlr-catalog.desktop</launchable>
  <description>
    <p>${summary}</p>
    <p>Connects to your Lidlr API server, lets you choose Lidl brands, product categories, and European country price markets, and exports print-ready retail catalogue PDFs.</p>
  </description>
  <releases>
    <release version="${version}" date="${today}"/>
  </releases>
</component>
`;
}

export function generateDebianCopyright(config: DebPackageConfig): string {
  const year = new Date().getFullYear();
  const author = extractAuthorName(config.maintainer);

  return `Format: https://www.debian.org/doc/packaging-manuals/copyright-format/1.0/
Upstream-Name: ${config.packageName}
Upstream-Contact: ${config.maintainer}

Files: *
Copyright: ${year} ${author}
License: MIT

License: MIT
 Permission is hereby granted, free of charge, to any person obtaining a copy
 of this software and associated documentation files (the "Software"), to deal
 in the Software without restriction, including without limitation the rights
 to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 copies of the Software, and to permit persons to whom the Software is
 furnished to do so, subject to the following conditions:
 .
 The above copyright notice and this permission notice shall be included in all
 copies or substantial portions of the Software.
 .
 THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 SOFTWARE.
`;
}


