# deco sys（sys2027）開發報告

> 更新日期：2026-12-08（Asia/Hong_Kong）  
> 產品名稱：**deco sys**｜程式庫／部署仍多用 `sys2027`  
> 即時路線圖：[`SHIPPING_ROADMAP.md`](./SHIPPING_ROADMAP.md)  
> 逐日記錄：[`DEVELOPMENT_LOG.md`](./DEVELOPMENT_LOG.md)  
> 早期產品規格：[`ops-system-greenfield-dev-report.md`](./ops-system-greenfield-dev-report.md)

---

## 1. 產品目標

Greenfield 工程作業系統，主線：

```text
報價 → 正式訂單 → 項目（日誌／工作排程／後加單）→ 財務／應收 → WhatsApp 通知與指令
```

原則：

- **每一期都帶可部署 UI**，可驗收後再開下一期
- Web 與 WhatsApp **共用權限矩陣**（`can()`），白名單只決定「誰能從 WA 進來」
- 寫入類 WhatsApp 動作：**預覽 → 用戶確認 → 才執行**
- AI 可選；必須有**非 AI 規則／固定指令**作後備

---

## 2. 技術棧與部署

| 項目 | 選擇 |
|------|------|
| App | Next.js 16 App Router、TypeScript、Tailwind v4 |
| DB | PostgreSQL + Prisma 6 |
| Auth | jose cookie session（`sys2027_session`） |
| WhatsApp | 外部 Cloud Gateway（HTTPS）；本系統不開第二個 WA client |
| 品牌 | Logo `public/brand/deco-sys-logo.jpg`；站名 **deco sys** |
| 正式環境 | Railway，跟 `main`；`start:prod` = migrate + ensure-admin + next start |

環境變數見根目錄 `.env.example`（含 `WA_*`、可選 `OPENAI_API_KEY`）。

---

## 3. 角色權限（摘要）

| 角色 | 能力 |
|------|------|
| ADMIN | 全部 |
| FINANCE | 除公司／用戶設定／WhatsApp 管理外，其餘開放 |
| QUOTER | 報價／聯絡人／模版／後加單等；無財務收款、無公司／用戶／WA 管理 |
| UPDATER（使用者） | 工作板塊檢視／更新；無報價／金額／後加單；新增工作行可於用戶設定開關 |

實作：`src/lib/roles.ts`。

---

## 4. 分期計劃與現況

| Phase | 主題 | 狀態 |
|-------|------|------|
| **0** | 骨架：登入、schema、空頁、WA stub | ✅ 完成 |
| **1** | 報價 CRUD → 確認 → 訂單＋項目 | ✅ 完成 |
| **2** | 手機 UI、聯絡人、公司、模版、期數、PDF、四角色 | ✅ 完成 |
| **3** | 工作排程＋後加／減單（含 PDF／可改條款） | ✅ 完成 |
| **3b** | 全站排程總覽（列表／月曆／雙 PDF；提醒渠道預留） | ✅ 完成 |
| **4** | 收款入帳、收支／應收深 UI、項目財務總結 | ✅ Web 已打通 |
| **5** | WhatsApp 催收上線＋多意圖指令（入帳／項目更新等） | 🟢 **程式已接**（待 Gateway env E2E） |
| **6+** | AI 報價／時序草稿等（資料夠才做） | ⬜ 未開始 |

### Phase 2 已交付（驗收點）

- 手機底欄／列表卡片
- 聯絡人、公司設定（LOGO／水印／頁尾）、報價模版
- 付款期數 %↔金額、合計 100%、尾期自動餘額
- 報價 PDF（DOM 匯出、不印系統網址；A4 固定闊）
- 接受報價 → 應收依期數建立
- 用戶刪除／電話同步 WA 白名單；階段負責人

### Phase 3 已交付

- **工作排程**：Set／拆／演出等；日期時間（HKT）、地點、詳情；完成／編輯／刪
- **後加／減單**：ADD／OMIT／CHANGE；待確認 → 確認才調應收；可作廢
- **後加單 PDF**：變更確認書版式（非報價單）；待確認即可下載
- **條款**：系統默認 → 公司預設 → 本單可改；備註可改
- 手機直屏 PDF：預覽 A4 闊＋匯出強制闊度，避免 header 重疊

### Phase 3b 已交付

- `/schedule`：跨項目工作列表＋月曆（TimeTree 式）
- 篩選：按月／自訂期間／今日起未來 N 個月
- 列表 PDF、月曆 PDF（A4 固定闊）
- 提醒預留：`ReminderChannel`（WHATSAPP／EMAIL）、`scheduleItemId`、`provider`；`src/lib/reminders/channels.ts`（Resend 未接線）

