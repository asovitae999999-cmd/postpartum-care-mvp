module.exports = {
  FIND_REF_NUMBER_WITH_MUNICIPALITY: `
    SELECT
      r.ref_number,
      r.municipality_code,
      r.fiscal_year,
      r.max_nights,
      r.used_nights,
      r.status,
      r.issued_at,
      r.expires_at,
      r.updated_at,
      m.name AS municipality_name,
      m.is_active AS municipality_is_active
    FROM reference_numbers r
    JOIN municipalities m ON m.code = r.municipality_code
    WHERE r.ref_number = ?
  `,

  SUM_USED_NIGHTS_BY_REF: `
    SELECT COALESCE(SUM(nights), 0) AS used_nights
    FROM reservations
    WHERE ref_number = ?
      AND status IN ('provisional', 'confirmed', 'completed')
  `,

  FIND_CONTRACTED_FACILITIES: `
    SELECT
      f.id,
      f.facility_code,
      f.name,
      f.municipality_code,
      f.area_label,
      f.default_capacity,
      c.contract_start_date,
      c.contract_end_date
    FROM municipality_facility_contracts c
    JOIN facilities f ON f.id = c.facility_id
    WHERE c.municipality_code = ?
      AND c.is_active = 1
      AND f.is_active = 1
    ORDER BY f.id ASC
  `,

  FIND_ACTIVE_CONTRACT: `
    SELECT
      c.id,
      c.municipality_code,
      c.facility_id,
      c.is_active,
      c.contract_start_date,
      c.contract_end_date,
      f.name AS facility_name,
      f.is_active AS facility_is_active
    FROM municipality_facility_contracts c
    JOIN facilities f ON f.id = c.facility_id
    WHERE c.municipality_code = ?
      AND c.facility_id = ?
      AND c.is_active = 1
      AND f.is_active = 1
  `,

  FIND_SLOTS_FOR_FACILITIES_AND_RANGE: `
    SELECT
      s.facility_id,
      s.slot_date,
      s.total_slots,
      s.reserved_slots,
      (s.total_slots - s.reserved_slots) AS remaining_slots
    FROM availability_slots s
    JOIN municipality_facility_contracts c
      ON c.facility_id = s.facility_id
     AND c.municipality_code = ?
     AND c.is_active = 1
    JOIN facilities f
      ON f.id = s.facility_id
     AND f.is_active = 1
    WHERE s.slot_date >= ?
      AND s.slot_date <= ?
    ORDER BY s.facility_id ASC, s.slot_date ASC
  `,

  FIND_SLOT_FOR_UPDATE: `
    SELECT id, facility_id, slot_date, total_slots, reserved_slots
    FROM availability_slots
    WHERE facility_id = ? AND slot_date = ?
  `,

  INCREMENT_SLOT_RESERVED: `
    UPDATE availability_slots
    SET reserved_slots = reserved_slots + 1,
        updated_at = ?
    WHERE facility_id = ?
      AND slot_date = ?
      AND reserved_slots < total_slots
  `,

  DECREMENT_SLOT_RESERVED: `
    UPDATE availability_slots
    SET reserved_slots = CASE WHEN reserved_slots > 0 THEN reserved_slots - 1 ELSE 0 END,
        updated_at = ?
    WHERE facility_id = ?
      AND slot_date = ?
  `,

  INSERT_RESERVATION: `
    INSERT INTO reservations (
      reservation_code,
      ref_number,
      municipality_code,
      facility_id,
      checkin_date,
      nights,
      status,
      care_type,
      created_at,
      updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, 'provisional', ?, ?, ?)
  `,

  INSERT_RESERVATION_DATE: `
    INSERT INTO reservation_dates (reservation_id, facility_id, stay_date)
    VALUES (?, ?, ?)
  `,

  FIND_RESERVATIONS_BY_REF: `
    SELECT
      r.id,
      r.reservation_code,
      r.ref_number,
      r.municipality_code,
      r.facility_id,
      f.facility_code,
      f.name AS facility_name,
      f.area_label,
      r.checkin_date,
      r.nights,
      r.status,
      r.care_type,
      r.created_at,
      r.updated_at
    FROM reservations r
    JOIN facilities f ON f.id = r.facility_id
    WHERE r.ref_number = ?
    ORDER BY r.created_at DESC, r.id DESC
  `,

  FIND_RESERVATION_BY_CODE_AND_REF: `
    SELECT id, reservation_code, ref_number, municipality_code, facility_id, checkin_date, nights, status
    FROM reservations
    WHERE reservation_code = ? AND ref_number = ?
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
    WHERE id = ?
  `,
};
