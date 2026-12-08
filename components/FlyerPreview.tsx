'use client';

import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, PackageOpen, ZoomIn, ZoomOut } from 'lucide-react';
import { findLowestCountryCode, formatPrice } from '@/lib/lidlr-normalizer';
import { buildPaginatedFlyerPages } from '@/lib/pdf-exporter';
import { BRAND_CATALOG_META } from '@/lib/sample-catalog';
import { CatalogProduct, CatalogSettings } from '@/lib/types';

interface FlyerPreviewProps {
  products: CatalogProduct[];
  selectedBrands: string[];
  selectedCategories: string[];
  selectedCountries: string[];
  settings: CatalogSettings;
  onSelectDefaultBrands?: () => void;
}

export default function FlyerPreview({
  products,
  selectedBrands,
  selectedCategories,
  selectedCountries,
  settings,
  onSelectDefaultBrands,
}: FlyerPreviewProps) {
  const [currentPage, setCurrentPage] = useState(0);
  const [compactZoom, setCompactZoom] = useState(false);

  const pages = useMemo(
    () =>
      buildPaginatedFlyerPages(
        products,
        selectedBrands,
        selectedCategories,
        settings.gridDensity,
        settings.groupByCategory
      ),
    [
      products,
      selectedBrands,
      selectedCategories,
      settings.gridDensity,
      settings.groupByCategory,
    ]
  );

  const safePageIndex = pages.length > 0 ? Math.min(currentPage, pages.length - 1) : 0;
  const activePage = pages[safePageIndex];

  if (selectedBrands.length === 0 || selectedCountries.length === 0 || pages.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white px-8 py-20 text-center">
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
          <PackageOpen className="h-6 w-6" />
        </div>
        <h3 className="font-display text-lg font-semibold text-slate-900">
          Select brands, categories, and markets to preview
        </h3>
        <p className="mt-1.5 max-w-md text-sm text-slate-600">
          Pick at least one brand and one target country on the left (or clear narrow
          category filters) to preview your retail catalogue pages.
        </p>
        {onSelectDefaultBrands && (
          <button
            type="button"
            onClick={onSelectDefaultBrands}
            className="mt-5 rounded-lg bg-[#0050AA] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#003F88] whitespace-nowrap shrink-0"
          >
            Reset Filters & Show All Brands
          </button>
        )}
      </div>
    );
  }

  const brandMeta = BRAND_CATALOG_META[activePage.brand];
  const gridColsClass =
    settings.gridDensity === '3x3' ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-1 sm:grid-cols-2';

  return (
    <div className="flex flex-col gap-4">
      {/* Flyer Page Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5">
        <div className="flex items-center gap-2 text-xs text-slate-600">
          <span className="font-semibold text-slate-900">
            Page {safePageIndex + 1} of {pages.length}
          </span>
          <span aria-hidden="true">·</span>
          <span>{activePage.brand}</span>
          <span aria-hidden="true">·</span>
          <span>{activePage.categoryLabel}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">
            {activePage.items.length} products
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setCompactZoom((z) => !z)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            {compactZoom ? <ZoomIn className="h-3.5 w-3.5" /> : <ZoomOut className="h-3.5 w-3.5" />}
            {compactZoom ? 'Full Sheet' : 'Fit Width'}
          </button>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setCurrentPage(Math.max(0, safePageIndex - 1))}
              disabled={safePageIndex === 0}
              aria-label="Previous flyer page"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setCurrentPage(Math.min(pages.length - 1, safePageIndex + 1))}
              disabled={safePageIndex >= pages.length - 1}
              aria-label="Next flyer page"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Brand + Category Quick-Jump Tabs */}
      {pages.length > 1 && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {pages.map((pg, idx) => (
            <button
              key={`${pg.brand}-${pg.categoryLabel}-${pg.pageIndexInSection}`}
              type="button"
              onClick={() => setCurrentPage(idx)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                idx === safePageIndex
                  ? 'bg-[#0050AA] text-white'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              {pg.brand}
              {settings.groupByCategory ? ` · ${pg.categoryLabel}` : ''}
              {pg.totalSectionPages > 1
                ? ` (${pg.pageIndexInSection}/${pg.totalSectionPages})`
                : ''}
            </button>
          ))}
        </div>
      )}

      {/* A4 Flyer Sheet Canvas */}
      <div className="flex justify-center">
        <div
          className={`w-full rounded-xl border border-slate-200 bg-[#F8FAFC] p-5 transition-all duration-150 sm:p-7 ${
            compactZoom ? 'max-w-2xl' : 'max-w-[820px]'
          }`}
        >
          {/* Top Flyer Metadata Header */}
          <div className="mb-3 flex items-center justify-between text-[11px] font-medium text-slate-500">
            <span className="truncate">
              {settings.catalogTitle} · {activePage.brand.toUpperCase()}
            </span>
            <span className="font-mono tabular-nums whitespace-nowrap shrink-0">
              PAGE {safePageIndex + 1} OF {pages.length}
            </span>
          </div>

          {/* Cobalt & Yellow Retail Brand + Category Banner */}
          {settings.showBrandHeader && (
            <div className="relative mb-5 overflow-hidden rounded-lg bg-[#0050AA] pl-5 pr-4 py-3.5 text-white">
              <div className="absolute inset-y-0 left-0 w-2 bg-[#FACC15]" aria-hidden="true" />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-xl font-bold tracking-tight text-white uppercase">
                    {settings.groupByCategory
                      ? `${activePage.brand} / ${activePage.categoryLabel}`
                      : activePage.brand}
                  </h2>
                  <p className="mt-0.5 text-xs text-blue-100">
                    {!settings.groupByCategory && brandMeta
                      ? `${brandMeta.tagline} · `
                      : ''}
                    {activePage.totalSectionCount} products · Markets:{' '}
                    {selectedCountries.slice(0, 10).join(' · ')}
                  </p>
                </div>
                <div className="rounded bg-[#FACC15] px-2.5 py-1 font-mono text-xs font-bold text-slate-900 tabular-nums whitespace-nowrap shrink-0">
                  {activePage.pageIndexInSection}/{activePage.totalSectionPages}
                </div>
              </div>
            </div>
          )}

          {/* Product Flyer Grid */}
          <div className={`grid ${gridColsClass} gap-4`}>
            {activePage.items.map((product) => {
              const lowestCode = settings.highlightLowestPrice
                ? findLowestCountryCode(product, selectedCountries)
                : null;
              const lowestEntry = lowestCode ? product.prices[lowestCode] : undefined;
              const discountPct =
                lowestEntry?.originalAmount &&
                lowestEntry.originalAmount > lowestEntry.amount
                  ? Math.round(
                      ((lowestEntry.originalAmount - lowestEntry.amount) /
                        lowestEntry.originalAmount) *
                        100
                    )
                  : null;

              const resolvedImgSrc =
                product.imageUrl.startsWith('http://') ||
                product.imageUrl.startsWith('https://')
                  ? `/api/lidlr/image?url=${encodeURIComponent(product.imageUrl)}`
                  : product.imageUrl;

              return (
                <article
                  key={product.id}
                  className="flex flex-col justify-between overflow-hidden rounded-lg border border-slate-200 bg-white p-3 transition-transform duration-150 hover:-translate-y-0.5"
                >
                  <div>
                    {/* Pure White Aspect-Preserved Image Stage */}
                    <div className="relative mb-2.5 flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-md border border-slate-100 bg-white p-2">
                      {resolvedImgSrc ? (
                        <img
                          src={resolvedImgSrc}
                          alt={product.name}
                          referrerPolicy="no-referrer"
                          className="max-h-full max-w-full object-contain"
                        />
                      ) : (
                        <div className="flex h-full w-full flex-col items-center justify-center bg-slate-50 p-3 text-center">
                          <span className="font-display text-sm font-bold text-[#0050AA] uppercase">
                            {product.brand}
                          </span>
                          <span className="mt-0.5 text-[11px] text-slate-500">
                            {product.unitSize}
                          </span>
                        </div>
                      )}
                      {discountPct !== null && discountPct >= 3 && discountPct <= 90 && (
                        <span className="absolute top-1.5 right-1.5 rounded bg-[#DC2626] px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                          -{discountPct}%
                        </span>
                      )}
                    </div>

                    {/* Clean Unboxed Metadata */}
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                      <span>{product.category}</span>
                      {settings.showSku && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{product.unitSize}</span>
                        </>
                      )}
                    </div>

                    {/* Product Name */}
                    <h3 className="mt-1 line-clamp-2 font-display text-sm font-semibold leading-snug text-slate-900">
                      {product.name}
                    </h3>
                  </div>

                  {/* Bounded Country Price Badges Grid */}
                  <div className="mt-3 grid grid-cols-2 gap-1.5">
                    {selectedCountries.slice(0, settings.gridDensity === '3x3' ? 6 : 8).map((code) => {
                      const entry = product.prices[code];
                      const isBest = code === lowestCode && entry !== undefined;
                      const isPromo = Boolean(entry?.promo);

                      return (
                        <div
                          key={code}
                          className={`flex min-w-0 items-stretch overflow-hidden rounded text-xs font-bold ${
                            isBest
                              ? 'bg-[#DC2626] text-white'
                              : isPromo
                                ? 'bg-[#FACC15] text-slate-900'
                                : 'bg-slate-100 text-slate-900'
                          }`}
                        >
                          <span
                            className={`flex w-7 items-center justify-center font-mono text-[10px] font-bold text-white shrink-0 ${
                              isBest ? 'bg-[#991B1B]' : 'bg-[#0050AA]'
                            }`}
                          >
                            {code}
                          </span>
                          <span className="flex min-w-0 flex-1 items-center justify-end truncate px-1.5 py-1 font-mono text-[11px] tabular-nums">
                            {entry ? formatPrice(entry) : '—'}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </article>
              );
            })}
          </div>

          {/* Flyer Sheet Footer */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2.5 text-[11px] text-slate-500">
            <span>
              Lidlr Catalog Studio · {selectedCountries.length} country markets
            </span>
            {settings.highlightLowestPrice && (
              <span className="font-semibold text-[#DC2626]">
                Red badge = Lowest EUR-equivalent price
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
