'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Check,
  Download,
  FileDown,
  Package,
  RefreshCw,
  SlidersHorizontal,
} from 'lucide-react';
import ApiDataPanel from '@/components/ApiDataPanel';
import DebPackagePanel from '@/components/DebPackagePanel';
import FlyerPreview from '@/components/FlyerPreview';
import { exportRetailFlyerPdf } from '@/lib/pdf-exporter';
import {
  COUNTRY_MAP,
  DEFAULT_LIDLR_CATEGORIES,
  EUROPEAN_COUNTRIES,
  LIDLR_BRAND_TREE,
  SAMPLE_PRODUCTS,
  doesProductBrandMatch,
} from '@/lib/sample-catalog';
import {
  BrandFacet,
  CatalogProduct,
  CatalogSettings,
  CategoryFacet,
  DebPackageConfig,
  EndpointConfig,
} from '@/lib/types';

type StudioTab = 'builder' | 'preview' | 'api' | 'deb';

const STORAGE_KEY = 'lidlr-catalog-studio-v2';

const DEFAULT_ENDPOINT: EndpointConfig = {
  apiBaseUrl: 'https://lidlr.unifiedberets.com',
  productsPath: '/api/products',
  brandsPath: '/api/products',
  authHeader: '',
};

const DEFAULT_SETTINGS: CatalogSettings = {
  catalogTitle: 'Lidlr European Brand Catalogue',
  subtitle: 'Multi-country retail flyer assortment',
  gridDensity: '2x3',
  highlightLowestPrice: true,
  showSku: true,
  showCoverBanner: true,
  showBrandHeader: true,
  groupByCategory: true,
};

const DEFAULT_DEB_META: Omit<
  DebPackageConfig,
  | 'defaultApiUrl'
  | 'productsPath'
  | 'presetBrands'
  | 'presetCategories'
  | 'presetCountries'
  | 'gridDensity'
  | 'groupByCategory'
  | 'showCoverBanner'
> = {
  packageName: 'lidlr-catalog-studio',
  version: '1.2.0',
  maintainer: 'Lidlr Catalog Studio <studio@example.org>',
  description: 'Multi-country retail flyer PDF catalog generator for Lidlr',
};

