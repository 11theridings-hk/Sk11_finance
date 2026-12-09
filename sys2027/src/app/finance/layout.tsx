import ModuleLockedPanel from '@/components/ModuleLockedPanel'
import { isModulePageOpen } from '@/lib/modules/guard'

export default async function FinanceLayout({
  children,
}: {
  children: React.ReactNode
}) {
  if (!(await isModulePageOpen('finance'))) {
    return <ModuleLockedPanel moduleId="finance" />
  }
  return children
}
