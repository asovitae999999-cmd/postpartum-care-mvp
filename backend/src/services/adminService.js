const bcrypt = require('bcryptjs');
const db = require('../db/connection');
const adminQueries = require('../db/queries/adminQueries');
const { recordAuditLog } = require('./auditService');
const { AppError } = require('../utils/errors');
const { isValidDateString } = require('../utils/date');
const { parseAndValidateEmailList } = require('../utils/email');

const ALLOWED_ROLES = new Set(['hospital', 'municipality', 'system_admin']);
const ALLOWED_ACTOR_TYPES = new Set(['public_ref', 'hospital', 'municipality', 'system_admin']);
const LOGIN_ID_REGEX = /^[a-zA-Z0-9_-]{3,64}$/;

// ---------------------------------------------------------------------------
// 1. 自治体マスタ管理
// ---------------------------------------------------------------------------
async function listMunicipalities() {
  const rows = await db.all(adminQueries.LIST_MUNICIPALITIES);
  return {
    municipalities: rows.map((r) => ({ ...r, is_active: Boolean(r.is_active) })),
  };
}

async function createMunicipality({ code, name, notifyEmail = null, isActive = true, adminUserId }) {
  const trimmedCode = String(code || '').trim();
  const trimmedName = String(name || '').trim();
  const trimmedEmail = parseAndValidateEmailList(notifyEmail);

  if (!/^\d{5}$/.test(trimmedCode)) {
    throw new AppError(400, 'INVALID_MUNICIPALITY_CODE', '自治体コードは5桁の数字で指定してください。');
  }
  if (!trimmedName || trimmedName.length > 100) {
    throw new AppError(400, 'INVALID_NAME', '自治体名は1〜100文字で指定してください。');
  }

  const existing = await db.get(adminQueries.FIND_MUNICIPALITY_BY_CODE, [trimmedCode]);
  if (existing) {
    throw new AppError(409, 'DUPLICATE_MUNICIPALITY', `自治体コード ${trimmedCode} は既に登録されています。`);
  }

  const nowIso = new Date().toISOString();
  const activeFlag = isActive ? 1 : 0;

  await db.withImmediateTransaction(async (tx) => {
    await tx.run(adminQueries.INSERT_MUNICIPALITY, [
      trimmedCode,
      trimmedName,
      trimmedEmail,
      activeFlag,
      nowIso,
      nowIso,
    ]);
    await recordAuditLog(
      {
        actorType: 'system_admin',
        actorId: adminUserId,
        action: 'CREATE_MUNICIPALITY',
        targetType: 'municipality',
        targetId: trimmedCode,
      },
      tx
    );
  });

  return {
    code: trimmedCode,
    name: trimmedName,
    notify_email: trimmedEmail,
    is_active: Boolean(activeFlag),
    created_at: nowIso,
    updated_at: nowIso,
  };
}

async function updateMunicipality({ code, name, notifyEmail, isActive, adminUserId }) {
  const trimmedCode = String(code || '').trim();
  const trimmedName = String(name || '').trim();

  if (!/^\d{5}$/.test(trimmedCode)) {
    throw new AppError(400, 'INVALID_MUNICIPALITY_CODE', '自治体コードは5桁の数字で指定してください。');
  }
  if (!trimmedName || trimmedName.length > 100) {
    throw new AppError(400, 'INVALID_NAME', '自治体名は1〜100文字で指定してください。');
  }

  const existing = await db.get(adminQueries.FIND_MUNICIPALITY_BY_CODE, [trimmedCode]);
  if (!existing) {
    throw new AppError(404, 'MUNICIPALITY_NOT_FOUND', '指定された自治体が見つかりません。');
  }

  const nextEmail =
    notifyEmail !== undefined ? parseAndValidateEmailList(notifyEmail) : existing.notify_email;

  const activeFlag = typeof isActive === 'boolean' ? (isActive ? 1 : 0) : existing.is_active;
  const nowIso = new Date().toISOString();

  await db.withImmediateTransaction(async (tx) => {
    await tx.run(adminQueries.UPDATE_MUNICIPALITY, [
      trimmedName,
      nextEmail,
      activeFlag,
      nowIso,
      trimmedCode,
    ]);
    await recordAuditLog(
      {
        actorType: 'system_admin',
        actorId: adminUserId,
        action: 'UPDATE_MUNICIPALITY',
        targetType: 'municipality',
        targetId: trimmedCode,
      },
      tx
    );
  });

  return {
    code: trimmedCode,
    name: trimmedName,
    notify_email: nextEmail,
    is_active: Boolean(activeFlag),
    updated_at: nowIso,
  };
}

