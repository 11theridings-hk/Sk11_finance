import { redirect } from 'next/navigation'
import { getSession } from '../actions/auth'
import { getEntityCategories } from '../actions/category'
import { getCurrentLocale } from '@/lib/locale'
import EntitiesListClient from './EntitiesListClient'

export const metadata = {
  title: 'Entities',
}

export const dynamic = 'force-dynamic'

export default async function EntitiesPage() {
  const session = await getSession()
  if (!session) {
    redirect('/login')
  }

  const locale = await getCurrentLocale()
  const entities = await getEntityCategories()

  return (
    <div className="min-h-screen bg-[#F2F2F7] py-4">
      <EntitiesListClient
        locale={locale}
        entities={entities.map((entity) => ({
          id: entity.id,
          name: entity.name,
          nodeRole: entity.nodeRole,
          pathLabel: entity.pathLabel,
        }))}
      />
    </div>
  )
}
