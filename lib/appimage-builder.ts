import zlib from 'zlib';
import { buildTarGz, TarEntry } from '@/lib/deb-builder';

// Gzip-compressed Linux x86_64 -nostdlib ELF64 self-extracting AppImage runtime stub.
// Supports --appimage-version, --appimage-extract, and direct AppRun execution with zero FUSE dependency.
const ELF_RUNTIME_GZ_B64 =
  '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';

export interface AppImageSpec {
  files: Array<{
    path: string; // e.g. "./AppRun" or "./usr/share/lidlr-catalog/app.py"
    content: string;
    mode: number;
  }>;
}

export function createAppImageBuffer(spec: AppImageSpec): Buffer {
  const runtimeElf = zlib.gunzipSync(Buffer.from(ELF_RUNTIME_GZ_B64, 'base64'));

  const dirSet = new Set<string>(['./']);
  for (const f of spec.files) {
    const parts = f.path.split('/').filter(Boolean);
    let acc = '.';
    for (let i = 1; i < parts.length - 1; i++) {
      acc += `/${parts[i]}`;
      dirSet.add(`${acc}/`);
    }
  }
  const dirs = Array.from(dirSet).sort((a, b) => a.length - b.length);

  const tarEntries: TarEntry[] = [
    ...dirs.map((dirPath) => ({ path: dirPath, mode: 0o755, isDir: true })),
    ...spec.files.map((f) => ({
      path: f.path,
      content: Buffer.from(f.content, 'utf8'),
      mode: f.mode,
    })),
  ];

  const payloadTarGz = buildTarGz(tarEntries);

  // 16-byte footer: [uint64_le payloadOffset][8-byte magic "LIDLRAPP"]
  const footer = Buffer.alloc(16, 0);
  footer.writeUInt32LE(runtimeElf.length >>> 0, 0);
  footer.writeUInt32LE(0, 4);
  footer.write('LIDLRAPP', 8, 'ascii');

  return Buffer.concat([runtimeElf, payloadTarGz, footer]);
}
