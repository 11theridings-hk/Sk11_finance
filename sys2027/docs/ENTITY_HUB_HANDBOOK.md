# 實體板塊（Entity Hub）：產品與開發手冊

**版本：** v1  
**日期：** 2026-12-09（Asia/Hong_Kong）  
**適用專案：** sys2027  
**地位：** 「實體」相關模型、權限、與財務／項目邊界以此文件為準。偏離前先修訂本文件。  
**相關：** `MODULE_ENTITLEMENTS_HANDBOOK.md`（開通／雙軸 UX）、`LEDGER_MULTILEVEL_CATEGORIES.md`（多級分類）

---

## 0. 產品一句話

**實體 = 代管業務主體（像獨立公司標籤）**：在多級收支分類的 **L1（父層）** 掛上實體後，該樹下的帳目可在實體板塊獨立檢視、管理與出財務報表；並附帶 **文件、事項（含提醒）、合約** 三個工作區。

適合同事／一人同時打理多間公司或品牌業務的客戶。

---

## 1. 已拍板決策

| 議題 | 決策 |
|------|------|
| 形態 | 同一 codebase／DB；新 `moduleId: entities`（顯示名「實體」） |
| 依賴 | 建議至少已開通 `finance`；文件／合約／事項不依賴 `quotes-ops` |
| 實體本體 | **一等公民表 `Entity`**，不是只在分類 JSON 上貼 flag |
| 分類關係 | L1 **掛鉤**（binding），可改名／解綁；歷史帳靠 path 或快取 `entityId` 歸屬 |
| 收入／支出 | 一個 Entity **可同時**綁收入 L1 與支出 L1（名稱可不同） |
| 與項目 | **正交**：項目屬 `quotes-ops`；帳目可同時有 `projectId` + 實體歸屬 |
| 應收（AR） | 第一版實體報表以 **Ledger 現金／應付視角**為主；項目應收仍在項目／財務應收 |
| 未掛鉤 L1 | 只出現在總財務；實體列表不顯示 |
| UI／開通 | 遵守雙軸：角色隱藏；未開通板塊 show+lock |
| 資料 | 加性遷移；關板塊不刪 Entity／文件／合約／事項 |

---

## 2. 非目標（本版不做）

- 實體迷你 ERP（庫存、HR、獨立複式總帳）
- 實體＝`Customer`／聯絡人（聯絡人是對手方；實體是我方代管主體）
- 關閉實體時自動刪帳或改寫歷史 `LedgerEntry.category`
- 網上支付開通
- 第一版強制「所有帳必須歸實體」

---

## 3. 領域模型

### 3.1 Entity（實體）

| 欄位（建議） | 說明 |
|--------------|------|
| `id` | UUID |
| `code` | 短碼（可選，列表用） |
| `name` | 顯示名（如「甲公司」「乙品牌」） |
| `status` | `ACTIVE` / `ARCHIVED` |
| `note` | 備註 |
| 登記資料（選填） | 商業登記號、地址、聯絡電話等——第一版可精簡 |
| `createdAt` / `updatedAt` | |

### 3.2 EntityCategoryBinding（L1 掛鉤）

| 欄位 | 說明 |
|------|------|
| `entityId` | FK |
| `ledgerType` | `INCOME` \| `EXPENSE` |
| `l1Name` | 當前 L1 顯示名（與分類樹一致） |
| `l1Key` | **穩定鍵**（建立掛鉤時生成；改名 L1 時更新 `l1Name`，**不換** `l1Key`） |

約束建議：

- 同一 `(ledgerType, l1Name)` 同時最多掛一個 **ACTIVE** 實體（避免一筆帳進兩實體）。
- 同一實體對同一 `ledgerType` 最多一個現行綁定（先簡化；若日後要「一實體多 L1」再開）。

**分類設定 UI：** 在財務分類設置的 L1 列提供「標記為實體／選擇實體」；寫入 Binding，並確保該 L1 存在於對應樹。

