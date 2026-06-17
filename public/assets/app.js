/**
 * app.js — 俄语学伴 UI 渲染引擎
 * 组件化结构：State → Renderer → EventHandler
 */
import { translate, SAMPLE_WORD } from './api.js';

// ══════════════════════════════════════
// 全局状态
// ══════════════════════════════════════
const State = {
  currentMode: 'word',           // word | sentence | paragraph
  currentPage: 'translate',      // translate | wordbook | my
  wordBook: JSON.parse(localStorage.getItem('ruWordBook') || '[]'),
  history: JSON.parse(localStorage.getItem('ruHistory') || '[]'),
  currentSheetWord: null,        // 当前抽屉中单词的 lemma
  currentSheetData: null,        // 当前抽屉中单词的完整数据
  isTranslating: false,          // 是否正在请求 API
};

// ══════════════════════════════════════
// DOM 引用缓存
// ══════════════════════════════════════
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

const DOM = {
  get searchInput()     { return $('#searchInput'); },
  get searchBtn()       { return $('#searchBtn'); },
  get contentArea()     { return $('#contentArea'); },
  get modeTabs()        { return $('#modeTabs'); },
  get wordResult()      { return $('#wordResult'); },
  get sentenceResult()  { return $('#sentenceResult'); },
  get paragraphResult() { return $('#paragraphResult'); },
  get wordBookContent() { return $('#wordBookContent'); },
  get myContent()       { return $('#myContent'); },
  get sheetOverlay()    { return $('#sheetOverlay'); },
  get bottomSheet()     { return $('#bottomSheet'); },
  get sheetWord()       { return $('#sheetWord'); },
  get sheetBody()       { return $('#sheetBody'); },
  get sheetFavBtn()     { return $('#sheetFavBtn'); },
  get toast()           { return $('#toast'); },
  get searchHistoryBar(){ return $('#searchHistoryBar'); },
  get hDropdown()       { return $('#hDropdown'); },
  get wbBadge()         { return $('#wbBadge'); },
};

// ══════════════════════════════════════
// 工具函数
// ══════════════════════════════════════
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const escHtml = (s) => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const timeAgo = (ts) => {
  const d = (Date.now() - ts) / 60000;
  if (d < 1) return '刚刚';
  if (d < 60) return Math.floor(d) + '分钟前';
  if (d < 1440) return Math.floor(d/60) + '小时前';
  return Math.floor(d/1440) + '天前';
};

const POS_MAP = { noun:'名词', verb:'动词', adj:'形容词', adv:'副词', prep:'前置词', conj:'连接词', pron:'代词', num:'数词' };
const POS_CLASS = { noun:'pos-noun', verb:'pos-verb', adj:'pos-adj', adv:'pos-adv' };
const getPosLabel = (p) => POS_MAP[p] || p || '';
const getPosClass = (p) => POS_CLASS[p] || 'pos-other';

// Toast
let _toastTimer;
function toast(msg) {
  DOM.toast.textContent = msg;
  DOM.toast.classList.add('show');
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => DOM.toast.classList.remove('show'), 1800);
}

// ══════════════════════════════════════
// 粒子动画
// ══════════════════════════════════════
function spawnParticles(el) {
  const r = el.getBoundingClientRect();
  const cx = r.left + r.width/2, cy = r.top + r.height/2;
  const colors = ['#FFB800','#FFD54F','#FFAB00','#FFE082','#FF8F00'];
  const ct = document.getElementById('particlesContainer');
  for (let i = 0; i < 12; i++) {
    const p = document.createElement('div'); p.className = 'particle';
    const a = Math.PI*2*i/12, dist = 20+Math.random()*30;
    p.style.cssText = `left:${cx}px;top:${cy}px;background:${colors[Math.floor(Math.random()*5)]};--dx:${Math.cos(a)*dist}px;--dy:${Math.sin(a)*dist}px;width:${4+Math.random()*4}px;height:${4+Math.random()*4}px`;
    ct.appendChild(p);
    setTimeout(() => p.remove(), 600);
  }
}

