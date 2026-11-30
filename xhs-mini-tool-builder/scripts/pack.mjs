#!/usr/bin/env node
// pack.mjs — 把 dist/ 打成上传用 ZIP（根目录直接是 index.html）。
import { existsSync, readFileSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { scanTarget } from './lib/scan.mjs';
import { LIMITS } from './lib/rules.mjs';

const HELP = `用法: node scripts/pack.mjs --project <dir> [--out <zip>] [--json]

把 <dir>/dist 的内容打成 <dir>/<slug>.zip：
  - ZIP 根目录直接是 index.html（不含 dist/ 前缀，不套项目名目录）
  - 路径统一用 /，条目顺序固定，便于复现
  - 纯 JS 写入（deflateRaw + CRC32），不依赖系统 zip
  - 拒绝不符合本地静态规则的产物或超过官方 10 MiB 的包

选项:
  --project <dir>  项目目录
  --out <file>     输出 zip 路径（默认 <project>/<slug>.zip）
  --json           输出 JSON
  -h, --help       显示帮助
`;

function parseArgs(argv) {
  const flags = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      flags.help = true;
      continue;
    }
    if (arg.startsWith('--')) {
      const eq = arg.indexOf('=');
      if (eq !== -1) {
        flags[camel(arg.slice(2, eq))] = arg.slice(eq + 1);
        continue;
      }
      const key = camel(arg.slice(2));
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('-')) {
        flags[key] = next;
        i++;
      } else flags[key] = true;
    } else flags._.push(arg);
  }
  return flags;
}

function camel(s) {
  return s.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
}

function fail(message) {
  process.stderr.write(`错误: ${message}\n`);
  process.exit(1);
}

function isInside(child, parent) {
  const rel = relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

function readSlug(project) {
  const file = join(project, 'project.json');
  if (existsSync(file)) {
    try {
      const data = JSON.parse(readFileSync(file, 'utf8'));
      if (data && typeof data.slug === 'string' && data.slug) return data.slug;
    } catch {
      /* 回退到目录名 */
    }
  }
  return basename(project).replace(/[^a-z0-9-]/gi, '-').toLowerCase();
}

function main() {
  const flags = parseArgs(process.argv.slice(2));
  if (flags.help) {
    process.stdout.write(HELP);
    return;
  }
  if (!flags.project || flags.project === true) fail('缺少 --project <dir>');

  const project = resolve(process.cwd(), String(flags.project));
  const dist = join(project, 'dist');
  if (!existsSync(dist) || !statSync(dist).isDirectory()) {
    fail(`找不到 ${dist}，请先运行: node scripts/build.mjs --project ${JSON.stringify(project)}`);
  }
  if (!existsSync(join(dist, 'index.html'))) fail(`${dist}/index.html 不存在，上传包根目录必须有 index.html`);

  const slug = readSlug(project);
  const out = flags.out && flags.out !== true ? resolve(process.cwd(), String(flags.out)) : join(project, `${slug}.zip`);
  if (!isInside(out, project) && !isInside(out, resolve(tmpdir()))) {
    fail(`--out 必须位于项目内或系统临时目录: ${out}`);
  }

  if (isInside(out, dist)) fail('--out 不能写进 dist；请把 ZIP 放在上传包外');

  const scan = scanTarget(dist, { returnZip: true });
  if (!scan.ok || !scan.zip) {
    const codes = [...new Set(scan.errors.map((item) => item.code))];
    fail(`产物未通过本地静态校验：${codes.join('、')}。运行 validate 查看详情。`);
  }
  const zip = scan.zip;
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, zip);

  const { bytes, files } = scan.stats;
  const result = {
    ok: true,
    out,
    slug,
    entries: files,
    bytes,
    zipBytes: zip.length,
    ratio: bytes > 0 ? Number((zip.length / bytes).toFixed(3)) : 0,
    limits: { zipBytes: LIMITS.zipBytes, recommendedZipBytes: LIMITS.recommendedZipBytes, source: LIMITS.source },
    warnings: scan.warnings,
  };

  if (flags.json) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    return;
  }

  const lines = [
    '打包完成',
    `  zip:     ${out}`,
    `  entries: ${files}`,
    `  bytes:   ${bytes} (${(bytes / 1024).toFixed(1)} KiB) → ${zip.length} (${(zip.length / 1024).toFixed(1)} KiB)`,
    '  根目录:  index.html（无 dist/ 前缀）',
  ];
  for (const item of scan.warnings) lines.push(`  [${item.code}] ${item.message}`);
  process.stdout.write(`${lines.join('\n')}\n`);
}

try {
  main();
} catch (error) {
  fail(error && error.message ? error.message : String(error));
}
