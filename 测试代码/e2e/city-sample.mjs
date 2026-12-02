/**
 * 城市样本 E2E：结果页 → 选点 → 搜索“洛阳” → 选城市 → 城市卡与解说入口。
 * 前提：后端在 APP_URL 运行，Chrome 开 9333。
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
await click(browser, '[data-action="open-place-picker"]');
await waitFor(browser, `!!document.getElementById('place-search')`, 8000);
check('picker opened', true);

await evaluate(
  browser,
  `(() => {
    const input = document.getElementById('place-search');
    input.value = '洛阳';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  })()`
);
await waitFor(browser, `!!document.querySelector('[data-place-id="city-luoyang"]')`, 5000);
check('city result found', true);
check('city result is labeled', await evaluate(browser, `document.querySelector('[data-place-id="city-luoyang"] .place-result-tag')?.textContent.trim() === '城市'`));

await click(browser, '[data-place-id="city-luoyang"]');
await waitFor(browser, `document.getElementById('place-title')?.textContent.includes('洛阳')`, 5000);
check('city selected', await evaluate(browser, `document.getElementById('place-title')?.textContent.trim() === '洛阳'`));
check('city tabs do not fake poem', (await evaluate(browser, `document.querySelectorAll('.story-tab').length`)) === 2);
check('city facts marked missing', await evaluate(browser, `document.querySelector('.story-panel')?.textContent.includes('城市级资料')`));
check('city can generate narration', await evaluate(browser, `!document.querySelector('[data-action="ai-narrate"]').disabled`));
check('no browser exception', browser.logs.filter((entry) => entry.type === 'exception').length === 0);

await screenshot(browser, '测试代码/artifacts/city-sample.png', { fullPage: false });
await evaluate(browser, `document.getElementById('place-title').scrollIntoView({ block: 'start' }); true`);
await new Promise((resolve) => setTimeout(resolve, 400));
await screenshot(browser, '测试代码/artifacts/city-sample-card.png', { fullPage: false });
browser.close();
console.log(`\n${failed ? `${failed} failed` : 'all city sample checks passed'}`);
process.exit(failed ? 1 : 0);
