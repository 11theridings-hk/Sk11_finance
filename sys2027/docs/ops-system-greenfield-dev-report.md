# 工程作業系統 — 完整開發報告（Greenfield）

**版本：** v1.1 規劃稿（已對接 WhatsApp Gateway 第三方接入指南）  
**日期：** 2026-12-07（Hong Kong）  
**性質：** 重新開發一套專案，**不是**優化現有 deco_sys 項目管理功能。  
**WhatsApp 來源：** 《WhatsApp Gateway Third-party integrators／第三方業務專案接入指南》（PDF，Cloud Gateway `wa-bot-2424242.up.railway.app`）。

---

## 0. 背景與決策

### 0.1 現況結論

試運行使用率低，主因是輸入項目／工種分類操作過複雜。決定放棄以「複雜項目管理」為核心的產品形態。

### 0.2 產品一句話

> 獨立報價 → 確認後轉正式訂單並開立項目；項目內以地產式更新＋完整日誌記錄一切；財務打通報價／訂單／後加單／收款／收支並產出應收／已收／支出總結；提醒經規則引擎投遞至外部 WhatsApp 轉駁；長期以系統紀錄驅動 AI 協助報價與時序草稿。

### 0.3 關鍵決策

| 決策項 | 結論 |
|--------|------|
| 現有項目管理（分類樹／重型分組／複雜待辦） | 放棄作為主產品；不優化延續 |
| 開發方式 | 推倒產品與資料模型，重新開發 |
| 技術底座 | 可精選重用：登入思路、附件、PDF 字型、部署、提醒冪等概念 |
| WhatsApp | 不自建收發；對接 Cloud Gateway（契約已見第三方接入指南） |
| AI 全庫學習 | 北極星願景；v1 只預留資料，v2+ 以 RAG 落地 |

---

## 1. 目標用戶與不做清單

### 1.1 目標用戶

- **管理者：** 報價、轉單、收款、財務總結、催收規則  
- **工作人員：** 項目動態、現場更新、查看排程／提醒  
- 客戶自助入口：**不在 v1**

### 1.2 明確不做（v1）

- 多層工種／WBS 分類樹  
- 重型項目管理（複雜 checklist／分組權限矩陣）  
- 本系統內嵌 WhatsApp Session／Cloud API  
- 全自動無確認出單的 AI  
- 完整會計總帳／薪資（除非另開範圍）

---

## 2. 四大產品能力

### 2.1 文件生成（報價／正式訂單／後加單＋AI 協助）

| 文件 | 角色 | 關鍵行為 |
|------|------|----------|
| 報價單 | 獨立板塊；未確認可不開項目 | 起草、版本、PDF、AI 輔助（後期） |
| 正式訂單 | 報價確認後產生 | 建立訂單並開立項目，回溯報價 ID |
| 後加單 | 項目進行中增／減／改 | 影響應收與財務總結，寫入日誌 |

**AI 協助邊界：** 草擬明細、說明、條款；金額與「確認轉單」必須人工確認。

### 2.2 項目與收款管理（地產式更新＋完整日誌）

成員可對項目發佈更新（進度、變更、最新消息、附件），類似地產 CRM 動態牆。系統同時自動記錄所有結構化變更，合成由初至終的完整更新日誌。

| 層 | 實體 | 說明 |
|----|------|------|
| 人手動態 | `ProjectUpdate` | 作者、時間、內容、附件、可選可見範圍 |
| 系統審計 | `AuditEvent` | 建項、轉單、後加單、改金額、收款、改期、改負責人等；不可捏造語意刪改 |

收款管理同理：應收建立、部分／全額收款、改期、豁免皆入同一時間軸（可篩「只看財務」）。

### 2.3 財務管理

