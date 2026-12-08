import { NextRequest, NextResponse } from 'next/server';
import {
  generateDefaultsJson,
  generateDesktopAppPy,
  generatePdfGeneratorPy,
  generateWindowsLaunchPs1,
} from '@/lib/deb-python-templates';
import { createWindowsExeBuffer } from '@/lib/exe-builder';
import { normalizePackageInput } from '@/lib/package-config';
import { CatalogProduct, DebPackageConfig } from '@/lib/types';

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      config?: Partial<DebPackageConfig>;
      products?: CatalogProduct[];
    };

    const { config, products } = normalizePackageInput(body);

    const appPy = generateDesktopAppPy();
    const pdfGenPy = generatePdfGeneratorPy();
    const defaultsJson = generateDefaultsJson(config, products);
    const launchPs1 = generateWindowsLaunchPs1(appPy, pdfGenPy, defaultsJson);

    const exeBuffer = createWindowsExeBuffer(launchPs1);
    const filename = `${config.packageName}_${config.version}_win64.exe`;

    return new NextResponse(new Uint8Array(exeBuffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.microsoft.portable-executable',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Content-Length': String(exeBuffer.length),
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to build Windows .exe binary';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
