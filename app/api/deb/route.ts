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