| 條款 | 要求 | 設計要點 |
|------|------|----------|
| a | 收支輸入可選項目；項目頁亦可入帳 | 單一 `LedgerEntry`，雙入口 |
| b | 綜合報價／正式訂單／後加單／收款／雜項；報價獨立，確認後轉訂單並建項目 | `Quote → Order + Project` 狀態機 |
| c | 項目成立後彙集相關收支，產出應收、已收、支出總結 | 項目財務儀表板＋下鑽明細 |
| d | 到期應收、到期排程／被忽略未完成工作 → 提醒（WhatsApp 經轉駁） | 統一提醒引擎＋規則；出站走轉駁 |

**金額邏輯（簡式）：**

```text
應收 ≈ 正式訂單金額 + 已確認後加(加) − 已確認後加(減)
已收 = 該項目 Payment 合計
未收 = 應收 − 已收
支出 = 掛該項目的支出 LedgerEntry
毛利粗算 = 已收（或應收）− 支出（產品可選口徑）
```

### 2.4 WhatsApp（Cloud Gateway 第三方接入 — 已對照正式指南）

本系統**只經 HTTPS 契約**接入既有 WhatsApp Multi-Project Gateway；**不要**自建第二個 WA Web／Baileys／Business API client，也不要打 `/v1/agent/*`。

#### 系統模型

```text
[本業務系統] --HTTPS + Bearer project token--> [Cloud Gateway]
                                                    |
                                         Postgres queue / routing / sticky
                                                    v
                                         [Local Agent on home PC]
                                                    |
                                         WhatsApp Web（單一號碼）
```

| 組件 | 角色 |
|------|------|
| Cloud Gateway | 路由、出站佇列、專案註冊、HMAC inbound webhook |
| Local Agent | 本機 wwebjs；heartbeat／inbound／lease-ack |
| 本業務專案 | 收 webhook；用 `POST /v1/messages` 回覆／主動出站 |

| 項目 | 值 |
|------|-----|
| Gateway | `https://wa-bot-2424242.up.railway.app` |
| Health | `GET /v1/health`（無需 auth；需 `agent.connected=true`） |
| Admin UI | `/admin/` |
| 參考 | `packages/contracts`、`packages/demo-project`（Gateway repo） |

**互動模式：** 業務專案**不 poll** 出站佇列。使用者發 WA → agent → gateway 路由 → `POST` 本系統 webhook（HMAC）→ 業務邏輯 → `POST /v1/messages` → gateway 佇列 → agent lease → WhatsApp。

#### 接入步驟（本系統必須完成）

1. **建立專案（Admin）**  
   `POST /v1/admin/projects` + `Authorization: Bearer <ADMIN_API_KEY>`  
   欄位：`id`（`^[a-z0-9][a-z0-9_-]{0,63}$`，同時是 sticky `轉#CODE`）、`name`、`inboundWebhookUrl`（公開 HTTPS 絕對 URL）。  
   可選：`inboundWebhookSecret`（≥8）、`token`（≥16）、`rateLimitPerMinute`。  
   **201 只顯示一次** `token` + `inboundWebhookSecret`，立刻存入 secrets（勿 commit）。重複 id → `409 project_exists`。

2. **Inbound webhook**  
   實作 `POST /…/inbound`：驗 HMAC（見下）；約 8 秒內回 2xx；用 `eventId` 去重。

3. **路由白名單**  
   `PUT /v1/routing` + Bearer **project token**（全量替換 snapshot）：

   ```json
   {
     "allowedPhones": ["85291110001"],
     "groups": [{ "jid": "120363xxxxxx@g.us", "label": "Finance", "enabled": true }]
   }
   ```

   - 電話：可多專案並列（multi-eligible + sticky `轉#`）  
   - 群組：跨 active 專案**互斥**；重疊 → `409 routing_conflict`  
   - 空陣列會清掉 snapshot，勿誤觸  
   - 讀取：`GET /v1/routing`

