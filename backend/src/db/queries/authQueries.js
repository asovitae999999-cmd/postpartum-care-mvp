module.exports = {
  FIND_USER_BY_LOGIN_ID: `
    SELECT
      u.id,
      u.login_id,
      u.password_hash,
      u.role,
      u.facility_id,
      u.municipality_code,
      u.is_active,
      f.name AS facility_name,
      f.facility_code AS facility_code,
      m.name AS municipality_name
    FROM users u
    LEFT JOIN facilities f ON f.id = u.facility_id
    LEFT JOIN municipalities m ON m.code = u.municipality_code
    WHERE u.login_id = ?
  `,

  FIND_USER_BY_ID: `
    SELECT
      u.id,
      u.login_id,
      u.role,
      u.facility_id,
      u.municipality_code,
      u.is_active,
      f.name AS facility_name,
      f.facility_code AS facility_code,
      m.name AS municipality_name
    FROM users u
    LEFT JOIN facilities f ON f.id = u.facility_id
    LEFT JOIN municipalities m ON m.code = u.municipality_code
    WHERE u.id = ?
  `,
};
