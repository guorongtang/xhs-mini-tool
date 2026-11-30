#!/usr/bin/env node
// build.mjs — 清空并重建 <project>/dist（src 的逐文件副本）。
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync, copyFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const HELP = `用法: node scripts/build.mjs --project <dir> [--json]

构建小工具产物：
  1. 删除 <dir>/dist（仅限项目内的 dist 目录）
  2. 把 <dir>/src 逐文件复制到 <dir>/dist
  3. 校验 <dir>/dist/index.html 存在

选项:
  --project <dir>  项目目录（由 scaffold.mjs 生成）
  --json          输出 JSON
  -h, --help      显示帮助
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

function copyTree(src, dest) {
  let files = 0;
  let bytes = 0;
  mkdirSync(dest, { recursive: true });
  for (const entry of readdirSync(src, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const from = join(src, entry.name);
    const to = join(dest, entry.name);
    if (entry.isDirectory()) {
      const nested = copyTree(from, to);
      files += nested.files;
      bytes += nested.bytes;
    } else if (entry.isFile()) {
      const buf = readFileSync(from);
      writeFileSync(to, buf);
      files++;
      bytes += buf.length;
    } else if (entry.isSymbolicLink()) {
      fail(`src 中存在符号链接，无法安全打包: ${from}`);
    }
  }
  return { files, bytes };
}

function main() {
  const flags = parseArgs(process.argv.slice(2));
  if (flags.help) {
    process.stdout.write(HELP);
    return;
  }
  if (!flags.project || flags.project === true) fail('缺少 --project <dir>');

  const project = resolve(process.cwd(), String(flags.project));
  const src = join(project, 'src');
  const dist = join(project, 'dist');

  if (!existsSync(src)) fail(`找不到源码目录: ${src}（先用 scaffold.mjs 生成项目，或确认 --project 正确）`);
  if (!statSync(src).isDirectory()) fail(`src 不是目录: ${src}`);
  if (!existsSync(join(src, 'index.html'))) fail(`src 缺少 index.html: ${join(src, 'index.html')}`);

  // 安全边界：dist 必须是 project 的直接子目录
  if (dirname(dist) !== project || dist === project) fail(`拒绝清理非项目内 dist: ${dist}`);
  if (existsSync(dist)) rmSync(dist, { recursive: true, force: true });

  const copied = copyTree(src, dist);
  if (!existsSync(join(dist, 'index.html'))) fail('构建后 dist/index.html 不存在');

  const result = { ok: true, project, src, dist, files: copied.files, bytes: copied.bytes };

  if (flags.json) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    return;
  }
  process.stdout.write(
    `构建完成\n  src:   ${src}\n  dist:  ${dist}\n  files: ${copied.files}\n  bytes: ${copied.bytes} (${(copied.bytes / 1024).toFixed(1)} KiB)\n`,
  );
}

try {
  main();
} catch (error) {
  fail(error && error.message ? error.message : String(error));
}
