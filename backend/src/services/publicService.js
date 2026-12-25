const crypto = require('crypto');
const db = require('../db/connection');
const publicQueries = require('../db/queries/publicQueries');
const ticketQueries = require('../db/queries/ticketQueries');
const { recordAuditLog } = require('./auditService');
const { notifyOnProvisionalReservation } = require('./notificationService');
const { AppError } = require('../utils/errors');
const {
  isValidDateString,
  todayDateString,
  addDays,
  expandStayDates,
  getAvailabilityMark,
} = require('../utils/date');

const REF_NUMBER_REGEX = /^(\d{5})-(\d{4})-(\d{4})$/;
const ALLOWED_CARE_TYPES = new Set(['standard', 'breastfeeding_support', 'rest_focus']);

function validateRefFormat(refNumber) {
  const normalized = String(refNumber || '').trim();
  const match = REF_NUMBER_REGEX.exec(normalized);
  if (!match) {
    throw new AppError(
      400,
      'INVALID_REF_NUMBER_FORMAT',
      '整理番号の形式が不正です（例：43447-2026-0001）。'
    );
  }
  return {
    refNumber: normalized,
    municipalityCode: match[1],
    fiscalYear: Number(match[2]),
  };
}

async function loadActiveRef(refNumber, executor = db) {
  const { refNumber: normalized, municipalityCode: prefixCode } = validateRefFormat(refNumber);
  const refRow = await executor.get(publicQueries.FIND_REF_NUMBER_WITH_MUNICIPALITY, [normalized]);
  if (!refRow) {
    throw new AppError(404, 'REF_NUMBER_NOT_FOUND', '指定された整理番号が見つかりません。');
  }

  if (refRow.municipality_code !== prefixCode) {
    throw new AppError(403, 'REF_MUNICIPALITY_MISMATCH', '整理番号の自治体コード整合エラーです。');
  }
  if (!refRow.municipality_is_active) {
    throw new AppError(403, 'MUNICIPALITY_INACTIVE', '発行自治体は現在利用停止中です。');
  }

  const usedNights = Number(refRow.used_nights || 0);
  const maxNights = Number(refRow.max_nights);
  const remainingNights = Math.max(0, maxNights - usedNights);
  const detailMeta = {
    status: refRow.status,
    expires_at: refRow.expires_at,
    max_nights: maxNights,
    used_nights: usedNights,
    remaining_nights: remainingNights,
  };

  if (refRow.status === 'suspended') {
    throw new AppError(
      403,
      'REF_NUMBER_SUSPENDED',
      'この整理番号は自治体により一時停止されています。',
      detailMeta
    );
  }

  const today = todayDateString();
  const isExpiredByDate = refRow.expires_at && refRow.expires_at < today;
  if (refRow.status === 'expired' || isExpiredByDate) {
    throw new AppError(
      403,
      'REF_NUMBER_EXPIRED',
      `この整理番号は有効期限（${refRow.expires_at || '不明'}）が切れています。`,
      detailMeta
    );
  }

  if (refRow.status === 'exhausted' || remainingNights <= 0) {
    throw new AppError(
      403,
      'REF_NUMBER_EXHAUSTED',
      `この整理番号は助成上限泊数（${maxNights}泊）をすべて利用済みです。`,
      detailMeta
    );
  }

  return {
    ...refRow,
    used_nights: usedNights,
    remaining_nights: remainingNights,
  };
}

async function verifyRefNumber(refNumber) {
  const info = await loadActiveRef(refNumber);
  return {
    ref_number: info.ref_number,
    municipality_code: info.municipality_code,
    municipality_name: info.municipality_name,
    fiscal_year: info.fiscal_year,
    max_nights: info.max_nights,
    used_nights: info.used_nights,
    remaining_nights: info.remaining_nights,
    status: info.status,
    expires_at: info.expires_at,
  };
}

