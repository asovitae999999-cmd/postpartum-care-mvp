-- =============================================================================
-- 002_system_admin_schema.sql
-- システム管理者ロール（system_admin）および自治体マスタ有効フラグ追加マイグレーション
--
-- PostgreSQL移行メモ:
--   PostgreSQLでは ALTER TABLE municipalities ADD COLUMN is_active / updated_at および
--   ALTER TABLE users / audit_logs DROP CONSTRAINT ... ADD CONSTRAINT ... で同等に適用可能。
--   SQLiteではCHECK制約変更にテーブル再構築が必要なため、既存データを保持したまま安全に再構築する。
-- =============================================================================

PRAGMA foreign_keys = OFF;

BEGIN TRANSACTION;

-- 1. municipalities に is_active / updated_at を追加
CREATE TABLE municipalities_new (
  code        TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  is_active   INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);

INSERT INTO municipalities_new (code, name, is_active, created_at, updated_at)
SELECT code, name, 1, created_at, created_at
FROM municipalities;

DROP TABLE municipalities;
ALTER TABLE municipalities_new RENAME TO municipalities;

-- 2. users の role CHECK制約に system_admin を追加
CREATE TABLE users_new (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  login_id          TEXT NOT NULL UNIQUE,
  password_hash     TEXT NOT NULL,
  role              TEXT NOT NULL CHECK (role IN ('hospital', 'municipality', 'system_admin')),
  facility_id       INTEGER,
  municipality_code TEXT,
  is_active         INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL,
  CHECK (
    (role = 'hospital' AND facility_id IS NOT NULL AND municipality_code IS NULL)
    OR
    (role = 'municipality' AND municipality_code IS NOT NULL AND facility_id IS NULL)
    OR
    (role = 'system_admin' AND facility_id IS NULL AND municipality_code IS NULL)
  ),
  FOREIGN KEY (facility_id) REFERENCES facilities (id),
  FOREIGN KEY (municipality_code) REFERENCES municipalities (code)
);

INSERT INTO users_new (id, login_id, password_hash, role, facility_id, municipality_code, is_active, created_at, updated_at)
SELECT id, login_id, password_hash, role, facility_id, municipality_code, is_active, created_at, updated_at
FROM users;

DROP TABLE users;
ALTER TABLE users_new RENAME TO users;

-- 3. audit_logs の actor_type CHECK制約に system_admin を追加
CREATE TABLE audit_logs_new (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_type  TEXT NOT NULL CHECK (actor_type IN ('public_ref', 'hospital', 'municipality', 'system_admin')),
  actor_id    TEXT NOT NULL,
  action      TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id   TEXT NOT NULL,
  created_at  TEXT NOT NULL
);

INSERT INTO audit_logs_new (id, actor_type, actor_id, action, target_type, target_id, created_at)
SELECT id, actor_type, actor_id, action, target_type, target_id, created_at
FROM audit_logs;

DROP TABLE audit_logs;
ALTER TABLE audit_logs_new RENAME TO audit_logs;

CREATE INDEX IF NOT EXISTS idx_audit_logs_created
  ON audit_logs (created_at);

CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_action
  ON audit_logs (actor_type, action, created_at);

COMMIT;

PRAGMA foreign_keys = ON;
