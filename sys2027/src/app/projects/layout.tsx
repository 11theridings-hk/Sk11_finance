import ModuleLockedPanel from '@/components/ModuleLockedPanel'
import { isModulePageOpen } from '@/lib/modules/guard'

export default async function ProjectsLayout({
  children,
}: {
  children: React.ReactNode
}) {
  if (!(await isModulePageOpen('quotes-ops'))) {
    return (
      <ModuleLockedPanel
        moduleId="quotes-ops"
        blurb="項目與現場工作管理已在系統內提供。開通「報價＋項目／工作」後即可使用。"
      />
    )
  }
  return children
}
