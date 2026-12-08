// Verified position-independent Windows x64 ms_abi launcher machine code (.text + .rodata)
// Reads 16-byte "LIDLRWIN" footer from self, extracts PowerShell bootstrapper to %TEMP%, runs & cleans up.
const WIN64_STUB_B64 =
  'QVdBVkFVQVRVV1ZTSIHsCAcAAA8ptCRgBgAADym8JHAGAABEDymEJIAGAABEDymMJJAGAABEDymUJKAGAABEDymcJLAGAABEDymkJMAGAABEDymsJNAGAABEDym0JOAGAABEDym8JPAGAABIjQWO////SIu4QBAAAEiLmAgQAAAxyUyNpCRMAQAAviwBAABMi4gAEAAATIuwGBAAAEG4KwEAAEiJXCR4SIuYEBAAAEyJ4kiJvCSIAAAASIu4SBAAAEiJXCRgSIuYMBAAAEiJvCSQAAAASIu4UBAAAEyLuCAQAABMi6goEAAASImcJIAAAABIiXwkaEiLuFgQAABIi5g4EAAASIuoaBAAAEiJfCRwSIu4YBAAAEiJvCSYAAAATInn6OgDAABIjbwkeAIAAL4sAQAA6NYDAABIjbwkpAMAAL68AgAA6MQDAABB/9ExwEUxycdEJCiAAAAASIlEJDBBuAEAAABIi0QkYEyJ4cdEJCADAAAAugAAAID/0EiJRCRYSP/AdQe5AQAAAP/VSItMJFgx0kH/1kGJxo1A34P43XYOSItMJFj/07kCAAAA/9UxwEGNdvBFMclFMcBIi0wkWInyiYQkrAAAAEH/1zHASItMJFhBuBAAAABIiUQkIEiNlCS4AAAATI2MJKwAAABB/9WDvCSsAAAAEHQOSItMJFj/07kDAAAA/9VFMeRIjT16AwAAQooEJ0I4hCTAAAAAdA5Ii0wkWP/TuQQAAAD/1Un/xEmD/Ah127gHAAAARTHkSI2MJLgAAAAPthQIScHkCEkJ1EiD6AFz70k59HIOSItMJFj/07kFAAAA/9VFKeZIi4QkiAAAAEG5BAAAADHJQY1W8UG4ADAAAEGNdvD/0EmJxkiFwHUOSItMJFj/07kGAAAA/9VEieJIi0wkWEUxyUUxwEH/10Ux5EyNvCTgAAAAQTn0czsx/zHARIniQYnwTAHyRSngibwk4AAAAE2J+UiJRCQgSItMJFhB/9WFwHQQi4Qk4AAAAIXAdAVBAcTrwEyNrCR4AgAASItMJFhIjTUnAgAA/9NMie9Mieq5BAEAAEiLRCR4/9BFMdtFMclFMcDo5QEAAEiJ6UyJXCQwSItEJGDHRCQogAAAALoAAABAx0QkIAIAAAD/0EiJxkiD+P91B7kHAAAA/9UxwDHSTI2MJLAAAABFieBIifGJhCSwAAAASIuEJIAAAABIiVQkIEyJ8v/QSInxSI01rQEAAP/TSI2MJKQDAABFMclFMcBIic9FMdLoYQEAAEiJz0yJ7uhWAQAASInPSI01twEAAOhHAQAASI2UJMgAAAC+aAAAAEyJ/+gjAQAASInXvhgAAADoFgEAAESJhCS0AAAARTHASIuEJJAAAABIiVQkSEiJyjHJTIlMJDhMiUwkMEUxyceEJOAAAABoAAAATIl8JEBEiVQkKESJVCQg/9CFwHQ/SIuMJMgAAACDyv9Ii0QkaP/QSIuMJMgAAABIjZQktAAAAEiLRCRw/9BIi4wkyAAAAP/TSIuMJNAAAAD/0+sLx4QktAAAAAgAAABMielIi4QkmAAAAP/Qi4wktAAAAP/VDyi0JGAGAAAPKLwkcAYAAEQPKIQkgAYAAEQPKIwkkAYAAEQPKJQkoAYAAEQPKJwksAYAAEQPKKQkwAYAAEQPKKwk0AYAAEQPKLQk4AYAAEQPKLwk8AYAAEiBxAgHAABbXl9dQVxBXUFeQV/DMcDGBAcASP/ASDnGdfTDgD8AdAVI/8fr9jHAihQGhNJ0CIgUB0j/wOvxxgQHAMNsaWRscl9sYXVuY2gucHMxAHBvd2Vyc2hlbGwuZXhlIC1Ob1Byb2ZpbGUgLUV4ZWN1dGlvblBvbGljeSBCeXBhc3MgLUZpbGUgIgAiAA8fQABMSURMUldJTg==';

