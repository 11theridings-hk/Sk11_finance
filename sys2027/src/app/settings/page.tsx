import { redirect } from 'next/navigation'
import { getSession } from '@/lib/auth'
import { canAccessSettings } from '@/lib/roles'
import { firstSettingsHref } from '@/lib/settings-tabs'

export const dynamic = 'force-dynamic'

export default async function SettingsIndexPage() {
  const session = await getSession().catch(() => null)
  if (!session) redirect('/login')
  if (!canAccessSettings(session)) redirect('/')
  redirect(firstSettingsHref(session))
}
