import zlib from 'zlib';

export interface TarEntry {
  path: string;
  content?: Buffer;
  mode: number;
  isDir?: boolean;
}

function padOctal(num: number, length: number): string {
  return num.toString(8).padStart(length - 1, '0') + '\0';
}

function createTarHeader(entry: TarEntry, mtimeSec: number): Buffer {
  const header = Buffer.alloc(512, 0);
  const size = entry.isDir || !entry.content ? 0 : entry.content.length;

  header.write(entry.path.slice(0, 100), 0, 'utf8');
  header.write(padOctal(entry.mode, 8), 100, 'ascii');
  header.write(padOctal(0, 8), 108, 'ascii'); // uid
  header.write(padOctal(0, 8), 116, 'ascii'); // gid
  header.write(padOctal(size, 12), 124, 'ascii');
  header.write(padOctal(mtimeSec, 12), 136, 'ascii');
  header.write('        ', 148, 'ascii'); // checksum placeholder
  header.write(entry.isDir ? '5' : '0', 156, 'ascii');
  header.write('ustar\0', 257, 'ascii');
  header.write('00', 263, 'ascii');
  header.write('root', 265, 'ascii');
  header.write('root', 297, 'ascii');

  let checksum = 0;
  for (let i = 0; i < 512; i++) {
    checksum += header[i];
  }
  const chkStr = checksum.toString(8).padStart(6, '0') + '\0 ';
  header.write(chkStr, 148, 'ascii');

  return header;
}

export function buildTarGz(entries: TarEntry[]): Buffer {
  const mtimeSec = Math.floor(Date.now() / 1000);
  const chunks: Buffer[] = [];

  for (const entry of entries) {
    chunks.push(createTarHeader(entry, mtimeSec));
    if (!entry.isDir && entry.content && entry.content.length > 0) {
      chunks.push(entry.content);
      const remainder = entry.content.length % 512;
      if (remainder !== 0) {
        chunks.push(Buffer.alloc(512 - remainder, 0));
      }
    }
  }

  // Two 512-byte zero blocks terminate a POSIX tar archive
  chunks.push(Buffer.alloc(1024, 0));
  return zlib.gzipSync(Buffer.concat(chunks), { level: 9 });
}

function buildArMember(name: string, data: Buffer, mtimeSec: number): Buffer {
  const header = Buffer.alloc(60, 0x20); // space-padded ASCII
  header.write(name.slice(0, 16).padEnd(16, ' '), 0, 'ascii');
  header.write(String(mtimeSec).padEnd(12, ' '), 16, 'ascii');
  header.write('0'.padEnd(6, ' '), 28, 'ascii');
  header.write('0'.padEnd(6, ' '), 34, 'ascii');
  header.write('100644'.padEnd(8, ' '), 40, 'ascii');
  header.write(String(data.length).padEnd(10, ' '), 48, 'ascii');
  header.write('`\n', 58, 'ascii');

  if (data.length % 2 === 1) {
    return Buffer.concat([header, data, Buffer.from('\n', 'ascii')]);
  }
  return Buffer.concat([header, data]);
}

export interface DebFileSpec {
  controlText: string;
  files: Array<{
    path: string; // e.g. "./usr/share/lidlr-catalog/app.py"
    content: string;
    mode: number;
  }>;
}

export function createDebianPackageBuffer(spec: DebFileSpec): Buffer {
  const mtimeSec = Math.floor(Date.now() / 1000);

  const controlTarGz = buildTarGz([
    { path: './', mode: 0o755, isDir: true },
    {
      path: './control',
      content: Buffer.from(spec.controlText, 'utf8'),
      mode: 0o644,
    },
  ]);

  const dirSet = new Set<string>(['./']);
  for (const f of spec.files) {
    const parts = f.path.split('/').filter(Boolean);
    let acc = '.';
    for (let i = 1; i < parts.length - 1; i++) {
      acc += `/${parts[i]}`;
      dirSet.add(`${acc}/`);
    }
  }
  const dataDirs = Array.from(dirSet).sort((a, b) => a.length - b.length);

  const dataEntries: TarEntry[] = [
    ...dataDirs.map((dirPath) => ({ path: dirPath, mode: 0o755, isDir: true })),
    ...spec.files.map((f) => ({
      path: f.path,
      content: Buffer.from(f.content, 'utf8'),
      mode: f.mode,
    })),
  ];

  const dataTarGz = buildTarGz(dataEntries);
  const debianBinary = Buffer.from('2.0\n', 'ascii');

  return Buffer.concat([
    Buffer.from('!<arch>\n', 'ascii'),
    buildArMember('debian-binary', debianBinary, mtimeSec),
    buildArMember('control.tar.gz', controlTarGz, mtimeSec),
    buildArMember('data.tar.gz', dataTarGz, mtimeSec),
  ]);
}
