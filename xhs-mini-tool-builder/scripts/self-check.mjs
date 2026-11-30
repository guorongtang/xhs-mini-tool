#!/usr/bin/env node
// self-check.mjs — 端到端自检：结构、脚手架、构建、校验、打包、物料、负例。
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, truncateSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, extname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createZip, readZip } from './lib/zip.mjs';
import { encodePng, readImageInfo, renderCover } from './lib/png.mjs';
import { listFiles } from './lib/scan.mjs';
import { ALLOWED_EXTENSIONS, RULES_VERSION, LIMITS, MIB } from './lib/rules.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TMP = mkdtempSync(join(tmpdir(), 'xhs-selfcheck-'));
const state = { apps: {} };

const HELP = `用法: node scripts/self-check.mjs [--help]

端到端自检（不联网）：
  1. 技能结构：SKILL.md frontmatter、templates/、references/、scripts/
  2. 对 quiz 与 image-card 各跑 scaffold → build → validate --strict → pack
     → validate --zip --strict，并断言 ZIP 可复现
  3. materials：生成 1024×1024 图标、780×1040 封面并 check
  4. 负例：禁用能力、现代语法、资源缺失、包路径、ZIP 与 Base64 预算；警告只在 --strict 下失败
  5. scaffold / pack / validate 的参数守卫

全部通过输出 PASS 并以 0 退出；任一失败以 1 退出。
`;

const REQUIRED_FILES = [
  'SKILL.md',
  'templates/quiz/index.html',
  'templates/image-card/index.html',
  'references/rules.md',
  'references/upload-checklist.md',
];

const REQUIRED_SCRIPTS = [
  'scripts/scaffold.mjs',
  'scripts/build.mjs',
  'scripts/validate.mjs',
  'scripts/pack.mjs',
  'scripts/materials.mjs',
  'scripts/serve.mjs',
  'scripts/self-check.mjs',
  'scripts/test-templates.mjs',
  'scripts/verify.sh',
  'scripts/lib/zip.mjs',
  'scripts/lib/png.mjs',
  'scripts/lib/crc32.mjs',
  'scripts/lib/rules.mjs',
  'scripts/lib/scan.mjs',
];

const TEMPLATES = ['quiz', 'image-card'];

const results = [];

function must(condition, message) {
  if (!condition) throw new Error(message);
}

function tail(text, limit = 500) {
  const t = String(text || '').trim();
  return t.length > limit ? `…${t.slice(-limit)}` : t;
}

function check(name, fn) {
  const index = results.length + 1;
  try {
    const detail = fn();
    results.push({ name, ok: true, detail });
    process.stdout.write(`${String(index).padStart(2, '0')}. PASS  ${name}${detail ? ` — ${detail}` : ''}\n`);
  } catch (error) {
    const message = error && error.message ? error.message : String(error);
    results.push({ name, ok: false, error: message });
    process.stdout.write(`${String(index).padStart(2, '0')}. FAIL  ${name} — ${message}\n`);
  }
}

function runCli(args) {
  const result = spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8' });
  return { status: result.status, stdout: result.stdout || '', stderr: result.stderr || '' };
}

function okCli(args, label) {
  const result = runCli(args);
  if (result.status !== 0) {
    throw new Error(`${label} 失败（exit ${result.status}）: ${tail(result.stderr || result.stdout)}`);
  }
  return result;
}

function parseJson(result, label) {
  try {
    return JSON.parse(result.stdout);
  } catch {
    throw new Error(`${label} 未输出合法 JSON: ${tail(result.stdout) || '(空)'}`);
  }
}

function writeFiles(base, files) {
  for (const [rel, content] of Object.entries(files)) {
    const abs = join(base, rel);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, content);
  }
}

