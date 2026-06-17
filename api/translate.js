/**
 * 俄语学伴 — 翻译 API（Vercel Serverless Function）
 * 接入 DeepSeek API，统一处理单词/句子/段落翻译 + 语法解析
 */

// ── 系统提示词：指导模型按结构化 JSON 返回 ──
const SYSTEM_PROMPT = `你是一位专业的俄语语言学家和翻译专家，服务中文母语者。

用户会输入一段俄语文本。你需要完成以下任务并以严格 JSON 格式返回（不要 markdown 代码块，只要纯 JSON）:

{
  "mode": "word|sentence|paragraph",
  "translation": "中文译文",
  "words": [
    {
      "original": "俄语原词（带重音标注，如 чита́ть）",
      "lemma": "词的原形",
      "translation": "中文简译",
      "pos": "noun|verb|adj|adv|prep|conj|pron|num|other",
      "pronunciation": "重音标注（如 чита́ть）",
      "gender": "m|f|n|null（仅名词）",
      "aspect": "imperf|perf|null（仅动词,未完成体/完成体）",
      "aspectPair": "对应的体形式或null（仅动词）",
      "declension": {
        "singular": ["主格", "属格", "与格", "宾格", "工具格", "前置格"],
        "plural": ["主格", "属格", "与格", "宾格", "工具格", "前置格"]
      } 或 null（名词/形容词提供完整6格×单复数, 每个值都带重音标注）,
      "adjDeclension": {
        "m": [...6格],
        "f": [...6格],
        "n": [...6格],
        "pl": [...6格]
      } 或 null（仅形容词）,
      "conjugation": {
        "present": ["я形式","ты形式","он形式","мы形式","вы形式","они形式"],
        "past": {"m":"阳性","f":"阴性","n":"中性","pl":"复数"}
      } 或 null（仅动词, 每个值都带重音）,
      "participle": {"active":"主动形动词或null","passive":"被动形动词或null"} 或 null,
      "examples": [{"ru":"俄语例句（带重音）","zh":"中文翻译"}] 或 []
    }
  ]
}

规则：
1. 所有俄语单词必须用俄语正字加重音符标注重音（如 кни́га, чита́ть, стола́）
2. 重音标注用 U+0301 combining acute accent
3. 对于名词，必须给出完整的6格×单复数变格表
4. 对于动词，必须给出现在时6人称变位 + 过去时4形式 + 完成体/未完成体对
5. 对于形容词，必须给出6格×3性+复数的完整变格表
6. examples 至少给出 2 个俄语例句（带重音）+ 中文翻译
7. 对于单个单词查询（mode=word），只返回一个词的完整数据
8. 对于句子（mode=sentence），返回整体译文 + 每个词的简要信息（原文、简译、词性），对实词（名/动/形）提供完整变格变位
9. 对于段落（mode=paragraph），按句拆分，每句对应译文
10. 只返回JSON，不要任何解释文字`;

// ── 构建用户提示词 ──
function buildUserPrompt(text, mode) {
  if (mode === 'word') {
    return `请分析以下俄语单词，提供完整释义和语法信息：\n\n"${text}"\n\n返回 mode="word"`;
  } else if (mode === 'sentence') {
    return `请翻译以下俄语句子，并对句中每个实词（名词、动词、形容词）提供完整语法分析：\n\n"${text}"\n\n返回 mode="sentence"`;
  } else {
    return `请翻译以下俄语段落（按句拆分），并对句中每个实词提供语法分析：\n\n"${text}"\n\n返回 mode="paragraph"`;
  }
}

// ── Vercel Serverless Handler ──
export default async function handler(req, res) {
  // CORS 头
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: '仅支持 POST 请求' });
  }

  const { text, mode } = req.body || {};
  if (!text || !text.trim()) {
    return res.status(400).json({ error: '请输入俄语文本' });
  }

  const apiKey = process.env.DEEPSEEK_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: '服务配置错误：未设置 API Key' });
  }

  const trimmedText = text.trim();
  const textMode = mode || (trimmedText.split(/\s+/).length === 1 ? 'word' : 'sentence');

  try {
    const response = await fetch('https://api.deepseek.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: 'deepseek-chat',
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: buildUserPrompt(trimmedText, textMode) },
        ],
        temperature: 0.2,
        max_tokens: 4000,
        response_format: { type: 'json_object' },
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      console.error('DeepSeek API error:', response.status, errText);
      return res.status(502).json({
        error: `AI 服务暂时不可用（${response.status}），请稍后重试`,
      });
    }

    const data = await response.json();
    const content = data.choices?.[0]?.message?.content;

    if (!content) {
      return res.status(502).json({ error: 'AI 返回内容为空，请重试' });
    }

    // 解析 JSON（容错处理可能的 markdown 代码块包裹）
    let parsed;
    try {
      const cleaned = content.replace(/```json\s*/g, '').replace(/```\s*/g, '').trim();
      parsed = JSON.parse(cleaned);
    } catch (parseErr) {
      console.error('JSON parse error:', parseErr.message);
      console.error('Raw content:', content.substring(0, 500));
      return res.status(502).json({
        error: 'AI 返回格式异常，请稍后重试',
        raw: content.substring(0, 300),
      });
    }

    return res.status(200).json(parsed);
  } catch (err) {
    console.error('Translate API error:', err.message);
    return res.status(502).json({
      error: '网络连接失败，请检查网络后重试',
    });
  }
}
