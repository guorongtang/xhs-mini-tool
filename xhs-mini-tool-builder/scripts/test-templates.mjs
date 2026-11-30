// Exercise browser scripts with deterministic stand-ins. No real platform, files, or network are used.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

const templates = resolve(process.argv[2] ?? resolve(dirname(fileURLToPath(import.meta.url)), '../templates'));
const read = (type, file) => readFileSync(resolve(templates, type, file), 'utf8');
const png = 'data:image/png;base64,iVBORw0KGgo=';
const slow = '慢活回血型';

function clock() {
  const tasks = new Map();
  let index = 0;
  return {
    setTimeout(fn, delay) { tasks.set(++index, { fn, delay }); return index; },
    clearTimeout(id) { tasks.delete(id); },
    fire(delay) {
      const entry = [...tasks.entries()].find(([, value]) => value.delay === delay);
      assert.ok(entry, 'missing scheduled ' + delay);
      tasks.delete(entry[0]);
      entry[1].fn();
    }
  };
}
async function flush() {
  for (let i = 0; i < 12; i++) await Promise.resolve();
}

function bridge(xhs) {
  const window = { xhs };
  const timer = clock();
  const style = new Map();
  const document = { documentElement: { style: { setProperty: (name, value) => style.set(name, value) } } };
  runInNewContext(read('quiz', 'xhs.js'), { window, document, ...timer });
  return { XHS: window.XHS, style, timer };
}

assert.equal(read('quiz', 'xhs.js'), read('image-card', 'xhs.js'), 'templates ship the same bridge');
{
  let album = 0;
  let file = 0;
  let getOptions = 0;
  let post = 0;
  const miniTool = {
    getLaunchOptions({ success }) { getOptions++; success({ miniToolEnv: { buildVersion: '9419999' } }); },
    getWindowInfo() { return Promise.resolve({ windowHeight: 600, safeArea: { top: 30, bottom: 571 }, menuButtons: {
      capsule: { width: 90, height: 30, bottom: 68 }, share: { width: 70, height: 49, bottom: 81 }
    } }); },
    writeTempFile(opts) { file++; assert.match(opts.data, /^data:image/); opts.success({ filePath: 'tmp-card.png' }); },
    saveImageToPhotosAlbum(opts) {
      album++;
      assert.equal(opts.filePath, album === 1 ? png : 'tmp-card.png');
      opts.success({ errMsg: 'ok' });
    },
    postNote(opts) {
      post++;
      assert.equal(opts.title.length, 20);
      assert.equal(opts.content.length, 1000);
      assert.equal(opts.mediaInfo.image_resources[0].url, 'tmp-card.png');
      assert.equal(opts.pageType, undefined);
      opts.success({ errMsg: 'ok' });
    }
  };
  const { XHS, style } = bridge({ miniTool, launchOptions: { miniToolEnv: { buildVersion: '9550007', windowInfo: {
    safeArea: { top: 20 }, menuButtons: { back: { width: 20, height: 18, bottom: 38 } }
  } } } });
  const task = XHS.init();
  assert.equal(style.get('--safe-top'), '38px');
  assert.equal(await task, 9550, 'compilation suffix discarded');
  assert.equal(getOptions, 0, 'prefer synchronous launch options');
  await XHS.applySafeArea();
  assert.equal(style.get('--safe-top'), '68px', 'capsule outranks detached rectangles when present');
  assert.equal(style.get('--safe-bottom'), '29px');
  assert.equal((await XHS.saveImage(png)).ok, true);
  assert.equal(album, 1);
  assert.equal(file, 0);
  const large = 'data:image/png;base64,' + 'A'.repeat(150000);
  assert.equal((await XHS.saveImage(large)).ok, true);
  assert.equal(album, 2);
  assert.equal(file, 1);
  assert.equal((await XHS.postNote({ mediaUrl: png, title: '题'.repeat(30), content: '文'.repeat(1200) })).ok, true);
  assert.equal(post, 1);
  assert.equal(file, 2);
}
{
  let getOptions = 0;
  let tmp = 0;
  const miniTool = {
    getLaunchOptions() { getOptions++; return Promise.resolve({ miniToolEnv: { buildVersion: '9490009' } }); },
    getWindowInfo({ success }) { success({ windowHeight: 600, safeArea: { top: 35, bottom: 590 },
      menuButtons: { capsule: { width: 0, height: 30, bottom: 99 },
        back: { width: 20, height: 20, bottom: 37 }, me: { width: 22, height: 20, bottom: 46 } }
    }); },
    writeTempFile({ fail }) { tmp++; fail('sample-writable-file-failed'); },
    postNote({ mediaInfo: { image_resources } }) { assert.equal(image_resources[0].url, png); }
  };
  const { XHS, style, timer } = bridge({ miniTool });
  assert.equal(await XHS.init(), 9490);
  await XHS.applySafeArea();
  assert.equal(style.get('--safe-top'), '46px');
  assert.equal(style.get('--safe-bottom'), '10px');
  assert.equal(getOptions, 1, 'concurrent version reads deduplicate');
  const postNote = XHS.postNote({ mediaUrl: png });
  await flush();
  assert.equal(tmp, 1);
  timer.fire(120000);
  assert.equal((await postNote).reason, 'timeout');
}
for (const buildVersion of [undefined, '9.42.0', '9419999', Number.MAX_SAFE_INTEGER + 1]) {
  let called = 0;
  const miniTool = { getWindowInfo() { called++; }, saveImageToPhotosAlbum() { called++; } };
  const { XHS } = bridge({ miniTool, launchOptions: { miniToolEnv: { buildVersion } } });
  assert.equal((await XHS.saveImage(png)).reason, 'version');
  await XHS.applySafeArea();
  assert.equal(called, 0, 'unknown or old versions should not cross gates');
}
{
  let album = 0;
  let windows = 0;
  const miniTool = {
    getWindowInfo() { windows++; },
    saveImageToPhotosAlbum({ fail }) { album++; fail('permission-denied'); }
  };
  const { XHS } = bridge({ miniTool, launchOptions: { miniToolEnv: { buildVersion: 9420007 } } });
  assert.equal((await XHS.saveImage(png)).reason, 'fail');
  await XHS.applySafeArea();
  assert.equal(album, 1, 'album API is allowed at 9.42.0');
  assert.equal(windows, 0, 'window API still requires 9.49.0');
}
{
  const { XHS } = bridge(undefined);
  assert.equal(XHS.available(), false);
  assert.equal((await XHS.saveImage(png)).reason, 'unavailable');
}

