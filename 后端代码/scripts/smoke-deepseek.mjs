/**
 * DeepSeek 真实联调（会消耗少量 Token）。
 * 运行：node 后端代码/scripts/smoke-deepseek.mjs
 * 只输出摘要，不输出 API Key、base64 或完整提示词。
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { getAiConfig, PROJECT_ROOT } from '../src/config.mjs';
import { createDeepSeekClient } from '../src/services/deepseek.mjs';
import { generateNarration } from '../src/services/narration.mjs';

const config = getAiConfig();
const client = createDeepSeekClient(config);
const started = Date.now();

try {
  const ping = await client.chat({
    messages: [{ role: 'user', content: '只回复两个字：收到' }],
    maxTokens: 16,
    temperature: 0
  });
  console.log('text  OK', JSON.stringify({ model: ping.model, reply: ping.text.trim().slice(0, 20), ms: Date.now() - started }));

  const image = readFileSync(resolve(PROJECT_ROOT, '测试代码/artifacts/ai-smoke.jpg'));
  const result = await generateNarration({
    client,
    imageBuffer: image,
    mime: 'image/jpeg',
    detail: 'low',
    scene: { id: 'lake-mirror', name: '湖光山色' },
    place: {
      name: '西湖',
      province: '浙江杭州',
      history: '西湖原为浅海湾，后经疏浚成湖。白居易、苏东坡都曾主持修堤。',
      culture: '三面云山一面城，是中国山水审美的代表景观之一。',
      poem: '欲把西湖比西子，淡妆浓抹总相宜。',
      poemAuthor: '苏轼',
      food: '片儿川、东坡肉、龙井虾仁、藕粉。',
      season: '春看苏堤桃柳，夏看曲院风荷，秋闻满陇桂雨，冬等断桥残雪。'
    }
  });

  console.log('vision OK', JSON.stringify({
    model: result.model,
    title: result.narration.title,
    headings: result.narration.paragraphs.map((item) => item.heading),
    chars: result.narration.full.length,
    usage: result.usage,
    requestId: result.requestId,
    ms: Date.now() - started
  }));
} catch (error) {
  console.error('smoke FAILED', JSON.stringify({
    code: error.code || error.name,
    status: error.status,
    message: error.message,
    requestId: error.requestId
  }));
  process.exit(1);
}
