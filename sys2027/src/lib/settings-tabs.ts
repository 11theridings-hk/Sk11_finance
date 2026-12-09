import type { SessionUser } from '@/lib/auth'
import type { ModuleId } from '@/lib/modules/catalog'
import { can } from '@/lib/roles'

export const SETTINGS_TABS = ['company', 'users', 'whatsapp', 'ai', 'ops'] as const
export type SettingsTab = (typeof SETTINGS_TABS)[number]

export const SETTINGS_TAB_LABELS: Record<SettingsTab, string> = {
  company: '公司',
  users: '用戶',
  whatsapp: 'WhatsApp',
  ai: 'AI',
  ops: '運作日誌',
}

/**
 * Settings tabs by **role only**. Module lock is shown on the tab / page
 * (show+lock); do not hide WhatsApp／AI from entitled-looking admins.
 */
export function settingsTabsFor(
  user: SessionUser | null | undefined,
  _activeModules?: ReadonlySet<ModuleId> | 'all'
): SettingsTab[] {
  const tabs: SettingsTab[] = []
  if (can(user, 'manageCompany')) tabs.push('company')
  if (can(user, 'manageUsers')) tabs.push('users')
  if (can(user, 'manageWhatsApp')) tabs.push('whatsapp')
  if (can(user, 'manageCompany')) tabs.push('ai')
  if (can(user, 'viewOpsReview')) tabs.push('ops')
  return tabs
}

export function settingsTabModule(tab: SettingsTab): ModuleId | null {
  if (tab === 'whatsapp') return 'whatsapp'
  if (tab === 'ai') return 'ai'
  return null
}

export function settingsHref(tab: SettingsTab) {
  return `/settings/${tab}`
}

export function firstSettingsHref(user: SessionUser | null | undefined) {
  const tabs = settingsTabsFor(user)
  return tabs[0] ? settingsHref(tabs[0]) : '/'
}