// ══════════════════════════════════════
// 加载 / 错误状态渲染
// ══════════════════════════════════════
function renderLoading() {
  return '<div class="loading-spinner"><div class="spinner"></div></div>';
}
function renderError(msg) {
  return `<div class="result-card" style="text-align:center;padding:32px">
    <p style="font-size:2rem;margin-bottom:8px">⚠️</p>
    <p style="color:var(--danger);font-weight:600">${escHtml(msg)}</p>
    <p style="font-size:0.8rem;color:var(--muted);margin-top:8px">请检查网络后重试</p>
  </div>`;
}

// ══════════════════════════════════════
// 语法表格组件
// ══════════════════════════════════════
function buildGrammarTables(w) {
  let html = '';
  const cases = ['主格','属格','与格','宾格','工具格','前置格'];

  if (w.pos === 'noun' && w.declension) {
    html += `<div class="grammar-section"><div class="grammar-title">📋 变格表 · ${w.gender==='m'?'阳性':w.gender==='f'?'阴性':'中性'}</div>
      <div style="overflow-x:auto;border-radius:8px;border:1px solid var(--rule)">
      <table class="grammar-table"><thead><tr><th>格</th><th>单数</th><th>复数</th></tr></thead><tbody>
      ${cases.map((c,i) => `<tr><td>${c}</td><td><strong>${escHtml(w.declension.singular[i]||'—')}</strong></td><td><strong>${escHtml(w.declension.plural[i]||'—')}</strong></td></tr>`).join('')}
      </tbody></table></div></div>`;
  }

  if (w.pos === 'verb' && w.conjugation) {
    html += `<div class="grammar-section"><div class="grammar-title">🔄 变位表 · 现在时</div>`;
    if (w.aspect) {
      html += `<div class="aspect-tags">
        <span class="aspect-tag aspect-imperf">${w.aspect==='imperf'?'未完成体':'完成体'}</span>
        ${w.aspectPair?`<span class="aspect-tag aspect-perf">对应体: ${escHtml(w.aspectPair)}</span>`:''}
      </div>`;
    }
    html += `<div style="overflow-x:auto;border-radius:8px;border:1px solid var(--rule)">
      <table class="grammar-table"><thead><tr><th>人称</th><th>现在时</th></tr></thead><tbody>
      ${['я','ты','он/она','мы','вы','они'].map((p,i) => `<tr><td>${p}</td><td><strong>${escHtml(w.conjugation.present[i]||'—')}</strong></td></tr>`).join('')}
      </tbody></table></div></div>`;
    if (w.conjugation.past) {
      html += `<div class="grammar-section"><div class="grammar-title">⏪ 过去时</div>
        <div style="overflow-x:auto;border-radius:8px;border:1px solid var(--rule)">
        <table class="grammar-table"><thead><tr><th>性/数</th><th>形式</th></tr></thead><tbody>
        <tr><td>阳性</td><td><strong>${escHtml(w.conjugation.past.m||'—')}</strong></td></tr>
        <tr><td>阴性</td><td><strong>${escHtml(w.conjugation.past.f||'—')}</strong></td></tr>
        <tr><td>中性</td><td><strong>${escHtml(w.conjugation.past.n||'—')}</strong></td></tr>
        <tr><td>复数</td><td><strong>${escHtml(w.conjugation.past.pl||'—')}</strong></td></tr>
        </tbody></table></div></div>`;
    }
    if (w.participle) {
      html += `<div class="grammar-section"><div class="grammar-title">📝 形动词</div>
        <div style="display:flex;gap:10px;font-size:0.85rem;flex-wrap:wrap">
        ${w.participle.active?`<span style="background:var(--green-50);padding:6px 12px;border-radius:8px">主动: <strong>${escHtml(w.participle.active)}</strong></span>`:''}
        ${w.participle.passive?`<span style="background:#E3F2FD;padding:6px 12px;border-radius:8px">被动: <strong>${escHtml(w.participle.passive)}</strong></span>`:''}
        </div></div>`;
    }
  }

  if (w.pos === 'adj' && w.adjDeclension) {
    html += `<div class="grammar-section"><div class="grammar-title">📋 形容词变格表</div>
      <div style="overflow-x:auto;border-radius:8px;border:1px solid var(--rule)">
      <table class="grammar-table"><thead><tr><th>格</th><th>阳性</th><th>阴性</th><th>中性</th><th>复数</th></tr></thead><tbody>
      ${cases.map((c,i) => `<tr><td>${c}</td><td><strong>${escHtml(w.adjDeclension.m?.[i]||'—')}</strong></td><td><strong>${escHtml(w.adjDeclension.f?.[i]||'—')}</strong></td><td><strong>${escHtml(w.adjDeclension.n?.[i]||'—')}</strong></td><td><strong>${escHtml(w.adjDeclension.pl?.[i]||'—')}</strong></td></tr>`).join('')}
      </tbody></table></div></div>`;
  }

  // 例句
  if (w.examples && w.examples.length) {
    html += `<div class="grammar-section"><div class="grammar-title">💬 例句</div><div class="example-list">
      ${w.examples.map(ex => `<div class="example-item"><div class="example-ru">${ex.ru}</div><div class="example-zh">${ex.zh}</div></div>`).join('')}
      </div></div>`;
  }
  return html;
}

