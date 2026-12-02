#!/usr/bin/env node
/**
 * 启动本地服务 + 临时公网 HTTPS 隧道，打印可分享地址。
 * 优先 localtunnel（443 端口，通常可用），失败再回退 Cloudflare Quick Tunnel。
 * 电脑关闭或 Ctrl+C 后链接失效。
 */
import { spawn } from 'node:child_process';
import {
  closeSync,
  createWriteStream,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs';
import { dirname, join } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 4173);
const APP_URL = `http://127.0.0.1:${PORT}`;
const TOOLS = join(ROOT, '.tools');
const EXE = join(TOOLS, 'cloudflared.exe');
const LOG = join(TOOLS, 'cloudflared.log');
const SERVEO_LOG = join(TOOLS, 'serveo.log');
const URL_FILE = join(TOOLS, 'public-url.txt');
const DOWNLOAD_URL =
  process.env.CLOUDFLARED_URL ||
  `https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-${
    process.arch === 'arm64' ? 'arm64' : 'amd64'
  }.exe`;

let app = null;
let appStarted = false;
let tunnelChild = null;
let closeTunnel = null;
let shuttingDown = false;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function appHealthy() {
  try {
    const response = await fetch(`${APP_URL}/api/health`, {
      signal: AbortSignal.timeout(1200)
    });
    if (!response.ok) return false;
    const data = await response.json();
    return data?.app === 'shanhe-yousheng' && data?.db === 'up';
  } catch {
    return false;
  }
}

async function startApp() {
  if (await appHealthy()) {
    console.log(`检测到山河有声已在运行：${APP_URL}`);
    return;
  }

  console.log('正在启动本地山河有声…');
  app = spawn(process.execPath, [join(ROOT, '后端代码/server.mjs'), '--port', String(PORT)], {
    cwd: ROOT,
    stdio: 'inherit',
    windowsHide: false,
    env: { ...process.env, TRUST_PROXY: '1' }
  });
  appStarted = true;
  app.on('exit', (code) => {
    if (!shuttingDown) {
      console.error(`\n本地服务退出（code=${code}）。`);
      shutdown(1);
    }
  });

  for (let i = 0; i < 40; i += 1) {
    if (await appHealthy()) {
      console.log(`本地服务已启动：${APP_URL}`);
      return;
    }
    if (app.exitCode !== null) throw new Error('本地服务启动失败');
    await sleep(500);
  }
  throw new Error('本地服务启动超时');
}

function publishUrl(url, service) {
  writeFileSync(URL_FILE, `${url}\n`, 'utf8');
  console.log('\n========================================');
  console.log(`  公网地址（${service}，发给朋友）：`);
  console.log(`  ${url}`);
  console.log('========================================');
  if (service === 'Serveo') {
    console.log('\n首次打开可能出现 Serveo 安全提示，点「Continue to Site」即可进入。');
  }
  console.log('电脑需要保持开机、联网；关闭窗口或按 Ctrl+C 后链接失效。');
  console.log('手机可用浏览器菜单「添加到主屏幕」。');
}

