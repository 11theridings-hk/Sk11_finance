export const MODULE_IDS = ['finance', 'quotes-ops', 'whatsapp', 'ai', 'entities'] as const

export type ModuleId = (typeof MODULE_IDS)[number]

export type ModuleDefinition = {
  id: ModuleId
  label: string
  description: string
  /**
   * When ensureEntitlementRowsSeeded inserts a missing row.
   * Default true (legacy modules). Sellable add-ons may set false.
   */
  seedEnabled?: boolean
}

export const MODULE_CATALOG: ModuleDefinition[] = [
  {
    id: 'finance',
    label: '恆常收支',
    description: 'Ledger 入帳、公司報表、應付（不含 AI／OCR 呼叫）',
  },
  {
    id: 'quotes-ops',
    label: '報價＋項目／工作',
    description: '報價、接單、項目、排程、後加單、項目應收',
  },
  {
    id: 'whatsapp',
    label: 'WhatsApp',
    description: '閘道、指令、提醒（需至少一個業務板塊）',
  },
  {
    id: 'ai',
    label: 'AI',
    description: '收據／報價 OCR、Vision、WhatsApp 意圖／潤飾（耗模型）',
  },
  {
    id: 'entities',
    label: '實體',
    description: '代管公司／品牌：L1 掛鉤、子帳本報表（文件／事項／合約後續）',
    seedEnabled: false,
  },
]

export function isModuleId(value: string): value is ModuleId {
  return (MODULE_IDS as readonly string[]).includes(value)
}

export function moduleLabel(id: string) {
  return MODULE_CATALOG.find((m) => m.id === id)?.label || id
}

/** Path prefix → module (platform paths omitted). */
export function moduleForPath(pathname: string): ModuleId | null {
  if (
    pathname === '/finance' ||
    pathname.startsWith('/finance/') ||
    pathname.startsWith('/api/finance/')
  ) {
    return 'finance'
  }
  if (
    pathname === '/quotes' ||
    pathname.startsWith('/quotes/') ||
    pathname.startsWith('/api/quotes/') ||
    pathname === '/contacts' ||
    pathname.startsWith('/contacts/') ||
    pathname === '/projects' ||
    pathname.startsWith('/projects/') ||
    pathname === '/schedule' ||
    pathname.startsWith('/schedule/') ||
    pathname.startsWith('/api/schedule/')
  ) {
    return 'quotes-ops'
  }
  if (
    pathname === '/settings/whatsapp' ||
    pathname.startsWith('/settings/whatsapp/') ||
    pathname.startsWith('/api/whatsapp/')
  ) {
    return 'whatsapp'
  }
  if (
    pathname === '/settings/ai' ||
    pathname.startsWith('/settings/ai/') ||
    pathname.startsWith('/api/finance/ledger-ocr') ||
    pathname.startsWith('/api/quotes/scope-ocr')
  ) {
    return 'ai'
  }
  if (pathname === '/entities' || pathname.startsWith('/entities/')) {
    return 'entities'
  }
  return null
}

export function moduleForNavHref(href: string): ModuleId | null {
  if (href === '/finance') return 'finance'
  if (href === '/quotes' || href === '/contacts' || href === '/projects' || href === '/schedule') {
    return 'quotes-ops'
  }
  if (href === '/entities') return 'entities'
  return null
}
