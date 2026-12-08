import { NextRequest, NextResponse } from 'next/server';
import { currencySymbol, normalizeLidlrPayload } from '@/lib/lidlr-normalizer';
import {
  decodeHtmlEntities,
  fetchTextWithRetry,
  isAllowedLidlrUrl,
  needsEnglishTranslation,
  parseHtmlProductCards,
  parseProductDetailPage,
  runWithConcurrency,
} from '@/lib/lidlr-scraper';
import {
  BRAND_NAME_TO_SLUG,
  COUNTRY_MAP,
  DEFAULT_LIDLR_CATEGORIES,
  LIDLR_BRAND_TREE,
} from '@/lib/sample-catalog';
import { BrandFacet, CatalogProduct, CategoryFacet } from '@/lib/types';

const MAX_PAGES_PER_COUNTRY = 15;

function slugify(val: string): string {
  const clean = val.replace(/^[↳\s]+/, '').replace(/®/g, '').trim();
  const known = BRAND_NAME_TO_SLUG[clean.toLowerCase()];
  if (known) return known;
  return clean
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

interface LidlrApiResponse {
  total?: number;
  page?: number;
  totalPages?: number;
  facets?: {
    brands?: Array<{ slug: string; name: string; parentId?: number | null; count?: number }>;
    countries?: Array<{ code: string; count?: number }>;
  };
  products?: Array<{
    erpNumber?: string;
    title?: string;
    titleOriginal?: string;
    brandName?: string;
    listing?: {
      country?: string;
      price?: number;
      priceEur?: number;
      oldPrice?: number | null;
      oldPriceEur?: number | null;
      currency?: string;
      promo?: unknown;
    };
  }>;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      apiBaseUrl?: string;
      productsPath?: string;
      authHeader?: string;
      brands?: string[];
      categories?: string[];
      countries?: string[];
    };

    const base = (body.apiBaseUrl ?? '').trim().replace(/\/+$/, '');
    let path = (body.productsPath ?? '/api/products').trim();

    if (!base) {
      return NextResponse.json(
        { error: 'Please enter a Lidlr API base URL.' },
        { status: 400 }
      );
    }

    if (!path.startsWith('/')) path = `/${path}`;
    const check = isAllowedLidlrUrl(`${base}${path}`);
    if (!check.valid || !check.parsed) {
      return NextResponse.json({ error: check.reason }, { status: 400 });
    }

    const headers: Record<string, string> = {
      Accept: 'application/json',
      'User-Agent': 'Lidlr-Catalog-Studio/1.0',
    };
    if (body.authHeader && body.authHeader.trim()) {
      headers.Authorization = body.authHeader.trim();
    }

    let probeUrl = check.parsed.toString();
    let initialRes = await fetchTextWithRetry(probeUrl, headers, 14000, 1);

    if (
      initialRes.ok &&
      !initialRes.contentType.includes('application/json') &&
      path === '/products'
    ) {
      const apiCandidate = `${new URL(initialRes.finalUrl).origin}/api/products`;
      const apiRes = await fetchTextWithRetry(apiCandidate, headers, 14000, 1);
      if (apiRes.ok && apiRes.contentType.includes('application/json')) {
        initialRes = apiRes;
        probeUrl = apiRes.finalUrl;
      }
    }

    if (!initialRes.ok) {
      return NextResponse.json(
        {
          error: `Lidlr API returned HTTP ${initialRes.status}`,
          endpoint: probeUrl,
        },
        { status: 502 }
      );
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(initialRes.text) as unknown;
    } catch {
      return NextResponse.json(
        {
          error:
            'Endpoint did not return valid JSON. Try `/api/products` for Lidlr web instances.',
          endpoint: probeUrl,
        },
        { status: 422 }
      );
    }

    const origin = new URL(initialRes.finalUrl).origin;
    const lidlrObj = parsedJson as LidlrApiResponse;

    const isFacetedLidlr = Boolean(
      lidlrObj &&
        typeof lidlrObj === 'object' &&
        lidlrObj.facets &&
        Array.isArray(lidlrObj.products)
    );

    if (isFacetedLidlr) {
      const rawBrandFacets = lidlrObj.facets?.brands ?? [];
      const liveBySlug = new Map(rawBrandFacets.map((b) => [b.slug, b]));
      const brandFacets: BrandFacet[] = LIDLR_BRAND_TREE.map((node) => {
        const live = liveBySlug.get(node.slug);
        return {
          slug: node.slug,
          name: live?.name ?? node.name,
          count: live?.count ?? node.count,
        };
      });
      for (const b of rawBrandFacets) {
        if (!LIDLR_BRAND_TREE.some((n) => n.slug === b.slug)) {
          brandFacets.push({ slug: b.slug, name: b.name, count: b.count });
        }
      }

      const brandSlugMap = new Map(
        brandFacets.map((b) => [b.name.toLowerCase(), b.slug])
      );
      const resolveBrandSlug = (nameOrSlug: string) => {
        const clean = nameOrSlug.replace(/^[↳\s]+/, '').trim().toLowerCase();
        return brandSlugMap.get(clean) ?? slugify(nameOrSlug);
      };

      const countryCodes = (lidlrObj.facets?.countries ?? []).map((c) =>
        c.code.toUpperCase()
      );

      // Fetch /products HTML once to discover category facets and fallback images
      const htmlRes = await fetchTextWithRetry(
        `${origin}/products`,
        {
          Accept: 'text/html',
          'User-Agent': 'Lidlr-Catalog-Studio/1.0',
        },
        14000,
        1
      );
      const parsedHtml = htmlRes.ok
        ? parseHtmlProductCards(htmlRes.text, origin)
        : { imagesByErp: new Map<string, string>(), categories: [] };

      const categoryFacets: CategoryFacet[] =
        parsedHtml.categories.length > 0
          ? parsedHtml.categories
          : DEFAULT_LIDLR_CATEGORIES;

      const selectedBrands =
        body.brands && body.brands.length > 0
          ? body.brands.map(resolveBrandSlug)
          : brandFacets.slice(0, 3).map((b) => b.slug);

      const selectedCategorySlugs =
        body.categories && body.categories.length > 0
          ? body.categories.map(slugify)
          : [];

      const targetCountries =
        body.countries && body.countries.length > 0
          ? body.countries.slice(0, 8).map((c) => c.toUpperCase())
          : countryCodes.slice(0, 5);

      const categoryMap = new Map(categoryFacets.map((c) => [c.slug, c.name]));
      const categoryQueries =
        selectedCategorySlugs.length > 0 ? selectedCategorySlugs.slice(0, 4) : [''];

      const mergedProducts = new Map<string, CatalogProduct>();
      const translationNeeded = new Set<string>();
      const imageMap = new Map(parsedHtml.imagesByErp);
      let hitPageCap = false;

      const ingestJsonPage = (
        json: LidlrApiResponse,
        catSlug: string,
        cCode: string
      ) => {
        const catName = catSlug ? categoryMap.get(catSlug) ?? catSlug : 'Assortment';
        for (const raw of json.products ?? []) {
          const erp = String(raw.erpNumber ?? '').trim();
          if (!erp || !raw.title) continue;

          const title = decodeHtmlEntities(raw.title.trim());
          const titleOrig = raw.titleOriginal
            ? decodeHtmlEntities(raw.titleOriginal.trim())
            : undefined;
          if (needsEnglishTranslation(title, titleOrig)) {
            translationNeeded.add(erp);
          } else {
            translationNeeded.delete(erp);
          }

          const brandName = String(raw.brandName ?? 'Lidl').replace(/®/g, '').trim();
          const existing = mergedProducts.get(erp);

          const listing = raw.listing;
          const priceCode = String(listing?.country ?? cCode).toUpperCase();
          const amount = typeof listing?.price === 'number' ? listing.price : null;
          const currency = String(
            listing?.currency ?? COUNTRY_MAP[priceCode]?.currency ?? 'EUR'
          ).toUpperCase();
          const oldPrice =
            typeof listing?.oldPrice === 'number' ? listing.oldPrice : undefined;

          const priceEntry =
            amount !== null
              ? {
                  amount,
                  currency,
                  symbol: currencySymbol(currency, priceCode),
                  priceEur:
                    typeof listing?.priceEur === 'number' ? listing.priceEur : undefined,
                  promo:
                    Boolean(listing?.promo) ||
                    (oldPrice !== undefined && oldPrice > amount),
                  originalAmount: oldPrice,
                }
              : null;

          if (existing) {
            if (priceEntry) existing.prices[priceCode] = priceEntry;
            if (!needsEnglishTranslation(title, titleOrig)) {
              existing.name = title;
            }
            if (catSlug && existing.category === 'Assortment') {
              existing.category = catName;
              existing.categorySlug = catSlug;
            }
          } else {
            mergedProducts.set(erp, {
              id: erp,
              sku: erp,
              name: title,
              brand: brandName,
              brandSlug: slugify(brandName),
              category: catName,
              categorySlug: catSlug || 'assortment',
              unitSize: `ERP ${erp}`,
              imageUrl: imageMap.get(erp) || '',
              description: titleOrig && titleOrig !== title ? titleOrig : '',
              prices: priceEntry ? { [priceCode]: priceEntry } : {},
            });
          }
        }
      };

      // Step 1: Fetch page 1 for every (category, country) pair to discover exact totalPages
      const page1Pairs: Array<{ catSlug: string; cCode: string }> = [];
      for (const catSlug of categoryQueries) {
        for (const cCode of targetCountries) {
          page1Pairs.push({ catSlug, cCode });
        }
      }

      const extraJsonPages: Array<{ catSlug: string; cCode: string; page: number }> = [];
      const htmlPagesToScrape: Array<{ catSlug: string; cCode: string; page: number }> = [];

      await runWithConcurrency(page1Pairs, 6, async ({ catSlug, cCode }) => {
        const u = new URL(`${origin}/api/products`);
        if (selectedBrands.length > 0) u.searchParams.set('brand', selectedBrands.join(','));
        if (catSlug) u.searchParams.set('category', catSlug);
        u.searchParams.set('country', cCode);
        u.searchParams.set('page', '1');

        try {
          const res = await fetchTextWithRetry(u.toString(), headers, 14000, 1);
          if (!res.ok) return;
          const json = JSON.parse(res.text) as LidlrApiResponse;
          ingestJsonPage(json, catSlug, cCode);
          htmlPagesToScrape.push({ catSlug, cCode, page: 1 });

          const totalPages = Math.max(1, Number(json.totalPages ?? 1));
          if (totalPages > MAX_PAGES_PER_COUNTRY) hitPageCap = true;
          const cappedPages = Math.min(totalPages, MAX_PAGES_PER_COUNTRY);
          for (let pg = 2; pg <= cappedPages; pg++) {
            extraJsonPages.push({ catSlug, cCode, page: pg });
            htmlPagesToScrape.push({ catSlug, cCode, page: pg });
          }
        } catch {
          // skip failed initial country page
        }
      });

      // Step 2: Fetch remaining paginated JSON pages + HTML card pages gently (concurrency = 6)
      await runWithConcurrency(extraJsonPages, 6, async ({ catSlug, cCode, page }) => {
        const u = new URL(`${origin}/api/products`);
        if (selectedBrands.length > 0) u.searchParams.set('brand', selectedBrands.join(','));
        if (catSlug) u.searchParams.set('category', catSlug);
        u.searchParams.set('country', cCode);
        u.searchParams.set('page', String(page));

        try {
          const res = await fetchTextWithRetry(u.toString(), headers, 14000, 1);
          if (!res.ok) return;
          const json = JSON.parse(res.text) as LidlrApiResponse;
          ingestJsonPage(json, catSlug, cCode);
        } catch {
          // ignore transient page failure
        }
      });

      await runWithConcurrency(htmlPagesToScrape, 6, async ({ catSlug, cCode, page }) => {
        const u = new URL(`${origin}/products`);
        if (selectedBrands.length > 0) u.searchParams.set('brand', selectedBrands.join(','));
        if (catSlug) u.searchParams.set('category', catSlug);
        u.searchParams.set('country', cCode);
        if (page > 1) u.searchParams.set('page', String(page));

        try {
          const r = await fetchTextWithRetry(
            u.toString(),
            { Accept: 'text/html', 'User-Agent': 'Lidlr-Catalog-Studio/1.0' },
            14000,
            1
          );
          if (r.ok) {
            const cards = parseHtmlProductCards(r.text, origin);
            cards.imagesByErp.forEach((imgUrl, erp) => {
              if (!imageMap.has(erp)) imageMap.set(erp, imgUrl);
            });
          }
        } catch {
          // ignore transient HTML page failure
        }
      });

      for (const p of mergedProducts.values()) {
        if (!p.imageUrl && imageMap.has(p.sku)) {
          p.imageUrl = imageMap.get(p.sku) || '';
        }
      }

      // Collect items needing missing image OR English translation
      const detailTargets = Array.from(mergedProducts.values()).filter(
        (p) => !p.imageUrl || translationNeeded.has(p.sku)
      );
      detailTargets.sort((a, b) => Number(Boolean(a.imageUrl)) - Number(Boolean(b.imageUrl)));

      // Enrich inline when small (<= 24); for larger sets, return needsEnrichSkus so UI batches cleanly
      let remainingEnrichSkus: string[] = [];
      if (detailTargets.length <= 24) {
        await runWithConcurrency(detailTargets, 8, async (prod) => {
          try {
            const dRes = await fetchTextWithRetry(
              `${origin}/products/${prod.sku}`,
              { Accept: 'text/html', 'User-Agent': 'Lidlr-Catalog-Studio/1.0' },
              10000,
              1
            );
            if (!dRes.ok) return;
            const detail = parseProductDetailPage(dRes.text, origin);
            if (detail.imageUrl && !prod.imageUrl) {
              prod.imageUrl = detail.imageUrl;
            }
            if (detail.englishTitle) {
              prod.name = detail.englishTitle;
              if (detail.originalTitle && detail.originalTitle !== detail.englishTitle) {
                prod.description = detail.originalTitle;
              }
            }
          } catch {
            // keep best available fields
          }
        });
      } else {
        remainingEnrichSkus = detailTargets.map((p) => p.sku);
      }

      const finalProducts = Array.from(mergedProducts.values());

      return NextResponse.json({
        source: 'live',
        adapter: 'lidlr-web',
        endpoint: `${origin}/api/products`,
        origin,
        products: finalProducts,
        needsEnrichSkus: remainingEnrichSkus,
        hitPageCap,
        brands: Array.from(new Set(finalProducts.map((p) => p.brand))).sort(),
        brandFacets,
        categoryFacets,
        countries: countryCodes,
      });
    }

    // Generic REST Lidlr API fallback
    const products = normalizeLidlrPayload(parsedJson);
    if (products.length === 0) {
      return NextResponse.json(
        {
          error:
            'Connected to endpoint, but zero recognizable product items were found in the JSON payload.',
          endpoint: probeUrl,
        },
        { status: 422 }
      );
    }

    const brands = Array.from(new Set(products.map((p) => p.brand))).sort();
    const countries = Array.from(
      new Set(products.flatMap((p) => Object.keys(p.prices)))
    ).sort();
    const categories = Array.from(
      new Set(products.map((p) => p.category))
    ).map((name) => ({ slug: slugify(name), name }));

    return NextResponse.json({
      source: 'live',
      adapter: 'generic-json',
      endpoint: probeUrl,
      origin,
      products,
      needsEnrichSkus: [],
      hitPageCap: false,
      brands,
      brandFacets: brands.map((name) => ({ slug: slugify(name), name })),
      categoryFacets: categories,
      countries,
    });
  } catch (err) {
    const message =
      err instanceof Error && err.name === 'AbortError'
        ? 'Timed out waiting for Lidlr API response.'
        : err instanceof Error
          ? err.message
          : 'Unable to reach Lidlr API endpoint.';

    return NextResponse.json({ error: message }, { status: 502 });
  }
}
