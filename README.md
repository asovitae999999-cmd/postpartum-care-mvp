# 宿泊型産後ケア事業 広域空き状況照会・Web仮予約システム（デモ／MVP）

## 1. 概要

本プロジェクトは、複数自治体・複数医療機関（病院・助産院）にまたがる**宿泊型産後ケア事業**において、利用者が「広域の空き状況照会」と「Web仮予約」をスムーズに行い、病院・自治体がそれぞれの権限範囲内で空き枠管理・契約管理・利用実績把握を行うためのデモ／MVPシステムです。

---

## 2. 最重要の業務・セキュリティ要件

### 2.1 個人情報の非保有（ゼロPII設計）
- 本システムのデータベースには、利用者の**氏名・住所・電話番号・メールアドレス・生年月日・健康情報・母子情報などの個人情報（PII）を一切保存しません**（カラム自体を作成しません）。
- 利用者との実務連絡や本人確認・アセスメントは、自治体がオフライン／既存庁内システムで管理する「整理番号と個人情報の対応表」および病院での通常手続きにて行います。

### 2.2 整理番号方式
- 利用者は自治体から事前交付された**整理番号**のみを入力して、契約施設の広域空き照会およびWeb仮予約を行います。
- 整理番号フォーマット：`MMMMM-YYYY-NNNN`（例：`43447-2026-0001`）
  - 先頭5桁（`MMMMM`）：自治体コード（全国地方公共団体コードの上5桁）
  - 中央4桁（`YYYY`）：対象年度
  - 末尾4桁（`NNNN`）：自治体内の連番
- 空き照会時は、整理番号の先頭5桁から自治体を特定し、**その自治体が契約している受入施設のみ**の空き状況を広域表示します。

### 2.3 専用IDによる権限分離（RBAC）
- 管理アカウントは `bcryptjs` によるパスワードハッシュ化で認証し、APIリクエスト時は JWT（`Authorization: Bearer <token>`）のペイロード（`role`, `facilityId`, `municipalityCode`）とURL／クエリパラメータを照合します。
- 認可ルール（**不一致時は一律 `403 Forbidden`**）：
  - **病院ID（`role: "hospital"`）**
    - 自施設（`token.facilityId === :facilityId`）の空き枠更新、および自施設宛ての仮予約一覧の閲覧・ステータス更新のみ許可。
    - 他施設のデータへの参照・更新要求はすべて `403 Forbidden`。
  - **自治体ID（`role: "municipality"`）**
    - 自自治体（`token.municipalityCode === :municipalityCode`）の契約施設設定、整理番号管理、および自自治体が発行した整理番号の予約・利用実績のみ閲覧・操作を許可。
    - 他自治体のデータへの参照・更新要求はすべて `403 Forbidden`。

### 2.4 仮予約の排他制御（ダブルブッキング防止）
- 同じ施設・同じ日付に対して同時に仮予約リクエストが到達した場合でもダブルブッキングが発生しないよう、**DBトランザクション内で残枠チェックと枠確保をアトミックに実行**します。
- SQLite（デモ／MVP）：`BEGIN IMMEDIATE` トランザクションで書き込みロックを取得し、対象全宿泊日の `total_slots - reserved_slots >= 1` を検証した上で `reserved_slots` の加算と予約レコード登録を一括コミットします。
- 将来の PostgreSQL 移行時：`SELECT ... FROM availability_slots WHERE ... FOR UPDATE` による行ロックに差し替えられるよう、SQLクエリとDBアクセス層を分離します。

---

## 3. 技術構成

| レイヤー | 採用技術 | 選定理由・方針 |
| :--- | :--- | :--- |
| バックエンド / API | Node.js + Express | 軽量でAPI設計が明快。静的ファイル配信も兼用可能 |
| データベース | SQLite（`sqlite3`） | ローカル開発・デモ検証が容易（N-APIプリビルド対応で環境依存が少ない）。将来 PostgreSQL へ移行しやすいよう SQL（DDL / クエリ）を独立ファイルに分離 |
| 認証・認可 | `bcryptjs` + `jsonwebtoken` | ID/パスワードの安全なハッシュ化とステートレスなRBACチェック |
| セキュリティ補助 | `helmet`, `cors`, `dotenv` | HTTPセキュリティヘッダ付与、CORS制御、環境変数分離 |
| フロントエンド | HTML / CSS / Vanilla JS | ビルドツール不要で保守しやすく、デモ検証・自治体環境での確認が容易 |

