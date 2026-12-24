const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const projectRoot = path.resolve(__dirname, '../../..');
const rawDbPath = process.env.SQLITE_DB_PATH || './backend/data/postpartum_care.sqlite';
const sqliteDbPath = path.isAbsolute(rawDbPath)
  ? rawDbPath
  : path.resolve(projectRoot, rawDbPath);

const WEAK_JWT_SECRETS = new Set([
  '',
  'dev-only-secret-change-in-production',
  'change-this-to-a-strong-random-secret-key-for-demo',
  'mvp-demo-secret-key-2026-postpartum-care-zero-pii',
]);

function parseTrustProxy(raw, nodeEnv) {
  if (raw === undefined || raw === '') {
    return nodeEnv === 'production' ? 1 : false;
  }
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  const num = Number(raw);
  return Number.isNaN(num) ? raw : num;
}

const nodeEnv = process.env.NODE_ENV || 'development';
const dbClient = (process.env.DB_CLIENT || 'sqlite').toLowerCase();
const databaseUrl = process.env.DATABASE_URL || '';
const pgSsl =
  process.env.PG_SSL !== undefined
    ? process.env.PG_SSL === 'true'
    : nodeEnv === 'production';
const jwtSecret = process.env.JWT_SECRET || 'dev-only-secret-change-in-production';
const corsOrigin = process.env.CORS_ORIGIN || 'http://localhost:3000';

function validateSecurityConfig() {
  if (dbClient !== 'sqlite' && dbClient !== 'postgres') {
    throw new Error(`[CONFIG] DB_CLIENT は 'sqlite' または 'postgres' を指定してください（現在: ${dbClient}）。`);
  }
  if (dbClient === 'postgres' && !databaseUrl) {
    throw new Error('[CONFIG] DB_CLIENT=postgres の場合は DATABASE_URL の設定が必須です。');
  }

  const isWeakSecret = WEAK_JWT_SECRETS.has(jwtSecret) || jwtSecret.length < 32;

  if (nodeEnv === 'production') {
    if (isWeakSecret) {
      throw new Error(
        '[SECURITY] NODE_ENV=production では 32文字以上の安全なランダム JWT_SECRET の設定が必須です。'
      );
    }
    if (corsOrigin === '*') {
      console.warn(
        '[SECURITY WARNING] NODE_ENV=production で CORS_ORIGIN=* が設定されています。公開URLのみに限定することを推奨します。'
      );
    }
  } else if (isWeakSecret) {
    console.warn(
      '[SECURITY WARNING] JWT_SECRET がデフォルト値または32文字未満です。外部公開前に強力なランダム文字列へ変更してください。'
    );
  }
}

module.exports = {
  port: Number(process.env.PORT || 3000),
  nodeEnv,
  dbClient,
  sqliteDbPath,
  databaseUrl,
  pgSsl,
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '8h',
  corsOrigin,
  trustProxy: parseTrustProxy(process.env.TRUST_PROXY, nodeEnv),
  publicRateLimitWindowMs: Number(process.env.PUBLIC_RATE_LIMIT_WINDOW_MS || 60 * 1000),
  publicRateLimitMax: Number(process.env.PUBLIC_RATE_LIMIT_MAX || 60),
  authRateLimitWindowMs: Number(process.env.AUTH_RATE_LIMIT_WINDOW_MS || 15 * 60 * 1000),
  authRateLimitMax: Number(process.env.AUTH_RATE_LIMIT_MAX || 20),
  appBaseUrl: (process.env.APP_BASE_URL || 'https://postpartum-care-mvp.onrender.com').replace(/\/$/, ''),
  notifyDefaultEmail: (process.env.NOTIFY_DEFAULT_EMAIL || '').trim(),
  smtpHost: (process.env.SMTP_HOST || '').trim(),
  smtpPort: Number(process.env.SMTP_PORT || 587),
  smtpSecure: process.env.SMTP_SECURE === 'true' || Number(process.env.SMTP_PORT || 587) === 465,
  smtpUser: (process.env.SMTP_USER || '').trim(),
  smtpPass: process.env.SMTP_PASS || '',
  mailFrom: (process.env.MAIL_FROM || 'no-reply@postpartum-care.local').trim(),
  validateSecurityConfig,
};
