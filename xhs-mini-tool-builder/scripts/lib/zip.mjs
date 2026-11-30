// zip.mjs — 纯 JS ZIP 写入器 / 读取器（deflateRaw + CRC32），零第三方依赖。
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { crc32 } from './crc32.mjs';

const LOCAL_SIG = 0x04034b50;
const CENTRAL_SIG = 0x02014b50;
const EOCD_SIG = 0x06054b50;
const UTF8_FLAG = 0x0800;
const FIXED_MTIME = new Date('2026-01-01T00:00:00Z');

/** @param {Date} d */
function dosDateTime(d) {
  const year = Math.min(2107, Math.max(1980, d.getUTCFullYear()));
  const time =
    ((d.getUTCHours() & 0x1f) << 11) |
    ((d.getUTCMinutes() & 0x3f) << 5) |
    (Math.floor(d.getUTCSeconds() / 2) & 0x1f);
  const date = (((year - 1980) & 0x7f) << 9) | (((d.getUTCMonth() + 1) & 0x0f) << 5) | (d.getUTCDate() & 0x1f);
  return { time, date };
}

/**
 * 规范化 ZIP 内路径：posix、无前导 /、无 ..、无反斜杠。
 * @param {string} name
 */
export function normalizeZipName(name) {
  const p = String(name).replace(/\\/g, '/').replace(/^\/+/, '');
  const parts = p.split('/').filter((s) => s !== '' && s !== '.');
  if (parts.some((s) => s === '..')) throw new Error(`非法 ZIP 路径: ${name}`);
  if (parts.length === 0) throw new Error('ZIP 条目路径不能为空');
  return parts.join('/');
}

/**
 * 生成 ZIP 缓冲。
 * @param {Array<{name: string, data: Buffer|Uint8Array, mtime?: Date}>} entries
 * @param {{mtime?: Date, level?: number}} [options]
 * @returns {Buffer}
 */
