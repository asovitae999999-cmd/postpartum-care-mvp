-- =============================================================================
-- 004_municipality_notify_email.sql
-- 関係自治体向け仮予約通知（ゼロPII）用：municipalities.notify_email 追加
-- =============================================================================

ALTER TABLE municipalities ADD COLUMN notify_email TEXT;