const KERNEL32_IMPORTS = [
  'GetModuleFileNameA',
  'GetTempPathA',
  'CreateFileA',
  'GetFileSize',
  'SetFilePointer',
  'ReadFile',
  'WriteFile',
  'CloseHandle',
  'VirtualAlloc',
  'CreateProcessA',
  'WaitForSingleObject',
  'GetExitCodeProcess',
  'DeleteFileA',
  'ExitProcess',
] as const;

function alignUp(val: number, alignment: number): number {
  return Math.ceil(val / alignment) * alignment;
}

function buildRdataSection(baseRva: number): {
  rdataRaw: Buffer;
  iatSize: number;
  importDirRva: number;
} {
  // Layout inside .rdata (starting at RVA 0x2000):
  // [0x00 .. 0x77]: IAT (14 QWORDs + 1 null QWORD = 120 bytes)
  // [0x78 .. 0x9F]: Import Directory (2 * 20 = 40 bytes)
  // [0xA0 .. 0x117]: INT (14 QWORDs + 1 null QWORD = 120 bytes)
  // [0x118 .. ...]: "KERNEL32.dll\0" + 2-byte aligned IMAGE_IMPORT_BY_NAME entries
  const tableBytes = (KERNEL32_IMPORTS.length + 1) * 8; // 120 bytes
  const importDirOffset = tableBytes; // 0x78
  const importDirSize = 40;
  const intOffset = importDirOffset + importDirSize; // 0xA0
  const stringsOffset = intOffset + tableBytes; // 0x118

  const chunks: Buffer[] = [];
  const dllName = Buffer.from('KERNEL32.dll\0', 'ascii');
  const dllNameRva = baseRva + stringsOffset;
  chunks.push(dllName);

  let cursor = stringsOffset + dllName.length;
  if (cursor % 2 !== 0) {
    chunks.push(Buffer.from([0]));
    cursor++;
  }

  const hintNameRvas: number[] = [];
  for (const fnName of KERNEL32_IMPORTS) {
    hintNameRvas.push(baseRva + cursor);
    const fnBytes = Buffer.from(`${fnName}\0`, 'ascii');
    const rec = Buffer.alloc(2 + fnBytes.length + ((2 + fnBytes.length) % 2));
    rec.writeUInt16LE(0, 0); // Hint = 0
    fnBytes.copy(rec, 2);
    chunks.push(rec);
    cursor += rec.length;
  }

  const rdata = Buffer.alloc(cursor, 0);

  // Fill IAT and INT with identical Hint/Name RVAs (64-bit QWORDs, high 32 bits = 0)
  for (let i = 0; i < hintNameRvas.length; i++) {
    rdata.writeUInt32LE(hintNameRvas[i] >>> 0, i * 8);
    rdata.writeUInt32LE(0, i * 8 + 4);
    rdata.writeUInt32LE(hintNameRvas[i] >>> 0, intOffset + i * 8);
    rdata.writeUInt32LE(0, intOffset + i * 8 + 4);
  }

  // IMAGE_IMPORT_DESCRIPTOR[0]
  rdata.writeUInt32LE(baseRva + intOffset, importDirOffset + 0); // OriginalFirstThunk (INT)
  rdata.writeUInt32LE(0, importDirOffset + 4); // TimeDateStamp
  rdata.writeUInt32LE(0, importDirOffset + 8); // ForwarderChain
  rdata.writeUInt32LE(dllNameRva, importDirOffset + 12); // Name
  rdata.writeUInt32LE(baseRva, importDirOffset + 16); // FirstThunk (IAT)

  Buffer.concat(chunks).copy(rdata, stringsOffset);

  return {
    rdataRaw: rdata,
    iatSize: tableBytes,
    importDirRva: baseRva + importDirOffset,
  };
}

