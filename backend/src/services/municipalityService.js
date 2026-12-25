const db = require('../db/connection');
const municipalityQueries = require('../db/queries/municipalityQueries');
const { recordAuditLog } = require('./auditService');
const { AppError } = require('../utils/errors');
const { isValidDateString } = require('../utils/date');
const { parseAndValidateEmailList } = require('../utils/email');

async function getContracts(municipalityCode) {
  const rows = await db.all(municipalityQueries.FIND_CONTRACTS_BY_MUNICIPALITY, [municipalityCode]);
  return {
    municipality_code: municipalityCode,
    contracts: rows.map((r) => ({
      ...r,
      facility_is_active: Boolean(r.facility_is_active),
      contract_is_active: Boolean(r.contract_is_active),
    })),
  };
}

async function upsertContract({
  municipalityCode,
  facilityId,
  isActive,
  contractStartDate = null,
  contractEndDate = null,
  userId,
}) {
  const parsedFacilityId = Number(facilityId);
  if (!Number.isInteger(parsedFacilityId) || parsedFacilityId <= 0) {
    throw new AppError(400, 'INVALID_FACILITY_ID', '施設IDが不正です。');
  }
  if (typeof isActive !== 'boolean') {
    throw new AppError(400, 'VALIDATION_ERROR', 'is_active は boolean で指定してください。');
  }
  if (contractStartDate && !isValidDateString(contractStartDate)) {
    throw new AppError(400, 'INVALID_DATE', 'contract_start_date は YYYY-MM-DD 形式で指定してください。');
  }
  if (contractEndDate && !isValidDateString(contractEndDate)) {
    throw new AppError(400, 'INVALID_DATE', 'contract_end_date は YYYY-MM-DD 形式で指定してください。');
  }

  const facility = await db.get(municipalityQueries.FIND_FACILITY_BY_ID, [parsedFacilityId]);
  if (!facility) {
    throw new AppError(404, 'FACILITY_NOT_FOUND', '指定された施設が存在しません。');
  }

  const nowIso = new Date().toISOString();
  await db.withImmediateTransaction(async (tx) => {
    await tx.run(municipalityQueries.UPSERT_CONTRACT, [
      municipalityCode,
      parsedFacilityId,
      isActive ? 1 : 0,
      contractStartDate,
      contractEndDate,
      nowIso,
      nowIso,
    ]);

    await recordAuditLog(
      {
        actorType: 'municipality',
        actorId: userId,
        action: isActive ? 'ENABLE_CONTRACT' : 'DISABLE_CONTRACT',
        targetType: 'contract',
        targetId: `${municipalityCode}:${parsedFacilityId}`,
      },
      tx
    );
  });

  return {
    municipality_code: municipalityCode,
    facility_id: parsedFacilityId,
    facility_name: facility.name,
    is_active: isActive,
    contract_start_date: contractStartDate,
    contract_end_date: contractEndDate,
    updated_at: nowIso,
  };
}

async function getReferenceNumbers(municipalityCode) {
  const rows = await db.all(municipalityQueries.FIND_REFERENCE_NUMBERS_BY_MUNICIPALITY, [
    municipalityCode,
  ]);
  return {
    municipality_code: municipalityCode,
    reference_numbers: rows.map((r) => ({
      ...r,
      remaining_nights: Math.max(0, Number(r.max_nights) - Number(r.used_nights)),
    })),
  };
}

