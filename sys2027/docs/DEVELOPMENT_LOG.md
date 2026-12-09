# deco sys 開發日誌

方便下次開工快速接上。每則：**日期｜做了什麼｜關鍵路徑｜注意**。  
總計劃見 [`DEVELOPMENT_REPORT.md`](./DEVELOPMENT_REPORT.md)。

時區：Asia/Hong_Kong。

---

## 怎樣繼續開發（給下一位／下一次 Agent）

1. 讀 [`DEVELOPMENT_REPORT.md`](./DEVELOPMENT_REPORT.md) §4–§6 確認目前 Phase  
2. `git checkout main && git pull`；功能分支：`cursor/<name>-3027`  
3. 改完：`npx tsc --noEmit` → commit → push → PR → **可直接 merge 並告知用戶**（用戶已授權）  
4. Schema 變更必須加 `prisma/migrations/…`；Railway `start:prod` 會 `migrate deploy`  
5. WhatsApp／AI 相關：無 token 時規則後備仍要可用；寫入要確認流  

---

## 2026-12-09

### 報價「貼文字拆解」修復（2026-12-09）

- 文字模型加 Qwen／DeepSeek fallback；全敗則本地啟發式（場地／時間／分項）
- 無 API key 亦可拆貼上文字；UI 即使 0 行仍寫入 title／notes
- 僅場地時間會產一條摘要草稿＋warnings

### Vision 支援 Qwen3 VL（2026-12-09）

- 預設 Vision：`qwen/qwen3-vl-30b-a3b-instruct`（OpenRouter）
- 仍可選 `qwen/qwen3-vl-32b-instruct`（非 OpenRouter 原樣；OpenRouter 對應 30B-A3B）
- 403 仍 fallback GPT

### Vision ToS 403 後備（2026-12-09）

- OpenRouter 403 ToS 多數係**帳戶對供應商限制**（換 GPT 都一樣），唔係截圖內容
- 預設 Vision：`qwen/qwen3-vl-32b-instruct`；fallback 優先 Qwen 開源 VL
- 錯誤文案＋OpenRouter `HTTP-Referer`／`X-Title`

### OpenRouter Vision 模型下架對應（2026-12-09）

- `google/gemini-2.5-flash` 喺 OpenRouter 已無 provider → HTTP 404
- 預設改 `google/gemini-2.5-flash-lite`；`AI_MODEL_ALIASES` 自動映射舊 id（含公司覆寫／env）
- 設定頁／`.env.example`／Railway 文件同步更新

### 報價 AI 草稿：WhatsApp／活動工程優化（A–D）（2026-12-09）

- **A** 失敗回傳模型／HTTP 細節；逾時加長；自動再試 1 次；截圖較高畫質
- **B** Prompt 覆蓋 pipe & drape／panel 台／粵語口語／括號價錢／日期行
- **C** 可貼文字＋上載圖；圖像先抄錄再結構化（失敗則單次 Vision 後備）
- **D** 部分成功仍匯入行；warnings＋「價錢待填」標籤
- 路徑：`quote-scope-ocr.ts`、`/api/quotes/scope-ocr`、`QuoteForm`

### WA 粵語意圖＋短對話上下文（2026-12-09）

- 問題：口語「可唔可以睇針對項目既財報／我想睇項目既報表」被判 unknown
- 修：`analyze.ts` 加強粵語／財報启发式；高信心 heuristic 優先於 LLM unknown；欠編號時仍走 `project_finance_report`→問編號
- `WhatsAppDialogContext`（30 分鐘 TTL）＋`dialog-context.ts`：最近數輪入 LLM；跟進只回編號可接上文
- 幫助文案加「睇項目財報」例

### OpenRouter／設定頁 AI 模型（2026-12-09）

- Env：`OPENAI_BASE_URL=https://openrouter.ai/api/v1`；預設文字 `openai/gpt-4o-mini`、Vision `google/gemini-2.5-flash-lite`（原 2.5-flash 已下架）
- 設定 → **AI**：顯示接駁狀態；下拉覆寫文字／Vision（存 `CompanyProfile.aiTextModel`／`aiVisionModel`）；**API key 只在 env**
- `src/lib/ai/config.ts` 讀公司覆寫（30s cache）→ OCR／WA／週檢討

### 運作日誌＋週檢討（O1–O3）（2026-12-09）

