export type ZipEntry = { name: string; compressed: number; uncompressed: number };

const EOCD = 0x06054b50;
const CENTRAL = 0x02014b50;
const MAX_COMMENT = 65557;

export function readZipDirectory(tail: Uint8Array, fileSize: number): ZipEntry[] | null {
  const view = new DataView(tail.buffer, tail.byteOffset, tail.byteLength);
  const base = fileSize - tail.length;
  let eocd = -1;
  for (let i = tail.length - 22; i >= 0 && i >= tail.length - MAX_COMMENT; i--) {
    if (view.getUint32(i, true) === EOCD) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return null;
  const count = view.getUint16(eocd + 10, true);
  const size = view.getUint32(eocd + 12, true);
  const offset = view.getUint32(eocd + 16, true);
  if (count === 0xffff || size === 0xffffffff || offset === 0xffffffff) return null;
  let at = offset - base;
  if (at < 0 || at + size > tail.length) return null;
  const end = at + size;
  const decoder = new TextDecoder("utf-8");
  const entries: ZipEntry[] = [];
  for (let n = 0; n < count; n++) {
    if (at + 46 > end || view.getUint32(at, true) !== CENTRAL) return null;
    const compressed = view.getUint32(at + 20, true);
    const uncompressed = view.getUint32(at + 24, true);
    const nameLength = view.getUint16(at + 28, true);
    const extraLength = view.getUint16(at + 30, true);
    const commentLength = view.getUint16(at + 32, true);
    if (compressed === 0xffffffff || uncompressed === 0xffffffff) return null;
    const next = at + 46 + nameLength + extraLength + commentLength;
    if (next > end) return null;
    entries.push({ name: decoder.decode(tail.subarray(at + 46, at + 46 + nameLength)), compressed, uncompressed });
    at = next;
  }
  return entries;
}
