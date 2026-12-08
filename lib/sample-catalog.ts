import { BrandMeta, CatalogProduct, CategoryFacet, CountryInfo } from './types';

export const EUROPEAN_COUNTRIES: CountryInfo[] = [
  { code: 'DE', name: 'Germany', currency: 'EUR', symbol: '€', eurRate: 1 },
  { code: 'FR', name: 'France', currency: 'EUR', symbol: '€', eurRate: 1 },
  { code: 'ES', name: 'Spain', currency: 'EUR', symbol: '€', eurRate: 1 },
  { code: 'IT', name: 'Italy', currency: 'EUR', symbol: '€', eurRate: 1 },
  { code: 'NL', name: 'Netherlands', currency: 'EUR', symbol: '€', eurRate: 1 },
  { code: 'BE', name: 'Belgium', currency: 'EUR', symbol: '€', eurRate: 1 },
  { code: 'AT', name: 'Austria', currency: 'EUR', symbol: '€', eurRate: 1 },
  { code: 'PT', name: 'Portugal', currency: 'EUR', symbol: '€', eurRate: 1 },
  { code: 'IE', name: 'Ireland', currency: 'EUR', symbol: '€', eurRate: 1 },
  { code: 'FI', name: 'Finland', currency: 'EUR', symbol: '€', eurRate: 1 },
  { code: 'GR', name: 'Greece', currency: 'EUR', symbol: '€', eurRate: 1 },
  { code: 'SK', name: 'Slovakia', currency: 'EUR', symbol: '€', eurRate: 1 },
  { code: 'SI', name: 'Slovenia', currency: 'EUR', symbol: '€', eurRate: 1 },
  { code: 'HR', name: 'Croatia', currency: 'EUR', symbol: '€', eurRate: 1 },
  { code: 'MT', name: 'Malta', currency: 'EUR', symbol: '€', eurRate: 1 },
  { code: 'LT', name: 'Lithuania', currency: 'EUR', symbol: '€', eurRate: 1 },
  { code: 'LV', name: 'Latvia', currency: 'EUR', symbol: '€', eurRate: 1 },
  { code: 'EE', name: 'Estonia', currency: 'EUR', symbol: '€', eurRate: 1 },
  { code: 'PL', name: 'Poland', currency: 'PLN', symbol: 'zł', eurRate: 0.232 },
  { code: 'CZ', name: 'Czechia', currency: 'CZK', symbol: 'Kč', eurRate: 0.04 },
  { code: 'HU', name: 'Hungary', currency: 'HUF', symbol: 'Ft', eurRate: 0.0025 },
  { code: 'RO', name: 'Romania', currency: 'RON', symbol: 'lei', eurRate: 0.2 },
  { code: 'BG', name: 'Bulgaria', currency: 'BGN', symbol: 'лв', eurRate: 0.511 },
  { code: 'DK', name: 'Denmark', currency: 'DKK', symbol: 'kr', eurRate: 0.134 },
  { code: 'SE', name: 'Sweden', currency: 'SEK', symbol: 'kr', eurRate: 0.088 },
  { code: 'UK', name: 'United Kingdom', currency: 'GBP', symbol: '£', eurRate: 1.18 },
];

export const COUNTRY_MAP: Record<string, CountryInfo> = Object.fromEntries(
  EUROPEAN_COUNTRIES.map((c) => [c.code, c])
);

export interface LidlrBrandNode {
  slug: string;
  name: string;
  parentSlug: string | null;
  count: number;
}

