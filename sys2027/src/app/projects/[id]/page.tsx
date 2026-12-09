import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { getSession } from '@/lib/auth'
import { can, canCreateLedger, canCreateScheduleItem, canViewProjectReceivables } from '@/lib/roles'
import { prisma } from '@/lib/prisma'
import { formatHkd, roundMoney } from '@/lib/money'
import { listStaffOptions } from '@/lib/staff'
import {
  addProjectUpdate,
  updateProjectOwner,
  updateProjectWhatsAppGroup,
} from '@/app/actions/projects'
import {
  parseProjectDetailTab,
  type ProjectDetailTab,
} from '@/lib/project-detail-tabs'
import { evaluateProjectCompletion, PROJECT_STATUS_LABELS } from '@/lib/project-status'
import ProjectDetailTabNav from '@/components/ProjectDetailTabNav'
import ProjectScheduleSection from '@/components/ProjectScheduleSection'
import ProjectChangeOrderSection from '@/components/ProjectChangeOrderSection'
import ProjectReceivablesSection from '@/components/ProjectReceivablesSection'
import ProjectLedgerSection from '@/components/ProjectLedgerSection'
import FinancePayablesPanel from '@/components/FinancePayablesPanel'
import ProjectLogSection from '@/components/ProjectLogSection'
import { listOpenPayables, sumOpenPayables } from '@/lib/accounts-payable'
import ProjectBillingProgress, { sumQuoteLines } from '@/components/ProjectBillingProgress'
import ProjectStatusPanel from '@/components/ProjectStatusPanel'
import { formatHkDate } from '@/lib/working-days'
import { resolveLedgerCategoryTree } from '@/lib/ledger-categories'
import {
  earliestSetupStartsAt,
  projectCardHeadline,
  resolveProjectCardDate,
} from '@/lib/project-card'

export const dynamic = 'force-dynamic'

