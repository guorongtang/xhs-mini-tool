// scan.mjs — 上传包扫描：结构、扩展名、HTML/CSS/JS 规则、引用与体积统计。
import { readdirSync, readFileSync, lstatSync, existsSync } from 'node:fs';
import { join, relative, sep, extname, posix } from 'node:path';
import { Script } from 'node:vm';
import { createZip, readZip } from './zip.mjs';
import { ALLOWED_EXTENSIONS, LIMITS, CODES, codeInfo, MIB } from './rules.mjs';

const TEXT_EXT = new Set(['.html', '.css', '.js', '.json']);
const NAMESPACE_ALLOWLIST = /^https?:\/\/www\.w3\.org\//i;
const BUILD_CONFIG = /^(?:vite|webpack|rollup|babel)\.config\./i;

/** @param {string} p */
export function toPosix(p) {
  return p.split(sep).join('/');
}

/**
 * 递归列出目录内所有文件（不跟随符号链接）。
 * @param {string} root
 * @returns {Array<{abs: string, rel: string, size: number, symlink: boolean}>}
 */
export function listFiles(root) {
  /** @type {Array<{abs:string,rel:string,size:number,symlink:boolean}>} */
  const out = [];
  const walk = (dir) => {
    const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const abs = join(dir, entry.name);
      const rel = toPosix(relative(root, abs));
      const st = lstatSync(abs);
      if (st.isSymbolicLink()) {
        out.push({ abs, rel, size: 0, symlink: true });
      } else if (st.isDirectory()) {
        walk(abs);
      } else if (st.isFile()) {
        out.push({ abs, rel, size: st.size, symlink: false });
      }
    }
  };
  walk(root);
  return out;
}

function lineAt(text, index) {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i++) if (text.charCodeAt(i) === 10) line++;
  return line;
}

function createSink() {
  const errors = [];
  const warnings = [];
  const seen = new Set();
  const push = (kind, code, file, opts = {}) => {
    const line = opts.line ?? null;
    const detail = opts.detail == null ? null : String(opts.detail);
    const key = `${kind}|${code}|${file}|${line}|${detail}`;
    if (seen.has(key)) return;
    seen.add(key);
    const info = codeInfo(code, kind);
    const item = { code, severity: info.severity, file, line, message: info.message };
    if (detail) item.detail = detail;
    (kind === 'error' ? errors : warnings).push(item);
  };
  return {
    errors,
    warnings,
    error(code, file, opts) {
      push('error', code, file, opts);
    },
    warn(code, file, opts) {
      push('warning', code, file, opts);
    },
  };
}

function eachMatch(text, re, onMatch) {
  let m;
  re.lastIndex = 0;
  while ((m = re.exec(text)) !== null) {
    onMatch(m);
    if (m[0].length === 0) re.lastIndex++;
  }
}

function getAttr(attrs, name) {
  const re = new RegExp(`(?:^|\\s)${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const m = re.exec(attrs);
  if (!m) return null;
  return m[2] !== undefined ? m[2] : m[3] !== undefined ? m[3] : m[4];
}

function hasAttr(attrs, name) {
  return new RegExp(`(?:^|\\s)${name}(?:\\s*=|\\s|$)`, 'i').test(attrs);
}

/** 去掉 JS 的注释、字符串内容（保留位置与换行），避免误报语法特征。 */
export function stripJsLiterals(src) {
  const out = src.split('');
  let i = 0;
  const n = src.length;
  const blank = (idx) => {
    if (out[idx] !== '\n' && out[idx] !== '\r') out[idx] = ' ';
  };
  while (i < n) {
    const c = src[i];
    const d = src[i + 1];
    if (c === '/' && d === '/') {
      while (i < n && src[i] !== '\n') {
        blank(i);
        i++;
      }
      continue;
    }
    if (c === '/' && d === '*') {
      blank(i);
      blank(i + 1);
      i += 2;
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) {
        blank(i);
        i++;
      }
      if (i < n) {
        blank(i);
        blank(i + 1);
        i += 2;
      }
      continue;
    }
    if (c === '"' || c === "'" || c === '`') {
      const quote = c;
      blank(i);
      i++;
      while (i < n) {
        if (src[i] === '\\') {
          blank(i);
          i++;
          if (i < n) {
            blank(i);
            i++;
          }
          continue;
        }
        if (src[i] === quote) {
          blank(i);
          i++;
          break;
        }
        if (src[i] === '\n' && quote !== '`') break;
        blank(i);
        i++;
      }
      continue;
    }
    i++;
  }
  return out.join('');
}

