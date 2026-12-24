-- =============================================================================
-- 003_ticket_lifecycle.sql
-- 整理番号ライフサイクル管理（used_nights / exhausted状態 / 発行者 / 更新日時）
--
-- PostgreSQL移行メモ:
--   PostgreSQLでは ALTER TABLE reference_numbers ADD COLUMN ... および
--   CHECK制約の更新で同等に適用可能。SQLiteでは既存データを保持しつつ再構築する。
-- =============================================================================

PRAGMA foreign_keys = OFF;

BEGIN TRANSACTION;

CREATE TABLE reference_numbers_new (
  ref_number        TEXT PRIMARY KEY,
  municipality_code TEXT NOT NULL,
  fiscal_year       INTEGER NOT NULL,
  max_nights        INTEGER NOT NULL DEFAULT 7 CHECK (max_nights >= 1),
  used_nights       INTEGER NOT NULL DEFAULT 0 CHECK (used_nights >= 0 AND used_nights <= max_nights),
  status            TEXT NOT NULL CHECK (status IN ('active', 'suspended', 'expired', 'exhausted')),
  issued_by_user_id INTEGER,
  issued_at         TEXT NOT NULL,
  expires_at        TEXT,
  updated_at        TEXT NOT NULL,
  FOREIGN KEY (municipality_code) REFERENCES municipalities (code),
  FOREIGN KEY (issued_by_user_id) REFERENCES users (id)
);

INSERT INTO reference_numbers_new (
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
)
SELECT
  rn.ref_number,
  rn.municipality_code,
  rn.fiscal_year,
  rn.max_nights,
  MIN(
    rn.max_nights,
    COALESCE(
      (SELECT SUM(r.nights)
       FROM reservations r
       WHERE r.ref_number = rn.ref_number
         AND r.status IN ('provisional', 'confirmed', 'completed')),
      0
    )
  ) AS used_nights,
  CASE
    WHEN rn.status = 'active'
      AND COALESCE(
        (SELECT SUM(r.nights)
         FROM reservations r
         WHERE r.ref_number = rn.ref_number
           AND r.status IN ('provisional', 'confirmed', 'completed')),
        0
      ) >= rn.max_nights
    THEN 'exhausted'
    ELSE rn.status
  END AS status,
  NULL AS issued_by_user_id,
  rn.issued_at,
  rn.expires_at,
  rn.issued_at AS updated_at
FROM reference_numbers rn;

DROP TABLE reference_numbers;
ALTER TABLE reference_numbers_new RENAME TO reference_numbers;

CREATE INDEX IF NOT EXISTS idx_ref_numbers_muni
  ON reference_numbers (municipality_code, status);

CREATE INDEX IF NOT EXISTS idx_ref_numbers_expires
  ON reference_numbers (expires_at, status);

COMMIT;

PRAGMA foreign_keys = ON;
