'use client';

import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, Monitor, PackageCheck, Terminal } from 'lucide-react';
import {
  generateAppRunScript,
  generateAppStreamMetainfo,
  generateDebianControl,
  generateDebianCopyright,
  generateDefaultsJson,
  generateDesktopAppPy,
  generateDesktopEntry,
  generatePdfGeneratorPy,
  generateWindowsLaunchPs1,
} from '@/lib/deb-python-templates';
import { CatalogProduct, DebPackageConfig } from '@/lib/types';

interface DebPackagePanelProps {
  debConfig: DebPackageConfig;
  onChangeDebConfig: (next: DebPackageConfig) => void;
  products: CatalogProduct[];
}

type PackageFormat = 'deb' | 'appimage' | 'exe';

type FileTab =
  | 'control'
  | 'metainfo'
  | 'copyright'
  | 'app.py'
  | 'pdf_generator.py'
  | 'defaults.json'
  | 'desktop'
  | 'AppRun'
  | 'launch.ps1';

const FORMAT_META: Record<
  PackageFormat,
  {
    label: string;
    subtitle: string;
    endpoint: string;
    ext: string;
    commandLabel: string;
    note: string;
  }
> = {
  deb: {
    label: 'Linux .deb',
    subtitle: 'Debian / Ubuntu / Mint (GTK3 + ReportLab)',
    endpoint: '/api/deb',
    ext: '_all.deb',
    commandLabel: 'Install or Upgrade in Place (Debian / Ubuntu)',
    note: 'Keeping the same Package Name with a higher version upgrades your existing installation cleanly and preserves saved settings.',
  },
  appimage: {
    label: 'Linux .AppImage',
    subtitle: 'Portable x86_64 Linux binary (zero FUSE required)',
    endpoint: '/api/appimage',
    ext: '_x86_64.AppImage',
    commandLabel: 'Run Portable AppImage (Any Linux x86_64 Distro)',
    note: 'Bundles an ELF64 runtime with AppRun, .desktop entry, icon, and automatic Python venv fallback if reportlab/Pillow are missing.',
  },
  exe: {
    label: 'Windows .exe',
    subtitle: 'Windows 10 / 11 x64 PE32+ launcher',
    endpoint: '/api/exe',
    ext: '_win64.exe',
    commandLabel: 'Launch on Windows 10 / 11 (x64)',
    note: 'Double-click the downloaded .exe. Unpacks app.py to %LOCALAPPDATA%\\LidlrCatalogStudio, checks Python 3, installs ReportLab/Pillow if missing, and launches.',
  },
};

