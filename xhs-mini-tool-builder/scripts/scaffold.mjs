#!/usr/bin/env node
// scaffold.mjs — 从模板脚手架出一个小工具项目。
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync, rmSync, copyFileSync, statSync } from 'node:fs';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RULES_VERSION } from './lib/rules.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TEMPLATES_DIR = join(ROOT, 'templates');
const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
const SUBSTITUTABLE = new Set(['.html', '.css', '.js', '.json', '.md', '.txt', '.svg', '.xml', '.webmanifest']);

const HELP = `用法: node scripts/scaffold.mjs --template <quiz|image-card> --out <dir> --title <标题> --slug <slug> [--brand #RRGGBB] [--force] [--json]

从 templates/<template>/ 生成一个可构建的小工具项目：
  <out>/src/            模板源码（已替换 {{TITLE}} {{SLUG}} {{BRAND}} {{DATE}} {{TEMPLATE}} {{RULES_VERSION}}）
  <out>/README.md       项目说明（来自 templates/_shared/project-README.md，可选）
  <out>/assets-submit/  提审物料目录（图标 / 封面）
  <out>/project.json    项目元数据

选项:
  --template <name>  模板名（默认列出 templates/ 下的目录）
  --out <dir>        输出目录，必须在技能目录之外；非空需加 --force
  --title <text>     小工具名称，会做同样替换
  --slug <slug>      英文短名，^[a-z0-9][a-z0-9-]{0,63}$
  --brand <color>    品牌色，默认 #FF2442
  --force            允许覆盖已有输出（重建 src/ 和项目说明，并清理过期 dist/）
  --json             输出 JSON
  -h, --help         显示帮助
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

function assertOutsideRoot(out) {
  const rel = relative(ROOT, out);
  if (rel === '') fail('--out 不能是技能根目录本身');
  if (!rel.startsWith('..') && !rel.startsWith(sep)) {
    fail(`--out 不能位于技能目录内（${ROOT}），请把项目建在技能目录之外的独立目录`);
  }
}

function isTextFile(name) {
  return SUBSTITUTABLE.has(extname(name).toLowerCase());
}

function substitute(text, values, extension) {
  return text.replace(/\{\{\s*(TITLE|SLUG|BRAND|DATE|TEMPLATE|RULES_VERSION)\s*\}\}/g, (m, key) => {
    if (!Object.prototype.hasOwnProperty.call(values, key)) return m;
    const value = values[key];
    return key === 'TITLE' && extension === '.html'
      ? value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
      : value;
  });
}

function copyTemplate(srcDir, destDir, values) {
  let files = 0;
  let bytes = 0;
  mkdirSync(destDir, { recursive: true });
  for (const entry of readdirSync(srcDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const src = join(srcDir, entry.name);
    const dest = join(destDir, entry.name);
    if (entry.isDirectory()) {
      const nested = copyTemplate(src, dest, values);
      files += nested.files;
      bytes += nested.bytes;
    } else if (entry.isFile()) {
      if (isTextFile(entry.name)) {
        const text = readFileSync(src, 'utf8');
        const out = substitute(text, values, extname(entry.name).toLowerCase());
        writeFileSync(dest, out);
        files++;
        bytes += Buffer.byteLength(out);
      } else {
        copyFileSync(src, dest);
        files++;
        bytes += statSync(dest).size;
      }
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
  if (!flags.template || flags.template === true) fail('缺少 --template <quiz|image-card>');
  if (!flags.out || flags.out === true) fail('缺少 --out <dir>');
  if (!flags.title || flags.title === true) fail('缺少 --title <名称>');
  if (!flags.slug || flags.slug === true) fail('缺少 --slug <slug>');

  const template = String(flags.template);
  if (!/^[a-z][a-z0-9-]*$/.test(template)) fail('--template 只接受模板名称，不接受路径');
  const slug = String(flags.slug);
  const title = String(flags.title).trim();
  let brand = String(flags.brand || '#FF2442').trim();
  if (!/^#[0-9a-fA-F]{6}$/.test(brand)) fail(`--brand 需为 #RRGGBB 形式，收到: ${brand}`);
  brand = brand.toUpperCase();
  if (!SLUG_RE.test(slug)) fail(`--slug 不合法: "${slug}"，需匹配 ^[a-z0-9][a-z0-9-]{0,63}$`);
  if (!title) fail('--title 不能为空');

  const templateDir = join(TEMPLATES_DIR, template);
  if (!existsSync(templateDir) || !statSync(templateDir).isDirectory()) {
    const available = existsSync(TEMPLATES_DIR)
      ? readdirSync(TEMPLATES_DIR, { withFileTypes: true })
          .filter((d) => d.isDirectory() && !d.name.startsWith('_'))
          .map((d) => d.name)
      : [];
    fail(
      `缺少模板目录 templates/${template}/。可用模板: ${available.length ? available.join(', ') : '(无，请先准备 templates/)'}`,
    );
  }

  const out = resolve(process.cwd(), String(flags.out));
  assertOutsideRoot(out);

  const existed = existsSync(out);
  if (existed && readdirSync(out).length > 0 && !flags.force) {
    fail(`输出目录非空: ${out}；确认要覆盖请加 --force（只会重建 src/ 与 project.json）`);
  }
  mkdirSync(out, { recursive: true });

  const srcOut = join(out, 'src');
  const distOut = join(out, 'dist');
  if (flags.force) {
    if (existsSync(srcOut)) rmSync(srcOut, { recursive: true, force: true });
    // 源码重建后旧 dist 一定过期，一并清理，避免 validate 误读旧产物
    if (existsSync(distOut)) rmSync(distOut, { recursive: true, force: true });
  }

  const values = {
    TITLE: title,
    SLUG: slug,
    BRAND: brand,
    DATE: new Date().toISOString().slice(0, 10),
    TEMPLATE: template,
    RULES_VERSION,
  };

  const copied = copyTemplate(templateDir, srcOut, values);

  const sharedReadme = join(TEMPLATES_DIR, '_shared', 'project-README.md');
  if (existsSync(sharedReadme)) {
    const text = substitute(readFileSync(sharedReadme, 'utf8'), values);
    writeFileSync(join(out, 'README.md'), text);
  }

  mkdirSync(join(out, 'assets-submit'), { recursive: true });

  const project = {
    slug,
    title,
    template,
    brand,
    createdAt: new Date().toISOString(),
    rulesVersion: RULES_VERSION,
  };
  writeFileSync(join(out, 'project.json'), `${JSON.stringify(project, null, 2)}\n`);

  if (flags.json) {
    process.stdout.write(
      `${JSON.stringify({ ok: true, out, template, slug, title, brand, files: copied.files, bytes: copied.bytes, rulesVersion: RULES_VERSION, project }, null, 2)}\n`,
    );
    return;
  }

  process.stdout.write(
    `已生成小工具项目\n  out:      ${out}\n  template: ${template}\n  slug:     ${slug}\n  title:    ${title}\n  brand:    ${brand}\n  files:    ${copied.files} (${(copied.bytes / 1024).toFixed(1)} KiB)\n下一步: node scripts/build.mjs --project ${JSON.stringify(out)}\n`,
  );
}

try {
  main();
} catch (error) {
  fail(error && error.message ? error.message : String(error));
}
