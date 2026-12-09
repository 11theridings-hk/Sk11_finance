/** Curated OpenAI-compatible model presets (OpenRouter / other gateways). */

export type AiModelOption = {
  id: string
  label: string
  note: string
}

/** Always-safe renames (retired ids). */
export const AI_MODEL_ALIASES: Record<string, string> = {
  'google/gemini-2.5-flash': 'google/gemini-2.5-flash-lite',
  'google/gemini-2.0-flash': 'google/gemini-2.5-flash-lite',
  'google/gemini-2.5-pro': 'google/gemini-2.5-pro-preview',
}

/**
 * Only when BASE_URL is OpenRouter: their catalog has no qwen3-vl-32b.
 * Other gateways (用戶實際在用嘅服務) 可原樣傳 `qwen/qwen3-vl-32b-instruct`.
 */
export const OPENROUTER_ONLY_ALIASES: Record<string, string> = {
  'qwen/qwen3-vl-32b-instruct': 'qwen/qwen3-vl-30b-a3b-instruct',
  'qwen/qwen3-vl-32b': 'qwen/qwen3-vl-30b-a3b-instruct',
}

export function isOpenRouterBase(baseUrl?: string) {
  const b = String(baseUrl || '').toLowerCase()
  return b.includes('openrouter.ai')
}

export function resolveAiModelId(raw: string, baseUrl?: string): string {
  const id = String(raw || '').trim()
  if (!id) return id
  const always = AI_MODEL_ALIASES[id]
  if (always) return always
  if (isOpenRouterBase(baseUrl) && OPENROUTER_ONLY_ALIASES[id]) {
    return OPENROUTER_ONLY_ALIASES[id]
  }
  return id
}

/** Fast text: WA intent, polish, early weekly review. */
export const AI_TEXT_MODEL_OPTIONS: AiModelOption[] = [
  {
    id: 'openai/gpt-4o-mini',
    label: 'OpenAI GPT-4o mini',
    note: '穩、JSON 好；WhatsApp 首選',
  },
  {
    id: 'google/gemini-2.5-flash-lite',
    label: 'Google Gemini 2.5 Flash Lite',
    note: '平快；OpenRouter 現用 Flash',
  },
  {
    id: 'google/gemini-3.5-flash',
    label: 'Google Gemini 3.5 Flash',
    note: '較新 Flash',
  },
  {
    id: 'anthropic/claude-sonnet-4',
    label: 'Claude Sonnet 4',
    note: '檢討／分析升級用（較貴）',
  },
  {
    id: 'openai/gpt-4o',
    label: 'OpenAI GPT-4o',
    note: '較強文字；低頻分析',
  },
  {
    id: 'gpt-4o-mini',
    label: 'gpt-4o-mini（官方 OpenAI 名）',
    note: 'BASE_URL 指 api.openai.com 時用',
  },
]

/** Vision: ledger OCR + quote scope OCR. */
export const AI_VISION_MODEL_OPTIONS: AiModelOption[] = [
  {
    id: 'qwen/qwen3-vl-32b-instruct',
    label: 'Qwen3 VL 32B Instruct',
    note: '預設；OpenRouter 對應 30B-A3B（帳戶擋 OpenAI／Google 時仍可用）',
  },
  {
    id: 'qwen/qwen3-vl-30b-a3b-instruct',
    label: 'Qwen3 VL 30B-A3B',
    note: 'OpenRouter catalog 現成 id',
  },
  {
    id: 'qwen/qwen3-vl-8b-instruct',
    label: 'Qwen3 VL 8B',
    note: '較平快的 Qwen Vision',
  },
  {
    id: 'qwen/qwen2.5-vl-72b-instruct',
    label: 'Qwen2.5 VL 72B',
    note: '大圖／複雜截圖升級',
  },
  {
    id: 'openai/gpt-4o-mini',
    label: 'OpenAI GPT-4o mini',
    note: '後備（若帳戶被擋 OpenAI 會 403 ToS）',
  },
  {
    id: 'openai/gpt-4o',
    label: 'OpenAI GPT-4o',
    note: '手寫／複雜圖；同受帳戶供應商限制',
  },
  {
    id: 'google/gemini-2.5-flash-lite',
    label: 'Google Gemini 2.5 Flash Lite',
    note: '平價；帳戶限制時易 403',
  },
  {
    id: 'gpt-4o-mini',
    label: 'gpt-4o-mini（官方 OpenAI 名）',
    note: 'BASE_URL 指 api.openai.com 時用',
  },
]

/**
 * Default Vision：你指定嘅 Qwen3 VL 32B（OpenRouter 會對應 30B-A3B）。
 * OpenRouter 帳戶若被擋 OpenAI／Google，換 GPT 都一樣 403 — 應優先開源 VL。
 */
export const DEFAULT_AI_VISION_MODEL = 'qwen/qwen3-vl-32b-instruct'

/** Last-resort when Qwen／設定模型失敗. */
export const AI_VISION_FALLBACK_MODEL = 'openai/gpt-4o-mini'

export function visionModelFallbackChain(primary: string, baseUrl?: string): string[] {
  const p = resolveAiModelId(primary, baseUrl)
  const openWeight = [
    'qwen/qwen3-vl-30b-a3b-instruct',
    'qwen/qwen3-vl-8b-instruct',
    'qwen/qwen2.5-vl-72b-instruct',
  ]
  const chain = [p, ...openWeight, AI_VISION_FALLBACK_MODEL, 'openai/gpt-4o']
  return [...new Set(chain.filter(Boolean))]
}

/** Quote OCR uses same chain（Qwen 優先；GPT 只作後備）. */
export function quoteOcrVisionChain(primary: string, baseUrl?: string): string[] {
  return visionModelFallbackChain(primary, baseUrl)
}

/** Text structuring for paste-only quote drafts（OpenAI 被擋時改試 Qwen／DeepSeek）. */
export function textModelFallbackChain(primary: string, baseUrl?: string): string[] {
  const p = resolveAiModelId(primary, baseUrl)
  return [
    ...new Set(
      [
        p,
        'qwen/qwen3-32b',
        'qwen/qwen-2.5-72b-instruct',
        'deepseek/deepseek-chat',
        'openai/gpt-4o-mini',
        'google/gemini-2.5-flash-lite',
      ].filter(Boolean)
    ),
  ]
}

export function isProviderPolicyError(status?: number, detail?: string) {
  if (status === 403 || status === 404) return true
  const d = String(detail || '').toLowerCase()
  return (
    /terms of service|prohibited|moderation|content.?policy|violat|no longer available|no provider serves|guardrail/i.test(
      d
    )
  )
}

/** Account-level OpenRouter blocks often say ToS even for harmless prompts. */
export function explainProviderPolicyError(detail?: string) {
  const d = String(detail || '')
  if (/terms of service|prohibited due to a violation/i.test(d)) {
    return [
      '呢個 403 多數唔係截圖內容問題，而係 OpenRouter 帳戶對該模型供應商（例如 OpenAI／Google）嘅存取限制。',
      '請到 https://openrouter.ai/settings/privacy 檢查 privacy／provider 設定；或改用 Qwen VL（開源）做 Vision。',
      '暫時可用：長按 WhatsApp「複製」→ 貼上文字 →「用文字拆解」。',
    ].join(' ')
  }
  return 'AI 供應商拒絕請求。可改貼文字拆解，或檢查 OpenRouter 設定。'
}

export const TOS_PASTE_HINT =
  '請改：長按 WhatsApp 訊息「複製」→ 貼上文字框 →「用文字拆解」。'