export default function DebPackagePanel({
  debConfig,
  onChangeDebConfig,
  products,
}: DebPackagePanelProps) {
  const [selectedFormat, setSelectedFormat] = useState<PackageFormat>('deb');
  const [activeFile, setActiveFile] = useState<FileTab>('app.py');
  const [buildingFormat, setBuildingFormat] = useState<PackageFormat | null>(null);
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
    const appRun = generateAppRunScript();
    const launchPs1 = generateWindowsLaunchPs1(appPy, pdfGen, defaultsJson);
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
      AppRun: appRun,
      'launch.ps1': launchPs1,
    };
  }, [debConfig, products]);

  const basePkg = debConfig.packageName || 'lidlr-catalog-studio';
  const ver = debConfig.version || '1.2.0';
  const getFilename = (fmt: PackageFormat) => `${basePkg}_${ver}${FORMAT_META[fmt].ext}`;

  const activeMeta = FORMAT_META[selectedFormat];
  const activeFilename = getFilename(selectedFormat);
  const terminalCmd =
    selectedFormat === 'deb'
      ? `sudo apt install ./${activeFilename}`
      : selectedFormat === 'appimage'
        ? `chmod +x ${activeFilename} && ./${activeFilename}`
        : `.\\${activeFilename}`;

  const handleCopyCommand = async () => {
    try {
      await navigator.clipboard.writeText(terminalCmd);
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleDownloadPackage = async (fmt: PackageFormat) => {
    setSelectedFormat(fmt);
    setBuildingFormat(fmt);
    setBuildError(null);
    setBuildSuccess(null);

    try {
      const meta = FORMAT_META[fmt];
      const dlName = getFilename(fmt);

      const res = await fetch(meta.endpoint, {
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
      anchor.download = dlName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);

      setBuildSuccess(`Built and downloaded ${dlName} (${Math.round(blob.size / 1024)} KB).`);
    } catch (err) {
      setBuildError(
        err instanceof Error ? err.message : `Unable to build .${fmt} package.`
      );
    } finally {
      setBuildingFormat(null);
    }
  };

  return (
    <div className="mx-auto grid max-w-6xl grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left Column: Multi-Platform Desktop Packager */}
      <section className="flex flex-col gap-5 rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5">
        <div className="border-b border-slate-200 pb-4">
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Desktop App Packager
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Builds downloadable <span className="font-mono text-xs">.deb</span>,{' '}
            <span className="font-mono text-xs">.AppImage</span>, and{' '}
            <span className="font-mono text-xs">.exe</span> binaries pre-configured with your Lidlr
            API URL, brand tree, categories, and country markets.
          </p>
        </div>

        {/* Target Format Cards */}
        <div>
          <span className="block text-xs font-semibold text-slate-700">
            Target Platform Format
          </span>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {(['deb', 'appimage', 'exe'] as PackageFormat[]).map((fmt) => (
              <button
                key={fmt}
                type="button"
                onClick={() => {
                  setSelectedFormat(fmt);
                  if (fmt === 'appimage') setActiveFile('AppRun');
                  else if (fmt === 'exe') setActiveFile('launch.ps1');
                  else setActiveFile('control');
                }}
                className={`flex flex-col items-start rounded-lg border px-3 py-2 text-left transition-colors ${
                  selectedFormat === fmt
                    ? 'border-[#0050AA] bg-blue-50/70 text-[#0050AA]'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span className="flex items-center gap-1.5 text-xs font-semibold">
                  <Monitor className="h-3.5 w-3.5 shrink-0" />
                  {FORMAT_META[fmt].label}
                </span>
                <span className="mt-0.5 line-clamp-1 text-[10px] text-slate-500">
                  {fmt === 'deb' ? 'Ubuntu/Debian' : fmt === 'appimage' ? 'Portable Linux' : 'Windows x64'}
                </span>
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-[11px] text-slate-500">{activeMeta.subtitle}</p>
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
          </div>
        </div>

        {/* Download Action Stack */}
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={() => handleDownloadPackage(selectedFormat)}
            disabled={buildingFormat !== null}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#0050AA] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#003F88] disabled:opacity-60 whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            {buildingFormat === selectedFormat
              ? `Building ${activeMeta.label}...`
              : `Download ${activeFilename}`}
          </button>

          <div className="grid grid-cols-3 gap-2">
            {(['deb', 'appimage', 'exe'] as PackageFormat[]).map((fmt) => (
              <button
                key={fmt}
                type="button"
                onClick={() => handleDownloadPackage(fmt)}
                disabled={buildingFormat !== null}
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap"
              >
                <Download className="h-3 w-3 text-[#0050AA]" />
                {fmt === 'deb' ? '.deb' : fmt === 'appimage' ? '.AppImage' : '.exe'}
              </button>
            ))}
          </div>
        </div>

        {buildError && <p className="text-xs font-medium text-red-600">{buildError}</p>}
        {buildSuccess && (
          <div className="flex items-center gap-2 text-xs font-medium text-emerald-700">
            <PackageCheck className="h-4 w-4 shrink-0" />
            <span>{buildSuccess}</span>
          </div>
        )}

        {/* Platform Run / Install Instructions */}
        <div className="border-t border-slate-200 pt-4">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
            <Terminal className="h-3.5 w-3.5 text-slate-500" />
            <span>{activeMeta.commandLabel}</span>
          </div>
          <p className="mt-1 text-[11px] text-slate-500">{activeMeta.note}</p>
          <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-900 px-3 py-2 text-slate-100">
            <code className="truncate font-mono text-xs">{terminalCmd}</code>
            <button
              type="button"
              onClick={handleCopyCommand}
              aria-label="Copy install or launch command"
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
              Packaged Source &amp; Build Inspector
            </h3>
            <p className="mt-0.5 text-xs text-slate-600">
              Inspect the exact Python, shell, PowerShell, and Debian control scripts embedded into{' '}
              <span className="font-mono">.deb</span>, <span className="font-mono">.AppImage</span>,
              and <span className="font-mono">.exe</span> builds.
            </p>
          </div>
        </div>

        <div className="mt-4 flex items-center gap-1.5 overflow-x-auto pb-1">
          {(
            [
              { id: 'app.py', label: 'app.py (GTK3 + Tk)' },
              { id: 'pdf_generator.py', label: 'pdf_generator.py' },
              { id: 'AppRun', label: 'AppRun (AppImage)' },
              { id: 'launch.ps1', label: 'launch.ps1 (.exe)' },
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

        <pre className="mt-3 max-h-[560px] flex-1 overflow-auto rounded-lg border border-slate-200 bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-200">
          {fileContents[activeFile]}
        </pre>
      </section>
    </div>
  );
}
