export const FINANCE_TABS = [
  'overview',
  'income',
  'expense',
  'receivables',
  'payables',
  'my-entries',
  'reports',
  'categories',
] as const

export type FinanceTab = (typeof FINANCE_TABS)[number]

export const FINANCE_TAB_LABELS: Record<FinanceTab, string> = {
  overview: '概覽',
  income: '收入',
  expense: '支出',
  receivables: '應收款',
  payables: '應付款',
  'my-entries': '我的帳目',
  reports: '財務報表',
  categories: '分類設置',
}

export function parseFinanceTab(
  raw: string | null | undefined,
  allowed: FinanceTab[]
): FinanceTab {
  const value = String(raw || '').trim() as FinanceTab
  if (allowed.includes(value)) return value
  return allowed[0] || 'overview'
}

export function buildFinanceTabHref(
  tab: FinanceTab,
  opts?: { month?: string }
) {
  const qs = new URLSearchParams()
  qs.set('tab', tab)
  if (opts?.month) qs.set('month', opts.month)
  return `/finance?${qs.toString()}`
}
