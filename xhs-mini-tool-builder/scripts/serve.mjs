#!/usr/bin/env node
// serve.mjs — 零依赖静态预览服务器（默认服务 dist，无 dist 时服务 src）。
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';

const HELP = `用法: node scripts/serve.mjs --project <dir> [--port 4173] [--host 127.0.0.1]

本地预览小工具（不是真机容器，window.xhs 通常不存在，需自行降级）：
  - 优先服务 <dir>/dist，不存在时服务 <dir>/src
  - 防目录穿越，正确 Content-Type，目录自动找 index.html
  - 不联网、不打开浏览器，Ctrl+C 结束

选项:
  --project <dir>  项目目录
  --port <n>       端口，默认 4173
  --host <host>    监听地址，默认 127.0.0.1
  -h, --help       显示帮助
`;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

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

function main() {
  const flags = parseArgs(process.argv.slice(2));
  if (flags.help) {
    process.stdout.write(HELP);
    return;
  }
  if (!flags.project || flags.project === true) fail('缺少 --project <dir>');

  const project = resolve(process.cwd(), String(flags.project));
  const dist = join(project, 'dist');
  const src = join(project, 'src');
  const root = existsSync(dist) && statSync(dist).isDirectory() ? dist : src;
  if (!existsSync(root) || !statSync(root).isDirectory()) {
    fail(`找不到可服务的目录: 既没有 ${dist} 也没有 ${src}，请先 build`);
  }
  if (!existsSync(join(root, 'index.html'))) fail(`${root} 缺少 index.html`);

  const port = flags.port && flags.port !== true ? Number(flags.port) : 4173;
  if (!Number.isInteger(port) || port < 1 || port > 65535) fail(`--port 不合法: ${flags.port}`);
  const host = flags.host && flags.host !== true ? String(flags.host) : '127.0.0.1';

  const server = createServer((req, res) => {
    let pathname;
    try {
      pathname = decodeURIComponent(new URL(req.url || '/', 'http://localhost').pathname);
    } catch {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('400 Bad Request');
      return;
    }
    let filePath = resolve(root, `.${pathname}`);
    if (filePath !== root && !filePath.startsWith(root + sep)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('403 Forbidden');
      return;
    }
    if (existsSync(filePath) && statSync(filePath).isDirectory()) filePath = join(filePath, 'index.html');
    if (!existsSync(filePath) || !statSync(filePath).isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('404 Not Found');
      return;
    }
    const type = MIME[extname(filePath).toLowerCase()] || 'application/octet-stream';
    const body = readFileSync(filePath);
    res.writeHead(200, {
      'Content-Type': type,
      'Content-Length': body.length,
      'Cache-Control': 'no-store',
    });
    if (req.method === 'HEAD') res.end();
    else res.end(body);
  });

  server.on('error', (error) => {
    if (error.code === 'EADDRINUSE') fail(`端口 ${port} 已被占用，换一个 --port`);
    fail(error.message);
  });

  server.listen(port, host, () => {
    process.stdout.write(
      `静态预览已启动\n  root: ${root}\n  url:  http://${host}:${port}/\n  (这是普通浏览器环境，window.xhs 不存在属正常；停止按 Ctrl+C)\n`,
    );
  });
}

try {
  main();
} catch (error) {
  fail(error && error.message ? error.message : String(error));
}
