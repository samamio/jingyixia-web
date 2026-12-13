/* ==========================================================================
   静一下心 2.1 · 统一练习引擎 + 反馈闭环
   阶段：running → feedback → done
   固定元素：当前进度 / 预计或剩余时间 / 退出入口
   ========================================================================== */
(function () {
  'use strict';
  var J = window.JY21;
  if (!J) { location.href = 'index.html'; return; }

  var $ = function (id) { return document.getElementById(id); };
  var timers = [];          // 所有 setInterval / setTimeout 统一登记
  var startedAt = Date.now();
  var recordId = null;
  var stage = 'running';
  var ex = null;
  var state = {};           // 当前练习内部状态
  var running = false;

  function clearTimers() {
    timers.forEach(function (t) { try { clearInterval(t); } catch (e) {} try { clearTimeout(t); } catch (e) {} });
    timers = [];
  }
  function later(fn, ms) { var t = setTimeout(fn, ms); timers.push(t); return t; }
  function every(fn, ms) { var t = setInterval(fn, ms); timers.push(t); return t; }
  function elapsed() { return Math.round((Date.now() - startedAt) / 1000); }

  /* ---------------- 顶栏固定元素 ---------------- */
  function renderMeta() {
    var pct = state.progress == null ? 0 : Math.round(J.clamp(state.progress, 0, 1) * 100);
    $('ex-progress-fill').style.width = pct + '%';
    $('ex-progress-text').textContent = pct + '%';
    var t = $('ex-time-text');
    if (state.timeLeft != null) {
      var sec = Math.max(0, Math.ceil(state.timeLeft));
      t.textContent = '剩余 ' + J.pad(Math.floor(sec / 60)) + ':' + J.pad(sec % 60);
    } else {
      t.textContent = '约 ' + (ex.minutes || 2) + ' 分钟';
    }
  }

  function setStage(next) {
    stage = next;
    ['running', 'feedback', 'done'].forEach(function (s) {
      var el = $('ex-panel-' + s);
      if (el) el.hidden = (s !== next);
    });
    var back = $('ex-exit');
    if (back) back.setAttribute('aria-label', next === 'running' ? '退出练习' : '返回');
  }

  /* ---------------- 练习渲染入口 ---------------- */
  function mount() {
    var host = $('ex-stage-host');
    host.innerHTML = '';
    state = { progress: 0, timeLeft: null, finished: false };
    renderMeta();
    var builders = { breath: buildBreath, steps: buildSteps, check: buildCheck, grid: buildGrid, stroop: buildStroop, write: buildWrite };
    (builders[ex.type] || buildSteps)();
  }

  /* 统一控制：暂停（仅呼吸有实际意义）/ 退出 / 重新开始 */
  function restartExercise() {
    clearTimers();
    running = false;
    mount();
  }

  function head(title, sub) {
    return '<p class="jy-ex-prompt">' + J.esc(title) + '</p>' +
      (sub ? '<p class="jy-ex-sub">' + J.esc(sub) + '</p>' : '');
  }

  /* ---------- 呼吸：相位状态机 + 圆环 + 缩放球 ---------- */
  function buildBreath() {
    var phases = ex.phases || [{ label: '吸气', sec: 4, scale: 1 }, { label: '呼气', sec: 6, scale: .6 }];
    var cycles = ex.cycles || 10;
    var pi = 0, cycle = 0, phaseLeft = phases[0].sec;
    state.timeLeft = phases.reduce(function (s, p) { return s + p.sec; }, 0) * cycles;

    $('ex-stage-host').innerHTML =
      '<div class="jy-breath" id="br-wrap">' +
        '<svg class="jy-breath-ring" viewBox="0 0 210 210"><circle class="track" cx="105" cy="105" r="98"/>' +
        '<circle class="fill" id="br-ring" cx="105" cy="105" r="98" stroke-dasharray="615.75" stroke-dashoffset="615.75"/></svg>' +
        '<div class="jy-breath-orb" id="br-orb"></div>' +
      '</div>' +
      '<p class="jy-ex-prompt" id="br-phase">准备一下</p>' +
      '<p class="jy-ex-sub">跟着圆点就好，不用刻意控制什么。</p>' +
      '<div class="jy-ex-controls"><button class="jy-btn jy-btn-ghost" id="br-toggle" type="button">' + J.icon('pause', 18) + '<span>暂停</span></button>' +
      '<button class="jy-btn jy-btn-quiet" id="br-restart" type="button">' + J.icon('restart', 18) + '重新开始</button></div>';

    var orb = $('br-orb'), ring = $('br-ring'), phaseEl = $('br-phase'), toggle = $('br-toggle');
    var CIRC = 615.75;
    running = true;

    function paint() {
      var p = phases[pi];
      orb.style.transform = 'scale(' + p.scale + ')';
      phaseEl.textContent = p.label;
      var frac = 1 - (phaseLeft / p.sec);
      ring.style.strokeDashoffset = String(CIRC * (1 - frac));
    }
    function tick() {
      if (!running || stage !== 'running') return;
      phaseLeft -= .1;
      state.timeLeft -= .1;
      if (phaseLeft <= 0) {
        pi++;
        if (pi >= phases.length) { pi = 0; cycle++; }
        phaseLeft = phases[pi].sec;
        paint();
        if (cycle >= cycles) { finish(); return; }
      }
      var p = phases[pi];
      var frac = 1 - (phaseLeft / p.sec);
      ring.style.strokeDashoffset = String(CIRC * (1 - frac));
      state.progress = (cycle + (pi + frac) / phases.length) / cycles;
      renderMeta();
    }
    paint();
    every(tick, 100);

    toggle.addEventListener('click', function () {
      running = !running;
      toggle.innerHTML = J.icon(running ? 'pause' : 'play', 18) + '<span>' + (running ? '暂停' : '继续') + '</span>';
    });
    $('br-restart').addEventListener('click', function () {
      clearTimers(); pi = 0; cycle = 0; phaseLeft = phases[0].sec;
      state.timeLeft = phases.reduce(function (s, p) { return s + p.sec; }, 0) * cycles;
      state.progress = 0; running = true;
      toggle.innerHTML = J.icon('pause', 18) + '<span>暂停</span>';
      paint(); renderMeta(); every(tick, 100);
    });
    state.cleanup = clearTimers;
  }

  /* ---------- 分步引导：一次只展示一个操作指令 ---------- */
  function buildSteps() {
    var steps = ex.steps || [];
    var i = 0;
    state.timeLeft = null;

    function draw() {
      var s = steps[i];
      state.progress = (i + .5) / steps.length;
      renderMeta();
      $('ex-stage-host').innerHTML =
        '<div class="jy-step-dots">' + steps.map(function (_, k) {
          return '<span class="jy-step-dot ' + (k < i ? 'is-done' : k === i ? 'is-current' : '') + '"></span>';
        }).join('') + '</div>' +
        '<div style="display:flex;flex-direction:column;align-items:center;gap:10px">' +
          '<span class="jy-pill">第 ' + (i + 1) + ' 步 / 共 ' + steps.length + ' 步</span>' +
          head(s.title, s.sub) + '</div>' +
        '<div class="jy-ex-controls">' +
          (i > 0 ? '<button class="jy-btn jy-btn-quiet" id="st-prev" type="button">' + J.icon('back', 18) + '上一步</button>' : '') +
          '<button class="jy-btn jy-btn-primary" id="st-next" type="button">' + (i === steps.length - 1 ? '完成练习' : '下一步') + J.icon('arrow', 18) + '</button>' +
        '</div>';
      var prev = $('st-prev'); if (prev) prev.addEventListener('click', function () { if (i > 0) { i--; draw(); } });
      $('st-next').addEventListener('click', function () {
        if (i === steps.length - 1) { state.progress = 1; finish(); }
        else { i++; draw(); }
      });
    }
    draw();
  }

  /* ---------- 勾选清单 ---------- */
  function buildCheck() {
    var items = ex.items || [];
    if (!items.length) { buildSteps(); return; }
    var done = {};
    state.timeLeft = null;

    function draw() {
      var n = Object.keys(done).length;
      state.progress = n / items.length;
      renderMeta();
      $('ex-stage-host').innerHTML =
        head(ex.tagline || '一项一项慢慢来', '点一下就好，不用按顺序，也不用做完才算数。') +
        '<div class="jy-check-list">' + items.map(function (txt, k) {
          return '<button class="jy-check' + (done[k] ? ' is-done' : '') + '" type="button" data-k="' + k + '">' +
            '<span class="jy-check-box">' + (done[k] ? J.icon('check', 13) : '') + '</span><span>' + J.esc(txt) + '</span></button>';
        }).join('') + '</div>' +
        '<div class="jy-ex-controls"><button class="jy-btn jy-btn-primary" id="ck-done" type="button"' + (n === 0 ? ' disabled' : '') + '>完成练习' + J.icon('arrow', 18) + '</button>' +
        '<span class="jy-tiny">已勾选 ' + n + ' / ' + items.length + '</span></div>';
      Array.prototype.forEach.call($('ex-stage-host').querySelectorAll('.jy-check'), function (btn) {
        btn.addEventListener('click', function () {
          var k = Number(btn.getAttribute('data-k'));
          if (done[k]) delete done[k]; else done[k] = true;
          draw();
        });
      });
      $('ck-done').addEventListener('click', function () { state.progress = 1; finish(); });
    }
    draw();
  }

  /* ---------- 动态舒尔特 ---------- */
  function buildGrid() {
    var size = ex.size || 4;
    var total = size * size;
    var nums = [];
    for (var i = 1; i <= total; i++) nums.push(i);
    for (var k = nums.length - 1; k > 0; k--) { var j = Math.floor(Math.random() * (k + 1)); var t = nums[k]; nums[k] = nums[j]; nums[j] = t; }
    var target = 1, clickTs = 0;
    state.timeLeft = null;

    function draw() {
      state.progress = (target - 1) / total;
      renderMeta();
      $('ex-stage-host').innerHTML =
        head('按顺序找到 ' + target, ex.tagline || '') +
        '<div class="jy-grid-cells" id="gd-cells" style="grid-template-columns:repeat(' + size + ',1fr)">' +
        nums.map(function (v) {
          return '<button class="jy-cell' + (v < target ? ' is-done' : '') + '" type="button" data-v="' + v + '">' + v + '</button>';
        }).join('') + '</div>' +
        '<p class="jy-tiny" id="gd-time">点第一个数字时开始计时</p>';
      Array.prototype.forEach.call($('gd-cells').querySelectorAll('.jy-cell'), function (btn) {
        btn.addEventListener('click', function () {
          var v = Number(btn.getAttribute('data-v'));
          if (v === target) {
            if (!clickTs) clickTs = Date.now();
            target++;
            if (target > total) { state.progress = 1; finish(); return; }
            draw();
          } else {
            btn.classList.add('is-wrong');
            later(function () { btn.classList.remove('is-wrong'); }, 320);
          }
        });
      });
    }
    draw();
  }

  /* ---------- Stroop ---------- */
  function buildStroop() {
    var COLORS = [
      { name: '红', value: '#d9645f' }, { name: '绿', value: '#3d9a70' },
      { name: '蓝', value: '#4a83c0' }, { name: '黄', value: '#d9a534' }
    ];
    var rounds = ex.rounds || 10;
    var idx = 0, correct = 0;
    state.timeLeft = null;

    function round() {
      state.progress = idx / rounds;
      renderMeta();
      var word = COLORS[Math.floor(Math.random() * COLORS.length)];
      var ink = COLORS[Math.floor(Math.random() * COLORS.length)];
      var opts = COLORS.slice();
      for (var i = opts.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = opts[i]; opts[i] = opts[j]; opts[j] = t; }
      $('ex-stage-host').innerHTML =
        head('读出字的颜色', '第 ' + (idx + 1) + ' / ' + rounds + ' 题 · 不是字的意思') +
        '<p class="jy-stroop-word" style="color:' + ink.value + '">' + word.name + '</p>' +
        '<div class="jy-options">' + opts.map(function (c) {
          return '<button class="jy-option has-dot" type="button" data-v="' + c.value + '"><span class="jy-option-dot" style="background:' + c.value + '"></span>' + c.name + '</button>';
        }).join('') + '</div>';
      Array.prototype.forEach.call($('ex-stage-host').querySelectorAll('.jy-option'), function (btn) {
        btn.addEventListener('click', function () {
          if (btn.getAttribute('data-v') === ink.value) correct++;
          idx++;
          if (idx >= rounds) { state.progress = 1; finish(); } else round();
        });
      });
    }
    round();
  }

  /* ---------- 书写 / 二选一 ---------- */
  function buildWrite() {
    var choices = ex.choices || [];
    var picked = null;
    state.timeLeft = null;
    state.progress = .15;

    function drawChoice() {
      state.progress = .7;
      renderMeta();
      $('ex-stage-host').innerHTML =
        head('这件事，现在能做点什么吗？', '不用分析对错，凭现在的感觉选就好。') +
        '<div class="jy-options">' + choices.map(function (c) {
          return '<button class="jy-option" type="button" data-k="' + c.key + '">' + J.esc(c.label) + '</button>';
        }).join('') + '</div>' +
        '<div class="jy-ex-controls"><button class="jy-btn jy-btn-quiet" id="wr-back" type="button">' + J.icon('back', 18) + '返回</button></div>';
      Array.prototype.forEach.call($('ex-stage-host').querySelectorAll('.jy-option'), function (btn) {
        btn.addEventListener('click', function () {
          picked = choices.filter(function (c) { return c.key === btn.getAttribute('data-k'); })[0];
          drawResult();
        });
      });
      $('wr-back').addEventListener('click', drawInput);
    }
    function drawResult() {
      state.progress = .9;
      renderMeta();
      $('ex-stage-host').innerHTML =
        head('好，先到这里', picked ? picked.next : '') +
        '<p class="jy-ex-sub">剩下的不用今晚解决。做一轮缓慢的呼气，就可以结束。</p>' +
        '<div class="jy-ex-controls"><button class="jy-btn jy-btn-primary" id="wr-done" type="button">完成练习' + J.icon('arrow', 18) + '</button></div>';
      $('wr-done').addEventListener('click', function () { state.progress = 1; finish(); });
    }
    function drawInput() {
      state.progress = .15;
      renderMeta();
      $('ex-stage-host').innerHTML =
        head(ex.tagline || '写下来', '一句话就好，只存在你自己的设备里。') +
        '<textarea class="jy-input jy-textarea" id="wr-text" placeholder="' + J.esc(ex.placeholder || '写下此刻脑子里的一句话') + '"></textarea>' +
        '<div class="jy-ex-controls"><button class="jy-btn jy-btn-primary" id="wr-next" type="button">写好了，下一步' + J.icon('arrow', 18) + '</button>' +
        '<button class="jy-btn jy-btn-quiet" id="wr-skip" type="button">不想写，跳过</button></div>';
      $('wr-next').addEventListener('click', function () {
        var v = ($('wr-text').value || '').trim();
        if (v.length > 500) { $('wr-text').value = v.slice(0, 500); }
        drawChoice();
      });
      $('wr-skip').addEventListener('click', drawChoice);
    }
    drawInput();
  }

  /* ---------------- 完成 → 反馈闭环 ---------------- */
  function finish() {
    if (state.finished) return;
    state.finished = true;
    running = false;
    clearTimers();
    state.progress = 1;
    state.timeLeft = 0;
    renderMeta();
    var rec = J.addRecord({ ex: ex.id, duration: elapsed(), completed: true });
    recordId = rec.id;
    // 7 天计划：从计划页带 day=N 进入并完成，回来即结算（不要求连续、无失败惩罚）
    try {
      var dayParam = new URLSearchParams(location.search).get('day');
      if (dayParam) J.markProgramDay(dayParam);
    } catch (e) { /* noop */ }
    setStage('feedback');
    renderFeedback();
  }

  function renderFeedback() {
    $('fb-duration').textContent = '这次用了 ' + J.durationText(elapsed());
    $('fb-name').textContent = ex.name;
    var host = $('fb-grid');
    host.innerHTML = J.FEEDBACK.map(function (f) {
      return '<button class="jy-feedback-btn" type="button" data-k="' + f.key + '" aria-label="' + J.esc(f.label) + '">' +
        J.icon(f.icon, 24) + '<span>' + J.esc(f.label) + '</span></button>';
    }).join('');
    Array.prototype.forEach.call(host.querySelectorAll('.jy-feedback-btn'), function (btn) {
      btn.addEventListener('click', function () {
        Array.prototype.forEach.call(host.querySelectorAll('.jy-feedback-btn'), function (b) { b.classList.remove('is-picked'); });
        btn.classList.add('is-picked');
        var key = btn.getAttribute('data-k');
        J.updateFeedback(recordId, key);
        later(function () { showDone(key); }, 260);
      });
    });
  }

  function showDone(key) {
    setStage('done');
    var negative = key === 'worse';
    var title = $('dn-title'), desc = $('dn-desc');
    if (negative) {
      title.textContent = '没关系，先停下来';
      desc.textContent = '这个方法这次不适合你，我们不会再优先推荐它。现在可以退出，或者换一个更温和的练习。';
    } else if (key === 'better') {
      title.textContent = '好一点了就好';
      desc.textContent = '这次的记录已经留下来了。下次需要的时候，我们会优先给你推荐这类方法。';
    } else {
      title.textContent = '记下了';
      desc.textContent = '调节本来就需要一点时间。这次的记录已经留下来了，随时可以再试。';
    }
    $('dn-alt').hidden = !negative;
    $('dn-why').hidden = false;
  }

  /* ---------------- 科学依据弹层 ---------------- */
  function openWhy() {
    $('why-title').textContent = '为什么「' + ex.name + '」可能有帮助？';
    $('why-body').innerHTML =
      '<p class="jy-lead" style="margin-bottom:18px">' + J.esc(ex.why || '') + '</p>' +
      '<div class="jy-card-soft" style="margin-bottom:12px"><p class="jy-tiny" style="margin-bottom:4px">适合什么时候</p><p style="font-size:14px;font-weight:600">' + J.esc(ex.suitable || '') + '</p></div>' +
      '<div class="jy-card-soft"><p class="jy-tiny" style="margin-bottom:4px">来源</p><p style="font-size:14px;font-weight:600">' + J.esc(ex.source || '') + '</p></div>' +
      '<p class="jy-tiny" style="margin-top:16px">以上为方法原理的一般说明，不构成疗效承诺，也不能替代专业帮助。</p>';
    $('why-modal').classList.add('is-open');
  }
  function closeWhy() { $('why-modal').classList.remove('is-open'); }

  /* ---------------- 退出：未完成也记一条（完成情况 false） ---------------- */
  function doExit() {
    clearTimers();
    if (stage === 'running' && !state.finished) {
      J.addRecord({ ex: ex.id, duration: elapsed(), completed: false });
    }
    var ref = document.referrer || '';
    if (ref && ref.indexOf(location.origin) === 0 && history.length > 1) history.back();
    else location.href = 'index.html';
  }

  /* ---------------- 启动 ---------------- */
  function init() {
    var params = new URLSearchParams(location.search);
    var id = params.get('ex') || '';
    ex = J.getExercise(id);
    if (!ex) { location.replace('index.html'); return; }

    document.title = ex.name + ' · 静一下心';
    $('ex-title').textContent = ex.name;
    setStage('running');
    mount();

    $('ex-exit').addEventListener('click', doExit);
    $('ex-restart').addEventListener('click', restartExercise);
    $('ex-why-btn').addEventListener('click', openWhy);
    $('why-close').addEventListener('click', closeWhy);
    $('why-modal').addEventListener('click', function (e) { if (e.target === $('why-modal')) closeWhy(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { if ($('why-modal').classList.contains('is-open')) closeWhy(); } });
    $('dn-home').addEventListener('click', function () { location.href = 'index.html'; });
    $('dn-again').addEventListener('click', function () { location.href = J.exerciseUrl(ex.id); });
    $('dn-other').addEventListener('click', function () { location.href = 'tools.html'; });
    $('dn-alt').addEventListener('click', function () { location.href = J.exerciseUrl('senses'); });
    $('dn-why').addEventListener('click', openWhy);
    window.addEventListener('pagehide', clearTimers);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
