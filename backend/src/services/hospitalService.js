const db = require('../db/connection');
const hospitalQueries = require('../db/queries/hospitalQueries');
const ticketQueries = require('../db/queries/ticketQueries');
const { recordAuditLog } = require('./auditService');
const { AppError } = require('../utils/errors');
const { parseAndValidateEmailList } = require('../utils/email');
const {
  isValidDateString,
  todayDateString,
  addDays,
  getAvailabilityMark,
} = require('../utils/date');

const ALLOWED_HOSPITAL_STATUSES = new Set(['confirmed', 'completed', 'rejected', 'cancelled']);

async function getFacilitySlots({ facilityId, from, to }) {
  const fromDate = from || todayDateString();
  const toDate = to || addDays(fromDate, 13);

  if (!isValidDateString(fromDate) || !isValidDateString(toDate)) {
    throw new AppError(400, 'INVALID_DATE_RANGE', '日付は YYYY-MM-DD 形式で指定してください。');
  }

  const rows = await db.all(hospitalQueries.FIND_SLOTS_BY_FACILITY, [facilityId, fromDate, toDate]);
  return {
    facility_id: facilityId,
    from: fromDate,
    to: toDate,
    slots: rows.map((r) => ({
      ...r,
      remaining_slots: Math.max(0, Number(r.remaining_slots)),
      mark: getAvailabilityMark(Math.max(0, Number(r.remaining_slots))),
    })),
  };
}

async function upsertFacilitySlots({ facilityId, slots, userId }) {
  if (!Array.isArray(slots) || slots.length === 0) {
    throw new AppError(400, 'VALIDATION_ERROR', '更新対象の slots 配列を指定してください。');
  }

  for (const item of slots) {
    if (!item || !isValidDateString(item.slot_date)) {
      throw new AppError(400, 'INVALID_SLOT_DATE', 'slot_date は YYYY-MM-DD 形式で指定してください。');
    }
    if (!Number.isInteger(item.total_slots) || item.total_slots < 0 || item.total_slots > 50) {
      throw new AppError(400, 'INVALID_TOTAL_SLOTS', 'total_slots は0以上50以下の整数で指定してください。');
    }
  }

  const nowIso = new Date().toISOString();

  return db.withImmediateTransaction(async (tx) => {
    const updatedSlots = [];

    for (const item of slots) {
      const existing = await tx.get(hospitalQueries.FIND_SINGLE_SLOT, [facilityId, item.slot_date]);
      if (existing) {
        if (item.total_slots < existing.reserved_slots) {
          throw new AppError(
            400,
            'TOTAL_LESS_THAN_RESERVED',
            `${item.slot_date} は既に ${existing.reserved_slots} 件の予約が入っているため、枠数を ${item.total_slots} に減らせません。`
          );
        }
        await tx.run(hospitalQueries.UPDATE_SLOT_TOTAL, [
          item.total_slots,
          userId,
          nowIso,
          facilityId,
          item.slot_date,
        ]);
        updatedSlots.push({
          slot_date: item.slot_date,
          total_slots: item.total_slots,
          reserved_slots: existing.reserved_slots,
          remaining_slots: item.total_slots - existing.reserved_slots,
          mark: getAvailabilityMark(item.total_slots - existing.reserved_slots),
        });
      } else {
        await tx.run(hospitalQueries.INSERT_SLOT, [
          facilityId,
          item.slot_date,
          item.total_slots,
          userId,
          nowIso,
        ]);
        updatedSlots.push({
          slot_date: item.slot_date,
          total_slots: item.total_slots,
          reserved_slots: 0,
          remaining_slots: item.total_slots,
          mark: getAvailabilityMark(item.total_slots),
        });
      }
    }

    await recordAuditLog(
      {
        actorType: 'hospital',
        actorId: userId,
        action: 'UPDATE_SLOTS',
        targetType: 'facility',
        targetId: `${facilityId}:${updatedSlots.length}days`,
      },
      tx
    );

    return {
      facility_id: facilityId,
      updated_count: updatedSlots.length,
      slots: updatedSlots,
    };
  });
}

async function getFacilityReservations({ facilityId, status = null, from = null, to = null }) {
  if (from && !isValidDateString(from)) {
    throw new AppError(400, 'INVALID_DATE', 'from は YYYY-MM-DD 形式で指定してください。');
  }
  if (to && !isValidDateString(to)) {
    throw new AppError(400, 'INVALID_DATE', 'to は YYYY-MM-DD 形式で指定してください。');
  }

  const rows = await db.all(hospitalQueries.FIND_RESERVATIONS_BY_FACILITY, [
    facilityId,
    status,
    status,
    from,
    from,
    to,
    to,
  ]);

  return {
    facility_id: facilityId,
    reservations: rows,
  };
}

