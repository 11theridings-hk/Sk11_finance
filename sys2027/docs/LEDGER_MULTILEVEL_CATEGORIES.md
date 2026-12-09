# 收支多層分類

**日期：** 2026-12-09（Asia/Hong_Kong）  
**範圍：** Ledger 入帳分類（收入／支出分開）

## 行為

- 最多 **4 層**（L1–L4）。
- 設定位置：財務 → **分類設置**（不再在公司設定用純文字改，以免沖掉樹狀結構）。
- 入帳：逐級下拉，必須選到**末端分類**（無子節點，或已達 L4）。
- 寫入 `LedgerEntry.category` 為完整路徑，例如 `材料 / 木材 / 進口`。
- 舊資料：公司欄位仍為「每行一項」純文字時，自動視為單層樹；儲存後改為 JSON `{ version: 2, tree: [...] }`。
- 「應收收款」：路徑末端為此名稱時，仍自動勾選沖減應收。

## 儲存

沿用 `CompanyProfile.ledgerIncomeCategories` / `ledgerExpenseCategories`（TEXT），**無新 migration**。
