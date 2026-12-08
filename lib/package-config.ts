import { SAMPLE_PRODUCTS } from '@/lib/sample-catalog';
import { CatalogProduct, DebPackageConfig } from '@/lib/types';

export function sanitizePkgName(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9+.-]/g, '-')
    .replace(/^-+/, '');
  return cleaned || 'lidlr-catalog-studio';
}

export function sanitizeVersion(raw: string): string {
  const cleaned = raw.replace(/[^0-9A-Za-z.+~-]/g, '');
  return cleaned || '1.2.0';
}

export function normalizePackageInput(body: {
  config?: Partial<DebPackageConfig>;
  products?: CatalogProduct[];
}): { config: DebPackageConfig; products: CatalogProduct[] } {
  const rawConfig = body.config ?? {};
  const config: DebPackageConfig = {
    packageName: sanitizePkgName(rawConfig.packageName ?? 'lidlr-catalog-studio'),
    version: sanitizeVersion(rawConfig.version ?? '1.2.0'),
    maintainer: (rawConfig.maintainer ?? 'Lidlr Catalog Studio <studio@example.org>')
      .replace(/[\r\n]/g, ' ')
      .trim(),
    description: (
      rawConfig.description ??
      'Multi-country retail flyer PDF catalog generator for Lidlr'
    )
      .replace(/[\r\n]/g, ' ')
      .trim(),
    defaultApiUrl: (rawConfig.defaultApiUrl ?? 'https://lidlr.unifiedberets.com').trim(),
    productsPath: (rawConfig.productsPath ?? '/api/products').trim(),
    presetBrands: Array.isArray(rawConfig.presetBrands) ? rawConfig.presetBrands : [],
    presetCategories: Array.isArray(rawConfig.presetCategories)
      ? rawConfig.presetCategories
      : [],
    presetCountries: Array.isArray(rawConfig.presetCountries)
      ? rawConfig.presetCountries
      : ['DE', 'FR', 'ES', 'CZ', 'PL'],
    gridDensity: rawConfig.gridDensity === '3x3' ? '3x3' : '2x3',
    groupByCategory: rawConfig.groupByCategory ?? true,
    showCoverBanner: rawConfig.showCoverBanner ?? true,
  };

  const products =
    Array.isArray(body.products) && body.products.length > 0
      ? body.products
      : SAMPLE_PRODUCTS;

  return { config, products };
}