### 3.3 帳目歸屬規則

Ledger 既有 `category` 字串 path（`L1 / L2 / …`，分隔 ` / `）。

**歸屬（查詢時）：**

```
entry 屬 entity E
  ⇔ 存在 Binding(E, type=entry.type, l1Name = path 的第一段)
  或（若已寫快取）entry.entityId = E.id
```

**可選加速欄（P1+）：** `LedgerEntry.entityId`（可空）  
- 入帳／改分類時依 L1 binding 寫入。  
- 改綁定／改名時：批次重算受影響列，或查詢時仍以 path 為準、快取僅輔助。  
- **第一版可只做 path 查詢**，報表量小即可；量大再加欄。

Voided 帳目：與總財務一致——軟撤銷者不進合計（若已合入 void 功能）。

### 3.4 文件／事項／合約

| 資源 | 建議 | 說明 |
|------|------|------|
| 文件 | `Attachment.entityId` 或 `EntityDocument` | ownership 在實體；勿與項目／Ledger 附件混主鍵語意 |
| 事項 | `EntityTask`（標題、內容、dueAt、status、assignee?） | 提醒走現有 Reminder／WhatsApp 管線（`entities` 開通時才派） |
| 合約 | `EntityContract`（標題、對方、起迄、status、檔案） | 第一版**不**自動產生 Ledger／應收 |

---

## 4. 權限

### 4.1 雙層

1. **板塊：** `requireModule('entities')`（＋建議 `finance` 才能看實體財報）。  
2. **角色：** 新 capability 建議：
   - `viewEntities` — 看實體列表／唯讀工作區  
   - `manageEntities` — 建實體、掛鉤 L1、文件／合約／事項寫入  

對照現有角色（初稿，實作前可微調）：

| 角色 | view | manage |
|------|------|--------|
| ADMIN | ✓ | ✓ |
| FINANCE | ✓ | ✓（或 manage 僅文件／事項，掛鉤留給 ADMIN——實作時二選一，預設 FINANCE 可 manage） |
| QUOTER | 可選 view 自己被授權的實體 | ✗ |
| UPDATER | 預設 ✗ | ✗ |

### 4.2 實體範圍（建議 P1 就做）

`EntityMember`（`entityId` + `userId` + role: `VIEW` \| `EDIT`）：

- ADMIN／FINANCE：預設見全部 ACTIVE 實體。  
- 其他角色：只見被加入的實體。  

避免「開了板塊＝同事互看所有代管公司帳」。

---

## 5. 與財務／項目邊界

```
                    ┌──────────── entities ────────────┐
                    │  Entity 工作區                    │
                    │  文件｜事項｜合約｜實體財報        │
                    └───────────┬──────────────────────┘
                                │ L1 binding
                                ▼
  CompanyProfile 分類樹 (INCOME/EXPENSE L1…L4)
                                │
                                ▼
                         LedgerEntry.category
                                │
          ┌─────────────────────┼─────────────────────┐
          │                     │                     │
     總財務 /finance      實體篩選報表           projectId → 項目
     (finance 板塊)       (entities 板塊)         (quotes-ops)
```

| 場景 | 去哪裡 |
|------|--------|
| 公司整體盈虧 | `/finance` |
| 某代管公司盈虧／支出結構 | `/entities/[id]` 財報 |
| 某工程項目應收／排程 | `/projects/[id]` |
| 入帳選分類 | 既有 Ledger 表單；選到已掛實體的 L1 即自動可被實體報表收錄 |

**禁止：** 實體報表重寫一套入帳 UI 卻不寫 Ledger（雙軌帳）。實體側以**檢視／篩選／匯出**為主；入帳仍走財務／項目 Ledger。

---

## 6. UX 草圖

