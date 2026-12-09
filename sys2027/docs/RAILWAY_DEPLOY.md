# sys2027 部署到 Railway（逐步）

適用：全新 Railway project + GitHub `deco-pro1234/sys2027`。

---

## 1. 在 Railway 開專案

1. 開 [https://railway.app](https://railway.app) → **New Project**
2. 選 **Deploy from GitHub repo**
3. 授權並選擇 **`deco-pro1234/sys2027`**
4. 分支用 **`main`**（之後 push `main` 會自動 redeploy）

---

## 2. 加 PostgreSQL

1. 在同一個 Project 按 **+ New** → **Database** → **PostgreSQL**
2. 等 DB 變成 Running
3. 回到 **Web 服務**（sys2027）→ **Variables**
4. 按 **Add Variable** → **Add Reference**（或 Connect）
5. 把 Postgres 的 **`DATABASE_URL`** 掛到 Web 服務  
   （變數名必須叫 `DATABASE_URL`，Prisma 才讀得到）

---

## 3. 填環境變數（Web 服務 → Variables）

最少要有：

| 變數 | 說明 | 範例 |
|------|------|------|
| `DATABASE_URL` | 上一步 reference | （自動） |
| `AUTH_SECRET` | 登入 JWT 密鑰，≥16 字元 | 隨機長字串 |
| `SEED_ADMIN_PASSWORD` | 首次 seed 管理員密碼 | 自訂強密碼 |
| `CRON_SECRET` | 之後打催收 cron 用 | 隨機字串 |
| `WA_GATEWAY_BASE_URL` | WhatsApp Gateway | `https://wa-bot-2424242.up.railway.app` |
| `WA_PROJECT_ID` | Gateway 專案 id（管理台 id，亦係 `轉#` 代碼） | `deco1` |
| `WA_PROJECT_TOKEN` | Gateway project token（Phase 5 必填才能出站／同步） | |
| `WA_INBOUND_WEBHOOK_SECRET` | 與 Gateway 註冊 webhook 相同的 HMAC secret | |
| `APP_BASE_URL` | 對外網址（WhatsApp 付款通知／財務連結） | `https://sys2027.up.railway.app` |

可選：

| 變數 | 說明 |
|------|------|
| `PORT` | Railway 通常會自動注入，不用手填 |
| `NODE_ENV` | `production`（一般自動） |

### AI／OpenRouter（可選）

| 變數 | 說明 | 建議 |
|------|------|------|
| `OPENAI_API_KEY` | OpenRouter 或 OpenAI key | `sk-or-v1-…` |
| `OPENAI_BASE_URL` | API 根路徑 | `https://openrouter.ai/api/v1` |
| `OPENAI_MODEL` | 文字（WA／美化／週檢討） | `openai/gpt-4o-mini` |
| `OPENAI_VISION_MODEL` | 圖像 OCR／報價拆解 | `qwen/qwen3-vl-32b-instruct`（OpenRouter→30B-A3B） |

無 key 時：網頁與 WhatsApp 短代號／規則仍可用；OCR 與 AI 過濾停用。  
模型亦可於 **設定 → AI** 覆寫（**唔會**存 API key）。

> 不要把真實密鑰 commit 進 Git。

---

## 4. Build / Start 指令

本 repo 已設好（見 `nixpacks.toml` / `railway.toml` + `package.json`）：

- **Node：** `>=20.9.0`（Next.js 16 要求；已用 `engines` + `nixpacks.toml` 鎖定，避免 Railway 預設 Node 18）
- **Build：** `npm run build`（內含 `prisma generate`）
- **Start：** `npm run start:prod` = `prisma migrate deploy` → `next start`

若 Railway UI 要手動填：

- Build Command: `npm run build`
- Start Command: `npm run start:prod`

若仍出現 Node 18 錯誤：Settings → Build → 確認有用 Nixpacks，或設環境變數 `NIXPACKS_NODE_VERSION=20`。

---

## 5. 產生公開網址

1. Web 服務 → **Settings** → **Networking**
2. **Generate Domain**（會得到 `xxx.up.railway.app`）
3. 等 Deploy 成功（Deployments 綠燈）

---

## 6. 管理員帳號

每次 `start:prod` 會自動：

1. `prisma migrate deploy`
2. `node scripts/ensure-admin.mjs`（建立／更新 `admin@example.com`）
3. `next start`

登入：

- 電郵：`admin@example.com`
- 密碼：Variables 的 **`SEED_ADMIN_PASSWORD`**（未設則 `changeme123`）

改密碼：改 `SEED_ADMIN_PASSWORD` 後 Redeploy 即可。

可选手動（Shell）：`npm run db:ensure-admin`  
完整示範資料（可選）：`npm run db:seed`

---

## 7. 常見問題

| 現象 | 處理 |
|------|------|
| Build 失敗、找不到 Prisma Client | 確認 build 有跑 `prisma generate`（`npm run build` 已包含） |
| Start 失敗 `P1001` / DB | 檢查 `DATABASE_URL` 是否挂到 **Web 服務**，不是只挂在 Postgres |
| Start 失敗 migrate | Deployments → View Logs；確認 `prisma/migrations` 有在 repo |
| 頁面 500、AUTH_SECRET | Variables 補上 ≥16 字元的 `AUTH_SECRET` 後 Redeploy |
| 改了 env 沒生效 | Variables 儲存後按 **Redeploy** |

---

## 8. 建議驗收順序（上線後）

1. 打開公網網址 → `/login`
2. seed 管理員登入
3. `/quotes/new` 建報價 → 接受 → 應跳到 `/projects/...`
4. 沒問題再告訴我，繼續 Phase 2

WhatsApp inbound URL（跟 Gateway 管理台註冊，Whatappbot 指引）：

`https://sys2027.up.railway.app/api/whatsapp/inbound`

⚠️ Gateway 在雲端時 **不可** 填 `http://127.0.0.1:…`／localhost——閘道打唔到你家機。必須用上面公開 HTTPS。

管理台：`https://wa-bot-2424242.up.railway.app/admin/`  
現行專案 id：`deco1`（用戶可用 `轉#deco1`；name 可為 `deco_pro1`）  
建立／輪換後把一次顯示的 `token`／`inboundWebhookSecret` 填入 Railway 的 `WA_PROJECT_TOKEN`／`WA_INBOUND_WEBHOOK_SECRET`（切勿貼到 chat／git）。

設定頁「設定 → WhatsApp」可同步 routing／探測 health。Cron：

`POST /api/cron/reminders`（`Authorization: Bearer <CRON_SECRET>`）→ 應付應收日報＋財務變動日報＋排程群組 D-7 預告＋未完成事項日報。

`POST /api/cron/ops-review`（同上 secret；建議每週一）→ 聚合運作日誌產出上週檢討報告（無 OpenAI 則僅統計）。  
另有寫入即推（唔經 cron）：排程／日誌 → 群組；報價／後加／封存／收支／用戶變動 → 財務員或管理員 DM（`src/lib/reminders/event-notify.ts`）。

正式接駁文件：`docs/reference/whatappbot-integration-guide.pdf`