export const LIDLR_BRAND_TREE: LidlrBrandNode[] = [
  { slug: 'parkside', name: 'Parkside', parentSlug: null, count: 2739 },
  { slug: 'parkside-green', name: 'Parkside Green', parentSlug: 'parkside', count: 2175 },
  { slug: 'parkside-performance', name: 'Parkside Performance', parentSlug: 'parkside', count: 564 },
  { slug: 'silvercrest', name: 'Silvercrest', parentSlug: null, count: 1227 },
  { slug: 'silvercrest-kitchen-tools', name: 'Silvercrest Kitchen Tools', parentSlug: 'silvercrest', count: 59 },
  { slug: 'silvercrest-personal-care', name: 'Silvercrest Personal Care', parentSlug: 'silvercrest', count: 15 },
  { slug: 'esmara', name: 'Esmara', parentSlug: null, count: 2766 },
  { slug: 'esmara-men', name: 'Esmara Men', parentSlug: 'esmara', count: 1983 },
  { slug: 'esmara-lingerie', name: 'Esmara Lingerie', parentSlug: 'esmara', count: 1 },
  { slug: 'crivit', name: 'Crivit', parentSlug: null, count: 1295 },
  { slug: 'crivit-performance', name: 'Crivit Performance', parentSlug: 'crivit', count: 19 },
  { slug: 'crivit-by-jette-sport', name: 'Crivit by Jette Sport', parentSlug: 'crivit', count: 5 },
  { slug: 'livery', name: 'Livergy', parentSlug: null, count: 86 },
  { slug: 'cien', name: 'Cien', parentSlug: null, count: 161 },
  { slug: 'dentalux', name: 'Dentalux', parentSlug: null, count: 9 },
  { slug: 'livarno', name: 'Livarno', parentSlug: null, count: 3867 },
  { slug: 'livarno-home', name: 'Livarno Home', parentSlug: 'livarno', count: 627 },
  { slug: 'livarno-lux', name: 'Livarno Lux', parentSlug: 'livarno', count: 12 },
  { slug: 'ultimate-speed', name: 'Ultimate Speed', parentSlug: null, count: 97 },
];

export const BRAND_NAME_TO_SLUG: Record<string, string> = Object.fromEntries(
  LIDLR_BRAND_TREE.map((b) => [b.name.toLowerCase(), b.slug])
);

export const SUBBRAND_TO_PARENT: Record<string, string> = Object.fromEntries(
  LIDLR_BRAND_TREE.filter((b) => b.parentSlug !== null).map((b) => {
    const parent = LIDLR_BRAND_TREE.find((p) => p.slug === b.parentSlug);
    return [b.name.toLowerCase(), (parent?.name ?? '').toLowerCase()];
  })
);

export function doesProductBrandMatch(
  productBrand: string,
  targetBrand: string,
  allSelectedBrands: string[]
): boolean {
  const pb = productBrand.replace(/®/g, '').trim().toLowerCase();
  const tb = targetBrand.replace(/^[↳\s]+/, '').replace(/®/g, '').trim().toLowerCase();
  if (pb === tb) return true;

  // Parent brand captures sub-brand items unless that sub-brand is selected on its own
  const selectedSet = new Set(
    allSelectedBrands.map((b) => b.replace(/^[↳\s]+/, '').replace(/®/g, '').trim().toLowerCase())
  );
  if (SUBBRAND_TO_PARENT[pb] === tb && !selectedSet.has(pb)) {
    return true;
  }
  return false;
}

export const DEFAULT_LIDLR_CATEGORIES: CategoryFacet[] = [
  { slug: 'tools-machinery', name: 'Tools and Machinery', count: 41 },
  { slug: 'power-tools', name: 'Power Tools', count: 21 },
  { slug: 'hand-tools', name: 'Hand Tools', count: 20 },
  { slug: 'kitchen', name: 'Kitchen', count: 13 },
  { slug: 'kitchen-appliances', name: 'Kitchen Appliances', count: 13 },
  { slug: 'lighting-electrical', name: 'Lighting and Electrical', count: 9 },
  { slug: 'automotive', name: 'Automotive', count: 39 },
  { slug: 'sports-fitness', name: 'Sports and Fitness', count: 44 },
  { slug: 'electronics-technology', name: 'Electronics and Technology', count: 1 },
  { slug: 'baby-children', name: 'Baby and Children', count: 1 },
  { slug: 'toys', name: 'Toys', count: 1 },
];