- 導覽：有 `viewEntities` 則顯示「實體」（未開通 show+lock）。  
- 列表：實體卡片（名、code、最近活動、本月收支摘要可選）。  
- 實體詳情 Tab：`總覽`｜`收支`｜`應付`｜`文件`｜`事項`｜`合約`｜`報表`。  
- 分類設置：L1 旁「實體」下拉（無／選擇既有／新建並掛鉤）。  
- 改名 L1：同步 Binding.`l1Name`；提示「歷史 path 若已寫死字串，報表仍靠舊名或需重算」。

**Path 改名策略（拍板）：**

- 入帳存的是**當下 path 字串**。  
- 改 L1 顯示名後：**不強制改寫歷史 Ledger**（加性、低風險）；新帳用新名。  
- 報表查詢：`l1Name IN (現行名)` **或** 維護 `l1Key`→別名表／歷史名列表。  
- 第一版可簡化為「改名後提示：舊帳仍以舊 L1 字串歸類；可手動批次工具（P2）」。

---

## 7. 模組開通

| moduleId | 名稱 | 涵蓋 |
|----------|------|------|
| `entities` | 實體 | `/entities/**`、實體 API、Entity 文件／事項／合約、實體財報；分類設置上的「掛實體」控件 |

Catalog 描述建議：`代管公司／品牌：L1 掛鉤、子帳本報表、文件、事項、合約`。

Seed：既有 entitlement 表有列時，新模組列需 `ensureEntitlementRowsSeeded`／migration 補齊（預設開或關由營運定；**建議預設關**，因屬伸延售賣——與 `ai` 補齊策略不同，售賣前可 Super Admin 手動開）。

> 實作時與 `MODULE_ENTITLEMENTS_HANDBOOK` catalog 同步加列。

---

## 8. 分期落地

| 階段 | 範圍 | DoD |
|------|------|-----|
| **E0** | 手冊（本文件）＋ catalog／開通位（可先關） | Super 見「實體」開關 |
| **E1** | `Entity` + Binding + 分類 UI 掛鉤 + `/entities` 列表／詳情收支表 | 能按實體列出 Ledger、合計正確 |
| **E2** | 實體期間 PDF／列印報表 | 與公司財報資訊同位階、範圍僅該實體 |
| **E3** | 文件區（`Attachment.entityId`） | 上傳／列表／刪除；`manageEntities`；與項目／Ledger 附件分屬 |
| **E4** | 事項 + 到期提醒（WhatsApp 可選） | 建立／完成；提醒幂等 |
| **E5** | 合約 | CRUD＋附件；狀態 |
| **E6** | EntityMember 範圍權限 | 非財務角色只見授權實體 |

**售賣最小集：** E0＋E1＋E2（子帳本價值）。文件／事項／合約為加價或同包伸延。

---

## 9. 測試矩陣（E1／E2 必測）

| 情境 | 預期 |
|------|------|
| L1 掛實體 A 後入帳 `A / 材料` | 出現在 A 收支；進總財務 |
| 同名 L1 嘗試掛兩實體 | 拒絕或提示衝突 |
| 未掛鉤分類入帳 | 總財務有；實體列表無 |
| 僅開 finance、未開 entities | 導覽鎖定；API 拒絕實體寫入 |
| 無 viewEntities 角色 | 導覽隱藏實體 |
| 項目帳＋實體 L1 | 項目頁與實體頁都能看到該筆（維度不同） |
| 軟撤銷帳（若已上線） | 實體合計排除 |

---

## 10. 程式錨點（預計）

| 區域 | 路徑（預計） |
|------|----------------|
| Schema | `Entity`、`EntityCategoryBinding`、… |
| 分類掛鉤 UI | `FinanceCategorySettingsForm` 旁路 |
| 頁面 | `src/app/entities/**` |
| 歸屬查詢 | `src/lib/entities/**` |
| 開通 | `src/lib/modules/catalog.ts` → `entities` |
| 報表 | 複用／參數化 `company-finance-report` 思路 |

---

## 11. 修訂紀錄

| 版本 | 日期 | 說明 |
|------|------|------|
| v1 | 2026-12-09 | 初版：討論拍板後之模型、邊界、分期 |
