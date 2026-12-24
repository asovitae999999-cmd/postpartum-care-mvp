# 外部デモ公開手順書（DEMO_DEPLOY.md）

本ドキュメントは、宿泊型産後ケア事業「広域空き状況照会・Web仮予約システム（デモ／MVP）」を、事務局担当者へインターネット経由で安全にデモ公開するための手順とチェックリストをまとめたものです。

---

## 1. ローカル起動・事前確認コマンド

プロジェクトルート（`postpartum-care-mvp/`）で以下を実行します。

```powershell
# 1. 依存パッケージ確認（未インストール時）
npm install

# 2. DB初期化・デモシード投入（冪等・再実行可能）
npm run db:init
npm run db:seed

# 3. サーバー起動
npm start
```

起動後、別ターミナルまたはブラウザで以下を確認します。

```powershell
# ヘルスチェック確認（{"status":"ok","zero_pii":true,...} が返ること）
Invoke-RestMethod http://localhost:3000/api/health
```

ブラウザ確認URL：
- 利用者向け：`http://localhost:3000/`
- 病院管理画面：`http://localhost:3000/hospital.html`
- 自治体管理画面：`http://localhost:3000/municipality.html`

---

## 2. 外部公開前の `.env` 安全設定

外部公開を行う際は、必ず `.env` を以下の通り設定してください（`.env` は `.gitignore` 対象のためGit管理されません）。

```env
PORT=3000
NODE_ENV=production
TRUST_PROXY=1
DB_CLIENT=sqlite
SQLITE_DB_PATH=./backend/data/postpartum_care.sqlite

# 必ず32文字以上のランダム文字列を生成して設定すること（デフォルト値のままでは production 起動が拒否されます）
JWT_SECRET=<以下のコマンドで生成した64文字のランダム文字列>
JWT_EXPIRES_IN=8h

# 公開URLのオリジンのみに限定（末尾スラッシュなし）
CORS_ORIGIN=https://<公開ドメイン>

# レート制限（公開API：1分60回 / ログインAPI：15分20回）
PUBLIC_RATE_LIMIT_WINDOW_MS=60000
PUBLIC_RATE_LIMIT_MAX=60
AUTH_RATE_LIMIT_WINDOW_MS=900000
AUTH_RATE_LIMIT_MAX=20
```

### `JWT_SECRET` の安全な生成コマンド
```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### セキュリティ設定のポイント
- **`NODE_ENV=production`**：
  - 500エラー時の内部メッセージ・スタックトレースをクライアントへ返却しません。
  - `JWT_SECRET` が未設定・デフォルト値・32文字未満の場合、起動時にエラーを出して安全に停止します。
- **`TRUST_PROXY=1`**：
  - Cloudflare Tunnel / ngrok / PaaS のリバースプロキシ経由で公開する際、クライアントの実IP単位でレート制限が正しく動作するために必要です。
- **`CORS_ORIGIN`**：
  - 本アプリは Express からフロントエンドとAPIを同一オリジン配信しているため、公開URLのみを指定すれば正常動作します。

---

## 3. DB初期化・シード再投入の安全な運用手順

### パターンA：通常の初期化・不足データ補完（安全・非破壊）
`npm run db:init` および `npm run db:seed` は `IF NOT EXISTS` / `ON CONFLICT DO NOTHING` で実装されており、**既存の予約データやアカウントを削除せずに安全に再実行できます**。

```powershell
npm run db:init
npm run db:seed
```

### パターンB：デモ状態を完全に初期リセットしたい場合（破壊的操作・要注意）
> **【重要・誤削除防止の注意】**
> - デモ公開中や、事務局の操作テスト実施中に SQLite ファイルを削除しないでください。
> - 初期化前に必ずバックアップを取得し、サーバーを停止した状態で実施してください。

```powershell
# 1. サーバーを停止（Ctrl + C）
# 2. 念のためバックアップを作成
Copy-Item .\backend\data\postpartum_care.sqlite ".\backend\data\backup_$(Get-Date -Format 'yyyyMMdd_HHmmss').sqlite"

