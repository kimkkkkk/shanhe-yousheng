/**
 * 环境变量读取。优先使用进程环境变量，其次读取项目根目录的 .env。
 * 不打印、不返回密钥到日志。
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const BACKEND_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const PROJECT_ROOT = resolve(BACKEND_ROOT, '..');
export const DEFAULT_ENV_FILE = resolve(PROJECT_ROOT, '.env');

export function loadDotEnv(file = DEFAULT_ENV_FILE) {
  if (!existsSync(file)) return false;
  const text = readFileSync(file, 'utf8');
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
  return true;
}

export function getAiConfig(overrides = {}) {
  loadDotEnv();
  const apiKey = overrides.apiKey ?? process.env.DEEPSEEK_API_KEY;
  const baseUrl = String(
    overrides.baseUrl ?? process.env.DEEPSEEK_BASE_URL ?? 'https://api.deepseek.com'
  ).replace(/\/+$/, '');
  const model = overrides.model ?? process.env.DEEPSEEK_MODEL ?? 'deepseek-flash';
  const timeoutMs = Number(overrides.timeoutMs ?? process.env.DEEPSEEK_TIMEOUT_MS ?? 25000);

  if (!apiKey) {
    throw new Error('DEEPSEEK_API_KEY 未配置：请在项目根目录的 .env 中填写');
  }

  return { apiKey, baseUrl, model, timeoutMs };
}

export function getServerConfig(overrides = {}) {
  loadDotEnv();
  const nodeEnv = overrides.nodeEnv ?? process.env.NODE_ENV ?? 'development';
  const isProduction = nodeEnv === 'production';

  const sessionSecret = overrides.sessionSecret ?? process.env.SESSION_SECRET;
  if (!sessionSecret || String(sessionSecret).length < 16) {
    throw new Error('SESSION_SECRET 未配置：请在 .env 中生成至少 16 位的随机值');
  }

  const rawDatabasePath = overrides.databasePath ?? process.env.DATABASE_PATH ?? '后端代码/data/shanhe.db';
  const databasePath = rawDatabasePath === ':memory:' ? rawDatabasePath : resolve(PROJECT_ROOT, rawDatabasePath);
  const frontendRoot = resolve(PROJECT_ROOT, overrides.frontendRoot ?? process.env.FRONTEND_ROOT ?? '前端代码');
  const pkg = JSON.parse(readFileSync(resolve(PROJECT_ROOT, 'package.json'), 'utf8'));

  return {
    nodeEnv,
    isProduction,
    port: Number(overrides.port ?? process.env.PORT ?? 4173),
    host: overrides.host ?? process.env.HOST ?? '0.0.0.0',
    databasePath,
    frontendRoot,
    sessionSecret,
    bcryptRounds: Number(overrides.bcryptRounds ?? process.env.BCRYPT_ROUNDS ?? 12),
    sessionDays: Number(overrides.sessionDays ?? process.env.SESSION_DAYS ?? 7),
    rememberDays: Number(overrides.rememberDays ?? process.env.REMEMBER_DAYS ?? 30),
    registerLimitMax: Number(overrides.registerLimitMax ?? process.env.REGISTER_LIMIT_MAX ?? 5),
    guestAiLimit: Number(overrides.guestAiLimit ?? process.env.GUEST_AI_LIMIT ?? 5),
    userAiLimit: Number(overrides.userAiLimit ?? process.env.USER_AI_LIMIT ?? 30),
    cookieName: 'shanhe_session',
    cookieSecure: overrides.cookieSecure ?? isProduction,
    trustProxy: overrides.trustProxy ?? process.env.TRUST_PROXY === '1',
    allowedOrigins: overrides.allowedOrigins ?? String(process.env.APP_ORIGINS || '').split(',').filter(Boolean),
    version: pkg.version
  };
}
