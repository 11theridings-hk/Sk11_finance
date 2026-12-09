import ModuleLockedPanel from '@/components/ModuleLockedPanel'
import { isModulePageOpen } from '@/lib/modules/guard'

export default async function QuotesLayout({
  children,
}: {
  children: React.ReactNode
}) {
  if (!(await isModulePageOpen('quotes-ops'))) {
    return (
      <ModuleLockedPanel
        moduleId="quotes-ops"
        blurb="報價、接單與項目營運已在系統內提供。開通後即可建立報價與管理項目。"
      />
    )
  }
  return children
}