### 工作附件／單項 PDF（Phase 3 延伸）

- 每項工作可上傳施工圖；PDF／PNG／JPG **轉 WebP** 後存庫
- `/schedule/items/[id]/print`：單項工作 PDF（資料＋詳情＋全部附件圖）
- 項目卡片與全站排程列表均有「生成 PDF」

### Phase 4（計劃 — 部分已做）

建議範圍：

1. 項目／財務頁：**登記收款**（對應 Receivable／Payment）✅ `recordPayment`
2. 收支 Ledger 入帳 UI（**分類必填 + 可選項目關聯**）✅ `/finance`＋項目應收 tab — 見下方「Ledger 歸屬設計」
3. 項目財務總結報告 PDF：應收／已收／未收／支出／粗利估算 ✅（`/projects/[id]/finance-report/print`；支出需先有 Ledger）
4. 應收狀態與逾期展示；與 cron 提醒銜接（月視圖＋付款通知已有）✅
5. （可選）`SCHEDULE_DUE` cron 真正出站＋ Resend email ⬜
6. WhatsApp 接收款／入帳：✅ 技能已接 Web actions（見 Phase 5）

#### Ledger 歸屬設計（2026-12-08 決策備忘 — 開工必讀）

**產品意圖：** 每一筆收入／支出都必須有**分類（category）**；若屬某單項目成本／雜項，再**連帶關聯一個項目**（`projectId`）。無項目關聯者＝公司恆常／其他開支，不進項目 P&amp;L。

**建議模型（分類為主、項目為可選關聯）：**

| 維度 | 規則 | 說明 |
|------|------|------|
| **分類** `category` | **每筆必填** | **收入／支出兩套清單**（入帳依類型切換）；可於公司設定增刪；項目線與公司線共用同一套類型清單 |
| **項目關聯** `projectId` | 可空 | 有值 → 計入該項目財務報告；空 → 公司恆常，只進財務總覽 |

| 歸屬結果 | 資料 | 進哪份報告 |
|----------|------|------------|
| 項目線 | `category` 必填 + `projectId` 必填 | 該項目財務報告／項目盈虧（可按分類下鑽） |
| 公司恆常 | `category` 必填 + `projectId = null` | 財務總覽「公司開支」；**不**進項目毛利 |

現有 schema 已支援：`projectId` 可空、`category` 可選。Phase 4 UI／server：**`category` 一律必填**；「是否掛項目」二選一，禁止未分類、禁止假項目容器。

**不要做：**

- 建立系統假項目（如「公司開支」）當 overhead 容器 → 污染項目列表、狀態、排程、WA、封存邏輯
- 把同一筆客戶款又「登記收款」又勾「沖減應收」（會雙重寫 Payment）
- 把「沖減應收」收入再計一次進項目盈虧（報告已用 paidAmount，並排除 reducesReceivable）
- 只要求公司線填分類、項目線不填 → 項目支出無法按類分析

**金額閉環：**

```text
A. 應收已收：Receivable.paidAmount（及 status）
   來源 1：項目「登記收款」→ 指定某一期 Payment
   來源 2：Ledger 收入＋reducesReceivable（分類「應收收款」自動）
           → FIFO 由最早到期期數寫 Payment／paidAmount
   → 財務按項目：餘款 = 應收合計 − 已收；各期「已收」由此推算

B. 其他 Ledger（每筆都有 category）：
   · 項目線：category + projectId（不勾沖減應收＝其他收入／支出）
   · 公司恆常：category + projectId 空
```

**UI 定案（雙入口、同一 action — 已實作）：**

1. `/finance`：勾選「關聯項目」→ 納入該項目結算；不勾＝公司恆常
2. `/projects/[id]`：**保留入帳**；已鎖定本項目，用戶不用再勾關聯即可直接入帳（等同已關聯）
3. 凡有 `projectId` 的收支一律進該項目結算範圍（財務報告／盈虧）
4. 分類：收入／支出兩套清單，公司設定可改
5. 財務「應收款預算」→ **按項目餘款**；客戶款可用「登記收款」或 Ledger「沖減應收／應收收款」（FIFO）
6. **客戶應收查詢** `/finance/accounts`：按聯絡人或聯絡人 `companyName` 看整體應收／已收＋對帳單 PDF；整筆收款 `PaymentBatch` 跨項目 FIFO／人手分拆

