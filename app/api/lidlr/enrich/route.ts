import { NextRequest, NextResponse } from 'next/server';
import {
  fetchTextWithRetry,
  isAllowedLidlrUrl,
  parseProductDetailPage,
  runWithConcurrency,
} from '@/lib/lidlr-scraper';

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      origin?: string;
      skus?: string[];
    };

    const origin = (body.origin ?? '').trim().replace(/\/+$/, '');
    const skus = Array.isArray(body.skus)
      ? body.skus
          .map((s) => String(s).trim())
          .filter((s) => /^[0-9A-Za-z_-]+$/.test(s))
          .slice(0, 40)
      : [];

    const check = isAllowedLidlrUrl(origin);
    if (!check.valid || !check.parsed) {
      return NextResponse.json({ error: check.reason }, { status: 400 });
    }

    const updates: Record<
      string,
      { name?: string; description?: string; imageUrl?: string }
    > = {};

    await runWithConcurrency(skus, 8, async (sku) => {
      try {
        const dRes = await fetchTextWithRetry(
          `${check.parsed!.origin}/products/${sku}`,
          {
            Accept: 'text/html',
            'User-Agent': 'Lidlr-Catalog-Studio/1.0',
          },
          10000,
          1
        );
        if (!dRes.ok) return;
        const detail = parseProductDetailPage(dRes.text, check.parsed!.origin);
        if (detail.englishTitle || detail.imageUrl) {
          updates[sku] = {
            ...(detail.englishTitle ? { name: detail.englishTitle } : {}),
            ...(detail.originalTitle && detail.originalTitle !== detail.englishTitle
              ? { description: detail.originalTitle }
              : {}),
            ...(detail.imageUrl ? { imageUrl: detail.imageUrl } : {}),
          };
        }
      } catch {
        // leave individual item unchanged on transient error
      }
    });

    return NextResponse.json({ updates });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Enrichment request failed.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
