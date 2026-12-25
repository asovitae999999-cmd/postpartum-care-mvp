module.exports = {
  // 自治体マスタ
  LIST_MUNICIPALITIES: `
    SELECT code, name, notify_email, is_active, created_at, updated_at
    FROM municipalities
    ORDER BY code ASC
  `,

  FIND_MUNICIPALITY_BY_CODE: `
    SELECT code, name, notify_email, is_active, created_at, updated_at
    FROM municipalities
    WHERE code = ?
  `,

  INSERT_MUNICIPALITY: `
    INSERT INTO municipalities (code, name, notify_email, is_active, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `,

  UPDATE_MUNICIPALITY: `
    UPDATE municipalities
    SET name = ?, notify_email = ?, is_active = ?, updated_at = ?
    WHERE code = ?
  `,

  UPDATE_MUNICIPALITY_STATUS: `
    UPDATE municipalities
    SET is_active = ?, updated_at = ?
    WHERE code = ?
  `,

  // 病院（施設）マスタ
  LIST_FACILITIES: `
    SELECT
      f.id,
      f.facility_code,
      f.name,
      f.municipality_code,
      m.name AS municipality_name,
      f.area_label,
      f.default_capacity,
      f.notify_email,
      f.is_active,
      f.created_at,
      f.updated_at
    FROM facilities f
    LEFT JOIN municipalities m ON m.code = f.municipality_code
    ORDER BY f.id ASC
  `,

  FIND_FACILITY_BY_ID: `
    SELECT
      f.id,
      f.facility_code,
      f.name,
      f.municipality_code,
      m.name AS municipality_name,
      f.area_label,
      f.default_capacity,
      f.notify_email,
      f.is_active,
      f.created_at,
      f.updated_at
    FROM facilities f
    LEFT JOIN municipalities m ON m.code = f.municipality_code
    WHERE f.id = ?
  `,

  FIND_FACILITY_BY_CODE: `
    SELECT id, facility_code
    FROM facilities
    WHERE facility_code = ?
  `,

  INSERT_FACILITY: `
    INSERT INTO facilities (
      facility_code,
      name,
      municipality_code,
      area_label,
      default_capacity,
      notify_email,
      is_active,
      created_at,
      updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `,

  UPDATE_FACILITY: `
    UPDATE facilities
    SET facility_code = ?,
        name = ?,
        municipality_code = ?,
        area_label = ?,
        default_capacity = ?,
        notify_email = ?,
        is_active = ?,
        updated_at = ?
    WHERE id = ?
  `,

  UPDATE_FACILITY_STATUS: `
    UPDATE facilities
    SET is_active = ?, updated_at = ?
    WHERE id = ?
  `,

  // スタッフアカウント管理（password_hashは絶対にSELECTしない）
  LIST_USERS: `
    SELECT
      u.id,
      u.login_id,
      u.role,
      u.facility_id,
      f.facility_code,
      f.name AS facility_name,
      u.municipality_code,
      m.name AS municipality_name,
      u.is_active,
      u.created_at,
      u.updated_at
    FROM users u
    LEFT JOIN facilities f ON f.id = u.facility_id
    LEFT JOIN municipalities m ON m.code = u.municipality_code
    ORDER BY u.id ASC
  `,

  FIND_USER_BY_ID: `
    SELECT
      u.id,
      u.login_id,
      u.role,
      u.facility_id,
      u.municipality_code,
      u.is_active,
      u.created_at,
      u.updated_at
    FROM users u
    WHERE u.id = ?
  `,

  FIND_USER_BY_LOGIN_ID: `
    SELECT id, login_id
    FROM users
    WHERE login_id = ?
  `,

  INSERT_USER: `
    INSERT INTO users (
      login_id,
      password_hash,
      role,
      facility_id,
      municipality_code,
      is_active,
      created_at,
      updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `,

  UPDATE_USER_STATUS: `
    UPDATE users
    SET is_active = ?, updated_at = ?
    WHERE id = ?
  `,

  UPDATE_USER_PASSWORD: `
    UPDATE users
    SET password_hash = ?, updated_at = ?
    WHERE id = ?
  `,

  // 監査ログ閲覧
  LIST_AUDIT_LOGS: `
    SELECT
      id,
      actor_type,
      actor_id,
      action,
      target_type,
      target_id,
      created_at
    FROM audit_logs
    WHERE (? IS NULL OR SUBSTR(created_at, 1, 10) >= ?)
      AND (? IS NULL OR SUBSTR(created_at, 1, 10) <= ?)
      AND (? IS NULL OR actor_type = ?)
      AND (? IS NULL OR action LIKE ?)
    ORDER BY id DESC
    LIMIT ?
  `,
};
