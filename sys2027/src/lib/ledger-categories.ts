import type { LedgerType } from '@prisma/client'

/** Max nesting depth for ledger categories (L1–L4). */
export const MAX_CATEGORY_DEPTH = 4

/** Stored / displayed path separator. */
export const CATEGORY_PATH_SEP = ' / '

export type LedgerCategoryNode = {
  name: string
  children?: LedgerCategoryNode[]
}

/** Default expense categories (project costs + company overhead) — single level. */
export const DEFAULT_LEDGER_EXPENSE_CATEGORIES = [
  '材料',
  '外判',
  '運輸',
  '器材',
  '租金',
  '水電',
  '薪金',
  '行政',
  '市場',
  '交通',
  '其他',
] as const

/** Default income categories. 「應收收款」可沖減項目應收餘款。 */
export const DEFAULT_LEDGER_INCOME_CATEGORIES = [
  '應收收款',
  '雜項收入',
  '利息',
  '資助／津貼',
  '退款',
  '其他收入',
] as const

/** Category leaf that implies reducesReceivable when linked to a project. */
export const RECEIVABLE_INCOME_CATEGORY = '應收收款'

export function categoryImpliesReducesReceivable(category: string) {
  const parts = splitCategoryPath(category)
  const leaf = parts[parts.length - 1] || ''
  return leaf === RECEIVABLE_INCOME_CATEGORY
}

/** @deprecated use type-specific defaults; kept for older call sites */
export const LEDGER_CATEGORIES = DEFAULT_LEDGER_EXPENSE_CATEGORIES

export function splitCategoryPath(path: string): string[] {
  return String(path || '')
    .split(CATEGORY_PATH_SEP)
    .map((s) => s.trim())
    .filter(Boolean)
}

export function joinCategoryPath(parts: string[]): string {
  return parts.map((s) => s.trim()).filter(Boolean).join(CATEGORY_PATH_SEP)
}

export function flatNamesToTree(names: string[]): LedgerCategoryNode[] {
  return names.map((name) => ({ name, children: [] }))
}

export function defaultIncomeTree(): LedgerCategoryNode[] {
  return flatNamesToTree([...DEFAULT_LEDGER_INCOME_CATEGORIES])
}

export function defaultExpenseTree(): LedgerCategoryNode[] {
  return flatNamesToTree([...DEFAULT_LEDGER_EXPENSE_CATEGORIES])
}

function normalizeNode(raw: unknown, depth: number): LedgerCategoryNode | null {
  if (depth > MAX_CATEGORY_DEPTH) return null
  if (!raw || typeof raw !== 'object') return null
  const obj = raw as { name?: unknown; children?: unknown }
  const name = String(obj.name || '').trim()
  if (!name) return null
  const childrenRaw = Array.isArray(obj.children) ? obj.children : []
  const children: LedgerCategoryNode[] = []
  for (const child of childrenRaw) {
    const n = normalizeNode(child, depth + 1)
    if (n) children.push(n)
  }
  return { name, children }
}

/** Parse stored company field: JSON tree (v2) or legacy newline list. */
export function parseCategoryTree(raw: string | null | undefined): LedgerCategoryNode[] {
  if (!raw || !String(raw).trim()) return []
  const text = String(raw).trim()
  if (text.startsWith('{') || text.startsWith('[')) {
    try {
      const parsed = JSON.parse(text) as unknown
      const list = Array.isArray(parsed)
        ? parsed
        : parsed &&
            typeof parsed === 'object' &&
            Array.isArray((parsed as { tree?: unknown }).tree)
          ? (parsed as { tree: unknown[] }).tree
          : null
      if (!list) return []
      const out: LedgerCategoryNode[] = []
      for (const item of list) {
        const n = normalizeNode(item, 1)
        if (n) out.push(n)
      }
      return out
    } catch {
      // fall through to legacy lines
    }
  }
  return flatNamesToTree(parseCategoryLines(text))
}

/** Legacy flat line parser (still used when migrating / company form). */
export function parseCategoryLines(raw: string | null | undefined): string[] {
  if (!raw) return []
  if (raw.trim().startsWith('{') || raw.trim().startsWith('[')) {
    return flattenCategoryPaths(parseCategoryTree(raw))
  }
  const seen = new Set<string>()
  const out: string[] = []
  for (const line of raw.split(/\r?\n/)) {
    const s = line.trim()
    if (!s || seen.has(s)) continue
    seen.add(s)
    out.push(s)
  }
  return out
}

