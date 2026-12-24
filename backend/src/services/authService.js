const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const config = require('../config/env');
const db = require('../db/connection');
const authQueries = require('../db/queries/authQueries');
const { recordAuditLog } = require('./auditService');
const { AppError } = require('../utils/errors');

async function login({ loginId, password }) {
  if (!loginId || !password) {
    throw new AppError(400, 'VALIDATION_ERROR', 'login_id と password は必須です。');
  }

  const user = await db.get(authQueries.FIND_USER_BY_LOGIN_ID, [String(loginId).trim()]);
  if (!user || !user.is_active) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'ログインIDまたはパスワードが正しくありません。');
  }

  const matched = await bcrypt.compare(String(password), user.password_hash);
  if (!matched) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'ログインIDまたはパスワードが正しくありません。');
  }

  const token = jwt.sign(
    {
      sub: user.id,
      loginId: user.login_id,
      role: user.role,
      facilityId: user.facility_id,
      municipalityCode: user.municipality_code,
    },
    config.jwtSecret,
    { expiresIn: config.jwtExpiresIn }
  );

  await recordAuditLog({
    actorType: user.role,
    actorId: user.id,
    action: 'LOGIN',
    targetType: 'user',
    targetId: user.id,
  });

  return {
    token,
    user: {
      id: user.id,
      login_id: user.login_id,
      role: user.role,
      facility_id: user.facility_id,
      facility_code: user.facility_code,
      facility_name: user.facility_name,
      municipality_code: user.municipality_code,
      municipality_name: user.municipality_name,
    },
  };
}

async function logout(currentUser) {
  await recordAuditLog({
    actorType: currentUser.role,
    actorId: currentUser.userId,
    action: 'LOGOUT',
    targetType: 'user',
    targetId: currentUser.userId,
  });
  return { message: 'ログアウトしました。' };
}

async function getMe(userId) {
  const user = await db.get(authQueries.FIND_USER_BY_ID, [userId]);
  if (!user || !user.is_active) {
    throw new AppError(401, 'UNAUTHORIZED', 'アカウントが無効です。');
  }
  return {
    id: user.id,
    login_id: user.login_id,
    role: user.role,
    facility_id: user.facility_id,
    facility_code: user.facility_code,
    facility_name: user.facility_name,
    municipality_code: user.municipality_code,
    municipality_name: user.municipality_name,
  };
}

module.exports = {
  login,
  logout,
  getMe,
};
