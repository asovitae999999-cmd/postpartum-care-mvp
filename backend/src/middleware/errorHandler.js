const config = require('../config/env');
const { AppError } = require('../utils/errors');

function notFoundHandler(_req, res) {
  res.status(404).json({
    error: {
      code: 'NOT_FOUND',
      message: '指定されたAPIエンドポイントは存在しません。',
    },
  });
}

function errorHandler(err, _req, res, _next) {
  if (err instanceof AppError) {
    const body = {
      error: {
        code: err.code,
        message: err.message,
      },
    };
    if (err.details) {
      body.error.details = err.details;
    }
    return res.status(err.statusCode).json(body);
  }

  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({
      error: {
        code: 'INVALID_JSON',
        message: 'リクエストボディのJSON形式が不正です。',
      },
    });
  }

  if (err && typeof err.code === 'string' && err.code.startsWith('SQLITE_CONSTRAINT')) {
    return res.status(409).json({
      error: {
        code: 'DB_CONSTRAINT_ERROR',
        message: 'データ整合性エラーが発生しました。入力内容または残枠をご確認ください。',
      },
    });
  }

  console.error('[ERROR]', err);
  return res.status(500).json({
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message:
        config.nodeEnv === 'development'
          ? err.message || '予期しないエラーが発生しました。'
          : 'サーバー内部エラーが発生しました。',
    },
  });
}

module.exports = {
  notFoundHandler,
  errorHandler,
};
