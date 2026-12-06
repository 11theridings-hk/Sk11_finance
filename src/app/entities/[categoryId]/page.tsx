import { redirect, notFound } from 'next/navigation'
import { getSession } from '../../actions/auth'
import { getEntityCategoryById } from '../../actions/category'
import { getEntityHubAggregates } from '../../actions/entityHub'
import { getCapitalPools } from '../../actions/pool'
import { getCurrentLocale } from '@/lib/locale'
import { hasPublicLedgerAccess } from '@/lib/access'
import EntityHubClient from './EntityHubClient'

export const metadata = {
  title: 'Entity Hub',
}

export const dynamic = 'force-dynamic'

type PageProps = {
  params: Promise<{ categoryId: string }>
}

export default async function EntityHubPage({ params }: PageProps) {
  const session = await getSession()
  if (!session) {
    redirect('/login')
  }

  const { categoryId } = await params
  const locale = await getCurrentLocale()
  const needsPools = hasPublicLedgerAccess(session) || Boolean(session.isAdmin)

  const [entity, aggregates, pools] = await Promise.all([
    getEntityCategoryById(categoryId),
    getEntityHubAggregates(categoryId),
    needsPools
      ? getCapitalPools(session.userId).then((rows) =>
          rows.map((pool) => ({ id: pool.id, name: pool.name })),
        )
      : Promise.resolve([] as { id: string; name: string }[]),
  ])

  if (!entity || !aggregates) {
    notFound()
  }

  // Keep hub URLs on the canonical merged category id.
  if (entity.id !== categoryId) {
    redirect(`/entities/${entity.id}`)
  }

  return (
    <div className="min-h-screen bg-[#F2F2F7] py-4">
      <EntityHubClient
        locale={locale}
        entity={entity}
        aggregates={aggregates}
        pools={pools}
      />
    </div>
  )
}