async function issueReferenceNumber({
  municipalityCode,
  fiscalYear,
  maxNights = 7,
  expiresAt = null,
  userId,
}) {
  const parsedYear = Number(fiscalYear || new Date().getFullYear());
  const parsedMaxNights = Number(maxNights);

  if (!Number.isInteger(parsedYear) || parsedYear < 2020 || parsedYear > 2100) {
    throw new AppError(400, 'INVALID_FISCAL_YEAR', 'fiscal_year が不正です。');
  }
  if (!Number.isInteger(parsedMaxNights) || parsedMaxNights < 1 || parsedMaxNights > 30) {
    throw new AppError(400, 'INVALID_MAX_NIGHTS', 'max_nights は1以上30以下の整数で指定してください。');
  }
  if (expiresAt && !isValidDateString(expiresAt)) {
    throw new AppError(400, 'INVALID_DATE', 'expires_at は YYYY-MM-DD 形式で指定してください。');
  }

  const nowIso = new Date().toISOString();

  return db.withImmediateTransaction(async (tx) => {
    const latest = await tx.get(municipalityQueries.FIND_MAX_REF_NUMBER_FOR_YEAR, [
      municipalityCode,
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

    const refNumber = `${municipalityCode}-${parsedYear}-${String(nextSeq).padStart(4, '0')}`;
    await tx.run(municipalityQueries.INSERT_REFERENCE_NUMBER, [
      refNumber,
      municipalityCode,
      parsedYear,
      parsedMaxNights,
      nowIso,
      expiresAt,
    ]);

    await recordAuditLog(
      {
        actorType: 'municipality',
        actorId: userId,
        action: 'ISSUE_REF_NUMBER',
        targetType: 'reference_number',
        targetId: refNumber,
      },
      tx
    );

    return {
      ref_number: refNumber,
      municipality_code: municipalityCode,
      fiscal_year: parsedYear,
      max_nights: parsedMaxNights,
      status: 'active',
      issued_at: nowIso,
      expires_at: expiresAt,
    };
  });
}

async function getReservations({
  municipalityCode,
  status = null,
  from = null,
  to = null,
  facilityId = null,
}) {
  if (from && !isValidDateString(from)) {
    throw new AppError(400, 'INVALID_DATE', 'from は YYYY-MM-DD 形式で指定してください。');
  }
  if (to && !isValidDateString(to)) {
    throw new AppError(400, 'INVALID_DATE', 'to は YYYY-MM-DD 形式で指定してください。');
  }
  const parsedFacilityId = facilityId ? Number(facilityId) : null;
  if (facilityId && (!Number.isInteger(parsedFacilityId) || parsedFacilityId <= 0)) {
    throw new AppError(400, 'INVALID_FACILITY_ID', 'facility_id が不正です。');
  }

  const rows = await db.all(municipalityQueries.FIND_RESERVATIONS_BY_MUNICIPALITY, [
    municipalityCode,
    status,
    status,
    from,
    from,
    to,
    to,
    parsedFacilityId,
    parsedFacilityId,
  ]);

  return {
    municipality_code: municipalityCode,
    reservations: rows,
  };
}

function escapeCsvCell(value) {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function buildReservationsCsv(rows) {
  const headers = [
    'reservation_code',
    'ref_number',
    'municipality_code',
    'facility_code',
    'facility_name',
    'checkin_date',
    'nights',
    'status',
    'care_type',
    'created_at',
    'updated_at',
  ];

  const lines = [headers.join(',')];
  for (const r of rows) {
    lines.push(headers.map((h) => escapeCsvCell(r[h])).join(','));
  }

  // Excel互換のためUTF-8 BOM付与（ゼロPII項目のみ出力）
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

async function getSummary(municipalityCode) {
  const byFacility = await db.all(municipalityQueries.SUMMARY_BY_FACILITY, [municipalityCode]);
  const byMonth = await db.all(municipalityQueries.SUMMARY_BY_MONTH, [municipalityCode]);

  return {
    municipality_code: municipalityCode,
    by_facility: byFacility,
    by_month: byMonth,
  };
}

async function getNotificationSettings(municipalityCode) {
  const row = await db.get(municipalityQueries.FIND_MUNICIPALITY_NOTIFICATION, [municipalityCode]);
  if (!row) {
    throw new AppError(404, 'MUNICIPALITY_NOT_FOUND', '自治体情報が見つかりません。');
  }
  return {
    municipality_code: row.code,
    municipality_name: row.name,
    notify_email: row.notify_email || '',
    updated_at: row.updated_at,
  };
}

async function updateNotificationSettings({ municipalityCode, notifyEmail, userId }) {
  const normalized = parseAndValidateEmailList(notifyEmail);
  const nowIso = new Date().toISOString();

  await db.withImmediateTransaction(async (tx) => {
    const existing = await tx.get(municipalityQueries.FIND_MUNICIPALITY_NOTIFICATION, [
      municipalityCode,
    ]);
    if (!existing) {
      throw new AppError(404, 'MUNICIPALITY_NOT_FOUND', '自治体情報が見つかりません。');
    }
    await tx.run(municipalityQueries.UPDATE_MUNICIPALITY_NOTIFY_EMAIL, [
      normalized,
      nowIso,
      municipalityCode,
    ]);
    await recordAuditLog(
      {
        actorType: 'municipality',
        actorId: userId,
        action: 'UPDATE_MUNICIPALITY_NOTIFY_EMAIL',
        targetType: 'municipality',
        targetId: municipalityCode,
      },
      tx
    );
  });

  return {
    municipality_code: municipalityCode,
    notify_email: normalized || '',
    updated_at: nowIso,
  };
}

module.exports = {
  getContracts,
  upsertContract,
  getReferenceNumbers,
  issueReferenceNumber,
  getReservations,
  buildReservationsCsv,
  getSummary,
  getNotificationSettings,
  updateNotificationSettings,
};