async function validatePublicUrl(url) {
  const response = await fetch(`${url}/api/health`, {
    signal: AbortSignal.timeout(20000)
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const data = await response.json();
  if (data?.app !== 'shanhe-yousheng') throw new Error('公网返回内容不是山河有声');
}

async function startServeo() {
  console.log('正在建立公网 HTTPS 隧道（Serveo）…');
  mkdirSync(TOOLS, { recursive: true });
  rmSync(SERVEO_LOG, { force: true });
  const fd = openSync(SERVEO_LOG, 'a');
  const child = spawn(
    'ssh',
    [
      '-o',
      'StrictHostKeyChecking=no',
      '-o',
      'UserKnownHostsFile=NUL',
      '-o',
      'ServerAliveInterval=15',
      '-R',
      `80:127.0.0.1:${PORT}`,
      'serveo.net'
    ],
    {
      cwd: ROOT,
      stdio: ['ignore', fd, fd],
      windowsHide: true
    }
  );
  closeSync(fd);
  tunnelChild = child;
  closeTunnel = () => {
    try {
      child.kill();
    } catch {
      /* ignore */
    }
  };
  child.on('exit', (code) => {
    if (!shuttingDown) {
      console.error(`\n公网隧道已退出（code=${code}）。`);
      shutdown(1);
    }
  });

  let lastText = '';
  for (let i = 0; i < 80; i += 1) {
    try {
      lastText = readFileSync(SERVEO_LOG, 'utf8');
    } catch {
      lastText = '';
    }
    const match = lastText.match(/https:\/\/[a-z0-9.-]+(?:serveousercontent\.com|serveo\.net)/iu);
    if (match) {
      await validatePublicUrl(match[0]);
      publishUrl(match[0], 'Serveo');
      return match[0];
    }
    if (child.exitCode !== null) {
      throw new Error(`Serveo SSH 退出（code=${child.exitCode}）`);
    }
    await sleep(500);
  }
  throw new Error(`Serveo 启动超时。日志：${SERVEO_LOG}\n${lastText.slice(-1200)}`);
}

async function startLocaltunnel() {
  console.log('正在建立公网 HTTPS 隧道（localtunnel）…');
  const { default: localtunnel } = await import('localtunnel');
  const tunnel = await localtunnel({ port: PORT, local_host: '127.0.0.1' });
  const url = tunnel.url;
  closeTunnel = () => {
    try {
      tunnel.close();
    } catch {
      /* ignore */
    }
  };
  tunnel.on('close', () => {
    if (!shuttingDown) {
      console.error('\n公网隧道已关闭。');
      shutdown(1);
    }
  });
  tunnel.on('error', (error) => {
    console.error(`\n公网隧道错误：${error.message}`);
  });

  // 确认隧道真正能访问本地健康检查
  try {
    await validatePublicUrl(url);
  } catch (error) {
    throw new Error(`公网隧道不可用：${error.message}`);
  }

  publishUrl(url, 'localtunnel');
  return url;
}

async function ensureCloudflared() {
  if (existsSync(EXE) && statSync(EXE).size > 1024 * 1024) return;
  mkdirSync(TOOLS, { recursive: true });
  console.log('localtunnel 不可用，改为下载 Cloudflare Tunnel（约 55MB）…');
  console.log(DOWNLOAD_URL);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10 * 60 * 1000);
  const temp = `${EXE}.download`;
  let received = 0;
  let lastReport = 0;
  try {
    const response = await fetch(DOWNLOAD_URL, {
      redirect: 'follow',
      headers: { 'user-agent': 'shanhe-yousheng-public/1.0' },
      signal: controller.signal
    });
    if (!response.ok) throw new Error(`下载失败：HTTP ${response.status}`);
    const meter = new Transform({
      transform(chunk, encoding, callback) {
        received += chunk.length;
        const now = Date.now();
        if (now - lastReport > 3000) {
          lastReport = now;
          console.log(`  已下载 ${(received / 1024 / 1024).toFixed(1)} MB…`);
        }
        callback(null, chunk);
      }
    });
    await pipeline(Readable.fromWeb(response.body), meter, createWriteStream(temp));
    if (received < 1024 * 1024) throw new Error('下载文件不完整');
    renameSync(temp, EXE);
  } finally {
    clearTimeout(timer);
    rmSync(temp, { force: true });
  }
}

async function startCloudflared() {
  await ensureCloudflared();
  mkdirSync(TOOLS, { recursive: true });
  rmSync(LOG, { force: true });
  console.log('正在建立 Cloudflare 公网 HTTPS 隧道…');

  tunnelChild = spawn(
    EXE,
    [
      'tunnel',
      '--url',
      APP_URL,
      '--no-autoupdate',
      '--protocol',
      'http2',
      '--logfile',
      LOG,
      '--loglevel',
      'info'
    ],
    { cwd: ROOT, stdio: 'ignore', windowsHide: true }
  );
  closeTunnel = () => {
    try {
      tunnelChild?.kill();
    } catch {
      /* ignore */
    }
  };
  tunnelChild.on('exit', (code) => {
    if (!shuttingDown) {
      console.error(`\n公网隧道已退出（code=${code}）。`);
      shutdown(1);
    }
  });

  let lastText = '';
  for (let i = 0; i < 120; i += 1) {
    if (existsSync(LOG)) {
      try {
        lastText = readFileSync(LOG, 'utf8');
        const match = lastText.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/iu);
        if (match) {
          publishUrl(match[0], 'Cloudflare');
          return match[0];
        }
      } catch {
        // 日志可能正在写入
      }
    }
    await sleep(500);
  }
  throw new Error(`Cloudflare 隧道启动超时。日志：${LOG}\n${lastText.slice(-1200)}`);
}

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log('\n正在关闭公网隧道和本地服务…');
  try {
    closeTunnel?.();
  } catch {
    /* ignore */
  }
  if (appStarted) {
    try {
      app?.kill();
    } catch {
      /* ignore */
    }
  }
  setTimeout(() => process.exit(code), 300);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

try {
  await startApp();
  try {
    await startServeo();
  } catch (serveoError) {
    try {
      closeTunnel?.();
    } catch {
      /* ignore */
    }
    closeTunnel = null;
    console.warn(`\nServeo 失败：${serveoError.message}`);
    try {
      await startLocaltunnel();
    } catch (localError) {
      try {
        closeTunnel?.();
      } catch {
        /* ignore */
      }
      closeTunnel = null;
      console.warn(`\nlocaltunnel 失败：${localError.message}`);
      await startCloudflared();
    }
  }
} catch (error) {
  console.error(`\n启动失败：${error.message}`);
  shutdown(1);
}