---

## 4. プロジェクトフォルダ構成

```text
postpartum-care-mvp/
├── README.md                           # 本ドキュメント（要件・設計書）
├── package.json                        # 依存パッケージ・実行スクリプト
├── .env.example                        # 環境変数テンプレート
├── .gitignore                          # Git除外設定
├── backend/
│   ├── data/                           # SQLite DBファイル格納先（Git管理外）
│   └── src/
│       ├── server.js                   # (実装予定) HTTPサーバ起動エントリポイント
│       ├── app.js                      # (実装予定) Expressアプリ設定・ミドルウェア登録
│       ├── config/                     # (実装予定) 環境変数・定数定義
│       ├── db/
│       │   ├── migrations/             # (実装予定) DDL SQL（テーブル作成）
│       │   ├── seeds/                  # (実装予定) デモ用初期データ投入
│       │   └── queries/                # (実装予定) 機能別SQLクエリ分離（PostgreSQL移行配慮）
│       ├── middleware/                 # (実装予定) JWT認証・RBACチェック・エラーハンドラ
│       ├── routes/                     # (実装予定) APIルーティング定義
│       ├── controllers/                # (実装予定) リクエスト検証・レスポンス整形
│       └── services/                   # (実装予定) ビジネスロジック・排他制御トランザクション
├── frontend/
│   ├── index.html                      # (実装予定) 利用者向け：整理番号入力・広域空き照会・Web仮予約
│   ├── login.html                      # (実装予定) 病院・自治体 共通ログイン画面
│   ├── hospital.html                   # (実装予定) 病院向け：自施設空き枠更新・仮予約一覧
│   ├── municipality.html               # (実装予定) 自治体向け：契約施設設定・予約/利用実績一覧
│   ├── css/                            # (実装予定) スタイルシート
│   └── js/                             # (実装予定) APIクライアント・画面別Vanilla JS
└── docs/                               # 追加設計資料（ER図・シーケンス図等）
```

---

## 5. DBテーブル定義（ゼロPIIスキーマ）

> **ゼロPII原則**：すべてのテーブルにおいて、利用者の氏名・住所・電話番号・メールアドレス・生年月日・健康情報カラムは一切定義しません。

### 5.1 `municipalities`（自治体マスタ）
| カラム名 | 型 | 制約 | 説明 |
| :--- | :--- | :--- | :--- |
| `code` | TEXT | PRIMARY KEY | 5桁自治体コード（例：`43447`） |
| `name` | TEXT | NOT NULL | 自治体名（例：`あさぎり町` 等デモ名） |
| `created_at` | TEXT | NOT NULL | 作成日時（ISO 8601） |

### 5.2 `facilities`（受入施設マスタ：病院・助産院）
| カラム名 | 型 | 制約 | 説明 |
| :--- | :--- | :--- | :--- |
| `id` | INTEGER | PRIMARY KEY AUTOINCREMENT | 施設ID |
| `facility_code` | TEXT | NOT NULL, UNIQUE | 施設識別コード（例：`HOSP-001`） |
| `name` | TEXT | NOT NULL | 施設名 |
| `municipality_code` | TEXT | NOT NULL, FK(`municipalities.code`) | 施設所在地の自治体コード |
| `area_label` | TEXT | NOT NULL | 広域表示用エリア名（例：`県南エリア`） |
| `default_capacity` | INTEGER | NOT NULL DEFAULT 1 | 標準受入可能枠数 |
| `is_active` | INTEGER | NOT NULL DEFAULT 1 | 有効フラグ（`1`:有効 / `0`:停止） |
| `created_at` | TEXT | NOT NULL | 作成日時 |
| `updated_at` | TEXT | NOT NULL | 更新日時 |

### 5.3 `municipality_facility_contracts`（自治体×契約施設設定）
| カラム名 | 型 | 制約 | 説明 |
| :--- | :--- | :--- | :--- |
| `id` | INTEGER | PRIMARY KEY AUTOINCREMENT | 契約ID |
| `municipality_code` | TEXT | NOT NULL, FK(`municipalities.code`) | 契約元の自治体コード |
| `facility_id` | INTEGER | NOT NULL, FK(`facilities.id`) | 契約先の施設ID |
| `is_active` | INTEGER | NOT NULL DEFAULT 1 | 契約有効フラグ（`1`:契約中 / `0`:停止） |
| `contract_start_date` | TEXT | NULL | 契約開始日（`YYYY-MM-DD`） |
| `contract_end_date` | TEXT | NULL | 契約終了日（`YYYY-MM-DD`） |
| `created_at` | TEXT | NOT NULL | 作成日時 |
| `updated_at` | TEXT | NOT NULL | 更新日時 |
| **複合制約** | - | UNIQUE(`municipality_code`, `facility_id`) | 自治体と施設の組み合わせを一意化 |