async function updateReservationStatus({ facilityId, reservationId, status, userId }) {
  const parsedReservationId = Number(reservationId);
  if (!Number.isInteger(parsedReservationId) || parsedReservationId <= 0) {
    throw new AppError(400, 'INVALID_RESERVATION_ID', '予約IDが不正です。');
  }
  if (!ALLOWED_HOSPITAL_STATUSES.has(status)) {
    throw new AppError(
      400,
      'INVALID_STATUS',
      'status は confirmed / completed / rejected / cancelled のいずれかを指定してください。'
    );
  }

  const nowIso = new Date().toISOString();

  return db.withImmediateTransaction(async (tx) => {
    const reservation = await tx.get(hospitalQueries.FIND_RESERVATION_BY_ID_AND_FACILITY, [
      parsedReservationId,
      facilityId,
    ]);
    if (!reservation) {
      throw new AppError(404, 'RESERVATION_NOT_FOUND', '自施設宛ての対象予約が見つかりません。');
    }

    const wasHoldingSlot =
      reservation.status === 'provisional' || reservation.status === 'confirmed';
    const releasesSlot = status === 'rejected' || status === 'cancelled';

    if (reservation.status === 'cancelled' || reservation.status === 'rejected') {
      throw new AppError(
        400,
        'INVALID_STATUS_TRANSITION',
        `既に終了したステータス（${reservation.status}）からは変更できません。`
      );
    }

    if (wasHoldingSlot && releasesSlot) {
      const dates = await tx.all(hospitalQueries.FIND_RESERVATION_DATES, [reservation.id]);
      for (const d of dates) {
        await tx.run(hospitalQueries.DECREMENT_SLOT_RESERVED, [nowIso, d.facility_id, d.stay_date]);
      }
      // 整理番号の利用済泊数もトランザクション内で戻す
      await tx.run(ticketQueries.DECREMENT_USED_NIGHTS, [
        reservation.nights,
        reservation.nights,
        reservation.nights,
        reservation.nights,
        nowIso,
        reservation.ref_number,
      ]);
    }

    await tx.run(hospitalQueries.UPDATE_RESERVATION_STATUS, [
      status,
      nowIso,
      reservation.id,
      facilityId,
    ]);

    await recordAuditLog(
      {
        actorType: 'hospital',
        actorId: userId,
        action: `UPDATE_RESERVATION_STATUS:${status}`,
        targetType: 'reservation',
        targetId: reservation.reservation_code,
      },
      tx
    );

    return {
      id: reservation.id,
      reservation_code: reservation.reservation_code,
      previous_status: reservation.status,
      status,
      updated_at: nowIso,
    };
  });
}

async function getNotificationSettings(facilityId) {
  const row = await db.get(hospitalQueries.FIND_FACILITY_NOTIFICATION, [facilityId]);
  if (!row) {
    throw new AppError(404, 'FACILITY_NOT_FOUND', '施設情報が見つかりません。');
  }
  return {
    facility_id: row.id,
    facility_code: row.facility_code,
    facility_name: row.name,
    notify_email: row.notify_email || '',
    updated_at: row.updated_at,
  };
}

async function updateNotificationSettings({ facilityId, notifyEmail, userId }) {
  const normalized = parseAndValidateEmailList(notifyEmail);
  const nowIso = new Date().toISOString();

  await db.withImmediateTransaction(async (tx) => {
    const existing = await tx.get(hospitalQueries.FIND_FACILITY_NOTIFICATION, [facilityId]);
    if (!existing) {
      throw new AppError(404, 'FACILITY_NOT_FOUND', '施設情報が見つかりません。');
    }
    await tx.run(hospitalQueries.UPDATE_FACILITY_NOTIFY_EMAIL, [normalized, nowIso, facilityId]);
    await recordAuditLog(
      {
        actorType: 'hospital',
        actorId: userId,
        action: 'UPDATE_FACILITY_NOTIFY_EMAIL',
        targetType: 'facility',
        targetId: String(facilityId),
      },
      tx
    );
  });

  return {
    facility_id: facilityId,
    notify_email: normalized || '',
    updated_at: nowIso,
  };
}

module.exports = {
  getFacilitySlots,
  upsertFacilitySlots,
  getFacilityReservations,
  updateReservationStatus,
  getNotificationSettings,
  updateNotificationSettings,
};
