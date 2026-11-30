#!/usr/bin/env node
// validate.mjs — 按小红书小工具容器规则校验 dist/ 或 src/。
import { existsSync, statSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { scanTarget, scanZip, toPosix } from './lib/scan.mjs';
import { LIMITS, RULES_VERSION, OFFICIAL, OFFICIAL_SKILL_BASELINE } from './lib/rules.mjs';

const HELP = `用法: node scripts/validate.mjs --project <dir> [--dir <target> | --zip <file>] [--strict] [--json] [--out <report>] [--name <名称>] [--intro <简介>]

默认校验 <dir>/dist（不存在时回退 <dir>/src）。

硬错误（示例）:
  根目录缺少 / 多个 index.html、非法扩展名、内联 <script>、on* 行内事件、
  javascript:、iframe/object/embed、eval / new Function、fetch / XHR / WebSocket、
  window.open / navigator.clipboard、ESM import/export、ES2017 之后的语法、
  外部资源、缺失的资源、<a download>、target="_blank"、<form action>、疑似密钥、
  ZIP 超过 10 MiB 或静态内嵌 Base64 解码后超过 1 MiB。

警告（示例）:
  localStorage / indexedDB、window.xhs 未判断、CSS gap / aspect-ratio / clamp、
  非推荐路径、ZIP 超 2 MiB、单文本超 2 MiB、合计文本超 5 MiB、内嵌 Base64 超 100 KiB。

选项:
  --project <dir>  项目目录
  --dir <target>   指定校验目录（默认 dist 或 src）
  --zip <file>     校验最终 ZIP 的实际体积、条目与内容（不解压到磁盘）
  --strict         warning 也视为失败
  --json           只输出 JSON 报告
  --out <file>     另外写入 JSON 报告，目标路径不含本机绝对路径
  --name <text>    按当前上传页检查 14 字，默认读取 project.json 的 title
  --intro <text>   按当前上传页检查 14 字，默认读取 project.json 的 intro（若有）
  -h, --help       显示帮助

结果仅为本地静态检查。当前官方 Skill 审计、平台模拟器、真机和审核分别记录。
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
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${process.platform === 'win32' ? '\\' : '/'}`) && !isAbsolute(rel));
}

function formatItem(item) {
  const where = item.file ? `${item.file}${item.line ? `:${item.line}` : ''}` : 'project';
  const detail = item.detail ? ` — ${item.detail}` : '';
  return `  [${item.code}] ${where}${detail}`;
}

function main() {
  const flags = parseArgs(process.argv.slice(2));
  if (flags.help) {
    process.stdout.write(HELP);
    return;
  }
  if (!flags.project || flags.project === true) fail('缺少 --project <dir>');

  const project = resolve(process.cwd(), String(flags.project));
  if (!existsSync(project)) fail(`项目目录不存在: ${project}`);
  if (flags.dir && flags.zip) fail('--dir 与 --zip 不可同时使用');
  if (flags.dir === true || flags.zip === true) fail('--dir / --zip 需要路径');

  let target = null;
  if (flags.dir || flags.zip) {
    const input = String(flags.zip || flags.dir);
    const candidate = isAbsolute(input) ? resolve(input) : resolve(project, input);
    if (!isInside(candidate, project) && !isInside(candidate, resolve(tmpdir()))) {
      fail('--dir / --zip 必须位于项目内或系统临时目录内');
    }
    target = candidate;
  } else {
    const dist = join(project, 'dist');
    const src = join(project, 'src');
    target = existsSync(dist) && statSync(dist).isDirectory() ? dist : src;
  }

  let metadata = {};
  try {
    metadata = JSON.parse(readFileSync(join(project, 'project.json'), 'utf8')) ?? {};
  } catch {
    // 自带 HTML 目录不强制存在 project.json。
  }
  const options = {
    name: flags.name && flags.name !== true ? String(flags.name) : metadata.title,
    intro: flags.intro && flags.intro !== true ? String(flags.intro) : metadata.intro,
  };
  const scan = flags.zip ? scanZip(target, options) : scanTarget(target, options);

  const strict = Boolean(flags.strict);
  const ok = scan.errors.length === 0 && (!strict || scan.warnings.length === 0);

  const report = {
    ok,
    target: isInside(target, project) ? toPosix(relative(project, target)) || '.' : basename(target),
    targetKind: flags.zip ? 'zip' : 'directory',
    targetScope: isInside(target, project) ? 'project' : 'temporary',
    rulesVersion: RULES_VERSION,
    officialSkillBaseline: OFFICIAL_SKILL_BASELINE,
    officialValidation: OFFICIAL.officialValidation,
    strict,
    errors: scan.errors,
    warnings: scan.warnings,
    stats: scan.stats,
    limits: {
      ...LIMITS,
      source: LIMITS.source,
      note: LIMITS.note,
    },
  };

  if (flags.out && flags.out !== true) {
    const outFile = resolve(process.cwd(), String(flags.out));
    mkdirSync(dirname(outFile), { recursive: true });
    writeFileSync(outFile, `${JSON.stringify(report, null, 2)}\n`);
  }

  if (flags.json) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    process.exit(ok ? 0 : 1);
  }

  const lines = [];
  lines.push('小红书小工具校验');
  lines.push(`  target: ${target}`);
  lines.push(
    `  files:  ${scan.stats.files} (${(scan.stats.bytes / 1024).toFixed(1)} KiB)，ZIP ${flags.zip ? '=' : '≈'} ${(scan.stats.zipBytes / 1024).toFixed(1)} KiB`,
  );
  lines.push(`  rules:  ${RULES_VERSION}（officialValidation: ${OFFICIAL.officialValidation}）`);
  lines.push('');
  if (scan.errors.length) {
    lines.push(`错误 ${scan.errors.length}:`);
    for (const item of scan.errors.slice(0, 40)) lines.push(formatItem(item));
    if (scan.errors.length > 40) lines.push(`  ... 另有 ${scan.errors.length - 40} 条`);
  } else {
    lines.push('错误 0: 未发现硬错误');
  }
  lines.push('');
  if (scan.warnings.length) {
    lines.push(`警告 ${scan.warnings.length}:`);
    for (const item of scan.warnings.slice(0, 40)) lines.push(formatItem(item));
    if (scan.warnings.length > 40) lines.push(`  ... 另有 ${scan.warnings.length - 40} 条`);
  } else {
    lines.push('警告 0');
  }
  if (scan.warnings.length && !strict) lines.push('\n提示: 加 --strict 让 warning 也导致失败。');
  lines.push('');
  lines.push(ok ? 'PASS' : 'FAIL');
  process.stdout.write(`${lines.join('\n')}\n`);
  process.exit(ok ? 0 : 1);
}

try {
  main();
} catch (error) {
  fail(error && error.message ? error.message : String(error));
}