### 5.4 `users`（管理アカウント：病院ID・自治体ID）
※利用者用アカウントは作成しません。

| カラム名 | 型 | 制約 | 説明 |
| :--- | :--- | :--- | :--- |
| `id` | INTEGER | PRIMARY KEY AUTOINCREMENT | アカウントID |
| `login_id` | TEXT | NOT NULL, UNIQUE | ログインID（例：`hosp_001`, `muni_43447`） |
| `password_hash` | TEXT | NOT NULL | bcryptハッシュ化パスワード |
| `role` | TEXT | NOT NULL, CHECK(`role IN ('hospital', 'municipality')`) | ロール区分 |
| `facility_id` | INTEGER | NULL, FK(`facilities.id`) | 所属施設ID（`hospital`時のみ必須） |
| `municipality_code` | TEXT | NULL, FK(`municipalities.code`) | 所属自治体コード（`municipality`時のみ必須） |
| `is_active` | INTEGER | NOT NULL DEFAULT 1 | 有効フラグ |
| `created_at` | TEXT | NOT NULL | 作成日時 |
| `updated_at` | TEXT | NOT NULL | 更新日時 |
| **整合性制約** | - | CHECK | `hospital`は`facility_id`のみ、`municipality`は`municipality_code`のみ設定 |

### 5.5 `reference_numbers`（整理番号マスタ）
| カラム名 | 型 | 制約 | 説明 |
| :--- | :--- | :--- | :--- |
| `ref_number` | TEXT | PRIMARY KEY | 整理番号（例：`43447-2026-0001`） |
| `municipality_code` | TEXT | NOT NULL, FK(`municipalities.code`) | 発行自治体コード（整理番号の先頭5桁と一致） |
| `fiscal_year` | INTEGER | NOT NULL | 発行年度（例：`2026`） |
| `max_nights` | INTEGER | NOT NULL DEFAULT 7 | 助成対象の上限泊数 |
| `status` | TEXT | NOT NULL, CHECK(`status IN ('active', 'suspended', 'expired')`) | 有効状態 |
| `issued_at` | TEXT | NOT NULL | 発行日時 |
| `expires_at` | TEXT | NULL | 有効期限（`YYYY-MM-DD`） |

### 5.6 `availability_slots`（施設別・日付別 空き枠）
| カラム名 | 型 | 制約 | 説明 |
| :--- | :--- | :--- | :--- |
| `id` | INTEGER | PRIMARY KEY AUTOINCREMENT | 枠ID |
| `facility_id` | INTEGER | NOT NULL, FK(`facilities.id`) | 施設ID |
| `slot_date` | TEXT | NOT NULL | 対象宿泊日（`YYYY-MM-DD`） |
| `total_slots` | INTEGER | NOT NULL DEFAULT 0, CHECK(`total_slots >= 0`) | 施設が公開する受入枠数 |
| `reserved_slots` | INTEGER | NOT NULL DEFAULT 0, CHECK(`reserved_slots >= 0`) | 現在の予約済枠数（仮予約＋確定） |
| `updated_by_user_id` | INTEGER | NULL, FK(`users.id`) | 最終更新者ID |
| `updated_at` | TEXT | NOT NULL | 最終更新日時 |
| **複合・整合性制約** | - | UNIQUE(`facility_id`, `slot_date`), CHECK(`reserved_slots <= total_slots`) | 施設×日付の一意性および残枠マイナス防止 |

