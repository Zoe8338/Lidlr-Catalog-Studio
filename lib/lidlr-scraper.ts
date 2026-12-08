import { CategoryFacet } from '@/lib/types';

export function isAllowedLidlrUrl(rawUrl: string): {
  valid: boolean;
  parsed?: URL;
  reason?: string;
} {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { valid: false, reason: 'Only HTTP and HTTPS Lidlr API URLs are allowed.' };
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === '169.254.169.254' ||
      host.startsWith('169.254.') ||
      host === 'metadata.google.internal'
    ) {
      return { valid: false, reason: 'Cloud metadata addresses are blocked.' };
    }
    return { valid: true, parsed };
  } catch {
    return { valid: false, reason: 'Invalid Lidlr API URL format.' };
  }
}

export function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) =>
      String.fromCodePoint(Number.parseInt(hex, 16))
    )
    .replace(/&#([0-9]+);/g, (_, dec) =>
      String.fromCodePoint(Number.parseInt(dec, 10))
    )
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ');
}

export function normalizeImageUrl(rawSrc: string, baseOrigin: string): string {
  const clean = decodeHtmlEntities(rawSrc).trim();
  if (!clean) return '';
  return clean.startsWith('http')
    ? clean
    : `${baseOrigin}${clean.startsWith('/') ? '' : '/'}${clean}`;
}

export function parseHtmlProductCards(
  html: string,
  baseOrigin: string
): {
  imagesByErp: Map<string, string>;
  categories: CategoryFacet[];
} {
  const imagesByErp = new Map<string, string>();
  const categories: CategoryFacet[] = [];
  const seenCats = new Set<string>();

  const catRegex =
    /name="category"[^>]*value="([^"]+)"[\s\S]{0,220}?<span class="facet-label">([^<]+)<\/span>(?:<span class="facet-count">([0-9]+)<\/span>)?/g;
  let catMatch: RegExpExecArray | null;
  while ((catMatch = catRegex.exec(html)) !== null) {
    const slug = catMatch[1].trim();
    const rawName = decodeHtmlEntities(catMatch[2]).replace(/^[↳\s]+/, '').trim();
    const count = catMatch[3] ? Number.parseInt(catMatch[3], 10) : undefined;
    if (slug && rawName && !seenCats.has(slug)) {
      seenCats.add(slug);
      categories.push({ slug, name: rawName, count });
    }
  }

  const cardRegex = /href="\/products\/([0-9]+)"[\s\S]{0,600}?<img[^>]*src="([^"]+)"/g;
  let cardMatch: RegExpExecArray | null;
  while ((cardMatch = cardRegex.exec(html)) !== null) {
    const erp = cardMatch[1].trim();
    const fullImg = normalizeImageUrl(cardMatch[2], baseOrigin);
    if (erp && fullImg) {
      imagesByErp.set(erp, fullImg);
    }
  }

  return { imagesByErp, categories };
}

export function parseProductDetailPage(
  html: string,
  baseOrigin: string
): { englishTitle?: string; originalTitle?: string; imageUrl?: string } {
  let englishTitle: string | undefined;
  let originalTitle: string | undefined;

  const h1Match = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html);
  if (h1Match) {
    const h1Inner = h1Match[1];
    const origMatch = /<span[^>]*class="orig"[^>]*>([\s\S]*?)<\/span>/i.exec(h1Inner);
    if (origMatch) {
      originalTitle = decodeHtmlEntities(origMatch[1].replace(/<[^>]+>/g, '')).trim();
    }
    const cleanMain = h1Inner
      .replace(/<span[^>]*class="orig"[^>]*>[\s\S]*?<\/span>/gi, '')
      .replace(/<[^>]+>/g, '');
    const decoded = decodeHtmlEntities(cleanMain).trim();
    if (decoded) englishTitle = decoded;
  }

  const imgMatch = /<img[^>]*src="(\/api\/(?:images|img)[^"]+)"/i.exec(html);
  const imageUrl = imgMatch ? normalizeImageUrl(imgMatch[1], baseOrigin) : undefined;

  return { englishTitle, originalTitle, imageUrl };
}

const NON_ENGLISH_WORD_RE =
  /\b(?:für|mit|und|aus|oder|zum|zur|bei|damen|herren|kinder|akku|bohrkronen|schrauber|schlüssel|zange|säge|schleifer|set di|con|per|senza|ricaricabile|combinato|cacciaviti|scalpello|seghetto|pialla|smerigliatrice|angolare|pezzi|pour|avec|sans|homme|femme|enfant|acier|inoxydable|batería|inteligente|taladro|sierra|juego|conjunto|brocas|pontas|rebarbadora|aparafusadora|percussão|acessórios|acessorios|voor|met|zonder|sada|vrtačka|zestaw|piła|batterie|perceuse|visseuse|disque|lame|coffret|clé|clés|llave|llaves|destornillador|martillo|atornillador|amoladora|fresadora|cepilladora|lijadora|pistola|cargador|tronzadora|ingletadora|mandril|maletín|chiavi|avvitatore|troncatrice|sega|caricatore|valigetta|trapano|levigatrice|fresa|spazzola|punte|inserti)\b/i;

export function needsEnglishTranslation(title: string, titleOriginal?: string): boolean {
  const cleanTitle = title.trim();
  if (!cleanTitle) return false;
  if (NON_ENGLISH_WORD_RE.test(cleanTitle)) return true;
  if (/[äöüßáéíóúñçãõłżźćńśěščřžů]/i.test(cleanTitle)) return true;
  if (!titleOriginal || cleanTitle.toLowerCase() === titleOriginal.trim().toLowerCase()) {
    return true;
  }
  return false;
}

export async function fetchTextWithRetry(
  url: string,
  headers: Record<string, string>,
  timeoutMs = 15000,
  retries = 1
): Promise<{
  ok: boolean;
  status: number;
  contentType: string;
  text: string;
  finalUrl: string;
}> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        headers,
        signal: controller.signal,
        cache: 'no-store',
        redirect: 'follow',
      });
      const text = await res.text();
      if (res.status >= 500 && attempt < retries) {
        await new Promise((r) => setTimeout(r, 350));
        continue;
      }
      return {
        ok: res.ok,
        status: res.status,
        contentType: res.headers.get('content-type') || '',
        text,
        finalUrl: res.url || url,
      };
    } catch (err) {
      lastError = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 350));
      }
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Request timed out');
}

export async function runWithConcurrency<T>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<void>
): Promise<void> {
  if (items.length === 0) return;
  let nextIdx = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (nextIdx < items.length) {
      const idx = nextIdx++;
      await worker(items[idx]);
    }
  });
  await Promise.all(runners);
}