async function getWideAreaAvailability({ refNumber, from, to }) {
  const refInfo = await loadActiveRef(refNumber);

  const fromDate = from || todayDateString();
  const toDate = to || addDays(fromDate, 13);

  if (!isValidDateString(fromDate) || !isValidDateString(toDate)) {
    throw new AppError(400, 'INVALID_DATE_RANGE', '日付は YYYY-MM-DD 形式で指定してください。');
  }
  if (fromDate > toDate) {
    throw new AppError(400, 'INVALID_DATE_RANGE', 'from は to 以前の日付を指定してください。');
  }

  const facilities = await db.all(publicQueries.FIND_CONTRACTED_FACILITIES, [
    refInfo.municipality_code,
  ]);
  const slots = await db.all(publicQueries.FIND_SLOTS_FOR_FACILITIES_AND_RANGE, [
    refInfo.municipality_code,
    fromDate,
    toDate,
  ]);

  const slotsByFacility = new Map();
  for (const s of slots) {
    if (!slotsByFacility.has(s.facility_id)) {
      slotsByFacility.set(s.facility_id, []);
    }
    const remaining = Math.max(0, Number(s.remaining_slots));
    slotsByFacility.get(s.facility_id).push({
      slot_date: s.slot_date,
      total_slots: s.total_slots,
      reserved_slots: s.reserved_slots,
      remaining_slots: remaining,
      mark: getAvailabilityMark(remaining),
    });
  }

  return {
    ref_number: refInfo.ref_number,
    municipality_code: refInfo.municipality_code,
    municipality_name: refInfo.municipality_name,
    remaining_nights: refInfo.remaining_nights,
    from: fromDate,
    to: toDate,
    facilities: facilities.map((f) => ({
      facility_id: f.id,
      facility_code: f.facility_code,
      name: f.name,
      area_label: f.area_label,
      slots: slotsByFacility.get(f.id) || [],
    })),
  };
}

function generateReservationCode(checkinDate) {
  const compactDate = checkinDate.replace(/-/g, '');
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `RSV-${compactDate}-${suffix}`;
}

