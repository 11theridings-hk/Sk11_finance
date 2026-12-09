import type { UserRole } from '@prisma/client'
import type { SessionUser } from './auth'
import type { ModuleId } from '@/lib/modules/catalog'

export const ROLE_LABELS: Record<UserRole, string> = {
  ADMIN: '管理員',
  FINANCE: '財務員',
  QUOTER: '業務員',
  UPDATER: '成員',
}

/**
 * 權限矩陣（產品定義）：
 * - 管理員：全部
 * - 財務員：除公司／用戶設定及 WhatsApp，其餘全部開放
 * - 業務員：報價／聯絡人；可看「自己負責項目」的應收／未收（不可看盈虧／公司財務）
 * - 成員：項目工作板塊檢視／更新；不可見報價／金額／後加單；
 *   可否「新增工作行」由公司設定 updaterCanCreateScheduleItems 開關（預設開）
 * - Ledger「收支入帳」：與角色無關，預設全開；管理員於用戶頁逐人勾選 canCreateLedgerEntries
 * - 應收「登記收款」仍只限 manageFinance（管理員／財務員）
 * - 項目盈虧／財務報告只限 viewFinance（管理員／財務員）
 */
const CAPABILITIES = {
  manageUsers: ['ADMIN'],
  manageCompany: ['ADMIN'],
  manageWhatsApp: ['ADMIN'],
  /** 運作日誌／週檢討（僅管理員） */
  viewOpsReview: ['ADMIN'],

  /** 公司／項目盈虧、Ledger 全覽、客戶應收彙總（業務員不可見） */
  viewFinance: ['ADMIN', 'FINANCE'],
  manageFinance: ['ADMIN', 'FINANCE'],

  /** 實體 Hub（代管公司／品牌子帳本） */
  viewEntities: ['ADMIN', 'FINANCE'],
  manageEntities: ['ADMIN', 'FINANCE'],
  /**
   * 項目應收／未收（不含盈虧）。
   * 業務員另受 canViewProjectReceivables（須為該項目負責人）限制。
   */
  viewReceivables: ['ADMIN', 'FINANCE', 'QUOTER'],

  /** 報價／聯絡人／接受報價（財務員＋業務員均可） */
  manageContacts: ['ADMIN', 'FINANCE', 'QUOTER'],
  manageQuotes: ['ADMIN', 'FINANCE', 'QUOTER'],
  acceptQuotes: ['ADMIN', 'FINANCE', 'QUOTER'],
  viewQuotes: ['ADMIN', 'FINANCE', 'QUOTER'],

  /** 項目：成員可看項目並更新工作／日誌；其餘角色也可 */
  viewProjects: ['ADMIN', 'FINANCE', 'QUOTER', 'UPDATER'],
  updateProjectLog: ['ADMIN', 'FINANCE', 'QUOTER', 'UPDATER'],
} as const

export type Capability = keyof typeof CAPABILITIES

export function can(user: SessionUser | null | undefined, capability: Capability) {
  if (!user) return false
  return (CAPABILITIES[capability] as readonly UserRole[]).includes(user.role)
}

export function requireCapability(user: SessionUser, capability: Capability) {
  if (!can(user, capability)) {
    throw new Error('權限不足')
  }
}

/**
 * 可否檢視某項目的應收／未收。
 * 管理員／財務員：全部項目；業務員：僅 Project.ownerId === 自己。
 */
export function canViewProjectReceivables(
  user: SessionUser | null | undefined,
  projectOwnerId: string | null | undefined
) {
  if (!user || !can(user, 'viewReceivables')) return false
  if (can(user, 'viewFinance')) return true
  return Boolean(projectOwnerId && projectOwnerId === user.userId)
}

/**
 * 可否新增工作排程行。
 * ADMIN／FINANCE／QUOTER：有 updateProjectLog 即可。
 * 成員(UPDATER)：另受公司設定 updaterCanCreateScheduleItems 控制。
 */
export function canCreateScheduleItem(
  user: SessionUser | null | undefined,
  opts: { updaterCanCreateScheduleItems: boolean }
) {
  if (!can(user, 'updateProjectLog')) return false
  if (!user) return false
  if (user.role !== 'UPDATER') return true
  return Boolean(opts.updaterCanCreateScheduleItems)
}

/** Ledger 收支入帳（非應收收款）。預設開；管理員可於用戶設定關閉。 */
export function canCreateLedger(user: SessionUser | null | undefined) {
  if (!user) return false
  return Boolean(user.canCreateLedgerEntries)
}

export function requireCanCreateLedger(user: SessionUser) {
  if (!canCreateLedger(user)) {
    throw new Error('權限不足：未獲准輸入帳目')
  }
}

export function canAccessSettings(user: SessionUser | null | undefined) {
  return (
    can(user, 'manageCompany') || can(user, 'manageUsers') || can(user, 'manageWhatsApp')
  )
}

/**
 * Nav links by **role only**. Module entitlement must not hide entries
 * (show+lock in AppNav / page layouts). `activeModules` kept for call-site
 * compatibility; ignored for filtering.
 */
export function navLinksFor(
  user: SessionUser | null,
  _activeModules?: ReadonlySet<ModuleId> | 'all'
) {
  const all = [
    { href: '/', label: '總覽', cap: null as Capability | null },
    { href: '/quotes', label: '報價', cap: 'viewQuotes' as Capability | null },
    { href: '/contacts', label: '聯絡人', cap: 'manageContacts' as Capability | null },
    { href: '/projects', label: '項目', cap: 'viewProjects' as Capability | null },
    { href: '/schedule', label: '排程', cap: 'viewProjects' as Capability | null },
    { href: '/finance', label: '財務', cap: 'viewFinance' as Capability | null },
    { href: '/entities', label: '實體', cap: 'viewEntities' as Capability | null },
    { href: '/settings', label: '設定', cap: null as Capability | null },
  ]
  return all.filter((item) => {
    if (item.href === '/settings') return canAccessSettings(user)
    if (!item.cap) return true
    if (item.href === '/finance' && canCreateLedger(user)) return true
    return can(user, item.cap)
  })
}
