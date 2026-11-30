/**
 * 生成原型评审截图。需要 Chrome 以 --remote-debugging-port=9333 启动。
 * 运行：node 测试代码/e2e/prototype-shots.mjs
 */
import { pathToFileURL, fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { connectPage, emulate, navigate, evaluate, screenshot } from './cdp.mjs';

const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const file = (path) => pathToFileURL(resolve(ROOT, path)).href;
const shot = (name) => `原型图/图片/${name}.png`;
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

const browser = await connectPage();
await emulate(browser, { width: 390, height: 844, dsf: 2, mobile: true });

await navigate(browser, file('原型图/html/01-登录注册.html'), { wait: 900 });
await screenshot(browser, shot('P-02-登录页'), { fullPage: false });

await navigate(browser, `${file('原型图/html/01-登录注册.html')}?v=register#register`, { wait: 900 });
await screenshot(browser, shot('P-03-注册页'), { fullPage: false });

const result = file('原型图/html/02-结果页.html');
await navigate(browser, result, { wait: 900 });
await screenshot(browser, shot('P-04-结果页-本地解说'), { fullPage: false });

await navigate(browser, file('原型图/html/01-首页.html'), { wait: 700 });
await screenshot(browser, shot('P-01-首页-游客'), { fullPage: false });
await evaluate(browser, `document.querySelector('[data-auth="user"]').click()`);
await wait(400);
await screenshot(browser, shot('P-01-首页-登录态'), { fullPage: false });

await navigate(browser, file('原型图/html/03-足迹.html'), { wait: 700 });
await screenshot(browser, shot('P-05-足迹'), { fullPage: false });
await evaluate(browser, `document.querySelector('[data-demo="empty"]').click()`);
await wait(300);
await screenshot(browser, shot('P-05-足迹-空态'), { fullPage: false });

await navigate(browser, file('原型图/html/04-账号设置.html'), { wait: 700 });
await screenshot(browser, shot('P-06-账号设置-登录态'), { fullPage: false });
await evaluate(browser, `document.querySelector('[data-auth="guest"]').click()`);
await wait(400);
await screenshot(browser, shot('P-06-账号设置-游客'), { fullPage: false });

await navigate(browser, file('原型图/html/05-隐私说明.html'), { wait: 700 });
await screenshot(browser, shot('P-07-隐私说明'), { fullPage: false });
await evaluate(browser, `document.getElementById('scroll').scrollTop = 720; true`);
await wait(400);
await screenshot(browser, shot('P-07-隐私说明-数据保留'), { fullPage: false });

await evaluate(browser, `document.getElementById('scroll').scrollTop = 430; true`);
await wait(400);
await screenshot(browser, shot('P-04-结果页-AI面板'), { fullPage: false });

for (const [hash, name, scrollTop] of [
  ['#ai-loading', 'P-04-结果页-AI生成中', 480],
  ['#ai-success', 'P-04-结果页-AI成功', 330],
  ['#ai-error', 'P-04-结果页-AI失败', 480],
  ['#quota', 'P-04-结果页-配额用尽', 480]
]) {
  await navigate(browser, `${result}?v=${encodeURIComponent(name)}${hash}`, { wait: 1000 });
  await evaluate(browser, `document.getElementById('scroll').scrollTop = ${scrollTop}; true`);
  await wait(500);
  await screenshot(browser, shot(name), { fullPage: false });
  if (hash === '#ai-success') {
    await evaluate(browser, `document.getElementById('scroll').scrollTop = 620; true`);
    await wait(400);
    await screenshot(browser, shot('P-04-结果页-AI成功-底部'), { fullPage: false });
  }
}

browser.close();
console.log('prototype screenshots done');
