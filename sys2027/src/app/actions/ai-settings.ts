'use server'

import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { requireSession } from '@/lib/auth'
import { requireCapability } from '@/lib/roles'
import { writeAudit } from '@/lib/audit'
import { aiBaseUrl, invalidateAiModelOverridesCache } from '@/lib/ai/config'
import {
  AI_TEXT_MODEL_OPTIONS,
  AI_VISION_MODEL_OPTIONS,
  resolveAiModelId,
} from '@/lib/ai/models'

const ALLOWED_TEXT = new Set(AI_TEXT_MODEL_OPTIONS.map((o) => o.id))
const ALLOWED_VISION = new Set(AI_VISION_MODEL_OPTIONS.map((o) => o.id))

function pickModel(raw: FormDataEntryValue | null, allowed: Set<string>) {
  // Persist the user's chosen id (e.g. qwen3-vl-32b); runtime resolve remaps only on OpenRouter.
  const chosen = String(raw || '').trim()
  if (!chosen || chosen === '__env__') return null
  const s = resolveAiModelId(chosen, aiBaseUrl())
  // Allow curated list (including 32b id), or custom provider/model.
  if (allowed.has(chosen) || allowed.has(s)) return chosen.slice(0, 120)
  if (/^[a-z0-9._-]+\/[a-z0-9._:+-]+$/i.test(chosen) || /^gpt-4o(-mini)?$/i.test(chosen)) {
    return chosen.slice(0, 120)
  }
  throw new Error('無效的模型 ID')
}

export async function saveAiModelSettings(formData: FormData) {
  const session = await requireSession()
  requireCapability(session, 'manageCompany')
  const { requireModule } = await import('@/lib/modules')
  await requireModule('ai')

  const aiTextModel = pickModel(formData.get('aiTextModel'), ALLOWED_TEXT)
  const aiVisionModel = pickModel(formData.get('aiVisionModel'), ALLOWED_VISION)

  await prisma.companyProfile.upsert({
    where: { id: 'default' },
    create: {
      id: 'default',
      companyName: '',
      aiTextModel,
      aiVisionModel,
    },
    update: {
      aiTextModel,
      aiVisionModel,
    },
  })

  invalidateAiModelOverridesCache()

  await writeAudit({
    entityType: 'CompanyProfile',
    entityId: 'default',
    action: 'UPDATE',
    summary: `AI 模型：文字=${aiTextModel || 'env'}／Vision=${aiVisionModel || 'env'}`,
    actorId: session.userId,
    payload: { aiTextModel, aiVisionModel },
  })

  revalidatePath('/settings/ai')
}