4. **出站發送**  
   `POST /v1/messages`：

   ```json
   {
     "to": "85291110001",
     "text": "【尾數提醒】…",
     "idempotencyKey": "receivable:abc:due-1d:2026-12-08",
     "priority": "system"
   }
   ```

   | 欄位 | 必填 | 說明 |
   |------|------|------|
   | `to` | 是 | 純數字電話（無 `+`，例 `85291110001`）或完整群組 JID `…@g.us` |
   | `text` | 是 | 非空；agent 約截斷 4000 字 |
   | `idempotencyKey` | 是 | 對 `(projectId, key)` 冪等 |
   | `priority` | 否 | `conversation` \| `system` \| `broadcast`（預設 `system`） |

   201 新建／200 同 key 已存在。狀態：`GET /v1/messages/:id` → `queued` \| `leased` \| `sent` \| `failed` \| `dead`。  
   **出站僅 text**；沒有 URL／圖檔出站 API。

5. **Sticky 轉#**  
   使用者 DM `轉#<projectId>` 綁定電話→專案；`轉#列表` 列出可用 code。群組忽略切換。多 eligible 且無 sticky → **不打 webhook**，gateway 提示選專案。

#### Inbound HMAC（本系統必做）

| Header | 值 |
|--------|-----|
| `Content-Type` | `application/json` |
| `x-wa-timestamp` | Unix seconds 字串 |
| `x-wa-signature` | hex HMAC-SHA256 |

```text
signature = hex(HMAC_SHA256(
  secret = inboundWebhookSecret,
  message = `${timestamp}.${rawBodyUtf8}`
))
```

驗證：`|now−ts| ≤ 300`；對**原始 UTF-8 body**（勿重新 serialize）算 HMAC；timing-safe 比對。

Inbound body 摘要：`eventId`、`projectId`、`chatType`、`chatId`、`senderPhone`、`text`、`timestamp`、`raw`（可含媒體；白名單 MIME、≤5MB；優先 `raw.media.url`）。  
2xx ≈ 已送達；非 2xx／超時記 failure；**無文件化自動重送** → 本系統必須對 `eventId` 冪等。

#### Secrets／環境變數（本系統）

| Env | 意義 |
|-----|------|
| `WA_GATEWAY_BASE_URL` | `https://wa-bot-2424242.up.railway.app` |
| `WA_PROJECT_ID` | 與 gateway project id 相同 |
| `WA_PROJECT_TOKEN` | Bearer（出站／routing） |
| `WA_INBOUND_WEBHOOK_SECRET` | HMAC secret |
| （ops）`ADMIN_API_KEY` | 僅建立／管理專案時使用；勿進前端 |

#### 禁止事項（對本系統開發約束）

1. 同一號碼再開第二個 WA client  
2. 跨專案共用 token／webhook secret  
3. 多 eligible 時假設電話獨占  
4. 搶已被其他 active 專案綁定的群組 JID  
5. 從業務專案打 `/v1/agent/*`  
6. 無意清空時 `PUT` 空 routing  
7. 期待出站 URL／媒體  
8. 把 local-agent／demo-project 當本業務服務部署  

#### 建議首批業務規則（仍由本系統定義）

訂金／尾數到期前 N 日、當日、逾期；項目重要狀態／後加單確認（可開關）；工作到期未完成／被忽略排程。每則出站對應一個 `idempotencyKey`，並寫入 `ReminderDispatchLog`（對齊 gateway message id／狀態）。

#### 已知缺口（規劃時需接受）

| Gap | 影響 |
|-----|------|
| Outbound media 僅 text | 催收／通知只能純文字；PDF 連結需另開可公開 URL 再貼在 text（若產品需要） |
| Webhook 無文件化自動重送 | 入站處理必須冪等；失敗靠監控 |
| Text ~4000 | 長報價摘要需截斷或分拆訊息 |

---

## 3. 端到端流程

```text
報價板塊（獨立）
    │ 人工確認
    ▼
正式訂單 ──► 建立項目
    │
    ├── 後加／減單
    ├── 成員動態 + 系統審計日誌（完整時間軸）
    ├── 收款（訂金／進度／尾數…）
    └── 收支（可從總覽或項目頁入帳）
            │
            ▼
     項目財務總結（應收／已收／支出）
            │
            ▼
     提醒引擎（規則）→ 白名單 → WhatsApp 轉駁

（未來）全庫結構化紀錄 → RAG → AI 報價／時序草稿（人工確認）
```

