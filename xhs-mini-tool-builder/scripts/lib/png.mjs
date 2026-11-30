// png.mjs — 纯 JS PNG 编码 / 图片尺寸解析 / 简单矢量绘制，零第三方依赖。
import { deflateSync } from 'node:zlib';
import { crc32 } from './crc32.mjs';

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** @param {string} type @param {Buffer} data */
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'latin1');
  const sum = Buffer.alloc(4);
  sum.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, sum]);
}

/**
 * 编码 8 位 RGBA PNG（无隔行）。
 * @param {number} width
 * @param {number} height
 * @param {Uint8Array} rgba 长度 width*height*4
 * @returns {Buffer}
 */
export function encodePng(width, height, rgba) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new Error('PNG 尺寸非法');
  }
  if (rgba.length !== width * height * 4) throw new Error('PNG 像素缓冲长度与尺寸不匹配');
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter: none
    Buffer.from(rgba.buffer, rgba.byteOffset + y * stride, stride).copy(raw, y * (stride + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    PNG_SIG,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * 读取图片尺寸（PNG / JPEG / GIF），失败返回 null。
 * @param {Buffer} buf
 * @returns {{format: 'png'|'jpeg'|'gif', width: number, height: number, bytes: number}|null}
 */
export function readImageInfo(buf) {
  if (!Buffer.isBuffer(buf)) buf = Buffer.from(buf);
  if (buf.length >= 24 && buf.subarray(0, 8).equals(PNG_SIG) && buf.toString('latin1', 12, 16) === 'IHDR') {
    return { format: 'png', width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), bytes: buf.length };
  }
  if (buf.length >= 10 && buf.toString('latin1', 0, 3) === 'GIF') {
    return { format: 'gif', width: buf.readUInt16LE(6), height: buf.readUInt16LE(8), bytes: buf.length };
  }
  if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) {
        i++;
        continue;
      }
      const marker = buf[i + 1];
      if (marker === 0x01 || marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7)) {
        i += 2;
        continue;
      }
      if (marker === 0xda || marker === 0xd9) break; // 进入扫描数据
      const len = buf.readUInt16BE(i + 2);
      const isSof = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
      if (isSof) {
        return { format: 'jpeg', width: buf.readUInt16BE(i + 7), height: buf.readUInt16BE(i + 5), bytes: buf.length };
      }
      i += 2 + len;
    }
    return null;
  }
  return null;
}

/**
 * 解析 #RGB / #RRGGBB / #RRGGBBAA。
 * @param {string} input
 * @returns {[number, number, number, number]} rgba 0-255
 */
export function parseColor(input) {
  const s = String(input || '').trim();
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(s);
  if (!m) throw new Error(`颜色格式应形如 #FF2442，收到: ${input}`);
  let hex = m[1];
  if (hex.length === 3) hex = hex.split('').map((c) => c + c).join('');
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) : 255;
  return [r, g, b, a];
}

/** @param {number} width @param {number} height */
export function createCanvas(width, height) {
  return { width, height, data: new Uint8Array(width * height * 4) };
}

function blendPixel(data, idx, r, g, b, a) {
  if (a <= 0) return;
  if (a >= 1) {
    data[idx] = r;
    data[idx + 1] = g;
    data[idx + 2] = b;
    data[idx + 3] = 255;
    return;
  }
  const da = data[idx + 3] / 255;
  const oa = a + da * (1 - a);
  if (oa <= 0) return;
  data[idx] = Math.round((r * a + data[idx] * da * (1 - a)) / oa);
  data[idx + 1] = Math.round((g * a + data[idx + 1] * da * (1 - a)) / oa);
  data[idx + 2] = Math.round((b * a + data[idx + 2] * da * (1 - a)) / oa);
  data[idx + 3] = Math.round(oa * 255);
}

/**
 * 填充圆角矩形（可旋转），带 1px 抗锯齿（SDF 覆盖率）。
 * @param {{width:number,height:number,data:Uint8Array}} canvas
 * @param {{cx:number,cy:number,w:number,h:number,r?:number,angle?:number,color:string|[number,number,number,number],alpha?:number}} shape
 */
