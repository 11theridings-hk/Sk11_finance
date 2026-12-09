# deco sys（sys2027）可上線分期路線圖

原則：**每一期都帶完整 UI，可部署驗收。**

完整計劃與架構：[`DEVELOPMENT_REPORT.md`](./DEVELOPMENT_REPORT.md)  
開發日誌：[`DEVELOPMENT_LOG.md`](./DEVELOPMENT_LOG.md)

---

## Phase 0 — 骨架 ✅

登入、schema、WhatsApp stub、模組空頁。

## Phase 1 — 報價閉環 ✅

報價 CRUD → 確認 → 訂單＋項目。

## Phase 2 — 文件／聯絡人／角色／手機優先 ✅

| 項目 | 內容 |
|------|------|
| 手機優先 | 底部導航、觸控友善表單、列表卡片化 |
| 聯絡人 | 公司／聯絡人資料列表與編輯；報價可套用 |
| 公司設定 | 本公司名頭、地址、電話、LOGO／水印、頁尾 |
| 報價模版 | 條款細則、付款方法預設文字 |
| 付款期數 | 自由增減期數、自訂名稱、％合計須 100% |
| PDF | 下載 PDF／預覽列印（套公司＋聯絡人＋期數＋條款；不印系統網址） |
| 角色 | ADMIN／FINANCE／QUOTER／UPDATER（顯示：使用者）四層；使用者新增工作行可開關 |
| 品牌 | deco sys Logo＋站名 |

**驗收：** 手機可建報價、期數=100%、下載 PDF、維護聯絡人與公司；角色權限正確。

## Phase 3 — 項目工作排程＋後加單 ✅

| 項目 | 內容 |
|------|------|
| 工作排程 | Set／拆／演出等：日期、時間、地點、詳情 |
| 項目詳情分頁 | 概覽／工作／後加／日誌／應收；列表優先＋角色過濾 |
| 項目狀態／封存 | 進行中／已完成／已取消篩選；人手完結；無硬刪 |
| 後加／減單 | 建立 → 待確認 → 確認後調整應收 |
| 後加單 PDF | 變更確認書格式；待確認可下載；條款默認可改 |
| 手機 PDF | A4 固定闊＋匯出強制闊度 |

## Phase 3b — 全站排程總覽 ✅

| 項目 | 內容 |
|------|------|
| 列表／月曆 | `/schedule`；按月、期間、未來 N 月 |
| PDF | 列表式＋月曆式 |
| 提醒預留 | WHATSAPP／EMAIL（Resend）渠道欄位；尚未真正寄出 |
| 工作附件 | PDF／圖 → WebP；單項工作 PDF（含附件） |

## Payment Notice（Phase 3／4 之間）✅

| 項目 | 內容 |
|------|------|
| 應付日期 | 確認報價時各期帶 dueDate；項目內可改 |
| 付款通知 PDF | 已到期未付 + 未到期餘數；中英條款；N 工作日 |
| 公司預設 | `defaultPaymentNoticeTerms`、`paymentNoticeWorkingDays` |
| 財務按月應收 | `/finance` 查本月／下月到期尚欠（同一 Receivable） |

## Phase 4 — 收款＋收支總結 🟢 Web 已打通

- 對應應收登記收款（Payment）✅ — 與 Ledger 分開，避免雙重收入
- Ledger 收入／支出 UI（**分類必填 + 可選項目關聯**）✅
  - 每筆：`category` 必填（項目／公司共用分類清單）
  - 項目線：再填 `projectId` → 進項目財務報告
  - 公司恆常：`projectId` null → 只進財務總覽，不進項目 P&amp;L
  - **不要**建假「公司開支」項目
- 項目財務報告 PDF（合約／應收／Ledger／盈虧）✅ `/projects/[id]/finance-report/print`
- WhatsApp 接線：✅ 見 Phase 5
- 詳見 [`DEVELOPMENT_REPORT.md`](./DEVELOPMENT_REPORT.md) §4「Ledger 歸屬設計」

## Phase 5 — WhatsApp 催收＋AI 指令 🟢 程式已接

| 項目 | 狀態 |
|------|------|
| 通道：白名單 → 用戶／角色；`can()` | ✅ |
| AI／規則解析＋確認後寫入 | ✅ |
| 「幫助」按角色權限說明 | ✅ |
| 技能：新建聯絡人 | ✅ |
| 技能：查本月／下月應收、查逾期 | ✅ |
| 技能：付款通知摘要＋PDF 連結 | ✅ |
| 技能：手動發送應收／逾期提醒 | ✅ |
| 技能：登記收款（共用 Web `recordPaymentForActor`） | ✅ |
| 技能：項目日誌更新（共用 `addProjectUpdateForActor`） | ✅ |
| Cron：應收 DM＋排程群組 digest（項目群→大眾群） | ✅ |
| 設定頁：同步 Routing／探測 Gateway | ✅ |
| Gateway 正式 env＋營運 E2E | 🟡 部署填 `WA_*` 後驗收 |