function detectExternalUrls(file, text, sink) {
  eachMatch(text, /https?:\/\/[^\s'"<>`)]+/gi, (m) => {
    if (NAMESPACE_ALLOWLIST.test(m[0])) return;
    sink.error('EXTERNAL_URL', file, { line: lineAt(text, m.index) });
  });
}

const SECRET_PATTERNS = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/g, 'PRIVATE_KEY'],
  [/\bAKIA[0-9A-Z]{16}\b/g, 'SECRET_LIKE'],
  [/\bsk-[A-Za-z0-9]{20,}\b/g, 'SECRET_LIKE'],
  [/\bgh[pousr]_[A-Za-z0-9]{20,}\b/g, 'SECRET_LIKE'],
  [/\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g, 'SECRET_LIKE'],
  [/\bAIza[0-9A-Za-z\-_]{35}\b/g, 'SECRET_LIKE'],
  [
    /\b(?:api[_-]?key|secret[_-]?key|access[_-]?token|private[_-]?key|password)\b\s*[:=]\s*['"][A-Za-z0-9_\-/+]{16,}['"]/gi,
    'SECRET_LIKE',
  ],
];

function detectSecrets(file, text, sink) {
  for (const [re, code] of SECRET_PATTERNS) {
    eachMatch(text, re, (m) => sink.error(code, file, { line: lineAt(text, m.index) }));
  }
}

function detectBase64(file, text, sink) {
  eachMatch(text, /\bdata:[^,\s'"<>)]*;base64,([a-z0-9+/_=-]+)/gi, (m) => {
    const bytes = Math.floor(m[1].replace(/=+$/, '').length * 3 / 4);
    const line = lineAt(text, m.index);
    if (bytes > LIMITS.base64Bytes) sink.error('BASE64_TOO_LARGE', file, { line, detail: `${bytes} bytes` });
    else if (bytes > LIMITS.recommendedBase64Bytes) sink.warn('BASE64_ABOVE_RECOMMENDED', file, { line, detail: `${bytes} bytes` });
  });
}

