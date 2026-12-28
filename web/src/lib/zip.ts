export interface ZipEntry {
  name: string;
  content: string | Uint8Array;
}

const encoder = new TextEncoder();
let crcTable: Uint32Array | null = null;

function getCrcTable(): Uint32Array {
  if (crcTable) return crcTable;
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[index] = value >>> 0;
  }
  crcTable = table;
  return table;
}

export function crc32(data: Uint8Array): number {
  const table = getCrcTable();
  let crc = 0xffffffff;
  for (const byte of data) {
    crc = table[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function dosDateTime(date: Date): { time: number; date: number } {
  const year = Math.max(1980, date.getFullYear());
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const seconds = date.getSeconds();
  const time = (hours << 11) | (minutes << 5) | Math.floor(seconds / 2);
  const dateValue = ((year - 1980) << 9) | (month << 5) | day;
  return { time, date: dateValue };
}

/**
 * Builds a valid STORE-method ZIP archive (UTF-8 filenames, no compression)
 * without external dependencies.
 */
export function createZip(
  entries: readonly ZipEntry[],
  date = new Date(),
): Uint8Array {
  const { time, date: dosDate } = dosDateTime(date);
  const prepared = entries.map((entry) => {
    const nameBytes = encoder.encode(entry.name);
    const data =
      typeof entry.content === 'string'
        ? encoder.encode(entry.content)
        : entry.content;
    return {
      nameBytes,
      data,
      crc: crc32(data),
      localOffset: 0,
    };
  });

  const localSize = prepared.reduce(
    (total, entry) => total + 30 + entry.nameBytes.length + entry.data.length,
    0,
  );
  const centralSize = prepared.reduce(
    (total, entry) => total + 46 + entry.nameBytes.length,
    0,
  );
  const totalSize = localSize + centralSize + 22;
  const bytes = new Uint8Array(totalSize);
  const view = new DataView(bytes.buffer);
  let offset = 0;

  const writeU16 = (value: number) => {
    view.setUint16(offset, value, true);
    offset += 2;
  };
  const writeU32 = (value: number) => {
    view.setUint32(offset, value, true);
    offset += 4;
  };

  for (const entry of prepared) {
    entry.localOffset = offset;
    writeU32(0x04034b50);
    writeU16(20);
    writeU16(0x0800);
    writeU16(0);
    writeU16(time);
    writeU16(dosDate);
    writeU32(entry.crc);
    writeU32(entry.data.length);
    writeU32(entry.data.length);
    writeU16(entry.nameBytes.length);
    writeU16(0);
    bytes.set(entry.nameBytes, offset);
    offset += entry.nameBytes.length;
    bytes.set(entry.data, offset);
    offset += entry.data.length;
  }

  const centralOffset = offset;
  for (const entry of prepared) {
    writeU32(0x02014b50);
    writeU16(20);
    writeU16(20);
    writeU16(0x0800);
    writeU16(0);
    writeU16(time);
    writeU16(dosDate);
    writeU32(entry.crc);
    writeU32(entry.data.length);
    writeU32(entry.data.length);
    writeU16(entry.nameBytes.length);
    writeU16(0);
    writeU16(0);
    writeU16(0);
    writeU16(0);
    writeU32(0);
    writeU32(entry.localOffset);
    bytes.set(entry.nameBytes, offset);
    offset += entry.nameBytes.length;
  }

  const centralDirectorySize = offset - centralOffset;
  writeU32(0x06054b50);
  writeU16(0);
  writeU16(0);
  writeU16(prepared.length);
  writeU16(prepared.length);
  writeU32(centralDirectorySize);
  writeU32(centralOffset);
  writeU16(0);
  return bytes;
}
