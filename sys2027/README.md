# deco sys（sys2027）— 工程作業系統

Greenfield 專案：**報價 → 正式訂單 → 項目（動態／排程／後加單）→ 財務 → WhatsApp Gateway 催收**。

不是舊 deco_sys 項目管理的延續。

| 文件 | 用途 |
|------|------|
| [`docs/DEVELOPMENT_REPORT.md`](docs/DEVELOPMENT_REPORT.md) | **開發報告**：計劃、分期現況、架構、下一步 |
| [`docs/DEVELOPMENT_LOG.md`](docs/DEVELOPMENT_LOG.md) | **開發日誌**：逐日／逐 PR，方便接續 |
| [`docs/SHIPPING_ROADMAP.md`](docs/SHIPPING_ROADMAP.md) | 精簡路線圖 |
| [`docs/ops-system-greenfield-dev-report.md`](docs/ops-system-greenfield-dev-report.md) | 早期產品規格 |
| [`docs/RAILWAY_DEPLOY.md`](docs/RAILWAY_DEPLOY.md) | Railway 部署 |

## Stack

- Next.js 16 (App Router) + TypeScript + Tailwind CSS v4
- PostgreSQL + Prisma 6
- jose session auth
- WhatsApp via external Cloud Gateway (HTTPS only)

## Setup（本機）

```bash
cp .env.example .env
# fill DATABASE_URL, AUTH_SECRET, WhatsApp secrets

npm install
npx prisma migrate deploy
npm run db:seed
npm run dev
```

## Deploy（Railway）

逐步說明：[`docs/RAILWAY_DEPLOY.md`](docs/RAILWAY_DEPLOY.md)

摘要：連 GitHub `main` → 加 PostgreSQL → 掛 `DATABASE_URL` → 設 `AUTH_SECRET` 等 → Generate Domain。  
`start:prod` 會自動 `prisma migrate deploy` + ensure-admin。部署後可再跑一次 `npm run db:seed`。

Default seed admin: `admin@example.com` / `changeme123` (or `SEED_ADMIN_PASSWORD`).

## Roles

| 角色 | 能力 |
|------|------|
| ADMIN | 全部權限 |
| FINANCE | 除公司／用戶設定及 WhatsApp，其餘全部開放 |
| QUOTER | 除公司／用戶設定、收款、財務、WhatsApp，其餘全部開放 |
| UPDATER（顯示名：使用者） | 項目工作檢視／更新；無報價／金額／後加單；新增工作行可由用戶設定開關 |

## WhatsApp Gateway

1. Ask ops for `ADMIN_API_KEY`, register project on Gateway with public `https://<host>/api/whatsapp/inbound`.
2. Store `WA_PROJECT_TOKEN` + `WA_INBOUND_WEBHOOK_SECRET` in env.
3. Maintain local `WhatsAppTarget` rows, then sync with `PUT /v1/routing` (helper in `src/lib/whatsapp/gateway.ts`).
4. Cron: `POST /api/cron/reminders` with `Authorization: Bearer $CRON_SECRET`.

Do **not** open a second WhatsApp Web client in this app.

## Scripts

| Script | Purpose |
|--------|---------|
| `npm run dev` | Local Next.js |
| `npm run build` | Production build |
| `npm run start:prod` | migrate + ensure-admin + next start |
| `npm run db:migrate` | `prisma migrate dev` |
| `npm run db:seed` | Seed admin + sample quote |
| `npm run db:generate` | `prisma generate` |

## Shipping phases (UI each time)

詳情與驗收：[`docs/DEVELOPMENT_REPORT.md`](docs/DEVELOPMENT_REPORT.md)｜精簡表：[`docs/SHIPPING_ROADMAP.md`](docs/SHIPPING_ROADMAP.md)

| Phase | Status |
|-------|--------|
| 0 Skeleton | Done |
| 1 Quote → Order → Project | Done |
| 2 Mobile + PDF + installments + contacts + company + templates + 4 roles + branding | Done |
| 3 Schedule + change-order（含 PDF／條款） | Done |
| 3b Schedule hub（列表／月曆／雙 PDF／提醒預留） | Done |
| 4 Receivables + ledger（分類＋可選項目） | **Web done**；WA 暫停至本 Phase 後 |
| 5 WhatsApp collection + AI commands | Partial（骨架＋新建聯絡人） |
