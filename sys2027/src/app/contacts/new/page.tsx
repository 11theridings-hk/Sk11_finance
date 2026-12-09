import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getSession } from '@/lib/auth'
import { can } from '@/lib/roles'
import { createContact } from '@/app/actions/contacts'
import ContactForm from '@/components/ContactForm'

export const dynamic = 'force-dynamic'

export default async function NewContactPage() {
  const session = await getSession().catch(() => null)
  if (!session) redirect('/login')
  if (!can(session, 'manageContacts')) redirect('/')

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-xl font-semibold text-zinc-900">新增聯絡人</h1>
        <Link href="/contacts" className="text-sm font-medium text-zinc-600">
          返回
        </Link>
      </div>
      <ContactForm action={createContact} submitLabel="建立聯絡人" />
    </div>
  )
}
