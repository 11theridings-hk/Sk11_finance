'use server'

import { redirect } from 'next/navigation'
import {
  clearPlatformSession,
  createPlatformSession,
  verifyPlatformAdminToken,
} from '@/lib/platform-auth'

export async function loginPlatformAdmin(formData: FormData) {
  const token = String(formData.get('token') || '')
  const result = verifyPlatformAdminToken(token)
  if (!result.ok) {
    redirect(`/super/login?error=${encodeURIComponent(result.error)}`)
  }
  await createPlatformSession('super')
  redirect('/super')
}

export async function logoutPlatformAdmin() {
  await clearPlatformSession()
  redirect('/super/login')
}
