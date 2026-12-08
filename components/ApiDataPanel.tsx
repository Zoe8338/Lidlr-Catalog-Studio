'use client';

import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  FileJson,
  RefreshCw,
  RotateCcw,
  Upload,
} from 'lucide-react';
import { formatPrice, normalizeLidlrPayload } from '@/lib/lidlr-normalizer';
import { CatalogProduct, EndpointConfig } from '@/lib/types';

interface ApiDataPanelProps {
  endpointConfig: EndpointConfig;
  onChangeEndpointConfig: (next: EndpointConfig) => void;
  products: CatalogProduct[];
  dataSource: 'sample' | 'live' | 'custom-json';
  lastSyncNote: string;
  onSyncLiveApi: () => Promise<void>;
  onRestoreSample: () => void;
  onLoadCustomProducts: (items: CatalogProduct[], label: string) => void;
  isSyncing: boolean;
  syncError: string | null;
}

const SAMPLE_JSON_SNIPPET = `[
  {
    "id": "pk-201",
    "sku": "PK-20V-SAW",
    "name": "Parkside 20V Cordless Jigsaw",
    "brand": "Parkside",
    "category": "Power Tools",
    "unitSize": "20V · 3000 spm",
    "imageUrl": "https://example.com/jigsaw.jpg",
    "prices": {
      "DE": { "amount": 44.99, "currency": "EUR", "promo": true },
      "FR": { "amount": 49.99, "currency": "EUR" },
      "ES": { "amount": 42.99, "currency": "EUR" },
      "UK": { "amount": 39.99, "currency": "GBP" }
    }
  }
]`;

