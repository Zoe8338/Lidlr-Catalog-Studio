import { NextRequest, NextResponse } from 'next/server';
import { createDebianPackageBuffer } from '@/lib/deb-builder';
import {
  generateAppStreamMetainfo,
  generateDebianControl,
  generateDebianCopyright,
  generateDefaultsJson,
  generateDesktopAppPy,
  generateDesktopEntry,
  generateLauncherScript,
  generatePdfGeneratorPy,
} from '@/lib/deb-python-templates';
import { SAMPLE_PRODUCTS } from '@/lib/sample-catalog';
import { CatalogProduct, DebPackageConfig } from '@/lib/types';

function sanitizePkgName(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9+.-]/g, '-')
    .replace(/^-+/, '');
  return cleaned || 'lidlr-catalog-studio';
}

function sanitizeVersion(raw: string): string {
  const cleaned = raw.replace(/[^0-9A-Za-z.+~-]/g, '');
  return cleaned || '1.2.0';
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      config?: Partial<DebPackageConfig>;
      products?: CatalogProduct[];
    };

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

    const appPy = generateDesktopAppPy();
    const pdfGenPy = generatePdfGeneratorPy();
    const defaultsJson = generateDefaultsJson(config, products);
    const launcher = generateLauncherScript();
    const desktopEntry = generateDesktopEntry();
    const metainfoXml = generateAppStreamMetainfo(config);
    const copyrightTxt = generateDebianCopyright(config);

    const totalBytes =
      Buffer.byteLength(appPy) +
      Buffer.byteLength(pdfGenPy) +
      Buffer.byteLength(defaultsJson) +
      Buffer.byteLength(launcher) +
      Buffer.byteLength(desktopEntry) +
      Buffer.byteLength(metainfoXml) +
      Buffer.byteLength(copyrightTxt);
    const installedSizeKb = Math.max(16, Math.ceil(totalBytes / 1024));

    const controlText = generateDebianControl(config, installedSizeKb);

    const debBuffer = createDebianPackageBuffer({
      controlText,
      files: [
        { path: './usr/bin/lidlr-catalog', content: launcher, mode: 0o755 },
        { path: './usr/share/lidlr-catalog/app.py', content: appPy, mode: 0o755 },
        {
          path: './usr/share/lidlr-catalog/pdf_generator.py',
          content: pdfGenPy,
          mode: 0o644,
        },
        {
          path: './usr/share/lidlr-catalog/defaults.json',
          content: defaultsJson,
          mode: 0o644,
        },
        {
          path: './usr/share/applications/lidlr-catalog.desktop',
          content: desktopEntry,
          mode: 0o644,
        },
        {
          path: `./usr/share/metainfo/${config.packageName}.metainfo.xml`,
          content: metainfoXml,
          mode: 0o644,
        },
        {
          path: `./usr/share/doc/${config.packageName}/copyright`,
          content: copyrightTxt,
          mode: 0o644,
        },
      ],
    });

    const filename = `${config.packageName}_${config.version}_all.deb`;

    return new NextResponse(new Uint8Array(debBuffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.debian.binary-package',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Content-Length': String(debBuffer.length),
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to build .deb archive';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