### 5.7 `reservations`（仮予約・利用実績）
| カラム名 | 型 | 制約 | 説明 |
| :--- | :--- | :--- | :--- |
| `id` | INTEGER | PRIMARY KEY AUTOINCREMENT | 予約ID |
| `reservation_code` | TEXT | NOT NULL, UNIQUE | 予約管理番号（例：`RSV-20260501-0001`） |
| `ref_number` | TEXT | NOT NULL, FK(`reference_numbers.ref_number`) | 利用者の整理番号 |
| `municipality_code` | TEXT | NOT NULL, FK(`municipalities.code`) | 発行自治体コード（RBAC・集計用） |
| `facility_id` | INTEGER | NOT NULL, FK(`facilities.id`) | 予約先施設ID |
| `checkin_date` | TEXT | NOT NULL | チェックイン日（`YYYY-MM-DD`） |
| `nights` | INTEGER | NOT NULL, CHECK(`nights >= 1`) | 宿泊数 |
| `status` | TEXT | NOT NULL, CHECK(`status IN ('provisional', 'confirmed', 'completed', 'cancelled', 'rejected')`) | 予約ステータス |
| `care_type` | TEXT | NOT NULL DEFAULT 'standard' | ケア区分（定型コードのみ。自由記述PIIは保存しない） |
| `created_at` | TEXT | NOT NULL | 仮予約日時 |
| `updated_at` | TEXT | NOT NULL | 更新日時 |

### 5.8 `reservation_dates`（予約×宿泊日 紐付け）
連泊予約（例：2泊3日）における日別の枠確保・キャンセル時の枠戻しを厳密に管理するためのテーブルです。

| カラム名 | 型 | 制約 | 説明 |
| :--- | :--- | :--- | :--- |
| `reservation_id` | INTEGER | NOT NULL, FK(`reservations.id`) ON DELETE CASCADE | 予約ID |
| `facility_id` | INTEGER | NOT NULL, FK(`facilities.id`) | 施設ID |
| `stay_date` | TEXT | NOT NULL | 宿泊日（`YYYY-MM-DD`） |
| **複合制約** | - | PRIMARY KEY(`reservation_id`, `stay_date`) | 1予約内の日付重複防止 |

### 5.9 `audit_logs`（監査ログ ※ゼロPII）
| カラム名 | 型 | 制約 | 説明 |
| :--- | :--- | :--- | :--- |
| `id` | INTEGER | PRIMARY KEY AUTOINCREMENT | ログID |
| `actor_type` | TEXT | NOT NULL, CHECK(`actor_type IN ('public_ref', 'hospital', 'municipality')`) | 操作主体区分 |
| `actor_id` | TEXT | NOT NULL | 管理ユーザーIDまたは整理番号 |
| `action` | TEXT | NOT NULL | 操作種別（例：`CREATE_RESERVATION`, `UPDATE_SLOTS`） |
| `target_type` | TEXT | NOT NULL | 対象リソース種別 |
| `target_id` | TEXT | NOT NULL | 対象リソースID |
| `created_at` | TEXT | NOT NULL | 実行日時 |

---

## 6. API一覧

### 6.1 認証 API（共通）
| メソッド | エンドポイント | 必要権限 | 概要 |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/login` | なし | `login_id` / `password` を検証し、JWT とユーザー属性（`role`, `facilityId` または `municipalityCode`）を返却 |
| `POST` | `/api/auth/logout` | 認証済 | クライアント側トークン破棄の応答（監査ログ記録） |
| `GET` | `/api/auth/me` | 認証済 | 現在のログインアカウント情報を返却 |

### 6.2 利用者向け API（整理番号ベース・ログイン不要）
| メソッド | エンドポイント | 必要権限 | 概要 |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/public/verify-ref` | 整理番号 | 整理番号の形式・有効状態・残利用可能泊数・対象自治体名を返却 |
| `GET` | `/api/public/availability` | 整理番号 | Query: `ref_number`, `from`, `to`。対象自治体の契約施設に絞り込み、日別の空き枠（残枠数）を広域返却 |
| `POST` | `/api/public/reservations` | 整理番号 | Body: `ref_number`, `facility_id`, `checkin_date`, `nights`, `care_type`。契約チェック＋トランザクション排他制御で仮予約作成（残枠不足時は `409 Conflict`） |
| `GET` | `/api/public/reservations` | 整理番号 | Query: `ref_number`。当該整理番号に紐づく予約一覧を取得 |
| `PATCH` | `/api/public/reservations/:reservationCode/cancel` | 整理番号 | Body: `ref_number`。整理番号一致確認の上で仮予約をキャンセルし、対象日の `reserved_slots` を戻す |

### 6.3 病院・助産院向け API（`role: "hospital"` 専用）
> **RBAC検証**：すべてのエンドポイントで `req.user.role === 'hospital'` かつ `req.user.facilityId === Number(req.params.facilityId)` を強制。不一致時は **`403 Forbidden`** を返却します。