- 表：`OpsInteractionLog`／`OpsReviewReport`（migration `20261209010000_ops_interaction_log`）
- 打點：WA `process-inbound`（指令／確認／取消／unknown…）；收支／報價 OCR API
- 寫入：`recordOpsInteraction` fire-and-forget；禁密碼明文
- 週報告：`POST /api/cron/ops-review`（`CRON_SECRET`）；先聚合統計，有 `OPENAI_API_KEY` 才加 AI 建議
- 設定 →「運作日誌」僅 ADMIN（`viewOpsReview`）
- **不做**：私人記事／閒聊；節奏＝上一個完整 HK 週；讀者＝管理員

## 2026-12-08

### AI：報價工程範圍 OCR（Phase A）（2026-12-09）

- 新建／編輯報價：`QuoteForm`「由文件拆解工程」→ `POST /api/quotes/scope-ocr`
- Vision 拆 `lines[]`（description／quantity；**unitPrice 預設 0**，僅文件明示價錢才填）＋可選 title／notes／warnings
- 合併：附加或取代；琥珀色「AI 草稿」；**不自動存檔**
- 實作：`src/lib/ai/quote-scope-ocr.ts`（最多 4 頁、40 行）

### AI：收支 OCR ＋ WhatsApp 過濾／美化（2026-12-08／09）

- **收支**：加入附件後 `POST /api/finance/ledger-ocr` Vision 抽金額／日期；其餘摘要入備註；表單琥珀色標記 AI 欄，人手可改後才儲存
- **WhatsApp**：入站 AI 只映射系統 intent（禁止閒聊／私人助理）；出站 `polishWhatsAppReply` 潤飾但鎖定金額／URL／單號
- 共用設定：`src/lib/ai/config.ts`；無 `OPENAI_API_KEY` 時兩路均後備人手／規則
- **不做**：私人記帳／記事／閒聊。**可行後續（未做）**：獨立「運作日誌」表＋接觸後寫敘述＋cron 請 AI 出檢討報告（與營運指令通道分離）

### WhatsApp 自助重設密碼（2026-12-08）

- 指令：`PW`／「重設密碼」（可附自訂新密碼；否則系統產生 12 位臨時密碼）
- 只改**白名單綁定**之本人帳號；回「確認」才寫入；審計 `PASSWORD`；管理員通知**不含**新密碼
- 實作：`src/lib/whatsapp/skills/reset-password.ts`

### WhatsApp 指令短代號（2026-12-08）

每 skill 可設 `shortCodes`（首個為清單顯示代號）。入站**先**匹配短代號再 LLM／啟發式。

| 代號 | 功能 |
|------|------|
| P／拉取／報表 | 拉取清單 |
| P1–P8 | 綜財／項財／報價／付通／排程／應收／逾期／項目 |
| U／上傳 | 上傳清單 |
| U1–U4 | 入帳連結／聯絡人／收款／日誌 |
| PW／重設密碼 | 自助重設登入密碼 |
| R1 | 應付應收日報 |
| H／幫助 | 說明 |

實作：`src/lib/whatsapp/short-codes.ts`；清單／幫助顯示代號。

### WhatsApp 提醒清單落實次序（每日必須匯報）

對照「群組／個人角色」清單，**分階段**補齊（避免一次做齊事件驅動＋日報）：

| 階段 | 內容 | 狀態 |
|------|------|------|
| **A** | 群組：工作預告 **D-7**（今起 7 日內未完成工作 → 項目群／大眾群） | ✅ |
| **A** | 個人：未完成事項日報（未確認報價／後加、逾期未完成工作、達完成條件未標完成項目）→ 管理員／財務員全站；業務員只睇自己負責 | ✅ |
| **B** | 個人：應收＋應付＋逾期**合併日報**（7 日內即將到期＋逾期）→ 管理員／財務員 | ✅ 本輪 |
| **B** | 個人：每日財務變動報告（上一個 HK 日 Ledger 收支＋應收收款）→ 管理員／財務員 | ✅ 本輪 |
| **C** | 群組事件驅動：排程變更、日誌更新（寫入後即推，唔只靠日報） | ✅ 本輪 |
| **C** | 個人：用戶限權／用戶變動 → 僅管理員 | ✅ 本輪 |
| **C** | 個人：報價／後加／封存／刪除／收支等變動 → 財務員以上（ADMIN／FINANCE） | ✅ 本輪 |

