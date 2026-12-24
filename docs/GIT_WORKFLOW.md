# Git 運用ルール（GIT_WORKFLOW.md）

## 1. ブランチ構成
- **`main`**：本番／デモ公開可能な安定ブランチ（直接コミット原則禁止・PR経由でマージ）
- **`develop`**：本格開発用の統合ブランチ
- **作業ブランチ**：`develop` から分岐し、用途別に命名する
  - 機能追加：`feat/<概要>`（例：`feat/provisional-ttl-batch`）
  - 不具合修正：`fix/<概要>`（例：`fix/slot-date-validation`）
  - ドキュメント・設定：`docs/<概要>` / `chore/<概要>`

## 2. コミット・PR作成前の必須チェック
1. `git status` / `git diff --cached` で `.env`・`*.sqlite*`・`node_modules/`・鍵ファイルが含まれていないこと。
2. ゼロPII（個人情報カラム・ログ・CSVの非保有）および RBAC（他施設・他自治体 `403`）を壊していないこと。
3. フロントエンドJSは外部ファイル化し、インラインスクリプト／インラインイベントハンドラを使わないこと（Helmet CSP準拠）。
4. PR作成時は `.github/pull_request_template.md` の全必須チェック項目を確認すること。

## 3. リモート登録・初回 Push 手順
```powershell
git remote add origin <実際のREMOTE_URL>
git push -u origin main

# 本格開発用 develop ブランチ作成・Push
git checkout -b develop
git push -u origin develop
git checkout main
```
