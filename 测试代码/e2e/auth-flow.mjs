/**
 * 登录注册全流程 E2E：真实后端 + 真实页面 + 真实 Cookie。
 * 前提：后端在 APP_URL 运行，Chrome 开启 --remote-debugging-port=9333。
 */
import { connectPage, emulate, navigate, evaluate, waitFor, click, screenshot } from './cdp.mjs';

const BASE = process.env.APP_URL || 'http://127.0.0.1:4173';
const username = `e2e${Date.now().toString().slice(-8)}`;
const password = 'e2ePass2026';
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

// 清掉旧 Service Worker 与缓存，避免命中旧版页面
await navigate(browser, `${BASE}/login.html`, { wait: 500 });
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
    localStorage.clear();
    return true;
  })()`
);

await navigate(browser, `${BASE}/register.html?next=%2F`, { wait: 700 });
check('register page renders', await evaluate(browser, `!!document.getElementById('register-form')`));
check('register page loads CSS', await evaluate(browser, `getComputedStyle(document.querySelector('.auth-card')).borderRadius !== '0px'`));
await screenshot(browser, '测试代码/artifacts/auth-register.png', { fullPage: false });

await evaluate(
  browser,
  `(() => {
    document.getElementById('username').value = ${JSON.stringify(username)};
    document.getElementById('password').value = ${JSON.stringify(password)};
    document.getElementById('password-confirm').value = ${JSON.stringify(password)};
    document.getElementById('register-form').requestSubmit();
    return true;
  })()`
);

await waitFor(browser, `document.getElementById('auth-entry')?.textContent.includes(${JSON.stringify(username)})`, 15000);
check('register redirects home and header shows user', true);
check('home keeps photo privacy copy', await evaluate(browser, `document.body.innerText.includes('照片只存本机')`));
await new Promise((resolve) => setTimeout(resolve, 900));
await screenshot(browser, '测试代码/artifacts/auth-home-logged.png', { fullPage: false });

await click(browser, '[data-action="open-settings"]');
await waitFor(browser, `document.body.innerText.includes('账号') && document.body.innerText.includes(${JSON.stringify(username)})`, 8000);
check('settings shows logged-in account', true);
check('settings has logout button', await evaluate(browser, `!!document.querySelector('[data-action="logout"]')`));

await click(browser, '[data-action="logout"]');
await waitFor(browser, `document.getElementById('auth-entry')?.textContent.includes('登录')`, 10000);
check('logout returns header to guest', true);
check('guest login link points to login page', await evaluate(browser, `document.getElementById('auth-entry').getAttribute('href').includes('/login.html')`));

// 登录页：错误密码提示 + 正确登录
await navigate(browser, `${BASE}/login.html`, { wait: 700 });
check('login page renders', await evaluate(browser, `!!document.getElementById('login-form')`));
await evaluate(
  browser,
  `(() => {
    document.getElementById('username').value = ${JSON.stringify(username)};
    document.getElementById('password').value = 'wrong-pass1';
    document.getElementById('login-form').requestSubmit();
    return true;
  })()`
);
await waitFor(browser, `!document.getElementById('auth-alert').hidden`, 8000);
check('wrong password shows error', await evaluate(browser, `document.getElementById('auth-alert-text').textContent.includes('用户名或密码错误')`));

await evaluate(
  browser,
  `(() => {
    document.getElementById('username').value = ${JSON.stringify(username)};
    document.getElementById('password').value = ${JSON.stringify(password)};
    document.getElementById('login-form').requestSubmit();
    return true;
  })()`
);
await waitFor(browser, `document.getElementById('auth-entry')?.textContent.includes(${JSON.stringify(username)})`, 15000);
check('login redirects home and header shows user', true);

const errors = browser.logs.filter((entry) => entry.type === 'exception');
check('no browser exception', errors.length === 0, errors.map((entry) => entry.text).slice(0, 2).join(' | '));

browser.close();
console.log(`\n${failed ? failed + ' failed' : 'all auth flow checks passed'}`);
process.exit(failed ? 1 : 0);
