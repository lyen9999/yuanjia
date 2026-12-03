# Documentation Index

本索引用於快速找到目前專案的需求、設計、技術決策、驗收證據與測試方式。文件較多時，請先讀取所屬類別的主要文件，再追到相關細節。

## 文件狀態與維護規則

- **Baseline**：目前主要參考版本；變更需求時應同步檢查關聯設計、驗收與測試。
- **Accepted**：已記錄採用的技術決策。
- **Evidence snapshot**：記錄某次實作盤點或測試結果；日期之後需要重新驗證，不能視為今日狀態。
- **Supplemental**：研究、資料欄位或操作補充，不取代產品需求或技術設計。
- **Legacy candidate**：版本較早或內容可能重複；在完成版本比對前，不應作為目前規格依據。

文件 owner 尚未在索引中確認；請由團隊指定各文件維護者。修改規格時，更新文件版本/日期，並連結相關 Issue、PR、測試和驗收證據。

## 先讀這些

| 文件 | 用途與狀態 |
|---|---|
| [Project Overview](../README.md) | 專案目標、功能、技術組成、C 的分工與已知範圍限制。 |
| [元家企業 Web 專案開發日誌](DEVELOPMENT_LOG.md) | 依日期記錄 Analytics 工程案例、面試敘事、驗證結果與未完成限制；AI 協作歸因以每則紀錄為準。 |
| [PRD v3.1](PRDv3.1.md) | 產品需求與 MVP 範圍；文件日期 2026-09-09。作為目前產品需求基準候選，owner/核准者待團隊確認。 |
| [FDD v4.1](FDDv4.1.md) | 功能與技術設計；文件日期 2026-09-09。作為目前設計基準候選，owner/核准者待團隊確認。 |
| [Admin 互動規則與驗收紀錄 v1.5](admin-interaction-rules-and-acceptance.md) | Admin 行為規格、AC-A01–AC-A06 與實測證據。文件記錄部分驗收仍有缺口；請查看本文狀態與日期，不要只依標題判定完成。 |
| [Analytics Extensions ADR-0002](adr/0002-admin-analytics-extensions.md) | 已接受的 Analytics 擴充決策：共用篩選、排程匯出、告警與受限客戶明細下鑽。 |
| [Analytics Extensions implementation plan](superpowers/plans/2026-09-11-admin-analytics-extensions.md) | 分步實作計畫；計畫文件本身不是完成或驗收證據。 |

## 依工作類別查找

### 產品需求與功能設計

| 文件 | 用途 |
|---|---|
| [PRD v3.1](PRDv3.1.md) | 產品背景、目標、角色、路由、功能範圍與驗收需求。 |
| [FDD v4.1](FDDv4.1.md) | 系統實作設計、資料流、API、權限與技術限制。 |
| [Admin 互動規則與驗收紀錄](admin-interaction-rules-and-acceptance.md) | 管理後台互動規則與逐項驗收結果。 |
| [Fixed questionnaire gap](fixed-questionnaire-gap.md) | 固定需求篩選題組與差異盤點。 |
| [B2B product finder channel requirements](b2b-product-finder-channel-requirements.md) | B2B 需求篩選器的通路與分類需求。 |

### 技術決策與系統邊界

| 文件 | 用途 |
|---|---|
| [ADR-0001](adr/0001-defer-b2c-schema-expansion.md) | 延後 B2C schema 擴充的決策紀錄。 |
| [ADR-0002](adr/0002-admin-analytics-extensions.md) | Analytics 擴充的核准決策與取捨。 |
| [Route and permission spec](route-and-permission-spec.md) | 路由和角色存取規則。 |
| [Auth authorization matrix](auth-authorization-matrix.md) | Auth 角色與授權矩陣。 |
| [Auth and RLS security](security-auth-and-rls.md) | Auth、RLS 與安全操作邊界。 |
| [Database plan](database-plan.md) | 資料庫結構與資料規劃。 |
| [Supabase schema alignment](supabase-schema-alignment.md) | 文件、migration 與 Supabase schema 的對齊檢查。 |
| [Legacy route and permission spec](元家網站_路由與權限規格.md) | 中文舊版路由/權限文件；使用前應與目前版本比對。 |

### QA、測試與實證

| 文件 | 用途 |
|---|---|
| [Contract test operations](../tests/contracts/README.md) | 契約測試、隔離整合測試、必要環境與安全限制。 |
| [GitHub Actions CI](../.github/workflows/ci.yml) | 檢視 CI 觸發條件與自動執行的檢查項目。 |
| [Admin AC and evidence](admin-interaction-rules-and-acceptance.md) | Admin AC 驗收紀錄；內含已通過、失敗、受阻與待補項目。 |
| [B2C regression evidence](b2c-regression-evidence-0831-0904.md) | 2026-08-31 至 2026-09-04 的 B2C 回歸測試證據快照。 |
| [B2C product display review](b2c-product-display-data-review.md) | B2C 商品展示資料檢視與問題紀錄。 |

### 資料、內容與研究補充

| 文件 | 用途 |
|---|---|
| [B2C product field spec](b2c-product-field-spec-v1.md) | B2C 商品欄位定義。 |
| [B2C product display data](B2C商品展示資料.md) | B2C 商品展示資料。 |
| [B2C product display data — refined](B2C商品展示資料_完善版.md) | 完善版商品展示資料；版本關係需由內容 owner 確認。 |
| [B2B catalog research](b2b-catalog-research.md) | B2B 型錄研究補充。 |
| [B2B food taxonomy research](b2b-food-taxonomy-research.md) | B2B 食品分類研究補充。 |
| [B2B search patterns research](b2b-search-patterns-research.md) | B2B 搜尋方式研究補充。 |
| [B2B login prerequisites](b2b-login-prerequisites.md) | B2B 登入前置條件。 |
| [B2B product image upload manifest](b2b-product-image-upload-manifest.md) | B2B 商品圖片上傳清單。 |
| [Design editorial proposal](design-editorial-proposal.md) | 視覺與編輯方向提案；PDF 版本見同目錄。 |

## 版本待確認文件

Repository 另有 [FDD、PRD/PRD.md](../FDD%E3%80%81PRD/PRD.md)，文件日期 2026-09-03，內容標示 MVP v3.1；它早於 docs/PRDv3.1.md（2026-09-09）。目前索引將它列為 **Legacy candidate**，等待團隊比對後決定是否移至歷史文件區或加上明確的 superseded 標記。不要在未比對內容前刪除或重命名。

## 需要持續維護的資訊

1. 指定每份 Baseline 文件的 owner 與核准者。
2. 每次需求變更時，連結對應 Issue、PR、測試和驗收結果。
3. Evidence snapshot 加上執行日期、環境類型及通過/失敗/受阻結果。
4. 定期確認 README、文件索引與 GitHub 上的 Demo、截圖、Release 狀態一致。
