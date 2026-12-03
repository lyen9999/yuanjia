# Yuanjia B2B／B2C 整合網站

元家企業與宅鮮配的整合網站作品集。專案以 Next.js 整合公開 B2C 商品體驗、公司級 B2B 型錄與詢價流程，以及內部管理後台與 B2B Analytics。

> 本專案由三人團隊共同開發；我是此次團體開發中的另一位分工 C 成員。此個人 fork 主要展示我在團隊中負責的範圍與參與成果，不代表完整團體版本。完整團體專案請參考[原始團體 repo](https://github.com/Cindy902121/yuanjia)。

## 專案背景

企業網站與購物網站原先分散，企業客戶查詢品項、瀏覽專屬型錄與提出需求仍仰賴人工溝通。本專案將品牌和商品內容、企業客戶型錄及詢價流程整合到單一網站，並提供管理者維護資料、查看 B2B 使用情形的後台工具。

B2B 資料以公司為單位。網站不串接 ERP，也不保存 ERP 採購或成本資料；B2C 結帳與訂單流程為展示體驗，不代表正式金流或出貨。

## 核心功能

- **B2C 商品與品牌內容**：商品瀏覽、分類、搜尋、商品詳情、購物車、展示用結帳，以及食安、品牌與媒體內容。
- **B2B 企業專區**：公司帳號登入、私有型錄、商品搜尋與篩選、詢價建立及送出。
- **Admin 管理後台**：商品、企業會員、詢價及 Analytics 管理，並依角色權限限制管理功能。
- **B2B Analytics**：白名單事件追蹤、聚合指標與漏斗、排程匯出、業務告警，以及受權限和企業數門檻限制的客戶明細。

## 系統架構

~~~mermaid
flowchart LR
  Browser[Browser] --> Next[Next.js App Router]
  Next --> B2C[B2C public pages]
  Next --> B2B[B2B company area]
  Next --> Admin[Admin console]
  Next --> API[Server-side APIs]
  API --> Auth[Supabase Auth]
  API --> DB[PostgreSQL and RLS]
  API --> Storage[Private Supabase Storage]
  Admin --> Analytics[B2B aggregated analytics]
~~~

## 技術組成

- Next.js 16 App Router、React 19、TypeScript
- Tailwind CSS 4
- Supabase Auth、PostgreSQL、Row Level Security、Storage
- Node.js contract tests、Playwright
- GitHub Pull Requests、GitHub Actions CI

## 個人分工｜團隊成員 C

這個 fork 以團體專案為基礎，聚焦呈現我在分工 C 中負責的資料、管理後台、Analytics 與系統整合工作。主要負責內容：

- Supabase schema、migrations 與 seed data
- API 與資料契約
- Admin 管理後台與 B2B Analytics
- 權限驗證、RLS 與公司資料隔離
- 契約／整合測試、CI、文件與系統整合

近期工程案例收錄於[開發日誌](docs/DEVELOPMENT_LOG.md)，包含問題背景、決策、驗證結果、限制及面試敘事。個別程式實作與測試包含 AI 協作，日誌會明確描述本人參與範圍。

## 工程案例

- [PR #4｜Analytics 業務告警規則與恢復](https://github.com/lyen9999/yuanjia/pull/4)：補齊事件數與活躍企業數的獨立告警、門檻與恢復條件。
- [PR #5｜Analytics 匯出檔案清理錯誤處理](https://github.com/lyen9999/yuanjia/pull/5)：Storage 刪除或資料庫更新失敗時保留重試線索，並讓批次清理繼續處理其他項目。
- [PR #6｜常用 Analytics 篩選管理](https://github.com/lyen9999/yuanjia/pull/6)：補齊常用篩選的更新、刪除及操作回饋。
- [PR #7｜Cron 匯出工作原子領取](https://github.com/lyen9999/yuanjia/pull/7)：以狀態條件更新避免雙 worker 重複執行排程工作。
- [PR #8｜排程空篩選 scope 正規化](https://github.com/lyen9999/yuanjia/pull/8)：讓未選取的空陣列不轉成無效 query 參數。
- [PR #9｜Analytics 排程狀態追蹤](https://github.com/lyen9999/yuanjia/pull/9)：同步每日／每週／每月排程時間及管理畫面顯示。

## 驗證方式與結果

從 repository root 可執行：

~~~bash
pnpm lint
pnpm test:contracts
pnpm test:contracts:static
~~~

PR #9 合併時（2026-12-03）的紀錄：排程狀態聚焦契約 14/14 通過、靜態契約 60/60 通過、完整契約 97 通過／9 略過／0 失敗，lint 與 `git diff --check` 通過。這是該次 PR 的驗證快照，並非本次重新執行的結果。完整 TypeScript 檢查仍在其他 B2C／business route、Product、Layout 及登入頁回報既有錯誤；PR #9 修改檔案未出現在診斷中。

`pnpm test:contracts:real` 需要隔離的 Supabase/Auth fixture；操作前提見[Contract Test 操作說明](tests/contracts/README.md)。CI 執行項目見 [GitHub Actions workflow](.github/workflows/ci.yml)。測試檔或命令存在不代表所有功能已完成驗收，請查看[Admin 驗收紀錄](docs/admin-interaction-rules-and-acceptance.md)中的日期、環境與證據。

## 範圍與已知限制

- B2C 結帳與訂單是展示流程，不處理正式付款或配送。
- B2B 以公司為帳號與資料歸屬單位，無法辨識同一公司內的個別採購者。
- 不串接 ERP，也不提供 CRM、業務接洽管理或真實銷售額分析。
- PR #9 的排程 API／Cron 資料庫寫入尚未在本機 Supabase 實測；雙 worker 與排程狀態目前由隔離契約案例驗證。
- Analytics 告警去重及 Storage 錯誤處理仍待真實 Supabase 故障情境驗收；相關 AC 維持部分通過，詳見[驗收紀錄](docs/admin-interaction-rules-and-acceptance.md)及[開發日誌](docs/DEVELOPMENT_LOG.md)。
- 尚未提供經驗證的公開 Demo、操作影片或整理過的系統截圖。

## 文件入口

先從[文件索引](docs/README.md)查找需求、設計、技術決策、驗收、測試與維運文件。
