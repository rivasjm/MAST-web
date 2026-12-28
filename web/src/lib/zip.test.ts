import { describe, expect, it } from 'vitest';
import { crc32, createZip } from './zip';

describe('zip', () => {
  it('computes standard CRC-32 values', () => {
    expect(crc32(new TextEncoder().encode('hello'))).toBe(0x3610a686);
  });

  it('builds a valid store-method archive with local and central headers', () => {
    const zip = createZip(
      [
        { name: 'a.txt', content: 'hello' },
        { name: 'b.txt', content: 'world' },
      ],
      new Date(2026, 0, 2, 3, 4, 6),
    );
    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    expect(view.getUint32(0, true)).toBe(0x04034b50);
    expect(view.getUint32(14, true)).toBe(0x3610a686);
    expect(view.getUint32(18, true)).toBe(5);
    expect(view.getUint32(22, true)).toBe(5);

    const eocdOffset = zip.length - 22;
    expect(view.getUint32(eocdOffset, true)).toBe(0x06054b50);
    expect(view.getUint16(eocdOffset + 10, true)).toBe(2);
    const centralOffset = view.getUint32(eocdOffset + 16, true);
    expect(view.getUint32(centralOffset, true)).toBe(0x02014b50);

    const decoded = new TextDecoder().decode(zip);
    expect(decoded).toContain('a.txt');
    expect(decoded).toContain('hello');
    expect(decoded).toContain('b.txt');
    expect(decoded).toContain('world');
  });
});