function parseFrontmatter(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  if (!match) return null;
  const map = {};
  for (const line of match[1].split(/\r?\n/)) {
    const m = /^([A-Za-z0-9_-]+)\s*:\s*(.*)$/.exec(line.trim());
    if (m) map[m[1]] = m[2].replace(/^["']|["']$/g, '').trim();
  }
  return map;
}

function runPipeline(template) {
  const slug = `self-check-${template}`;
  const app = join(TMP, slug);
  const brand = '#FF2442';

  const scaffold = okCli(
    [
      'scripts/scaffold.mjs',
      '--template',
      template,
      '--out',
      app,
      '--title',
      '自检小工具',
      '--slug',
      slug,
      '--brand',
      brand,
      '--json',
    ],
    `scaffold(${template})`,
  );
  const scaffoldReport = parseJson(scaffold, `scaffold(${template})`);
  must(scaffoldReport.ok === true, 'scaffold 未返回 ok');
  must(existsSync(join(app, 'src', 'index.html')), 'scaffold 后 src/index.html 不存在');
  must(existsSync(join(app, 'assets-submit')), 'scaffold 未创建 assets-submit/');

  const project = JSON.parse(readFileSync(join(app, 'project.json'), 'utf8'));
  must(project.slug === slug && project.template === template, 'project.json 的 slug / template 不正确');
  must(project.rulesVersion === RULES_VERSION, 'project.json rulesVersion 与引擎不一致');

  const leftover = [];
  for (const file of listFiles(join(app, 'src'))) {
    const ext = extname(file.rel).toLowerCase();
    if (!['.html', '.css', '.js', '.json', '.md', '.svg'].includes(ext)) continue;
    const text = readFileSync(file.abs, 'utf8');
    const found = text.match(/\{\{\s*(TITLE|SLUG|BRAND|DATE|TEMPLATE|RULES_VERSION|PROJECT_DIR|SKILL_DIR)\s*\}\}/g);
    if (found) leftover.push(`${file.rel}: ${[...new Set(found)].join(' ')}`);
  }
  must(leftover.length === 0, `模板占位符未被替换: ${leftover.join('; ')}`);

  const buildReport = parseJson(okCli(['scripts/build.mjs', '--project', app, '--json'], 'build'), 'build');
  must(buildReport.files > 0, 'build 输出文件数为 0');
  must(existsSync(join(app, 'dist', 'index.html')), 'build 后 dist/index.html 不存在');

  const validateReport = parseJson(
    okCli(['scripts/validate.mjs', '--project', app, '--strict', '--json'], 'validate --strict'),
    'validate --strict',
  );
  must(validateReport.ok === true, 'validate 报告 ok !== true');
  must(validateReport.officialValidation === 'not_run', 'officialValidation 应为 not_run');
  must(validateReport.rulesVersion === RULES_VERSION, 'validate rulesVersion 不一致');
  must(validateReport.target === 'dist' && validateReport.targetScope === 'project', 'validate 默认目标不为可移植的 dist');
  for (const key of ['files', 'bytes', 'textBytes', 'zipBytes']) {
    must(typeof validateReport.stats[key] === 'number', `validate.stats.${key} 缺失`);
  }
  must(validateReport.limits?.source === LIMITS.source, 'validate.limits 缺少来源说明');
  must(validateReport.errors.length === 0, `validate 仍有 ${validateReport.errors.length} 个错误`);
  must(validateReport.warnings.length === 0, `validate --strict 仍有 ${validateReport.warnings.length} 个警告: ${validateReport.warnings.map((w) => w.code).join(', ')}`);

  const packReport = parseJson(okCli(['scripts/pack.mjs', '--project', app, '--json'], 'pack'), 'pack');
  must(existsSync(packReport.out), 'pack 未生成 zip');
  must(packReport.entries > 0, 'pack 条目数为 0');

  const zipBuf = readFileSync(packReport.out);
  const archiveReport = parseJson(okCli([
    'scripts/validate.mjs', '--project', app, '--zip', `${slug}.zip`, '--strict', '--json',
  ], 'validate --zip'), 'validate --zip');
  must(archiveReport.target === `${slug}.zip` && archiveReport.targetKind === 'zip', 'ZIP 报告不是相对路径');
  must(archiveReport.stats.zipBytes === zipBuf.length, 'ZIP 实测字节数与文件不一致');
  const zip = readZip(zipBuf);
  const names = zip.entries.map((entry) => entry.name);
  must(names.includes('index.html'), 'ZIP 根目录缺少 index.html');
  must(!names.some((name) => name.startsWith('dist/')), 'ZIP 含 dist/ 前缀');
  must(!names.some((name) => name.startsWith('/') || name.includes('\\')), 'ZIP 路径含绝对路径或反斜杠');
  must(!names.some((name) => name.split('/').includes('..')), 'ZIP 路径含 ..');
  for (const name of names) {
    must(ALLOWED_EXTENSIONS.includes(extname(name).toLowerCase()), `ZIP 含非法扩展名: ${name}`);
  }
  const distFiles = listFiles(join(app, 'dist')).filter((f) => !f.symlink);
  must(names.length === distFiles.length, `ZIP 条目数 ${names.length} 与 dist 文件数 ${distFiles.length} 不一致`);
  const indexEntry = zip.entries.find((entry) => entry.name === 'index.html');
  must(
    indexEntry.data.equals(readFileSync(join(app, 'dist', 'index.html'))),
    'ZIP 内 index.html 内容与 dist/index.html 不一致',
  );

  const repackPath = join(TMP, `${slug}-repack.zip`);
  okCli(['scripts/pack.mjs', '--project', app, '--out', repackPath, '--json'], 'pack 复现');
  must(readFileSync(repackPath).equals(zipBuf), '连续两次 pack 产物不一致（不可复现）');

  state.apps[template] = app;
  return `${scaffoldReport.files} 文件 → dist ${buildReport.files} 文件；ZIP ${packReport.entries} 条目 / ${packReport.zipBytes} B`;
}

function main() {
  if (process.argv.includes('-h') || process.argv.includes('--help')) {
    process.stdout.write(HELP);
    return;
  }

  process.stdout.write(`小红书小工具构建引擎自检\n  root: ${ROOT}\n  node: ${process.version}\n  tmp:  ${TMP}\n\n`);

  check('Node 版本 ≥ 22', () => {
    const major = Number(process.versions.node.split('.')[0]);
    must(major >= 22, `当前 ${process.version}，需要 Node ≥ 22`);
    return process.version;
  });

  check('SKILL.md frontmatter', () => {
    const file = join(ROOT, 'SKILL.md');
    must(existsSync(file), '缺少 SKILL.md');
    const fm = parseFrontmatter(readFileSync(file, 'utf8'));
    must(fm, 'SKILL.md 缺少 --- frontmatter ---');
    must(fm.name === 'xhs-mini-tool-builder', `frontmatter name 应为 xhs-mini-tool-builder，实际: ${fm.name || '(空)'}`);
    must(fm.description && fm.description.length > 10, 'frontmatter description 为空或过短');
    return `name=${fm.name}, description ${fm.description.length} 字`;
  });

  check('技能必备文件（模板 / references / 脚本）', () => {
    const missing = [...REQUIRED_FILES, ...REQUIRED_SCRIPTS].filter((rel) => !existsSync(join(ROOT, rel)));
    if (missing.length) {
      const templateMissing = missing.filter((rel) => rel.startsWith('templates/'));
      const hint = templateMissing.length
        ? `\n     缺少模板文件（由模板 lane 提供，本引擎不生成）：${templateMissing.join(', ')}`
        : '';
      throw new Error(`缺少 ${missing.length} 个文件: ${missing.join(', ')}${hint}`);
    }
    return `${REQUIRED_FILES.length + REQUIRED_SCRIPTS.length} 个文件齐全`;
  });

  check('所有 CLI 支持 --help', () => {
    const scripts = ['scaffold', 'build', 'validate', 'pack', 'materials', 'serve', 'self-check'];
    for (const name of scripts) {
      const result = runCli([`scripts/${name}.mjs`, '--help']);
      must(result.status === 0, `${name}.mjs --help 退出码 ${result.status}: ${tail(result.stderr)}`);
      must(result.stdout.length > 30, `${name}.mjs --help 输出过短`);
    }
    return `${scripts.length} 个脚本`;
  });

  for (const template of TEMPLATES) {
    check(`模板 ${template}: scaffold → build → validate --strict → pack → validate --zip`, () => runPipeline(template));
  }

  check('两套模板的平台桥接一致', () => {
    const load = (template) => readFileSync(join(ROOT, 'templates', template, 'xhs.js'));
    must(load('quiz').equals(load('image-card')), 'quiz 与 image-card 的 xhs.js 不一致');
    return 'window.xhs 版本判断与布局逻辑一致';
  });

  check('模板行为：启动、平台桥接、Canvas 与错误降级', () => {
    const result = okCli(['scripts/test-templates.mjs'], '模板行为测试');
    return tail(result.stdout.trim(), 180);
  });

  check('materials: 生成图标 / 封面并 check', () => {
    const app = state.apps.quiz;
    must(app, '缺少 quiz 项目，先修模板 pipeline');
    const project = JSON.parse(readFileSync(join(app, 'project.json'), 'utf8'));
    const iconPath = join(app, 'assets-submit', 'icon.png');
    okCli(['scripts/materials.mjs', 'icon', '--out', iconPath, '--color', project.brand, '--json'], 'materials icon');
    const iconInfo = readImageInfo(readFileSync(iconPath));
    must(iconInfo && iconInfo.format === 'png', '图标不是可解析的 PNG');
    must(iconInfo.width === 1024 && iconInfo.height === 1024, `图标尺寸应为 1024×1024，实际 ${iconInfo.width}×${iconInfo.height}`);

    const coverCanvas = renderCover({ width: 780, height: 1040, color: project.brand });
    const coverPath = join(app, 'assets-submit', 'cover.png');
    writeFileSync(coverPath, encodePng(coverCanvas.width, coverCanvas.height, coverCanvas.data));

    const report = parseJson(
      okCli(['scripts/materials.mjs', 'check', '--project', app, '--strict', '--json'], 'materials check'),
      'materials check',
    );
    must(report.ok === true && report.errors.length === 0, 'materials check 报告错误');
    must(report.icon && report.icon.square === true, '图标未被判定为 1:1');
    must(report.cover && report.cover.ratio34 === true, '封面未被判定为 3:4');
    must(report.limits?.source === LIMITS.source, 'materials.limits 缺少来源说明');
    must(report.icon.file === 'assets-submit/icon.png' && report.cover.file === 'assets-submit/cover.png', '物料报告泄露绝对路径');
    return `icon ${iconInfo.width}×${iconInfo.height}，cover ${report.cover.width}×${report.cover.height}`;
  });

  check('materials 负例: 封面非 3:4 必须失败', () => {
    const dir = join(TMP, 'materials-bad');
    mkdirSync(join(dir, 'assets-submit'), { recursive: true });
    writeFileSync(join(dir, 'assets-submit', 'icon.png'), encodePng(512, 512, new Uint8Array(512 * 512 * 4)));
    writeFileSync(join(dir, 'assets-submit', 'cover.png'), encodePng(1024, 1024, new Uint8Array(1024 * 1024 * 4)));
    const result = runCli(['scripts/materials.mjs', 'check', '--project', dir, '--json']);
    must(result.status === 1, `应退出 1，实际 ${result.status}`);
    const report = parseJson(result, 'materials 负例');
    must(
      report.errors.some((item) => item.code === 'COVER_RATIO'),
      `缺少 COVER_RATIO，实际: ${report.errors.map((e) => e.code).join(', ')}`,
    );
    return 'COVER_RATIO 已拦截';
  });

  check('validate 负例: 内联脚本 / fetch / 外链 / 现代语法', () => {
    const app = join(TMP, 'bad-app');
    writeFiles(app, {
      'project.json': `${JSON.stringify({ slug: 'bad-app', rulesVersion: RULES_VERSION }, null, 2)}\n`,
      'src/index.html': `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>bad</title>
<link rel="stylesheet" href="https://cdn.example.com/a.css">
</head>
<body>
<iframe src="https://example.com/widget"></iframe>
<button onclick="alert(1)">点我</button>
<a href="https://example.com" target="_blank">外链</a>
<script>fetch('/api')</script>
<script src="assets/app.js"></script>
</body>
</html>
`,
      'src/app.js': `var data = window.__DATA__ || {};
var value = data?.value;
localStorage.setItem('x', '1');
eval('1 + 1');
`,
    });
    const result = runCli(['scripts/validate.mjs', '--project', app, '--json']);
    must(result.status === 1, `应退出 1，实际 ${result.status}`);
    const report = parseJson(result, 'validate 负例');
    must(report.ok === false, 'ok 应为 false');
    const codes = new Set(report.errors.map((item) => item.code));
    const expected = [
      'INLINE_SCRIPT',
      'EXTERNAL_URL',
      'INLINE_HANDLER',
      'FORBIDDEN_TAG',
      'TARGET_BLANK',
      'MISSING_REF',
      'NETWORK_API',
      'OPTIONAL_CHAINING',
      'DYNAMIC_CODE',
    ];
    const missing = expected.filter((code) => !codes.has(code));
    must(missing.length === 0, `缺少预期错误码: ${missing.join(', ')}（实际: ${[...codes].join(', ')}）`);
    must(report.warnings.some((item) => item.code === 'ENTRY_ASSET_IN_DIR'), '入口 assets/ 未产生兼容警告');
    must(report.warnings.some((item) => item.code === 'BROWSER_STORAGE'), 'localStorage 未产生 BROWSER_STORAGE 警告');
    return `${expected.length} 个错误码命中`;
  });

  check('validate 负例: 只缺入口也要失败', () => {
    const app = join(TMP, 'no-entry');
    writeFiles(app, { 'src/style.css': 'body { color: #333; }\n' });
    const result = runCli(['scripts/validate.mjs', '--project', app, '--json']);
    must(result.status === 1, `应退出 1，实际 ${result.status}`);
    const report = parseJson(result, 'validate 无入口');
    must(report.errors.some((item) => item.code === 'ENTRY_MISSING'), '缺少 ENTRY_MISSING');
    return 'ENTRY_MISSING 已拦截';
  });

  check('validate 正例: warning-only 只在 --strict 下失败', () => {
    const app = join(TMP, 'warn-only');
    writeFiles(app, {
      'src/index.html': `<!doctype html>
<html lang="zh-CN">
<head><meta charset="utf-8"><title>warn</title></head>
<body><div id="app">ok</div><script src="app.js"></script></body>
</html>
`,
      'src/app.js': `(function () {
  'use strict';
  localStorage.setItem('k', 'v');
  var el = document.getElementById('app');
  if (el) el.textContent = 'ready';
})();
`,
    });
    const normal = runCli(['scripts/validate.mjs', '--project', app, '--json']);
    must(normal.status === 0, `默认模式应通过，实际 ${normal.status}: ${tail(normal.stderr)}`);
    const normalReport = parseJson(normal, 'validate warning-only');
    must(normalReport.ok === true, '默认模式 ok 应为 true');
    must(normalReport.warnings.some((item) => item.code === 'BROWSER_STORAGE'), '缺少 BROWSER_STORAGE 警告');

    const strict = runCli(['scripts/validate.mjs', '--project', app, '--strict', '--json']);
    must(strict.status === 1, `--strict 应退出 1，实际 ${strict.status}`);
    const strictReport = parseJson(strict, 'validate warning-only --strict');
    must(strictReport.errors.length === 0 && strictReport.warnings.some((item) => item.code === 'BROWSER_STORAGE'), '严格模式结果不符');
    return `warning ${normalReport.warnings.length} 条；strict 下失败`;
  });

  check('validate: 元数据、静态 Base64 与文本预算', () => {
    const app = join(TMP, 'budget-test');
    const dataUri = (size) => `data:image/png;base64,${Buffer.alloc(size).toString('base64')}`;
    const oversized = 2 * MIB + 20;
    writeFiles(app, {
      'project.json': JSON.stringify({ title: '长'.repeat(15), intro: '长'.repeat(15) }),
      'src/index.html': `<html><body><img src="${dataUri(100 * 1024 + 1)}"><img src="${dataUri(MIB + 1)}"></body></html>`,
      'src/first.json': JSON.stringify('x'.repeat(oversized)),
      'src/second.json': JSON.stringify('x'.repeat(oversized)),
    });
    const result = runCli(['scripts/validate.mjs', '--project', app, '--json']);
    const report = parseJson(result, 'validate 预算');
    must(result.status === 1, '违反硬限仍成功');
    for (const code of ['BASE64_TOO_LARGE', 'NAME_TOO_LONG', 'INTRO_TOO_LONG']) {
      must(report.errors.some((item) => item.code === code), `缺少 ${code}`);
    }
    for (const code of ['BASE64_ABOVE_RECOMMENDED', 'TEXT_FILE_ABOVE_RECOMMENDED', 'TEXT_TOTAL_ABOVE_RECOMMENDED']) {
      must(report.warnings.some((item) => item.code === code), `缺少 ${code}`);
    }
    return '上传页字数、Base64 和官方文本预算均已核对';
  });

  check('validate --zip: 真实尺寸、唯一入口和包文件名', () => {
    const app = join(TMP, 'bad-archive');
    mkdirSync(app, { recursive: true });
    const individual = [
      ['index.html', '<html><body>ok</body></html>'], ['assets/other.html', '<html></html>'],
      ['assets/A.png', 'a'], ['assets/a.png', 'b'], ['assets/.cache/info.json', '{}'],
    ].map(([name, data]) => ({ name, data: Buffer.from(data) }));
    const invalid = join(app, 'invalid.zip');
    writeFileSync(invalid, createZip(individual));
    const structural = runCli(['scripts/validate.mjs', '--project', app, '--zip', 'invalid.zip', '--json']);
    const structuralReport = parseJson(structural, 'validate 包结构');
    must(structural.status === 1, '非法 ZIP 结构应退出 1');
    for (const code of ['ENTRY_MULTIPLE', 'DUPLICATE_PACKAGE_ENTRY', 'FORBIDDEN_PACKAGE_ENTRY']) {
      must(structuralReport.errors.some((item) => item.code === code), `缺少 ${code}`);
    }
    const tooLarge = join(app, 'too-large.zip');
    writeFileSync(tooLarge, '');
    truncateSync(tooLarge, LIMITS.zipBytes + 1);
    const oversized = runCli(['scripts/validate.mjs', '--project', app, '--zip', 'too-large.zip', '--json']);
    const oversizedReport = parseJson(oversized, 'validate ZIP 体积');
    must(oversized.status === 1 && oversizedReport.errors.some((item) => item.code === 'ZIP_TOO_LARGE'), '真实 ZIP 硬限未拦截');
    return '重复/隐藏路径、附加 HTML 与实际 ZIP >10 MiB 均已拦截';
  });

  check('scaffold 参数守卫（非空目录 / slug / 模板缺失）', () => {
    const occupied = join(TMP, 'occupied');
    writeFiles(occupied, { 'keep.txt': 'keep' });
    const blocked = runCli([
      'scripts/scaffold.mjs',
      '--template',
      'quiz',
      '--out',
      occupied,
      '--title',
      '测试',
      '--slug',
      'occupied-test',
    ]);
    must(blocked.status === 1, `非空目录应退出 1，实际 ${blocked.status}`);
    must(/非空|--force/.test(blocked.stderr), `错误信息未提示 --force: ${tail(blocked.stderr)}`);

    const forced = runCli([
      'scripts/scaffold.mjs',
      '--template',
      'quiz',
      '--out',
      occupied,
      '--title',
      '测试',
      '--slug',
      'occupied-test',
      '--force',
    ]);
    must(forced.status === 0, `--force 应成功: ${tail(forced.stderr)}`);
    must(existsSync(join(occupied, 'keep.txt')), '--force 不应删除输出目录内的无关文件');

    const badSlug = runCli([
      'scripts/scaffold.mjs',
      '--template',
      'quiz',
      '--out',
      join(TMP, 'bad-slug'),
      '--title',
      '测试',
      '--slug',
      'Bad_Slug',
    ]);
    must(badSlug.status === 1, '非法 slug 应退出 1');
    must(/slug/i.test(badSlug.stderr), '错误信息未提到 slug');

    const noTemplate = runCli([
      'scripts/scaffold.mjs',
      '--template',
      'no-such-template',
      '--out',
      join(TMP, 'no-template'),
      '--title',
      '测试',
      '--slug',
      'no-template',
    ]);
    must(noTemplate.status === 1, '不存在的模板应退出 1');
    must(/templates\//.test(noTemplate.stderr), `错误信息未说明缺少 templates/: ${tail(noTemplate.stderr)}`);
    return '非空目录 / slug / 模板缺失 均已拦截';
  });

  check('pack / validate 参数守卫', () => {
    const app = join(TMP, 'no-dist-app');
    writeFiles(app, { 'src/index.html': '<!doctype html><html><body>ok</body></html>\n' });
    const pack = runCli(['scripts/pack.mjs', '--project', app]);
    must(pack.status === 1, `pack 缺少 dist 应退出 1，实际 ${pack.status}`);
    must(/build\.mjs/.test(pack.stderr), `pack 错误信息未提示先 build: ${tail(pack.stderr)}`);

    const outside = runCli(['scripts/validate.mjs', '--project', app, '--dir', resolve(tmpdir(), '..', 'xhs-selfcheck-outside')]);
    must(outside.status === 1, '--dir 指向项目外应退出 1');
    return 'dist 缺失 / --dir 越界 均已拦截';
  });

  const failed = results.filter((item) => !item.ok);
  process.stdout.write('\n');
  if (failed.length === 0) {
    process.stdout.write(`PASS  ${results.length} 项检查全部通过（rules ${RULES_VERSION}，officialValidation: not_run）\n`);
    process.exitCode = 0;
  } else {
    for (const item of failed) process.stdout.write(`  ✗ ${item.name}: ${item.error}\n`);
    process.stdout.write(`FAIL  ${failed.length}/${results.length} 项未通过\n`);
    process.exitCode = 1;
  }
}

try {
  main();
} catch (error) {
  process.stderr.write(`错误: ${error && error.message ? error.message : String(error)}\n`);
  process.exitCode = 1;
} finally {
  try {
    if (statSync(TMP).isDirectory()) rmSync(TMP, { recursive: true, force: true });
  } catch {
    /* 清理失败不影响结果 */
  }
}