// ══════════════════════════════════════
// 单词翻译渲染
// ══════════════════════════════════════
async function doWordTranslate(text) {
  DOM.wordResult.innerHTML = renderLoading();
  DOM.searchBtn.disabled = true;
  State.isTranslating = true;

  const data = await translate(text, 'word');
  State.isTranslating = false;
  DOM.searchBtn.disabled = false;

  if (data._fallback) toast('网络异常，显示示例数据');

  const w = data.words?.[0];
  if (!w) { DOM.wordResult.innerHTML = renderError('未查询到该单词'); return; }

  const lemma = w.lemma || w.original || text;
  const isFaved = State.wordBook.some(b => b.word === lemma);

  DOM.wordResult.innerHTML = `
    <div class="result-card anim-fade-up">
      <div class="word-main">
        <div>
          <div class="word-display">${escHtml(w.original || text)}</div>
          <div class="word-trans">${escHtml(w.translation || data.translation)}</div>
          <div style="margin-top:4px"><span class="pos-tag ${getPosClass(w.pos)}">${getPosLabel(w.pos)}${w.gender?' · '+(w.gender==='m'?'阳性':w.gender==='f'?'阴性':'中性'):''}</span></div>
        </div>
        <button class="fav-btn${isFaved?' faved':''}" onclick="window._toggleFav('${escHtml(lemma)}', this)">
          <span class="star-empty">☆</span><span class="star-full">★</span>
        </button>
      </div>
      ${buildGrammarTables(w)}
    </div>`;
}

