/**
 * 结果页 AI 全流程 E2E：真实后端 + 真实 DeepSeek。
 * 前提：后端在 APP_URL 运行（已配置 DEEPSEEK_API_KEY），Chrome 开 9333。
 */
import { connectPage, emulate, navigate, evaluate, waitFor, click, screenshot } from './cdp.mjs';

const BASE = process.env.APP_URL || 'http://127.0.0.1:4173';
let failed = 0;
const check = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}`);
  else {
    failed += 1;
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
};

const browser = await connectPage();
await browser.send('Network.enable');
await browser.send('Network.clearBrowserCookies');
await emulate(browser, { width: 390, height: 844, dsf: 2, mobile: true });

await navigate(browser, `${BASE}/?demo=westlake&instant=1&place=westlake&debug=1`, { wait: 1800 });
await evaluate(
  browser,
  `(async () => {
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((reg) => reg.unregister()));
    }
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((key) => caches.delete(key)));
    }
    return true;
  })()`
);
await navigate(browser, `${BASE}/?demo=westlake&instant=1&place=westlake&debug=1`, { wait: 2000 });

await waitFor(browser, `!!document.querySelector('#narration-panel')`, 10000);
check('narration panel renders', true);
check('no AI branding label', await evaluate(browser, `!document.getElementById('narration-panel').innerText.includes('AI') && !document.body.innerText.includes('AI 深度解说')`));
check('generate button enabled with place', await evaluate(browser, `!document.querySelector('[data-action="ai-narrate"]').disabled`));
check('six dialect choices', (await evaluate(browser, `document.querySelectorAll('[data-action="set-ai-dialect"]').length`)) === 6);
await click(browser, '[data-action="set-ai-dialect"][data-dialect="sichuan"]');
check('dialect selected', await evaluate(browser, `document.querySelector('[data-dialect="sichuan"]').getAttribute('aria-pressed') === 'true'`));
check('privacy note present', await evaluate(browser, `document.body.innerText.includes('服务器不保存')`));
await screenshot(browser, '测试代码/artifacts/ai-empty.png', { fullPage: false });

await click(browser, '[data-action="ai-narrate"]');
await waitFor(
  browser,
  `!!document.querySelector('.narration-text') || !!document.querySelector('.prompt-error')`,
  45000
);
const success = await evaluate(browser, `!!document.querySelector('.narration-text')`);
check('narration returns success', success, await evaluate(browser, `document.querySelector('.prompt-error')?.textContent || ''`));
check('narration has six paragraphs', (await evaluate(browser, `document.querySelectorAll('.narration-text p').length`)) === 6);
check('narration title visible', await evaluate(browser, `document.querySelector('.narration-ready h3')?.textContent.length > 0`));
check('dialect shown in result', await evaluate(browser, `document.querySelector('.narration-ready .narration-title p')?.textContent.includes('四川话')`));
check('play button rendered', await evaluate(browser, `!!document.getElementById('ai-speak-btn')`));
check('result has no AI label after generation', await evaluate(browser, `!document.querySelector('.narration-ready').innerText.includes('AI')`));

await new Promise((resolve) => setTimeout(resolve, 500));
await screenshot(browser, '测试代码/artifacts/ai-result.png', { fullPage: false });

const errors = browser.logs.filter((entry) => entry.type === 'exception');
check('no browser exception', errors.length === 0, errors.map((entry) => entry.text).slice(0, 2).join(' | '));

browser.close();
console.log(`\n${failed ? failed + ' failed' : 'all AI flow checks passed'}`);
process.exit(failed ? 1 : 0);
