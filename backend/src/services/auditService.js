const db = require('../db/connection');
const auditQueries = require('../db/queries/auditQueries');

/**
 * 監査ログ記録（ゼロPII：個人情報を含めずID・種別・操作名のみ記録）
 */
async function recordAuditLog({ actorType, actorId, action, targetType, targetId }, executor = db) {
  const nowIso = new Date().toISOString();
  await executor.run(auditQueries.INSERT_AUDIT_LOG, [
    actorType,
    String(actorId),
    action,
    targetType,
    String(targetId),
    nowIso,
  ]);
}

module.exports = { recordAuditLog };