// ══════════════════════════════════════
// 句子翻译渲染
// ══════════════════════════════════════
async function doSentenceTranslate(text) {
  DOM.sentenceResult.innerHTML = renderLoading();
  DOM.searchBtn.disabled = true;

  const data = await translate(text, 'sentence');
  DOM.searchBtn.disabled = false;
  if (data._fallback) toast('网络异常，显示示例数据');

  const words = data.words || [];
  const chips = words.map((w, i) => {
    const posCls = getPosClass(w.pos);
    const hasGrammar = w.pos === 'noun' || w.pos === 'verb' || w.pos === 'adj';
    return `<div class="word-chip anim-fade-up" style="animation-delay:${i*0.06}s" data-idx="${i}">
      <div class="chip-word">${escHtml(w.original || '')}</div>
      <div class="chip-trans">${escHtml(w.translation || '')}</div>
      <div class="chip-pos ${posCls}">${getPosLabel(w.pos)}</div>
    </div>`;
  }).join('');

  DOM.sentenceResult.innerHTML = `
    <div class="result-card anim-fade-up">
      <div style="font-size:1.1rem;font-weight:600;color:var(--ink);margin-bottom:8px">🇷🇺 原文</div>
      <div style="font-size:1rem;color:var(--ink);margin-bottom:14px;line-height:1.7">${escHtml(text)}</div>
      <div class="sentence-translation">${escHtml(data.translation || '')}</div>
      <div style="font-size:0.82rem;font-weight:600;color:var(--muted);margin-bottom:6px">点击单词查看语法详情 ↓</div>
      <div class="word-cards-scroll" id="sentenceChips">${chips}</div>
    </div>`;

  // 绑定点击事件
  document.getElementById('sentenceChips').addEventListener('click', (e) => {
    const chip = e.target.closest('.word-chip');
    if (!chip) return;
    const idx = parseInt(chip.dataset.idx);
    const w = words[idx];
    if (w && (w.pos === 'noun' || w.pos === 'verb' || w.pos === 'adj')) {
      openSheet(w);
    } else {
      toast('该单词暂无详细语法数据');
    }
  });
}

// ══════════════════════════════════════
// 段落翻译渲染
// ══════════════════════════════════════
async function doParagraphTranslate(text) {
  DOM.paragraphResult.innerHTML = renderLoading();
  DOM.searchBtn.disabled = true;

  const data = await translate(text, 'paragraph');
  DOM.searchBtn.disabled = false;
  if (data._fallback) toast('网络异常，显示示例数据');

  const sentences = data.sentences || [];
  const allWords = data.words || [];

  DOM.paragraphResult.innerHTML = sentences.map((s, si) => `
    <div class="para-block anim-fade-up" style="animation-delay:${si*0.1}s">
      <div class="para-ru">${escHtml(s.ru)}</div>
      <div class="para-zh">${escHtml(s.zh)}</div>
      ${allWords[si]?.length ? `<div style="margin-top:8px;font-size:0.78rem;color:var(--muted)">
        ${allWords[si].filter(w => w.pos==='noun'||w.pos==='verb'||w.pos==='adj').map(w => `<span class="clickable-word" style="cursor:pointer;margin-right:6px" data-lemma="${escHtml(w.lemma||w.original||'')}">${escHtml(w.original||'')}</span>`).join(' ')}
      </div>` : ''}
    </div>`).join('');

  // 绑定点击
  DOM.paragraphResult.querySelectorAll('.clickable-word').forEach(el => {
    el.addEventListener('click', () => {
      const lemma = el.dataset.lemma;
      const found = allWords.flat().find(w => (w.lemma||w.original) === lemma);
      if (found) openSheet(found);
      else toast('暂无该单词的详细数据');
    });
  });
}

// ══════════════════════════════════════
// 收藏逻辑
// ══════════════════════════════════════
window._toggleFav = function(lemma, btn) {
  const isFaved = State.wordBook.some(b => b.word === lemma);
  if (isFaved) {
    State.wordBook = State.wordBook.filter(b => b.word !== lemma);
    if (btn) btn.classList.remove('faved');
    toast('已移除');
  } else {
    // find translation from data context
    const txt = DOM.searchInput.value.trim();
    State.wordBook.unshift({ word: lemma, translation: '', time: Date.now() });
    if (btn) { btn.classList.add('faved'); spawnParticles(btn); }
    toast('已收藏 ☆');
  }
  localStorage.setItem('ruWordBook', JSON.stringify(State.wordBook));
  updateWbBadge();
};

