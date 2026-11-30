// crc32.mjs — CRC-32 (IEEE 802.3, zip/png 变体)，零依赖。
const TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

/**
 * @param {Uint8Array|Buffer} buf
 * @param {number} [seed] 前一段的 CRC（用于分段计算）
 * @returns {number} 无符号 32 位 CRC
 */
export function crc32(buf, seed = 0) {
  let c = ~seed >>> 0;
  for (let i = 0; i < buf.length; i++) {
    c = TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return ~c >>> 0;
}

export default crc32;
