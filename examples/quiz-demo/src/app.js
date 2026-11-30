(function () {
  'use strict';

  var quiz = window.QUIZ_DATA;
  var FONT = '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';

  function byId(id) {
    return document.getElementById(id);
  }

  var els = {
    intro: byId('screenIntro'),
    startBtn: byId('startBtn'),
    startupStatus: byId('startupStatus'),
    quizScreen: byId('screenQuiz'),
    resultScreen: byId('screenResult'),
    counter: byId('counter'),
    progressBar: byId('progressBar'),
    qcount: byId('qcount'),
    questionText: byId('questionText'),
    options: byId('options'),
    backBtn: byId('backBtn'),
    resultName: byId('resultName'),
    resultDesc: byId('resultDesc'),
    resultTags: byId('resultTags'),
    cardWrap: byId('cardWrap'),
    cardCanvas: byId('cardCanvas'),
    cardStatus: byId('cardStatus'),
    saveBtn: byId('saveBtn'),
    postBtn: byId('postBtn'),
    restartBtn: byId('restartBtn'),
    toast: byId('toast')
  };

  var state = {
    index: 0,
    answers: [],
    result: null,
    cardReady: false,
    busy: false,
    toastTimer: null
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

  function showScreen(name) {
    els.intro.hidden = name !== 'intro';
    els.quizScreen.hidden = name !== 'quiz';
    els.resultScreen.hidden = name !== 'result';
    els.counter.hidden = name !== 'quiz';
    try {
      window.scrollTo(0, 0);
    } catch (e) {}
  }

  function resetAnswers() {
    state.answers = [];
    for (var i = 0; i < quiz.questions.length; i += 1) {
      state.answers.push(null);
    }
  }

  function start() {
    resetAnswers();
    state.index = 0;
    state.result = null;
    state.cardReady = false;
    renderQuestion();
  }

  function renderQuestion() {
    showScreen('quiz');
    var total = quiz.questions.length;
    var question = quiz.questions[state.index];

    els.qcount.textContent = '第 ' + (state.index + 1) + ' 题 / 共 ' + total + ' 题';
    els.counter.textContent = (state.index + 1) + ' / ' + total;
    els.progressBar.style.width = ((state.index + 1) / total * 100) + '%';
    els.questionText.textContent = question.q;
    els.options.textContent = '';

    question.options.forEach(function (option, optionIndex) {
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'option';
      button.textContent = option.label;
      if (state.answers[state.index] === optionIndex) {
        button.classList.add('is-selected');
      }
      button.addEventListener('click', function () {
        choose(optionIndex);
      });
      els.options.appendChild(button);
    });

    els.backBtn.hidden = state.index === 0;
  }

  function choose(optionIndex) {
    state.answers[state.index] = optionIndex;
    if (state.index < quiz.questions.length - 1) {
      state.index += 1;
      renderQuestion();
      return;
    }
    state.result = pickResult(computeScores());
    renderResult();
  }

  function goBack() {
    if (state.index === 0) return;
    state.index -= 1;
    renderQuestion();
  }

  function computeScores() {
    var scores = {};
    quiz.results.forEach(function (result) {
      scores[result.key] = 0;
    });

    quiz.questions.forEach(function (question, questionIndex) {
      var answer = state.answers[questionIndex];
      if (answer === null || answer === undefined) return;
      var option = question.options[answer];
      if (!option || !option.scores) return;
      Object.keys(option.scores).forEach(function (key) {
        if (scores[key] === undefined) return;
        scores[key] += Number(option.scores[key]) || 0;
      });
    });

    return scores;
  }

  function pickResult(scores) {
    var best = quiz.results[0];
    quiz.results.forEach(function (result) {
      if ((scores[result.key] || 0) > (scores[best.key] || 0)) {
        best = result;
      }
    });
    return best;
  }

  function renderResult() {
    var result = state.result;
    if (!result) return;

    showScreen('result');
    els.resultName.textContent = result.name;
    els.resultDesc.textContent = result.desc;

    els.resultTags.textContent = '';
    result.tags.forEach(function (tag) {
      var chip = document.createElement('span');
      chip.className = 'tag';
      chip.textContent = tag;
      els.resultTags.appendChild(chip);
    });

    state.cardReady = false;
    try {
      state.cardReady = drawCard(result);
    } catch (e) {}
    els.cardWrap.hidden = !state.cardReady;
    els.cardStatus.hidden = state.cardReady;
    els.saveBtn.hidden = !state.cardReady;
    els.postBtn.hidden = !state.cardReady;
    setBusy(state.busy);
  }

  function roundRect(ctx, x, y, width, height, radius) {
    var r = Math.min(radius, width / 2, height / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + width - r, y);
    ctx.quadraticCurveTo(x + width, y, x + width, y + r);
    ctx.lineTo(x + width, y + height - r);
    ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
    ctx.lineTo(x + r, y + height);
    ctx.quadraticCurveTo(x, y + height, x, y + height - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function wrapText(ctx, text, maxWidth) {
    var chars = String(text || '').split('');
    var lines = [];
    var line = '';
    for (var i = 0; i < chars.length; i += 1) {
      var test = line + chars[i];
      if (ctx.measureText(test).width > maxWidth && line) {
        lines.push(line);
        line = chars[i];
      } else {
        line = test;
      }
    }
    if (line) lines.push(line);
    return lines;
  }

  function pad2(value) {
    return value < 10 ? '0' + value : String(value);
  }

  function dateText() {
    var now = new Date();
    return now.getFullYear() + '.' + pad2(now.getMonth() + 1) + '.' + pad2(now.getDate());
  }

  function drawCard(result) {
    var canvas = els.cardCanvas;
    if (!canvas || !canvas.width || !canvas.height || typeof canvas.getContext !== 'function') return false;
    var ctx = canvas.getContext('2d');
    if (!ctx) return false;

    var W = canvas.width;
    var H = canvas.height;
    var colors = result.colors || ['#F2704B', '#F6B26B'];
    var ink = result.ink || '#FFFFFF';
    var soft = result.soft || 'rgba(255,255,255,0.82)';

    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#FBF5EC';
    ctx.fillRect(0, 0, W, H);

    var gradient = ctx.createLinearGradient(0, 0, W, 660);
    gradient.addColorStop(0, colors[0]);
    gradient.addColorStop(1, colors[1]);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, W, 660);

    ctx.beginPath();
    ctx.arc(930, 80, 200, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(100, 620, 140, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fill();

    ctx.textAlign = 'left';
    ctx.fillStyle = soft;
    ctx.font = '500 28px ' + FONT;
    ctx.fillText(String(quiz.brand || ''), 64, 96);

    ctx.fillStyle = soft;
    ctx.font = '400 26px ' + FONT;
    ctx.fillText('WEEKEND ENERGY', 64, 146);

    ctx.fillStyle = ink;
    ctx.font = '400 40px ' + FONT;
    var titleLines = wrapText(ctx, quiz.title, 880);
    ctx.fillText(titleLines[0] || '', 64, 214);

    var nameSize = 108;
    ctx.fillStyle = ink;
    ctx.font = '700 ' + nameSize + 'px ' + FONT;
    while (ctx.measureText(result.name).width > 900 && nameSize > 64) {
      nameSize -= 4;
      ctx.font = '700 ' + nameSize + 'px ' + FONT;
    }
    ctx.fillText(result.name, 64, 382);

    ctx.fillStyle = soft;
    ctx.font = '400 32px ' + FONT;
    ctx.fillText(String(result.short || ''), 64, 448);

    ctx.fillStyle = soft;
    ctx.fillRect(64, 496, 96, 3);

    ctx.fillStyle = '#3B372F';
    ctx.font = '400 40px ' + FONT;
    var descLines = wrapText(ctx, result.desc, 952);
    var lineHeight = 64;
    var startY = 752;
    for (var i = 0; i < descLines.length; i += 1) {
      ctx.fillText(descLines[i], 64, startY + i * lineHeight);
    }

    var tagY = Math.max(startY + descLines.length * lineHeight + 52, 1000);
    var tagX = 64;
    ctx.font = '500 30px ' + FONT;
    result.tags.forEach(function (tag) {
      var tagWidth = ctx.measureText(tag).width + 56;
      roundRect(ctx, tagX, tagY, tagWidth, 60, 30);
      ctx.fillStyle = 'rgba(34,32,29,0.07)';
      ctx.fill();
      ctx.fillStyle = '#4A443A';
      ctx.fillText(tag, tagX + 28, tagY + 40);
      tagX += tagWidth + 18;
    });

    ctx.fillStyle = 'rgba(34,32,29,0.12)';
    ctx.fillRect(64, 1278, 952, 1);

    ctx.fillStyle = '#8A8378';
    ctx.font = '400 28px ' + FONT;
    ctx.fillText('结果仅供娱乐 · 不构成任何建议', 64, 1340);

    ctx.textAlign = 'right';
    ctx.fillText(dateText(), 1016, 1340);
    ctx.textAlign = 'left';
    return true;
  }

  function cardDataUrl() {
    if (!state.cardReady || typeof els.cardCanvas.toDataURL !== 'function') return '';
    try {
      var dataUrl = els.cardCanvas.toDataURL('image/png');
      var prefix = 'data:image/png;base64,';
      return dataUrl.indexOf(prefix) === 0 && dataUrl.length > prefix.length ? dataUrl : '';
    } catch (e) {
      return '';
    }
  }

  function setBusy(value) {
    state.busy = value;
    els.saveBtn.disabled = value || !state.cardReady;
    els.postBtn.disabled = value || !state.cardReady;
  }

  function handleSave() {
    if (state.busy || !state.cardReady) return;
    if (!window.XHS || !window.XHS.available()) {
      toast('当前环境不支持直接保存，可截图保存');
      return;
    }
    var dataUrl = cardDataUrl();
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
    if (state.busy || !state.result || !state.cardReady) return;
    if (!window.XHS || !window.XHS.available()) {
      toast('当前环境不支持直接发笔记，可截图后手动发布');
      return;
    }
    var dataUrl = cardDataUrl();
    if (!dataUrl) {
      toast('图片导出失败，可截图后手动发布');
      return;
    }

    var title = state.result.name;
    var content = '我的周末能量类型是「' + state.result.name + '」。' +
      state.result.desc + '\n\n' +
      state.result.tags.join(' · ') + '\n结果仅供娱乐。';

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

  function restart() {
    state.index = 0;
    resetAnswers();
    state.result = null;
    state.cardReady = false;
    showScreen('intro');
  }

  function bind() {
    els.startBtn.addEventListener('click', start);
    els.backBtn.addEventListener('click', goBack);
    els.saveBtn.addEventListener('click', handleSave);
    els.postBtn.addEventListener('click', handlePost);
    els.restartBtn.addEventListener('click', restart);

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
    if (!quiz || !Array.isArray(quiz.questions) || !quiz.questions.length ||
      !Array.isArray(quiz.results) || !quiz.results.length) {
      els.startupStatus.textContent = '测试加载失败，请退出后重新打开。';
      return;
    }
    resetAnswers();
    bind();
    els.startBtn.disabled = false;
    els.startupStatus.hidden = true;
    if (window.XHS && window.XHS.init) {
      window.XHS.init();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