// ══════════════════════════════════════
// Bottom Sheet
// ══════════════════════════════════════
function openSheet(wordData) {
  State.currentSheetWord = wordData.lemma || wordData.original;
  State.currentSheetData = wordData;

  DOM.sheetWord.textContent = wordData.original || '';
  const lemma = wordData.lemma || wordData.original || '';
  const isFaved = State.wordBook.some(b => b.word === lemma);

  DOM.sheetBody.innerHTML = `
    <p style="font-size:1.05rem;color:var(--ink);margin-bottom:8px">${escHtml(wordData.translation || '')}</p>
    <span class="pos-tag ${getPosClass(wordData.pos)}">${getPosLabel(wordData.pos)}${wordData.gender?' · '+(wordData.gender==='m'?'阳性':wordData.gender==='f'?'阴性':'中性'):''}</span>
    ${buildGrammarTables(wordData)}`;

  const favBtn = DOM.sheetFavBtn;
  if (isFaved) {
    favBtn.className = 'sheet-fav-btn remove';
    favBtn.innerHTML = '<span>🗑️</span> 从单词本移除';
  } else {
    favBtn.className = 'sheet-fav-btn add';
    favBtn.innerHTML = '<span>☆</span> 收藏到单词本';
  }
  favBtn.onclick = toggleSheetFav;

  DOM.sheetOverlay.classList.add('open');
  DOM.bottomSheet.classList.add('open');
  DOM.sheetBody.scrollTop = 0;
}

window.closeSheet = function() {
  DOM.sheetOverlay.classList.remove('open');
  DOM.bottomSheet.classList.remove('open');
  State.currentSheetWord = null;
  State.currentSheetData = null;
};

function toggleSheetFav() {
  const lemma = State.currentSheetWord;
  if (!lemma) return;
  window._toggleFav(lemma, DOM.sheetFavBtn);
  // refresh button
  const isFaved = State.wordBook.some(b => b.word === lemma);
  const favBtn = DOM.sheetFavBtn;
  if (isFaved) {
    favBtn.className = 'sheet-fav-btn remove';
    favBtn.innerHTML = '<span>🗑️</span> 从单词本移除';
  } else {
    favBtn.className = 'sheet-fav-btn add';
    favBtn.innerHTML = '<span>☆</span> 收藏到单词本';
  }
}

// ══════════════════════════════════════
// 单词本
// ══════════════════════════════════════
function renderWordBook() {
  const ct = DOM.wordBookContent;
  if (State.wordBook.length === 0) {
    ct.innerHTML = `<div class="wb-empty"><div class="empty-icon">📖</div><p>还没有收藏单词</p><p style="font-size:0.82rem">去翻译中探索吧</p></div>`;
    return;
  }
  ct.innerHTML = `
    <div class="wb-sort-bar">
      <button class="wb-sort-btn active" id="sortTime">按时间</button>
      <button class="wb-sort-btn" id="sortAlpha">按字母</button>
    </div>
    <div class="wordbook-list">
      ${State.wordBook.map((w,i) => `<div class="wordbook-item anim-fade-up" style="animation-delay:${i*0.04}s">
        <div><div class="wb-word">${escHtml(w.word)}</div><div class="wb-trans">${escHtml(w.translation)}</div></div>
        <div class="wb-actions"><button class="wb-del-btn" data-word="${escHtml(w.word)}">✕</button></div>
      </div>`).join('')}
    </div>`;
  // events
  document.getElementById('sortTime').onclick = () => sortWordBook('time');
  document.getElementById('sortAlpha').onclick = () => sortWordBook('alpha');
  ct.querySelectorAll('.wb-del-btn').forEach(b => {
    b.onclick = (e) => { e.stopPropagation(); const word = b.dataset.word; removeWord(word); };
  });
  ct.querySelectorAll('.wordbook-item').forEach(el => {
    el.onclick = () => {
      const word = el.querySelector('.wb-word').textContent;
      // Try to trigger translation
      DOM.searchInput.value = word;
      switchPage('translate');
      switchMode('word');
      doWordTranslate(word);
    };
  });
}

