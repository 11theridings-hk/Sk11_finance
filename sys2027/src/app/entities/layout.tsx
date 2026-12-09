import ModuleLockedPanel from '@/components/ModuleLockedPanel'
import { isModulePageOpen } from '@/lib/modules/guard'

export default async function EntitiesLayout({
  children,
}: {
  children: React.ReactNode
}) {
  if (!(await isModulePageOpen('entities'))) {
    return (
      <ModuleLockedPanel
        moduleId="entities"
        blurb="實體板塊可把收支分類 L1 標成代管公司／品牌，並獨立檢視帳目與產生財務報表。開通後即可使用。"
      />
    )
  }
  return children
}