async function createProvisionalReservation({
  refNumber,
  facilityId,
  checkinDate,
  nights,
  careType = 'standard',
  confirmEmail = null,
}) {
  validateRefFormat(refNumber);

  const parsedFacilityId = Number(facilityId);
  const parsedNights = Number(nights);
  const trimmedConfirmEmail = confirmEmail ? String(confirmEmail).trim() : null;

  if (trimmedConfirmEmail) {
    if (
      trimmedConfirmEmail.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedConfirmEmail)
    ) {
      throw new AppError(
        400,
        'INVALID_CONFIRM_EMAIL',
        '確認メール送信先のメールアドレス形式が不正です。'
      );
    }
  }

  if (!Number.isInteger(parsedFacilityId) || parsedFacilityId <= 0) {
    throw new AppError(400, 'INVALID_FACILITY_ID', '施設IDが不正です。');
  }
  if (!isValidDateString(checkinDate)) {
    throw new AppError(400, 'INVALID_CHECKIN_DATE', 'チェックイン日は YYYY-MM-DD 形式で指定してください。');
  }
  if (!Number.isInteger(parsedNights) || parsedNights < 1 || parsedNights > 14) {
    throw new AppError(400, 'INVALID_NIGHTS', '宿泊数は1以上14以下の整数で指定してください。');
  }
  if (!ALLOWED_CARE_TYPES.has(careType)) {
    throw new AppError(
      400,
      'INVALID_CARE_TYPE',
      'care_type は standard / breastfeeding_support / rest_focus のいずれかを指定してください。'
    );
  }

  const stayDates = expandStayDates(checkinDate, parsedNights);
  const nowIso = new Date().toISOString();

  const createdReservation = await db.withImmediateTransaction(async (tx) => {
    // 1. 整理番号の有効性・残泊数検証
    const refInfo = await loadActiveRef(refNumber, tx);
    if (parsedNights > refInfo.remaining_nights) {
      throw new AppError(
        400,
        'MAX_NIGHTS_EXCEEDED',
        `希望泊数（${parsedNights}泊）が残利用泊数（${refInfo.remaining_nights}泊／上限${refInfo.max_nights}泊）を超過しています。`,
        {
          requested_nights: parsedNights,
          remaining_nights: refInfo.remaining_nights,
          used_nights: refInfo.used_nights,
          max_nights: refInfo.max_nights,
        }
      );
    }

    // 2. 契約施設および契約期間チェック
    const contract = await tx.get(publicQueries.FIND_ACTIVE_CONTRACT, [
      refInfo.municipality_code,
      parsedFacilityId,
    ]);
    if (!contract) {
      throw new AppError(
        403,
        'CONTRACT_NOT_ACTIVE',
        'この施設はお住まいの自治体の契約対象外です。'
      );
    }
    if (
      (contract.contract_start_date && stayDates[0] < contract.contract_start_date) ||
      (contract.contract_end_date && stayDates[stayDates.length - 1] > contract.contract_end_date)
    ) {
      throw new AppError(
        403,
        'CONTRACT_PERIOD_OUT_OF_RANGE',
        '希望日程が自治体の施設契約期間外です。'
      );
    }

    // 3. 連泊対象全日の残枠チェック（1日でも残枠不足なら409 Conflict）
    const unavailableDates = [];
    for (const stayDate of stayDates) {
      const slot = await tx.get(publicQueries.FIND_SLOT_FOR_UPDATE, [parsedFacilityId, stayDate]);
      if (!slot || slot.total_slots - slot.reserved_slots < 1) {
        unavailableDates.push(stayDate);
      }
    }

    if (unavailableDates.length > 0) {
      throw new AppError(
        409,
        'INSUFFICIENT_SLOTS',
        '指定された日程に空き枠がありません（満床または他の方の予約が先に確定しました）。',
        { unavailable_dates: unavailableDates }
      );
    }

    // 4. 全宿泊日の reserved_slots を +1 加算
    for (const stayDate of stayDates) {
      const updated = await tx.run(publicQueries.INCREMENT_SLOT_RESERVED, [
        nowIso,
        parsedFacilityId,
        stayDate,
      ]);
      if (updated.changes !== 1) {
        throw new AppError(
          409,
          'INSUFFICIENT_SLOTS',
          '同時予約の競合により残枠を確保できませんでした。再度お試しください。'
        );
      }
    }

    // 5. 仮予約レコードおよび予約日紐付けを登録（ゼロPII）
    const reservationCode = generateReservationCode(checkinDate);
    const inserted = await tx.run(publicQueries.INSERT_RESERVATION, [
      reservationCode,
      refInfo.ref_number,
      refInfo.municipality_code,
      parsedFacilityId,
      checkinDate,
      parsedNights,
      careType,
      nowIso,
      nowIso,
    ]);

    for (const stayDate of stayDates) {
      await tx.run(publicQueries.INSERT_RESERVATION_DATE, [
        inserted.lastID,
        parsedFacilityId,
        stayDate,
      ]);
    }

    // 5-2. 整理番号の利用済泊数をトランザクション内で加算（上限到達時は exhausted へ自動遷移）
    const usedUpdated = await tx.run(ticketQueries.INCREMENT_USED_NIGHTS, [
      parsedNights,
      parsedNights,
      nowIso,
      refInfo.ref_number,
      parsedNights,
    ]);
    if (usedUpdated.changes !== 1) {
      throw new AppError(
        400,
        'MAX_NIGHTS_EXCEEDED',
        '整理番号の残利用泊数が不足しているため予約できません。'
      );
    }

    // 6. 監査ログ記録
    await recordAuditLog(
      {
        actorType: 'public_ref',
        actorId: refInfo.ref_number,
        action: 'CREATE_RESERVATION',
        targetType: 'reservation',
        targetId: reservationCode,
      },
      tx
    );

    return {
      id: inserted.lastID,
      reservation_code: reservationCode,
      ref_number: refInfo.ref_number,
      municipality_code: refInfo.municipality_code,
      facility_id: parsedFacilityId,
      facility_name: contract.facility_name,
      checkin_date: checkinDate,
      nights: parsedNights,
      stay_dates: stayDates,
      status: 'provisional',
      care_type: careType,
      created_at: nowIso,
    };
  });

  // DBコミット成功後に関係自治体・予約対象病院（および任意で確認メール送信先）へゼロPII通知
  // ※ confirmEmail は送信処理のみに使用し、DB・レスポンス・ログへは一切保存・出力しない
  try {
    await notifyOnProvisionalReservation(createdReservation, {
      applicantEmail: trimmedConfirmEmail,
    });
  } catch (_notifyErr) {
    // notificationService 内で捕捉済だが二重防御として握りつぶす
  }

  return createdReservation;
}

