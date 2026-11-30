/* Platform bridge for the offline mini-tool. The container injects window.xhs. */
(function () {
  'use strict';

  var clientVersion = null;
  var pendingVersion = null;
  var ALBUM_MIN_VERSION = 9420;
  var WINDOW_MIN_VERSION = 9490;
  var LARGE_IMAGE_CHARS = Math.ceil(100 * 1024 * 4 / 3);

  function miniTool() {
    return window.xhs && window.xhs.miniTool;
  }

  function method(name) {
    var api = miniTool();
    return api && typeof api[name] === 'function';
  }

  function invoke(name, payload, timeout) {
    var api = miniTool();
    if (!api || typeof api[name] !== 'function') {
      return Promise.resolve({ ok: false, reason: 'unavailable' });
    }
    return new Promise(function (resolve) {
      var finished = false;
      var timer = setTimeout(function () {
        finish({ ok: false, reason: 'timeout' });
      }, timeout);
      function finish(result) {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        resolve(result);
      }
      function success(value) {
        finish({ ok: true, value: value });
      }
      function fail(error) {
        finish({ ok: false, reason: 'fail', error: error });
      }
      try {
        var opts = Object.assign({}, payload, { success: success, fail: fail });
        var returned = api[name](opts);
        if (returned && typeof returned.then === 'function') returned.then(success, fail);
      } catch (error) {
        fail(error);
      }
    });
  }

  function versionFrom(launchOptions) {
    var env = launchOptions && launchOptions.miniToolEnv;
    var value = env && env.buildVersion;
    if (typeof value !== 'number' && typeof value !== 'string') return null;
    if (!/^[1-9]\d{6,}$/.test(String(value))) return null;
    var buildVersion = Number(value);
    return Number.isSafeInteger(buildVersion) ? Math.floor(buildVersion / 1000) : null;
  }

  function readVersion() {
    var sync = versionFrom(window.xhs && window.xhs.launchOptions);
    if (sync !== null) clientVersion = sync;
    if (clientVersion !== null) return Promise.resolve(clientVersion);
    if (!pendingVersion) {
      pendingVersion = invoke('getLaunchOptions', {}, 2000).then(function (result) {
        var async = result.ok ? versionFrom(result.value) : null;
        if (clientVersion === null && async !== null) clientVersion = async;
        pendingVersion = null;
        return clientVersion;
      });
    }
    return pendingVersion;
  }

  function nonNegative(value) {
    return typeof value === 'number' && Number.isFinite(value) && value >= 0;
  }

  function visibleRect(rect) {
    return !!(rect && nonNegative(rect.bottom) && rect.width > 0 && rect.height > 0);
  }

  function updateInsets(info) {
    if (!info) return;
    var area = info.safeArea;
    var menu = info.menuButtons || {};
    var bounds = visibleRect(menu.capsule) ? [menu.capsule] : [menu.back, menu.me, menu.share].filter(visibleRect);
    var style = document.documentElement.style;
    var top = area && nonNegative(area.top) ? area.top : null;
    bounds.forEach(function (rect) {
      top = Math.max(top === null ? 0 : top, rect.bottom);
    });
    if (top !== null) style.setProperty('--safe-top', top + 'px');
    if (area && nonNegative(area.bottom) && area.bottom > 0 && nonNegative(info.windowHeight) && info.windowHeight > 0) {
      style.setProperty('--safe-bottom', Math.max(0, info.windowHeight - area.bottom) + 'px');
    }
  }

  async function applySafeArea() {
    if (!method('getWindowInfo')) return;
    var version = await readVersion();
    if (version === null || version < WINDOW_MIN_VERSION) return;
    var result = await invoke('getWindowInfo', {}, 2000);
    if (result.ok) updateInsets(result.value);
  }

  function init() {
    var launch = window.xhs && window.xhs.launchOptions;
    var env = launch && launch.miniToolEnv;
    if (env) updateInsets(env.windowInfo);
    var versionTask = readVersion();
    if (typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(applySafeArea);
    } else {
      applySafeArea();
    }
    return versionTask;
  }

  async function mediaPath(dataUrl, preferTempFile) {
    if (!preferTempFile || !method('writeTempFile') || dataUrl.indexOf('data:') !== 0) return dataUrl;
    var result = await invoke('writeTempFile', { data: dataUrl }, 4000);
    return result.ok && result.value && typeof result.value.filePath === 'string' && result.value.filePath
      ? result.value.filePath : dataUrl;
  }

  async function saveImage(dataUrl) {
    if (!method('saveImageToPhotosAlbum')) return { ok: false, reason: 'unavailable' };
    if (!dataUrl) return { ok: false, reason: 'empty' };
    var version = await readVersion();
    if (version === null || version < ALBUM_MIN_VERSION) return { ok: false, reason: 'version' };
    var path = await mediaPath(dataUrl, dataUrl.length > LARGE_IMAGE_CHARS);
    return invoke('saveImageToPhotosAlbum', { filePath: path }, 60000);
  }

  async function postNote(options) {
    var opts = options || {};
    if (!method('postNote')) return { ok: false, reason: 'unavailable' };
    if (!opts.mediaUrl) return { ok: false, reason: 'no-media' };
    var path = await mediaPath(opts.mediaUrl, true);
    // No pageType is needed for a single image. The app owns the publish flow.
    return invoke('postNote', {
      title: String(opts.title || '').slice(0, 20),
      content: String(opts.content || '').slice(0, 1000),
      mediaInfo: { image_resources: [{ url: path }] }
    }, 120000);
  }

  window.XHS = {
    available: function () { return !!miniTool(); },
    init: init,
    saveImage: saveImage,
    postNote: postNote,
    applySafeArea: applySafeArea
  };
})();
