// rules.mjs — 规则常量与错误码表。所有数字口径都标注来源级别。
export const RULES_VERSION = '2026-11-30.1';
export const OFFICIAL_SKILL_BASELINE = '1.11.1';
export const MIB = 1024 * 1024;
export const KIB = 1024;

export const ALLOWED_EXTENSIONS = [
  '.html',
  '.css',
  '.js',
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.svg',
  '.woff',
  '.woff2',
  '.json',
];

/**
 * ZIP 和性能预算取自官方 Skill 1.11.1；名称、简介和物料取自当期上传页。
 * 上传页图标/封面未说明 MB 的字节换算，本地按十进制 MB 保守检查。
 */
export const LIMITS = {
  nameChars: 14,
  introChars: 14,
  iconBytes: 5_000_000,
  coverBytes: 10_000_000,
  zipBytes: 10 * MIB,
  recommendedZipBytes: 2 * MIB,
  recommendedTextFileBytes: 2 * MIB,
  recommendedTextTotalBytes: 5 * MIB,
  recommendedBase64Bytes: 100 * KIB,
  base64Bytes: MIB,
  iconRatio: '1:1',
  coverRatio: '3:4',
  source: 'official-skill-and-upload-page',
  note: 'ZIP 与性能预算来自官方 Skill 1.11.1，名称/简介及物料来自当期上传页。本地对物料采用十进制 MB 保守检查，提交前以当前上传页为准。',
};

/** 官方硬约束（可执行的部分）。 */
export const OFFICIAL = {
  entry: 'index.html',
  entryDir: 'root',
  allowedExtensions: ALLOWED_EXTENSIONS,
  noNetwork: true,
  noDynamicCode: true,
  esTarget: 'ES2017 / Chrome 61',
  officialValidation: 'not_run',
};