async function getReservationsByRef(refNumber) {
  const { refNumber: normalized } = validateRefFormat(refNumber);
  const refRow = await db.get(publicQueries.FIND_REF_NUMBER_WITH_MUNICIPALITY, [normalized]);
  if (!refRow) {
    throw new AppError(404, 'REF_NUMBER_NOT_FOUND', '指定された整理番号が見つかりません。');
  }

  const rows = await db.all(publicQueries.FIND_RESERVATIONS_BY_REF, [normalized]);
  return {
    ref_number: normalized,
    municipality_code: refRow.municipality_code,
    municipality_name: refRow.municipality_name,
    reservations: rows,
  };
}

async function cancelReservationByRef({ reservationCode, refNumber }) {
  const { refNumber: normalized } = validateRefFormat(refNumber);
  const nowIso = new Date().toISOString();

  return db.withImmediateTransaction(async (tx) => {
    const reservation = await tx.get(publicQueries.FIND_RESERVATION_BY_CODE_AND_REF, [
      reservationCode,
      normalized,
    ]);
    if (!reservation) {
      throw new AppError(
        404,
        'RESERVATION_NOT_FOUND',
        '指定された予約が見つからないか、整理番号が一致しません。'
      );
    }

    if (reservation.status !== 'provisional' && reservation.status !== 'confirmed') {
      throw new AppError(
        400,
        'INVALID_STATUS_TRANSITION',
        `現在のステータス（${reservation.status}）はキャンセルできません。`
      );
    }

    const dates = await tx.all(publicQueries.FIND_RESERVATION_DATES, [reservation.id]);
    for (const d of dates) {
      await tx.run(publicQueries.DECREMENT_SLOT_RESERVED, [nowIso, d.facility_id, d.stay_date]);
    }

    await tx.run(publicQueries.UPDATE_RESERVATION_STATUS, ['cancelled', nowIso, reservation.id]);

    // 整理番号の利用済泊数を減算し、exhausted だった場合は active へ自動復帰
    await tx.run(ticketQueries.DECREMENT_USED_NIGHTS, [
      reservation.nights,
      reservation.nights,
      reservation.nights,
      reservation.nights,
      nowIso,
      reservation.ref_number,
    ]);

    await recordAuditLog(
      {
        actorType: 'public_ref',
        actorId: normalized,
        action: 'CANCEL_RESERVATION',
        targetType: 'reservation',
        targetId: reservation.reservation_code,
      },
      tx
    );

    return {
      reservation_code: reservation.reservation_code,
      status: 'cancelled',
      released_dates: dates.map((d) => d.stay_date),
    };
  });
}

module.exports = {
  verifyRefNumber,
  getWideAreaAvailability,
  createProvisionalReservation,
  getReservationsByRef,
  cancelReservationByRef,
};
