/**
 * 地区确认 E2E：搜索“浙江”→ 不选景点，点“确定”→ 以浙江作为地点。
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

await evaluate(
  browser,
  `(() => {
    const input = document.getElementById('place-search');
    input.value = '浙江';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  })()`
);
await waitFor(browser, `!!document.querySelector('.place-region')`, 5000);
check('region confirm row appears', true);
check('region row mentions 浙江', await evaluate(browser, `document.querySelector('.place-region')?.textContent.includes('浙江')`));
check('search confirm button exists', await evaluate(browser, `!!document.querySelector('[data-action="confirm-place-query"]')`));

await click(browser, '[data-action="confirm-place-query"]');
await waitFor(browser, `document.getElementById('place-title')?.textContent.includes('浙江')`, 5000);
check('province selected without a scenic spot', await evaluate(browser, `document.getElementById('place-title')?.textContent.trim() === '浙江'`));
check('region has only two tabs', (await evaluate(browser, `document.querySelectorAll('.story-tab').length`)) === 2);
check('region tab says 地区概况', await evaluate(browser, `document.querySelector('.story-tab')?.textContent.includes('地区概况')`));
check('missing facts are explicit', await evaluate(browser, `document.querySelector('.story-panel')?.textContent.includes('地区级资料')`));
check('no browser exception', browser.logs.filter((entry) => entry.type === 'exception').length === 0);

await screenshot(browser, '测试代码/artifacts/region-confirm.png', { fullPage: false });
await evaluate(browser, `document.getElementById('place-title').scrollIntoView({ block: 'start' }); true`);
await new Promise((resolve) => setTimeout(resolve, 400));
await screenshot(browser, '测试代码/artifacts/region-card.png', { fullPage: false });
browser.close();
console.log(`\n${failed ? `${failed} failed` : 'all region confirm checks passed'}`);
process.exit(failed ? 1 : 0);
