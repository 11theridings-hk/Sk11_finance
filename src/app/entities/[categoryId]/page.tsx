import { redirect, notFound } from 'next/navigation'
import { getSession } from '../../actions/auth'
import { getEntityCategoryById } from '../../actions/category'
import { getCurrentLocale } from '@/lib/locale'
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
  const entity = await getEntityCategoryById(categoryId)

  if (!entity) {
    notFound()
  }

  return (
    <div className="min-h-screen bg-[#F2F2F7] py-4">
      <EntityHubClient locale={locale} entity={entity} />
    </div>
  )
}