export const BRAND_CATALOG_META: Record<string, BrandMeta> = {
  Parkside: {
    name: 'Parkside',
    slug: 'parkside',
    tagline: '20V X-Team Cordless Tools, Workshop & Garden Machinery',
    accentHex: '#15803D',
    category: 'Tools and Machinery',
  },
  'Parkside Performance': {
    name: 'Parkside Performance',
    slug: 'parkside-performance',
    tagline: 'Brushless Pro-Grade Power Tools & Heavy Accessories',
    accentHex: '#166534',
    category: 'Power Tools',
  },
  Silvercrest: {
    name: 'Silvercrest',
    slug: 'silvercrest',
    tagline: 'Kitchen Appliances, Espresso & Smart Home Electronics',
    accentHex: '#0F172A',
    category: 'Kitchen Appliances',
  },
  Cien: {
    name: 'Cien',
    slug: 'cien',
    tagline: 'Daily Skincare, Sun Care & Dermatological Formulations',
    accentHex: '#0284C7',
    category: 'Beauty & Care',
  },
  Crivit: {
    name: 'Crivit',
    slug: 'crivit',
    tagline: 'Outdoor Trekking, Cycling & Water Sports Equipment',
    accentHex: '#0050AA',
    category: 'Sports and Fitness',
  },
  'Livarno Home': {
    name: 'Livarno Home',
    slug: 'livarno-home',
    tagline: 'Indoor & Garden Furniture, LED Lighting & Home Living',
    accentHex: '#334155',
    category: 'Lighting and Electrical',
  },
  Milbona: {
    name: 'Milbona',
    slug: 'milbona',
    tagline: 'European Dairy & Artisan Matured Cheeses',
    accentHex: '#B45309',
    category: 'Chilled & Dairy',
  },
  Deluxe: {
    name: 'Deluxe',
    slug: 'deluxe',
    tagline: 'Fine Pantry & Mediterranean Specialties',
    accentHex: '#7C2D12',
    category: 'Gourmet Food',
  },
};