**實作順序（減少返工）：**

1. `createLedgerEntry`／`listLedger…`（校驗：`category` 必填；項目線另要 `projectId`）＋審計
2. Web 表單雙入口（分類控件共用）
3. `/finance` 列表篩選：全部／只項目／只公司＋按月＋按分類
4. `recordPayment`（應收線）與 Ledger **分開**；WA `record_payment` 先接應收收款
5. 項目財務報告維持只聚合掛項目的 Ledger；報告內按 `category` 分組（實作時可加）

**可選後續（非 v1 必要）：** `enum LedgerAttribution { PROJECT COMPANY }`；分類改 `LedgerCategory` 設定表；跨項目分攤一筆支出（進階，先不做）。

### Phase 5（進行中 — 程式已接）

| 已做 | 待營運／部署 |
|------|----------------|
| Inbound HMAC＋去重＋入庫 | Gateway 正式註冊＋`WA_*` env 填齊並 E2E |
| 白名單 → User／role；設定頁同步 Routing | 出站催收／排程 digest 實機驗證 |
| AI／規則解析＋確認流 | 固定指令選單式 UX 可再打磨 |
| 技能：聯絡人／應收／逾期／付款通知／催收 | — |
| 技能：`record_payment`、`add_project_update`（共用 Web lib） | — |
| 項目群／大眾群 JID＋排程 digest cron | EMAIL／Resend 仍預留 |

**建議下一步：** 填 Railway `WA_PROJECT_TOKEN`／webhook secret → 設定頁探測＋同步 → 用白名單號碼實測「幫助／查應收／登記收款」。

---

## 5. 架構速查（之後開工用）

### 核心目錄

| 路徑 | 用途 |
|------|------|
| `src/app/quotes/` | 報價列表／新建／詳情／列印 |
| `src/app/projects/` | 項目詳情：日誌、排程、後加單 |
| `src/app/contacts/` | 聯絡人 |
| `src/app/finance/` | 財務總覽（仍薄） |
| `src/app/settings/` | 公司、模版、用戶、WhatsApp |
| `src/app/api/whatsapp/inbound` | Gateway webhook |
| `src/lib/roles.ts` | 權限 |
| `src/lib/installments.ts` | 期數 %／金額 |
| `src/lib/schedule.ts` | 排程種類／HKT 時間 |
| `src/lib/change-orders.ts` + `change-order-defaults.ts` | 後加單類型／默認條款 |
| `src/lib/quote-pdf-dom.ts` | 客戶端 PDF（強制 A4 截圖闊） |
| `src/lib/whatsapp/` | actor、pending、AI analyze、skills、process-inbound |
| `src/lib/contacts.ts` | Web／WA 共用建聯絡人 |
| `prisma/schema.prisma` | 資料模型 |

### 重要資料模型

- `Quote`／`QuoteLine`／`QuoteInstallment` → accept → `Order`＋`Project`＋`Receivable`
- `ScheduleItem`：項目工作（kind／location／startsAt…）
- `ChangeOrder`＋`ChangeOrderLine`：status PENDING／CONFIRMED／VOID；`terms`／`remarks`
- `WhatsAppTarget`、`InboundWhatsAppEvent`、`WhatsAppPendingAction`
- `CompanyProfile.defaultChangeOrderTerms`

### PDF 慣例

- 報價：`#quote-print-` + `shell`；後加單：`#change-order-print-` + `shell`  <!-- pragma: allowlist secret -->
- 預覽固定 `210mm`；手機可橫向滑動
- 「下載 PDF」走 html2canvas＋jsPDF，**不**依賴瀏覽器頁首頁尾（避免洩漏 URL）

---

## 6. 建議下一步（優先序）

1. **Phase 5 營運 E2E**：Railway 填 `WA_*` → Gateway 註冊 inbound → 設定頁同步 routing → 實機指令／cron
2. **群組綁定**：公司大眾群＋重點項目專屬群；驗證排程 digest 路由
3. **EMAIL／Resend**（可選）：`SCHEDULE_DUE` 雙渠道
4. **Phase 6+**：AI 報價／時序草稿（資料夠才做）

---

## 7. 維護本報告

- 每完成一個 Phase 或大型 PR：更新本檔 §4 狀態表＋寫一行 [`DEVELOPMENT_LOG.md`](./DEVELOPMENT_LOG.md)
- 細節規格變更：同步 `SHIPPING_ROADMAP.md`
- 勿把 secrets 寫進文件
