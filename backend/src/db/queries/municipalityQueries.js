module.exports = {
  FIND_CONTRACTS_BY_MUNICIPALITY: `
    SELECT
      f.id AS facility_id,
      f.facility_code,
      f.name AS facility_name,
      f.municipality_code AS facility_municipality_code,
      f.area_label,
      f.default_capacity,
      f.is_active AS facility_is_active,
      COALESCE(c.is_active, 0) AS contract_is_active,
      c.contract_start_date,
      c.contract_end_date,
      c.updated_at AS contract_updated_at
    FROM facilities f
    LEFT JOIN municipality_facility_contracts c
      ON c.facility_id = f.id
     AND c.municipality_code = ?
    ORDER BY f.id ASC
  `,

  FIND_FACILITY_BY_ID: `
    SELECT id, facility_code, name, is_active
    FROM facilities
    WHERE id = ?
  `,

  UPSERT_CONTRACT: `
    INSERT INTO municipality_facility_contracts (
      municipality_code,
      facility_id,
      is_active,
      contract_start_date,
      contract_end_date,
      created_at,
      updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(municipality_code, facility_id) DO UPDATE SET
      is_active = excluded.is_active,
      contract_start_date = excluded.contract_start_date,
      contract_end_date = excluded.contract_end_date,
      updated_at = excluded.updated_at
  `,

  FIND_REFERENCE_NUMBERS_BY_MUNICIPALITY: `
    SELECT
      rn.ref_number,
      rn.municipality_code,
      rn.fiscal_year,
      rn.max_nights,
      rn.status,
      rn.issued_at,
      rn.expires_at,
      COALESCE(SUM(CASE WHEN r.status IN ('provisional', 'confirmed', 'completed') THEN r.nights ELSE 0 END), 0) AS used_nights
    FROM reference_numbers rn
    LEFT JOIN reservations r ON r.ref_number = rn.ref_number
    WHERE rn.municipality_code = ?
    GROUP BY rn.ref_number
    ORDER BY rn.fiscal_year DESC, rn.ref_number ASC
  `,

  FIND_MAX_REF_NUMBER_FOR_YEAR: `
    SELECT ref_number
    FROM reference_numbers
    WHERE municipality_code = ? AND fiscal_year = ?
    ORDER BY ref_number DESC
    LIMIT 1
  `,

  INSERT_REFERENCE_NUMBER: `
    INSERT INTO reference_numbers (
      ref_number,
      municipality_code,
      fiscal_year,
      max_nights,
      status,
      issued_at,
      expires_at
    ) VALUES (?, ?, ?, ?, 'active', ?, ?)
  `,

  FIND_RESERVATIONS_BY_MUNICIPALITY: `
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
    WHERE r.municipality_code = ?
      AND (? IS NULL OR r.status = ?)
      AND (? IS NULL OR r.checkin_date >= ?)
      AND (? IS NULL OR r.checkin_date <= ?)
      AND (? IS NULL OR r.facility_id = ?)
    ORDER BY r.checkin_date DESC, r.id DESC
  `,

  SUMMARY_BY_FACILITY: `
    SELECT
      f.id AS facility_id,
      f.facility_code,
      f.name AS facility_name,
      COUNT(r.id) AS total_reservations,
      COALESCE(SUM(CASE WHEN r.status = 'provisional' THEN 1 ELSE 0 END), 0) AS provisional_count,
      COALESCE(SUM(CASE WHEN r.status = 'confirmed' THEN 1 ELSE 0 END), 0) AS confirmed_count,
      COALESCE(SUM(CASE WHEN r.status = 'completed' THEN 1 ELSE 0 END), 0) AS completed_count,
      COALESCE(SUM(CASE WHEN r.status IN ('cancelled', 'rejected') THEN 1 ELSE 0 END), 0) AS cancelled_or_rejected_count,
      COALESCE(SUM(CASE WHEN r.status IN ('provisional', 'confirmed', 'completed') THEN r.nights ELSE 0 END), 0) AS active_or_completed_nights
    FROM reservations r
    JOIN facilities f ON f.id = r.facility_id
    WHERE r.municipality_code = ?
    GROUP BY f.id, f.facility_code, f.name
    ORDER BY f.id ASC
  `,

  SUMMARY_BY_MONTH: `
    SELECT
      SUBSTR(r.checkin_date, 1, 7) AS year_month,
      COUNT(r.id) AS total_reservations,
      COALESCE(SUM(CASE WHEN r.status IN ('provisional', 'confirmed', 'completed') THEN r.nights ELSE 0 END), 0) AS total_nights
    FROM reservations r
    WHERE r.municipality_code = ?
    GROUP BY SUBSTR(r.checkin_date, 1, 7)
    ORDER BY year_month DESC
  `,

  FIND_MUNICIPALITY_NOTIFICATION: `
    SELECT code, name, notify_email, updated_at
    FROM municipalities
    WHERE code = ?
  `,

  UPDATE_MUNICIPALITY_NOTIFY_EMAIL: `
    UPDATE municipalities
    SET notify_email = ?, updated_at = ?
    WHERE code = ?
  `,
};
