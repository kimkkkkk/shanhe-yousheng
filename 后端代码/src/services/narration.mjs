/**
 * 解说生成：提示词、DeepSeek 调用、JSON 校验。
 * 约束：6 段固定结构、只使用给定资料、不输出 Markdown。
 */
import { AiError } from './deepseek.mjs';

export const SECTION_HEADINGS = ['画面', '此地', '旧事', '风物', '诗里', '收束'];

const PLACE_FIELDS = ['name', 'province', 'city', 'intro', 'history', 'culture', 'food', 'custom', 'season', 'tagline'];

function pickPlace(place = {}) {
  const picked = {};
  for (const field of PLACE_FIELDS) {
    if (place[field]) picked[field] = String(place[field]).slice(0, 800);
  }
  if (place.poem) {
    picked.poem =
      typeof place.poem === 'string'
        ? place.poem.slice(0, 300)
        : [place.poem.text, place.poem.title, place.poem.author].filter(Boolean).join(' · ').slice(0, 300);
  }
  return picked;
}

export function buildNarrationMessages({ imageDataUrl, place, scene, dialect, detail = 'low' }) {
  if (!imageDataUrl || !String(imageDataUrl).startsWith('data:image/')) {
    throw new AiError('INVALID_IMAGE', '缺少有效的图片 data URL');
  }

  const facts = pickPlace(place);
  const sceneName = scene?.name || scene?.id || '未识别';
  const detailLevel = detail === 'high' ? 'high' : 'low';
  const dialectName = dialect?.name || '普通话';
  const dialectStyle =
    dialect && dialect.id !== 'mandarin'
      ? `请使用「${dialectName}」的方言风格写作（${dialect?.note || '方言'}）：可以用该方言常见的语气词、句式和称呼，但要让非本地读者仍能读懂；这是风格化写作，不要冒充严格的语言学转写。`
      : '请使用自然、克制的标准普通话写作。';

  const system = [
    '你是「山河有声」的解说撰稿人，为一张旅行风景照写一段有地方感的中文解说。',
    '硬性要求：',
    '1. 只使用用户消息中提供的地点资料；资料没有写到的年代、人物、诗句、店名，一律不要编造。',
    '2. 资料不足时写“史料未详”或留白，不要用想象补齐。',
    '3. 固定 6 段，heading 必须依次是：画面、此地、旧事、风物、诗里、收束。',
    '4. 每段 60–120 字，总字数 400–800 字。',
    `5. 语言风格：${dialectStyle}`,
    '6. 只输出一个 JSON 对象，不要 Markdown、不要代码块、不要解释。',
    'JSON 结构：',
    '{"title":"一句话标题（不超过 24 字）","paragraphs":[{"heading":"画面","text":"..."},{"heading":"此地","text":"..."},{"heading":"旧事","text":"..."},{"heading":"风物","text":"..."},{"heading":"诗里","text":"..."},{"heading":"收束","text":"..."}]}'
  ].join('\n');

  const userText = [
    `地点资料（JSON）：${JSON.stringify(facts)}`,
    `本地识别场景：${sceneName}`,
    `目标方言：${dialectName}`,
    '请结合照片与资料，按上述 JSON 结构写解说。',
    '照片里没有的东西不要写；不确定的地名不要写。'
  ].join('\n');

  return [
    { role: 'system', content: system },
    {
      role: 'user',
      content: [
        { type: 'text', text: userText },
        { type: 'image_url', image_url: { url: imageDataUrl, detail: detailLevel } }
      ]
    }
  ];
}

/** 去掉可能的 ```json 围栏，取第一个 { 到最后一个 }。 */
export function extractJson(text) {
  if (typeof text !== 'string') return null;
  let cleaned = text.trim();
  const fence = cleaned.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fence) cleaned = fence[1].trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  return cleaned.slice(start, end + 1);
}

export function parseNarration(text) {
  const json = extractJson(text);
  if (!json) throw new AiError('AI_INVALID_OUTPUT', 'AI 返回的不是 JSON');
  let data;
  try {
    data = JSON.parse(json);
  } catch {
    throw new AiError('AI_INVALID_OUTPUT', 'AI 返回的 JSON 无法解析');
  }

  const title = typeof data.title === 'string' ? data.title.trim() : '';
  if (!title || title.length > 40) {
    throw new AiError('AI_INVALID_OUTPUT', 'AI 返回的标题缺失或过长');
  }

  if (!Array.isArray(data.paragraphs) || data.paragraphs.length !== SECTION_HEADINGS.length) {
    throw new AiError('AI_INVALID_OUTPUT', 'AI 返回的段落数量不是 6');
  }

  const paragraphs = data.paragraphs.map((item, index) => {
    if (!item || typeof item !== 'object') {
      throw new AiError('AI_INVALID_OUTPUT', 'AI 段落结构不合法');
    }
    const heading = String(item.heading || '').trim();
    const body = String(item.text || '').trim();
    if (heading !== SECTION_HEADINGS[index]) {
      throw new AiError('AI_INVALID_OUTPUT', `第 ${index + 1} 段标题应为「${SECTION_HEADINGS[index]}」`);
    }
    if (body.length < 10 || body.length > 260) {
      throw new AiError('AI_INVALID_OUTPUT', `第 ${index + 1} 段长度不合法`);
    }
    return { heading, text: body };
  });

  const full = paragraphs.map((item) => item.text).join('\n');
  if (full.length < 150) {
    throw new AiError('AI_INVALID_OUTPUT', 'AI 全文过短');
  }

  return { title, paragraphs, full };
}

/**
 * @param {{ client: ReturnType<import('./deepseek.mjs').createDeepSeekClient>,
 *           imageBuffer: Buffer, mime: string, place: object, scene: object,
 *           detail?: 'low'|'high' }} input
 */
export async function generateNarration({ client, imageBuffer, mime, place, scene, dialect, detail = 'low' }) {
  if (!Buffer.isBuffer(imageBuffer) || imageBuffer.length === 0) {
    throw new AiError('INVALID_IMAGE', '图片内容为空');
  }
  const allowed = new Set(['image/jpeg', 'image/png', 'image/webp']);
  if (!allowed.has(mime)) {
    throw new AiError('INVALID_IMAGE', '只支持 JPEG / PNG / WebP');
  }

  const imageDataUrl = `data:${mime};base64,${imageBuffer.toString('base64')}`;
  const messages = buildNarrationMessages({ imageDataUrl, place, scene, dialect, detail });

  const result = await client.chat({
    messages,
    maxTokens: 1600,
    temperature: 0.7,
    responseFormat: { type: 'json_object' }
  });

  return {
    narration: parseNarration(result.text),
    usage: result.usage,
    requestId: result.requestId,
    model: result.model
  };
}