function checkRef(file, value, ctx, allowedMemory = false) {
  if (!value) return;
  const v = String(value).trim();
  if (!v) return;
  if (/^#/.test(v)) return;
  if (allowedMemory && /^(data:|blob:)/i.test(v)) return;
  if (/^javascript:/i.test(v)) {
    ctx.sink.error('JAVASCRIPT_URI', file);
    return;
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(v) || v.startsWith('//')) {
    ctx.sink.error('EXTERNAL_URL', file);
    return;
  }
  let clean = v.split('#')[0].split('?')[0];
  if (!clean) return;
  try {
    clean = decodeURIComponent(clean);
  } catch {
    /* 保持原样 */
  }
  // 官方文档允许站点根内的 /assets/ 路径；其他同源根路径做兼容提示。
  if (clean.startsWith('/') && !clean.startsWith('/assets/')) {
    ctx.sink.warn('ABSOLUTE_PATH', file);
  }
  const path = clean.startsWith('/') ? posix.normalize(clean.slice(1)) : posix.normalize(posix.join(posix.dirname(file), clean));
  if (!ctx.files.has(path)) ctx.sink.error('MISSING_REF', file);
}

function scanCss(file, text, ctx) {
  eachMatch(text, /url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (m) => {
    checkRef(file, m[2], ctx, true);
  });
  if (/(^|[;{\s])gap\s*:/i.test(text) && /display\s*:\s*(inline-)?flex/i.test(text)) {
    ctx.sink.warn('CSS_FLEX_GAP', file);
  }
  if (/aspect-ratio\s*:/i.test(text)) ctx.sink.warn('CSS_ASPECT_RATIO', file);
  if (/:is\s*\(|:where\s*\(/i.test(text)) ctx.sink.warn('CSS_IS_SELECTOR', file);
  if (/clamp\s*\(/i.test(text)) ctx.sink.warn('CSS_CLAMP', file);
  if (/backdrop-filter\s*:/i.test(text)) ctx.sink.warn('CSS_BACKDROP_FILTER', file);
}

function scanHtml(file, text, ctx) {
  eachMatch(text, /<([a-zA-Z][\w:-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g, (m) => {
    const tag = m[1].toLowerCase();
    const attrs = m[2];
    const line = lineAt(text, m.index);
    const sink = ctx.sink;

    if (tag === 'iframe' || tag === 'object' || tag === 'embed' || tag === 'base') {
      sink.error('FORBIDDEN_TAG', file, { line, detail: `<${tag}>` });
    }
    if (tag === 'meta' && /http-equiv\s*=\s*(['"]?)refresh\1/i.test(attrs)) {
      sink.error('META_REFRESH', file, { line });
    }
    if (tag === 'meta' && (getAttr(attrs, 'http-equiv') || '').toLowerCase() === 'content-security-policy') {
      sink.error('META_CSP', file, { line });
    }
    if (tag === 'form' && hasAttr(attrs, 'action')) {
      sink.error('FORM_ACTION', file, { line });
    }
    if (tag === 'a') {
      if (hasAttr(attrs, 'download')) sink.error('DOWNLOAD_ATTR', file, { line });
      if ((getAttr(attrs, 'target') || '').toLowerCase() === '_blank') sink.error('TARGET_BLANK', file, { line });
    }

    eachMatch(attrs, /(?:^|\s)(on[a-z]{3,})\s*=/gi, (am) => {
      sink.error('INLINE_HANDLER', file, { line, detail: am[1] });
    });

    if (tag === 'script') {
      const src = getAttr(attrs, 'src');
      if (!src) {
        sink.error('INLINE_SCRIPT', file, { line, detail: getAttr(attrs, 'type') || 'no src' });
      } else {
        if ((getAttr(attrs, 'type') || '').toLowerCase() === 'module') sink.error('MODULE_SCRIPT', file, { line });
        if (/^\s*(data|blob):/i.test(src)) sink.error('INLINE_SCRIPT', file, { line, detail: 'data:/blob: 脚本' });
        else {
          checkRef(file, src, ctx);
          const clean = src.replace(/^\.\//, '').split('?')[0];
          if (clean.startsWith('assets/') || clean.startsWith('/assets/')) {
            sink.warn('ENTRY_ASSET_IN_DIR', file, { line });
          }
        }
      }
    }

    if (tag === 'link') {
      const href = getAttr(attrs, 'href');
      const rel = (getAttr(attrs, 'rel') || '').toLowerCase();
      if (href && /\b(stylesheet|icon|preload|manifest)\b/.test(rel)) {
        checkRef(file, href, ctx);
        const clean = href.replace(/^\.\//, '').split('?')[0];
        if (rel.includes('stylesheet') && (clean.startsWith('assets/') || clean.startsWith('/assets/'))) {
          sink.warn('ENTRY_ASSET_IN_DIR', file, { line });
        }
      }
    }

    if (['img', 'source', 'video', 'audio', 'use', 'image'].includes(tag)) {
      const src = getAttr(attrs, 'src') || getAttr(attrs, 'href') || getAttr(attrs, 'xlink:href');
      if (src) checkRef(file, src, ctx, tag === 'img' || tag === 'image');
      checkRef(file, getAttr(attrs, 'poster'), ctx, true);
    }
    if (tag === 'img' || tag === 'a' || tag === 'link' || tag === 'script') {
      const raw = getAttr(attrs, 'src') || getAttr(attrs, 'href');
      if (raw && /^\s*javascript:/i.test(raw)) sink.error('JAVASCRIPT_URI', file, { line });
      if (tag === 'a' && raw && /^(?:\s*\/\/|\s*[a-z][a-z\d+.-]*:)/i.test(raw)) checkRef(file, raw, ctx);
    }
    const styles = getAttr(attrs, 'style');
    if (styles) scanCss(file, styles, ctx);
  });

  eachMatch(text, /<style\b[^>]*>([\s\S]*?)<\/style>/gi, (m) => {
    scanCss(file, m[1], ctx);
  });

  eachMatch(text, /<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (m) => {
    if (getAttr(m[1], 'src')) return;
    if (!m[2].trim()) return;
    scanJs(file, m[2], ctx, lineAt(text, m.index) - 1);
  });
}

const BANNED_JS = [
  ['NETWORK_API', /\bfetch\s*\(/g],
  ['NETWORK_API', /\bXMLHttpRequest\b/g],
  ['NETWORK_API', /\bWebSocket\b/g],
  ['NETWORK_API', /\bEventSource\b/g],
  ['FORBIDDEN_API', /\bwindow\s*\.\s*open\s*\(/g],
  ['FORBIDDEN_API', /\bwindow\s*\.\s*prompt\s*\(/g],
  ['FORBIDDEN_API', /\bnavigator\s*\.\s*clipboard\b/g],
  ['FORBIDDEN_API', /\bnavigator\s*\.\s*geolocation\b/g],
  ['WORKER_FORBIDDEN', /\bserviceWorker\b/g],
  ['WORKER_FORBIDDEN', /\bSharedWorker\b/g],
  ['DYNAMIC_CODE', /\beval\s*\(/g],
  ['DYNAMIC_CODE', /\bnew\s+Function\s*\(/g],
  ['DYNAMIC_CODE', /(^|[^.\w$])Function\s*\(/g],
  ['DYNAMIC_CODE', /\bWebAssembly\b/g],
];

const MODERN_SYNTAX = [
  ['OPTIONAL_CHAINING', /\?\./g, '?.'],
  ['NULLISH_COALESCING', /\?\?(?!=)/g, '??'],
  ['LOGICAL_ASSIGN', /(?:\|\||&&|\?\?)=/g, '||=/&&=/??='],
  ['PRIVATE_FIELD', /\bthis\s*\.\s*#[A-Za-z_$][\w$]*/g, 'this.#x'],
  ['PRIVATE_FIELD', /^\s*#[A-Za-z_$][\w$]*\s*[=;(]/gm, '#x ='],
  ['OPTIONAL_CATCH', /\bcatch\s*\{/g, 'catch {'],
  ['FOR_AWAIT', /\bfor\s+await\b/g, 'for await'],
  ['PROMISE_ALLSETTLED', /\bPromise\s*\.\s*allSettled\b/g, 'Promise.allSettled'],
  ['GLOBAL_THIS', /\bglobalThis\b/g, 'globalThis'],
  ['BIGINT', /\bBigInt\b/g, 'BigInt'],
  ['BIGINT', /\b\d+n\b/g, '123n'],
  ['REPLACE_ALL', /\.\s*replaceAll\s*\(\s*/g, '.replaceAll('],
  ['OBJECT_FROM_ENTRIES', /\bObject\s*\.\s*fromEntries\b/g, 'Object.fromEntries'],
  ['ARRAY_FLAT', /\.\s*flat(?:Map)?\s*\(\s*/g, '.flat()'],
  ['STRING_MATCH_ALL', /\.\s*matchAll\s*\(\s*/g, '.matchAll()'],
  ['NUMERIC_SEPARATOR', /\b\d[\d_]*_\d[\d_]*\b/g, '1_000'],
];

function scanJs(file, text, ctx, lineOffset = 0) {
  const sink = ctx.sink;
  const code = stripJsLiterals(text);
  try {
    // 只解析，不执行；Chrome 61 的语法差异由下面的规则单独检查。
    new Script(text, { filename: file });
  } catch {
    sink.error('JS_PARSE', file);
  }

  for (const [codeId, re] of BANNED_JS) {
    eachMatch(code, re, (m) => {
      sink.error(codeId, file, { line: lineOffset + lineAt(code, m.index), detail: m[0].trim() });
    });
  }

  if (/\bimport\s*\(/.test(code)) {
    sink.error('DYNAMIC_IMPORT', file, { line: lineOffset + lineAt(code, code.search(/\bimport\s*\(/)) });
  }
  if (/\bimport\s*\.\s*meta\b/.test(code)) {
    sink.error('ESM_IMPORT', file, { detail: 'import.meta' });
  }
  if (/(^|\n)\s*import\s+[^\n(]/.test(code)) {
    sink.error('ESM_IMPORT', file, { line: lineOffset + lineAt(code, code.search(/(^|\n)\s*import\s+[^\n(]/)) });
  }
  if (/(^|\n)\s*export\s+(?:\{|\*|default\b|const\b|let\b|var\b|function\b|class\b|async\b)/.test(code)) {
    sink.error('ESM_EXPORT', file, { line: lineOffset + lineAt(code, code.search(/(^|\n)\s*export\s+/)) });
  }

  for (const [codeId, re, label] of MODERN_SYNTAX) {
    eachMatch(code, re, (m) => {
      sink.error(codeId, file, { line: lineOffset + lineAt(code, m.index), detail: label });
    });
  }

  if (/\b(localStorage|sessionStorage|indexedDB)\b|document\s*\.\s*cookie/.test(code)) {
    sink.warn('BROWSER_STORAGE', file);
  }

  const usesXhs = /\bwindow\s*\.\s*xhs\b/.test(text);
  const hasGuard =
    /typeof\s+window\s*\.\s*xhs|!\s*window\s*\.\s*xhs|window\s*\.\s*xhs\s*(?:&&|\|\||\?|[=!]==?)/.test(
      text,
    );
  if (usesXhs && !hasGuard) {
    const index = text.search(/\bwindow\s*\.\s*xhs\b/);
    sink.warn('XHS_UNGUARDED', file, { line: lineOffset + lineAt(text, index), detail: 'window.xhs' });
  }
}

export function charLength(s) {
  return Array.from(String(s)).length;
}

function scanEntries(entries, options, measuredZipBytes) {
  const sink = createSink();
  const dataFiles = new Set();
  const seenPaths = new Set();
  let bytes = 0;
  let textBytes = 0;
  const zipEntries = [];

  for (const file of entries) {
    if (file.symlink) {
      sink.error('SYMLINK_FORBIDDEN', file.rel);
      continue;
    }
    const rel = file.directory ? file.rel.slice(0, -1) : file.rel;
    const parts = rel.split('/');
    const base = parts.at(-1);
    if (/[\\\x00-\x1f\x7f:]/.test(rel) || parts.some((part) => !part || part.startsWith('.') || /^node_modules$/i.test(part)) || BUILD_CONFIG.test(base)) {
      sink.error('FORBIDDEN_PACKAGE_ENTRY', null);
      continue;
    }
    const key = rel.normalize('NFC').toLowerCase();
    if (seenPaths.has(key)) {
      sink.error('DUPLICATE_PACKAGE_ENTRY', rel);
      continue;
    }
    seenPaths.add(key);
    if (!file.directory) dataFiles.add(rel);
  }
  const ctx = { files: dataFiles, sink };
  for (const file of entries) {
    if (file.symlink || file.directory || !dataFiles.delete(file.rel)) continue;
    const ext = extname(file.rel).toLowerCase();
    const buf = file.data ?? readFileSync(file.abs);
    bytes += buf.length;
    if (buf.length === 0) sink.warn('EMPTY_FILE', file.rel);
    if (!ALLOWED_EXTENSIONS.includes(ext)) sink.error('ILLEGAL_EXT', file.rel, { detail: ext || '(无扩展名)' });
    zipEntries.push({ name: file.rel, data: buf });
  }
  // 用去重后的同一组文件核查相对引用，只允许引用确实入包的文件。
  ctx.files = new Set(zipEntries.map((entry) => entry.name));
  for (const {name, data} of zipEntries) {
    const ext = extname(name).toLowerCase();
    if (!TEXT_EXT.has(ext) && ext !== '.svg') continue;
    if (TEXT_EXT.has(ext)) {
      textBytes += data.length;
      if (data.length > LIMITS.recommendedTextFileBytes) sink.warn('TEXT_FILE_ABOVE_RECOMMENDED', name, { detail: `${data.length} bytes` });
    }
    const text = data.toString('utf8');
    detectSecrets(name, text, sink);
    detectExternalUrls(name, text, sink);
    detectBase64(name, text, sink);
    const file = {rel: name};
    if (ext === '.html') scanHtml(file.rel, text, ctx);
    else if (ext === '.svg') scanHtml(file.rel, text, ctx);
    else if (ext === '.css') scanCss(file.rel, text, ctx);
    else if (ext === '.js') scanJs(file.rel, text, ctx);
  }

  if (!ctx.files.has('index.html')) sink.error('ENTRY_MISSING', 'index.html');
  const htmlPaths = [...ctx.files].filter((name) => name.toLowerCase().endsWith('.html'));
  if (htmlPaths.length > 1) sink.error('ENTRY_MULTIPLE', null);
  if (!zipEntries.length) sink.warn('PACK_EMPTY', '.');

  let zip;
  let zipBytes = measuredZipBytes ?? 0;
  if (measuredZipBytes === undefined && !sink.errors.length) {
    try {
      zip = createZip(zipEntries);
      zipBytes = zip.length;
    } catch {
      sink.error('ZIP_BUILD_FAILED', null);
    }
  }
  if (zipBytes > LIMITS.zipBytes) {
    sink.error('ZIP_TOO_LARGE', null, { detail: `${zipBytes} bytes` });
  } else if (zipBytes > LIMITS.recommendedZipBytes) {
    sink.warn('ZIP_ABOVE_RECOMMENDED', null, { detail: `${zipBytes} bytes` });
  }
  if (textBytes > LIMITS.recommendedTextTotalBytes) {
    sink.warn('TEXT_TOTAL_ABOVE_RECOMMENDED', null, { detail: `${textBytes} bytes` });
  }

  if (options.name && charLength(options.name) > LIMITS.nameChars) {
    sink.error('NAME_TOO_LONG', null, {
      detail: `${charLength(options.name)} 字 > ${LIMITS.nameChars} 字`,
    });
  }
  if (options.intro && charLength(options.intro) > LIMITS.introChars) {
    sink.error('INTRO_TOO_LONG', null, {
      detail: `${charLength(options.intro)} 字 > ${LIMITS.introChars} 字`,
    });
  }

  const ok = sink.errors.length === 0;
  return { ok, errors: sink.errors, warnings: sink.warnings, stats: { files: zipEntries.length, bytes, textBytes, zipBytes }, ...(options.returnZip && zip ? { zip } : {}) };
}

function failedScan(code, zipBytes = 0, detail) {
  const sink = createSink();
  sink.error(code, null, { detail });
  return { ok: false, errors: sink.errors, warnings: [], stats: { files: 0, bytes: 0, textBytes: 0, zipBytes } };
}

export function scanTarget(root, options = {}) {
  if (!existsSync(root) || !lstatSync(root).isDirectory()) return failedScan('TARGET_MISSING');
  return scanEntries(listFiles(root), options);
}

/** 校验真实 ZIP，不解包到磁盘。128 MiB 是扫描器防误用的内存预算，不是平台限制。 */
export function scanZip(path, options = {}) {
  if (!existsSync(path) || !lstatSync(path).isFile()) return failedScan('TARGET_MISSING');
  const size = lstatSync(path).size;
  if (size > LIMITS.zipBytes) return failedScan('ZIP_TOO_LARGE', size, `${size} bytes`);
  let zip;
  try {
    zip = readZip(readFileSync(path), { maxUncompressedBytes: 128 * MIB });
  } catch (error) {
    const detail = error.message.includes('内存预算') ? '超过本地 ZIP 扫描内存预算，改用目录扫描和官方审计。' : undefined;
    return failedScan('ZIP_INVALID', size, detail);
  }
  return scanEntries(zip.entries.map((entry) => ({
    rel: entry.name,
    data: entry.data,
    directory: entry.name.endsWith('/'),
    symlink: ((entry.externalAttributes >>> 16) & 0xf000) === 0xa000,
  })), options, size);
}

export { CODES };