function boot(type, options = {}) {
  const html = read(type, 'index.html');
  assert.match(html, /<link rel="stylesheet" href="\.\/app\.css">/);
  assert.match(html, /<script defer src="\.\/xhs\.js"><\/script>/);
  assert.match(read(type, 'app.css'), /--safe-top: var\(--safe-area-inset-top, 0px\);/);
  assert.match(read(type, 'app.css'), /@supports \(padding-top: env\(safe-area-inset-top\)\)/);
  const timer = clock();
  const ids = new Map();
  const images = [];
  const calls = [];
  let imageDrawFailure = false;
  let currentData = png;
  const nop = () => {};
  function element(attrs = {}) {
    const listeners = new Map();
    const classes = new Set();
    let text = '';
    return {
      hidden: false, disabled: false, children: [], style: {}, value: '', ...attrs,
      classList: {
        add: key => classes.add(key), remove: key => classes.delete(key), contains: key => classes.has(key),
        toggle: (key, flag) => flag ? classes.add(key) : classes.delete(key)
      },
      addEventListener: (name, fn) => { listeners.set(name, fn); },
      dispatch: (name, event = {}) => listeners.get(name)?.(event),
      click: () => listeners.get('click')?.({}),
      appendChild(value) { this.children.push(value); },
      getAttribute(name) { return this[name]; },
      setAttribute(name, value) { this[name] = value; },
      set textContent(value) { text = value; this.children.length = 0; },
      get textContent() { return text; }
    };
  }
  for (const match of html.matchAll(/<[^>]*\bid="([^"]+)"[^>]*>/g)) {
    const [tag, id] = match;
    ids.set(id, element({ disabled: /\bdisabled\b/.test(tag), hidden: /\bhidden\b/.test(tag) }));
  }
  const get = id => ids.get(id);
  const chips = ['none', 'warm', 'mono'].map(filter => element({ disabled: true, 'data-filter': filter }));
  const ctx = {
    filter: 'none', createLinearGradient: () => ({ addColorStop: nop }), measureText: s => ({ width: s.length * 10 }),
    drawImage: () => { if (imageDrawFailure) throw new Error('test-canvas-draw-error'); },
    setTransform: nop, clearRect: nop, fillRect: nop, beginPath: nop, arc: nop, fill: nop,
    fillText: nop, moveTo: nop, lineTo: nop, quadraticCurveTo: nop, closePath: nop
  };
  const canvas = get('cardCanvas');
  Object.assign(canvas, { width: 1080, height: 1440, getContext: () => options.noContext ? null : ctx, toDataURL: () => currentData });
  const document = Object.assign(element(), {
    readyState: 'loading',
    getElementById: get,
    querySelectorAll: name => name === '.chip' ? chips : [],
    createElement: name => name === 'canvas' ? { getContext: () => ctx } : element()
  });
  const window = Object.assign(element(), { scrollTo: nop, XHS: options.noBridge ? undefined : {
    available: () => true, init: nop, applySafeArea: nop,
    saveImage: media => { calls.push(['save', media]); return Promise.resolve({ ok: true }); },
    postNote: payload => { calls.push(['post', payload]); return Promise.resolve({ ok: false, reason: 'timeout' }); }
  } });
  const context = { window, document, ...timer,
    URL: { createObjectURL: () => 'blob:test-photo', revokeObjectURL: nop },
    Image: class { constructor() { images.push(this); this.width = 400; this.height = 800; } } };
  if (type === 'quiz' && !options.noData) runInNewContext(read(type, 'data.js'), context);
  runInNewContext(read(type, 'app.js'), context);
  return {
    get, calls, chips, images, complete: () => document.dispatch('DOMContentLoaded'),
    setData: value => { currentData = value; },
    setImageDrawFailure: value => { imageDrawFailure = value; }
  };
}
function answerQuiz(app) {
  app.get('startBtn').click();
  for (const choice of [2, 2, 2, 2, 2, 0]) app.get('options').children[choice].click();
  assert.equal(app.get('resultName').textContent, slow);
}
{
  const quiz = boot('quiz');
  assert.equal(quiz.get('startBtn').disabled, true);
  quiz.complete();
  assert.equal(quiz.get('startBtn').disabled, false);
  assert.equal(quiz.get('startupStatus').hidden, true);
  answerQuiz(quiz);
  assert.equal(quiz.get('cardWrap').hidden, false);
  quiz.setData('data:,');
  quiz.get('saveBtn').click();
  quiz.get('postBtn').click();
  assert.deepEqual(quiz.calls, []);
  quiz.setData(png);
  quiz.get('saveBtn').click();
  await flush();
  assert.equal(quiz.get('toast').textContent, '已保存到相册');
  quiz.get('postBtn').click();
  await flush();
  assert.match(quiz.get('toast').textContent, /未确认/);
  assert.equal(quiz.calls.length, 2);
  quiz.get('restartBtn').click();
  assert.equal(quiz.get('screenIntro').hidden, false);
}
{
  const quiz = boot('quiz', { noContext: true });
  quiz.complete();
  answerQuiz(quiz);
  assert.equal(quiz.get('saveBtn').hidden, true);
  assert.equal(quiz.get('postBtn').disabled, true);
  quiz.get('postBtn').click();
  assert.deepEqual(quiz.calls, []);
}
{
  const quiz = boot('quiz', { noData: true });
  quiz.complete();
  assert.equal(quiz.get('startBtn').disabled, true);
  assert.match(quiz.get('startupStatus').textContent, /加载失败/);
}
{
  const card = boot('image-card');
  assert.equal(card.get('pickBtn').disabled, true);
  card.complete();
  assert.equal(card.get('pickBtn').disabled, false);
  assert.equal(card.get('saveBtn').disabled, true, 'placeholder not exportable');
  const select = () => {
    card.get('fileInput').files = [{ type: 'image/png' }];
    card.get('fileInput').dispatch('change');
  };
  select();
  assert.equal(card.get('saveBtn').disabled, true);
  assert.match(card.get('cardStatus').textContent, /读取/);
  card.images.at(-1).onload();
  assert.equal(card.get('saveBtn').disabled, false);
  card.setData('data:image/png;base64,');
  card.get('saveBtn').click();
  card.get('postBtn').click();
  assert.deepEqual(card.calls, []);
  card.setData(png);
  card.get('saveBtn').click();
  await flush();
  card.get('postBtn').click();
  await flush();
  assert.equal(card.calls.length, 2);
  assert.match(card.get('toast').textContent, /未确认/);
  select();
  assert.equal(card.get('saveBtn').disabled, true);
  card.get('saveBtn').click();
  assert.equal(card.calls.length, 2, 'previous photo cannot be exported during replacement');
  card.setImageDrawFailure(true);
  card.images.at(-1).onload();
  assert.equal(card.get('saveBtn').disabled, true);
  assert.match(card.get('cardStatus').textContent, /渲染失败/);
  card.get('postBtn').click();
  assert.equal(card.calls.length, 2);
  card.setImageDrawFailure(false);
  select();
  const previous = card.images.at(-1);
  select();
  const latest = card.images.at(-1);
  previous.onload();
  assert.equal(card.get('saveBtn').disabled, true, 'stale image completion cannot unlock output');
  latest.onload();
  assert.equal(card.get('saveBtn').disabled, false, 'successful replacement recovers controls');
}
{
  const card = boot('image-card', { noContext: true });
  card.complete();
  assert.equal(card.get('pickBtn').disabled, true);
  assert.match(card.get('startupStatus').textContent, /无法使用 Canvas/);
}
console.log('PASS: 两模板容器桥接、版本门槛、安全区、媒体与超时、静态首屏、答题、选图及画布退化。');
