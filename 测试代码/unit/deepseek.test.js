import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AiError,
  chatCompletionsUrl,
  createDeepSeekClient
} from '../../后端代码/src/services/deepseek.mjs';
import {
  SECTION_HEADINGS,
  buildNarrationMessages,
  extractJson,
  generateNarration,
  parseNarration
} from '../../后端代码/src/services/narration.mjs';

const CONFIG = {
  apiKey: 'sk-secret-test',
  baseUrl: 'https://api.deepseek.com',
  model: 'deepseek-flash',
  timeoutMs: 2000
};

const paragraph = '湖面很安静，远处的山把轮廓压得很低，风从水面上慢慢吹过来。';
const narration = {
  title: '一湖山影，日色淡妆',
  paragraphs: SECTION_HEADINGS.map((heading) => ({ heading, text: paragraph }))
};

function response(payload, { status = 200, headers = {} } = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => headers[name.toLowerCase()] ?? null },
    json: async () => payload
  };
}

function captureFetch(payload, options) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) });
    return response(payload, options);
  };
  fetchImpl.calls = calls;
  return fetchImpl;
}

test('chatCompletionsUrl joins base url with or without trailing slash', () => {
  assert.equal(chatCompletionsUrl('https://api.deepseek.com'), 'https://api.deepseek.com/chat/completions');
  assert.equal(chatCompletionsUrl('https://api.deepseek.com/'), 'https://api.deepseek.com/chat/completions');
  assert.equal(chatCompletionsUrl('https://api.deepseek.com/v1'), 'https://api.deepseek.com/v1/chat/completions');
});

test('chat sends auth, model, thinking disabled and returns text', async () => {
  const fetchImpl = captureFetch({
    id: 'req_1',
    model: 'deepseek-flash',
    choices: [{ message: { content: '收到' } }],
    usage: { total_tokens: 7 }
  });
  const client = createDeepSeekClient(CONFIG, { fetchImpl });
  const result = await client.chat({
    messages: [{ role: 'user', content: '只回复两个字：收到' }],
    maxTokens: 16,
    temperature: 0,
    responseFormat: { type: 'json_object' }
  });

  const call = fetchImpl.calls[0];
  assert.equal(call.url, 'https://api.deepseek.com/chat/completions');
  assert.equal(call.init.headers.Authorization, 'Bearer sk-secret-test');
  assert.equal(call.body.model, 'deepseek-flash');
  assert.equal(call.body.thinking.type, 'disabled');
  assert.equal(call.body.response_format.type, 'json_object');
  assert.equal(call.body.stream, false);
  assert.equal(result.text, '收到');
  assert.equal(result.requestId, 'req_1');
});

test('non-ok response maps to AiError without leaking the key', async () => {
  const fetchImpl = captureFetch({ error: { message: 'invalid key' } }, { status: 401 });
  const client = createDeepSeekClient(CONFIG, { fetchImpl });

  await assert.rejects(
    () => client.chat({ messages: [{ role: 'user', content: 'hi' }] }),
    (error) => {
      assert.ok(error instanceof AiError);
      assert.equal(error.code, 'AI_AUTH');
      assert.equal(error.status, 401);
      assert.ok(!error.message.includes('sk-secret-test'));
      return true;
    }
  );
});

test('empty content maps to AI_EMPTY', async () => {
  const fetchImpl = captureFetch({ choices: [{ message: { content: '' } }] });
  const client = createDeepSeekClient(CONFIG, { fetchImpl });
  await assert.rejects(
    () => client.chat({ messages: [{ role: 'user', content: 'hi' }] }),
    (error) => error.code === 'AI_EMPTY'
  );
});

test('timeout aborts the request and maps to AI_TIMEOUT', async () => {
  const fetchImpl = (url, { signal }) =>
    new Promise((resolve, reject) => {
      if (signal.aborted) {
        const error = new Error('aborted');
        error.name = 'AbortError';
        reject(error);
        return;
      }
      signal.addEventListener(
        'abort',
        () => {
          const error = new Error('aborted');
          error.name = 'AbortError';
          reject(error);
        },
        { once: true }
      );
    });

  const client = createDeepSeekClient({ ...CONFIG, timeoutMs: 30 }, { fetchImpl });
  await assert.rejects(
    () => client.chat({ messages: [{ role: 'user', content: 'hi' }] }),
    (error) => error.code === 'AI_TIMEOUT'
  );
});

test('network failure maps to AI_NETWORK', async () => {
  const fetchImpl = async () => {
    throw new Error('socket hang up');
  };
  const client = createDeepSeekClient(CONFIG, { fetchImpl });
  await assert.rejects(
    () => client.chat({ messages: [{ role: 'user', content: 'hi' }] }),
    (error) => error.code === 'AI_NETWORK'
  );
});

