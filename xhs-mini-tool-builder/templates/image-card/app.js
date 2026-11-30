(function () {
  'use strict';

  var W = 1080;
  var H = 1440;
  var FONT = '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';

  var FILTERS = {
    none: { label: '原图', css: '' },
    warm: { label: '暖色', css: 'sepia(0.28) saturate(1.18) contrast(1.02)' },
    mono: { label: '黑白', css: 'grayscale(1) contrast(1.05)' }
  };

  function byId(id) {
    return document.getElementById(id);
  }

  var canvas = byId('cardCanvas');
  var ctx = null;

  var els = {
    emptyState: byId('emptyState'),
    pickBtn: byId('pickBtn'),
    fileInput: byId('fileInput'),
    startupStatus: byId('startupStatus'),
    cardStatus: byId('cardStatus'),
    filterHint: byId('filterHint'),
    titleInput: byId('titleInput'),
    signInput: byId('signInput'),
    saveBtn: byId('saveBtn'),
    postBtn: byId('postBtn'),
    toast: byId('toast')
  };

  var state = {
    image: null,
    filter: 'none',
    offsetX: 0,
    offsetY: 0,
    dragging: false,
    lastX: 0,
    lastY: 0,
    supportsFilter: true,
    ready: false,
    cardReady: false,
    loadingImage: false,
    busy: false,
    toastTimer: null,
    pendingUrl: '',
    loadToken: 0
  };

  function toast(message) {
    if (!els.toast) return;
    els.toast.textContent = message;
    els.toast.classList.add('is-show');
    if (state.toastTimer) clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function () {
      els.toast.classList.remove('is-show');
      state.toastTimer = null;
    }, 2600);
  }

  function trim(value) {
    return String(value || '').replace(/^\s+|\s+$/g, '');
  }

  function detectFilterSupport() {
    try {
      var probe = document.createElement('canvas');
      probe.width = 1;
      probe.height = 1;
      var probeCtx = probe.getContext('2d');
      if (!probeCtx || !('filter' in probeCtx)) return false;
      probeCtx.filter = 'grayscale(1)';
      return probeCtx.filter === 'grayscale(1)';
    } catch (e) {
      return false;
    }
  }

  function wrapText(context, text, maxWidth, maxLines) {
    var chars = String(text || '').split('');
    var lines = [];
    var line = '';
    for (var i = 0; i < chars.length; i += 1) {
      var test = line + chars[i];
      if (context.measureText(test).width > maxWidth && line) {
        lines.push(line);
        line = chars[i];
      } else {
        line = test;
      }
    }
    if (line) lines.push(line);

    if (maxLines && lines.length > maxLines) {
      lines = lines.slice(0, maxLines);
      var last = lines[maxLines - 1];
      while (last.length > 1 && context.measureText(last + '…').width > maxWidth) {
        last = last.slice(0, last.length - 1);
      }
      lines[maxLines - 1] = last + '…';
    }
    return lines;
  }

  function drawPlaceholder(context) {
    var gradient = context.createLinearGradient(0, 0, W, H);
    gradient.addColorStop(0, '#f6d9c5');
    gradient.addColorStop(0.55, '#e7c5d8');
    gradient.addColorStop(1, '#c9d9ee');
    context.fillStyle = gradient;
    context.fillRect(0, 0, W, H);

    context.beginPath();
    context.arc(860, 260, 250, 0, Math.PI * 2);
    context.fillStyle = 'rgba(255,255,255,0.22)';
    context.fill();

    context.beginPath();
    context.arc(180, 1180, 300, 0, Math.PI * 2);
    context.fillStyle = 'rgba(255,255,255,0.16)';
    context.fill();
  }

  function drawPhoto(context) {
    var image = state.image;
    if (!image) return;

    var scale = Math.max(W / image.width, H / image.height);
    var drawWidth = image.width * scale;
    var drawHeight = image.height * scale;
    var x = (W - drawWidth) / 2 + state.offsetX;
    var y = (H - drawHeight) / 2 + state.offsetY;

    context.fillStyle = '#efe6da';
    context.fillRect(0, 0, W, H);

    var filter = FILTERS[state.filter] || FILTERS.none;
    if (state.supportsFilter && filter.css) {
      context.filter = filter.css;
    }
    context.drawImage(image, x, y, drawWidth, drawHeight);
    if (state.supportsFilter) context.filter = 'none';
  }

  function drawText(context) {
    var title = trim(els.titleInput.value);
    var sign = trim(els.signInput.value);
    if (!title && !sign) return;

    var gradient = context.createLinearGradient(0, H - 620, 0, H);
    gradient.addColorStop(0, 'rgba(0,0,0,0)');
    gradient.addColorStop(0.55, 'rgba(0,0,0,0.26)');
    gradient.addColorStop(1, 'rgba(0,0,0,0.68)');
    context.fillStyle = gradient;
    context.fillRect(0, H - 620, W, 620);

    context.shadowColor = 'rgba(0,0,0,0.32)';
    context.shadowBlur = 14;
    context.shadowOffsetY = 2;

    if (title) {
      context.fillStyle = '#FFFFFF';
      context.font = '700 72px ' + FONT;
      context.textAlign = 'left';
      var lines = wrapText(context, title, 940, 3);
      var lineHeight = 92;
      var lastBaseline = 1230;
      for (var i = 0; i < lines.length; i += 1) {
        var baseline = lastBaseline - (lines.length - 1 - i) * lineHeight;
        context.fillText(lines[i], 64, baseline);
      }
    }

    if (sign) {
      context.fillStyle = 'rgba(255,255,255,0.9)';
      context.font = '400 38px ' + FONT;
      context.textAlign = 'right';
      context.fillText(sign, 1016, 1352);
      context.textAlign = 'left';
    }

    context.shadowColor = 'rgba(0,0,0,0)';
    context.shadowBlur = 0;
    context.shadowOffsetY = 0;
  }

  function draw() {
    var rendered = false;
    if (ctx && canvas.width && canvas.height) {
      try {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, W, H);
        if (state.supportsFilter) ctx.filter = 'none';
        if (state.image) {
          drawPhoto(ctx);
        } else {
          drawPlaceholder(ctx);
        }
        drawText(ctx);
        rendered = true;
      } catch (e) {}
    }

    state.cardReady = rendered && !!state.image;
    updatePreview();
    return rendered;
  }

  function clampOffsets() {
    var image = state.image;
    if (!image) return;
    var scale = Math.max(W / image.width, H / image.height);
    var drawWidth = image.width * scale;
    var drawHeight = image.height * scale;
    var maxX = Math.max(0, (drawWidth - W) / 2);
    var maxY = Math.max(0, (drawHeight - H) / 2);
    state.offsetX = Math.max(-maxX, Math.min(maxX, state.offsetX));
    state.offsetY = Math.max(-maxY, Math.min(maxY, state.offsetY));
  }

  function updateButtons() {
    var canExport = state.ready && state.cardReady && !state.loadingImage && !state.busy;
    els.saveBtn.disabled = !canExport;
    els.postBtn.disabled = !canExport;
  }

  function updatePreview() {
    els.emptyState.hidden = state.cardReady;
    var message = state.loadingImage ? '正在读取图片…' : '';
    if (!message && state.image && !state.cardReady) {
      message = '图片渲染失败，请更换图片后重试。';
    }
    els.cardStatus.textContent = message;
    els.cardStatus.hidden = !message;
    updateButtons();
  }

  function setBusy(value) {
    state.busy = value;
    updateButtons();
  }

  function revoke(url) {
    if (!url) return;
    try {
      URL.revokeObjectURL(url);
    } catch (e) {}
  }

  function finishLoad(token, image) {
    if (state.loadToken !== token) return;
    revoke(state.pendingUrl);
    state.pendingUrl = '';
    state.loadingImage = false;
    if (!image || !(image.width > 0) || !(image.height > 0)) {
      updatePreview();
      toast('图片读取失败，请换一张');
      return;
    }

    state.image = image;
    state.offsetX = 0;
    state.offsetY = 0;
    els.pickBtn.textContent = '更换图片';
    draw();
  }

  function decodeImage(source, token) {
    if (state.loadToken !== token) return;
    try {
      var image = new Image();
      image.onload = function () { finishLoad(token, image); };
      image.onerror = function () { finishLoad(token, null); };
      image.src = source;
    } catch (e) {
      finishLoad(token, null);
    }
  }

  function loadWithFileReader(file, token) {
    try {
      var reader = new FileReader();
      reader.onload = function () { decodeImage(reader.result, token); };
      reader.onerror = reader.onabort = function () { finishLoad(token, null); };
      reader.readAsDataURL(file);
    } catch (e) {
      finishLoad(token, null);
    }
  }

  function loadFile(file) {
    if (!state.ready || !file) return;
    if (file.type && file.type.indexOf('image/') !== 0) {
      toast('请选择图片文件');
      return;
    }

    state.loadToken += 1;
    var token = state.loadToken;
    revoke(state.pendingUrl);
    state.pendingUrl = '';
    state.loadingImage = true;
    updatePreview();

    var objectUrl = '';
    try {
      objectUrl = URL.createObjectURL(file);
    } catch (e) {
      objectUrl = '';
    }

    if (!objectUrl) {
      loadWithFileReader(file, token);
      return;
    }

    state.pendingUrl = objectUrl;
    decodeImage(objectUrl, token);
  }

  function startDrag(x, y) {
    if (!state.cardReady || state.loadingImage) return;
    state.dragging = true;
    state.lastX = x;
    state.lastY = y;
    if (canvas) canvas.classList.add('is-dragging');
  }

  function moveDrag(x, y) {
    if (!state.dragging || !state.image || state.loadingImage) return;
    var rect = canvas.getBoundingClientRect();
    if (!rect.width) return;
    var ratio = W / rect.width;
    state.offsetX += (x - state.lastX) * ratio;
    state.offsetY += (y - state.lastY) * ratio;
    state.lastX = x;
    state.lastY = y;
    clampOffsets();
    draw();
  }

  function endDrag() {
    if (!state.dragging) return;
    state.dragging = false;
    if (canvas) canvas.classList.remove('is-dragging');
  }

  function setFilter(key, silent) {
    if (!FILTERS[key]) return;
    if (key !== 'none' && !state.supportsFilter) {
      if (!silent) toast('当前环境不支持滤镜，已使用原图');
      return;
    }
    state.filter = key;
    var chips = document.querySelectorAll('.chip');
    for (var i = 0; i < chips.length; i += 1) {
      var chip = chips[i];
      var active = chip.getAttribute('data-filter') === key;
      chip.classList.toggle('is-active', active);
      chip.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
    draw();
  }

  function exportDataUrl() {
    if (!state.cardReady || !canvas.width || !canvas.height || typeof canvas.toDataURL !== 'function') return '';
    try {
      var dataUrl = canvas.toDataURL('image/png');
      var prefix = 'data:image/png;base64,';
      return dataUrl.indexOf(prefix) === 0 && dataUrl.length > prefix.length ? dataUrl : '';
    } catch (e) {
      return '';
    }
  }

  function handleSave() {
    if (els.saveBtn.disabled) return;
    if (!window.XHS || !window.XHS.available()) {
      toast('当前环境不支持直接保存，可截图保存');
      return;
    }
    var dataUrl = exportDataUrl();
    if (!dataUrl) {
      toast('图片导出失败，可截图保存');
      return;
    }
    setBusy(true);
    window.XHS.saveImage(dataUrl).then(function (res) {
      setBusy(false);
      if (res && res.ok) {
        toast('已保存到相册');
      } else {
        toast('保存未完成，可截图保存');
      }
    }, function () {
      setBusy(false);
      toast('保存未完成，可截图保存');
    });
  }

  function handlePost() {
    if (els.postBtn.disabled) return;
    if (!window.XHS || !window.XHS.available()) {
      toast('当前环境不支持直接发笔记，可截图后手动发布');
      return;
    }
    var dataUrl = exportDataUrl();
    if (!dataUrl) {
      toast('图片导出失败，可截图后手动发布');
      return;
    }

    var title = trim(els.titleInput.value) || '我的图片卡片';
    if (title.length > 20) title = title.slice(0, 20);
    var sign = trim(els.signInput.value);
    var content = '做了一张图片卡片。' + (sign ? '落款：' + sign + '。' : '') + '图片在本机生成。';

    setBusy(true);
    window.XHS.postNote({
      title: title,
      content: content,
      mediaUrl: dataUrl
    }).then(function (res) {
      setBusy(false);
      if (res && res.ok) {
        toast('发布页操作已返回，笔记状态以小红书为准');
      } else if (res && res.reason === 'timeout') {
        toast('发布状态未确认，请先查看小红书发布页');
      } else {
        toast('未能打开发布页，可截图后手动发布');
      }
    }, function () {
      setBusy(false);
      toast('未能打开发布页，可截图后手动发布');
    });
  }

  function bind() {
    els.pickBtn.addEventListener('click', function () {
      els.fileInput.click();
    });

    els.fileInput.addEventListener('change', function () {
      var file = els.fileInput.files && els.fileInput.files[0];
      els.fileInput.value = '';
      loadFile(file);
    });

    els.titleInput.addEventListener('input', draw);
    els.signInput.addEventListener('input', draw);

    els.saveBtn.addEventListener('click', handleSave);
    els.postBtn.addEventListener('click', handlePost);

    var chips = document.querySelectorAll('.chip');
    for (var i = 0; i < chips.length; i += 1) {
      (function (chip) {
        chip.addEventListener('click', function () {
          setFilter(chip.getAttribute('data-filter'), false);
        });
      })(chips[i]);
    }

    if (window.PointerEvent) {
      canvas.addEventListener('pointerdown', function (event) {
        if (!state.image) return;
        startDrag(event.clientX, event.clientY);
        if (canvas.setPointerCapture) {
          try {
            canvas.setPointerCapture(event.pointerId);
          } catch (e) {}
        }
        event.preventDefault();
      });
      window.addEventListener('pointermove', function (event) {
        if (!state.dragging) return;
        moveDrag(event.clientX, event.clientY);
        event.preventDefault();
      });
      window.addEventListener('pointerup', endDrag);
      window.addEventListener('pointercancel', endDrag);
    } else {
      canvas.addEventListener('mousedown', function (event) {
        startDrag(event.clientX, event.clientY);
        event.preventDefault();
      });
      window.addEventListener('mousemove', function (event) {
        moveDrag(event.clientX, event.clientY);
      });
      window.addEventListener('mouseup', endDrag);
      canvas.addEventListener('touchstart', function (event) {
        if (!event.touches || !event.touches.length) return;
        startDrag(event.touches[0].clientX, event.touches[0].clientY);
        event.preventDefault();
      }, { passive: false });
      window.addEventListener('touchmove', function (event) {
        if (!state.dragging || !event.touches || !event.touches.length) return;
        moveDrag(event.touches[0].clientX, event.touches[0].clientY);
        event.preventDefault();
      }, { passive: false });
      window.addEventListener('touchend', endDrag);
      window.addEventListener('touchcancel', endDrag);
    }

    var resizeTimer = null;
    window.addEventListener('resize', function () {
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        if (window.XHS && window.XHS.applySafeArea) window.XHS.applySafeArea();
        resizeTimer = null;
      }, 200);
    });
  }

  function init() {
    if (window.XHS && window.XHS.init) {
      window.XHS.init();
    }

    try {
      if (canvas && typeof canvas.getContext === 'function') ctx = canvas.getContext('2d');
    } catch (e) {}
    state.supportsFilter = !!ctx && detectFilterSupport();
    if (!ctx || !draw()) {
      els.startupStatus.textContent = '当前环境无法使用 Canvas，暂时不能生成图片。';
      return;
    }
    if (!state.supportsFilter) {
      if (els.filterHint) els.filterHint.hidden = false;
    }

    bind();
    state.ready = true;
    els.pickBtn.disabled = false;
    els.fileInput.disabled = false;
    els.titleInput.disabled = false;
    els.signInput.disabled = false;
    els.startupStatus.hidden = true;
    var chips = document.querySelectorAll('.chip');
    for (var i = 0; i < chips.length; i += 1) {
      chips[i].disabled = !state.supportsFilter && chips[i].getAttribute('data-filter') !== 'none';
    }
    updateButtons();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
