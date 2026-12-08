import { NextRequest, NextResponse } from 'next/server';
import { createAppImageBuffer } from '@/lib/appimage-builder';
import {
  generateAppIconSvg,
  generateAppRunScript,
  generateDefaultsJson,
  generateDesktopAppPy,
  generateDesktopEntry,
  generatePdfGeneratorPy,
} from '@/lib/deb-python-templates';
import { normalizePackageInput } from '@/lib/package-config';
import { CatalogProduct, DebPackageConfig } from '@/lib/types';

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      config?: Partial<DebPackageConfig>;
      products?: CatalogProduct[];
    };

    const { config, products } = normalizePackageInput(body);

    const appRun = generateAppRunScript();
    const appPy = generateDesktopAppPy();
    const pdfGenPy = generatePdfGeneratorPy();
    const defaultsJson = generateDefaultsJson(config, products);
    const desktopEntry = generateDesktopEntry().replace(
      'Exec=/usr/bin/lidlr-catalog',
      'Exec=AppRun'
    );
    const iconSvg = generateAppIconSvg();

    const appImageBuffer = createAppImageBuffer({
      files: [
        { path: './AppRun', content: appRun, mode: 0o755 },
        { path: './lidlr-catalog.desktop', content: desktopEntry, mode: 0o644 },
        { path: './lidlr-catalog.svg', content: iconSvg, mode: 0o644 },
        { path: './.DirIcon', content: iconSvg, mode: 0o644 },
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
      ],
    });

    const filename = `${config.packageName}_${config.version}_x86_64.AppImage`;

    return new NextResponse(new Uint8Array(appImageBuffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/x-executable',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Content-Length': String(appImageBuffer.length),
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to build .AppImage binary';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
