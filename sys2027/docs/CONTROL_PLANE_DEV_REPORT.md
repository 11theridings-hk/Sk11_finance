# 多租戶中央控制台：開發報告與路向

**版本：** v1  
**日期：** 2026-12-09（Asia/Hong_Kong）  
**狀態：** 規劃／預留入口；**不在本階段實作總台產品**  
**相關：** `docs/MODULE_ENTITLEMENTS_HANDBOOK.md`（單實例板塊開通）

---

## 1. 背景與結論

### 現況

- 每位客戶獨立一個 sys2027 實例（獨立 Server／獨立 DB）。
- 單實例用 `/super/login` + `PLATFORM_ADMIN_TOKEN` 管理板塊（`finance`／`quotes-ops`／`whatsapp`）。
- 客戶數量上升時，逐站登入開關／續期會變得難以營運。

### 拍板方向（本報告）

| 議題 | 決策 |
|------|------|
| 何時做總台 | **需求變大再做**；現階段只寫路向 + 預留入口 |
| 總台形態 | **另外獨立專案／獨立部署**（建議名：`deco-ops`），不塞進客戶站 UI |
| 影響現網 | **預設零影響**：未設管理 token 時行為與而家完全相同 |
| 資料隔離 | 維持「一客一站一庫」；總台**不**合併客戶業務 DB |
| 收費 | 繼續線下；總台可做續期提醒，**不做**支付通道（與板塊手冊一致） |

**一句話：** 總台是遙控多個獨立實例的營運系統；不是把所有客戶合成一個大系統。

---

## 2. 為什麼「另外獨立」就不會影響個體運作

```
┌────────────────────┐         可選 API（有 token 才開）
│  deco-ops（總台）   │ ─────►  客戶 A sys2027
│  只給供應商用       │ ─────►  客戶 B sys2027
└────────────────────┘ ─────►  客戶 C …
         │
         └─ 自己的 DB：租戶清單、到期日、通知紀錄
```

- 客戶站日常流量、登入、報價／財務／WhatsApp **不經過**總台。
- 總台掛了、未部署、或某站未設 `INSTANCE_MANAGEMENT_TOKEN` → 該站照常；本地 `/super` 仍可用作後門。
- 因此：**總台開發／故障 ≠ 客戶站停擺**。

---

## 3. 要不要現在改每一個專案？

### 建議：現在只留「薄入口」，不必改業務邏輯

| 做法 | 優點 | 代價 |
|------|------|------|
| A. 而家完全唔改碼，將來總台上線再一次 deploy 全客 | 現在零工 | 將來要對**所有**在線實例再發一版「管理 API」 |
| B. **而家留只讀／可選管理 API stub**（未設 token＝關閉） | 將來總台接線時，舊站已有同一路徑；多數只需設 env | 一次極小加性改動（本報告隨附） |

**採納 B（預留入口）。**  
未設定 `INSTANCE_MANAGEMENT_TOKEN` 時 API 回 `503 management_api_disabled`，**不讀寫業務、不改閘門、不改 `/super`**。

已有、可重用的單實例能力（不必重做）：

- `ModuleEntitlement` 表與 `isModuleActive`／`requireModule`
- `/super` + `PLATFORM_ADMIN_TOKEN`（本機緊急管理）
- 套餐語意：僅基礎／基礎＋項目／全開

---

## 4. 預留入口規格（客戶站）

### 環境變數

| 變數 | 用途 |
|------|------|
| `PLATFORM_ADMIN_TOKEN` | 人類用 `/super/login`（已有） |
| `INSTANCE_MANAGEMENT_TOKEN` | 總台機對機呼叫（**可選**；未設＝管理 API 關閉） |

兩個 token **應不同**。長度建議 ≥ 16。

### HTTP（第一版預留）

**`GET /api/platform/entitlements`**

- Header：`Authorization: Bearer <INSTANCE_MANAGEMENT_TOKEN>`
- 未設 token → `503` `{ "ok": false, "error": "management_api_disabled" }`
- token 錯 → `401`
- 成功 → 回傳現有板塊開通狀態（只讀）

**之後（總台真正開發時再加，仍屬加性）：**

- `PUT /api/platform/entitlements` — 更新 enabled／startsAt／endsAt／note 或套餐 preset
- `GET /api/platform/health` — 版本、公司名、遷移狀態（可選）

合約原則：只動 `ModuleEntitlement*`；**禁止**經此 API 刪業務資料。

---

## 5. 總台（deco-ops）未來範圍（需求變大再做）

### P0 — 租戶目錄 + 遙控開通

- 登記：客戶名、實例 URL、`INSTANCE_MANAGEMENT_TOKEN`、聯絡人、合約備註
- 列表檢視各站板塊狀態（打 GET）
- 一鍵套餐／改限期（打未來 PUT）

### P1 — 續期營運

- 依 `endsAt` 或合約到期日產生「即將到期」清單
- 通知：電郵／WhatsApp（供應商內部或客戶聯絡人）— **提醒續約，非收款**

### P2 — 開客半自動（可選）

- 開新 Railway 服務、寫入 token、確認 migration／health  
- 仍保持一客一庫；自動化只係減少人手，唔係改架構

### 明確不做（除非另開報告改拍板）

- 網上支付／自動扣費  
- 把多客業務資料併進同一 DB  
- 逼客戶站移除 `/super` 後門  

---

## 6. 與單實例手冊的關係

| 文件 | 管什麼 |
|------|--------|
| `MODULE_ENTITLEMENTS_HANDBOOK.md` | **一個** sys2027 實例內點樣開通板塊 |
| **本報告** | **多個**實例點樣由中央營運；何時做、點樣唔影響個體 |

單實例決策（加性遷移、關模組唔刪資料、空表＝全開）全部繼承；總台只係遠端操作同一套 entitlement 模型。

---

## 7. 現階段交付清單

1. 本開發報告入库（GitHub）。  
2. 客戶站預留 `GET /api/platform/entitlements`（無 `INSTANCE_MANAGEMENT_TOKEN` 時關閉）。  
3. **不**新建 deco-ops 應用、**不**做續期通知、**不**改現有業務閘門。  

總台開工條件建議：租戶數／續期人工成本明顯上升，或需要統一報表時，另開專案按本報告 P0 實作。

---

## 8. 營運備註（現有單站）

每位客戶站可繼續只用：

1. `PLATFORM_ADMIN_TOKEN` → `/super/login` → 開通板塊  
2. （可選）日後設 `INSTANCE_MANAGEMENT_TOKEN` 給總台  

未設第 2 項前，行為與「只有本機 Super」完全一致。