export default async function ProjectDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ tab?: string }>
}) {
  const session = await getSession().catch(() => null)
  if (!session) redirect('/login')
  if (!can(session, 'viewProjects')) redirect('/')

  const { id } = await params
  const sp = await searchParams
  const project = await prisma.project.findUnique({
    where: { id },
    include: {
      customer: true,
      owner: { select: { id: true, name: true, email: true, phoneDigits: true } },
      order: {
        include: {
          quote: {
            include: {
              owner: { select: { name: true } },
              lines: { orderBy: { sortOrder: 'asc' } },
            },
          },
          owner: { select: { name: true } },
        },
      },
      receivables: { orderBy: { createdAt: 'asc' } },
      ledgerEntries: {
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
        take: 50,
        include: { attachments: { orderBy: { createdAt: 'asc' } } },
      },
      changeOrders: {
        orderBy: { createdAt: 'desc' },
        include: {
          lines: { orderBy: { sortOrder: 'asc' } },
          createdBy: { select: { name: true } },
        },
      },
      scheduleItems: {
        orderBy: [{ startsAt: 'asc' }, { sortOrder: 'asc' }],
        include: { attachments: { orderBy: { createdAt: 'asc' } } },
      },
      updates: {
        orderBy: { createdAt: 'desc' },
        take: 30,
        include: { author: { select: { name: true } } },
      },
    },
  })
  if (!project) notFound()

  const staff = await listStaffOptions()
  const company = await prisma.companyProfile.findUnique({ where: { id: 'default' } })
  const { isModuleActive } = await import('@/lib/modules')
  const aiModuleActive = await isModuleActive('ai')
  const incomeCategoryTree = resolveLedgerCategoryTree('INCOME', company)
  const expenseCategoryTree = resolveLedgerCategoryTree('EXPENSE', company)
  const audit = await prisma.auditEvent.findMany({
    where: { projectId: project.id },
    orderBy: { createdAt: 'desc' },
    take: 20,
    include: { actor: { select: { name: true } } },
  })

  const receivableTotal = project.receivables.reduce((s, r) => s + r.amount, 0)
  const paidTotal = project.receivables.reduce((s, r) => s + r.paidAmount, 0)
  const canUpdate = can(session, 'updateProjectLog')
  const canSeePnl = can(session, 'viewFinance')
  const canSeeReceivables = canViewProjectReceivables(session, project.ownerId)
  const canManageFinance = can(session, 'manageFinance')
  const canLedger = canCreateLedger(session)
  const canSeeQuotes = can(session, 'viewQuotes')
  const canManageChangeOrders = can(session, 'manageQuotes')
  const canChangeOwner = ['ADMIN', 'FINANCE', 'QUOTER'].includes(session.role)
  const canCreateWork = canCreateScheduleItem(session, {
    updaterCanCreateScheduleItems: company?.updaterCanCreateScheduleItems ?? true,
  })
  const confirmedDelta = project.changeOrders
    .filter((c) => c.status === 'CONFIRMED')
    .reduce((s, c) => s + c.amountDelta, 0)
  const quoteLinesForBilling =
    project.order?.quote?.lines.map((l) => ({
      id: l.id,
      description: l.description,
      quantity: l.quantity,
      unitPrice: l.unitPrice,
      amount: l.amount,
    })) || []
  const quoteTotalForBilling = sumQuoteLines(quoteLinesForBilling)
  const canManageStatus = can(session, 'viewFinance') || can(session, 'manageUsers')
  const completion = evaluateProjectCompletion({
    scheduleItems: project.scheduleItems,
    receivables: project.receivables,
    changeOrders: project.changeOrders,
  })
  const projectPayables =
    canLedger || canSeePnl
      ? await listOpenPayables({ projectId: project.id })
      : []
  const projectPayableTotal =
    canLedger || canSeePnl ? await sumOpenPayables({ projectId: project.id }) : 0

  const ledgerEntries = project.ledgerEntries
  function mapLedgerRow(e: (typeof ledgerEntries)[number]) {
    return {
      id: e.id,
      type: e.type,
      dateLabel: formatHkDate(e.date),
      amount: e.amount,
      category: e.category,
      note: e.note,
      isPayable: e.isPayable,
      payablePaidAtLabel: e.payablePaidAt ? formatHkDate(e.payablePaidAt) : null,
      voidedAtLabel: e.voidedAt ? formatHkDate(e.voidedAt) : null,
      voidReason: e.voidReason,
      attachments: e.attachments.map((a) => ({
        id: a.id,
        fileUrl: a.fileUrl,
        fileName: a.fileName,
        sourceName: a.sourceName,
        size: a.size,
      })),
    }
  }

  const allowedTabs: ProjectDetailTab[] = ['overview', 'work']
  if (canManageChangeOrders) allowedTabs.push('changes')
  allowedTabs.push('log')
  if (canSeeReceivables) allowedTabs.push('receivables')
  if (canSeeQuotes || canSeePnl) allowedTabs.push('audit')

  const activeTab = parseProjectDetailTab(sp.tab, allowedTabs)

  async function postUpdate(formData: FormData) {
    'use server'
    await addProjectUpdate(id, formData)
  }

  async function changeOwner(formData: FormData) {
    'use server'
    await updateProjectOwner(id, formData)
  }

  const tabCounts: Partial<Record<ProjectDetailTab, number>> = {
    work: project.scheduleItems.length,
    changes: project.changeOrders.length,
    log: project.updates.length,
    receivables: project.receivables.length,
    audit: audit.length,
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-zinc-900">
            {projectCardHeadline(
              project.title,
              resolveProjectCardDate({
                setupStartsAt: earliestSetupStartsAt(project.scheduleItems),
                startDate: project.startDate,
                createdAt: project.createdAt,
              })
            )}
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            {[project.customer?.companyName, project.customer?.name].filter(Boolean).join(' · ') ||
              '未指定客戶'}
          </p>
          <p className="mt-0.5 text-sm text-zinc-500">
            {project.code}
            {project.owner ? ` · 負責人 ${project.owner.name}` : ''}
            {' · '}
            {PROJECT_STATUS_LABELS[project.status]}
            {project.order && canSeeQuotes ? ` · 訂單 ${project.order.number}` : ''}
          </p>
        </div>
        <Link
          href={
            project.status === 'COMPLETED'
              ? '/projects?filter=completed'
              : project.status === 'CANCELLED'
                ? '/projects?filter=cancelled'
                : '/projects'
          }
          className="rounded-xl bg-zinc-100 px-3 py-2 text-sm font-semibold text-zinc-700"
        >
          ← 返回項目列表
        </Link>
      </div>

      {canSeeReceivables ? (
        <div className="grid grid-cols-3 gap-2 sm:gap-4">
          <div className="rounded-2xl border border-zinc-200 bg-white p-3 sm:p-4">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 sm:text-xs">
              應收
            </div>
            <div className="mt-1 text-sm font-semibold sm:text-lg">{formatHkd(receivableTotal)}</div>
          </div>
          <div className="rounded-2xl border border-zinc-200 bg-white p-3 sm:p-4">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 sm:text-xs">
              已收
            </div>
            <div className="mt-1 text-sm font-semibold sm:text-lg">{formatHkd(paidTotal)}</div>
          </div>
          <div className="rounded-2xl border border-zinc-200 bg-white p-3 sm:p-4">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 sm:text-xs">
              未收
            </div>
            <div className="mt-1 text-sm font-semibold sm:text-lg">
              {formatHkd(receivableTotal - paidTotal)}
            </div>
          </div>
        </div>
      ) : null}

      {canSeeReceivables && confirmedDelta !== 0 ? (
        <p className="text-xs text-zinc-500">
          已確認後加／減單淨額 {confirmedDelta >= 0 ? '+' : ''}
          {formatHkd(confirmedDelta)}（已反映於應收）
        </p>
      ) : null}

      <ProjectDetailTabNav
        projectId={project.id}
        active={activeTab}
        tabs={allowedTabs}
        counts={tabCounts}
      />

      {activeTab === 'overview' ? (
        <div className="space-y-4">
          <ProjectStatusPanel
            projectId={project.id}
            status={project.status}
            canManageStatus={canManageStatus}
            completion={completion}
          />

          <section className="rounded-2xl border border-zinc-200 bg-white p-4 text-sm">
            <h2 className="text-sm font-semibold text-zinc-900">本公司負責人（可按進程更換）</h2>
            <dl className="mt-3 space-y-2 text-zinc-600">
              {canSeeQuotes ? (
                <>
                  <div>
                    <dt className="text-xs text-zinc-400">報價階段</dt>
                    <dd>{project.order?.quote?.owner?.name || '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-zinc-400">訂單階段</dt>
                    <dd>{project.order?.owner?.name || '—'}</dd>
                  </div>
                </>
              ) : null}
              <div>
                <dt className="text-xs text-zinc-400">項目階段</dt>
                <dd>
                  {project.owner
                    ? `${project.owner.name}${project.owner.phoneDigits ? ` · ${project.owner.phoneDigits}` : ''}`
                    : '—'}
                </dd>
              </div>
            </dl>
            {canChangeOwner ? (
              <form action={changeOwner} className="mt-4 space-y-2">
                <select
                  name="ownerId"
                  defaultValue={project.ownerId || ''}
                  className="w-full rounded-xl border border-zinc-200 px-3 py-2.5 text-sm"
                >
                  {staff.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} · {s.role}
                      {s.phoneDigits ? ` · ${s.phoneDigits}` : ''}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  className="w-full rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white sm:w-auto"
                >
                  更新項目負責人
                </button>
              </form>
            ) : null}
          </section>

          {canManageStatus || can(session, 'manageWhatsApp') ? (
            <section className="rounded-2xl border border-zinc-200 bg-white p-4 text-sm">
              <h2 className="text-sm font-semibold text-zinc-900">WhatsApp 項目群</h2>
              <p className="mt-1 text-xs text-zinc-500">
                排程提醒優先發到此群；留空則用公司「大眾群組」。JID 須以 @g.us 結尾。
              </p>
              <form
                action={updateProjectWhatsAppGroup.bind(null, project.id)}
                className="mt-3 space-y-2"
              >
                <input
                  name="whatsappGroupJid"
                  defaultValue={project.whatsappGroupJid || ''}
                  placeholder="貼上真實群組 JID（須以 @g.us 結尾）"
                  className="w-full rounded-xl border border-zinc-200 px-3 py-2.5 text-sm"
                />
                <button
                  type="submit"
                  className="w-full rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white sm:w-auto"
                >
                  儲存群組
                </button>
              </form>
            </section>
          ) : null}

          {project.order?.quote && (canSeeQuotes || canSeeReceivables) ? (
            <ProjectBillingProgress
              quoteId={project.order.quote.id}
              quoteNumber={project.order.quote.number}
              quoteLines={quoteLinesForBilling}
              quoteTotal={quoteTotalForBilling}
              changeOrders={project.changeOrders
                .filter((c) => c.status === 'CONFIRMED')
                .map((c) => ({
                  id: c.id,
                  number: c.number,
                  title: c.title,
                  type: c.type,
                  amountDelta: c.amountDelta,
                  status: c.status,
                }))}
              changeDelta={confirmedDelta}
              grandTotal={roundMoney(quoteTotalForBilling + confirmedDelta)}
            />
          ) : null}

          {canSeePnl ? (
            <section className="rounded-2xl border border-zinc-200 bg-white p-4 text-sm">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-zinc-900">項目財務報告</h2>
                  <p className="mt-1 text-xs text-zinc-500">
                    彙整報價、已確認後加、應收／已收、Ledger 支出，下載 PDF 作單項目盈虧紀錄。
                  </p>
                </div>
                <Link
                  href={`/projects/${project.id}/finance-report/print`}
                  className="rounded-xl bg-zinc-900 px-3 py-2 text-sm font-semibold text-white"
                >
                  產生財務報告
                </Link>
              </div>
            </section>
          ) : null}

          {canLedger && !canSeePnl ? (
            <>
              <ProjectLedgerSection
                projectId={project.id}
                projectCode={project.code}
                projectTitle={project.title}
                canManage={canLedger}
                incomeCategoryTree={incomeCategoryTree}
                expenseCategoryTree={expenseCategoryTree}
                entries={project.ledgerEntries
                  .filter((e) => e.createdById === session.userId)
                  .map(mapLedgerRow)}
                aiModuleActive={aiModuleActive}
              />
              <FinancePayablesPanel
                items={projectPayables.filter((p) =>
                  project.ledgerEntries.some(
                    (e) => e.id === p.id && e.createdById === session.userId
                  )
                )}
                total={roundMoney(
                  projectPayables
                    .filter((p) =>
                      project.ledgerEntries.some(
                        (e) => e.id === p.id && e.createdById === session.userId
                      )
                    )
                    .reduce((s, p) => s + p.amount, 0)
                )}
                canManage={canLedger}
                title="本項目應付款（未付）"
              />
            </>
          ) : null}

          <section className="rounded-2xl border border-zinc-200 bg-white p-4 text-sm text-zinc-600">
            <h2 className="text-sm font-semibold text-zinc-900">本頁分類</h2>
            <p className="mt-2 text-xs text-zinc-500">
              概覽睇收費進程與財務報告；「後加項」只做變更單建立／確認。「應收」係付款期數。工作／日誌撳「＋」先展開新增。
            </p>
          </section>
        </div>
      ) : null}

      {activeTab === 'work' ? (
        <ProjectScheduleSection
          projectId={project.id}
          canEdit={canUpdate}
          canCreate={canCreateWork}
          items={project.scheduleItems.map((item) => ({
            id: item.id,
            kind: item.kind,
            title: item.title,
            location: item.location,
            notes: item.notes,
            startsAt: item.startsAt.toISOString(),
            endsAt: item.endsAt ? item.endsAt.toISOString() : null,
            completedAt: item.completedAt ? item.completedAt.toISOString() : null,
            attachments: item.attachments.map((a) => ({
              id: a.id,
              fileUrl: a.fileUrl,
              fileName: a.fileName,
              sourceName: a.sourceName,
              size: a.size,
            })),
          }))}
        />
      ) : null}

      {activeTab === 'changes' && canManageChangeOrders ? (
        <ProjectChangeOrderSection
          projectId={project.id}
          canManage={canManageChangeOrders}
          defaultTerms={company?.defaultChangeOrderTerms}
          items={project.changeOrders.map((co) => ({
            id: co.id,
            number: co.number,
            type: co.type,
            status: co.status,
            title: co.title,
            description: co.description,
            terms: co.terms,
            remarks: co.remarks,
            amountDelta: co.amountDelta,
            confirmedAt: co.confirmedAt ? co.confirmedAt.toISOString() : null,
            createdAt: co.createdAt.toISOString(),
            createdByName: co.createdBy.name,
            lines: co.lines.map((line) => ({
              id: line.id,
              description: line.description,
              amountDelta: line.amountDelta,
            })),
          }))}
        />
      ) : null}

      {activeTab === 'log' ? (
        <ProjectLogSection
          canCreate={canUpdate}
          action={postUpdate}
          entries={project.updates.map((u) => ({
            id: u.id,
            body: u.body,
            createdAtLabel: u.createdAt.toLocaleString('zh-HK', { timeZone: 'Asia/Hong_Kong' }),
            authorName: u.author.name,
          }))}
        />
      ) : null}

      {activeTab === 'receivables' && canSeeReceivables ? (
        <div className="space-y-4">
          {canSeePnl ? (
            <>
              <ProjectLedgerSection
                projectId={project.id}
                projectCode={project.code}
                projectTitle={project.title}
                canManage={canLedger}
                incomeCategoryTree={incomeCategoryTree}
                expenseCategoryTree={expenseCategoryTree}
                entries={project.ledgerEntries.map(mapLedgerRow)}
                aiModuleActive={aiModuleActive}
              />
              <FinancePayablesPanel
                items={projectPayables}
                total={projectPayableTotal}
                canManage={canLedger}
                title="本項目應付款（未付）"
              />
            </>
          ) : null}
          <ProjectReceivablesSection
            projectId={project.id}
            canManage={canManageFinance}
            showFinanceReport={canSeePnl}
            items={project.receivables.map((r) => ({
              id: r.id,
              label: r.label,
              status: r.status,
              amount: r.amount,
              paidAmount: r.paidAmount,
              dueDate: r.dueDate ? r.dueDate.toISOString() : null,
            }))}
          />
        </div>
      ) : null}

      {activeTab === 'audit' && (canSeeQuotes || canSeePnl) ? (
        <section className="rounded-2xl border border-zinc-200 bg-white p-4">
          <h2 className="text-sm font-semibold text-zinc-900">系統審計</h2>
          {audit.length === 0 ? (
            <p className="mt-2 text-sm text-zinc-500">尚無紀錄</p>
          ) : (
            <ul className="mt-3 space-y-2 text-sm">
              {audit.map((e) => (
                <li key={e.id} className="rounded-xl bg-zinc-50 px-3 py-2">
                  <div className="font-medium text-zinc-900">{e.summary}</div>
                  <div className="text-xs text-zinc-500">
                    {e.createdAt.toLocaleString('zh-HK', { timeZone: 'Asia/Hong_Kong' })}
                    {e.actor ? ` · ${e.actor.name}` : ''}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}
    </div>
  )
}