| メソッド | エンドポイント | 必要権限 | 概要 |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/hospital/facilities/:facilityId/slots` | `hospital`（自施設のみ） | Query: `from`, `to`。自施設の日別受入枠・予約済枠一覧を取得 |
| `PUT` | `/api/hospital/facilities/:facilityId/slots` | `hospital`（自施設のみ） | Body: `[{ slot_date, total_slots }, ...]`。自施設の空き枠を一括／個別更新（`total_slots < reserved_slots` の場合は `400 Bad Request`） |
| `GET` | `/api/hospital/facilities/:facilityId/reservations` | `hospital`（自施設のみ） | Query: `status`, `from`, `to`。自施設宛ての仮予約・予約一覧を取得 |
| `PATCH` | `/api/hospital/facilities/:facilityId/reservations/:reservationId/status` | `hospital`（自施設のみ） | Body: `{ status }`。自施設宛て予約のステータス更新（`confirmed` / `completed` / `rejected` / `cancelled`）。`rejected` / `cancelled` 時はトランザクション内で枠を戻す |

### 6.4 自治体向け API（`role: "municipality"` 専用）
> **RBAC検証**：すべてのエンドポイントで `req.user.role === 'municipality'` かつ `req.user.municipalityCode === req.params.municipalityCode` を強制。不一致時は **`403 Forbidden`** を返却します。

| メソッド | エンドポイント | 必要権限 | 概要 |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/municipality/:municipalityCode/contracts` | `municipality`（自自治体のみ） | 全施設マスタと自自治体の契約状態一覧を取得 |
| `PUT` | `/api/municipality/:municipalityCode/contracts/:facilityId` | `municipality`（自自治体のみ） | Body: `{ is_active, contract_start_date, contract_end_date }`。契約施設の設定・更新 |
| `GET` | `/api/municipality/:municipalityCode/reference-numbers` | `municipality`（自自治体のみ） | 自自治体が発行した整理番号の一覧と利用泊数状況を取得 |
| `POST` | `/api/municipality/:municipalityCode/reference-numbers` | `municipality`（自自治体のみ） | Body: `{ fiscal_year, max_nights, expires_at }`。自自治体コード付きの整理番号を新規採番 |
| `GET` | `/api/municipality/:municipalityCode/reservations` | `municipality`（自自治体のみ） | Query: `status`, `from`, `to`, `facility_id`。自自治体が発行した整理番号の予約・利用実績一覧を取得 |
| `GET` | `/api/municipality/:municipalityCode/summary` | `municipality`（自自治体のみ） | 自自治体の施設別・月別利用実績サマリを集計返却 |

---

## 7. 仮予約の排他制御フロー（ダブルブッキング防止）

```text
POST /api/public/reservations
  │
  ├─ 1. 入力バリデーション（整理番号形式、宿泊数 >= 1、日付形式）
  ├─ 2. BEGIN IMMEDIATE（SQLite 書き込みトランザクション開始）
  │     ├─ 2-1. reference_numbers で整理番号が active・期限内か検証
  │     ├─ 2-2. municipality_facility_contracts で自治体×施設の契約が有効か検証
  │     ├─ 2-3. 既予約泊数 + 今回泊数 <= max_nights か検証
  │     ├─ 2-4. チェックイン日〜連泊対象の全日付について availability_slots を取得し、
  │     │       全日で (total_slots - reserved_slots) >= 1 を検証
  │     │       ※1日でも残枠0なら ROLLBACK → 409 Conflict を返却
  │     ├─ 2-5. 対象全日の availability_slots.reserved_slots を +1 更新
  │     ├─ 2-6. reservations および reservation_dates にレコード挿入（status = 'provisional'）
  │     └─ 2-7. audit_logs に記録
  └─ 3. COMMIT → 201 Created（予約管理番号を返却）
```

---

## 8. セットアップ・起動方法

### 前提環境
- Node.js（推奨 v20 以上）

### インストール
```bash
npm install
cp .env.example .env
```

### 今後の実装フェーズで追加予定のコマンド
```bash
npm run db:init   # DBテーブル初期化
npm run db:seed   # デモ用データ（自治体・病院・整理番号・空き枠）投入
npm run dev       # 開発サーバ起動（http://localhost:3000）
```