async function toggleMunicipalityStatus({ code, isActive, adminUserId }) {
  const trimmedCode = String(code || '').trim();
  if (typeof isActive !== 'boolean') {
    throw new AppError(400, 'VALIDATION_ERROR', 'is_active は boolean で指定してください。');
  }

  const existing = await db.get(adminQueries.FIND_MUNICIPALITY_BY_CODE, [trimmedCode]);
  if (!existing) {
    throw new AppError(404, 'MUNICIPALITY_NOT_FOUND', '指定された自治体が見つかりません。');
  }

  const nowIso = new Date().toISOString();
  await db.withImmediateTransaction(async (tx) => {
    await tx.run(adminQueries.UPDATE_MUNICIPALITY_STATUS, [isActive ? 1 : 0, nowIso, trimmedCode]);
    await recordAuditLog(
      {
        actorType: 'system_admin',
        actorId: adminUserId,
        action: isActive ? 'ENABLE_MUNICIPALITY' : 'DISABLE_MUNICIPALITY',
        targetType: 'municipality',
        targetId: trimmedCode,
      },
      tx
    );
  });

  return {
    code: trimmedCode,
    name: existing.name,
    is_active: isActive,
    updated_at: nowIso,
  };
}

// ---------------------------------------------------------------------------
// 2. 病院（施設）マスタ管理
// ---------------------------------------------------------------------------
async function listFacilities() {
  const rows = await db.all(adminQueries.LIST_FACILITIES);
  return {
    facilities: rows.map((r) => ({ ...r, is_active: Boolean(r.is_active) })),
  };
}

async function createFacility({
  facilityCode,
  name,
  municipalityCode,
  areaLabel,
  defaultCapacity = 1,
  notifyEmail = null,
  isActive = true,
  adminUserId,
}) {
  const trimmedCode = String(facilityCode || '').trim();
  const trimmedName = String(name || '').trim();
  const trimmedMuniCode = String(municipalityCode || '').trim();
  const trimmedArea = String(areaLabel || '').trim();
  const cap = Number(defaultCapacity);
  const normalizedEmail = parseAndValidateEmailList(notifyEmail);

  if (!trimmedCode || trimmedCode.length > 40) {
    throw new AppError(400, 'INVALID_FACILITY_CODE', '施設コードは1〜40文字で指定してください。');
  }
  if (!trimmedName || trimmedName.length > 100) {
    throw new AppError(400, 'INVALID_NAME', '施設名は1〜100文字で指定してください。');
  }
  if (!/^\d{5}$/.test(trimmedMuniCode)) {
    throw new AppError(400, 'INVALID_MUNICIPALITY_CODE', '所在自治体コード（5桁）が不正です。');
  }
  if (!Number.isInteger(cap) || cap < 0 || cap > 50) {
    throw new AppError(400, 'INVALID_CAPACITY', 'default_capacity は0〜50の整数で指定してください。');
  }

  const muni = await db.get(adminQueries.FIND_MUNICIPALITY_BY_CODE, [trimmedMuniCode]);
  if (!muni) {
    throw new AppError(400, 'MUNICIPALITY_NOT_FOUND', '指定された所在自治体コードが存在しません。');
  }

  const existing = await db.get(adminQueries.FIND_FACILITY_BY_CODE, [trimmedCode]);
  if (existing) {
    throw new AppError(409, 'DUPLICATE_FACILITY_CODE', `施設コード ${trimmedCode} は既に登録されています。`);
  }

  const finalArea = trimmedArea || `${muni.name}エリア`;
  const activeFlag = isActive ? 1 : 0;
  const nowIso = new Date().toISOString();

  const createdId = await db.withImmediateTransaction(async (tx) => {
    const inserted = await tx.run(adminQueries.INSERT_FACILITY, [
      trimmedCode,
      trimmedName,
      trimmedMuniCode,
      finalArea,
      cap,
      normalizedEmail,
      activeFlag,
      nowIso,
      nowIso,
    ]);
    await recordAuditLog(
      {
        actorType: 'system_admin',
        actorId: adminUserId,
        action: 'CREATE_FACILITY',
        targetType: 'facility',
        targetId: `${inserted.lastID}:${trimmedCode}`,
      },
      tx
    );
    return inserted.lastID;
  });

  const created = await db.get(adminQueries.FIND_FACILITY_BY_ID, [createdId]);
  return { ...created, is_active: Boolean(created.is_active) };
}

