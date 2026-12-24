module.exports = {
  INSERT_AUDIT_LOG: `
    INSERT INTO audit_logs (actor_type, actor_id, action, target_type, target_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `,
};
