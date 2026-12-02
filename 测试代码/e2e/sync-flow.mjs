/**
 * P1 同步 E2E：注册 → 保存足迹 → 设置同步 → 清空本机缓存后从云端拉回文字。
 * 前提：后端在 APP_URL 运行，Chrome 开 9333。
 */
import { connectPage, emulate, navigate, evaluate, waitFor, click, screenshot } from './cdp.mjs';

const BASE = process.env.APP_URL || 'http://127.0.0.1:4173';
const username = `sync_${Date.now().toString(36)}`;
const password = 'shanhe2026';
let failed = 0;

const check = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}`);
  else {
    failed += 1;
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
};

const register = await fetch(`${BASE}/api/v1/auth/register`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', origin: BASE },
  body: JSON.stringify({ username, password })
});
const cookie = register.headers.getSetCookie().find((item) => item.startsWith('shanhe_session='));
check('register for sync test', register.status === 201 && Boolean(cookie), `status ${register.status}`);

const browser = await connectPage();
await browser.send('Network.enable');
await browser.send('Network.clearBrowserCookies');
await browser.send('Network.setCookie', {
  name: 'shanhe_session',
  value: cookie.split('=')[1].split(';')[0],
  domain: '127.0.0.1',
  path: '/',
  httpOnly: true,
  sameSite: 'Lax'
});
await emulate(browser, { width: 390, height: 844, dsf: 2, mobile: true });

await navigate(browser, `${BASE}/?demo=westlake&instant=1&place=westlake&debug=1`, { wait: 1800 });
await waitFor(browser, `!!document.querySelector('[data-action="save-memory"]')`, 10000);
await click(browser, '[data-action="save-memory"]');
await new Promise((resolve) => setTimeout(resolve, 1800));

const cloudList = await evaluate(
  browser,
  `(async () => (await fetch('/api/v1/memories?page=1&pageSize=10', { credentials: 'same-origin' })).json())()`
);
check('memory uploaded to cloud', cloudList.total === 1, JSON.stringify(cloudList));
check('image is not uploaded', !JSON.stringify(cloudList).includes('data:image'));

await navigate(browser, `${BASE}/?sheet=settings`, { wait: 1200 });
await waitFor(browser, `!!document.querySelector('[data-action="set-default-dialect"]')`, 8000);
await click(browser, '[data-action="set-default-dialect"][data-dialect="sichuan"]');
await new Promise((resolve) => setTimeout(resolve, 1200));

const cloudSettings = await evaluate(
  browser,
  `(async () => (await fetch('/api/v1/settings', { credentials: 'same-origin' })).json())()`
);
check('settings uploaded to cloud', cloudSettings.defaultDialect === 'sichuan', JSON.stringify(cloudSettings));

await evaluate(browser, `localStorage.removeItem('shanhe.history.v1'); true`);
await navigate(browser, `${BASE}/?history=1`, { wait: 2200 });
await waitFor(browser, `!!document.querySelector('.history-card')`, 10000);
check('memory pulled after local clear', (await evaluate(browser, `document.querySelectorAll('.history-card').length`)) === 1);
check('cloud-only card has placeholder', await evaluate(browser, `!!document.querySelector('.history-placeholder')`));
check('cloud-only card says text synced', await evaluate(browser, `document.body.innerText.includes('文字已同步')`));
check('page has no browser exception', browser.logs.filter((entry) => entry.type === 'exception').length === 0);

await screenshot(browser, '测试代码/artifacts/sync-history.png', { fullPage: false });

await click(browser, '.history-delete');
await new Promise((resolve) => setTimeout(resolve, 1000));
const afterDelete = await evaluate(
  browser,
  `(async () => (await fetch('/api/v1/memories?page=1&pageSize=10', { credentials: 'same-origin' })).json())()`
);
check('cloud memory deleted', afterDelete.total === 0, JSON.stringify(afterDelete));

browser.close();
console.log(`\n${failed ? `${failed} failed` : 'all sync flow checks passed'}`);
process.exit(failed ? 1 : 0);
