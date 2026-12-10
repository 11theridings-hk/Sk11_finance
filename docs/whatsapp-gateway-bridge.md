# WhatsApp 閘道（Whatappbot）

現階段主渠道：[Whatappbot](https://github.com/11theridings-hk/ws21223344) 雲端閘道 + 家用 iMac 上已配對的 local-agent。  
業務邏輯留在 SK11。Whatappbot 倉庫不要加 SK11 指令。

Meta Cloud API（`/api/webhooks/whatsapp`）**保留**。`WHATSAPP_PROVIDER=cloud` 可切回官方通道。

舊 [WS-BOT](https://github.com/11theridings-hk/WS-BOT) 路徑已停用。不要在 iMac 重裝或啟動 WS-BOT，也不要重啟已經配對好的 Whatappbot local-agent。

## 架構

```
用戶 WhatsApp
    → local-agent（iMac，只向雲端租用出站任務，沒有本機 /api/send）
    → POST {WA_GATEWAY_BASE_URL}/v1/agent/inbound
    → 雲端閘道依專案路由轉發
    → POST https://<SK11>/api/webhooks/whatappbot
       （x-wa-timestamp + x-wa-signature）
    → SK11 處理指令
    → POST {WA_GATEWAY_BASE_URL}/v1/messages
    → local-agent 租用並發回 WhatsApp

提醒等出站同樣是 POST /v1/messages，不是舊的 /api/send。
```

雲端閘道（已部署）：`https://wa-bot-2424242.up.railway.app`  
健康檢查：`GET /v1/health`（無需登入）。管理台：`/admin/`。

## 環境變數（設在 SK11 的部署，例如 Railway 網站服務）

不要把 token、webhook secret 或 `.env` 寫進 git。下面只列名稱。

```env
WHATSAPP_PROVIDER=gateway
WA_GATEWAY_BASE_URL=https://wa-bot-2424242.up.railway.app
WA_PROJECT_ID=sk11
WA_PROJECT_TOKEN=<Whatappbot 建立專案時顯示一次的 token>
WA_INBOUND_WEBHOOK_SECRET=<同一個專案的 inboundWebhookSecret>
WHATSAPP_ALLOWED_PHONES=8529xxxxxxx
WHATSAPP_REMINDER_PHONES=8529xxxxxxx
```

| 變數 | 說明 |
|------|------|
| `WHATSAPP_PROVIDER` | `gateway`（Whatappbot）\| `cloud`（Meta）\| `auto`（預設）。`auto`：有閘道 URL **和** `WA_PROJECT_TOKEN` 就用閘道 |
| `WA_GATEWAY_BASE_URL` | 雲端閘道根 URL，無尾斜線。未設時才讀舊名 `WHATSAPP_GATEWAY_URL`，值必須改成上面的雲端網址，不能再指舊 tunnel |
| `WA_PROJECT_ID` | 閘道專案 id，建議 `sk11`。入站 `projectId` 不符則略過。多專案電話要用 `轉#sk11` 切過來 |
| `WA_PROJECT_TOKEN` | 專案 Bearer，用於 `POST /v1/messages`、`GET/PUT /v1/routing`。在 Whatappbot `/admin/` 建立或輪換專案時只顯示一次 |
| `WA_INBOUND_WEBHOOK_SECRET` | 驗證 `x-wa-signature`。與 token 一起簽發，不是同一個值 |
| `WHATSAPP_ALLOWED_PHONES` | SK11 回覆白名單的環境後備。管理後台可覆寫。閘道另有一份路由白名單，見下方「同步路由」 |
| `WHATSAPP_REMINDER_PHONES` | 每日提醒私人號碼（只影響出站，不自動加入閘道路由） |

### 舊變數

| 舊名 | 現在 |
|------|------|
| `WHATSAPP_GATEWAY_URL` | 可留作 `WA_GATEWAY_BASE_URL` 的別名，但值要改成雲端閘道。空著並改設 `WA_GATEWAY_BASE_URL` 更清楚 |
| `WHATSAPP_BRIDGE_SECRET` | **停用**。不要拿它當 `WA_PROJECT_TOKEN` 或 webhook secret。設了 Whatappbot 之後，舊端點 `POST /api/internal/whatsapp/inbound` 會回 **410**。請從部署環境刪掉此變數 |

Meta 變數（`WHATSAPP_VERIFY_TOKEN`、`WHATSAPP_ACCESS_TOKEN`、`WHATSAPP_PHONE_NUMBER_ID`、`WHATSAPP_APP_SECRET`）維持原樣，只在 `WHATSAPP_PROVIDER=cloud` 時使用。

## 把現有部署指到新閘道

1. 在 Whatappbot 管理台（`https://wa-bot-2424242.up.railway.app/admin/`）確認有一個專案（建議 id `sk11`），狀態 active。  
   `inboundWebhookUrl` 設成 SK11 的公開網址：

   `https://<SK11 網域>/api/webhooks/whatappbot`

   例：`https://sk11finance.up.railway.app/api/webhooks/whatappbot`

2. 把該專案的 token 與 `inboundWebhookSecret` 填進 SK11 的 `WA_PROJECT_TOKEN`、`WA_INBOUND_WEBHOOK_SECRET`。只在建立或輪換時看得到明文。

3. SK11 設上表的 `WHATSAPP_PROVIDER`、`WA_GATEWAY_BASE_URL`、`WA_PROJECT_ID`。重新部署或重啟 **SK11**，不要動 iMac 上的 local-agent。

4. 同步路由（否則閘道不會把私訊轉給 SK11）：  
   管理後台 → WhatsApp → **同步白名單到 Whatappbot**。  
   這會 `PUT /v1/routing`，內容是 SK11 白名單（後台或 `WHATSAPP_ALLOWED_PHONES`）以及已儲存的提醒群組。  
   若 SK11 兩邊都還沒設定，按鈕會略過，避免空清單清掉雲端白名單。  
   也可以在 Whatappbot 管理台的路由頁直接填允許電話。群組 JID 若與另一個 active 專案重複，閘道回 **409** `routing_conflict`。  
   SK11 同步會**略過衝突群組並仍寫入電話白名單**（不會從其他專案搶群組）；畫面上會顯示略過原因。

5. 同一支電話若還掛在別的 active 專案（例如 demo），閘道不會把第一則私訊轉給 SK11，而會請用戶 `轉#sk11`。在管理台確認這支電話只屬於 `sk11`，或先發 `轉#sk11`。

## 怎樣算接通

1. 健康檢查（不用 token）：

   ```bash
   curl -sS https://wa-bot-2424242.up.railway.app/v1/health
   ```

   `gateway.status` 為 `up`，`agent.connected` 為 `true`。管理後台 WhatsApp 分頁也會顯示同一狀態（只顯示主機名，不顯示 token）。

2. 收訊：用白名單裡的手機傳私訊 `幫助` 給 local-agent 已登入的 WhatsApp。  
   SK11 管理後台「進出訊息監測」應出現 IN，接著 OUT。  
   非白名單保持沉默（IN 可能是 DENIED，不會排隊回覆）。  
   群組訊息不跑指令。

3. 發訊：回覆與每日提醒都是 `POST /v1/messages`（回覆 `priority=conversation`，提醒 `priority=broadcast`）。  
   監測裡 OUT 為 OK，且帶閘道 job id，即表示已排隊。手機收到訊息即表示 agent 已租用並送出。  
   可用專案 token 查狀態（不要把 token 貼到日誌或 git）：

   ```bash
   curl -sS "$WA_GATEWAY_BASE_URL/v1/messages/<job-id>" \
     -H "authorization: Bearer $WA_PROJECT_TOKEN"
   ```

   `message.status` 由 `queued` → `sent`。長時間停在 `queued` 時看健康檢查的 `agent.connected`，不要重啟已配對的 agent 當作第一個動作。

入站簽名是 hex HMAC-SHA256，字串為 `` `${x-wa-timestamp}.${rawBody}` ``，密鑰是 `WA_INBOUND_WEBHOOK_SECRET`。時間差超過 300 秒會 401。SK11 先回 200，再在回應送出後處理指令並排隊回覆（閘道等待 webhook 約 8 秒，不會把 HTTP 回應正文當作 WhatsApp 回覆）。

## 白名單與群組

白名單仍在 **SK11 管理後台 → WhatsApp**（`SystemSetting` `whatsapp.allowed_phones`）。未寫入後台時，入站回覆檢查沿用 `WHATSAPP_ALLOWED_PHONES`。  
閘道路由是另一層：電話不在專案 `allowedPhones` 時，webhook 根本不會打到 SK11。儲存白名單或按「同步白名單到 Whatappbot」會把 SK11 清單推上去。

提醒群組同樣在管理後台（`whatsapp.reminder_groups`），存 `…@g.us`。  
Whatappbot **沒有**舊 WS-BOT 的 `GET /api/groups`。畫面上的「讀取閘道已登記群組」是 `GET /v1/routing`，只看到已經寫進路由的群組。新群組請手動輸入 JID，儲存後會 `PUT` 回去。  
每日提醒 cron 發到 `WHATSAPP_REMINDER_PHONES` **與** 此群組清單。群組只作出站推播。

## LLM（未改）

仍用 `OCR_API_KEY` + `OCR_API_BASE_URL`，模型變數照舊：

```env
WHATSAPP_LLM_ENABLED=true
WHATSAPP_LLM_INBOUND=true
WHATSAPP_LLM_OUTBOUND=true
WHATSAPP_LLM_MODEL=deepseek/deepseek-v4-pro-0813
WHATSAPP_LLM_MIN_CONFIDENCE=0.55
WHATSAPP_EXPORT_TTL_MS=1800000
APP_BASE_URL=https://sk11finance.up.railway.app
```

傳圖 OCR 入數仍暫緩。只有文字會走指令；沒有文字的媒體訊息會略過、不回覆。

## 相關

- Meta Webhook（保留）：[`whatsapp-webhooks.md`](./whatsapp-webhooks.md)
- 互動路線：[`whatsapp-interaction-roadmap.md`](./whatsapp-interaction-roadmap.md)
- Whatappbot API：該倉庫 `docs/api.md`、`docs/onboarding-project.md`（不要在那裡加 SK11 業務）