export function formatCategoryLines(list: string[]): string {
  return list.join('\n')
}

export function serializeCategoryTree(tree: LedgerCategoryNode[]): string {
  const clean = tree
    .map((n) => normalizeNode(n, 1))
    .filter((n): n is LedgerCategoryNode => Boolean(n))
  return JSON.stringify({ version: 2, tree: clean })
}

/** All selectable leaf paths (parents with children are not leaves). */
export function flattenCategoryPaths(tree: LedgerCategoryNode[]): string[] {
  const out: string[] = []
  function walk(nodes: LedgerCategoryNode[], prefix: string[]) {
    for (const node of nodes) {
      const path = [...prefix, node.name]
      const kids = node.children || []
      if (kids.length === 0) {
        out.push(joinCategoryPath(path))
      } else if (path.length >= MAX_CATEGORY_DEPTH) {
        out.push(joinCategoryPath(path))
      } else {
        walk(kids, path)
      }
    }
  }
  walk(tree, [])
  return out
}

export function childrenAtPath(
  tree: LedgerCategoryNode[],
  pathParts: string[]
): LedgerCategoryNode[] {
  let nodes = tree
  for (const part of pathParts) {
    const found = nodes.find((n) => n.name === part)
    if (!found) return []
    nodes = found.children || []
  }
  return nodes
}

export function resolveLedgerCategoryTree(
  type: LedgerType,
  company?: {
    ledgerIncomeCategories?: string | null
    ledgerExpenseCategories?: string | null
  } | null
): LedgerCategoryNode[] {
  if (type === 'INCOME') {
    const custom = parseCategoryTree(company?.ledgerIncomeCategories)
    return custom.length > 0 ? custom : defaultIncomeTree()
  }
  const custom = parseCategoryTree(company?.ledgerExpenseCategories)
  return custom.length > 0 ? custom : defaultExpenseTree()
}

export function resolveLedgerCategories(
  type: LedgerType,
  company?: {
    ledgerIncomeCategories?: string | null
    ledgerExpenseCategories?: string | null
  } | null
): string[] {
  return flattenCategoryPaths(resolveLedgerCategoryTree(type, company))
}

export function parseLedgerCategoryForType(
  raw: unknown,
  type: LedgerType,
  company?: {
    ledgerIncomeCategories?: string | null
    ledgerExpenseCategories?: string | null
  } | null
): string {
  const s = String(raw || '').trim()
  if (!s) throw new Error('請選擇分類')
  const allowed = resolveLedgerCategories(type, company)
  if (!allowed.includes(s)) {
    // Accept legacy single-segment if it matches a leaf name uniquely
    const leafMatches = allowed.filter(
      (p) => p === s || p.endsWith(`${CATEGORY_PATH_SEP}${s}`)
    )
    if (leafMatches.length === 1) return leafMatches[0]
    throw new Error('請選擇有效分類（須符合收入／支出清單）')
  }
  return s
}

/** Normalize settings input: JSON tree or legacy lines → stored JSON (or null if empty). */
export function normalizeCategorySettingsInput(raw: string): string | null {
  const tree = parseCategoryTree(raw)
  if (tree.length === 0) return null
  const paths = flattenCategoryPaths(tree)
  if (paths.length === 0) return null
  return serializeCategoryTree(tree)
}

export function resolveInitialCategoryLists(
  incomeRaw: string | null | undefined,
  expenseRaw: string | null | undefined
) {
  const incomeTree = parseCategoryTree(incomeRaw)
  const expenseTree = parseCategoryTree(expenseRaw)
  return {
    income: incomeTree.length > 0 ? incomeTree : defaultIncomeTree(),
    expense: expenseTree.length > 0 ? expenseTree : defaultExpenseTree(),
    /** @deprecated flat paths for older callers */
    incomePaths:
      incomeTree.length > 0
        ? flattenCategoryPaths(incomeTree)
        : [...DEFAULT_LEDGER_INCOME_CATEGORIES],
    expensePaths:
      expenseTree.length > 0
        ? flattenCategoryPaths(expenseTree)
        : [...DEFAULT_LEDGER_EXPENSE_CATEGORIES],
  }
}
