const jwt = require('jsonwebtoken');
const config = require('../config/env');
const db = require('../db/connection');
const { AppError } = require('../utils/errors');

async function authenticateJWT(req, _res, next) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return next(new AppError(401, 'UNAUTHORIZED', '認証トークンが必要です。'));
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return next(new AppError(401, 'UNAUTHORIZED', '認証トークンが空です。'));
  }

  try {
    const payload = jwt.verify(token, config.jwtSecret);

    // 退職・異動等でアカウントが無効化された場合、既存トークンも即時拒否する
    const liveUser = await db.get('SELECT id, role, is_active FROM users WHERE id = ?', [
      payload.sub,
    ]);
    if (!liveUser || !liveUser.is_active) {
      return next(new AppError(401, 'ACCOUNT_DISABLED', 'このアカウントは無効化されています。'));
    }

    req.user = {
      userId: payload.sub,
      loginId: payload.loginId,
      role: payload.role,
      facilityId: payload.facilityId ?? null,
      municipalityCode: payload.municipalityCode ?? null,
    };
    return next();
  } catch (_err) {
    return next(new AppError(401, 'INVALID_TOKEN', '認証トークンが無効または期限切れです。'));
  }
}

function requireSystemAdmin(req, _res, next) {
  if (!req.user) {
    return next(new AppError(401, 'UNAUTHORIZED', '認証が必要です。'));
  }
  if (req.user.role !== 'system_admin') {
    return next(
      new AppError(403, 'FORBIDDEN', 'システム管理者（system_admin）権限が必要です。')
    );
  }
  return next();
}

function requireHospitalAccess(req, _res, next) {
  if (!req.user) {
    return next(new AppError(401, 'UNAUTHORIZED', '認証が必要です。'));
  }

  const targetFacilityId = Number(req.params.facilityId);
  if (!Number.isInteger(targetFacilityId) || targetFacilityId <= 0) {
    return next(new AppError(400, 'INVALID_FACILITY_ID', '施設IDが不正です。'));
  }

  if (req.user.role !== 'hospital' || Number(req.user.facilityId) !== targetFacilityId) {
    return next(
      new AppError(403, 'FORBIDDEN', '他施設のデータまたは権限外のリソースにはアクセスできません。')
    );
  }

  return next();
}

function requireMunicipalityAccess(req, _res, next) {
  if (!req.user) {
    return next(new AppError(401, 'UNAUTHORIZED', '認証が必要です。'));
  }

  const targetMunicipalityCode = String(req.params.municipalityCode || '').trim();
  if (!/^\d{5}$/.test(targetMunicipalityCode)) {
    return next(new AppError(400, 'INVALID_MUNICIPALITY_CODE', '自治体コード（5桁）が不正です。'));
  }

  if (req.user.role !== 'municipality' || req.user.municipalityCode !== targetMunicipalityCode) {
    return next(
      new AppError(403, 'FORBIDDEN', '他自治体のデータまたは権限外のリソースにはアクセスできません。')
    );
  }

  return next();
}

module.exports = {
  authenticateJWT,
  requireSystemAdmin,
  requireHospitalAccess,
  requireMunicipalityAccess,
};
