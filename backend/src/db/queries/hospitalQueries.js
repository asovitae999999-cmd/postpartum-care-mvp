module.exports = {
  FIND_SLOTS_BY_FACILITY: `
    SELECT
      id,
      facility_id,
      slot_date,
      total_slots,
      reserved_slots,
      (total_slots - reserved_slots) AS remaining_slots,
      updated_at
    FROM availability_slots
    WHERE facility_id = ?
      AND slot_date >= ?
      AND slot_date <= ?
    ORDER BY slot_date ASC
  `,

  FIND_SINGLE_SLOT: `
    SELECT id, facility_id, slot_date, total_slots, reserved_slots
    FROM availability_slots
    WHERE facility_id = ? AND slot_date = ?
  `,

  INSERT_SLOT: `
    INSERT INTO availability_slots (
      facility_id,
      slot_date,
      total_slots,
      reserved_slots,
      updated_by_user_id,
      updated_at
    ) VALUES (?, ?, ?, 0, ?, ?)
  `,

  UPDATE_SLOT_TOTAL: `
    UPDATE availability_slots
    SET total_slots = ?,
        updated_by_user_id = ?,
        updated_at = ?
    WHERE facility_id = ? AND slot_date = ?
  `,

  FIND_RESERVATIONS_BY_FACILITY: `
    SELECT
      r.id,
      r.reservation_code,
      r.ref_number,
      r.municipality_code,
      m.name AS municipality_name,
      r.facility_id,
      r.checkin_date,
      r.nights,
      r.status,
      r.care_type,
      r.created_at,
      r.updated_at
    FROM reservations r
    JOIN municipalities m ON m.code = r.municipality_code
    WHERE r.facility_id = ?
      AND (? IS NULL OR r.status = ?)
      AND (? IS NULL OR r.checkin_date >= ?)
      AND (? IS NULL OR r.checkin_date <= ?)
    ORDER BY r.checkin_date ASC, r.id DESC
  `,

  FIND_RESERVATION_BY_ID_AND_FACILITY: `
    SELECT id, reservation_code, ref_number, municipality_code, facility_id, checkin_date, nights, status
    FROM reservations
    WHERE id = ? AND facility_id = ?
  `,

  FIND_RESERVATION_DATES: `
    SELECT facility_id, stay_date
    FROM reservation_dates
    WHERE reservation_id = ?
    ORDER BY stay_date ASC
  `,

  UPDATE_RESERVATION_STATUS: `
    UPDATE reservations
    SET status = ?, updated_at = ?
    WHERE id = ? AND facility_id = ?
  `,

  DECREMENT_SLOT_RESERVED: `
    UPDATE availability_slots
    SET reserved_slots = CASE WHEN reserved_slots > 0 THEN reserved_slots - 1 ELSE 0 END,
        updated_at = ?
    WHERE facility_id = ? AND slot_date = ?
  `,

  FIND_FACILITY_NOTIFICATION: `
    SELECT id, facility_code, name, notify_email, updated_at
    FROM facilities
    WHERE id = ?
  `,

  UPDATE_FACILITY_NOTIFY_EMAIL: `
    UPDATE facilities
    SET notify_email = ?, updated_at = ?
    WHERE id = ?
  `,
};