入口：`POST /api/cron/reminders`（`CRON_SECRET`）。共用投遞：`src/lib/reminders/dispatch-whatsapp.ts`。  
事件驅動：`src/lib/reminders/event-notify.ts`（`notifyProjectOpsGroup`／`notifyFinanceStaff`／`notifyAdmins`；寫入後 fire-and-forget，失敗唔影響業務）。

### WhatsApp 提醒階段 C（事件驅動＋財務員報價變動）（2026-12-08）

- **群組**：排程新增／變更／完成／刪除、項目日誌 → 項目群（無則大眾群）
- **財務員以上 DM**：新增報價、報價狀態／確認（接受）、新增／確認／作廢後加單、項目狀態（含封存）、工作刪除、Ledger 入帳／應付款已付、登記收款／整筆收款
- **僅管理員 DM**：用戶新增／更新／角色／刪除、成員「新增工作行」限權開關
- 冪等：`ReminderDispatchLog` key 形如 `event:finance:…`／`event:ops:…`／`event:admin:…`

### WhatsApp 三板塊開發骨架（無 AI 優先）


產品面只從三板塊擴技能（`src/lib/whatsapp/pillars.ts`；每 skill 必標 `pillar`）：

1. **提醒** — 應收／逾期催收（已上線）；群組排程 digest 由 cron（規劃：聊天觸發預覽）
2. **拉取** — 回「拉取／報表」出清單；優先發 **PDF／列印頁連結**
3. **上傳** — 回「上傳」出清單；**收支入帳**發網頁連結；聯絡人／收款／日誌可 WhatsApp 確認寫入

規則：幫助只提示關鍵字；詳情在清單。拉取即時回（深連結）；部分上傳先摘要再「確認」。

### WhatsApp 拉取：清單＋PDF 深連結（2026-12-08）

- `pull_menu`：回「拉取」／「報表」→ 操作清單
- 共用 PDF 回覆：`src/lib/whatsapp/pull-pdf.ts`
- 報價／付款通知／排程／綜合／項目財務 → 各 print 頁；應收附付款通知 PDF

### WhatsApp 上傳：清單＋收支入帳網頁連結（2026-12-08）

- `upload_menu`：回「上傳」→ 上傳指令清單
- `open_ledger_entry`：回「收支入帳」→ 收入／支出網頁連結；不代儲存
- 與「登記收款」分流：收支入帳 ≠ 應收登記收款

### WhatsApp Gateway 專案 deco1（2026-12-08）



- Gateway project id／`WA_PROJECT_ID`＝`deco1`（name `deco_pro1`；切換 `轉#deco1`）
- inboundWebhookUrl **必須**係公開 `https://sys2027.up.railway.app/api/whatsapp/inbound`（唔可用 `127.0.0.1`）
- Railway 另要：`WA_PROJECT_TOKEN`、`WA_INBOUND_WEBHOOK_SECRET`、`APP_BASE_URL`

### Whatappbot 接駁對齊（2026-12-08）

- 入站：HMAC raw body → eventId 去重 → 先 2xx ack，再用 `after()` 處理業務（符合閘道 8s 時限）
- `projectId` 與 `WA_PROJECT_ID` 不符則忽略；空白名單唔再 PUT（避免清空 Gateway）
- 設定頁顯示完整 inbound URL 同管理台步驟；指南 PDF：`docs/reference/whatappbot-integration-guide.pdf`
- 現場：Gateway `agent.connected=true`；生產缺 `WA_INBOUND_WEBHOOK_SECRET` 時 inbound 回 503（待管理台簽發密鑰寫入 Railway）

### Phase 5：WhatsApp 技能＋群組路由接線（2026-12-08）

- `record_payment`／`add_project_update` 真技能；共用 `recordPaymentForActor`／`addProjectUpdateForActor`
- `Project.whatsappGroupJid`、`CompanyProfile.whatsappDefaultGroupJid`；排程 digest → 項目群／大眾群
- 設定 → WhatsApp：同步 Routing、探測 Gateway；項目概覽可綁群
- Cron `/api/cron/reminders` 同時跑應收 DM＋排程群組 digest
- 待部署：填 `WA_PROJECT_TOKEN`／`WA_INBOUND_WEBHOOK_SECRET` 後 E2E

### WhatsApp 提醒路由定案：項目群＋大眾群 fallback（2026-12-08）

