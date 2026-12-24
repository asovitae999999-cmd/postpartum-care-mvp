const db = require('../db/connection');
const ticketQueries = require('../db/queries/ticketQueries');
const { recordAuditLog } = require('./auditService');
const { AppError } = require('../utils/errors');
const { isValidDateString, todayDateString } = require('../utils/date');

const ALLOWED_UPDATE_STATUSES = new Set(['active', 'suspended', 'expired']);

function decorateTicket(row) {
  const today = todayDateString();
  const remaining = Math.max(0, Number(row.max_nights) - Number(row.used_nights));
  let effectiveStatus = row.status;
  if (effectiveStatus === 'active' && row.expires_at && row.expires_at < today) {
    effectiveStatus = 'expired';
  }
  return {
    ...row,
    remaining_nights: remaining,
    effective_status: effectiveStatus,
  };
}

async function listTickets({ municipalityCode = null, status = null }) {
  const rows = await db.all(ticketQueries.LIST_REFERENCE_NUMBERS, [
    municipalityCode,
    municipalityCode,
    status,
    status,
  ]);
  return {
    municipality_code: municipalityCode,
    reference_numbers: rows.map(decorateTicket),
  };
}

async function bulkIssueTickets({
  municipalityCode,
  fiscalYear,
  count = 1,
  maxNights = 7,
  expiresAt = null,
  actorType,
  actorUserId,
}) {
  const trimmedMuni = String(municipalityCode || '').trim();
  const parsedYear = Number(fiscalYear || new Date().getFullYear());
  const parsedCount = Number(count);
  const parsedMaxNights = Number(maxNights);

  if (!/^\d{5}$/.test(trimmedMuni)) {
    throw new AppError(400, 'INVALID_MUNICIPALITY_CODE', '自治体コード（5桁）が不正です。');
  }
  if (!Number.isInteger(parsedYear) || parsedYear < 2020 || parsedYear > 2100) {
    throw new AppError(400, 'INVALID_FISCAL_YEAR', 'fiscal_year が不正です。');
  }
  if (!Number.isInteger(parsedCount) || parsedCount < 1 || parsedCount > 100) {
    throw new AppError(400, 'INVALID_COUNT', '発行件数（count）は1〜100の整数で指定してください。');
  }
  if (!Number.isInteger(parsedMaxNights) || parsedMaxNights < 1 || parsedMaxNights > 30) {
    throw new AppError(400, 'INVALID_MAX_NIGHTS', 'max_nights は1〜30の整数で指定してください。');
  }
  if (expiresAt && !isValidDateString(expiresAt)) {
    throw new AppError(400, 'INVALID_DATE', 'expires_at は YYYY-MM-DD 形式で指定してください。');
  }

  const nowIso = new Date().toISOString();

  return db.withImmediateTransaction(async (tx) => {
    const muni = await tx.get(ticketQueries.FIND_MUNICIPALITY_BY_CODE, [trimmedMuni]);
    if (!muni) {
      throw new AppError(404, 'MUNICIPALITY_NOT_FOUND', '指定された自治体が存在しません。');
    }

    const latest = await tx.get(ticketQueries.FIND_MAX_REF_NUMBER_FOR_YEAR, [
      trimmedMuni,
      parsedYear,
    ]);
    let nextSeq = 1;
    if (latest && latest.ref_number) {
      const parts = latest.ref_number.split('-');
      const lastSeq = Number(parts[2]);
      if (Number.isInteger(lastSeq)) {
        nextSeq = lastSeq + 1;
      }
    }

    if (nextSeq + parsedCount - 1 > 9999) {
      throw new AppError(409, 'SEQ_OVERFLOW', '該当年度の連番上限（9999）を超過します。');
    }

    const issued = [];
    for (let i = 0; i < parsedCount; i += 1) {
      const seqStr = String(nextSeq + i).padStart(4, '0');
      const refNumber = `${trimmedMuni}-${parsedYear}-${seqStr}`;
      await tx.run(ticketQueries.INSERT_REFERENCE_NUMBER, [
        refNumber,
        trimmedMuni,
        parsedYear,
        parsedMaxNights,
        actorUserId,
        nowIso,
        expiresAt,
        nowIso,
      ]);
      issued.push({
        ref_number: refNumber,
        municipality_code: trimmedMuni,
        fiscal_year: parsedYear,
        max_nights: parsedMaxNights,
        used_nights: 0,
        remaining_nights: parsedMaxNights,
        status: 'active',
        issued_at: nowIso,
        expires_at: expiresAt,
      });
    }

    const firstRef = issued[0].ref_number;
    const lastRef = issued[issued.length - 1].ref_number;
    await recordAuditLog(
      {
        actorType,
        actorId: actorUserId,
        action: parsedCount > 1 ? 'BULK_ISSUE_REF_NUMBERS' : 'ISSUE_REF_NUMBER',
        targetType: 'reference_number',
        targetId: parsedCount > 1 ? `${firstRef}..${lastRef}(${parsedCount})` : firstRef,
      },
      tx
    );

    return {
      municipality_code: trimmedMuni,
      issued_count: issued.length,
      reference_numbers: issued,
    };
  });
}

