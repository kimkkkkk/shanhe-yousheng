/**
 * 原型交互自检：登录成功、注册成功、AI 生成状态切换、Tab 切换。
 * 前提：Chrome 以 --remote-debugging-port=9333 启动。
 * 运行：node 测试代码/e2e/prototype-check.mjs
 */
import { pathToFileURL, fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { connectPage, emulate, navigate, evaluate, screenshot } from './cdp.mjs';

const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const file = (path) => pathToFileURL(resolve(ROOT, path)).href;
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
let failures = 0;

const check = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}`);
  else {
    failures += 1;
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
};

const browser = await connectPage();
await emulate(browser, { width: 390, height: 844, dsf: 2, mobile: true });

// 登录成功
await navigate(browser, `${file('原型图/html/01-登录注册.html')}?v=check-login`, { wait: 700 });
await evaluate(browser, `(() => {
  document.getElementById('login-user').value = 'shanhe';
  document.getElementById('login-pass').value = 'shanhe2026';
  document.getElementById('login-form').requestSubmit();
  return true;
})()`);
await wait(1400);
check('login success view', await evaluate(browser, `!document.getElementById('view-success').hidden`));
check('login success title', (await evaluate(browser, `document.getElementById('success-title').textContent`)) === '登录成功');

// 注册成功
await navigate(browser, `${file('原型图/html/01-登录注册.html')}?v=check-register#register`, { wait: 700 });
await evaluate(browser, `(() => {
  document.getElementById('reg-user').value = 'yousheng';
  document.getElementById('reg-pass').value = 'shanhe2026';
  document.getElementById('reg-pass2').value = 'shanhe2026';
  document.getElementById('register-form').requestSubmit();
  return true;
})()`);
await wait(1500);
check('register success title', (await evaluate(browser, `document.getElementById('success-title').textContent`)).includes('注册成功'));

// 注册弱密码拦截
await navigate(browser, `${file('原型图/html/01-登录注册.html')}?v=check-weak#register`, { wait: 700 });
await evaluate(browser, `(() => {
  document.getElementById('reg-user').value = 'yousheng';
  document.getElementById('reg-pass').value = '12345678';
  document.getElementById('reg-pass2').value = '12345678';
  document.getElementById('register-form').requestSubmit();
  return true;
})()`);
await wait(400);
check('weak password blocked', await evaluate(browser, `!document.getElementById('reg-alert').hidden`));

// 结果页 AI 流程
await navigate(browser, `${file('原型图/html/02-结果页.html')}?v=check-ai`, { wait: 700 });
await evaluate(browser, `document.getElementById('ai-btn').click()`);
await wait(300);
check('ai loading state', await evaluate(browser, `document.getElementById('reading-card').classList.contains('is-loading')`));
await wait(2600);
check('ai success badge removed', await evaluate(browser, `!document.getElementById('ai-badge')`));
check('ai success has six paragraphs', (await evaluate(browser, `document.querySelectorAll('#narration p').length`)) === 6);
check('ai quota decremented', (await evaluate(browser, `document.getElementById('quota-left').textContent`)) === '2');
check('ai narration replaced', (await evaluate(browser, `document.getElementById('reading-title').textContent`)).includes('长诗'));

// Tab 切换
await evaluate(browser, `document.querySelector('[data-tab="history"]').click()`);
check('tab history visible', await evaluate(browser, `!document.getElementById('panel-history').hidden`));
check('tab narration hidden', await evaluate(browser, `document.getElementById('panel-narration').hidden`));

// 首页：游客 / 登录态
await navigate(browser, `${file('原型图/html/01-首页.html')}?v=check-home`, { wait: 700 });
check('home guest login visible', await evaluate(browser, `getComputedStyle(document.getElementById('guest-login')).display !== 'none'`));
check('home user chip hidden for guest', await evaluate(browser, `getComputedStyle(document.getElementById('user-chip')).display === 'none'`));
await evaluate(browser, `document.querySelector('[data-auth="user"]').click()`);
await wait(300);
check('home user chip visible', await evaluate(browser, `getComputedStyle(document.getElementById('user-chip')).display !== 'none'`));
check('home login hidden for user', await evaluate(browser, `getComputedStyle(document.getElementById('guest-login')).display === 'none'`));

// 足迹：筛选与清空确认
await navigate(browser, `${file('原型图/html/03-足迹.html')}?v=check-foot`, { wait: 700 });
check('footprint five cards', (await evaluate(browser, `document.querySelectorAll('.memory-card').length`)) === 5);
await evaluate(browser, `document.querySelector('[data-filter="cloud"]').click()`);
await wait(200);
check('cloud filter shows two', (await evaluate(browser, `[...document.querySelectorAll('.memory-card')].filter(c => !c.hidden).length`)) === 2);
await evaluate(browser, `document.getElementById('clear-local').click()`);
check('clear modal opens', await evaluate(browser, `document.getElementById('clear-modal').classList.contains('is-open')`));

// 设置：游客态隐藏账号组
await navigate(browser, `${file('原型图/html/04-账号设置.html')}?v=check-settings`, { wait: 700 });
check('settings user profile', await evaluate(browser, `getComputedStyle(document.getElementById('profile-user')).display !== 'none'`));
check('settings guest card hidden', await evaluate(browser, `getComputedStyle(document.getElementById('profile-guest')).display === 'none'`));
await evaluate(browser, `document.querySelector('[data-auth="guest"]').click()`);
await wait(300);
check('settings guest hides account', await evaluate(browser, `getComputedStyle(document.getElementById('profile-guest')).display !== 'none' && getComputedStyle(document.getElementById('account-group')).display === 'none'`));

// 隐私页：四类边界
await navigate(browser, `${file('原型图/html/05-隐私说明.html')}?v=check-privacy`, { wait: 700 });
check('privacy has six sections', (await evaluate(browser, `document.querySelectorAll('.privacy-section').length`)) === 6);
check('privacy mentions deepseek', await evaluate(browser, `document.body.innerText.includes('DeepSeek')`));

// 桌面评审视图
await emulate(browser, { width: 1200, height: 1020, dsf: 1, mobile: false });
await navigate(browser, `${file('原型图/html/01-登录注册.html')}?v=desktop`, { wait: 700 });
await screenshot(browser, '原型图/图片/P-02-登录页-桌面评审.png', { fullPage: false });

const errors = browser.logs.filter((entry) => entry.type === 'exception');
check('no browser exception', errors.length === 0, errors.map((entry) => entry.text).slice(0, 2).join(' | '));

browser.close();
console.log(`\n${failures ? failures + ' failed' : 'all prototype checks passed'}`);
process.exit(failures ? 1 : 0);
