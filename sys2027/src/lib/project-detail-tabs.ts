export const PROJECT_DETAIL_TABS = [
  'overview',
  'work',
  'changes',
  'log',
  'receivables',
  'audit',
] as const

export type ProjectDetailTab = (typeof PROJECT_DETAIL_TABS)[number]

export const PROJECT_DETAIL_TAB_LABELS: Record<ProjectDetailTab, string> = {
  overview: '概覽',
  work: '工作',
  changes: '後加項',
  log: '日誌',
  receivables: '應收',
  audit: '審計',
}

export function parseProjectDetailTab(
  raw: string | null | undefined,
  allowed: ProjectDetailTab[]
): ProjectDetailTab {
  const value = String(raw || '').trim() as ProjectDetailTab
  if (allowed.includes(value)) return value
  return allowed[0] || 'overview'
}

export function buildProjectDetailTabHref(projectId: string, tab: ProjectDetailTab) {
  return `/projects/${projectId}?tab=${tab}`
}
