/**
 * 已停用：assessment.html 在 2.1 中重写为零外部依赖的独立页面，
 * 量表题目与分级已作为本地静态数据内联在页面内（与小程序 utils/assessment-data.js 一致）。
 *
 * 旧生成器依赖 ad.GAD_LEVELS / PHQ_LEVELS / ISI_LEVELS，而这些常量从未从
 * assessment-data.js 导出，导致生成页面的 LEVELS 为空对象、结果分级永久失效。
 * 同时旧生成器会输出 Tailwind CDN + Material Symbols 字体，造成加载缓慢。
 *
 * 本文件保留仅为记录历史，不再写入任何文件。若需更新量表内容，
 * 直接改 assessment.html 中的 TYPES / LEVELS 常量。
 */
'use strict';
const fs = require('fs');
const path = require('path');

const target = path.join(__dirname, 'assessment.html');
const html = fs.readFileSync(target, 'utf-8');
const checks = [
  ['零外部依赖', !/https:\/\/|cdn\.tailwindcss\.com|fonts\.googleapis/.test(html)],
  ['使用 2.1 外壳', html.includes('jy-shell') && html.includes('assets/core.js')],
  ['分级数据内联', html.includes('var LEVELS = {') && html.includes('轻度焦虑症状')],
  ['安全机制', html.includes('请先照顾好自己') && html.includes('criticalIndex: 8')]
];
let bad = 0;
checks.forEach(function (c) { console.log((c[1] ? 'OK  ' : 'FAIL') + ' ' + c[0]); if (!c[1]) bad++; });
console.log('assessment.html 由 2.1 页面自身维护，生成器不覆盖文件。');
process.exit(bad ? 1 : 0);