- **項目營運提示**（排程變更、日誌、D-7 工作預告）：有綁 `Project` 群 JID → 該項目群；未綁 → **大眾群組**
- 大眾群訊息須帶項目編號／標題，免混淆
- **跨項目匯報**（財務變動、應收逾期、未完成、用戶／權限）：仍按角色發**個人 DM**（管理員／財務／出報價）
- 實作欄位預留：`Project.whatsappGroupJid`（可空）、公司設定 `whatsappDefaultGroupJid`
- Phase 4 Web 已穩，可按此路由重開每日 digest

### 客戶付款通知＋歷史對帳 PDF（2026-12-08）

- 聯絡人／公司名稱頁：付款通知 PDF（跨項目尚欠、逾期／未到期、催收條款）
- 歷史對帳清單 PDF：可選期間；期初／期間已收／期末尚欠＋收款流水＋現況尚欠
- 路由：`/finance/accounts/.../payment-notice/print`、`.../reconciliation/print`

### 客戶應收：聯絡人／公司名稱查帳＋整筆分拆（2026-12-08）

- 「公司」＝聯絡人 `Customer.companyName`（非本公司 CompanyProfile）
- `/finance/accounts` 搜尋聯絡人／公司名稱 → 整體應收／已收／尚欠＋項目下鑽
- 對帳單 PDF：聯絡人／公司名稱
- `PaymentBatch`：一筆實收跨多項目 FIFO 或人手分拆期數；`Payment.batchId`
- migration `20261208140000_payment_batch`

### 應收「已收」定案：FIFO 扣期數（2026-12-08）

- 財務預算改為**按項目**看餘款（應收合計 − 已收），不逐期列預算主畫面
- 記客戶款兩條路：
  1. 項目「登記收款」→ 指定某一期
  2. Ledger 收入＋「沖減項目應收」（分類「應收收款」自動勾）→ **由最早到期期數起 FIFO 寫 Payment／paidAmount**
- 各期是否「已收／部分收」由此推算，不用猜；超過未收合計會拒收
- `LedgerEntry.reducesReceivable`；`src/lib/receivable-allocation.ts`
- 勿對同一筆現金重複「登記收款」＋「沖減應收」

### Ledger 雙入口（產品定案 2026-12-08）

- **結算規則**：凡勾選／寫入 `projectId` 的收入或支出，一律納入該項目結算（財務報告／盈虧）
- **財務頁**：勾選「關聯項目」＝掛入該項目；不勾＝公司恆常
- **項目頁入帳保留**：已在該項目內，無需再勾選關聯，直接記本項目收支（等同已關聯）
- **同一本帳**：兩入口寫同一 `LedgerEntry`，不是兩套工序
- **客戶款**：可用 Ledger「應收收款／沖減應收」（FIFO）或「登記收款」；其他收入分類勿當期數收款

### Ledger 入帳權限：預設全開＋用戶開關

- `User.canCreateLedgerEntries`（預設 true）；管理員於「用戶」頁逐人勾選
- 與角色無關；應收「登記收款」仍只限 manageFinance
- 有開關者可見財務導航（僅入帳；應收預算仍限財務／管理員）
- migration `20261208120000_user_can_create_ledger`

### 財務應收 → 項目應收 tab；Ledger 置頂

- 財務「應收款預算」點項目／期數 → `/projects/[id]?tab=receivables`
- 應收 tab：先顯示「項目收支」入帳，再列應收期數

### Ledger 收支附件（可自訂名稱）

- `Attachment.ledgerEntryId`；上傳流程同工作施工圖（PDF／圖→WebP）
- 入帳表單／列表可加附件；每張可輸入顯示名稱（存 `sourceName`）
- API：`/api/finance/ledger-attachments`；migration `20261208110000_ledger_entry_attachments`

### Ledger 收入／支出分類分開＋可設定

- 入帳依類型顯示不同分類清單（收入≠支出）
- 公司設定「本公司資料」可編輯兩份清單（每行一項）；留空用系統預設
- migration `20261208100000_ledger_category_lists`

### 優先序：WhatsApp 暫停至 Phase 4 完成

- 先完成 Phase 4 Web 收款＋Ledger 入帳
- WhatsApp 營運／`record_payment` 技能等 Phase 4 完成後再一併開發（接同一 actions）

### Phase 4 Web：收款＋Ledger 入帳