function sortWordBook(mode) {
  if (mode === 'time') State.wordBook.sort((a,b) => b.time - a.time);
  else State.wordBook.sort((a,b) => a.word.localeCompare(b.word, 'ru'));
  renderWordBook();
}

function removeWord(word) {
  State.wordBook = State.wordBook.filter(b => b.word !== word);
  localStorage.setItem('ruWordBook', JSON.stringify(State.wordBook));
  toast('已移除');
  renderWordBook();
  updateWbBadge();
}

function updateWbBadge() {
  DOM.wbBadge.style.display = State.wordBook.length ? 'flex' : 'none';
  DOM.wbBadge.textContent = State.wordBook.length > 99 ? '99+' : State.wordBook.length;
}

// ══════════════════════════════════════
// 历史记录（搜索栏集成）
// ══════════════════════════════════════
function addHistory(text, mode) {
  State.history.unshift({ text: text.substring(0, 80), mode, time: Date.now() });
  if (State.history.length > 50) State.history = State.history.slice(0, 50);
  localStorage.setItem('ruHistory', JSON.stringify(State.history));
  updateHistoryBar();
}

function updateHistoryBar() {
  const bar = DOM.searchHistoryBar;
  if (State.history.length === 0) { bar.style.display = 'none'; return; }
  bar.style.display = 'flex';
  bar.querySelector('span').textContent = '🕐 最近 · ' + State.history.length + '条';
}

window.toggleHistoryDropdown = function(e) {
  e.stopPropagation();
  const dd = DOM.hDropdown;
  if (dd.classList.contains('open')) { dd.classList.remove('open'); return; }
  let html = State.history.map(h => `
    <div class="h-drop-item" data-text="${escHtml(h.text)}" data-mode="${h.mode}">
      <span class="h-type h-type-${h.mode==='word'?'word':h.mode==='sentence'?'sent':'para'}">${h.mode==='word'?'词':h.mode==='sentence'?'句':'段'}</span>
      <span class="h-drop-text">${escHtml(h.text)}</span>
      <span class="h-drop-time">${timeAgo(h.time)}</span>
    </div>`).join('');
  html += '<div class="h-drop-clear" id="clearHistory">清空全部记录</div>';
  dd.innerHTML = html;
  dd.classList.add('open');
  // events
  dd.querySelectorAll('.h-drop-item').forEach(el => {
    el.onclick = () => replayFromHistory(el.dataset.text, el.dataset.mode);
  });
  document.getElementById('clearHistory').onclick = clearHistoryDropdown;
  setTimeout(() => document.addEventListener('click', window.closeHistoryDropdown, { once: true }), 100);
};

window.closeHistoryDropdown = function() {
  DOM.hDropdown.classList.remove('open');
};

function replayFromHistory(text, mode) {
  window.closeHistoryDropdown();
  switchMode(mode);
  switchPage('translate');
  DOM.searchInput.value = text;
  setTimeout(() => doTranslate(), 200);
}

function clearHistoryDropdown() {
  State.history = [];
  localStorage.setItem('ruHistory', JSON.stringify([]));
  window.closeHistoryDropdown();
  updateHistoryBar();
  toast('历史记录已清空');
}

// ══════════════════════════════════════
// 「我的」页面
// ══════════════════════════════════════
function renderMyPage() {
  const totalWords = State.wordBook.length;
  const uniqueWords = new Set(State.wordBook.map(w => w.word)).size;
  DOM.myContent.innerHTML = `
    <div class="profile-card anim-fade-up">
      <div class="profile-avatar">🙋</div>
      <div class="profile-name">俄语学习者</div>
      <div class="profile-desc">每天进步一点点</div>
      <div class="profile-stats">
        <div class="profile-stat"><div class="ps-num">${totalWords}</div><div class="ps-label">收藏单词</div></div>
        <div class="profile-stat"><div class="ps-num">${uniqueWords}</div><div class="ps-label">独立词汇</div></div>
        <div class="profile-stat"><div class="ps-num">${State.history.length}</div><div class="ps-label">翻译记录</div></div>
      </div>
    </div>
    <div class="login-prompt anim-fade-up" style="animation-delay:0.1s">
      <h3>🔐 登录同步数据</h3>
      <p>登录后可将单词本和记录同步到云端，多设备共享学习进度</p>
      <div class="login-btn-placeholder">登录功能即将上线</div>
    </div>`;
}