export function createZip(entries, options = {}) {
  const level = options.level ?? 9;
  const defMtime = options.mtime ?? FIXED_MTIME;
  const local = [];
  const central = [];
  let offset = 0;

  const sorted = [...entries].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

  for (const entry of sorted) {
    const name = normalizeZipName(entry.name);
    const nameBuf = Buffer.from(name, 'utf8');
    const data = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data);
    const sum = crc32(data);
    const { time, date } = dosDateTime(entry.mtime ?? defMtime);

    let method = 8;
    let payload = deflateRawSync(data, { level });
    if (payload.length >= data.length) {
      method = 0;
      payload = data;
    }

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(LOCAL_SIG, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(UTF8_FLAG, 6);
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(time, 10);
    localHeader.writeUInt16LE(date, 12);
    localHeader.writeUInt32LE(sum, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(data.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    local.push(localHeader, nameBuf, payload);

    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(CENTRAL_SIG, 0);
    cd.writeUInt16LE(20, 4); // version made by
    cd.writeUInt16LE(20, 6); // version needed
    cd.writeUInt16LE(UTF8_FLAG, 8);
    cd.writeUInt16LE(method, 10);
    cd.writeUInt16LE(time, 12);
    cd.writeUInt16LE(date, 14);
    cd.writeUInt32LE(sum, 16);
    cd.writeUInt32LE(payload.length, 20);
    cd.writeUInt32LE(data.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt16LE(0, 30); // extra
    cd.writeUInt16LE(0, 32); // comment
    cd.writeUInt16LE(0, 34); // disk
    cd.writeUInt16LE(0, 36); // internal attr
    cd.writeUInt32LE(0, 38); // external attr
    cd.writeUInt32LE(offset, 42);
    central.push(cd, nameBuf);

    offset += localHeader.length + nameBuf.length + payload.length;
  }

  const centralBuf = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(EOCD_SIG, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(sorted.length, 8);
  eocd.writeUInt16LE(sorted.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...local, centralBuf, eocd]);
}

/** @param {Buffer} buf */
function findEocd(buf) {
  const min = Math.max(0, buf.length - 22 - 0xffff);
  for (let i = buf.length - 22; i >= min; i--) {
    if (buf.readUInt32LE(i) === EOCD_SIG && i + 22 + buf.readUInt16LE(i + 20) === buf.length) return i;
  }
  throw new Error('不是有效的 ZIP：找不到中央目录结尾记录');
}

/**
 * 读取 ZIP 内容（支持 store / deflate）。
 * @param {Buffer} buf
 * @param {{maxUncompressedBytes?: number}} [options]
 * @returns {{entries: Array<{name: string, method: number, crc: number, size: number, compressedSize: number, data: Buffer, externalAttributes: number}>, comment: string}}
 */
export function readZip(buf, options = {}) {
  if (!Buffer.isBuffer(buf)) buf = Buffer.from(buf);
  const eocd = findEocd(buf);
  const count = buf.readUInt16LE(eocd + 10);
  const centralStart = buf.readUInt32LE(eocd + 16);
  if (buf.readUInt16LE(eocd + 4) || buf.readUInt16LE(eocd + 6) || buf.readUInt16LE(eocd + 8) !== count) {
    throw new Error('不支持跨卷 ZIP');
  }
  if (centralStart + buf.readUInt32LE(eocd + 12) !== eocd) throw new Error('ZIP 中央目录边界无效');
  let pointer = centralStart;
  let uncompressedBytes = 0;
  const entries = [];
  for (let i = 0; i < count; i++) {
    if (pointer + 46 > eocd || buf.readUInt32LE(pointer) !== CENTRAL_SIG) throw new Error('ZIP 中央目录损坏');
    const flags = buf.readUInt16LE(pointer + 8);
    const method = buf.readUInt16LE(pointer + 10);
    const crc = buf.readUInt32LE(pointer + 16);
    const compressedSize = buf.readUInt32LE(pointer + 20);
    const size = buf.readUInt32LE(pointer + 24);
    const nameLen = buf.readUInt16LE(pointer + 28);
    const extraLen = buf.readUInt16LE(pointer + 30);
    const commentLen = buf.readUInt16LE(pointer + 32);
    const externalAttributes = buf.readUInt32LE(pointer + 38);
    const localOffset = buf.readUInt32LE(pointer + 42);
    if (flags & 1) throw new Error('不支持加密 ZIP 条目');
    if (pointer + 46 + nameLen + extraLen + commentLen > eocd) throw new Error('ZIP 条目中央目录越界');
    uncompressedBytes += size;
    if (uncompressedBytes > (options.maxUncompressedBytes ?? Infinity)) throw new Error('解压规模超过扫描器本地内存预算');
    const name = buf.toString('utf8', pointer + 46, pointer + 46 + nameLen);

    if (localOffset + 30 > centralStart || buf.readUInt32LE(localOffset) !== LOCAL_SIG) throw new Error('ZIP 条目头损坏');
    const localNameLen = buf.readUInt16LE(localOffset + 26);
    const localExtraLen = buf.readUInt16LE(localOffset + 28);
    const start = localOffset + 30 + localNameLen + localExtraLen;
    if (start + compressedSize > centralStart) throw new Error('ZIP 条目内容越界');
    if (name !== buf.toString('utf8', localOffset + 30, localOffset + 30 + localNameLen)) throw new Error('ZIP 条目名称不一致');
    const raw = buf.subarray(start, start + compressedSize);
    let data;
    if (method === 0 && compressedSize === size) data = Buffer.from(raw);
    else if (method === 8) data = inflateRawSync(raw, { maxOutputLength: Math.max(1, size) });
    else throw new Error(`不支持的 ZIP 压缩方法 ${method}: ${name}`);
    if (data.length !== size) throw new Error(`ZIP 条目长度不符: ${name}`);
    if (crc32(data) !== crc) throw new Error(`ZIP 条目 CRC 校验失败: ${name}`);

    entries.push({ name, method, crc, size, compressedSize, data, externalAttributes });
    pointer += 46 + nameLen + extraLen + commentLen;
  }
  if (pointer !== eocd) throw new Error('ZIP 中央目录条目数量不符');
  return { entries, comment: buf.toString('utf8', eocd + 22, eocd + 22 + buf.readUInt16LE(eocd + 20)) };
}

/** @param {Buffer} buf */
export function zipEntryNames(buf) {
  return readZip(buf).entries.map((e) => e.name);
}
