const { AppError } = require('./errors');

const SINGLE_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * 組織通知先メールアドレス（カンマ区切り複数宛先対応）を検証・正規化する。
 * 空文字・null の場合は null（通知先クリア）を返す。
 */
function parseAndValidateEmailList(raw) {
  if (raw === null || raw === undefined) {
    return null;
  }
  const str = String(raw).trim();
  if (!str) {
    return null;
  }

  const parts = str
    .split(/[,、;]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (parts.length === 0) {
    return null;
  }
  if (parts.length > 10) {
    throw new AppError(
      400,
      'TOO_MANY_NOTIFY_EMAILS',
      '通知先メールアドレスは最大10件まで指定できます。'
    );
  }

  const unique = [];
  for (const email of parts) {
    if (!SINGLE_EMAIL_REGEX.test(email)) {
      throw new AppError(
        400,
        'INVALID_NOTIFY_EMAIL',
        `通知先メールアドレスの形式が不正です: ${email}`
      );
    }
    if (!unique.includes(email)) {
      unique.push(email);
    }
  }

  return unique.join(', ');
}

module.exports = { parseAndValidateEmailList };