export default function CatalogStudio() {
  const [activeTab, setActiveTab] = useState<StudioTab>('builder');
  const [products, setProducts] = useState<CatalogProduct[]>(SAMPLE_PRODUCTS);
  const [liveBrandFacets, setLiveBrandFacets] = useState<BrandFacet[]>([]);
  const [liveCategoryFacets, setLiveCategoryFacets] = useState<CategoryFacet[]>([]);
  const [liveCountries, setLiveCountries] = useState<string[]>([]);

  const [dataSource, setDataSource] = useState<'sample' | 'live' | 'custom-json'>('sample');
  const [lastSyncNote, setLastSyncNote] = useState<string>(
    'Showing built-in sample catalogue · Click Sync to fetch live Lidlr data'
  );

  const [endpointConfig, setEndpointConfig] = useState<EndpointConfig>(DEFAULT_ENDPOINT);
  const [selectedBrands, setSelectedBrands] = useState<string[]>([
    'Parkside',
    'Silvercrest',
    'Cien',
  ]);
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [selectedCountries, setSelectedCountries] = useState<string[]>([
    'DE',
    'FR',
    'ES',
    'CZ',
    'PL',
  ]);
  const [settings, setSettings] = useState<CatalogSettings>(DEFAULT_SETTINGS);
  const [debMeta, setDebMeta] = useState(DEFAULT_DEB_META);

  const [isSyncing, setIsSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [exportStatus, setExportStatus] = useState<{
    active: boolean;
    pct: number;
    label: string;
  }>({ active: false, pct: 0, label: '' });
  const [exportToast, setExportToast] = useState<string | null>(null);

  // Restore saved studio preferences on mount
  useEffect(() => {
    queueMicrotask(() => {
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (!raw) return;
        const saved = JSON.parse(raw) as {
          endpointConfig?: EndpointConfig;
          selectedBrands?: string[];
          selectedCategories?: string[];
          selectedCountries?: string[];
          settings?: CatalogSettings;
          debMeta?: typeof DEFAULT_DEB_META;
        };
        if (saved.endpointConfig) setEndpointConfig(saved.endpointConfig);
        if (Array.isArray(saved.selectedBrands)) setSelectedBrands(saved.selectedBrands);
        if (Array.isArray(saved.selectedCategories))
          setSelectedCategories(saved.selectedCategories);
        if (Array.isArray(saved.selectedCountries))
          setSelectedCountries(saved.selectedCountries);
        if (saved.settings) setSettings({ ...DEFAULT_SETTINGS, ...saved.settings });
        if (saved.debMeta) {
          const oldVer = saved.debMeta.version;
          setDebMeta({
            ...saved.debMeta,
            version:
              oldVer === '1.1.0' || oldVer === '1.0.0' || oldVer === '0.0.2' || !oldVer
                ? '1.2.0'
                : oldVer,
          });
        }
      } catch {
        // ignore invalid storage
      }
    });
  }, []);

  // Persist user preferences
  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          endpointConfig,
          selectedBrands,
          selectedCategories,
          selectedCountries,
          settings,
          debMeta,
        })
      );
    } catch {
      // ignore quota errors
    }
  }, [
    endpointConfig,
    selectedBrands,
    selectedCategories,
    selectedCountries,
    settings,
    debMeta,
  ]);

  const brandStats = useMemo(() => {
    const loadedCounts = new Map<string, number>();
    const loadedCanonical = new Map<string, string>();
    for (const p of products) {
      const key = p.brand.replace(/®/g, '').trim().toLowerCase();
      loadedCounts.set(key, (loadedCounts.get(key) ?? 0) + 1);
      if (!loadedCanonical.has(key)) loadedCanonical.set(key, p.brand);
    }

    const liveBySlug = new Map(liveBrandFacets.map((f) => [f.slug, f]));
    const rows: Array<{ name: string; count: number; isSubBrand: boolean }> = [];
    const seenLower = new Set<string>();

    for (const node of LIDLR_BRAND_TREE) {
      const liveFacet = liveBySlug.get(node.slug);
      const displayName = liveFacet?.name ?? node.name;
      const key = displayName.toLowerCase();
      seenLower.add(key);
      rows.push({
        name: displayName,
        count: loadedCounts.get(key) ?? liveFacet?.count ?? 0,
        isSubBrand: node.parentSlug !== null,
      });
    }

    for (const f of liveBrandFacets) {
      const key = f.name.toLowerCase();
      if (!seenLower.has(key)) {
        seenLower.add(key);
        rows.push({
          name: f.name,
          count: loadedCounts.get(key) ?? f.count ?? 0,
          isSubBrand: false,
        });
      }
    }

    loadedCounts.forEach((cnt, key) => {
      if (!seenLower.has(key)) {
        seenLower.add(key);
        rows.push({
          name: loadedCanonical.get(key) ?? key,
          count: cnt,
          isSubBrand: false,
        });
      }
    });

    return rows;
  }, [products, liveBrandFacets]);

  const categoryOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of products) {
      if (p.category) counts.set(p.category, (counts.get(p.category) ?? 0) + 1);
    }

    const combined = new Map<string, number>();
    const facetPool =
      liveCategoryFacets.length > 0 ? liveCategoryFacets : DEFAULT_LIDLR_CATEGORIES;
    for (const c of facetPool) {
      combined.set(c.name, counts.get(c.name) ?? c.count ?? 0);
    }
    counts.forEach((cnt, name) => {
      if (!combined.has(name)) combined.set(name, cnt);
    });

    return Array.from(combined.entries()).map(([name, count]) => ({ name, count }));
  }, [products, liveCategoryFacets]);

  const availableCountries = useMemo(() => {
    const knownCodes = new Set(EUROPEAN_COUNTRIES.map((c) => c.code));
    const discovered = new Set<string>(liveCountries);
    for (const p of products) {
      for (const code of Object.keys(p.prices)) {
        discovered.add(code);
      }
    }
    const extra = Array.from(discovered)
      .filter((code) => !knownCodes.has(code))
      .sort()
      .map((code) => ({
        code,
        name: code,
        currency: 'EUR',
        symbol: '€',
        eurRate: 1,
      }));
    return [...EUROPEAN_COUNTRIES, ...extra];
  }, [products, liveCountries]);

  const debFullConfig: DebPackageConfig = useMemo(
    () => ({
      ...debMeta,
      defaultApiUrl: endpointConfig.apiBaseUrl,
      productsPath: endpointConfig.productsPath,
      presetBrands: selectedBrands,
      presetCategories: selectedCategories,
      presetCountries: selectedCountries,
      gridDensity: settings.gridDensity,
      groupByCategory: settings.groupByCategory,
      showCoverBanner: settings.showCoverBanner,
    }),
    [
      debMeta,
      endpointConfig,
      selectedBrands,
      selectedCategories,
      selectedCountries,
      settings.gridDensity,
      settings.groupByCategory,
      settings.showCoverBanner,
    ]
  );

  const toggleBrand = (brand: string) => {
    setSelectedBrands((prev) =>
      prev.includes(brand) ? prev.filter((b) => b !== brand) : [...prev, brand]
    );
  };

  const toggleCategory = (categoryName: string) => {
    setSelectedCategories((prev) =>
      prev.includes(categoryName)
        ? prev.filter((c) => c !== categoryName)
        : [...prev, categoryName]
    );
  };

  const toggleCountry = (code: string) => {
    setSelectedCountries((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const handleSyncLiveApi = async () => {
    setIsSyncing(true);
    setSyncError(null);
    setLastSyncNote('Fetching paginated Lidlr brand & market listings...');
    try {
      const res = await fetch('/api/lidlr/fetch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          apiBaseUrl: endpointConfig.apiBaseUrl,
          productsPath: endpointConfig.productsPath,
          authHeader: endpointConfig.authHeader,
          brands: selectedBrands,
          categories: selectedCategories,
          countries: selectedCountries,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        origin?: string;
        products?: CatalogProduct[];
        needsEnrichSkus?: string[];
        hitPageCap?: boolean;
        brands?: string[];
        brandFacets?: BrandFacet[];
        categoryFacets?: CategoryFacet[];
        countries?: string[];
        endpoint?: string;
      };
      if (!res.ok || !data.products) {
        throw new Error(data.error || `API request failed (${res.status})`);
      }

      setProducts(data.products);
      setDataSource('live');
      if (Array.isArray(data.brandFacets)) setLiveBrandFacets(data.brandFacets);
      if (Array.isArray(data.categoryFacets)) setLiveCategoryFacets(data.categoryFacets);
      if (Array.isArray(data.countries)) setLiveCountries(data.countries);

      if (selectedBrands.length === 0 && data.brands && data.brands.length > 0) {
        setSelectedBrands(data.brands.slice(0, 3));
      }
      if (selectedCountries.length === 0 && data.countries && data.countries.length > 0) {
        setSelectedCountries(data.countries.slice(0, 5));
      }

      const enrichSkus = Array.isArray(data.needsEnrichSkus) ? data.needsEnrichSkus : [];
      const enrichOrigin = data.origin || endpointConfig.apiBaseUrl;
      if (enrichSkus.length > 0 && enrichOrigin) {
        const batchSize = 30;
        let doneCount = 0;
        for (let i = 0; i < enrichSkus.length; i += batchSize) {
          const chunk = enrichSkus.slice(i, i + batchSize);
          setLastSyncNote(
            `Loaded ${data.products.length} products · Translating & enriching (${doneCount}/${enrichSkus.length})...`
          );
          try {
            const eRes = await fetch('/api/lidlr/enrich', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ origin: enrichOrigin, skus: chunk }),
            });
            if (eRes.ok) {
              const eData = (await eRes.json()) as {
                updates?: Record<
                  string,
                  { name?: string; description?: string; imageUrl?: string }
                >;
              };
              const updates = eData.updates ?? {};
              if (Object.keys(updates).length > 0) {
                setProducts((prev) =>
                  prev.map((prod) => {
                    const patch = updates[prod.sku];
                    if (!patch) return prod;
                    return {
                      ...prod,
                      name: patch.name || prod.name,
                      description: patch.description ?? prod.description,
                      imageUrl: prod.imageUrl || patch.imageUrl || '',
                    };
                  })
                );
              }
            }
          } catch {
            // continue remaining enrichment chunks cleanly
          }
          doneCount = Math.min(enrichSkus.length, i + batchSize);
        }
      }

      setLastSyncNote(
        `Synced ${data.products.length} products from ${data.endpoint}${
          data.hitPageCap ? ' (first 15 pages/market)' : ''
        }`
      );
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Unable to connect to Lidlr API.');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleRestoreSample = () => {
    setProducts(SAMPLE_PRODUCTS);
    setLiveBrandFacets([]);
    setLiveCategoryFacets([]);
    setLiveCountries([]);
    setDataSource('sample');
    setSyncError(null);
    setLastSyncNote('Showing built-in sample catalogue');
    setSelectedBrands(['Parkside', 'Silvercrest', 'Cien']);
    setSelectedCategories([]);
    setSelectedCountries(['DE', 'FR', 'ES', 'CZ', 'PL']);
  };

  const handleLoadCustomProducts = (items: CatalogProduct[], label: string) => {
    setProducts(items);
    setLiveBrandFacets([]);
    setLiveCategoryFacets([]);
    setDataSource('custom-json');
    setSyncError(null);
    setLastSyncNote(label);
    const brands = Array.from(new Set(items.map((i) => i.brand)));
    const countries = Array.from(new Set(items.flatMap((i) => Object.keys(i.prices))));
    if (brands.length > 0) setSelectedBrands(brands);
    setSelectedCategories([]);
    if (countries.length > 0) setSelectedCountries(countries.slice(0, 6));
  };

  const handleExportPdf = async () => {
    if (selectedBrands.length === 0 || selectedCountries.length === 0) {
      setExportToast('Select at least one brand and one country before exporting PDF.');
      setTimeout(() => setExportToast(null), 3500);
      return;
    }

    setExportStatus({ active: true, pct: 5, label: 'Initializing catalogue PDF...' });
    setExportToast(null);
    try {
      const result = await exportRetailFlyerPdf({
        products,
        selectedBrands,
        selectedCategories,
        selectedCountries,
        settings,
        onProgress: (pct, label) => setExportStatus({ active: true, pct, label }),
      });
      setExportToast(`Exported ${result.filename} (${result.pageCount} pages).`);
      setTimeout(() => setExportToast(null), 4000);
    } catch (err) {
      setExportToast(err instanceof Error ? err.message : 'PDF export failed.');
      setTimeout(() => setExportToast(null), 4000);
    } finally {
      setExportStatus({ active: false, pct: 0, label: '' });
    }
  };

  const selectedProductCount = useMemo(() => {
    const catSet = new Set(selectedCategories.map((c) => c.toLowerCase()));
    return products.filter((p) => {
      const matchesAnyBrand = selectedBrands.some((b) =>
        doesProductBrandMatch(p.brand, b, selectedBrands)
      );
      if (!matchesAnyBrand) return false;
      if (catSet.size === 0) return true;
      return (
        catSet.has(p.category.toLowerCase()) ||
        (p.categorySlug ? catSet.has(p.categorySlug.toLowerCase()) : false)
      );
    }).length;
  }, [products, selectedBrands, selectedCategories]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-8 px-4 py-3.5 sm:px-6">
          {/* Zone 1: Single-line Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('builder')}
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            Lidlr Catalog Studio
          </button>

          {/* Zone 2: 4 Single-line Navigation Links */}
          <nav
            aria-label="Studio workspace views"
            className="hidden md:flex items-center gap-6 text-sm font-medium"
          >
            {(
              [
                { id: 'builder', label: 'Catalog Builder' },
                { id: 'preview', label: 'Flyer Preview' },
                { id: 'api', label: 'API & Data' },
                { id: 'deb', label: '.deb Desktop App' },
              ] as Array<{ id: StudioTab; label: string }>
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`border-b-2 py-1 transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === item.id
                    ? 'border-[#0050AA] text-slate-900'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: 1 Primary CTA */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={handleExportPdf}
              disabled={exportStatus.active}
              className="inline-flex items-center gap-2 rounded-lg bg-[#0050AA] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#003F88] disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <FileDown className="h-4 w-4" />
              {exportStatus.active ? `${exportStatus.pct}% Exporting...` : 'Export Catalog PDF'}
            </button>
          </div>
        </div>

        {/* Mobile Nav Strip */}
        <div className="flex items-center gap-2 overflow-x-auto border-t border-slate-100 px-4 py-2 md:hidden">
          {(
            [
              { id: 'builder', label: 'Catalog Builder' },
              { id: 'preview', label: 'Flyer Preview' },
              { id: 'api', label: 'API & Data' },
              { id: 'deb', label: '.deb Desktop App' },
            ] as Array<{ id: StudioTab; label: string }>
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 ${
                activeTab === item.id
                  ? 'bg-[#0050AA] text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:py-8">
        {/* Export Toast Notification */}
        {exportToast && (
          <div className="mb-5 flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-800">
            <span>{exportToast}</span>
            <button
              type="button"
              onClick={() => setExportToast(null)}
              className="text-xs font-medium text-slate-500 hover:text-slate-900"
            >
              Dismiss
            </button>
          </div>
        )}

        {activeTab === 'builder' && (
          <motion.div
            key="builder"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.15 }}
            className="flex flex-col gap-6"
          >
            {/* Compact Hero Overview */}
            <section className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white px-6 py-5 lg:flex-row lg:items-center">
              <div className="max-w-2xl">
                <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl text-balance">
                  Multi-country Lidlr brand catalogues for print and Linux desktop
                </h1>
                <p className="mt-1.5 text-sm text-slate-600">
                  Filter Lidl private-label brands, product categories, and European country
                  markets directly from Lidlr, inspect aspect-safe catalogue spreads, and export
                  a print-ready PDF or `.deb` desktop installer.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <div className="text-xs text-slate-600">
                  <span className="font-semibold text-slate-900 tabular-nums">
                    {selectedProductCount}
                  </span>{' '}
                  products ·{' '}
                  <span className="font-semibold text-slate-900 tabular-nums">
                    {selectedBrands.length}
                  </span>{' '}
                  brands ·{' '}
                  <span className="font-semibold text-slate-900 tabular-nums">
                    {selectedCountries.length}
                  </span>{' '}
                  markets
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('deb')}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-900 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  <Package className="h-4 w-4 text-[#0050AA]" />
                  Download .deb App
                </button>
              </div>
            </section>

            {/* 2-Column Studio Workspace */}
            <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
              {/* Left Configurator Rail */}
              <aside className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-4">
                {/* 1. Quick Lidlr API URL */}
                <div className="pb-5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-sm font-semibold text-slate-900">
                      Lidlr API Source
                    </h2>
                    <button
                      type="button"
                      onClick={() => setActiveTab('api')}
                      className="text-xs font-medium text-[#0050AA] hover:underline whitespace-nowrap shrink-0"
                    >
                      Configure & Import
                    </button>
                  </div>

                  <div className="mt-2.5 flex items-center gap-2">
                    <input
                      type="url"
                      aria-label="Lidlr API URL"
                      value={endpointConfig.apiBaseUrl}
                      onChange={(e) =>
                        setEndpointConfig({
                          ...endpointConfig,
                          apiBaseUrl: e.target.value,
                        })
                      }
                      placeholder="https://lidlr.unifiedberets.com"
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-[#0050AA] focus:bg-white focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleSyncLiveApi}
                      disabled={isSyncing}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#0050AA] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#003F88] disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                      {isSyncing ? 'Syncing' : 'Sync'}
                    </button>
                  </div>
                  <p className="mt-1.5 text-[11px] text-slate-500">
                    {dataSource === 'live'
                      ? 'Live Lidlr API connected'
                      : dataSource === 'custom-json'
                        ? 'Custom imported JSON active'
                        : 'Sample dataset active · Click Sync to fetch live Lidlr'}
                    {syncError ? ` · ${syncError}` : ''}
                  </p>
                </div>

                {/* 2. Brand Multi-Select */}
                <div className="border-t border-slate-200 py-5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-sm font-semibold text-slate-900">
                      Brands ({selectedBrands.length}/{brandStats.length})
                    </h2>
                    <div className="flex items-center gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => setSelectedBrands(brandStats.map((b) => b.name))}
                        className="font-medium text-[#0050AA] hover:underline"
                      >
                        All
                      </button>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedBrands([])}
                        className="font-medium text-slate-500 hover:text-slate-800"
                      >
                        Clear
                      </button>
                    </div>
                  </div>

                  <div className="mt-3 max-h-60 space-y-1.5 overflow-y-auto pr-1">
                    {brandStats.map((brand) => {
                      const active = selectedBrands.includes(brand.name);
                      return (
                        <button
                          key={brand.name}
                          type="button"
                          onClick={() => toggleBrand(brand.name)}
                          className={`flex w-full items-center justify-between rounded-lg border py-2 pr-3 text-left text-xs transition-colors ${
                            brand.isSubBrand ? 'pl-6' : 'pl-3'
                          } ${
                            active
                              ? 'border-[#0050AA] bg-[#0050AA]/5 text-slate-900'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <span className="flex items-center gap-2.5 font-medium">
                            <span
                              className={`flex h-4 w-4 items-center justify-center rounded border shrink-0 ${
                                active
                                  ? 'border-[#0050AA] bg-[#0050AA] text-white'
                                  : 'border-slate-300 bg-white'
                              }`}
                            >
                              {active && <Check className="h-3 w-3" />}
                            </span>
                            <span className="truncate">
                              {brand.isSubBrand ? `↳ ${brand.name}` : brand.name}
                            </span>
                          </span>
                          {brand.count > 0 && (
                            <span className="ml-2 font-mono text-[11px] tabular-nums text-slate-500 shrink-0">
                              {brand.count}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 3. Categories Multi-Select */}
                <div className="border-t border-slate-200 py-5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-sm font-semibold text-slate-900">
                      Categories ({selectedCategories.length === 0 ? 'All' : selectedCategories.length})
                    </h2>
                    <div className="flex items-center gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedCategories(categoryOptions.map((c) => c.name))
                        }
                        className="font-medium text-[#0050AA] hover:underline"
                      >
                        Select All
                      </button>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedCategories([])}
                        className="font-medium text-slate-500 hover:text-slate-800"
                      >
                        All (No Filter)
                      </button>
                    </div>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Optional filter · Lidlr tags a subset of items with categories; keep All for full brand coverage.
                  </p>

                  <div className="mt-3 max-h-44 space-y-1.5 overflow-y-auto pr-1">
                    {categoryOptions.map((cat) => {
                      const active = selectedCategories.includes(cat.name);
                      return (
                        <button
                          key={cat.name}
                          type="button"
                          onClick={() => toggleCategory(cat.name)}
                          className={`flex w-full items-center justify-between rounded-lg border px-3 py-1.5 text-left text-xs transition-colors ${
                            active
                              ? 'border-[#0050AA] bg-[#0050AA]/5 text-slate-900'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <span className="flex items-center gap-2.5 font-medium">
                            <span
                              className={`flex h-4 w-4 items-center justify-center rounded border shrink-0 ${
                                active
                                  ? 'border-[#0050AA] bg-[#0050AA] text-white'
                                  : 'border-slate-300 bg-white'
                              }`}
                            >
                              {active && <Check className="h-3 w-3" />}
                            </span>
                            <span className="truncate">{cat.name}</span>
                          </span>
                          {cat.count > 0 && (
                            <span className="ml-2 font-mono text-[11px] tabular-nums text-slate-500 shrink-0">
                              {cat.count}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 4. Country Markets */}
                <div className="border-t border-slate-200 py-5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-sm font-semibold text-slate-900">
                      Country Prices ({selectedCountries.length})
                    </h2>
                    <div className="flex items-center gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedCountries(['DE', 'FR', 'ES', 'CZ', 'PL', 'NL'])
                        }
                        className="font-medium text-[#0050AA] hover:underline"
                      >
                        Top 6
                      </button>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedCountries(availableCountries.map((c) => c.code))
                        }
                        className="font-medium text-slate-500 hover:text-slate-800"
                      >
                        All
                      </button>
                    </div>
                  </div>

                  <div className="mt-3 grid max-h-48 grid-cols-2 gap-1.5 overflow-y-auto pr-1">
                    {availableCountries.map((country) => {
                      const active = selectedCountries.includes(country.code);
                      return (
                        <button
                          key={country.code}
                          type="button"
                          onClick={() => toggleCountry(country.code)}
                          className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs transition-colors ${
                            active
                              ? 'border-[#0050AA] bg-[#0050AA]/5 font-semibold text-slate-900'
                              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          <span className="truncate">
                            <span className="font-mono">{country.code}</span>{' '}
                            <span className="font-normal text-slate-500">
                              {country.name !== country.code ? country.name : ''}
                            </span>
                          </span>
                          <span className="ml-1 font-mono text-[11px] text-slate-500 shrink-0">
                            {COUNTRY_MAP[country.code]?.symbol ?? country.symbol}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 5. Flyer Layout Options */}
                <div className="border-t border-slate-200 pt-5">
                  <div className="flex items-center gap-1.5">
                    <SlidersHorizontal className="h-3.5 w-3.5 text-slate-500" />
                    <h2 className="font-display text-sm font-semibold text-slate-900">
                      Catalogue Layout
                    </h2>
                  </div>

                  <div className="mt-3 space-y-3">
                    <div>
                      <label
                        htmlFor="catalog-title-input"
                        className="block text-xs font-medium text-slate-700"
                      >
                        Catalogue Title
                      </label>
                      <input
                        id="catalog-title-input"
                        type="text"
                        value={settings.catalogTitle}
                        onChange={(e) =>
                          setSettings({ ...settings, catalogTitle: e.target.value })
                        }
                        className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-900 focus:border-[#0050AA] focus:outline-none"
                      />
                    </div>

                    <div>
                      <span className="block text-xs font-medium text-slate-700">
                        A4 Grid Density
                      </span>
                      <div className="mt-1.5 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
                        {(
                          [
                            { id: '2x3', label: '2×3 (6/page)' },
                            { id: '3x3', label: '3×3 (9/page)' },
                          ] as Array<{ id: '2x3' | '3x3'; label: string }>
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              setSettings({ ...settings, gridDensity: opt.id })
                            }
                            className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                              settings.gridDensity === opt.id
                                ? 'bg-white text-slate-900 shadow-sm'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                      <input
                        type="checkbox"
                        checked={settings.groupByCategory}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            groupByCategory: e.target.checked,
                          })
                        }
                        className="h-4 w-4 rounded border-slate-300 text-[#0050AA] focus:ring-[#0050AA]"
                      />
                      Group catalogue sections by category
                    </label>

                    <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                      <input
                        type="checkbox"
                        checked={settings.showCoverBanner}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            showCoverBanner: e.target.checked,
                          })
                        }
                        className="h-4 w-4 rounded border-slate-300 text-[#0050AA] focus:ring-[#0050AA]"
                      />
                      Include cover page & directory index
                    </label>

                    <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                      <input
                        type="checkbox"
                        checked={settings.highlightLowestPrice}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            highlightLowestPrice: e.target.checked,
                          })
                        }
                        className="h-4 w-4 rounded border-slate-300 text-[#0050AA] focus:ring-[#0050AA]"
                      />
                      Highlight lowest country price in crimson
                    </label>

                    <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                      <input
                        type="checkbox"
                        checked={settings.showBrandHeader}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            showBrandHeader: e.target.checked,
                          })
                        }
                        className="h-4 w-4 rounded border-slate-300 text-[#0050AA] focus:ring-[#0050AA]"
                      />
                      Include brand & category banner
                    </label>

                    <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                      <input
                        type="checkbox"
                        checked={settings.showSku}
                        onChange={(e) =>
                          setSettings({ ...settings, showSku: e.target.checked })
                        }
                        className="h-4 w-4 rounded border-slate-300 text-[#0050AA] focus:ring-[#0050AA]"
                      />
                      Show product ERP / SKU codes
                    </label>
                  </div>

                  <div className="mt-5 flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={handleExportPdf}
                      disabled={exportStatus.active}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#0050AA] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#003F88] disabled:opacity-60"
                    >
                      <Download className="h-4 w-4" />
                      {exportStatus.active
                        ? exportStatus.label
                        : 'Generate Catalogue PDF'}
                    </button>
                  </div>
                </div>
              </aside>

              {/* Right Interactive Flyer Sheet Preview */}
              <section className="lg:col-span-8">
                <FlyerPreview
                  products={products}
                  selectedBrands={selectedBrands}
                  selectedCategories={selectedCategories}
                  selectedCountries={selectedCountries}
                  settings={settings}
                  onSelectDefaultBrands={() => {
                    setSelectedBrands(brandStats.slice(0, 3).map((b) => b.name));
                    setSelectedCategories([]);
                  }}
                />
              </section>
            </div>
          </motion.div>
        )}

        {activeTab === 'preview' && (
          <motion.div
            key="preview"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.15 }}
          >
            <FlyerPreview
              products={products}
              selectedBrands={selectedBrands}
              selectedCategories={selectedCategories}
              selectedCountries={selectedCountries}
              settings={settings}
              onSelectDefaultBrands={() => {
                setSelectedBrands(brandStats.slice(0, 3).map((b) => b.name));
                setSelectedCategories([]);
              }}
            />
          </motion.div>
        )}

        {activeTab === 'api' && (
          <motion.div
            key="api"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.15 }}
          >
            <ApiDataPanel
              endpointConfig={endpointConfig}
              onChangeEndpointConfig={setEndpointConfig}
              products={products}
              dataSource={dataSource}
              lastSyncNote={lastSyncNote}
              onSyncLiveApi={handleSyncLiveApi}
              onRestoreSample={handleRestoreSample}
              onLoadCustomProducts={handleLoadCustomProducts}
              isSyncing={isSyncing}
              syncError={syncError}
            />
          </motion.div>
        )}

        {activeTab === 'deb' && (
          <motion.div
            key="deb"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.15 }}
          >
            <DebPackagePanel
              debConfig={debFullConfig}
              onChangeDebConfig={(next) => {
                setDebMeta({
                  packageName: next.packageName,
                  version: next.version,
                  maintainer: next.maintainer,
                  description: next.description,
                });
                setEndpointConfig((prev) => ({
                  ...prev,
                  apiBaseUrl: next.defaultApiUrl,
                  productsPath: next.productsPath,
                }));
              }}
              products={products}
            />
          </motion.div>
        )}
      </main>
    </div>
  );
}