async function updateFacility({
  facilityId,
  facilityCode,
  name,
  municipalityCode,
  areaLabel,
  defaultCapacity,
  notifyEmail,
  isActive,
  adminUserId,
}) {
  const id = Number(facilityId);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError(400, 'INVALID_FACILITY_ID', '施設IDが不正です。');
  }

  const existing = await db.get(adminQueries.FIND_FACILITY_BY_ID, [id]);
  if (!existing) {
    throw new AppError(404, 'FACILITY_NOT_FOUND', '指定された施設が見つかりません。');
  }

  const nextCode = facilityCode !== undefined ? String(facilityCode).trim() : existing.facility_code;
  const nextName = name !== undefined ? String(name).trim() : existing.name;
  const nextMuni =
    municipalityCode !== undefined ? String(municipalityCode).trim() : existing.municipality_code;
  const nextArea = areaLabel !== undefined ? String(areaLabel).trim() : existing.area_label;
  const nextCap =
    defaultCapacity !== undefined ? Number(defaultCapacity) : Number(existing.default_capacity);
  const nextEmail =
    notifyEmail !== undefined ? parseAndValidateEmailList(notifyEmail) : existing.notify_email;
  const nextActive = typeof isActive === 'boolean' ? (isActive ? 1 : 0) : existing.is_active;

  if (!nextCode || !nextName || !nextArea) {
    throw new AppError(400, 'VALIDATION_ERROR', '施設コード・施設名・エリア名は必須です。');
  }
  if (!Number.isInteger(nextCap) || nextCap < 0 || nextCap > 50) {
    throw new AppError(400, 'INVALID_CAPACITY', 'default_capacity は0〜50の整数で指定してください。');
  }

  const muni = await db.get(adminQueries.FIND_MUNICIPALITY_BY_CODE, [nextMuni]);
  if (!muni) {
    throw new AppError(400, 'MUNICIPALITY_NOT_FOUND', '指定された所在自治体コードが存在しません。');
  }

  if (nextCode !== existing.facility_code) {
    const dup = await db.get(adminQueries.FIND_FACILITY_BY_CODE, [nextCode]);
    if (dup) {
      throw new AppError(409, 'DUPLICATE_FACILITY_CODE', `施設コード ${nextCode} は既に使用されています。`);
    }
  }

  const nowIso = new Date().toISOString();
  await db.withImmediateTransaction(async (tx) => {
    await tx.run(adminQueries.UPDATE_FACILITY, [
      nextCode,
      nextName,
      nextMuni,
      nextArea,
      nextCap,
      nextEmail,
      nextActive,
      nowIso,
      id,
    ]);
    await recordAuditLog(
      {
        actorType: 'system_admin',
        actorId: adminUserId,
        action: 'UPDATE_FACILITY',
        targetType: 'facility',
        targetId: `${id}:${nextCode}`,
      },
      tx
    );
  });

  const updated = await db.get(adminQueries.FIND_FACILITY_BY_ID, [id]);
  return { ...updated, is_active: Boolean(updated.is_active) };
}

async function toggleFacilityStatus({ facilityId, isActive, adminUserId }) {
  const id = Number(facilityId);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError(400, 'INVALID_FACILITY_ID', '施設IDが不正です。');
  }
  if (typeof isActive !== 'boolean') {
    throw new AppError(400, 'VALIDATION_ERROR', 'is_active は boolean で指定してください。');
  }

  const existing = await db.get(adminQueries.FIND_FACILITY_BY_ID, [id]);
  if (!existing) {
    throw new AppError(404, 'FACILITY_NOT_FOUND', '指定された施設が見つかりません。');
  }

  const nowIso = new Date().toISOString();
  await db.withImmediateTransaction(async (tx) => {
    await tx.run(adminQueries.UPDATE_FACILITY_STATUS, [isActive ? 1 : 0, nowIso, id]);
    await recordAuditLog(
      {
        actorType: 'system_admin',
        actorId: adminUserId,
        action: isActive ? 'ENABLE_FACILITY' : 'DISABLE_FACILITY',
        targetType: 'facility',
        targetId: `${id}:${existing.facility_code}`,
      },
      tx
    );
  });

  return {
    id,
    facility_code: existing.facility_code,
    name: existing.name,
    is_active: isActive,
    updated_at: nowIso,
  };
}

