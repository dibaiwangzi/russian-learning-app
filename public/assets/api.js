/**
 * api.js — 翻译 API 服务层
 * 负责与 /api/translate 通信，内置硬编码示例数据作为冷启动兜底
 */

// ── 硬编码示例数据（首屏预设 + API 失败降级） ──
export const SAMPLE_WORD = {
  mode: 'word',
  translation: '读，阅读',
  words: [{
    original: 'чита́ть', lemma: 'чита́ть', translation: '读，阅读',
    pos: 'verb', pronunciation: 'чита́ть', gender: null,
    aspect: 'imperf', aspectPair: 'прочита́ть',
    declension: null, adjDeclension: null,
    conjugation: {
      present: ['чита́ю', 'чита́ешь', 'чита́ет', 'чита́ем', 'чита́ете', 'чита́ют'],
      past: { m: 'чита́л', f: 'чита́ла', n: 'чита́ло', pl: 'чита́ли' }
    },
    participle: { active: 'чита́ющий', passive: 'чита́емый' },
    examples: [
      { ru: 'Я чита́ю ру́сскую литерату́ру.', zh: '我在读俄罗斯文学。' },
      { ru: 'Он чита́л э́ту кни́гу вчера́.', zh: '他昨天读了这本书。' }
    ]
  }]
};

export const SAMPLE_SENTENCE = {
  mode: 'sentence',
  translation: '我在读一本有趣的书。',
  words: [
    { original: 'Я', lemma: 'я', translation: '我', pos: 'pron' },
    { original: 'чита́ю', lemma: 'чита́ть', translation: '读', pos: 'verb', aspect: 'imperf', aspectPair: 'прочита́ть',
      conjugation: { present: ['чита́ю','чита́ешь','чита́ет','чита́ем','чита́ете','чита́ют'], past: {m:'чита́л',f:'чита́ла',n:'чита́ло',pl:'чита́ли'} },
      participle: { active: 'чита́ющий', passive: 'чита́емый' }, examples: [{ru:'Я чита́ю кни́гу.',zh:'我在读书。'}] },
    { original: 'интере́сную', lemma: 'интере́сный', translation: '有趣的', pos: 'adj',
      adjDeclension: { m:['интере́сный','интере́сного','интере́сному','интере́сный','интере́сным','о интере́сном'], f:['интере́сная','интере́сной','интере́сной','интере́сную','интере́сной','о интере́сной'], n:['интере́сное','интере́сного','интере́сному','интере́сное','интере́сным','о интере́сном'], pl:['интере́сные','интере́сных','интере́сным','интере́сные','интере́сными','о интере́сных'] } },
    { original: 'кни́гу', lemma: 'кни́га', translation: '书', pos: 'noun', gender:'f',
      declension: { singular:['кни́га','кни́ги','кни́ге','кни́гу','кни́гой','о кни́ге'], plural:['кни́ги','книг','кни́гам','кни́ги','кни́гами','о кни́гах'] } }
  ]
};

export const SAMPLE_PARAGRAPH = {
  mode: 'paragraph',
  translation: '莫斯科是俄罗斯的首都。|这是一座非常大而美丽的城市。|市中心是克里姆林宫。',
  sentences: [
    { ru: 'Москва́ — столи́ца Росси́и.', zh: '莫斯科是俄罗斯的首都。' },
    { ru: 'Э́то о́чень большо́й и краси́вый го́род.', zh: '这是一座非常大而美丽的城市。' },
    { ru: 'В це́нтре го́рода нахо́дится Кремль.', zh: '市中心是克里姆林宫。' }
  ],
  words: [
    [{ original:'Москва́', lemma:'Москва́', translation:'莫斯科', pos:'noun', gender:'f' }],
    [{ original:'го́род', lemma:'го́род', translation:'城市', pos:'noun', gender:'m' }],
    [{ original:'Кремль', lemma:'Кремль', translation:'克里姆林宫', pos:'noun', gender:'m' }]
  ]
};

// ── API 调用（带超时） ──
async function callTranslateAPI(text, mode) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25000);

  try {
    const res = await fetch('/api/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, mode }),
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `请求失败 (${res.status})`);
    }
    return await res.json();
  } catch (err) {
    clearTimeout(timeout);
    if (err.name === 'AbortError') throw new Error('请求超时，请检查网络后重试');
    throw err;
  }
}

// ── 公开导出：翻译入口（自动判断模式 + API失败降级到示例数据） ──
export async function translate(text, mode) {
  const wordCount = text.trim().split(/\s+/).length;
  const autoMode = mode || (wordCount === 1 ? 'word' : wordCount <= 25 ? 'sentence' : 'paragraph');

  try {
    return await callTranslateAPI(text, autoMode);
  } catch (apiErr) {
    console.warn('API 调用失败，降级使用示例数据:', apiErr.message);
    // 根据模式返回对应示例
    if (autoMode === 'word') return { ...SAMPLE_WORD, _fallback: apiErr.message };
    if (autoMode === 'paragraph') return { ...SAMPLE_PARAGRAPH, _fallback: apiErr.message };
    return { ...SAMPLE_SENTENCE, _fallback: apiErr.message };
  }
}
