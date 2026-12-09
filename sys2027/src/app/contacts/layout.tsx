import ModuleLockedPanel from '@/components/ModuleLockedPanel'
import { isModulePageOpen } from '@/lib/modules/guard'

export default async function ContactsLayout({
  children,
}: {
  children: React.ReactNode
}) {
  if (!(await isModulePageOpen('quotes-ops'))) {
    return (
      <ModuleLockedPanel
        moduleId="quotes-ops"
        blurb="聯絡人資料隨「報價＋項目／工作」一併開通。"
      />
    )
  }
  return children
}
