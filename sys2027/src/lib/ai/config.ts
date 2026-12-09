import { prisma } from '@/lib/prisma'
import { DEFAULT_AI_VISION_MODEL, resolveAiModelId } from '@/lib/ai/models'

/** Shared OpenAI-compatible settings (OpenRouter / OpenAI). API key = env only. */

type ModelOverrides = {
  text: string | null
  vision: string | null
}

let overridesCache: ModelOverrides | null = null
let overridesCachedAt = 0
const OVERRIDES_TTL_MS = 30_000

/** OpenAI-compatible API key (OpenRouter sk-or-… or OpenAI sk-…). */
export function aiApiKey() {
  return (process.env.OPENAI_API_KEY || process.env.WA_AI_API_KEY || '').trim()
}

export function aiBaseUrl() {
  return (
    process.env.OPENAI_BASE_URL ||
    process.env.WA_AI_BASE_URL ||
    'https://api.openai.com/v1'
  ).replace(/\/$/, '')
}

function envTextModel() {
  return resolveAiModelId(
    process.env.OPENAI_MODEL || process.env.WA_AI_MODEL || 'openai/gpt-4o-mini',
    aiBaseUrl()
  )
}

function envVisionModel() {
  return resolveAiModelId(
    process.env.OPENAI_VISION_MODEL ||
      process.env.WA_AI_VISION_MODEL ||
      process.env.OPENAI_MODEL ||
      process.env.WA_AI_MODEL ||
      DEFAULT_AI_VISION_MODEL,
    aiBaseUrl()
  )
}

export async function loadAiModelOverrides(force = false): Promise<ModelOverrides> {
  const now = Date.now()
  if (!force && overridesCache && now - overridesCachedAt < OVERRIDES_TTL_MS) {
    return overridesCache
  }
  try {
    const row = await prisma.companyProfile.findUnique({
      where: { id: 'default' },
      select: { aiTextModel: true, aiVisionModel: true },
    })
    overridesCache = {
      text: row?.aiTextModel?.trim() || null,
      vision: row?.aiVisionModel?.trim() || null,
    }
  } catch {
    overridesCache = { text: null, vision: null }
  }
  overridesCachedAt = now
  return overridesCache
}

/** Clear cache after settings save. */
export function invalidateAiModelOverridesCache() {
  overridesCache = null
  overridesCachedAt = 0
}

/** Sync read of last-loaded overrides + env (call loadAiModelOverrides first in request). */
export function aiTextModel() {
  return resolveAiModelId(overridesCache?.text || envTextModel(), aiBaseUrl())
}

export function aiVisionModel() {
  return resolveAiModelId(overridesCache?.vision || envVisionModel(), aiBaseUrl())
}

export async function resolveAiTextModel() {
  await loadAiModelOverrides()
  return aiTextModel()
}

export async function resolveAiVisionModel() {
  await loadAiModelOverrides()
  return aiVisionModel()
}

export function aiEnabled() {
  return Boolean(aiApiKey())
}

export function aiProviderLabel() {
  const base = aiBaseUrl()
  if (base.includes('openrouter.ai')) return 'OpenRouter'
  if (base.includes('api.openai.com')) return 'OpenAI'
  return base.replace(/^https?:\/\//, '').split('/')[0] || 'Custom'
}

/** Headers for OpenAI-compatible APIs (OpenRouter recommends Referer + X-Title). */
export function aiRequestHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${aiApiKey()}`,
    'Content-Type': 'application/json',
  }
  if (aiBaseUrl().includes('openrouter.ai')) {
    const referer = (
      process.env.APP_BASE_URL ||
      process.env.NEXT_PUBLIC_APP_URL ||
      'https://sys2027.up.railway.app'
    ).replace(/\/$/, '')
    headers['HTTP-Referer'] = referer
    headers['X-Title'] = 'deco-sys'
  }
  return headers
}

/** Status payload for ADMIN settings (never includes the key). */
export async function getAiSettingsStatus() {
  const overrides = await loadAiModelOverrides(true)
  const base = aiBaseUrl()
  const textRaw = overrides.text || envTextModel()
  const visionRaw = overrides.vision || envVisionModel()
  return {
    enabled: aiEnabled(),
    provider: aiProviderLabel(),
    baseUrl: base,
    keyConfigured: aiEnabled(),
    textModel: resolveAiModelId(textRaw, base),
    visionModel: resolveAiModelId(visionRaw, base),
    textModelSource: overrides.text ? ('company' as const) : ('env' as const),
    visionModelSource: overrides.vision ? ('company' as const) : ('env' as const),
    envTextDefault: envTextModel(),
    envVisionDefault: envVisionModel(),
  }
}
