import { redirect } from 'next/navigation'
import { getSession } from '@/lib/auth'
import { can } from '@/lib/roles'
import { getAiSettingsStatus } from '@/lib/ai/config'
import { AI_TEXT_MODEL_OPTIONS, AI_VISION_MODEL_OPTIONS } from '@/lib/ai/models'
import { saveAiModelSettings } from '@/app/actions/ai-settings'
import AiSettingsForm from '@/components/AiSettingsForm'

export const dynamic = 'force-dynamic'

export default async function SettingsAiPage() {
  const session = await getSession().catch(() => null)
  if (!session) redirect('/login')
  if (!can(session, 'manageCompany')) redirect('/settings')

  const { isModulePageOpen } = await import('@/lib/modules/guard')
  if (!(await isModulePageOpen('ai'))) {
    const { default: ModuleLockedPanel } = await import('@/components/ModuleLockedPanel')
    return (
      <ModuleLockedPanel
        moduleId="ai"
        blurb="AI 為獨立付費板塊：收據／報價 OCR、Vision、WhatsApp 意圖與潤飾。開通後可在此選擇模型。"
      />
    )
  }

  const status = await getAiSettingsStatus()

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-base font-semibold text-zinc-900">AI／OpenRouter</h2>
        <p className="mt-1 text-sm text-zinc-500">
          API Key 只放環境變數；呢頁揀文字／Vision 模型。無 Key 時 OCR 同 AI 過濾會停用，其餘系統同
          WhatsApp 短代號仍可用。
        </p>
      </div>
      <AiSettingsForm
        status={status}
        textOptions={AI_TEXT_MODEL_OPTIONS}
        visionOptions={AI_VISION_MODEL_OPTIONS}
        action={saveAiModelSettings}
      />
    </div>
  )
}