# 3. 既存SQLiteファイル（WAL/SHM含む）を削除して再投入
Remove-Item -Force .\backend\data\postpartum_care.sqlite*
npm run db:seed
```

---

## 4. 事務局共有用のHTTPS公開方法（選択肢）

デモの期間・目的に応じて以下のいずれかを選択してください。

### 選択肢A：Cloudflare Tunnel（短期デモ・最も手軽／推奨）
- **特徴**：無料・アカウントなしでも一時HTTPS URL（`https://*.trycloudflare.com`）を発行可能。ローカルPCのポート開放不要。
- **想定用途**：30分〜数時間のオンライン説明会・事務局ヒアリング。
- **コマンド例**（別途 `cloudflared` をインストールした上で実行）：
  ```powershell
  cloudflared tunnel --url http://localhost:3000
  ```
- **注意点**：
  - 発行された `https://xxxx.trycloudflare.com` を `.env` の `CORS_ORIGIN` に設定（または一時デモ終了後に即停止）してください。
  - デモ終了後は必ず `Ctrl + C` でトンネルを停止してください。

### 選択肢B：ngrok（短期デモ・Basic認証保護を付けたい場合）
- **特徴**：一時HTTPS URLを発行でき、有料/無料プランの範囲でアクセス保護（Basic認証等）を前段に付与可能。
- **コマンド例**：
  ```powershell
  ngrok http 3000
  ```
- **注意点**：
  - 無料プランでは初回アクセス時に ngrok の警告画面が表示されます。事務局へ事前に共有しておくとスムーズです。
  - デモ終了後は必ず停止してください。

### 選択肢C：クラウドVM / PaaS（数日〜数週間の継続検証向け）
- **対象例**：Render / Railway / Fly.io / AWS Lightsail / Azure VM / GCE など。
- **SQLite 永続化の重要な注意点**：
  1. **永続ディスク（Persistent Volume）必須**：一般的なPaaSのコンテナファイルシステムは再デプロイ・再起動時に初期化されます。`SQLITE_DB_PATH` を必ず永続ボリューム上のパス（例：`/data/postpartum_care.sqlite`）へ指定してください。
  2. **シングルインスタンス構成**：SQLite は単一ファイルロック方式のため、水平スケール（複数コンテナ同時起動）には対応しません。必ずインスタンス数を `1` に固定してください。
  3. **本格運用への移行**：複数自治体での本番運用・冗長化を行うフェーズでは、分離済みの SQL 定義（`backend/src/db/migrations/`・`queries/`）を PostgreSQL へ移行してください。

---

## 5. 公開前・終了後 必須チェックリスト

### 公開前チェック
- [ ] `.env` の `NODE_ENV=production`、`TRUST_PROXY=1` が設定されている。
- [ ] `JWT_SECRET` が32文字以上のランダム値に変更されている（デフォルト値ではない）。
- [ ] `CORS_ORIGIN` が公開予定URL（または限定オリジン）に設定されている。
- [ ] DBに入っているデータは**ダミーデータのみ**で、実在の個人情報が一切含まれていない。
- [ ] 全画面上部に「デモ環境（ダミーデータ／個人情報入力禁止）」バナーが表示されている。
- [ ] 事務局へ共有する `docs/SECRETARIAT_GUIDE.md` に公開URLを追記し、個人情報入力禁止を明記した。

### デモ終了後チェック
- [ ] 短期公開ツール（Cloudflare Tunnel / ngrok 等）および Node.js サーバーを停止した。
- [ ] VM/PaaS利用時は、検証完了後にサービス停止またはアクセス制限を実施した。
- [ ] 管理画面でテストログインしたブラウザから**ログアウト**を実行し、トークン（`sessionStorage`）を破棄した。
- [ ] テスト中に作成したダミー予約・ダウンロードしたCSVを必要に応じて整理・削除した。