- `recordPayment`：應收登記收款（Payment＋paidAmount／status）；不寫 Ledger INCOME
- `createLedgerEntry`：`category` 必填；可選 `projectId`（空＝公司恆常）
- `/finance`：項目／公司 Ledger 摘要＋入帳表單＋近期列表
- 項目「應收」tab：登記收款＋項目 Ledger 入帳
- 分類清單：`src/lib/ledger-categories.ts`

### Phase 4 決策：Ledger 分類＋可選項目關聯

- **每筆收支都要有分類** `category`（項目線與公司線同一套）
- 項目線＝分類 + `projectId`；公司恆常＝分類 + `projectId` 空（**否決**假項目）
- 應收收款走 `Payment`；勿把客戶付款再寫 Ledger INCOME
- 雙入口：`/finance` 與項目頁，同一 server action
- 詳規：`DEVELOPMENT_REPORT.md` §4「Ledger 歸屬設計」

### 項目財務報告 PDF

- `/projects/[id]/finance-report/print`：單項目完整財務清單（報價、已確認後加、應收／收款、Ledger、盈虧摘要）
- 概覽「產生財務報告」＋應收 tab「財務報告」；可下載 PDF／列印
- `src/lib/project-finance-report.ts`；支出／完整入帳仍待 Phase 4 UI

### 項目狀態／封存（無硬刪）

- 列表篩選：進行中（預設）／已完成／已取消／全部
- 財務／管理員可標完成、取消、暫停、重開；不提供刪除項目
- 概覽顯示工作完成度＋應收結清「建議完結」；人手確認才改狀態

### 項目詳情分頁殼

- `/projects/[id]?tab=`：概覽／工作／後加項／日誌／應收／審計（按角色過濾）
- 列表優先；「＋」按鈕展開新增（工作、後加、日誌）
- 使用者：無後加／應收／審計（無報價權限時）
- 報價詳情：有關聯項目時顯示「← 返回項目」
- 概覽「收費進程」：原報價明細＋已確認後加（後加項 tab 仍只做變更流程）

### 角色：使用者 + 新增工作行開關

- `UPDATER` 顯示名改為「使用者」
- `CompanyProfile.updaterCanCreateScheduleItems`（預設開）；用戶設定頁可開關
- 使用者不可見來源報價／訂單號／後加單／應收金額；新增工作受開關＋ server 檢查
- migration `20261208093000_updater_can_create_schedule`

### 財務：按月應收款預算

- `/finance?month=YYYY-MM`：本月／上月／下月到期尚欠＋月初前已逾期
- 與項目 `Receivable.dueDate`、付款通知同一資料源

### WhatsApp：應收查詢／催收／付款通知

- 意圖：`query_receivables`、`query_overdue`、`payment_notice`、`remind_receivables`
- 查詢／付款通知即時回覆；提醒需「確認」；PDF 以 `APP_BASE_URL` 網頁連結（Gateway 僅文字）
- Cron `/api/cron/reminders`：即將到期＋逾期摘要 → 財務／管理員白名單
- 「幫助」：以白名單電話對應用戶角色，只回該角色可用指令說明（`help-guide.ts`）

### 付款通知 Payment Notice

- 項目應收：各期應付日期可改；確認報價時各期自動帶應付日（+7、+37…）
- `/projects/[id]/payment-notice/print`：中英付款通知（已到期未付／未到期餘數）
- 獨立條款（`{{N}}` 工作日）；公司預設 `defaultPaymentNoticeTerms`、`paymentNoticeWorkingDays`
- migration `20261208090000_payment_notice_terms`

### 工作附件 WebP ＋ 單項工作 PDF

- `Attachment.scheduleItemId`：每項工作可上傳施工圖
- 客戶端 PDF／PNG／JPG → WebP（再經 sharp 壓縮）；data URL 存 DB
- `/schedule/items/[id]/print` 工作單 PDF（含詳情＋全部 WebP）
- 項目工作卡片＋全站排程列表「生成 PDF」
- migration `20261208080000_schedule_item_attachments`

### Phase 3b — 全站排程總覽

- `/schedule` 列表＋月曆；篩選月／期間／未來 N 月
- `/schedule/print/list`、`/schedule/print/calendar` PDF
- Schema：`ReminderChannel`、`NotificationRule.channel`、`ReminderDispatchLog.scheduleItemId`／`provider`
- `src/lib/schedule-hub.ts`、`src/lib/reminders/channels.ts`
- migration `20261208070000_schedule_hub_reminder_channels`
- 導航「排程」