export function fillRoundedRect(canvas, shape) {
  const { cx, cy, w, h } = shape;
  const radius = Math.max(0, Math.min(shape.r ?? 0, Math.min(w, h) / 2));
  const angle = shape.angle ?? 0;
  const alpha = shape.alpha ?? 1;
  const rgba = Array.isArray(shape.color) ? shape.color : parseColor(shape.color);
  const [r, g, b, ca] = rgba;
  const a = (ca / 255) * alpha;
  const cos = Math.cos(-angle);
  const sin = Math.sin(-angle);
  const hw = w / 2;
  const hh = h / 2;
  const reach = Math.hypot(hw, hh) + 2;
  const x0 = Math.max(0, Math.floor(cx - reach));
  const x1 = Math.min(canvas.width, Math.ceil(cx + reach));
  const y0 = Math.max(0, Math.floor(cy - reach));
  const y1 = Math.min(canvas.height, Math.ceil(cy + reach));
  const data = canvas.data;

  for (let y = y0; y < y1; y++) {
    const dy = y + 0.5 - cy;
    for (let x = x0; x < x1; x++) {
      const dx = x + 0.5 - cx;
      const rx = dx * cos - dy * sin;
      const ry = dx * sin + dy * cos;
      const qx = Math.abs(rx) - (hw - radius);
      const qy = Math.abs(ry) - (hh - radius);
      const ox = Math.max(qx, 0);
      const oy = Math.max(qy, 0);
      const dist = Math.sqrt(ox * ox + oy * oy) + Math.min(Math.max(qx, qy), 0) - radius;
      const cov = Math.min(1, Math.max(0, 0.5 - dist));
      if (cov > 0) blendPixel(data, (y * canvas.width + x) * 4, r, g, b, a * cov);
    }
  }
  return canvas;
}

/**
 * 生成小工具图标：圆角底色 + 白色几何标记。1024 尺寸可直接作为提审图标。
 * @param {{size?: number, color?: string}} [opts]
 */
export function renderIcon(opts = {}) {
  const size = opts.size ?? 1024;
  const canvas = createCanvas(size, size);
  const S = size;
  fillRoundedRect(canvas, { cx: S / 2, cy: S / 2, w: S, h: S, r: 0.2 * S, color: opts.color ?? '#FF2442' });
  // 白色方框
  fillRoundedRect(canvas, { cx: S / 2, cy: S / 2, w: 0.62 * S, h: 0.62 * S, r: 0.16 * S, color: '#FFFFFF' });
  // 内部底色
  fillRoundedRect(canvas, { cx: S / 2, cy: S / 2, w: 0.44 * S, h: 0.44 * S, r: 0.1 * S, color: opts.color ?? '#FF2442' });
  // 斜杆（工具柄）
  fillRoundedRect(canvas, {
    cx: S / 2,
    cy: S / 2,
    w: 0.3 * S,
    h: 0.072 * S,
    r: 0.036 * S,
    angle: -Math.PI / 4,
    color: '#FFFFFF',
  });
  // 高光小方块
  fillRoundedRect(canvas, {
    cx: 0.635 * S,
    cy: 0.365 * S,
    w: 0.075 * S,
    h: 0.075 * S,
    r: 0.018 * S,
    angle: Math.PI / 4,
    color: '#FFFFFF',
  });
  return canvas;
}

/**
 * 生成 3:4 提审封面草图（仅用于自检 / 占位，正式提交应使用真实界面截图）。
 * @param {{width?: number, height?: number, color?: string}} [opts]
 */
export function renderCover(opts = {}) {
  const width = opts.width ?? 780;
  const height = opts.height ?? 1040;
  const color = opts.color ?? '#FF2442';
  const canvas = createCanvas(width, height);
  const S = width;
  fillRoundedRect(canvas, { cx: width / 2, cy: height / 2, w: width, h: height, r: 0, color: '#F2F3F5' });
  // 顶部品牌条
  fillRoundedRect(canvas, { cx: width / 2, cy: 0.09 * height, w: 0.88 * S, h: 0.09 * height, r: 0.035 * S, color });
  fillRoundedRect(canvas, { cx: 0.22 * width, cy: 0.09 * height, w: 0.22 * S, h: 0.028 * height, r: 0.014 * S, color: '#FFFFFF' });
  // 主卡片
  fillRoundedRect(canvas, { cx: width / 2, cy: 0.44 * height, w: 0.88 * S, h: 0.46 * height, r: 0.04 * S, color: '#FFFFFF' });
  fillRoundedRect(canvas, { cx: 0.26 * width, cy: 0.31 * height, w: 0.14 * S, h: 0.14 * S, r: 0.03 * S, color });
  fillRoundedRect(canvas, { cx: 0.52 * width, cy: 0.28 * height, w: 0.4 * S, h: 0.028 * height, r: 0.014 * S, color: '#D8DADF' });
  fillRoundedRect(canvas, { cx: 0.52 * width, cy: 0.33 * height, w: 0.3 * S, h: 0.022 * height, r: 0.011 * S, color: '#E4E6EA' });
  for (let i = 0; i < 3; i++) {
    const y = (0.42 + i * 0.1) * height;
    fillRoundedRect(canvas, { cx: width / 2, cy: y, w: 0.76 * S, h: 0.06 * height, r: 0.02 * S, color: '#F5F6F8' });
    fillRoundedRect(canvas, { cx: 0.26 * width, cy: y, w: 0.06 * S, h: 0.06 * height, r: 0.015 * S, color: i === 0 ? color : '#E9EBEF' });
  }
  // 底部按钮
  fillRoundedRect(canvas, { cx: width / 2, cy: 0.8 * height, w: 0.6 * S, h: 0.07 * height, r: 0.035 * S, color });
  return canvas;
}
