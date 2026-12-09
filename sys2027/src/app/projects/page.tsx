import Link from 'next/link'
import { redirect } from 'next/navigation'
import type { ProjectStatus } from '@prisma/client'
import { getSession } from '@/lib/auth'
import { can } from '@/lib/roles'
import { prisma } from '@/lib/prisma'
import {
  PROJECT_LIST_FILTERS,
  PROJECT_STATUS_LABELS,
  parseProjectListFilter,
  projectStatusesForFilter,
} from '@/lib/project-status'
import ProjectListCard from '@/components/ProjectListCard'
import {
  earliestSetupStartsAt,
  resolveProjectCardDate,
} from '@/lib/project-card'

export const dynamic = 'force-dynamic'

export default async function ProjectsPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string }>
}) {
  const session = await getSession().catch(() => null)
  if (!session) redirect('/login')
  if (!can(session, 'viewProjects')) redirect('/')

  const sp = await searchParams
  const filter = parseProjectListFilter(sp.filter)
  const statusIn = projectStatusesForFilter(filter)

  let projects: Array<{
    id: string
    code: string
    title: string
    status: ProjectStatus
    startDate: Date | null
    createdAt: Date
    customer: { name: string; companyName: string | null } | null
    owner: { name: string } | null
    scheduleItems: Array<{ kind: string; startsAt: Date }>
  }> = []
  let dbError = ''

  try {
    projects = await prisma.project.findMany({
      where: statusIn ? { status: { in: statusIn } } : undefined,
      orderBy: { updatedAt: 'desc' },
      take: 80,
      select: {
        id: true,
        code: true,
        title: true,
        status: true,
        startDate: true,
        createdAt: true,
        customer: { select: { name: true, companyName: true } },
        owner: { select: { name: true } },
        scheduleItems: {
          where: { kind: 'SET' },
          select: { kind: true, startsAt: true },
          orderBy: { startsAt: 'asc' },
          take: 1,
        },
      },
    })
  } catch (error) {
    dbError = error instanceof Error ? error.message : 'database_unavailable'
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold text-zinc-900">項目</h1>
        <p className="mt-1 text-sm text-zinc-500">
          預設顯示進行中。已完成／已取消為封存狀態，不刪除資料。項目不提供硬刪。
        </p>
      </div>

      <nav className="flex gap-1 overflow-x-auto border-b border-zinc-200" aria-label="項目篩選">
        {PROJECT_LIST_FILTERS.map((f) => {
          const active = f.id === filter
          return (
            <Link
              key={f.id}
              href={f.id === 'open' ? '/projects' : `/projects?filter=${f.id}`}
              className={`whitespace-nowrap px-3 py-2 text-sm font-semibold ${
                active
                  ? 'border-b-2 border-zinc-900 text-zinc-900'
                  : 'border-b-2 border-transparent text-zinc-500'
              }`}
            >
              {f.label}
            </Link>
          )
        })}
      </nav>

      {dbError ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          資料庫尚未就緒：{dbError}
        </div>
      ) : projects.length === 0 ? (
        <div className="rounded-2xl border border-zinc-200 bg-white p-8 text-center text-sm text-zinc-500">
          {filter === 'open' ? (
            <>
              暫無進行中項目。先到{' '}
              <Link href="/quotes" className="font-semibold text-zinc-900 underline">
                報價
              </Link>{' '}
              確認接受一張單。
            </>
          ) : (
            `此篩選下暫無項目。`
          )}
        </div>
      ) : (
        <ul className="divide-y divide-zinc-100 overflow-hidden rounded-2xl border border-zinc-200 bg-white">
          {projects.map((p) => (
            <li key={p.id}>
              <ProjectListCard
                id={p.id}
                code={p.code}
                title={p.title}
                date={resolveProjectCardDate({
                  setupStartsAt: earliestSetupStartsAt(p.scheduleItems),
                  startDate: p.startDate,
                  createdAt: p.createdAt,
                })}
                companyName={p.customer?.companyName}
                customerName={p.customer?.name}
                ownerName={p.owner?.name}
                href={`/projects/${p.id}`}
                metaExtra={
                  <div className="mt-0.5 text-xs text-zinc-400">
                    {PROJECT_STATUS_LABELS[p.status]}
                  </div>
                }
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
