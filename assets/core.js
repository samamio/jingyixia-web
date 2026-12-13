/* ==========================================================================
   静一下心 2.1 · 共享核心
   - 本地数据层（唯一读写入口）
   - 练习注册表（单一数据源）
   - 推荐规则 / 统计聚合 / 布局注入
   所有数据仅存于本设备 localStorage，不上传、不跨设备同步。
   ========================================================================== */
(function () {
  'use strict';

  /* ---------------- 安全网：生产域名强制 HTTPS ---------------- */
  try {
    var h = location.hostname || '';
    var ours = /(^|\.)yxylws\.com$/i.test(h) || /(^|\.)github\.io$/i.test(h);
    if (ours && location.protocol === 'http:') {
      location.replace('https://' + location.host + location.pathname + location.search + location.hash);
    }
  } catch (e) { /* noop */ }

  /* ---------------- 基础工具 ---------------- */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(ts) { var d = new Date(ts); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function load(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      if (raw == null) return fallback;
      var v = JSON.parse(raw);
      return v == null ? fallback : v;
    } catch (e) { return fallback; }
  }
  function save(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; }
    catch (e) { return false; }
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function hourOf(ts) { return new Date(ts).getHours(); }

  var KEYS = {
    records: 'jy21_records',
    program: 'jy21_program',
    legacyPractice: 'jy_practice_log',
    legacyMood: 'jy_mood_log',
    legacyAssess: 'jy_assess_history'
  };
  var MAX_RECORDS = 3000;

  /* ---------------- 反馈定义 ---------------- */
  var FEEDBACK = [
    { key: 'better', label: '好一点了', icon: 'smile', positive: true },
    { key: 'same', label: '差不多', icon: 'equal', positive: false },
    { key: 'none', label: '没什么变化', icon: 'minus', positive: false },
    { key: 'worse', label: '更不舒服了', icon: 'frown', positive: false, negative: true }
  ];

  /* ---------------- 五个工具入口（用户语言，不用心理学术语） ---------------- */
  var CATEGORIES = [
    { key: 'calm', name: '让我平静下来', icon: 'spa', desc: '心慌、紧张的时候，先让身体慢下来', ids: ['breathing', 'box', 'grounding'] },
    { key: 'quiet', name: '让脑子停下来', icon: 'waves', desc: '一件事翻来覆去想，先把它放一放', ids: ['schulte', 'grounding', 'rumination'] },
    { key: 'focus', name: '找回注意力', icon: 'target', desc: '注意力飘走的时候，用一个小任务拉回来', ids: ['schulte', 'stroop', 'focus'] },
    { key: 'body', name: '让身体放松', icon: 'body', desc: '肩颈发紧、全身绷着，逐段松开', ids: ['pmr', 'bodyscan', 'breathing'] },
    { key: 'sleep', name: '睡前放松', icon: 'moon', desc: '躺下后思绪乱飞、半夜醒来', ids: ['sleep', 'sleepmind', 'nightwake'] }
  ];

  /* ---------------- 练习注册表（单一数据源） ----------------
     type: breath | steps | check | grid | stroop | write
     每个练习自带简短原理与来源，供「为什么这个方法可能有帮助？」使用。
  */
  var EXERCISES = {
    /* 一键缓解：低刺激感官定向，约 2 分钟，默认练习 */
    senses: {
      id: 'senses', name: '回到眼前这一刻', display: '先让自己舒服一点', icon: 'spa',
      cat: 'calm', minutes: 2, type: 'check',
      tagline: '不用想清楚任何事，只是把注意力放到眼前。',
      items: ['找一个你现在能看到的东西', '注意它的颜色和形状', '听一听此刻最近的一个声音', '感觉一下脚踩在地上的重量', '慢慢呼一口气'],
      why: '把注意力交给感官信息，能暂时减少脑内反复运转的想法，让身体的警报水平自然回落。',
      suitable: '心慌、发紧、脑子乱的时候', source: 'Grounding（着陆）技巧，CBT 与创伤知情照护中常用的稳定化方法'
    },
    breathing: {
      id: 'breathing', name: '呼吸训练', display: '让呼吸慢下来', icon: 'wind',
      cat: 'calm', minutes: 3, type: 'breath',
      tagline: '跟着圆点，把呼气拉长一点。',
      phases: [{ label: '吸气', sec: 4, scale: 1 }, { label: '呼气', sec: 6, scale: .6 }],
      cycles: 12,
      why: '缓慢、呼气更长的呼吸会促进副交感神经恢复，让心率与肌肉紧张度慢慢下降。',
      suitable: '心慌、胸闷、紧张的时候', source: '缓慢呼吸与自主神经调节研究综述（Zaccaro et al., 2018, Frontiers in Human Neuroscience）'
    },
    box: {
      id: 'box', name: '方块呼吸', display: '快速平静下来', icon: 'wind',
      cat: 'calm', minutes: 3, type: 'breath',
      tagline: '吸气、停留、呼气、停留，各四拍。',
      phases: [{ label: '吸气', sec: 4, scale: 1 }, { label: '停留', sec: 4, scale: 1 }, { label: '呼气', sec: 4, scale: .6 }, { label: '停留', sec: 4, scale: .6 }],
      cycles: 10,
      why: '规律的呼吸节律给神经系统一个可预期的秩序，降低生理唤醒。',
      suitable: '需要快速平静的时候', source: '呼吸调节 / 呼吸生物反馈相关研究；应急场景稳定化技巧'
    },
    grounding: {
      id: 'grounding', name: '54321 练习', display: '回到眼前这一刻', icon: 'eye',
      cat: 'calm', minutes: 3, type: 'steps',
      tagline: '用五感把自己锚定在此时此刻。',
      steps: [
        { title: '看到 5 样东西', sub: '在心里默默说出它们的名字。' },
        { title: '听到 4 种声音', sub: '远一点的、近一点的都算。' },
        { title: '摸到 3 种触感', sub: '衣服、桌面、空气的温度。' },
        { title: '闻到 2 种气味', sub: '闻不到也没关系，留意一下就好。' },
        { title: '尝到 1 种味道', sub: '或者只是感受一下呼吸。' }
      ],
      why: '依次调用感官通道，把注意力从脑内的担忧拉回眼前的现实环境。',
      suitable: '胡思乱想、恐慌感上来的时候', source: 'Grounding 技巧（CBT 与创伤知情照护常用稳定化技术）'
    },
    schulte: {
      id: 'schulte', name: '动态舒尔特', display: '让注意力回来', icon: 'grid',
      cat: 'focus', minutes: 2, type: 'grid', size: 4,
      tagline: '按 1 → 16 的顺序，依次点击数字。',
      why: '一个需要持续视觉搜索与专注的短任务，会占用注意力资源，让循环的想法暂时失去空间。',
      suitable: '脑子停不下来、注意力被想法占满', source: '注意力训练（Attention Training Technique）与注意资源研究'
    },
    stroop: {
      id: 'stroop', name: 'Stroop 训练', display: '让脑子停一下', icon: 'shuffle',
      cat: 'focus', minutes: 2, type: 'stroop', rounds: 10,
      tagline: '读出字的颜色，不是字的意思。',
      why: '文字和颜色互相干扰时，需要主动抑制自动反应，练的是认知控制能力。',
      suitable: '思绪混乱、注意力涣散', source: 'Stroop 效应经典研究（Stroop, 1935）；认知控制相关研究'
    },
    focus: {
      id: 'focus', name: '注意力重置', display: '把注意力收回来', icon: 'target',
      cat: 'focus', minutes: 2, type: 'steps',
      tagline: '两分钟，只做一件小事。',
      steps: [
        { title: '先坐稳', sub: '双脚踩实，把肩膀往下放一点。' },
        { title: '选一个注视点', sub: '桌上的杯子、窗外的一个点都可以。' },
        { title: '数 10 次呼吸', sub: '走神了就回来重新数，不用评判。' },
        { title: '再回到要做的事', sub: '只决定下一小步，不想整件事。' }
      ],
      why: '把注意力从分散状态收拢到一个明确的锚点，降低切换成本，更容易开始下一步行动。',
      suitable: '忙到注意力被撕碎、开始不了事情', source: '注意力恢复与正念注意训练的一般原理'
    },
    pmr: {
      id: 'pmr', name: '身体放松', display: '把身体松开', icon: 'body',
      cat: 'body', minutes: 5, type: 'steps',
      tagline: '依次收紧再松开，紧与松的对比会让身体找到感觉。',
      steps: [
        { title: '双手握拳，收紧 5 秒', sub: '然后一下松开，感受 10 秒。' },
        { title: '耸起肩膀，收紧 5 秒', sub: '然后一下松开，感受 10 秒。' },
        { title: '皱起脸，收紧 5 秒', sub: '然后一下松开，感受 10 秒。' },
        { title: '绷紧双腿，收紧 5 秒', sub: '然后一下松开，感受 10 秒。' },
        { title: '全身一起收紧 5 秒', sub: '然后整段呼气，全部松开。' }
      ],
      why: '渐进式肌肉放松通过紧绷与放松的对比，让身体更清楚地识别并释放紧张，大脑随之降低警觉水平。',
      suitable: '肩颈僵硬、全身发紧、睡前', source: 'Jacobson 渐进式肌肉放松（PMR）；CBT-I 标准放松组件'
    },
    bodyscan: {
      id: 'bodyscan', name: '身体扫描', display: '从头到脚松开', icon: 'body',
      cat: 'body', minutes: 4, type: 'check',
      tagline: '依次留意身体的每一段，不用改变什么。',
      items: ['额头与眼周', '下颌与舌头', '肩膀与手臂', '胸口与呼吸', '腹部与腰背', '双腿与双脚'],
      why: '逐段留意身体感受，能把注意力从担忧的念头转到当下的身体信号，紧张常常在这个过程中自然松开。',
      suitable: '身体绷着、睡前放松', source: '正念身体扫描（MBSR）与放松训练常用成分'
    },
    rumination: {
      id: 'rumination', name: '思绪整理', display: '把那件事放下', icon: 'edit',
      cat: 'quiet', minutes: 3, type: 'write',
      tagline: '用一句话写下脑子里转的那件事。',
      placeholder: '一句话就好，不用写清楚来龙去脉',
      choices: [
        { key: 'now', label: '现在能做一件小事', next: '那就只记下这一小步，做完就停。' },
        { key: 'later', label: '现在做不了什么', next: '先把它放在这里，今晚不用再想。' }
      ],
      why: '把担忧外化成一句文字，再区分「现在能否解决」，是 CBT 处理反刍与担忧的常用成分。目的不是解决问题，而是中断循环。',
      suitable: '一件事翻来覆去想、越想越停不下来', source: '认知行为治疗（CBT）担忧管理与问题解决治疗成分'
    },
    tiny: {
      id: 'tiny', name: '微小行动', display: '先做一件小事', icon: 'spark',
      cat: 'quiet', minutes: 1, type: 'check',
      tagline: '不想那么远，只做一件极小的事。',
      items: ['喝两口水', '站起来 30 秒', '把窗户开一点', '洗把脸'],
      why: '行为激活的思路是先有行动再有动力。一个两分钟内能完成的小动作，比「打起精神」更容易开始。',
      suitable: '什么都不想做、提不起劲', source: '行为激活（Behavioral Activation）治疗抑郁低动力的循证成分'
    },
    kindness: {
      id: 'kindness', name: '对自己友善一点', display: '给自己一句好话', icon: 'heart',
      cat: 'quiet', minutes: 2, type: 'steps',
      tagline: '现在这一刻，不用表现得好。',
      steps: [
        { title: '留意一下现在的自己', sub: '累了、烦了、撑着，都可以。' },
        { title: '把手放在胸口或手臂上', sub: '感受一下接触的温度。' },
        { title: '对自己说一句', sub: '像对一个正在难受的朋友那样：慢慢来。' },
        { title: '慢慢呼一口气', sub: '然后想做什么就做什么。' }
      ],
      why: '自我批评会加重压力反应；温和地对待自己有助于降低威胁系统的激活，让情绪有恢复的空间。',
      suitable: '自责、对自己不满意、压力大', source: '自我关怀（Self-Compassion）与情绪调节相关研究'
    },
    sleep: {
      id: 'sleep', name: '睡前放松', display: '睡前松开身体', icon: 'moon',
      cat: 'sleep', minutes: 4, type: 'steps',
      tagline: '调暗、放慢呼吸、逐段松开，把思绪留给明天。',
      steps: [
        { title: '把环境调暗', sub: '手机放远一点，不必再看时间。' },
        { title: '呼吸放慢', sub: '呼气比吸气长一点，做 6 轮。' },
        { title: '从脚到脸逐段松开', sub: '每一段停一次呼吸的时间。' },
        { title: '把没做完的事留给明天', sub: '今晚不用解决任何问题。' }
      ],
      why: '放松训练与刺激控制是失眠认知行为治疗（CBT-I）的核心成分。目标不是马上睡着，而是放下「努力入睡」。',
      suitable: '躺下后思绪乱飞、越想睡越睡不着', source: 'CBT-I 放松与刺激控制成分；American Academy of Sleep Medicine 指南'
    },
    sleepmind: {
      id: 'sleepmind', name: '睡前思绪整理', display: '把今天的事放下', icon: 'edit',
      cat: 'sleep', minutes: 3, type: 'write',
      tagline: '写下来，判断它今晚要不要解决。',
      placeholder: '躺下后脑子里转的那件事，一句话就够',
      choices: [
        { key: 'now', label: '今晚需要处理', next: '记下「明天再处理」，现在先放下。' },
        { key: 'later', label: '今晚不用处理', next: '暂时放下它，跟着做几轮缓慢呼气。' }
      ],
      why: '担忧外化 + 区分「现在能否解决」能减少睡前反刍，是 CBT-I 的认知成分。',
      suitable: '躺下以后脑子一直想事情', source: 'CBT 担忧管理成分；Harvey (2002) 睡前认知唤醒与担忧研究'
    },
    nightwake: {
      id: 'nightwake', name: '夜间醒来', display: '安静等困意回来', icon: 'moon',
      cat: 'sleep', minutes: 3, type: 'steps',
      tagline: '不看时间，不强迫自己，安静等困意回来。',
      steps: [
        { title: '不要看时间', sub: '知道了几点，只会更难放下。' },
        { title: '慢慢呼几口气', sub: '呼气长一点，肩膀往下放。' },
        { title: '安静地躺着等', sub: '不用努力入睡，也不用评判自己。' },
        { title: '如果很久还清醒', sub: '可以起来做点安静的事，困了再回来。' }
      ],
      why: '刺激控制是 CBT-I 核心成分：不强迫入睡，减少「清醒躺床」与焦虑之间形成的联结。',
      suitable: '半夜醒来、凌晨清醒', source: 'CBT-I 刺激控制原则（Bootzin）；AASM 失眠指南'
    }
  };

  var EX_LIST = Object.keys(EXERCISES).map(function (k) { return EXERCISES[k]; });
  function getExercise(id) { return EXERCISES[id] || null; }
  function exName(id) { var e = EXERCISES[id]; return e ? e.name : (id || '练习'); }
  function exDisplay(id) { var e = EXERCISES[id]; return e ? (e.display || e.name) : (id || '练习'); }

  /* ---------------- 每日推荐（本地规则，不需后端） ----------------
     周一→周日 固定主题池，同日内稳定（按日期做种子从池内取）。
  */
  var WEEK_POOL = [
    ['schulte', 'focus', 'stroop'],                  // 周一 注意力恢复
    ['pmr', 'bodyscan', 'breathing'],                // 周二 身体放松
    ['rumination', 'kindness', 'tiny'],              // 周三 思绪整理
    ['grounding', 'senses', 'breathing'],            // 周四 感官定向
    ['box', 'breathing', 'bodyscan'],                // 周五 压力释放
    ['kindness', 'senses', 'grounding'],             // 周六 自我友善
    ['sleep', 'sleepmind', 'nightwake']              // 周日 睡前放松
  ];
  var WEEK_THEME = ['注意力恢复', '身体放松', '思绪整理', '感官定向', '压力释放', '自我友善', '睡前放松'];

  function dateSeed(d) {
    var s = ymd(d || Date.now());
    var h = 0;
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 1000000;
    return h;
  }
  function weekIndex(ts) { return (new Date(ts).getDay() + 6) % 7; } // 0=周一

  /* 每日推荐：个性化优先（历史正向反馈且不属于负面反馈），其次当日主题池轮换 */
  function getDaily(ts) {
    var now = ts || Date.now();
    var pool = WEEK_POOL[weekIndex(now)];
    var eff = effectiveMethods();
    var negative = negativeSet();
    // 只在“正向反馈 >= 2 次、且不在负面集合”里挑，且优先与今日主题接近
    var candidates = eff.filter(function (m) { return m.better >= 2 && !negative[m.id] && EXERCISES[m.id]; });
    var inTheme = candidates.filter(function (m) { return pool.indexOf(m.id) >= 0; });
    if (inTheme.length) {
      var chosen = inTheme[dateSeed(now) % inTheme.length];
      return { id: chosen.id, reason: '这个方法你之前反馈过好一点，今天再试一次。', theme: WEEK_THEME[weekIndex(now)] };
    }
    var id = pool[dateSeed(now) % pool.length];
    return { id: id, reason: '今天给你留了一个小练习，2～5 分钟就够。', theme: WEEK_THEME[weekIndex(now)] };
  }

  /* ---------------- 7 天训练计划（只上线一个） ---------------- */
  var PROGRAM = {
    id: 'calm7',
    name: '7天，慢慢找回平静',
    desc: '每天 2～5 分钟，不设失败，也不用连续打卡。中断了随时可以继续。',
    days: [
      { day: 1, theme: '认识自己的紧张状态', ex: 'senses' },
      { day: 2, theme: '把注意力带回当下', ex: 'schulte' },
      { day: 3, theme: '学会观察自己的想法', ex: 'rumination' },
      { day: 4, theme: '放松紧绷的身体', ex: 'pmr' },
      { day: 5, theme: '面对反复出现的担忧', ex: 'grounding' },
      { day: 6, theme: '练习对自己友善一点', ex: 'kindness' },
      { day: 7, theme: '找到适合自己的方法', ex: 'breathing' }
    ]
  };

  function getProgram() {
    var p = load(KEYS.program, null);
    if (!p || typeof p !== 'object') return { joined: false, done: {} };
    return { joined: true, joinedAt: p.joinedAt || '', done: (p.done && typeof p.done === 'object') ? p.done : {} };
  }
  function joinProgram() {
    var p = getProgram();
    if (!p.joined) save(KEYS.program, { id: PROGRAM.id, joinedAt: new Date().toISOString(), done: {} });
    return getProgram();
  }
  function markProgramDay(day) {
    var p = joinProgram();
    var d = parseInt(day, 10);
    if (!d || d < 1 || d > PROGRAM.days.length) return p;
    if (!p.done[d]) {
      p.done[d] = new Date().toISOString();
      save(KEYS.program, { id: PROGRAM.id, joinedAt: p.joinedAt, done: p.done });
    }
    return getProgram();
  }
  function currentProgramDay() {
    var p = getProgram();
    for (var i = 1; i <= PROGRAM.days.length; i++) if (!p.done[i]) return i;
    return PROGRAM.days.length;
  }
  function programProgress() {
    var p = getProgram();
    var done = Object.keys(p.done).filter(function (k) { return p.done[k]; }).length;
    return { joined: p.joined, done: done, total: PROGRAM.days.length, current: currentProgramDay(), finished: done >= PROGRAM.days.length };
  }

  /* ---------------- 记录层 ---------------- */
  function getRecords() {
    var arr = load(KEYS.records, []);
    return Array.isArray(arr) ? arr.filter(function (r) { return r && typeof r === 'object' && r.ex; }) : [];
  }
  function addRecord(rec) {
    var arr = getRecords();
    var item = {
      id: 'r' + Date.now().toString(36) + Math.floor(Math.random() * 1e5).toString(36),
      ex: rec.ex,
      ts: Date.now(),
      duration: Math.max(0, Math.round(Number(rec.duration) || 0)),
      completed: !!rec.completed,
      feedback: rec.feedback || null
    };
    arr.push(item);
    if (arr.length > MAX_RECORDS) arr = arr.slice(arr.length - MAX_RECORDS);
    save(KEYS.records, arr);
    // 兼容旧统计（1.x/2.0 页面仍读 jy_practice_log）
    try {
      var legacy = load(KEYS.legacyPractice, []);
      if (!Array.isArray(legacy)) legacy = [];
      legacy.push({ tool: rec.ex, ts: item.ts });
      if (legacy.length > MAX_RECORDS) legacy = legacy.slice(legacy.length - MAX_RECORDS);
      save(KEYS.legacyPractice, legacy);
    } catch (e) { /* noop */ }
    return item;
  }
  function updateFeedback(id, feedback) {
    var arr = getRecords();
    var hit = null;
    for (var i = 0; i < arr.length; i++) {
      if (arr[i].id === id) { arr[i].feedback = feedback; hit = arr[i]; break; }
    }
    if (hit) save(KEYS.records, arr);
    return hit;
  }
  function lastPendingRecord() {
    var arr = getRecords();
    for (var i = arr.length - 1; i >= 0; i--) {
      if (arr[i].completed && !arr[i].feedback && Date.now() - arr[i].ts < 1000 * 60 * 60 * 6) return arr[i];
    }
    return null;
  }

  /* 有效方法：按练习聚合正向反馈；只在有 >=1 次正向反馈时输出 */
  function effectiveMethods() {
    var map = {};
    getRecords().forEach(function (r) {
      if (!EXERCISES[r.ex]) return;
      var m = map[r.ex] = map[r.ex] || { id: r.ex, name: exName(r.ex), display: exDisplay(r.ex), total: 0, better: 0, same: 0, none: 0, worse: 0, lastTs: 0, lastFeedback: null };
      m.total += 1;
      if (r.feedback === 'better') m.better += 1;
      else if (r.feedback === 'same') m.same += 1;
      else if (r.feedback === 'none') m.none += 1;
      else if (r.feedback === 'worse') m.worse += 1;
      if (r.ts >= m.lastTs) { m.lastTs = r.ts; m.lastFeedback = r.feedback || null; }
    });
    return Object.keys(map).map(function (k) { return map[k]; })
      .sort(function (a, b) { return (b.better - a.better) || (b.lastTs - a.lastTs); });
  }
  function negativeSet() {
    var out = {};
    effectiveMethods().forEach(function (m) {
      // 最近一次明确反馈「更不舒服」→ 不再推荐
      var recent = getRecords().filter(function (r) { return r.ex === m.id && r.feedback; });
      if (recent.length && recent[recent.length - 1].feedback === 'worse') out[m.id] = true;
    });
    return out;
  }

  /* 首页「上次对你有帮助」：最近一次反馈为 better 的方法，排除负面 */
  function lastHelpful() {
    var neg = negativeSet();
    var arr = getRecords().filter(function (r) { return r.feedback === 'better' && EXERCISES[r.ex] && !neg[r.ex]; });
    if (!arr.length) return null;
    var last = arr[arr.length - 1];
    var m = effectiveMethods().filter(function (x) { return x.id === last.ex; })[0];
    return { id: last.ex, name: exName(last.ex), display: exDisplay(last.ex), better: m ? m.better : 1, total: m ? m.total : 1, ts: last.ts };
  }

  /* 首页推荐优先级（PRD 三章）：
     1 明确反馈有帮助 2 最近用过且愿意再试 3 与当前场景匹配的基础练习 4 新用户默认 */
  function recommendHome() {
    var neg = negativeSet();
    var eff = effectiveMethods().filter(function (m) { return m.better >= 1 && !neg[m.id]; });
    if (eff.length) {
      var hit = eff[0];
      return { id: hit.id, reason: '这个方法你之前反馈过好一点。', kind: 'effective' };
    }
    var arr = getRecords().filter(function (r) { return EXERCISES[r.ex] && !neg[r.ex] && r.feedback !== 'worse'; });
    if (arr.length) {
      var recent = arr[arr.length - 1];
      return { id: recent.ex, reason: '最近试过这个，要不要再来一次。', kind: 'recent' };
    }
    // 按当前时段给基础练习（不臆测焦虑程度，只按时段选场景）
    var hr = hourOf(Date.now());
    if (hr >= 21 || hr < 6) return { id: 'sleep', reason: '这个点，先让身体慢下来。', kind: 'scene' };
    return { id: 'senses', reason: '不用想太多，跟着做就好。', kind: 'default' };
  }

  /* ---------------- 统计聚合（我的变化） ---------------- */
  function getStats() {
    var recs = getRecords();
    var moods = load(KEYS.legacyMood, []); if (!Array.isArray(moods)) moods = [];
    var assess = load(KEYS.legacyAssess, []); if (!Array.isArray(assess)) assess = [];

    var totalDuration = recs.reduce(function (s, r) { return s + (Number(r.duration) || 0); }, 0);
    var completed = recs.filter(function (r) { return r.completed; });
    var feedbackCount = recs.filter(function (r) { return r.feedback; }).length;
    var positiveCount = recs.filter(function (r) { return r.feedback === 'better'; }).length;

    // 最近 7 天点阵（只统计主动记录 / 主动反馈，不推断焦虑程度）
    var dots = [];
    for (var i = 6; i >= 0; i--) {
      var d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - i);
      var key = ymd(d.getTime());
      var dayRecs = recs.filter(function (r) { return ymd(r.ts) === key; });
      var dayMoods = moods.filter(function (m) { return m && ymd(m.ts || Date.now()) === key; });
      dots.push({
        date: key,
        label: i === 0 ? '今天' : (i === 1 ? '昨天' : pad(d.getMonth() + 1) + '/' + pad(d.getDate())),
        today: i === 0,
        count: dayRecs.length + dayMoods.length,
        has: (dayRecs.length + dayMoods.length) > 0
      });
    }

    // 连续天数（基于真实记录日期，不做打卡压力展示，仅供内部）
    var daySet = {};
    recs.forEach(function (r) { daySet[ymd(r.ts)] = true; });
    moods.forEach(function (m) { if (m && m.ts) daySet[ymd(m.ts)] = true; });
    assess.forEach(function (a) { if (a && a.date) daySet[a.date] = true; });
    var dayList = Object.keys(daySet).sort();
    var streak = 0;
    if (dayList.length) {
      var cursor = dayList[dayList.length - 1];
      var today = ymd(Date.now()), yest = ymd(Date.now() - 86400000);
      if (cursor === today || cursor === yest) {
        streak = 1;
        for (var j = dayList.length - 2; j >= 0; j--) {
          var prev = new Date(cursor); prev.setDate(prev.getDate() - 1);
          if (dayList[j] === ymd(prev.getTime())) { streak++; cursor = dayList[j]; } else break;
        }
      }
    }

    return {
      count: completed.length,
      seconds: totalDuration,
      minutes: Math.round(totalDuration / 60),
      feedbackCount: feedbackCount,
      positiveCount: positiveCount,
      positiveRate: feedbackCount ? Math.round(positiveCount / feedbackCount * 100) : null,
      methods: effectiveMethods(),
      dots: dots,
      activeDays: dayList.length,
      streak: streak,
      assessCount: assess.length,
      moodCount: moods.length,
      hasData: recs.length + moods.length + assess.length > 0,
      records: recs
    };
  }

  /* 清除全部个人数据（PRD 七章） */
  function clearAll() {
    var keys = [KEYS.records, KEYS.program, KEYS.legacyPractice, KEYS.legacyMood, KEYS.legacyAssess];
    // 同时清掉旧版本可能的键
    ['share_stats', 'analytics_events', 'welcomed', 'jy21_welcomed'].forEach(function (k) { keys.push(k); });
    keys.forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} });
    return true;
  }

  /* ---------------- 图标（内联 SVG，无字体依赖） ---------------- */
  var PATHS = {
    home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5.5 9.5V20h13V9.5"/><path d="M10 20v-6h4v6"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    spark: '<path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/><circle cx="12" cy="12" r="3.4"/>',
    person: '<circle cx="12" cy="8" r="3.6"/><path d="M4.5 20c.6-4 3.5-6 7.5-6s6.9 2 7.5 6"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    back: '<path d="M19 12H5M11 18l-6-6 6-6"/>',
    chevron: '<path d="M9 6l6 6-6 6"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
    check: '<path d="M4 12.5 9 17.5 20 6"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    play: '<path d="M8 5.5v13l11-6.5z"/>',
    pause: '<path d="M8 5v14M16 5v14"/>',
    restart: '<path d="M20 11a8 8 0 1 1-2.3-5.7"/><path d="M20 4v6h-6"/>',
    smile: '<circle cx="12" cy="12" r="9"/><path d="M8 14.5c1 1.4 2.3 2.1 4 2.1s3-.7 4-2.1"/><circle cx="9" cy="9.5" r=".9"/><circle cx="15" cy="9.5" r=".9"/>',
    frown: '<circle cx="12" cy="12" r="9"/><path d="M8 16c1-1.4 2.3-2.1 4-2.1s3 .7 4 2.1"/><circle cx="9" cy="9.5" r=".9"/><circle cx="15" cy="9.5" r=".9"/>',
    equal: '<path d="M5 9.5h14M5 14.5h14"/>',
    minus: '<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
    spa: '<path d="M12 21c0-5 2-9 6-11-1 5-3 8-6 11z"/><path d="M12 21c0-5-2-9-6-11 1 5 3 8 6 11z"/><path d="M12 21V9"/>',
    waves: '<path d="M3 8c2.5 0 2.5 2 5 2s2.5-2 5-2 2.5 2 5 2 2.5-2 3-2M3 14c2.5 0 2.5 2 5 2s2.5-2 5-2 2.5 2 5 2 2.5-2 3-2"/>',
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.4"/>',
    body: '<circle cx="12" cy="5" r="2.2"/><path d="M12 8v7M12 10l-4 2M12 10l4 2M12 15l-3 6M12 15l3 6"/>',
    moon: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z"/>',
    wind: '<path d="M3 8h11a3 3 0 1 0-3-3M3 12h15a3 3 0 1 1-3 3M3 16h8"/>',
    eye: '<path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="2.8"/>',
    shuffle: '<path d="M3 7h4l10 10h4M17 4l3 3-3 3M3 17h4l3-3M14 10l3-3h4M17 18l3-3-3-3"/>',
    edit: '<path d="M4 20h4l10-10-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/>',
    heart: '<path d="M12 20s-8-4.8-8-10a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.2-8 10-8 10z"/>',
    shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3z"/><path d="M9 12l2 2 4-4"/>',
    chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    book: '<path d="M4 4h7a3 3 0 0 1 3 3v13a3 3 0 0 0-3-3H4z"/><path d="M20 4h-3a3 3 0 0 0-3 3v13a3 3 0 0 1 3-3h3z"/>',
    quiz: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.4 2.3c-.7.3-.9.8-.9 1.5v.4M12 17h.01"/>',
    leaf: '<path d="M4 20c0-9 5-14 16-15 0 10-5 15-13 15H4z"/><path d="M4 20c3-4 6-6 10-8"/>',
    sound: '<path d="M4 10v4h4l5 4V6L8 10H4z"/><path d="M17 9a4 4 0 0 1 0 6M19.5 6.5a7.5 7.5 0 0 1 0 11"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
    lock: '<rect x="4" y="10" width="16" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>'
  };
  function icon(name, size) {
    var s = size || 20;
    return '<svg width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
      'stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      (PATHS[name] || PATHS.info) + '</svg>';
  }

  /* ---------------- 布局注入（统一外壳，避免 10 份重复 HTML） ---------------- */
  var NAV = [
    { key: 'home', label: '首页', href: 'index.html', icon: 'home' },
    { key: 'tools', label: '工具', href: 'tools.html', icon: 'grid' },
    { key: 'practice', label: '练一练', href: 'practice.html', icon: 'spark' },
    { key: 'profile', label: '我的', href: 'profile.html', icon: 'person' }
  ];

  function shell(opts) {
    var o = opts || {};
    var active = o.active || '';
    var title = o.title || '静一下心';
    var head = '<div class="jy-topbar-inner">' +
      '<a class="jy-brand" href="index.html"><img src="logo/logo.svg" alt="静一下心"/><span class="jy-brand-text">静一下心</span></a>' +
      '<div class="jy-header-spacer"></div>' +
      (o.note ? '<span class="jy-header-note">' + esc(o.note) + '</span>' : '') +
      '</div>';
    var nav = '<nav class="jy-nav" aria-label="主导航">' + NAV.map(function (n) {
      return '<a class="jy-nav-item' + (n.key === active ? ' is-active' : '') + '" href="' + n.href + '"' +
        (n.key === active ? ' aria-current="page"' : '') + '>' + icon(n.icon, 21) + '<span>' + n.label + '</span></a>';
    }).join('') + '</nav>';
    return '<header class="jy-topbar">' + head + '</header>' + nav;
  }

  function footer() {
    return '<footer class="jy-footer"><div class="jy-container">' +
      '<div class="jy-footer-links">' +
      '<a href="knowledge.html">焦虑知识</a><a href="science.html">科学依据</a>' +
      '<a href="assessment.html">权威自测</a><a href="safety.html">安全与帮助</a>' +
      '<a href="privacy.html">隐私与合规</a><a href="mood.html">情绪日志</a>' +
      '</div><p class="jy-tiny" style="margin-top:12px">静一下心是通用身心健康自助工具，不提供医疗诊断，不替代专业治疗。数据仅保存在本设备。</p>' +
      '</div></footer>';
  }

  /* ---------------- 通用：时间问候 / 时长文案 ---------------- */
  function greeting() {
    var h = hourOf(Date.now());
    if (h < 11) return '新的一天，给自己一点时间。';
    if (h < 18) return '忙了一天，停下来缓一缓。';
    return '今天辛苦了，放松一下。';
  }
  function durationText(sec) {
    var s = Math.max(0, Math.round(sec || 0));
    if (s < 60) return s + ' 秒';
    var m = Math.floor(s / 60), r = s % 60;
    return r ? m + ' 分 ' + r + ' 秒' : m + ' 分钟';
  }
  function exerciseUrl(id, extra) {
    var q = 'ex=' + encodeURIComponent(id);
    if (extra) for (var k in extra) if (Object.prototype.hasOwnProperty.call(extra, k)) q += '&' + encodeURIComponent(k) + '=' + encodeURIComponent(extra[k]);
    return 'exercise.html?' + q;
  }
  function goBack(e) {
    try {
      if (e && e.preventDefault) e.preventDefault();
      var ref = document.referrer || '';
      if (ref && ref.indexOf(location.origin) === 0 && history.length > 1) history.back();
      else location.href = 'index.html';
    } catch (err) { location.href = 'index.html'; }
  }

  window.JY21 = {
    KEYS: KEYS, FEEDBACK: FEEDBACK, CATEGORIES: CATEGORIES, EXERCISES: EXERCISES, EX_LIST: EX_LIST,
    PROGRAM: PROGRAM, WEEK_THEME: WEEK_THEME,
    pad: pad, ymd: ymd, load: load, save: save, esc: esc, clamp: clamp, icon: icon,
    getExercise: getExercise, exName: exName, exDisplay: exDisplay,
    getDaily: getDaily, dateSeed: dateSeed, weekIndex: weekIndex,
    getProgram: getProgram, joinProgram: joinProgram, markProgramDay: markProgramDay,
    currentProgramDay: currentProgramDay, programProgress: programProgress,
    getRecords: getRecords, addRecord: addRecord, updateFeedback: updateFeedback, lastPendingRecord: lastPendingRecord,
    effectiveMethods: effectiveMethods, negativeSet: negativeSet, lastHelpful: lastHelpful, recommendHome: recommendHome,
    getStats: getStats, clearAll: clearAll,
    shell: shell, footer: footer, greeting: greeting, durationText: durationText,
    exerciseUrl: exerciseUrl, goBack: goBack
  };
})();