function makeVectorProductImage(
  bgHex: string,
  accentHex: string,
  label: string,
  shape: 'tool' | 'appliance' | 'bottle' | 'gear' | 'dairy' | 'jar'
): string {
  const shapes: Record<typeof shape, string> = {
    tool: `<rect x="88" y="88" width="224" height="58" rx="12" fill="${accentHex}"/><rect x="116" y="146" width="54" height="86" rx="10" fill="#1E293B"/><rect x="64" y="102" width="32" height="30" rx="6" fill="#475569"/><rect x="108" y="218" width="84" height="22" rx="6" fill="#0F172A"/>`,
    appliance: `<rect x="108" y="64" width="184" height="172" rx="16" fill="#1E293B"/><rect x="128" y="84" width="144" height="92" rx="10" fill="#E2E8F0"/><circle cx="200" cy="204" r="14" fill="${accentHex}"/><rect x="144" y="104" width="112" height="14" rx="7" fill="${accentHex}"/>`,
    bottle: `<rect x="168" y="48" width="64" height="34" rx="6" fill="#0F172A"/><rect x="148" y="82" width="104" height="156" rx="22" fill="${accentHex}"/><rect x="164" y="122" width="72" height="72" rx="8" fill="#FFFFFF" opacity="0.92"/>`,
    gear: `<rect x="112" y="72" width="176" height="156" rx="28" fill="${accentHex}"/><rect x="140" y="104" width="120" height="80" rx="14" fill="#FFFFFF" opacity="0.22"/><path d="M126 164 H274" stroke="#FFFFFF" stroke-width="8" stroke-linecap="round"/><circle cx="200" cy="144" r="16" fill="#FACC15"/>`,
    dairy: `<path d="M84 196 L200 72 L316 196 Z" fill="#FBBF24"/><rect x="84" y="192" width="232" height="36" rx="8" fill="#D97706"/><circle cx="172" cy="162" r="11" fill="#FEF3C7"/><circle cx="222" cy="146" r="14" fill="#FEF3C7"/><circle cx="236" cy="176" r="8" fill="#FEF3C7"/>`,
    jar: `<rect x="144" y="60" width="112" height="28" rx="6" fill="#0F172A"/><rect x="132" y="88" width="136" height="148" rx="20" fill="${accentHex}"/><rect x="148" y="124" width="104" height="68" rx="8" fill="#FFFBEB"/>`,
  };

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300">
    <rect width="400" height="300" fill="${bgHex}"/>
    <circle cx="200" cy="150" r="112" fill="#FFFFFF" opacity="0.72"/>
    ${shapes[shape]}
    <text x="200" y="272" text-anchor="middle" font-family="sans-serif" font-size="14" font-weight="700" fill="#334155">${label}</text>
  </svg>`;

  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const SAMPLE_PRODUCTS: CatalogProduct[] = [
  // PARKSIDE
  {
    id: 'pk-101',
    sku: '100385101',
    name: 'Performance 20V Brushless Cordless Drill',
    brand: 'Parkside',
    brandSlug: 'parkside',
    category: 'Power Tools',
    categorySlug: 'power-tools',
    unitSize: '20V · 2.0 Ah',
    imageUrl: '/images/product_parkside_drill_1796682044008.jpg',
    description: '2-speed brushless motor with 60 Nm torque and metal keyless chuck.',
    prices: {
      DE: { amount: 59.99, currency: 'EUR', symbol: '€', priceEur: 59.99, promo: true, originalAmount: 79.99 },
      FR: { amount: 64.99, currency: 'EUR', symbol: '€', priceEur: 64.99 },
      ES: { amount: 57.99, currency: 'EUR', symbol: '€', priceEur: 57.99, promo: true },
      IT: { amount: 62.99, currency: 'EUR', symbol: '€', priceEur: 62.99 },
      NL: { amount: 59.99, currency: 'EUR', symbol: '€', priceEur: 59.99 },
      PL: { amount: 249.0, currency: 'PLN', symbol: 'zł', priceEur: 57.77, promo: true },
      CZ: { amount: 1490.0, currency: 'CZK', symbol: 'Kč', priceEur: 59.6 },
      UK: { amount: 49.99, currency: 'GBP', symbol: '£', priceEur: 58.99 },
    },
  },
  {
    id: 'pk-102',
    sku: '100385102',
    name: 'Cordless Angle Grinder PWSA 20-Li',
    brand: 'Parkside',
    brandSlug: 'parkside',
    category: 'Power Tools',
    categorySlug: 'power-tools',
    unitSize: '125 mm Disc',
    imageUrl: makeVectorProductImage('#F0FDF4', '#15803D', 'PARKSIDE 125MM GRINDER', 'tool'),
    description: 'Variable speed 2,500–10,000 rpm with quick-adjust safety guard.',
    prices: {
      DE: { amount: 34.99, currency: 'EUR', symbol: '€', priceEur: 34.99 },
      FR: { amount: 39.99, currency: 'EUR', symbol: '€', priceEur: 39.99 },
      ES: { amount: 36.99, currency: 'EUR', symbol: '€', priceEur: 36.99 },
      IT: { amount: 38.99, currency: 'EUR', symbol: '€', priceEur: 38.99 },
      NL: { amount: 34.99, currency: 'EUR', symbol: '€', priceEur: 34.99 },
      PL: { amount: 159.0, currency: 'PLN', symbol: 'zł', priceEur: 36.89 },
      CZ: { amount: 899.0, currency: 'CZK', symbol: 'Kč', priceEur: 35.96 },
      UK: { amount: 29.99, currency: 'GBP', symbol: '£', priceEur: 35.39, promo: true },
    },
  },
  {
    id: 'pk-103',
    sku: '100385103',
    name: 'Workshop Wet & Dry Vacuum 1400W',
    brand: 'Parkside',
    brandSlug: 'parkside',
    category: 'Tools and Machinery',
    categorySlug: 'tools-machinery',
    unitSize: '25L Stainless Tank',
    imageUrl: makeVectorProductImage('#F0FDF4', '#166534', 'PARKSIDE 25L VACUUM', 'appliance'),
    description: 'Stainless steel container with integrated power tool socket.',
    prices: {
      DE: { amount: 69.99, currency: 'EUR', symbol: '€', priceEur: 69.99, promo: true, originalAmount: 84.99 },
      FR: { amount: 74.99, currency: 'EUR', symbol: '€', priceEur: 74.99 },
      ES: { amount: 69.99, currency: 'EUR', symbol: '€', priceEur: 69.99 },
      IT: { amount: 72.99, currency: 'EUR', symbol: '€', priceEur: 72.99 },
      NL: { amount: 71.99, currency: 'EUR', symbol: '€', priceEur: 71.99 },
      PL: { amount: 299.0, currency: 'PLN', symbol: 'zł', priceEur: 69.37 },
      CZ: { amount: 1790.0, currency: 'CZK', symbol: 'Kč', priceEur: 71.6 },
      UK: { amount: 59.99, currency: 'GBP', symbol: '£', priceEur: 70.79 },
    },
  },

  // SILVERCREST
  {
    id: 'sc-201',
    sku: '100392201',
    name: 'Barista Portafilter Espresso Machine',
    brand: 'Silvercrest',
    brandSlug: 'silvercrest',
    category: 'Kitchen Appliances',
    categorySlug: 'kitchen-appliances',
    unitSize: '15 Bar · 1450W',
    imageUrl: '/images/product_silvercrest_espresso_1796682043884.jpg',
    description: 'Stainless housing with integrated conical grinder and steam wand.',
    prices: {
      DE: { amount: 149.0, currency: 'EUR', symbol: '€', priceEur: 149.0, promo: true, originalAmount: 179.0 },
      FR: { amount: 159.0, currency: 'EUR', symbol: '€', priceEur: 159.0 },
      ES: { amount: 145.0, currency: 'EUR', symbol: '€', priceEur: 145.0, promo: true },
      IT: { amount: 149.0, currency: 'EUR', symbol: '€', priceEur: 149.0 },
      NL: { amount: 154.0, currency: 'EUR', symbol: '€', priceEur: 154.0 },
      PL: { amount: 649.0, currency: 'PLN', symbol: 'zł', priceEur: 150.57 },
      CZ: { amount: 3690.0, currency: 'CZK', symbol: 'Kč', priceEur: 147.6 },
      UK: { amount: 129.0, currency: 'GBP', symbol: '£', priceEur: 152.22 },
    },
  },
  {
    id: 'sc-202',
    sku: '100392202',
    name: 'Digital Hot Air Fryer XL',
    brand: 'Silvercrest',
    brandSlug: 'silvercrest',
    category: 'Kitchen Appliances',
    categorySlug: 'kitchen-appliances',
    unitSize: '5.2 L · 2150W',
    imageUrl: makeVectorProductImage('#F1F5F9', '#0F172A', 'SILVERCREST AIR FRYER XL', 'appliance'),
    description: '10 preset cooking programs with touch LED control panel.',
    prices: {
      DE: { amount: 64.99, currency: 'EUR', symbol: '€', priceEur: 64.99 },
      FR: { amount: 69.99, currency: 'EUR', symbol: '€', priceEur: 69.99 },
      ES: { amount: 59.99, currency: 'EUR', symbol: '€', priceEur: 59.99, promo: true },
      IT: { amount: 64.99, currency: 'EUR', symbol: '€', priceEur: 64.99 },
      NL: { amount: 66.99, currency: 'EUR', symbol: '€', priceEur: 66.99 },
      PL: { amount: 269.0, currency: 'PLN', symbol: 'zł', priceEur: 62.41, promo: true },
      CZ: { amount: 1599.0, currency: 'CZK', symbol: 'Kč', priceEur: 63.96 },
      UK: { amount: 54.99, currency: 'GBP', symbol: '£', priceEur: 64.89 },
    },
  },
  {
    id: 'sc-203',
    sku: '100392203',
    name: 'Monsieur Cuisine Smart Food Processor',
    brand: 'Silvercrest',
    brandSlug: 'silvercrest',
    category: 'Kitchen',
    categorySlug: 'kitchen',
    unitSize: '4.5 L · 8" Touch',
    imageUrl: makeVectorProductImage('#F1F5F9', '#334155', 'MONSIEUR CUISINE SMART', 'appliance'),
    description: 'Wi-Fi guided recipes, integrated scale, and 1200W heating element.',
    prices: {
      DE: { amount: 399.0, currency: 'EUR', symbol: '€', priceEur: 399.0, promo: true, originalAmount: 449.0 },
      FR: { amount: 429.0, currency: 'EUR', symbol: '€', priceEur: 429.0 },
      ES: { amount: 399.0, currency: 'EUR', symbol: '€', priceEur: 399.0 },
      IT: { amount: 419.0, currency: 'EUR', symbol: '€', priceEur: 419.0 },
      NL: { amount: 419.0, currency: 'EUR', symbol: '€', priceEur: 419.0 },
      PL: { amount: 1799.0, currency: 'PLN', symbol: 'zł', priceEur: 417.37 },
      CZ: { amount: 9990.0, currency: 'CZK', symbol: 'Kč', priceEur: 399.6 },
      UK: { amount: 349.0, currency: 'GBP', symbol: '£', priceEur: 411.82 },
    },
  },

  // CIEN
  {
    id: 'cn-301',
    sku: '100371301',
    name: 'Cellular Hyaluronic Serum & Day Cream Duo',
    brand: 'Cien',
    brandSlug: 'cien',
    category: 'Beauty & Care',
    categorySlug: 'beauty-care',
    unitSize: '30 ml + 50 ml',
    imageUrl: '/images/product_cien_skincare_1796682044029.jpg',
    description: 'Triple-weight hyaluronic complex for 24-hour skin hydration.',
    prices: {
      DE: { amount: 7.99, currency: 'EUR', symbol: '€', priceEur: 7.99, promo: true, originalAmount: 9.99 },
      FR: { amount: 8.49, currency: 'EUR', symbol: '€', priceEur: 8.49 },
      ES: { amount: 7.49, currency: 'EUR', symbol: '€', priceEur: 7.49, promo: true },
      IT: { amount: 7.99, currency: 'EUR', symbol: '€', priceEur: 7.99 },
      NL: { amount: 8.29, currency: 'EUR', symbol: '€', priceEur: 8.29 },
      PL: { amount: 32.99, currency: 'PLN', symbol: 'zł', priceEur: 7.65 },
      CZ: { amount: 199.0, currency: 'CZK', symbol: 'Kč', priceEur: 7.96 },
      UK: { amount: 6.99, currency: 'GBP', symbol: '£', priceEur: 8.25 },
    },
  },
  {
    id: 'cn-302',
    sku: '100371302',
    name: 'Invisible Fluid Sun Cream SPF 50+',
    brand: 'Cien',
    brandSlug: 'cien',
    category: 'Beauty & Care',
    categorySlug: 'beauty-care',
    unitSize: '150 ml',
    imageUrl: makeVectorProductImage('#F0F9FF', '#0284C7', 'CIEN SPF 50+ FLUID', 'bottle'),
    description: 'Water-resistant broad-spectrum UVA/UVB matte lotion.',
    prices: {
      DE: { amount: 4.49, currency: 'EUR', symbol: '€', priceEur: 4.49 },
      FR: { amount: 4.99, currency: 'EUR', symbol: '€', priceEur: 4.99 },
      ES: { amount: 3.99, currency: 'EUR', symbol: '€', priceEur: 3.99, promo: true },
      IT: { amount: 4.29, currency: 'EUR', symbol: '€', priceEur: 4.29 },
      NL: { amount: 4.79, currency: 'EUR', symbol: '€', priceEur: 4.79 },
      PL: { amount: 18.99, currency: 'PLN', symbol: 'zł', priceEur: 4.41 },
      CZ: { amount: 119.0, currency: 'CZK', symbol: 'Kč', priceEur: 4.76 },
      UK: { amount: 3.79, currency: 'GBP', symbol: '£', priceEur: 4.47 },
    },
  },

  // CRIVIT
  {
    id: 'cr-401',
    sku: '100364401',
    name: 'Alpine Trail 30L Trekking Backpack',
    brand: 'Crivit',
    brandSlug: 'crivit',
    category: 'Sports and Fitness',
    categorySlug: 'sports-fitness',
    unitSize: '30 L · Rain Cover',
    imageUrl: '/images/product_crivit_backpack_1796682044483.jpg',
    description: 'Ventilated mesh back frame with hydration sleeve and hip belt.',
    prices: {
      DE: { amount: 24.99, currency: 'EUR', symbol: '€', priceEur: 24.99, promo: true, originalAmount: 29.99 },
      FR: { amount: 27.99, currency: 'EUR', symbol: '€', priceEur: 27.99 },
      ES: { amount: 24.99, currency: 'EUR', symbol: '€', priceEur: 24.99 },
      IT: { amount: 26.99, currency: 'EUR', symbol: '€', priceEur: 26.99 },
      NL: { amount: 25.99, currency: 'EUR', symbol: '€', priceEur: 25.99 },
      PL: { amount: 109.0, currency: 'PLN', symbol: 'zł', priceEur: 25.29, promo: true },
      CZ: { amount: 599.0, currency: 'CZK', symbol: 'Kč', priceEur: 23.96 },
      UK: { amount: 21.99, currency: 'GBP', symbol: '£', priceEur: 25.95 },
    },
  },
  {
    id: 'cr-402',
    sku: '100364402',
    name: 'All-Round Inflatable SUP Board Set',
    brand: 'Crivit',
    brandSlug: 'crivit',
    category: 'Sports and Fitness',
    categorySlug: 'sports-fitness',
    unitSize: '320 × 84 cm',
    imageUrl: makeVectorProductImage('#EFF6FF', '#0050AA', 'CRIVIT SUP BOARD 320', 'gear'),
    description: 'Double-chamber drop-stitch core with paddle, pump, and dry bag.',
    prices: {
      DE: { amount: 199.0, currency: 'EUR', symbol: '€', priceEur: 199.0, promo: true, originalAmount: 249.0 },
      FR: { amount: 219.0, currency: 'EUR', symbol: '€', priceEur: 219.0 },
      ES: { amount: 189.0, currency: 'EUR', symbol: '€', priceEur: 189.0, promo: true },
      IT: { amount: 209.0, currency: 'EUR', symbol: '€', priceEur: 209.0 },
      NL: { amount: 199.0, currency: 'EUR', symbol: '€', priceEur: 199.0 },
      PL: { amount: 899.0, currency: 'PLN', symbol: 'zł', priceEur: 208.57 },
      CZ: { amount: 4990.0, currency: 'CZK', symbol: 'Kč', priceEur: 199.6 },
      UK: { amount: 179.0, currency: 'GBP', symbol: '£', priceEur: 211.22 },
    },
  },

  // MILBONA & DELUXE
  {
    id: 'mb-501',
    sku: '100352501',
    name: 'Aged Reserve Holland Gouda Wedge',
    brand: 'Milbona',
    brandSlug: 'milbona',
    category: 'Gourmet & Dairy',
    categorySlug: 'gourmet-dairy',
    unitSize: '400 g Wedge',
    imageUrl: '/images/product_milbona_cheese_1796682045037.jpg',
    description: '18-month naturally matured cow’s milk cheese with crystallization.',
    prices: {
      DE: { amount: 4.99, currency: 'EUR', symbol: '€', priceEur: 4.99 },
      FR: { amount: 5.49, currency: 'EUR', symbol: '€', priceEur: 5.49 },
      ES: { amount: 5.29, currency: 'EUR', symbol: '€', priceEur: 5.29 },
      IT: { amount: 5.49, currency: 'EUR', symbol: '€', priceEur: 5.49 },
      NL: { amount: 4.49, currency: 'EUR', symbol: '€', priceEur: 4.49, promo: true },
      PL: { amount: 21.99, currency: 'PLN', symbol: 'zł', priceEur: 5.1 },
      CZ: { amount: 129.9, currency: 'CZK', symbol: 'Kč', priceEur: 5.2 },
      UK: { amount: 4.29, currency: 'GBP', symbol: '£', priceEur: 5.06 },
    },
  },
  {
    id: 'dx-601',
    sku: '100359601',
    name: 'Single Estate Extra Virgin Olive Oil',
    brand: 'Deluxe',
    brandSlug: 'deluxe',
    category: 'Gourmet & Dairy',
    categorySlug: 'gourmet-dairy',
    unitSize: '500 ml Fluted',
    imageUrl: '/images/product_deluxe_olive_oil_1796682044393.jpg',
    description: 'First cold-pressed Mediterranean olives harvested in early autumn.',
    prices: {
      DE: { amount: 8.99, currency: 'EUR', symbol: '€', priceEur: 8.99 },
      FR: { amount: 9.49, currency: 'EUR', symbol: '€', priceEur: 9.49 },
      ES: { amount: 6.99, currency: 'EUR', symbol: '€', priceEur: 6.99, promo: true, originalAmount: 8.99 },
      IT: { amount: 7.49, currency: 'EUR', symbol: '€', priceEur: 7.49 },
      NL: { amount: 9.29, currency: 'EUR', symbol: '€', priceEur: 9.29 },
      PL: { amount: 39.99, currency: 'PLN', symbol: 'zł', priceEur: 9.28 },
      CZ: { amount: 219.0, currency: 'CZK', symbol: 'Kč', priceEur: 8.76 },
      UK: { amount: 7.99, currency: 'GBP', symbol: '£', priceEur: 9.43 },
    },
  },
];
