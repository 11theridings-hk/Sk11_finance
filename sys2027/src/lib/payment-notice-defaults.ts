/**
 * 付款通知 Payment Notice — 獨立於報價條款。
 * 公司預設 → 本通知可改；含「發出後 N 個工作日內支付」等常見催繳條款（中英對照）。
 */

export const DEFAULT_PAYMENT_NOTICE_WORKING_DAYS = 7

export const DEFAULT_PAYMENT_NOTICE_TERMS = `付款通知條款 Terms of Payment Notice（可按需要修改）：

1. 中文：客戶須於本付款通知發出日期起計 {{N}} 個工作日內，繳付「已到期未付」欄所列全部款項。
   English: The Customer shall settle all amounts listed under “Overdue / Due & Unpaid” within {{N}} working days from the issue date of this Payment Notice.

2. 中文：逾期未付者，本公司有權暫停後續工程／供貨／進場安排，直至欠款清付為止，而不構成違約。
   English: If payment remains outstanding after the due period, the Company may suspend further works, supply or site attendance until the arrears are settled, without being in breach of contract.

3. 中文：逾期款項可按香港《高等法院條例》允許之判決利率，或雙方書面約定之利率計算利息（如適用）。
   English: Overdue sums may attract interest at the judgment rate permitted under Hong Kong law, or at such rate as agreed in writing (if applicable).

4. 中文：未到期應付餘數僅供參考；實際應付日以各期「應付日期」為準。本公司可於到期前後另行發出通知。
   English: Amounts under “Not Yet Due” are for reference only. The due date of each instalment governs. The Company may issue further notices around those dates.

5. 中文：付款請依本通知所示銀行／付款方法匯入；請於轉帳備註項目編號，並保留收據以供核對。
   English: Please remit per the bank / payment instructions on this notice, quote the project code in the transfer reference, and retain the remittance advice.

6. 中文：除雙方另有書面約定外，本通知以港幣（HKD）計價；任何爭議以香港特別行政區法律為準據法。
   English: Unless otherwise agreed in writing, amounts are in Hong Kong Dollars (HKD). The laws of the Hong Kong SAR govern any dispute.

7. 中文：本通知不取代原報價／訂單條款；如有抵觸，以已確認之報價／訂單及後加單為準，本通知僅作催繳及對賬用途。
   English: This notice does not replace the accepted quotation / order. In case of conflict, the confirmed quotation / order and variation orders prevail; this notice is for collection and reconciliation only.`

export function fillPaymentNoticeTerms(template: string, workingDays: number) {
  const n = Math.min(60, Math.max(1, Math.round(workingDays) || DEFAULT_PAYMENT_NOTICE_WORKING_DAYS))
  return template.replaceAll('{{N}}', String(n))
}

export function resolvePaymentNoticeTerms(input?: string | null, companyDefault?: string | null) {
  const trimmed = String(input || '').trim()
  if (trimmed) return trimmed
  const fromCompany = String(companyDefault || '').trim()
  if (fromCompany) return fromCompany
  return DEFAULT_PAYMENT_NOTICE_TERMS
}

export function resolvePaymentNoticeWorkingDays(input?: number | null, companyDefault?: number | null) {
  const n = Number(input ?? companyDefault ?? DEFAULT_PAYMENT_NOTICE_WORKING_DAYS)
  if (!Number.isFinite(n)) return DEFAULT_PAYMENT_NOTICE_WORKING_DAYS
  return Math.min(60, Math.max(1, Math.round(n)))
}
