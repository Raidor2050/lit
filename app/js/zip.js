// Lit: a tiny, dependency-free ZIP reader.
// Reads the central directory and inflates entries with the browser's own
// DecompressionStream('deflate-raw'), so no zip library is needed.
'use strict';

const Zip = (() => {
  const dec = new TextDecoder('utf-8');

  function findEOCD(dv) {
    const min = Math.max(0, dv.byteLength - 65557);
    for (let i = dv.byteLength - 22; i >= min; i--) {
      if (dv.getUint32(i, true) === 0x06054b50) return i;
    }
    throw new Error('Not a ZIP/EPUB file');
  }

  async function open(buffer) {
    const buf = buffer instanceof ArrayBuffer ? buffer : await buffer.arrayBuffer();
    const dv = new DataView(buf);
    const u8 = new Uint8Array(buf);
    const eocd = findEOCD(dv);
    const count = dv.getUint16(eocd + 10, true);
    let p = dv.getUint32(eocd + 16, true);
    const entries = new Map();
    for (let i = 0; i < count; i++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      const method = dv.getUint16(p + 10, true);
      const csize = dv.getUint32(p + 20, true);
      const usize = dv.getUint32(p + 24, true);
      const nlen = dv.getUint16(p + 28, true);
      const xlen = dv.getUint16(p + 30, true);
      const clen = dv.getUint16(p + 32, true);
      const off = dv.getUint32(p + 42, true);
      const name = dec.decode(u8.subarray(p + 46, p + 46 + nlen));
      entries.set(name, { name, method, csize, usize, off });
      p += 46 + nlen + xlen + clen;
    }
    // case-insensitive lookup table (some EPUBs disagree about case)
    const lower = new Map([...entries.keys()].map(k => [k.toLowerCase(), k]));

    async function raw(name) {
      let e = entries.get(name) || entries.get(lower.get(String(name).toLowerCase()));
      if (!e) return null;
      const h = e.off;
      const nlen = dv.getUint16(h + 26, true), xlen = dv.getUint16(h + 28, true);
      const start = h + 30 + nlen + xlen;
      const data = u8.subarray(start, start + e.csize);
      if (e.method === 0) return data;
      if (e.method === 8) {
        const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
        return new Uint8Array(await new Response(stream).arrayBuffer());
      }
      throw new Error('Unsupported compression in ' + name);
    }

    return {
      entries,
      has: n => entries.has(n) || lower.has(String(n).toLowerCase()),
      bytes: raw,
      async text(n) { const b = await raw(n); return b ? dec.decode(b) : null; },
      async blob(n, type) { const b = await raw(n); return b ? new Blob([b], { type }) : null; },
      size: n => (entries.get(n) || entries.get(lower.get(String(n).toLowerCase())) || {}).usize || 0,
    };
  }

  // Minimal ZIP writer (stored entries) used to assemble the bundled sample EPUBs.
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = u => { let c = 0xffffffff; for (let i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  function build(files) { // files: [[name, string|Uint8Array], ...]  (put 'mimetype' first for EPUB)
    const enc = new TextEncoder(), parts = [], central = [];
    let off = 0;
    for (const [name, data] of files) {
      const n = enc.encode(name), d = typeof data === 'string' ? enc.encode(data) : data, crc = crc32(d);
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
      h.setUint16(10, 0, true); h.setUint16(12, 0x5b9e, true); h.setUint32(14, crc, true);
      h.setUint32(18, d.length, true); h.setUint32(22, d.length, true); h.setUint16(26, n.length, true); h.setUint16(28, 0, true);
      parts.push(new Uint8Array(h.buffer), n, d);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true);
      c.setUint16(10, 0, true); c.setUint16(12, 0, true); c.setUint16(14, 0x5b9e, true); c.setUint32(16, crc, true);
      c.setUint32(20, d.length, true); c.setUint32(24, d.length, true); c.setUint16(28, n.length, true); c.setUint32(42, off, true);
      central.push(new Uint8Array(c.buffer), n);
      off += 30 + n.length + d.length;
    }
    const csize = central.reduce((a, b) => a + b.length, 0);
    const e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
    e.setUint32(12, csize, true); e.setUint32(16, off, true);
    return new Blob([...parts, ...central, new Uint8Array(e.buffer)]).arrayBuffer();
  }

  return { open, build };
})();
