import { COUNTRY_MAP } from './sample-catalog';
import { CatalogProduct, PriceEntry } from './types';

function coerceNumber(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const cleaned = val.replace(',', '.').replace(/[^0-9.-]/g, '');
    const parsed = Number.parseFloat(cleaned);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function currencySymbol(code: string, countryCode?: string): string {
  const upper = code.toUpperCase();
  if (upper === 'EUR') return '€';
  if (upper === 'GBP') return '£';
  if (upper === 'PLN') return 'zł';
  if (upper === 'CZK') return 'Kč';
  if (upper === 'HUF') return 'Ft';
  if (upper === 'RON') return 'lei';
  if (upper === 'BGN') return 'лв';
  if (upper === 'DKK' || upper === 'SEK') return 'kr';
  if (upper === 'CHF') return 'CHF';
  if (upper === 'USD') return '$';
  if (countryCode && COUNTRY_MAP[countryCode]) {
    return COUNTRY_MAP[countryCode].symbol;
  }
  return upper;
}

function normalizePriceMap(rawItem: Record<string, unknown>): Record<string, PriceEntry> {
  const prices: Record<string, PriceEntry> = {};

  // Handle Lidlr unifiedberets.com single `listing` object
  if (rawItem.listing && typeof rawItem.listing === 'object') {
    const l = rawItem.listing as Record<string, unknown>;
    const code = String(l.country ?? '').trim().toUpperCase();
    const amount = coerceNumber(l.price ?? l.amount);
    if (code && amount !== null) {
      const currency = String(
        l.currency ?? COUNTRY_MAP[code]?.currency ?? 'EUR'
      ).toUpperCase();
      const priceEur = coerceNumber(l.priceEur);
      const oldPrice = coerceNumber(l.oldPrice ?? l.oldPriceEur);
      prices[code] = {
        amount,
        currency,
        symbol: currencySymbol(currency, code),
        priceEur: priceEur ?? undefined,
        promo: Boolean(l.promo) || (oldPrice !== null && oldPrice > amount),
        originalAmount: oldPrice ?? undefined,
      };
      return prices;
    }
  }

  const rawPrices = rawItem.prices ?? rawItem.countryPrices ?? rawItem.country_prices;

  if (Array.isArray(rawPrices)) {
    for (const entry of rawPrices) {
      if (!entry || typeof entry !== 'object') continue;
      const obj = entry as Record<string, unknown>;
      const code = String(
        obj.country ?? obj.countryCode ?? obj.country_code ?? obj.market ?? ''
      )
        .trim()
        .toUpperCase();
      const amount = coerceNumber(obj.amount ?? obj.price ?? obj.value);
      if (!code || amount === null) continue;
      const currency = String(
        obj.currency ?? COUNTRY_MAP[code]?.currency ?? 'EUR'
      ).toUpperCase();
      const originalAmount = coerceNumber(
        obj.originalAmount ?? obj.original_price ?? obj.oldPrice
      );
      const priceEur = coerceNumber(obj.priceEur);
      prices[code] = {
        amount,
        currency,
        symbol: currencySymbol(currency, code),
        priceEur: priceEur ?? undefined,
        promo: Boolean(obj.promo ?? obj.isPromo ?? obj.discount),
        originalAmount: originalAmount ?? undefined,
      };
    }
    return prices;
  }

  if (rawPrices && typeof rawPrices === 'object') {
    for (const [rawCode, val] of Object.entries(rawPrices as Record<string, unknown>)) {
      const code = rawCode.trim().toUpperCase();
      if (!code) continue;
      if (typeof val === 'number' || typeof val === 'string') {
        const amount = coerceNumber(val);
        if (amount === null) continue;
        const currency = COUNTRY_MAP[code]?.currency ?? 'EUR';
        prices[code] = {
          amount,
          currency,
          symbol: currencySymbol(currency, code),
        };
      } else if (val && typeof val === 'object') {
        const obj = val as Record<string, unknown>;
        const amount = coerceNumber(obj.amount ?? obj.price ?? obj.value ?? obj.current);
        if (amount === null) continue;
        const currency = String(
          obj.currency ?? COUNTRY_MAP[code]?.currency ?? 'EUR'
        ).toUpperCase();
        const originalAmount = coerceNumber(
          obj.originalAmount ?? obj.original_price ?? obj.oldPrice
        );
        const priceEur = coerceNumber(obj.priceEur);
        prices[code] = {
          amount,
          currency,
          symbol: currencySymbol(currency, code),
          priceEur: priceEur ?? undefined,
          promo: Boolean(obj.promo ?? obj.isPromo ?? obj.discount),
          originalAmount: originalAmount ?? undefined,
        };
      }
    }
    return prices;
  }

  const singleCountry = String(
    rawItem.country ?? rawItem.countryCode ?? rawItem.market ?? ''
  )
    .trim()
    .toUpperCase();
  const singleAmount = coerceNumber(rawItem.price ?? rawItem.amount);
  if (singleCountry && singleAmount !== null) {
    const currency = String(
      rawItem.currency ?? COUNTRY_MAP[singleCountry]?.currency ?? 'EUR'
    ).toUpperCase();
    prices[singleCountry] = {
      amount: singleAmount,
      currency,
      symbol: currencySymbol(currency, singleCountry),
      promo: Boolean(rawItem.promo),
    };
  }

  return prices;
}

export function normalizeLidlrPayload(
  payload: unknown,
  defaultCategory?: { name: string; slug: string }
): CatalogProduct[] {
  let rawArray: unknown[] = [];

  if (Array.isArray(payload)) {
    rawArray = payload;
  } else if (payload && typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    const candidate =
      obj.products ?? obj.items ?? obj.data ?? obj.results ?? obj.catalog;
    if (Array.isArray(candidate)) {
      rawArray = candidate;
    }
  }

  const mergedByKey = new Map<string, CatalogProduct>();

  rawArray.forEach((entry, index) => {
    if (!entry || typeof entry !== 'object') return;
    const raw = entry as Record<string, unknown>;

    const name = String(
      raw.name ?? raw.title ?? raw.productName ?? raw.product_name ?? ''
    ).trim();
    if (!name) return;

    const brandRaw = String(
      raw.brandName ?? raw.brand ?? raw.manufacturer ?? 'Lidl Brand'
    )
      .replace(/®/g, '')
      .trim();

    const sku = String(
      raw.erpNumber ?? raw.sku ?? raw.ean ?? raw.ian ?? raw.code ?? raw.id ?? `LID-${index + 100}`
    ).trim();

    const id = String(raw.id ?? raw.erpNumber ?? sku ?? `${brandRaw}-${index}`).trim();
    const category = String(
      raw.category ?? raw.department ?? raw.group ?? defaultCategory?.name ?? 'General Assortment'
    ).trim();
    const categorySlug = String(
      raw.categorySlug ?? defaultCategory?.slug ?? category.toLowerCase().replace(/[^a-z0-9]+/g, '-')
    );
    const unitSize = String(
      raw.unitSize ?? raw.unit ?? raw.size ?? raw.weight ?? raw.volume ?? `ERP ${sku}`
    ).trim();
    const imageUrl = String(
      raw.imageUrl ?? raw.image_url ?? raw.image ?? raw.img ?? raw.thumbnail ?? ''
    ).trim();
    const description = String(
      raw.description ?? raw.titleOriginal ?? raw.summary ?? raw.subtitle ?? ''
    ).trim();

    const prices = normalizePriceMap(raw);
    const mergeKey = `${brandRaw.toLowerCase()}::${sku.toLowerCase()}`;

    const existing = mergedByKey.get(mergeKey);
    if (existing) {
      existing.prices = { ...existing.prices, ...prices };
      if (!existing.imageUrl && imageUrl) existing.imageUrl = imageUrl;
    } else {
      mergedByKey.set(mergeKey, {
        id,
        sku,
        name,
        brand: brandRaw,
        brandSlug: brandRaw.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        category,
        categorySlug,
        unitSize,
        imageUrl,
        description: description === name ? '' : description,
        prices,
      });
    }
  });

  return Array.from(mergedByKey.values());
}

const POSTFIX_CURRENCIES = new Set(['PLN', 'CZK', 'HUF', 'RON', 'BGN', 'DKK', 'SEK']);

export function formatPrice(entry: PriceEntry): string {
  const sym = entry.symbol ?? currencySymbol(entry.currency);
  const formatted = entry.amount.toFixed(2);
  if (POSTFIX_CURRENCIES.has(entry.currency.toUpperCase())) {
    return `${formatted} ${sym}`;
  }
  return `${sym}${formatted}`;
}

export function findLowestCountryCode(
  product: CatalogProduct,
  selectedCountries: string[]
): string | null {
  let bestCode: string | null = null;
  let bestEur = Number.POSITIVE_INFINITY;

  for (const code of selectedCountries) {
    const entry = product.prices[code];
    if (!entry) continue;
    const rate = COUNTRY_MAP[code]?.eurRate ?? 1;
    const normalizedEur = entry.priceEur ?? entry.amount * rate;
    if (normalizedEur < bestEur) {
      bestEur = normalizedEur;
      bestCode = code;
    }
  }

  return bestCode;
}