test('parseNarration accepts valid JSON and computes full text', () => {
  const parsed = parseNarration(JSON.stringify(narration));
  assert.equal(parsed.paragraphs.length, 6);
  assert.equal(parsed.paragraphs[0].heading, '画面');
  assert.ok(parsed.full.includes(paragraph));
});

test('parseNarration strips markdown fences', () => {
  const parsed = parseNarration('```json\n' + JSON.stringify(narration) + '\n```');
  assert.equal(parsed.title, '一湖山影，日色淡妆');
});

test('parseNarration rejects wrong headings and missing paragraphs', () => {
  const wrongHeading = structuredClone(narration);
  wrongHeading.paragraphs[2].heading = '传说';
  assert.throws(() => parseNarration(JSON.stringify(wrongHeading)), (error) => error.code === 'AI_INVALID_OUTPUT');

  const tooFew = structuredClone(narration);
  tooFew.paragraphs.pop();
  assert.throws(() => parseNarration(JSON.stringify(tooFew)), (error) => error.code === 'AI_INVALID_OUTPUT');
});

test('extractJson returns null for plain text', () => {
  assert.equal(extractJson('没有 JSON'), null);
});

test('buildNarrationMessages includes image, detail and only allowed place facts', () => {
  const messages = buildNarrationMessages({
    imageDataUrl: 'data:image/jpeg;base64,AAAA',
    scene: { id: 'lake-mirror', name: '湖光山色' },
    detail: 'high',
    place: {
      name: '西湖',
      province: '浙江杭州',
      history: '白居易与苏东坡都修过堤。',
      secretToken: 'should-not-appear'
    }
  });

  const user = messages.find((message) => message.role === 'user');
  const image = user.content.find((part) => part.type === 'image_url');
  assert.equal(image.image_url.detail, 'high');
  assert.ok(image.image_url.url.startsWith('data:image/jpeg;base64,'));
  const text = user.content.find((part) => part.type === 'text').text;
  assert.ok(text.includes('白居易'));
  assert.ok(!text.includes('should-not-appear'));
  assert.ok(messages[0].content.includes('只输出一个 JSON'));
});

test('buildNarrationMessages asks for the selected dialect style', () => {
  const messages = buildNarrationMessages({
    imageDataUrl: 'data:image/jpeg;base64,AAAA',
    scene: { id: 'lake-mirror', name: '湖光山色' },
    dialect: { id: 'sichuan', name: '四川话', note: '西南官话' },
    place: { name: '西湖', poem: { text: '欲把西湖比西子', title: '《饮湖上初晴后雨》', author: '苏轼' } }
  });
  const user = messages.find((message) => message.role === 'user');
  const text = user.content.find((part) => part.type === 'text').text;
  assert.ok(messages[0].content.includes('四川话'));
  assert.ok(text.includes('目标方言：四川话'));
  assert.ok(text.includes('欲把西湖比西子'));
});

test('generateNarration calls the model and returns six validated paragraphs', async () => {
  const fetchImpl = captureFetch({
    model: 'deepseek-flash',
    choices: [{ message: { content: JSON.stringify(narration) } }],
    usage: { total_tokens: 100 }
  });
  const client = createDeepSeekClient(CONFIG, { fetchImpl });

  const result = await generateNarration({
    client,
    imageBuffer: Buffer.from([1, 2, 3]),
    mime: 'image/jpeg',
    place: { name: '西湖', history: '白居易修堤。' },
    scene: { id: 'lake-mirror', name: '湖光山色' }
  });

  assert.equal(result.narration.paragraphs.length, 6);
  assert.equal(result.usage.total_tokens, 100);
  const body = fetchImpl.calls[0].body;
  assert.equal(body.thinking.type, 'disabled');
  const user = body.messages.find((message) => message.role === 'user');
  assert.ok(user.content.some((part) => part.type === 'image_url'));
});

test('generateNarration rejects malformed model output', async () => {
  const fetchImpl = captureFetch({
    choices: [{ message: { content: '这是一段普通文字，不是 JSON。' } }]
  });
  const client = createDeepSeekClient(CONFIG, { fetchImpl });

  await assert.rejects(
    () =>
      generateNarration({
        client,
        imageBuffer: Buffer.from([1, 2, 3]),
        mime: 'image/jpeg',
        place: { name: '西湖' },
        scene: { name: '湖光山色' }
      }),
    (error) => error.code === 'AI_INVALID_OUTPUT'
  );
});