async function updateTicketLifecycle({
  refNumber,
  expectedMunicipalityCode = null,
  status,
  expiresAt,
  maxNights,
  actorType,
  actorUserId,
}) {
  const normalizedRef = String(refNumber || '').trim();
  if (!/^\d{5}-\d{4}-\d{4}$/.test(normalizedRef)) {
    throw new AppError(400, 'INVALID_REF_NUMBER_FORMAT', '整理番号の形式が不正です。');
  }

  // 自治体ロールの場合、URLの自治体コードと整理番号先頭5桁の不一致を即座に403拒否
  if (expectedMunicipalityCode && normalizedRef.slice(0, 5) !== expectedMunicipalityCode) {
    throw new AppError(403, 'FORBIDDEN', '他自治体が発行した整理番号は操作できません。');
  }

  if (status !== undefined && !ALLOWED_UPDATE_STATUSES.has(status)) {
    throw new AppError(
      400,
      'INVALID_STATUS',
      'status は active / suspended / expired のいずれかを指定してください。'
    );
  }
  if (expiresAt !== undefined && expiresAt !== null && !isValidDateString(expiresAt)) {
    throw new AppError(400, 'INVALID_DATE', 'expires_at は YYYY-MM-DD 形式で指定してください。');
  }
  if (maxNights !== undefined) {
    const parsedMax = Number(maxNights);
    if (!Number.isInteger(parsedMax) || parsedMax < 1 || parsedMax > 30) {
      throw new AppError(400, 'INVALID_MAX_NIGHTS', 'max_nights は1〜30の整数で指定してください。');
    }
  }

  const nowIso = new Date().toISOString();

  return db.withImmediateTransaction(async (tx) => {
    const existing = await tx.get(ticketQueries.FIND_REF_NUMBER_BY_ID, [normalizedRef]);
    if (!existing) {
      throw new AppError(404, 'REF_NUMBER_NOT_FOUND', '指定された整理番号が見つかりません。');
    }
    if (expectedMunicipalityCode && existing.municipality_code !== expectedMunicipalityCode) {
      throw new AppError(403, 'FORBIDDEN', '他自治体が発行した整理番号は操作できません。');
    }

    const nextMaxNights =
      maxNights !== undefined ? Number(maxNights) : Number(existing.max_nights);
    if (nextMaxNights < Number(existing.used_nights)) {
      throw new AppError(
        400,
        'MAX_LESS_THAN_USED',
        `既に ${existing.used_nights} 泊利用済のため、最大泊数を ${nextMaxNights} に減らせません。`
      );
    }

    const nextExpiresAt = expiresAt !== undefined ? expiresAt : existing.expires_at;
    let nextStatus = status !== undefined ? status : existing.status;

    // 期限延長で未来日を設定した場合、expired から active へ復帰させる（上限到達時は exhausted）
    const today = todayDateString();
    if (
      status === undefined &&
      expiresAt &&
      expiresAt >= today &&
      existing.status === 'expired'
    ) {
      nextStatus = 'active';
    }

    if (nextStatus === 'active' && Number(existing.used_nights) >= nextMaxNights) {
      nextStatus = 'exhausted';
    }
    if (nextStatus === 'exhausted' && Number(existing.used_nights) < nextMaxNights) {
      nextStatus = 'active';
    }

    await tx.run(ticketQueries.UPDATE_REFERENCE_NUMBER_LIFECYCLE, [
      nextStatus,
      nextExpiresAt,
      nextMaxNights,
      nowIso,
      normalizedRef,
    ]);

    let auditAction = 'UPDATE_REF_NUMBER';
    if (status === 'suspended') auditAction = 'SUSPEND_REF_NUMBER';
    else if (status === 'active' && existing.status !== 'active') auditAction = 'REACTIVATE_REF_NUMBER';
    else if (expiresAt !== undefined && expiresAt !== existing.expires_at) auditAction = 'EXTEND_REF_NUMBER';

    await recordAuditLog(
      {
        actorType,
        actorId: actorUserId,
        action: auditAction,
        targetType: 'reference_number',
        targetId: `${normalizedRef}:${nextStatus}`,
      },
      tx
    );

    return {
      ref_number: normalizedRef,
      municipality_code: existing.municipality_code,
      fiscal_year: existing.fiscal_year,
      max_nights: nextMaxNights,
      used_nights: existing.used_nights,
      remaining_nights: Math.max(0, nextMaxNights - Number(existing.used_nights)),
      status: nextStatus,
      expires_at: nextExpiresAt,
      updated_at: nowIso,
    };
  });
}

module.exports = {
  listTickets,
  bulkIssueTickets,
  updateTicketLifecycle,
};