---

## 4. 建議領域模型（全新 Schema）

| 實體 | 用途 |
|------|------|
| User / Role / Membership | 管理者、工人；項目成員 |
| Quote + QuoteLine + versions | 獨立報價 |
| Order | 正式訂單（可由報價轉換） |
| Project | 執行容器（由訂單建立） |
| ChangeOrder + lines | 後加／減／改 |
| ProjectUpdate | 成員動態／消息 |
| AuditEvent | 系統自動變更日誌 |
| Receivable / Payment | 應收與實收 |
| LedgerEntry | 收支；可選 projectId |
| ScheduleItem（可選 v1/v2） | 排程／當日事項 |
| WhatsAppTarget | 白名單：純數字 phone 或群組 JID `…@g.us`（同步至 Gateway routing） |
| NotificationRule | 事件類型、提前天數、收件策略、priority |
| ReminderDispatchLog | 本機冪等 key＋Gateway message id／狀態 |
| Attachment | 多型掛載文件與現場圖 |

**與舊系統：** 不遷移複雜分組／工種框架／重型待辦。歷史資料以匯出或只讀封存處理；新專案 schema 從頭設計。

---

## 5. 資訊架構（建議畫面）

| 模組 | 主要畫面 |
|------|----------|
| 報價 | 列表／編輯／PDF 預覽／確認轉訂單 |
| 項目 | 總覽、動態＋日誌、後加單、收款、收支、財務總結 |
| 財務 | 全局收支、應收帳齡、雜項、項目篩選 |
| 提醒／WhatsApp | 規則、白名單、發送紀錄 |
| 日曆（可選分期） | 月曆＋當日清單（TimeTree 感） |
| 管理 | 用戶、角色、基本設定、轉駁 API 設定 |

項目詳情刻意只保留少數主 Tab，避免重蹈「分類過重、操作過複雜」。

---

## 6. AI 願景與落地邊界

**長期想法：** 利用報價、項目內容、更新日誌與所有業務紀錄，在使用者生成報價或用輸入框描述工作時，協助生成報價單與時序編排。現階段為想法，尚無必須一次落地的訓練方案。

| 階段 | 做法 |
|------|------|
| v1 | 結構化存檔＋預留「AI 草稿」入口位置；不做全庫訓練 |
| v2 | RAG：檢索同類報價／日誌 → 生成草稿；人工確認 |
| v3+ | 日誌摘要、後加單建議；資料足夠才評估微調 |

**原則：** 不做「一開始就用全部訊息微調模型」。優先檢索增強生成（RAG）＋權限隔離＋人機共稿。

---

## 7. 技術建議（新專案）

### 7.1 建議堆疊

- Web：Next.js（App Router）+ TypeScript  
- DB：PostgreSQL + Prisma  
- PDF：jsPDF／中文字型方案  
- 排程：Cron → 提醒引擎 → 轉駁 HTTP API  
- 部署：Railway 或同等容器平台  

### 7.2 整合重點

- WhatsApp Gateway：依 §2.4 正式契約（routing snapshot、HMAC inbound、`POST /v1/messages`）  
- 電話格式：純數字無 `+`；群組：完整 `…@g.us` JID  
- 白名單：本系統 UI 維護後，同步 `PUT /v1/routing`（全量替換）  
- 審計日誌不可變（或只允許更正附註）  
- 報價→訂單→項目 事務一致性  

### 7.3 出站 Payload（對齊 Gateway 契約）

單次一則 `to`（電話或群組 JID）；群發由本系統對多個 target 各打一次並各用獨立 `idempotencyKey`。

```json
{
  "to": "85291110001",
  "text": "【尾數提醒】項目 A 尾數 HKD 12,000 明日到期",
  "idempotencyKey": "receivable:abc:due-1d:2026-12-08",
  "priority": "system"
}
```

可選：`GET /v1/messages/:id` 輪詢至 `sent`／`failed`／`dead`，回寫 `ReminderDispatchLog`。

