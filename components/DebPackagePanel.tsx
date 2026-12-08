'use client';

import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, PackageCheck, Terminal } from 'lucide-react';
import {
  generateAppStreamMetainfo,
  generateDebianControl,
  generateDebianCopyright,
  generateDefaultsJson,
  generateDesktopAppPy,
  generateDesktopEntry,
  generatePdfGeneratorPy,
} from '@/lib/deb-python-templates';
import { CatalogProduct, DebPackageConfig } from '@/lib/types';

interface DebPackagePanelProps {
  debConfig: DebPackageConfig;
  onChangeDebConfig: (next: DebPackageConfig) => void;
  products: CatalogProduct[];
}

type FileTab =
  | 'control'
  | 'metainfo'
  | 'copyright'
  | 'app.py'
  | 'pdf_generator.py'
  | 'defaults.json'
  | 'desktop';

export default function DebPackagePanel({
  debConfig,
  onChangeDebConfig,
  products,
}: DebPackagePanelProps) {
  const [activeFile, setActiveFile] = useState<FileTab>('app.py');
  const [isBuilding, setIsBuilding] = useState(false);
  const [buildError, setBuildError] = useState<string | null>(null);
  const [buildSuccess, setBuildSuccess] = useState<string | null>(null);
  const [copiedCmd, setCopiedCmd] = useState(false);

  const fileContents = useMemo(() => {
    const appPy = generateDesktopAppPy();
    const pdfGen = generatePdfGeneratorPy();
    const defaultsJson = generateDefaultsJson(debConfig, products);
    const desktop = generateDesktopEntry();
    const metainfo = generateAppStreamMetainfo(debConfig);
    const copyright = generateDebianCopyright(debConfig);
    const approxKb = Math.max(
      16,
      Math.ceil((appPy.length + pdfGen.length + defaultsJson.length) / 1024)
    );
    const control = generateDebianControl(debConfig, approxKb);

    return {
      control,
      metainfo,
      copyright,
      'app.py': appPy,
      'pdf_generator.py': pdfGen,
      'defaults.json': defaultsJson,
      desktop,
    };
  }, [debConfig, products]);

  const filename = `${debConfig.packageName || 'lidlr-catalog-studio'}_${
    debConfig.version || '1.2.0'
  }_all.deb`;
  const installCmd = `sudo apt install ./${filename}`;

  const handleCopyCommand = async () => {
    try {
      await navigator.clipboard.writeText(installCmd);
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleDownloadDeb = async () => {
    setIsBuilding(true);
    setBuildError(null);
    setBuildSuccess(null);

    try {
      const res = await fetch('/api/deb', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          config: debConfig,
          products,
        }),
      });

      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error || `Build failed with HTTP ${res.status}`);
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);

      setBuildSuccess(`Built and downloaded ${filename} (${Math.round(blob.size / 1024)} KB).`);
    } catch (err) {
      setBuildError(err instanceof Error ? err.message : 'Unable to build .deb package.');
    } finally {
      setIsBuilding(false);
    }
  };

  return (
    <div className="mx-auto grid max-w-6xl grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left Column: Debian Package Builder Config */}
      <section className="flex flex-col gap-5 rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5">
        <div className="border-b border-slate-200 pb-4">
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Debian (.deb) Desktop Packager
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Packages a native Python GTK3 / Tkinter GUI with ReportLab PDF flyer export,
            pre-configured with your active Lidlr API URL, brands, and country markets.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="deb-pkg-name"
              className="block text-xs font-semibold text-slate-700"
            >
              Package Name
            </label>
            <input
              id="deb-pkg-name"
              type="text"
              value={debConfig.packageName}
              onChange={(e) =>
                onChangeDebConfig({ ...debConfig, packageName: e.target.value })
              }
              className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-[#0050AA] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="deb-version"
              className="block text-xs font-semibold text-slate-700"
            >
              Version
            </label>
            <input
              id="deb-version"
              type="text"
              value={debConfig.version}
              onChange={(e) =>
                onChangeDebConfig({ ...debConfig, version: e.target.value })
              }
              className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-[#0050AA] focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="deb-maintainer"
            className="block text-xs font-semibold text-slate-700"
          >
            Maintainer
          </label>
          <input
            id="deb-maintainer"
            type="text"
            value={debConfig.maintainer}
            onChange={(e) =>
              onChangeDebConfig({ ...debConfig, maintainer: e.target.value })
            }
            className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-[#0050AA] focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="deb-default-api"
            className="block text-xs font-semibold text-slate-700"
          >
            Embedded Default Lidlr API URL
          </label>
          <input
            id="deb-default-api"
            type="url"
            value={debConfig.defaultApiUrl}
            onChange={(e) =>
              onChangeDebConfig({ ...debConfig, defaultApiUrl: e.target.value })
            }
            className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-[#0050AA] focus:outline-none"
          />
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700">
          <div className="font-semibold text-slate-900">Bundled Presets from Studio</div>
          <div className="mt-1.5 space-y-1">
            <div>
              <span className="text-slate-500">Brands:</span>{' '}
              <span className="font-medium">
                {debConfig.presetBrands.length > 0
                  ? debConfig.presetBrands.join(', ')
                  : 'All available'}
              </span>
            </div>
            <div>
              <span className="text-slate-500">Categories:</span>{' '}
              <span className="font-medium">
                {debConfig.presetCategories.length > 0
                  ? debConfig.presetCategories.join(', ')
                  : 'All categories'}
              </span>
            </div>
            <div>
              <span className="text-slate-500">Countries:</span>{' '}
              <span className="font-mono font-medium">
                {debConfig.presetCountries.join(', ') || 'DE, FR, ES, CZ, PL'}
              </span>
            </div>
            <div>
              <span className="text-slate-500">License &amp; Author:</span>{' '}
              <span className="font-medium">
                MIT · {debConfig.maintainer.replace(/<[^>]*>/g, '').trim() || debConfig.maintainer}
              </span>
            </div>
            <div>
              <span className="text-slate-500">Runtime Dependencies:</span>{' '}
              <span className="font-mono text-[11px]">
                python3, python3-reportlab, python3-pil, fonts-dejavu-core, python3-gi | python3-tk
              </span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={handleDownloadDeb}
          disabled={isBuilding}
          className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#0050AA] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#003F88] disabled:opacity-60 whitespace-nowrap"
        >
          <Download className="h-4 w-4" />
          {isBuilding ? 'Packing Debian Archive...' : `Download ${filename}`}
        </button>

        {buildError && <p className="text-xs font-medium text-red-600">{buildError}</p>}
        {buildSuccess && (
          <div className="flex items-center gap-2 text-xs font-medium text-emerald-700">
            <PackageCheck className="h-4 w-4 shrink-0" />
            <span>{buildSuccess}</span>
          </div>
        )}

        {/* Install / Upgrade Instructions */}
        <div className="border-t border-slate-200 pt-4">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
            <Terminal className="h-3.5 w-3.5 text-slate-500" />
            <span>Install or Upgrade in Place (Debian / Ubuntu)</span>
          </div>
          <p className="mt-1 text-[11px] text-slate-500">
            Keeping Package Name <span className="font-mono">{debConfig.packageName}</span> with a
            higher version updates your existing installation in-place and preserves saved settings.
          </p>
          <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-900 px-3 py-2 text-slate-100">
            <code className="truncate font-mono text-xs">{installCmd}</code>
            <button
              type="button"
              onClick={handleCopyCommand}
              aria-label="Copy apt install command"
              className="rounded p-1 text-slate-300 transition-colors hover:bg-slate-800 hover:text-white shrink-0"
            >
              {copiedCmd ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>
      </section>

      {/* Right Column: Packaged Source File Inspector */}
      <section className="flex flex-col rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900">
              Packaged Source & Control Inspector
            </h3>
            <p className="mt-0.5 text-xs text-slate-600">
              Inspect the exact files written into <span className="font-mono">data.tar.gz</span>{' '}
              and <span className="font-mono">control.tar.gz</span>.
            </p>
          </div>
        </div>

        <div className="mt-4 flex items-center gap-1.5 overflow-x-auto pb-1">
          {(
            [
              { id: 'app.py', label: 'app.py (GTK3 + Tk)' },
              { id: 'pdf_generator.py', label: 'pdf_generator.py' },
              { id: 'control', label: 'DEBIAN/control' },
              { id: 'metainfo', label: 'metainfo.xml' },
              { id: 'copyright', label: 'copyright (MIT)' },
              { id: 'defaults.json', label: 'defaults.json' },
              { id: 'desktop', label: 'lidlr-catalog.desktop' },
            ] as Array<{ id: FileTab; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveFile(tab.id)}
              className={`rounded-lg px-3 py-1.5 font-mono text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                activeFile === tab.id
                  ? 'bg-slate-900 text-white'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <pre className="mt-3 max-h-[520px] flex-1 overflow-auto rounded-lg border border-slate-200 bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-200">
          {fileContents[activeFile]}
        </pre>
      </section>
    </div>
  );
}
