-- =============================================================================
-- 005_facility_notify_email.sql
-- 受入病院・助産院向け仮予約通知（ゼロPII）用：facilities.notify_email 追加
-- =============================================================================

ALTER TABLE facilities ADD COLUMN notify_email TEXT;