export function createWindowsExeBuffer(launchPs1Script: string): Buffer {
  const textCode = Buffer.from(WIN64_STUB_B64, 'base64');
  const fileAlign = 0x200;
  const sectAlign = 0x1000;
  const headerSize = 0x200;

  const textRva = 0x1000;
  const textRawSize = alignUp(textCode.length, fileAlign);
  const textFileOffset = headerSize;

  const rdataRva = 0x2000;
  const { rdataRaw, iatSize, importDirRva } = buildRdataSection(rdataRva);
  const rdataRawSize = alignUp(rdataRaw.length, fileAlign);
  const rdataFileOffset = textFileOffset + textRawSize;

  const imageSize =
    rdataRva + alignUp(Math.max(1, rdataRaw.length), sectAlign);

  const peHeader = Buffer.alloc(headerSize, 0);

  // 1. DOS Header (64 bytes)
  peHeader.write('MZ', 0x00, 'ascii');
  peHeader.writeUInt16LE(0x0090, 0x02);
  peHeader.writeUInt16LE(0x0003, 0x04);
  peHeader.writeUInt16LE(0x0004, 0x08);
  peHeader.writeUInt16LE(0xffff, 0x0c);
  peHeader.writeUInt16LE(0x00b8, 0x10);
  peHeader.writeUInt16LE(0x0040, 0x18);
  peHeader.writeUInt32LE(0x0080, 0x3c); // e_lfanew -> 0x80

  // Minimal 16-bit DOS stub at 0x40
  const dosMsg = 'This program cannot be run in DOS mode.\r\r\n$';
  peHeader.write(dosMsg, 0x4e, 'ascii');

  // 2. PE Signature at 0x80
  peHeader.write('PE\0\0', 0x80, 'ascii');

  // 3. COFF File Header at 0x84 (20 bytes)
  const coff = 0x84;
  peHeader.writeUInt16LE(0x8664, coff + 0); // IMAGE_FILE_MACHINE_AMD64
  peHeader.writeUInt16LE(2, coff + 2); // NumberOfSections
  peHeader.writeUInt32LE(Math.floor(Date.now() / 1000), coff + 4);
  peHeader.writeUInt32LE(0, coff + 8);
  peHeader.writeUInt32LE(0, coff + 12);
  peHeader.writeUInt16LE(0x00f0, coff + 16); // SizeOfOptionalHeader (240 for PE32+)
  peHeader.writeUInt16LE(0x0023, coff + 18); // RELOCS_STRIPPED | EXECUTABLE_IMAGE | LARGE_ADDRESS_AWARE

  // 4. Optional Header (PE32+) at 0x98 (240 bytes)
  const opt = 0x98;
  peHeader.writeUInt16LE(0x020b, opt + 0); // PE32+ Magic
  peHeader.writeUInt8(14, opt + 2); // MajorLinkerVersion
  peHeader.writeUInt8(0, opt + 3);
  peHeader.writeUInt32LE(textRawSize, opt + 4); // SizeOfCode
  peHeader.writeUInt32LE(rdataRawSize, opt + 8); // SizeOfInitializedData
  peHeader.writeUInt32LE(0, opt + 12);
  peHeader.writeUInt32LE(textRva, opt + 16); // AddressOfEntryPoint
  peHeader.writeUInt32LE(textRva, opt + 20); // BaseOfCode
  peHeader.writeUInt32LE(0x40000000, opt + 24); // ImageBase low 32 (0x0000000140000000)
  peHeader.writeUInt32LE(0x00000001, opt + 28); // ImageBase high 32
  peHeader.writeUInt32LE(sectAlign, opt + 32);
  peHeader.writeUInt32LE(fileAlign, opt + 36);
  peHeader.writeUInt16LE(6, opt + 40); // MajorOperatingSystemVersion
  peHeader.writeUInt16LE(0, opt + 42);
  peHeader.writeUInt16LE(1, opt + 44); // MajorImageVersion
  peHeader.writeUInt16LE(2, opt + 46);
  peHeader.writeUInt16LE(6, opt + 48); // MajorSubsystemVersion
  peHeader.writeUInt16LE(0, opt + 50);
  peHeader.writeUInt32LE(0, opt + 52);
  peHeader.writeUInt32LE(imageSize, opt + 56); // SizeOfImage
  peHeader.writeUInt32LE(headerSize, opt + 60); // SizeOfHeaders
  peHeader.writeUInt32LE(0, opt + 64); // CheckSum
  peHeader.writeUInt16LE(3, opt + 68); // IMAGE_SUBSYSTEM_WINDOWS_CUI
  peHeader.writeUInt16LE(0x0100, opt + 70); // IMAGE_DLLCHARACTERISTICS_NX_COMPAT
  peHeader.writeUInt32LE(0x00100000, opt + 72); // SizeOfStackReserve (64-bit)
  peHeader.writeUInt32LE(0, opt + 76);
  peHeader.writeUInt32LE(0x00001000, opt + 80); // SizeOfStackCommit
  peHeader.writeUInt32LE(0, opt + 84);
  peHeader.writeUInt32LE(0x00100000, opt + 88); // SizeOfHeapReserve
  peHeader.writeUInt32LE(0, opt + 92);
  peHeader.writeUInt32LE(0x00001000, opt + 96); // SizeOfHeapCommit
  peHeader.writeUInt32LE(0, opt + 100);
  peHeader.writeUInt32LE(0, opt + 104);
  peHeader.writeUInt32LE(16, opt + 108); // NumberOfRvaAndSizes

  // Data Directory [1]: Import Table
  peHeader.writeUInt32LE(importDirRva, opt + 112 + 1 * 8);
  peHeader.writeUInt32LE(40, opt + 112 + 1 * 8 + 4);

  // Data Directory [12]: IAT
  peHeader.writeUInt32LE(rdataRva, opt + 112 + 12 * 8);
  peHeader.writeUInt32LE(iatSize, opt + 112 + 12 * 8 + 4);

  // 5. Section Headers at 0x188 (2 * 40 bytes)
  const sec0 = 0x188;
  peHeader.write('.text\0\0\0', sec0 + 0, 'ascii');
  peHeader.writeUInt32LE(textCode.length, sec0 + 8);
  peHeader.writeUInt32LE(textRva, sec0 + 12);
  peHeader.writeUInt32LE(textRawSize, sec0 + 16);
  peHeader.writeUInt32LE(textFileOffset, sec0 + 20);
  peHeader.writeUInt32LE(0x60000020, sec0 + 36); // CODE | EXECUTE | READ

  const sec1 = sec0 + 40;
  peHeader.write('.rdata\0\0', sec1 + 0, 'ascii');
  peHeader.writeUInt32LE(rdataRaw.length, sec1 + 8);
  peHeader.writeUInt32LE(rdataRva, sec1 + 12);
  peHeader.writeUInt32LE(rdataRawSize, sec1 + 16);
  peHeader.writeUInt32LE(rdataFileOffset, sec1 + 20);
  peHeader.writeUInt32LE(0x40000040, sec1 + 36); // INITIALIZED_DATA | READ

  const textPadded = Buffer.alloc(textRawSize, 0);
  textCode.copy(textPadded, 0);

  const rdataPadded = Buffer.alloc(rdataRawSize, 0);
  rdataRaw.copy(rdataPadded, 0);

  const peImage = Buffer.concat([peHeader, textPadded, rdataPadded]);
  const payload = Buffer.from(launchPs1Script, 'utf8');

  const footer = Buffer.alloc(16, 0);
  footer.writeUInt32LE(peImage.length >>> 0, 0);
  footer.writeUInt32LE(0, 4);
  footer.write('LIDLRWIN', 8, 'ascii');

  return Buffer.concat([peImage, payload, footer]);
}