### 品牌

- 站名 **deco sys**；Logo `public/brand/deco-sys-logo.jpg`、`src/app/icon.jpg`
- 頂欄 `BrandMark`、登入／首頁、metadata icons  
- PR #7

### 後加單 PDF 手機直屏

- 文件固定 A4 闊；預覽可橫滑  
- `downloadQuotePdfFromElement` 截圖前強制 794px  
- PR #8

### 後加單文件內容

- 結構：名頭／資料／雙方／標題說明／狀態／明細／淨變動／**變更條款**／**備註**／簽署  
- `DEFAULT_CHANGE_ORDER_TERMS`；公司 `defaultChangeOrderTerms`；本單可改  
- PR #6

### 後加單 PDF（變更確認書）

- 待確認亦可下載；版式異於報價  
- 路徑：`/projects/[id]/change-orders/[coId]/print`  
- PR #5

### 後加／減單功能

- ADD／OMIT／CHANGE；確認後調應收（加→新建 OTHER；減→扣未付）  
- `src/app/actions/change-orders.ts`、`ProjectChangeOrderSection`  
- PR #4

### 項目工作排程

- `ScheduleItem`＋kind／location；HKT datetime  
- `ProjectScheduleSection`  
- PR #3｜migration `20261208050000_project_schedule_location_kind`

### 報價 PDF 不印網址

- DOM→PDF，避免瀏覽器 Headers/footers 印出 Railway URL  
- PR #2

### WhatsApp AI 指令骨架

- 白名單→User／`can()`；analyze（LLM 可選＋heuristic）；pending 確認  
- 技能：`create_contact`；`record_payment`／`add_project_update` stub  
- `src/lib/whatsapp/*`、inbound 處理  
- PR #1｜migration `20261208040000_whatsapp_ai_commands`  
- **未做：** Gateway E2E、入帳／日誌真技能、固定指令選單

### 付款期數金額輸入

- 打 `1000` 被 % 反算成 `9.6`：`applyRemainder` 不再用 % 覆寫 head 金額  
- `resyncAmountsFromPercents` 只在 total 變時用  
- 直推 `main`：`c7d8f6d`、`22d63f2`

### Phase 2 打磨（同日／稍早合入 main）

- 期數 %↔金額、尾期餘額、備註灰盒、PIC 不顯示 Role、PDF lab()/oklch 修復  
- 用戶刪除＋WA 白名單、階段負責人、登出、角色矩陣  

---

## 2026-12-07 及更早（摘要）

| 里程碑 | 說明 |
|--------|------|
| Phase 2 大包 | 手機 UI、聯絡人、公司、模版、期數、角色、PDF 基礎（`babbb61`） |
| Phase 1 | 報價→訂單→項目（`cdaaffc`） |
| Railway | Nixpacks Node 20、ensure-admin、部署文件 |
| Phase 0 | Schema、登入、WA stub |

詳見 `git log origin/main`。

---

## 已知缺口／決策備忘

| 項目 | 備忘 |
|------|------|
| 財務頁 | Phase 4 Web 已有收款／Ledger 入帳；WA 暫停 |
| Ledger 歸屬 | 每筆必有 category；projectId 可選關聯；禁止假「公司開支」項目 |
| 後加單確認後改條款 | 故意禁止；只 PENDING 可「改內容」 |
| WA 與 Web 權限 | 同一 `can()`；勿另開 WA 權限表 |
| AI | 可關；heuristic 要能 parse「公司名／聯絡人／電話」分行格式 |
| PDF | 客戶端截圖；中文靠畫面，非 jsPDF 內嵌字型主路徑 |
| deco_sys repo | **不是**本系統延續；本系統是 greenfield `sys2027` |

---

## 下次開工建議 checklist

- [x] Phase 4 Web：`recordPayment`＋`createLedgerEntry`（category 必填；可選 projectId）  
- [x] `/finance` 與項目應收 tab 雙入口  
- [x] WhatsApp `record_payment`／`add_project_update`＋群組路由／排程 digest  
- [ ] **WhatsApp 營運 E2E** — Railway `WA_*`＋Gateway inbound 實機驗證  

- [ ] 可選：財務報告按 category 分組；Ledger 編輯／刪除  

（完成一項就在本檔頂部加一則新日誌。）