### 7.4 v1 WhatsApp 實作清單（本業務專案）

| # | 工作 |
|---|------|
| 1 | 向 ops 取得 `ADMIN_API_KEY`；註冊 project；安全存放 token／webhook secret |
| 2 | 公開 `POST /api/whatsapp/inbound`（HMAC＋eventId 去重） |
| 3 | Admin UI：同步電話／群組白名單 → `PUT /v1/routing` |
| 4 | 提醒引擎 → `POST /v1/messages`＋本地 DispatchLog |
| 5 | 冒煙：health、routing、出站 sent、入站簽名、群組 409 衝突 |

---

## 8. 分期計劃

| 期次 | 範圍 | 成功標準 |
|------|------|----------|
| **v1** | 報價→訂單→項目；後加單；動態＋審計日誌；收支／收款；項目財務總結；站內提醒；WhatsApp：**註冊專案＋routing＋出站催收＋HMAC inbound 骨架**（可先只記 log／簡單指令） | 可完成一單從報價到 WhatsApp 催收閉環 |
| **v2** | AI 報價／時序草稿（RAG）；更完整規則；簡易日曆／當日事項；追蹤 `GET /v1/messages/:id` 送達狀態 | 起草效率明顯提升；催收可追蹤 |
| **v3** | 入站業務指令（若需要）；更深 AI；可選客戶連結；文字內嵌可公開文件連結（因無出站媒體） | 觸達與自動化覆蓋日常營運 |

---

## 9. 舊系統處置

| 選項 | 說明 |
|------|------|
| 只讀封存（建議） | 舊站只讀 30–60 日，新系統為唯一寫入端 |
| 並行短期 | 僅當仍有帳務依賴；避免雙寫 |
| 直接停用 | 需確認無人依賴舊帳本與舊項目資料 |

公帳／私帳／薪金：若試用亦低使用，v1 不納入；收支以新 `LedgerEntry`（可掛項目）取代「雙帳本產品」心智。

---

## 10. 風險

| 風險 | 緩解 |
|------|------|
| 範圍膨脹重回複雜 PM | 死守不做清單；項目 UI 少 Tab |
| Gateway Local Agent 離線 | 出站前檢查 `GET /v1/health`；失敗入重試／告警 |
| 群組 routing_conflict | UI 提示群組已被其他專案占用；勿強搶 |
| 多專案電話無 sticky | 文件化教使用者 `轉#<id>`；否則入站不達 |
| 無出站媒體／無 webhook 自動重送 | 純文字＋冪等；監控 delivery failure |
| AI 過早承諾 | v1 只預留；對外話術為「草稿協助」 |
| 雙系統混亂 | 明確切日與只讀策略 |
| 催收擾民 | 規則可關、頻率上限、白名單審核 |

---

## 11. 待拍板（進入詳細設計／開工前）

| # | 問題 | 建議預設 |
|---|------|----------|
| 1 | v1 是否包含日曆（月曆＋當日）？ | 可放到 v2；v1 先金錢＋日誌＋提醒 |
| 2 | 舊站：只讀並行或可用即切？ | 只讀封存 30–60 日 |
| 3 | 新專案：新 repo 還是 monorepo 新 app？ | 新 repo 或同 org 新服務，界線最清 |
| 4 | Gateway project `id`（轉# code）命名？ | 建議短碼如 `deco-ops`／`ops`（符合 id 正則） |
| 5 | 向 ops 取 `ADMIN_API_KEY`／專案 token 的負責人？ | 開工前取得並存 Railway secrets |
| 6 | v1 入站要做業務指令，還是只驗簽＋記 log？ | 建議先驗簽＋記 log；指令放 v2/v3 |

---

## 12. 下一步

確認本報告方向後，進入 **v1 詳細設計**（畫面線框、狀態機、ER、API 清單、轉駁介面定稿），再開始全新專案實作。

---

*文件狀態：完整開發報告彙整稿 · 非實作規格定稿*
