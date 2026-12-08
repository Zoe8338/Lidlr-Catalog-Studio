export interface CountryInfo {
  code: string;
  name: string;
  currency: string;
  symbol: string;
  eurRate: number;
}

export interface PriceEntry {
  amount: number;
  currency: string;
  symbol?: string;
  priceEur?: number;
  promo?: boolean;
  originalAmount?: number;
}

export interface CatalogProduct {
  id: string;
  sku: string;
  name: string;
  brand: string;
  brandSlug?: string;
  category: string;
  categorySlug?: string;
  unitSize: string;
  imageUrl: string;
  description: string;
  prices: Record<string, PriceEntry>;
}

export interface BrandMeta {
  name: string;
  slug?: string;
  tagline: string;
  accentHex: string;
  category: string;
}

export interface CategoryFacet {
  slug: string;
  name: string;
  count?: number;
}

export interface BrandFacet {
  slug: string;
  name: string;
  count?: number;
}

export interface EndpointConfig {
  apiBaseUrl: string;
  productsPath: string;
  brandsPath: string;
  authHeader: string;
}

export interface CatalogSettings {
  catalogTitle: string;
  subtitle: string;
  gridDensity: '2x3' | '3x3';
  highlightLowestPrice: boolean;
  showSku: boolean;
  showCoverBanner: boolean;
  showBrandHeader: boolean;
  groupByCategory: boolean;
}

export interface DebPackageConfig {
  packageName: string;
  version: string;
  maintainer: string;
  description: string;
  defaultApiUrl: string;
  productsPath: string;
  presetBrands: string[];
  presetCategories: string[];
  presetCountries: string[];
  gridDensity: '2x3' | '3x3';
  groupByCategory: boolean;
  showCoverBanner: boolean;
}