// ══════════════════════════════════════
// 页面 / 模式切换
// ══════════════════════════════════════
function switchPage(page) {
  State.currentPage = page;
  $$('.page').forEach(p => p.classList.remove('active'));
  $$('.nav-item').forEach(n => n.classList.remove('active'));
  $('[data-page="' + page + '"]').classList.add('active');

  if (page === 'translate') {
    $('#page' + State.currentMode.charAt(0).toUpperCase() + State.currentMode.slice(1)).classList.add('active');
    DOM.modeTabs.style.display = 'flex';
    $('.search-section').style.display = 'block';
    updateHistoryBar();
  } else if (page === 'wordbook') {
    DOM.modeTabs.style.display = 'none';
    $('.search-section').style.display = 'none';
    $('#pageWordBook').classList.add('active');
    renderWordBook();
  } else if (page === 'my') {
    DOM.modeTabs.style.display = 'none';
    $('.search-section').style.display = 'none';
    $('#pageMy').classList.add('active');
    renderMyPage();
  }
}

function switchMode(mode) {
  State.currentMode = mode;
  $$('.mode-tab').forEach(t => t.classList.remove('active'));
  $('[data-mode="' + mode + '"]').classList.add('active');
  DOM.searchInput.placeholder = { word:'输入俄语单词', sentence:'输入俄语句子', paragraph:'输入俄语段落' }[mode];
  if (State.currentPage === 'translate') {
    $$('.page').forEach(p => p.classList.remove('active'));
    $('#page' + mode.charAt(0).toUpperCase() + mode.slice(1)).classList.add('active');
  }
}

// 全局暴露
window.switchPage = switchPage;
window.switchMode = switchMode;

// ══════════════════════════════════════
// 翻译入口
// ══════════════════════════════════════
function doTranslate() {
  const input = DOM.searchInput.value.trim();
  if (!input || State.isTranslating) return;
  addHistory(input, State.currentMode);

  if (State.currentMode === 'word') doWordTranslate(input);
  else if (State.currentMode === 'sentence') doSentenceTranslate(input);
  else if (State.currentMode === 'paragraph') doParagraphTranslate(input);
}

// 全局暴露
window.doTranslate = doTranslate;

// ══════════════════════════════════════
// 冷启动：首屏预设示例
// ══════════════════════════════════════
function loadPresetSample() {
  const w = SAMPLE_WORD.words[0];
  const isFaved = State.wordBook.some(b => b.word === (w.lemma || 'читать'));
  DOM.wordResult.innerHTML = `
    <div class="result-card anim-fade-up">
      <div class="word-main">
        <div>
          <div class="word-display">${escHtml(w.original)}</div>
          <div class="word-trans">${escHtml(w.translation)}</div>
          <div style="margin-top:4px"><span class="pos-tag pos-verb">动词 · 未完成体</span></div>
        </div>
        <button class="fav-btn${isFaved?' faved':''}" onclick="window._toggleFav('${escHtml(w.lemma||'читать')}', this)">
          <span class="star-empty">☆</span><span class="star-full">★</span>
        </button>
      </div>
      ${buildGrammarTables(w)}
    </div>`;
}

// ══════════════════════════════════════
// 入口
// ══════════════════════════════════════
function init() {
  renderWordBook();
  updateWbBadge();
  updateHistoryBar();
  loadPresetSample();

  // 回车键触发翻译
  DOM.searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') doTranslate();
  });
}

// 对外暴露翻译函数（供 HTML onclick 使用）
window._translateWord = (t) => doWordTranslate(t);

init();