// ---------------------------------------------------------------------------
// 3. スタッフアカウント管理（パスワード・ハッシュ値は応答および監査ログに一切含めない）
// ---------------------------------------------------------------------------
async function listUsers() {
  const rows = await db.all(adminQueries.LIST_USERS);
  return {
    users: rows.map((r) => ({ ...r, is_active: Boolean(r.is_active) })),
  };
}

async function createUser({
  loginId,
  password,
  role,
  facilityId = null,
  municipalityCode = null,
  isActive = true,
  adminUserId,
}) {
  const trimmedLoginId = String(loginId || '').trim();
  const rawPassword = String(password || '');

  if (!LOGIN_ID_REGEX.test(trimmedLoginId)) {
    throw new AppError(
      400,
      'INVALID_LOGIN_ID',
      'login_id は3〜64文字の半角英数字・ハイフン・アンダースコアで指定してください。'
    );
  }
  if (rawPassword.length < 8) {
    throw new AppError(400, 'WEAK_PASSWORD', 'パスワードは8文字以上で指定してください。');
  }
  if (!ALLOWED_ROLES.has(role)) {
    throw new AppError(
      400,
      'INVALID_ROLE',
      'role は hospital / municipality / system_admin のいずれかを指定してください。'
    );
  }

  let finalFacilityId = null;
  let finalMuniCode = null;

  if (role === 'hospital') {
    const parsedFid = Number(facilityId);
    if (!Number.isInteger(parsedFid) || parsedFid <= 0) {
      throw new AppError(400, 'INVALID_FACILITY_ID', '病院アカウントには有効な facility_id が必須です。');
    }
    const fac = await db.get(adminQueries.FIND_FACILITY_BY_ID, [parsedFid]);
    if (!fac) {
      throw new AppError(400, 'FACILITY_NOT_FOUND', '指定された施設が存在しません。');
    }
    finalFacilityId = parsedFid;
  } else if (role === 'municipality') {
    const trimmedMuni = String(municipalityCode || '').trim();
    if (!/^\d{5}$/.test(trimmedMuni)) {
      throw new AppError(
        400,
        'INVALID_MUNICIPALITY_CODE',
        '自治体アカウントには5桁の municipality_code が必須です。'
      );
    }
    const muni = await db.get(adminQueries.FIND_MUNICIPALITY_BY_CODE, [trimmedMuni]);
    if (!muni) {
      throw new AppError(400, 'MUNICIPALITY_NOT_FOUND', '指定された自治体が存在しません。');
    }
    finalMuniCode = trimmedMuni;
  }

  const dup = await db.get(adminQueries.FIND_USER_BY_LOGIN_ID, [trimmedLoginId]);
  if (dup) {
    throw new AppError(409, 'DUPLICATE_LOGIN_ID', `ログインID「${trimmedLoginId}」は既に使用されています。`);
  }

  const passwordHash = await bcrypt.hash(rawPassword, 10);
  const activeFlag = isActive ? 1 : 0;
  const nowIso = new Date().toISOString();

  const createdId = await db.withImmediateTransaction(async (tx) => {
    const inserted = await tx.run(adminQueries.INSERT_USER, [
      trimmedLoginId,
      passwordHash,
      role,
      finalFacilityId,
      finalMuniCode,
      activeFlag,
      nowIso,
      nowIso,
    ]);
    await recordAuditLog(
      {
        actorType: 'system_admin',
        actorId: adminUserId,
        action: 'CREATE_USER',
        targetType: 'user',
        targetId: `${inserted.lastID}:${trimmedLoginId}:${role}`,
      },
      tx
    );
    return inserted.lastID;
  });

  return {
    id: createdId,
    login_id: trimmedLoginId,
    role,
    facility_id: finalFacilityId,
    municipality_code: finalMuniCode,
    is_active: Boolean(activeFlag),
    created_at: nowIso,
  };
}

