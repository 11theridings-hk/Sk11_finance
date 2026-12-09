import { redirect } from 'next/navigation'
import type { ModuleId } from '@/lib/modules/catalog'
import { isModuleActive } from '@/lib/modules/entitlements'
import {
  getPlatformSession,
  isPlatformTokenConfigured,
  type PlatformSession,
} from '@/lib/platform-auth'

/** Require independent Super Admin session (env token login). */
export async function requirePlatformAdmin(): Promise<PlatformSession> {
  const session = await getPlatformSession()
  if (!session) {
    redirect('/super/login')
  }
  return session
}

export async function requirePlatformAdminOrRedirect() {
  return requirePlatformAdmin()
}

export function platformAdminConfigured() {
  return isPlatformTokenConfigured()
}

/**
 * @deprecated Prefer layout/page ModuleLockedPanel (show+lock).
 * Kept for callers that still hard-gate; redirects home with banner.
 */
export async function assertModulePage(moduleId: ModuleId) {
  if (!(await isModuleActive(moduleId))) {
    redirect(`/?module=disabled&id=${encodeURIComponent(moduleId)}`)
  }
}

/** True when company entitlement allows the module (role checked separately). */
export async function isModulePageOpen(moduleId: ModuleId) {
  return isModuleActive(moduleId)
}
