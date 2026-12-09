/** Project receivable ≈ order total + confirmed ADD − confirmed OMIT (CHANGE uses amountDelta as-is). */
export function roundMoney(n: number) {
  return Math.round((n + Number.EPSILON) * 100) / 100
}

export function formatHkd(amount: number) {
  return new Intl.NumberFormat('zh-HK', {
    style: 'currency',
    currency: 'HKD',
    currencyDisplay: 'narrowSymbol',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)
}
