module.exports = {
  FIND_MUNICIPALITY_BY_CODE: `
    SELECT code, name, is_active
    FROM municipalities
    WHERE code = ?
  `,

  LIST_REFERENCE_NUMBERS: `
    SELECT
      rn.ref_number,
      rn.municipality_code,
      m.name AS municipality_name,
      rn.fiscal_year,
      rn.max_nights,
      rn.used_nights,
      (rn.max_nights - rn.used_nights) AS remaining_nights,
      rn.status,
      rn.issued_by_user_id,
      u.login_id AS issued_by_login_id,
      rn.issued_at,
      rn.expires_at,
      rn.updated_at
    FROM reference_numbers rn
    JOIN municipalities m ON m.code = rn.municipality_code
    LEFT JOIN users u ON u.id = rn.issued_by_user_id
    WHERE (? IS NULL OR rn.municipality_code = ?)
      AND (? IS NULL OR rn.status = ?)
    ORDER BY rn.fiscal_year DESC, rn.ref_number ASC
  `,

  FIND_REF_NUMBER_BY_ID: `
    SELECT
      ref_number,
      municipality_code,
      fiscal_year,
      max_nights,
      used_nights,
      status,
      issued_by_user_id,
      issued_at,
      expires_at,
      updated_at
    FROM reference_numbers
    WHERE ref_number = ?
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
      used_nights,
      status,
      issued_by_user_id,
      issued_at,
      expires_at,
      updated_at
    ) VALUES (?, ?, ?, ?, 0, 'active', ?, ?, ?, ?)
  `,

  UPDATE_REFERENCE_NUMBER_LIFECYCLE: `
    UPDATE reference_numbers
    SET status = ?,
        expires_at = ?,
        max_nights = ?,
        updated_at = ?
    WHERE ref_number = ?
  `,

  INCREMENT_USED_NIGHTS: `
    UPDATE reference_numbers
    SET used_nights = used_nights + ?,
        status = CASE
          WHEN status = 'active' AND (used_nights + ?) >= max_nights THEN 'exhausted'
          ELSE status
        END,
        updated_at = ?
    WHERE ref_number = ?
      AND status = 'active'
      AND (used_nights + ?) <= max_nights
  `,

  DECREMENT_USED_NIGHTS: `
    UPDATE reference_numbers
    SET used_nights = CASE WHEN used_nights >= ? THEN used_nights - ? ELSE 0 END,
        status = CASE
          WHEN status = 'exhausted' AND (CASE WHEN used_nights >= ? THEN used_nights - ? ELSE 0 END) < max_nights
          THEN 'active'
          ELSE status
        END,
        updated_at = ?
    WHERE ref_number = ?
  `,
};
