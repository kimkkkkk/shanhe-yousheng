/**
 * 只读查看登录数据库（不会显示密码哈希、会话 Token）。
 * 用法：
 *   node 后端代码/scripts/db-users.mjs
 *   node 后端代码/scripts/db-users.mjs --user Kim
 */
import { existsSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const dbPath = process.env.DATABASE_PATH
  ? resolve(ROOT, process.env.DATABASE_PATH)
  : join(ROOT, '后端代码/data/shanhe.db');

if (!existsSync(dbPath)) {
  console.error(`数据库不存在：${dbPath}`);
  console.error('先启动一次服务：npm start');
  process.exit(1);
}

const db = new DatabaseSync(dbPath, { readOnly: true });

function count(table) {
  try {
    return Number(db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n);
  } catch {
    return 0;
  }
}

const usernameArg = (() => {
  const index = process.argv.indexOf('--user');
  return index >= 0 ? process.argv[index + 1] : '';
})();

console.log('数据库：', dbPath);
console.log('文件大小：', statSync(dbPath).size, 'bytes');
console.log('');
console.log('表统计：');
console.log(`  用户 users                 ${count('users')}`);
console.log(`  会话 sessions              ${count('sessions')}`);
console.log(`  足迹 memories              ${count('memories')}`);
console.log(`  设置 user_settings         ${count('user_settings')}`);
console.log(`  AI 用量 ai_usage           ${count('ai_usage')}`);
console.log('');

const users = db
  .prepare(
    `SELECT id, username, status, created_at, last_login_at
     FROM users ORDER BY id`
  )
  .all();

console.log('用户列表（密码只存哈希，不显示）：');
if (!users.length) {
  console.log('  （还没有账号，去注册页注册一个）');
} else {
  for (const user of users) {
    console.log(
      `  #${user.id}  ${user.username}  ${user.status}  注册 ${user.created_at}  最近登录 ${user.last_login_at || '从未登录'}`
    );
  }
}

if (usernameArg) {
  const user = db
    .prepare(
      `SELECT id, username, status, created_at, last_login_at
       FROM users WHERE username = ?`
    )
    .get(usernameArg);
  console.log('');
  if (!user) {
    console.log(`没有找到用户：${usernameArg}`);
  } else {
    const sessions = db
      .prepare(
        `SELECT COUNT(*) AS total,
                SUM(CASE WHEN revoked_at IS NULL AND expires_at > ? THEN 1 ELSE 0 END) AS active
         FROM sessions WHERE user_id = ?`
      )
      .get(new Date().toISOString(), user.id);
    const settings = db
      .prepare('SELECT * FROM user_settings WHERE user_id = ?')
      .get(user.id);
    const memories = db
      .prepare('SELECT COUNT(*) AS n FROM memories WHERE user_id = ?')
      .get(user.id);
    console.log(`用户详情：${user.username}`);
    console.log(`  注册时间：${user.created_at}`);
    console.log(`  最近登录：${user.last_login_at || '从未登录'}`);
    console.log(`  会话：${Number(sessions?.total || 0)} 个，其中有效 ${Number(sessions?.active || 0)} 个`);
    console.log(`  足迹：${Number(memories?.n || 0)} 条`);
    if (settings) {
      console.log(
        `  设置：方言 ${settings.default_dialect} · 语速 ${settings.speech_rate} · 自动定位 ${settings.auto_locate ? '开' : '关'} · 题字 ${settings.watermark ? '开' : '关'}`
      );
    }
  }
}

db.close();
