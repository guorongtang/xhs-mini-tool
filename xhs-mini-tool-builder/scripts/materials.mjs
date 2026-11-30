#!/usr/bin/env node
// materials.mjs — 提审物料：生成图标、检查图标/封面、按 3:4 裁封面。
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync, copyFileSync, lstatSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { encodePng, readImageInfo, renderIcon, parseColor } from './lib/png.mjs';
import { LIMITS } from './lib/rules.mjs';

const HELP = `用法:
  node scripts/materials.mjs icon  --out <path> [--color #RRGGBB] [--size 1024] [--json]
  node scripts/materials.mjs check --project <dir> [--strict] [--json]
  node scripts/materials.mjs cover --in <img> --out <path> [--json]

icon   生成正方形 PNG 图标（纯 JS 绘制：圆角底色 + 白色几何标记），默认 1024×1024
check  检查 <dir>/assets-submit/icon.(png|jpg|jpeg) 与 cover.(png|jpg|jpeg)
       图标推荐 1:1、封面需 3:4（±1px）；缺失记为 warning，--strict 禁止警告
cover  居中裁成 3:4。macOS 用 sips；其他平台复制文件并给出 warning

参考当前上传页：图标最多 5 MB、封面最多 10 MB。按十进制 MB 保守检查，
以上传页实际规则为准；脚本不判读封面是否来自真实界面。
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

function kib(n) {
  return `${(n / 1024).toFixed(1)} KiB`;
}

function cmdIcon(flags) {
  if (!flags.out || flags.out === true) fail('icon 缺少 --out <path>');
  const out = resolve(process.cwd(), String(flags.out));
  const size = flags.size && flags.size !== true ? Number(flags.size) : 1024;
  if (!Number.isInteger(size) || size < 64 || size > 4096) fail(`--size 需为 64–4096 的整数，收到: ${flags.size}`);
  const color = String(flags.color || '#FF2442');
  try {
    parseColor(color);
  } catch (error) {
    fail(error.message);
  }

  const canvas = renderIcon({ size, color });
  const png = encodePng(canvas.width, canvas.height, canvas.data);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, png);

  const result = { ok: true, out, width: canvas.width, height: canvas.height, bytes: png.length, color };
  if (flags.json) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    return;
  }
  process.stdout.write(`图标已生成\n  out:    ${out}\n  size:   ${canvas.width}×${canvas.height}\n  bytes:  ${png.length} (${kib(png.length)})\n  color:  ${color}\n`);
}

function findMaterial(dir, stem) {
  if (!existsSync(dir)) return { file: null, matches: [] };
  const matches = readdirSync(dir).filter((name) => {
    const lower = name.toLowerCase();
    if (!lower.startsWith(`${stem}.`)) return false;
    const ext = lower.slice(stem.length);
    return ['.png', '.jpg', '.jpeg'].includes(ext);
  });
  if (matches.length === 0) return { file: null, matches: [] };
  matches.sort();
  return { file: join(dir, matches[0]), matches };
}

function inspect(file) {
  const relativeFile = `assets-submit/${basename(file)}`;
  if (!lstatSync(file).isFile()) {
    return { file: relativeFile, error: { code: 'MATERIAL_NOT_FILE', message: '物料必须是普通文件，不能使用符号链接' } };
  }
  const buf = readFileSync(file);
  const info = readImageInfo(buf);
  const ext = extname(file).toLowerCase();
  if (!info || !info.width || !info.height || (ext === '.png' ? info.format !== 'png' : info.format !== 'jpeg')) {
    return { file: relativeFile, bytes: buf.length, error: { code: 'UNSUPPORTED_IMAGE', message: '图片格式与实际内容不符或尺寸无效（仅支持 PNG / JPEG）' } };
  }
  return { file: relativeFile, bytes: buf.length, ...info };
}

function ratioText(w, h) {
  return `${w}:${h}`;
}

function cmdCheck(flags) {
  if (!flags.project || flags.project === true) fail('check 缺少 --project <dir>');
  const project = resolve(process.cwd(), String(flags.project));
  const dir = join(project, 'assets-submit');
  const errors = [];
  const warnings = [];

  const icon = findMaterial(dir, 'icon');
  const cover = findMaterial(dir, 'cover');
  const result = { ok: true, dir: 'assets-submit', strict: Boolean(flags.strict), icon: null, cover: null, errors, warnings, limits: LIMITS, officialValidation: 'not_run' };

  if (!icon.file) {
    warnings.push({ code: 'MATERIAL_MISSING', message: '缺少 assets-submit/icon.(png|jpg|jpeg)', file: 'assets-submit' });
  } else {
    if (icon.matches.length > 1) {
      warnings.push({
        code: 'MULTIPLE_MATERIALS',
        message: `icon 存在多个候选，已使用 ${basename(icon.file)}`,
        file: 'assets-submit',
        detail: icon.matches.join(', '),
      });
    }
    const info = inspect(icon.file);
    result.icon = info;
    if (info.error) {
      errors.push({ code: info.error.code, message: info.error.message, file: info.file });
    } else {
      const square = Math.abs(info.width - info.height) <= 1;
      info.square = square;
      info.ratio = ratioText(info.width, info.height);
      if (!square) {
        warnings.push({
          code: 'ICON_RATIO',
          message: `图标推荐为 1:1，当前 ${info.width}×${info.height}`,
          file: info.file,
        });
      }
      if (info.bytes > LIMITS.iconBytes) {
        errors.push({
          code: 'ICON_TOO_LARGE',
          message: `图标 ${kib(info.bytes)} 超过 5 MB 的本地检查值`,
          file: info.file,
        });
      }
    }
  }

  if (!cover.file) {
    warnings.push({ code: 'MATERIAL_MISSING', message: '缺少 assets-submit/cover.(png|jpg|jpeg)', file: 'assets-submit' });
  } else {
    if (cover.matches.length > 1) {
      warnings.push({
        code: 'MULTIPLE_MATERIALS',
        message: `cover 存在多个候选，已使用 ${basename(cover.file)}`,
        file: 'assets-submit',
        detail: cover.matches.join(', '),
      });
    }
    const info = inspect(cover.file);
    result.cover = info;
    if (info.error) {
      errors.push({ code: info.error.code, message: info.error.message, file: info.file });
    } else {
      const drift = Math.abs(info.width - info.height * 0.75);
      info.ratio34 = drift <= 1;
      info.ratio = ratioText(info.width, info.height);
      if (drift > 1) {
        errors.push({
          code: 'COVER_RATIO',
          message: `封面需为 3:4（±1px），当前 ${info.width}×${info.height}`,
          file: info.file,
        });
      }
      if (info.bytes > LIMITS.coverBytes) {
        errors.push({
          code: 'COVER_TOO_LARGE',
          message: `封面 ${kib(info.bytes)} 超过 10 MB 的本地检查值`,
          file: info.file,
        });
      }
    }
  }

  result.ok = errors.length === 0 && (!result.strict || warnings.length === 0);

  if (flags.json) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    process.exit(result.ok ? 0 : 1);
  }

  const lines = ['提审物料检查'];
  lines.push(`  dir: ${dir}`);
  if (result.icon && !result.icon.error) {
    lines.push(`  icon:  ${basename(result.icon.file)} ${result.icon.width}×${result.icon.height} (${kib(result.icon.bytes)}) ${result.icon.square ? '1:1 ✓' : '非 1:1 ✗'}`);
  } else {
    lines.push('  icon:  缺失');
  }
  if (result.cover && !result.cover.error) {
    lines.push(`  cover: ${basename(result.cover.file)} ${result.cover.width}×${result.cover.height} (${kib(result.cover.bytes)}) ${result.cover.ratio34 ? '3:4 ✓' : '非 3:4 ✗'}`);
  } else {
    lines.push('  cover: 缺失');
  }
  for (const item of errors) lines.push(`  [${item.code}] ${item.message}`);
  for (const item of warnings) lines.push(`  [${item.code}] ${item.message}`);
  lines.push('  说明: 5 / 10 MB 为当期上传页物料参考值，脚本按十进制 MB 保守校验。');
  lines.push(result.ok ? 'PASS' : 'FAIL');
  process.stdout.write(`${lines.join('\n')}\n`);
  process.exit(result.ok ? 0 : 1);
}

function hasSips() {
  const probe = spawnSync('sips', ['--version'], { encoding: 'utf8' });
  return probe.status === 0;
}

function cmdCover(flags) {
  if (!flags.in || flags.in === true) fail('cover 缺少 --in <img>');
  if (!flags.out || flags.out === true) fail('cover 缺少 --out <path>');
  const input = resolve(process.cwd(), String(flags.in));
  const out = resolve(process.cwd(), String(flags.out));
  if (!existsSync(input)) fail(`输入图片不存在: ${input}`);
  const buf = readFileSync(input);
  const info = readImageInfo(buf);
  if (!info) fail(`无法解析输入图片尺寸（仅支持 PNG / JPEG）: ${input}`);

  const warnings = [];
  const sameFormatOut = extname(out).toLowerCase() || extname(input).toLowerCase();
  let widened = false;

  if (!hasSips()) {
    mkdirSync(dirname(out), { recursive: true });
    copyFileSync(input, out);
    warnings.push({
      code: 'COVER_CROP_SKIPPED',
      message: '当前平台没有 sips，已直接复制图片；请手动裁成 3:4',
      file: input,
    });
  } else if (Math.abs(info.width - info.height * 0.75) <= 1) {
    mkdirSync(dirname(out), { recursive: true });
    copyFileSync(input, out);
  } else {
    let cropW;
    let cropH;
    if (info.width / info.height > 0.75) {
      cropH = info.height;
      cropW = Math.round(cropH * 0.75);
    } else {
      cropW = info.width;
      cropH = Math.round(cropW / 0.75);
    }
    mkdirSync(dirname(out), { recursive: true });
    const crop = spawnSync('sips', ['-c', String(cropH), String(cropW), input, '--out', out], { encoding: 'utf8' });
    if (crop.status !== 0) {
      fail(`sips 裁剪失败: ${(crop.stderr || crop.stdout || '').trim() || `exit ${crop.status}`}`);
    }
    widened = true;
  }

  const outBuf = readFileSync(out);
  const outInfo = readImageInfo(outBuf);
  if (!outInfo) fail(`输出图片无法解析: ${out}`);
  const drift = Math.abs(outInfo.width - outInfo.height * 0.75);
  if (drift > 1) {
    warnings.push({
      code: 'COVER_RATIO_DRIFT',
      message: `输出仍不是严格 3:4: ${outInfo.width}×${outInfo.height}`,
      file: out,
    });
  }

  const result = {
    ok: true,
    input,
    out,
    source: { width: info.width, height: info.height, format: info.format },
    output: { width: outInfo.width, height: outInfo.height, format: outInfo.format, bytes: outBuf.length },
    cropped: widened,
    warnings,
    formatHint: sameFormatOut,
  };
  if (flags.json) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    return;
  }
  const lines = [
    '封面处理完成',
    `  in:     ${input} ${info.width}×${info.height}`,
    `  out:    ${out} ${outInfo.width}×${outInfo.height} (${kib(outBuf.length)})`,
    `  cropped:${widened ? ' 是（sips 居中裁剪）' : ' 否（无需裁剪或已复制）'}`,
  ];
  for (const item of warnings) lines.push(`  [${item.code}] ${item.message}`);
  lines.push('  提醒: 官方要求封面为真实界面截图，不要用插画或 AI 重绘充数。');
  process.stdout.write(`${lines.join('\n')}\n`);
}

function main() {
  const argv = process.argv.slice(2);
  const command = argv[0];
  const flags = parseArgs(argv.slice(1));
  if (!command || command.startsWith('-') || flags.help || command === 'help') {
    process.stdout.write(HELP);
    return;
  }
  if (command === 'icon') return cmdIcon(flags);
  if (command === 'check') return cmdCheck(flags);
  if (command === 'cover') return cmdCover(flags);
  fail(`未知子命令: ${command}（可用: icon | check | cover）`);
}

try {
  main();
} catch (error) {
  fail(error && error.message ? error.message : String(error));
}