export const CODES = {
  // ---- 结构 / 入口 ----
  TARGET_MISSING: { severity: 'error', message: '校验目标目录不存在' },
  ENTRY_MISSING: { severity: 'error', message: '根目录缺少唯一入口 index.html' },
  ENTRY_MULTIPLE: { severity: 'error', message: '包内只允许一个 HTML 文件（根目录 index.html）' },
  ENTRY_ASSET_IN_DIR: { severity: 'warning', message: '入口 JS/CSS 位于 assets/，建议将首屏强依赖放主包以免延后加载' },
  MODULE_SCRIPT: { severity: 'error', message: '<script type="module"> 属于 ESM，容器按 Chrome 61 只接受 classic 脚本' },
  ILLEGAL_EXT: { severity: 'error', message: '上传包内存在不受支持的文件类型' },
  FORBIDDEN_PACKAGE_ENTRY: { severity: 'error', message: '上传包包含禁止的路径、隐藏文件或构建配置' },
  DUPLICATE_PACKAGE_ENTRY: { severity: 'error', message: 'ZIP 包内存在重复路径或大小写冲突' },
  SYMLINK_FORBIDDEN: { severity: 'error', message: '上传包不允许符号链接' },
  ZIP_INVALID: { severity: 'error', message: '无法读取 ZIP，或包结构不完整' },
  ZIP_BUILD_FAILED: { severity: 'error', message: '无法生成 ZIP 进行体积检查' },
  EMPTY_FILE: { severity: 'warning', message: '文件为空' },

  // ---- HTML / CSS / JS 硬错误 ----
  INLINE_SCRIPT: { severity: 'error', message: '禁止内联 <script>，脚本必须外置为包内 .js' },
  INLINE_HANDLER: { severity: 'error', message: '禁止 on* 行内事件，改用 addEventListener' },
  JAVASCRIPT_URI: { severity: 'error', message: '禁止 javascript: URI' },
  FORBIDDEN_TAG: { severity: 'error', message: '禁止 iframe / object / embed / base' },
  META_CSP: { severity: 'error', message: '小工具 CSP 由容器统一管理，不应声明自建 CSP meta' },
  DYNAMIC_CODE: { severity: 'error', message: '禁止 eval / new Function / Function() / WebAssembly' },
  NETWORK_API: { severity: 'error', message: '页面不能主动联网：禁止 fetch / XMLHttpRequest / WebSocket / EventSource' },
  FORBIDDEN_API: { severity: 'error', message: '禁止 window.open / window.prompt / navigator.clipboard / navigator.geolocation' },
  WORKER_FORBIDDEN: { severity: 'error', message: '禁止 serviceWorker / SharedWorker' },
  ESM_IMPORT: { severity: 'error', message: '禁止 ESM import 语句，最终 JS 需为 ES2017 classic 脚本' },
  ESM_EXPORT: { severity: 'error', message: '禁止 ESM export 语句' },
  DYNAMIC_IMPORT: { severity: 'error', message: '禁止动态 import()' },
  JS_PARSE: { severity: 'error', message: 'JS 不能解析为 classic 脚本' },
  OPTIONAL_CHAINING: { severity: 'error', message: '?. 可选链超出 Chrome 61 基线' },
  NULLISH_COALESCING: { severity: 'error', message: '?? 空值合并超出 Chrome 61 基线' },
  LOGICAL_ASSIGN: { severity: 'error', message: '||= / &&= / ??= 逻辑赋值超出 Chrome 61 基线' },
  PRIVATE_FIELD: { severity: 'error', message: '#private 类字段超出 Chrome 61 基线' },
  OPTIONAL_CATCH: { severity: 'error', message: 'catch { } 省略绑定超出 Chrome 61 基线' },
  FOR_AWAIT: { severity: 'error', message: 'for await 超出 Chrome 61 基线' },
  PROMISE_ALLSETTLED: { severity: 'error', message: 'Promise.allSettled 超出 Chrome 61 基线' },
  GLOBAL_THIS: { severity: 'error', message: 'globalThis 超出 Chrome 61 基线' },
  BIGINT: { severity: 'error', message: 'BigInt 超出 Chrome 61 基线' },
  REPLACE_ALL: { severity: 'error', message: 'String.prototype.replaceAll 超出 Chrome 61 基线' },
  OBJECT_FROM_ENTRIES: { severity: 'error', message: 'Object.fromEntries 超出 Chrome 61 基线' },
  ARRAY_FLAT: { severity: 'error', message: 'Array.prototype.flat / flatMap 超出 Chrome 61 基线' },
  STRING_MATCH_ALL: { severity: 'error', message: 'String.prototype.matchAll 超出 Chrome 61 基线' },
  NUMERIC_SEPARATOR: { severity: 'error', message: '数值分隔符（1_000）超出 Chrome 61 基线' },
  EXTERNAL_URL: { severity: 'error', message: '禁止外部 http(s) 资源，所有资源必须打进上传包' },
  DOWNLOAD_ATTR: { severity: 'error', message: '禁止 <a download> 下载，保存图片请用 saveImageToPhotosAlbum' },
  TARGET_BLANK: { severity: 'error', message: '禁止 target="_blank" 打开新窗口' },
  META_REFRESH: { severity: 'error', message: '禁止 <meta http-equiv="refresh"> 跳转' },
  FORM_ACTION: { severity: 'error', message: '禁止 <form action> 提交跳转' },
  SECRET_LIKE: { severity: 'error', message: '疑似密钥 / 凭证，代码包不得包含账号密码、密钥或令牌' },
  PRIVATE_KEY: { severity: 'error', message: '检测到私钥内容，禁止打进上传包' },

  // ---- 警告 ----
  BROWSER_STORAGE: { severity: 'warning', message: '使用了 localStorage / sessionStorage / indexedDB / cookie；正常业务存储走容器 Storage（9.46.0+）' },
  XHS_UNGUARDED: { severity: 'warning', message: 'window.xhs 调用缺少存在性 / 版本判断' },
  CSS_FLEX_GAP: { severity: 'warning', message: 'flex 布局使用 gap，Chrome 61 不支持；建议 margin 兜底' },
  CSS_ASPECT_RATIO: { severity: 'warning', message: 'aspect-ratio 超出 Chrome 61 基线，需保留基础高度兜底' },
  CSS_IS_SELECTOR: { severity: 'warning', message: ':is() / :where() 超出 Chrome 61 基线' },
  CSS_CLAMP: { severity: 'warning', message: 'clamp() 超出 Chrome 61 基线，需提供静态兜底值' },
  CSS_BACKDROP_FILTER: { severity: 'warning', message: 'backdrop-filter 超出 Chrome 61 基线，只能作为增强' },
  MISSING_REF: { severity: 'error', message: '引用的包内文件不存在或不在上传包内' },
  ABSOLUTE_PATH: { severity: 'warning', message: '使用绝对路径 /...；容器内建议用相对路径' },
  ZIP_TOO_LARGE: { severity: 'error', message: 'ZIP 体积超过官方 10 MiB 硬上限' },
  ZIP_ABOVE_RECOMMENDED: { severity: 'warning', message: 'ZIP 体积超过建议的 2 MiB' },
  TEXT_FILE_ABOVE_RECOMMENDED: { severity: 'warning', message: '单个文本文件超过建议的 2 MiB' },
  TEXT_TOTAL_ABOVE_RECOMMENDED: { severity: 'warning', message: '文本文件解压后合计超过建议的 5 MiB' },
  BASE64_TOO_LARGE: { severity: 'error', message: '内嵌 Base64 解码后超过 1 MiB，请改用包内独立文件' },
  BASE64_ABOVE_RECOMMENDED: { severity: 'warning', message: '内嵌 Base64 解码后超过建议的 100 KiB' },
  NAME_TOO_LONG: { severity: 'error', message: '名称超过当期上传页允许的 14 字' },
  INTRO_TOO_LONG: { severity: 'error', message: '简介超过当期上传页允许的 14 字' },
  PACK_EMPTY: { severity: 'warning', message: '上传包为空' },
};

export function codeInfo(code, kind) {
  return CODES[code] || { severity: kind || 'error', message: code };
}

export function severityOf(code) {
  return (CODES[code] && CODES[code].severity) || 'error';
}
