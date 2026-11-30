#!/usr/bin/env node
/**
 * 山河有声 · 后端入口
 * Express + SQLite（node:sqlite）+ 同域静态前端。
 */
import { networkInterfaces } from 'node:os';
import { resolve } from 'node:path';
import { getServerConfig } from './src/config.mjs';
import { openDatabase, migrate } from './src/db/database.mjs';
import { cleanupExpiredSessions } from './src/services/auth.mjs';
import { createApp } from './src/app.mjs';

const args = process.argv.slice(2);
const getArg = (name) => {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
};

const overrides = {};
const portArg = getArg('--port');
if (portArg) overrides.port = Number(portArg);
const rootArg = getArg('--root');
if (rootArg) overrides.frontendRoot = resolve(process.cwd(), rootArg);

const config = getServerConfig(overrides);
const db = openDatabase(config.databasePath);
migrate(db);
cleanupExpiredSessions(db);

const app = createApp({ db, config });
const server = app.listen(config.port, config.host, () => {
  const nets = Object.values(networkInterfaces())
    .flat()
    .filter((net) => net && net.family === 'IPv4' && !net.internal);

  console.log('\n  山河有声 · Shanhe Yousheng');
  console.log('  让每一张风景，开口讲故事\n');
  console.log(`  Local:   http://localhost:${config.port}`);
  for (const net of nets) console.log(`  Network: http://${net.address}:${config.port}`);
  console.log(`  DB:      ${config.databasePath}`);
  console.log(`  Env:     ${config.nodeEnv}`);
  console.log('\n  照片仅在本机处理；AI 时只经内存转发。按 Ctrl+C 停止。\n');
});

const cleanupTimer = setInterval(() => {
  try {
    cleanupExpiredSessions(db);
  } catch (error) {
    console.error('清理过期会话失败', error.message);
  }
}, 24 * 60 * 60 * 1000);
cleanupTimer.unref();

let closing = false;
function shutdown(signal) {
  if (closing) return;
  closing = true;
  console.log(`\n收到 ${signal}，正在关闭…`);
  server.close(() => {
    try {
      db.close();
    } catch {
      // 已关闭
    }
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 5000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
