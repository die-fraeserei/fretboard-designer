import { describe, expect, it } from 'vitest';
import { crc32, createZip } from './zip';

const enc = new TextEncoder();

/** Reads the entries back via the central directory, as an unzip tool would. */
function readZip(zip: Uint8Array) {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const eocd = zip.length - 22;
  expect(view.getUint32(eocd, true)).toBe(0x06054b50);
  const count = view.getUint16(eocd + 10, true);
  const size = view.getUint32(eocd + 12, true);
  let p = view.getUint32(eocd + 16, true);
  expect(p + size).toBe(eocd);
  const dec = new TextDecoder();
  const out: { name: string; text: string; crcOk: boolean }[] = [];
  for (let i = 0; i < count; i++) {
    expect(view.getUint32(p, true)).toBe(0x02014b50);
    const crc = view.getUint32(p + 16, true);
    const length = view.getUint32(p + 20, true);
    const nameLength = view.getUint16(p + 28, true);
    const offset = view.getUint32(p + 42, true);
    const name = dec.decode(zip.subarray(p + 46, p + 46 + nameLength));
    expect(view.getUint32(offset, true)).toBe(0x04034b50);
    const start = offset + 30 + view.getUint16(offset + 26, true);
    const data = zip.subarray(start, start + length);
    out.push({ name, text: dec.decode(data), crcOk: crc32(data) === crc });
    p += 46 + nameLength;
  }
  return out;
}

describe('crc32', () => {
  it('matches known values', () => {
    expect(crc32(enc.encode(''))).toBe(0);
    expect(crc32(enc.encode('123456789'))).toBe(0xcbf43926);
    expect(crc32(enc.encode('The quick brown fox jumps over the lazy dog'))).toBe(0x414fa339);
  });
});

describe('createZip', () => {
  it('stores the entries so they can be read back', () => {
    const zip = createZip(
      [
        { name: '1-1-a.cnc', data: '%\nN10 G90\n%\n' },
        { name: 'ü.txt', data: enc.encode('äöü') },
      ],
      new Date(2026, 11, 22, 10, 30, 0),
    );
    expect(readZip(zip)).toEqual([
      { name: '1-1-a.cnc', text: '%\nN10 G90\n%\n', crcOk: true },
      { name: 'ü.txt', text: 'äöü', crcOk: true },
    ]);
  });

  it('writes an empty archive', () => {
    expect(readZip(createZip([]))).toEqual([]);
  });
});
