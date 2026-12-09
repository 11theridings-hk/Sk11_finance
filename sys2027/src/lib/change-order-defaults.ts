/**
 * 後加／減單文件建議結構（固定版面 + 可改文字）：
 *
 * 1. 名頭：公司 LOGO／名稱／聯絡（公司設定）
 * 2. 文件標記：後加／減單 · CHANGE / VARIATION ORDER · 狀態
 * 3. 文件資料：編號、日期、項目、類型、訂單／報價
 * 4. 雙方：客戶、發出人
 * 5. 本單內容：標題、說明（每張單填）
 * 6. 系統狀態提示（固定文案，跟狀態走）
 * 7. 明細表：說明 + 金額增減
 * 8. 淨變動
 * 9. 變更條款 terms（公司預設 → 本單可改）
 * 10. 備註 remarks（本單可改）
 * 11. 簽署欄：客戶／本公司
 * 12. 頁尾（公司設定）
 */

export const DEFAULT_CHANGE_ORDER_TERMS = `變更條款 Terms of variation（可按需要修改）：

1. 本文件為正式訂單項下之工程變更確認書；客戶簽署／確認後，所列金額增減始納入項目應收。
2. 未確認前，本單金額不構成正式應收，亦不影響原報價／訂單已確認之付款期數。
3. 除本單列明之變更外，原報價／訂單其餘條款、工期安排及保固規定仍然有效。
4. 若變更涉及工期、場地或安全安排，雙方須另行以書面或系統紀錄確認。
5. 減項以不影響已施工／已採購部分為原則；已產生之合理成本可另行協議處理。
6. 本單以港幣（HKD）計價，除另有註明外不含政府牌照或其他第三方費用。`

export function resolveChangeOrderTerms(input?: string | null, companyDefault?: string | null) {
  const trimmed = String(input || '').trim()
  if (trimmed) return trimmed
  const fromCompany = String(companyDefault || '').trim()
  if (fromCompany) return fromCompany
  return DEFAULT_CHANGE_ORDER_TERMS
}
