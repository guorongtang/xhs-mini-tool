#!/usr/bin/env node
import {
  copyFileSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync,
  realpathSync, renameSync, rmSync
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const NAME = 'xhs-mini-tool-builder';
const SOURCE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PAYLOAD = ['SKILL.md', 'README.md', 'references', 'scripts', 'templates'];
const HELP = `用法：node scripts/install-cola.mjs <install|update|status> --account <accountKey> [--data-dir <目录>]
--account   Cola 中已存在的账号目录名，不是小红书账号、手机号或用户名。
--data-dir  Cola 数据根目录。默认读取 COLA_DATA_DIR，未设置时用 ~/.cola。
install     向此账号安装，不覆盖已有目录。
update      更新此账号的安装，保留旧副本以便回退。
status      核对是否已安装、是否与当前源文件一致，不修改数据。
`;

class UsageError extends Error {}

function args(argv) {
  const [command, ...flags] = argv;
  if (!['install', 'update', 'status'].includes(command)) throw new UsageError('需要 install、update 或 status。');
  const values = {};
  for (let i = 0; i < flags.length; i += 2) {
    const [key, value] = flags.slice(i, i + 2);
    if (!['--data-dir', '--account'].includes(key) || Object.hasOwn(values, key) || !value || value.startsWith('--')) {
      throw new UsageError('参数格式错误。');
    }
    values[key] = value;
  }
  const account = values['--account'];
  if (!account || !/^[a-zA-Z0-9_-]{1,128}$/.test(account)) {
    throw new UsageError('请提供 accounts/ 下已存在的账号目录名。');
  }
  const data = values['--data-dir'] ?? process.env.COLA_DATA_DIR ?? join(homedir(), '.cola');
  const expanded = data === '~' ? homedir() : /^~[\\/]/.test(data) ? join(homedir(), data.slice(2)) : data;
  return { command, account, dataDir: resolve(expanded) };
}

function entry(path) {
  try {
    return lstatSync(path);
  } catch (error) {
    if (error.code === 'ENOENT') return undefined;
    throw error;
  }
}

function directory(path, label, optional = false) {
  const stat = entry(path);
  if (!stat && optional) return false;
  if (!stat?.isDirectory() || stat.isSymbolicLink()) {
    throw new Error(`${label}不存在、不是目录或是符号链接。`);
  }
  return true;
}

function listPayload(base, roots = PAYLOAD, skipMissing = false) {
  const files = [];
  function walk(rel) {
    const file = join(base, rel);
    const stat = entry(file);
    if (!stat && skipMissing) return;
    if (stat?.isFile()) {
      files.push(rel);
    } else if (stat?.isDirectory()) {
      for (const name of readdirSync(file).sort()) {
        if (!name.startsWith('.')) walk(join(rel, name));
      }
    } else {
      throw new Error('安装文件不完整，或包含不支持的链接和特殊文件。');
    }
  }
  roots.forEach(walk);
  return files.sort();
}

function isCurrent(destination, sourceFiles) {
  const targetFiles = listPayload(destination, undefined, true);
  return targetFiles.length === sourceFiles.length && sourceFiles.every((file, index) =>
    file === targetFiles[index] && readFileSync(join(SOURCE, file)).equals(readFileSync(join(destination, file)))
  );
}

function isBuilder(destination) {
  const md = join(destination, 'SKILL.md');
  if (!entry(md)?.isFile()) return false;
  const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(readFileSync(md, 'utf8'));
  return frontmatter?.[1].split(/\r?\n/).includes(`name: ${NAME}`) ?? false;
}

function run({ command, account, dataDir }) {
  if (!entry(dataDir)) throw new Error('没有找到 Cola 数据目录。请先登录 Cola 或用 --data-dir 指定实际目录。');
  const accountsDir = join(realpathSync(dataDir), 'accounts');
  directory(accountsDir, 'Cola 账号根目录');
  const accountDir = join(accountsDir, account);
  directory(accountDir, '指定的 Cola 账号目录');
  const skillsDir = join(accountDir, 'skills');
  const exists = directory(skillsDir, '账号 Skill 目录', true);
  const destination = join(skillsDir, NAME);
  const present = exists && directory(destination, '现有安装', true);
  const sourceFiles = listPayload(SOURCE);

  if (command === 'status') {
    console.log(present ? (isCurrent(destination, sourceFiles) ? '已安装，与当前源文件一致。' : '已安装，与当前源文件不一致。') : '未安装。');
    return;
  }
  if (command === 'install' && present) throw new Error('已存在同名安装，更新请使用 update。');
  if (command === 'update' && (!present || !isBuilder(destination))) throw new Error('没有找到可更新的同名 Skill。');
  if (present && isCurrent(destination, sourceFiles)) {
    console.log('已是当前版本，无需更新。');
    return;
  }
  if (!exists) mkdirSync(skillsDir);
  const staging = mkdtempSync(join(accountDir, `.${NAME}-update-`));
  const staged = join(staging, 'new');
  const backup = join(staging, 'previous');
  let backedUp = false;
  let keepStaging = false;
  try {
    for (const file of sourceFiles) {
      const to = join(staged, file);
      mkdirSync(dirname(to), { recursive: true });
      copyFileSync(join(SOURCE, file), to);
    }
    if (present) {
      renameSync(destination, backup);
      backedUp = true;
    }
    renameSync(staged, destination);
    keepStaging = backedUp;
  } catch (error) {
    if (backedUp) {
      try {
        renameSync(backup, destination);
      } catch {
        keepStaging = true;
        throw new Error('更新和自动恢复均未完成。原副本仍在账号目录的隐藏更新目录内。', { cause: error });
      }
    }
    throw error;
  } finally {
    if (!keepStaging) rmSync(staging, { recursive: true, force: true });
  }
  console.log(present ? '更新完成。旧副本已保存在账号目录的隐藏更新目录内。' : '安装完成。');
  console.log('请在 Cola 的 Skill 设置中确认已启用，然后打开新会话验证。');
}

try {
  const argv = process.argv.slice(2);
  if (argv.includes('--help') || argv.includes('-h')) console.log(HELP.trimEnd());
  else run(args(argv));
} catch (error) {
  // 不把账号标识、目录的绝对路径或 Node 文件系统堆栈打印到可转发日志。
  const message = error.code ? `文件操作未完成（${error.code}）。` : error.message;
  console.error(message);
  if (error instanceof UsageError) console.error(HELP.trimEnd());
  process.exitCode = 1;
}