export default function ApiDataPanel({
  endpointConfig,
  onChangeEndpointConfig,
  products,
  dataSource,
  lastSyncNote,
  onSyncLiveApi,
  onRestoreSample,
  onLoadCustomProducts,
  isSyncing,
  syncError,
}: ApiDataPanelProps) {
  const [jsonInput, setJsonInput] = useState(SAMPLE_JSON_SNIPPET);
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [jsonSuccess, setJsonSuccess] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleApplyPastedJson = () => {
    setJsonError(null);
    setJsonSuccess(null);
    try {
      const parsed = JSON.parse(jsonInput) as unknown;
      const normalized = normalizeLidlrPayload(parsed);
      if (normalized.length === 0) {
        setJsonError(
          'Valid JSON, but no product entries with a name/title field were found.'
        );
        return;
      }
      onLoadCustomProducts(normalized, `Loaded ${normalized.length} products from JSON`);
      setJsonSuccess(`Imported ${normalized.length} products into catalog studio.`);
    } catch (err) {
      setJsonError(err instanceof Error ? err.message : 'Invalid JSON syntax.');
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result ?? '');
      setJsonInput(text);
      setJsonError(null);
      setJsonSuccess(null);
      try {
        const parsed = JSON.parse(text) as unknown;
        const normalized = normalizeLidlrPayload(parsed);
        if (normalized.length === 0) {
          setJsonError('Uploaded JSON contained 0 recognizable product items.');
          return;
        }
        onLoadCustomProducts(
          normalized,
          `Imported ${normalized.length} products from ${file.name}`
        );
        setJsonSuccess(`Imported ${normalized.length} products from ${file.name}.`);
      } catch (err) {
        setJsonError(err instanceof Error ? err.message : 'Invalid JSON file.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      {/* Connection Card */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Lidlr API Connection
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Point the studio to your running Lidlr API instance (such as{' '}
              <span className="font-mono text-xs text-slate-800">Zoe8338/Lidlr</span>) or
              use the built-in multi-country European sample dataset.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <Database className="h-4 w-4 text-[#0050AA]" />
            <span>
              {dataSource === 'live'
                ? 'Live API Active'
                : dataSource === 'custom-json'
                  ? 'Custom JSON Active'
                  : 'Sample Dataset Active'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{products.length} products</span>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-12">
          <div className="md:col-span-5">
            <label
              htmlFor="lidlr-base-url"
              className="block text-xs font-semibold text-slate-700"
            >
              Lidlr API Base URL
            </label>
            <input
              id="lidlr-base-url"
              type="url"
              value={endpointConfig.apiBaseUrl}
              onChange={(e) =>
                onChangeEndpointConfig({ ...endpointConfig, apiBaseUrl: e.target.value })
              }
              placeholder="https://lidlr.unifiedberets.com"
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-[#0050AA] focus:outline-none"
            />
          </div>

          <div className="md:col-span-3">
            <label
              htmlFor="lidlr-products-path"
              className="block text-xs font-semibold text-slate-700"
            >
              Products Endpoint Path
            </label>
            <input
              id="lidlr-products-path"
              type="text"
              value={endpointConfig.productsPath}
              onChange={(e) =>
                onChangeEndpointConfig({ ...endpointConfig, productsPath: e.target.value })
              }
              placeholder="/api/products"
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-[#0050AA] focus:outline-none"
            />
          </div>

          <div className="md:col-span-4">
            <label
              htmlFor="lidlr-auth-header"
              className="block text-xs font-semibold text-slate-700"
            >
              Authorization Header (Optional)
            </label>
            <input
              id="lidlr-auth-header"
              type="password"
              value={endpointConfig.authHeader}
              onChange={(e) =>
                onChangeEndpointConfig({ ...endpointConfig, authHeader: e.target.value })
              }
              placeholder="Bearer ..."
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-[#0050AA] focus:outline-none"
            />
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onSyncLiveApi}
              disabled={isSyncing}
              className="inline-flex items-center gap-2 rounded-lg bg-[#0050AA] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#003F88] disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`h-4 w-4 ${isSyncing ? 'animate-spin' : ''}`} />
              {isSyncing ? 'Connecting...' : 'Test & Sync Live API'}
            </button>

            <button
              type="button"
              onClick={onRestoreSample}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-4 w-4" />
              Load Sample Catalog
            </button>
          </div>

          <span className="text-xs text-slate-500">{lastSyncNote}</span>
        </div>

        {syncError && (
          <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <div>
              <span className="font-semibold">API Sync Notice:</span> {syncError} — The
              studio remains populated with your previous working catalog so you can still
              preview and export.
            </div>
          </div>
        )}
      </section>

      {/* JSON Import & Schema Helper */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                Paste or Upload Lidlr JSON Payload
              </h3>
              <p className="mt-0.5 text-xs text-slate-600">
                Useful when running Lidlr on a private local network or importing exported
                product dumps directly.
              </p>
            </div>
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleFileUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <Upload className="h-3.5 w-3.5" />
                Upload .json
              </button>
            </div>
          </div>

          <textarea
            value={jsonInput}
            onChange={(e) => setJsonInput(e.target.value)}
            rows={11}
            spellCheck={false}
            aria-label="Lidlr JSON payload editor"
            className="mt-4 w-full rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs leading-relaxed text-slate-800 focus:border-[#0050AA] focus:bg-white focus:outline-none"
          />

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={handleApplyPastedJson}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <FileJson className="h-3.5 w-3.5" />
              Import JSON into Studio
            </button>

            {jsonError && <span className="text-xs font-medium text-red-600">{jsonError}</span>}
            {jsonSuccess && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {jsonSuccess}
              </span>
            )}
          </div>
        </div>

        {/* Normalized Product Table Preview */}
        <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Active Dataset Inspector
          </h3>
          <p className="mt-0.5 text-xs text-slate-600">
            Normalized products ready for flyer pagination and `.deb` bundling.
          </p>

          <div className="mt-4 max-h-80 overflow-y-auto rounded-lg border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2 font-semibold">Brand · Product</th>
                  <th className="px-3 py-2 text-right font-semibold">Markets</th>
                  <th className="px-3 py-2 text-right font-semibold">DE Price</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {products.map((item) => {
                  const marketCount = Object.keys(item.prices).length;
                  const dePrice = item.prices.DE;
                  return (
                    <tr key={item.id} className="hover:bg-slate-50">
                      <td className="px-3 py-2">
                        <div className="font-semibold text-slate-900 line-clamp-1">
                          {item.name}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {item.brand} · {item.unitSize}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700">
                        {marketCount}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums font-medium text-slate-900">
                        {dePrice ? formatPrice(dePrice) : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