async function toggleUserStatus({ userId, isActive, adminUserId }) {
  const id = Number(userId);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError(400, 'INVALID_USER_ID', 'ユーザーIDが不正です。');
  }
  if (typeof isActive !== 'boolean') {
    throw new AppError(400, 'VALIDATION_ERROR', 'is_active は boolean で指定してください。');
  }
  if (id === Number(adminUserId) && !isActive) {
    throw new AppError(400, 'CANNOT_DISABLE_SELF', 'ログイン中の自身の管理者アカウントは無効化できません。');
  }

  const existing = await db.get(adminQueries.FIND_USER_BY_ID, [id]);
  if (!existing) {
    throw new AppError(404, 'USER_NOT_FOUND', '指定されたアカウントが見つかりません。');
  }

  const nowIso = new Date().toISOString();
  await db.withImmediateTransaction(async (tx) => {
    await tx.run(adminQueries.UPDATE_USER_STATUS, [isActive ? 1 : 0, nowIso, id]);
    await recordAuditLog(
      {
        actorType: 'system_admin',
        actorId: adminUserId,
        action: isActive ? 'ENABLE_USER' : 'DISABLE_USER',
        targetType: 'user',
        targetId: `${id}:${existing.login_id}`,
      },
      tx
    );
  });

  return {
    id,
    login_id: existing.login_id,
    role: existing.role,
    is_active: isActive,
    updated_at: nowIso,
  };
}

async function resetUserPassword({ userId, newPassword, adminUserId }) {
  const id = Number(userId);
  const rawPassword = String(newPassword || '');

  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError(400, 'INVALID_USER_ID', 'ユーザーIDが不正です。');
  }
  if (rawPassword.length < 8) {
    throw new AppError(400, 'WEAK_PASSWORD', '新しいパスワードは8文字以上で指定してください。');
  }

  const existing = await db.get(adminQueries.FIND_USER_BY_ID, [id]);
  if (!existing) {
    throw new AppError(404, 'USER_NOT_FOUND', '指定されたアカウントが見つかりません。');
  }

  const passwordHash = await bcrypt.hash(rawPassword, 10);
  const nowIso = new Date().toISOString();

  await db.withImmediateTransaction(async (tx) => {
    await tx.run(adminQueries.UPDATE_USER_PASSWORD, [passwordHash, nowIso, id]);
    await recordAuditLog(
      {
        actorType: 'system_admin',
        actorId: adminUserId,
        action: 'RESET_USER_PASSWORD',
        targetType: 'user',
        targetId: `${id}:${existing.login_id}`,
      },
      tx
    );
  });

  return {
    id,
    login_id: existing.login_id,
    message: 'パスワードをリセットしました。',
    updated_at: nowIso,
  };
}

// ---------------------------------------------------------------------------
// 4. 監査ログ閲覧（ゼロPII）
// ---------------------------------------------------------------------------
async function listAuditLogs({
  from = null,
  to = null,
  actorType = null,
  action = null,
  limit = 100,
}) {
  if (from && !isValidDateString(from)) {
    throw new AppError(400, 'INVALID_DATE', 'from は YYYY-MM-DD 形式で指定してください。');
  }
  if (to && !isValidDateString(to)) {
    throw new AppError(400, 'INVALID_DATE', 'to は YYYY-MM-DD 形式で指定してください。');
  }
  if (actorType && !ALLOWED_ACTOR_TYPES.has(actorType)) {
    throw new AppError(400, 'INVALID_ACTOR_TYPE', 'actor_type が不正です。');
  }

  const parsedLimit = Math.min(500, Math.max(1, Number(limit) || 100));
  const actionLike = action ? `%${String(action).trim()}%` : null;

  const rows = await db.all(adminQueries.LIST_AUDIT_LOGS, [
    from,
    from,
    to,
    to,
    actorType,
    actorType,
    actionLike,
    actionLike,
    parsedLimit,
  ]);

  return {
    audit_logs: rows,
    count: rows.length,
  };
}

module.exports = {
  listMunicipalities,
  createMunicipality,
  updateMunicipality,
  toggleMunicipalityStatus,
  listFacilities,
  createFacility,
  updateFacility,
  toggleFacilityStatus,
  listUsers,
  createUser,
  toggleUserStatus,
  resetUserPassword,
  listAuditLogs,
};
