'use client'

import { useState, useTransition } from 'react'
import type { AiModelOption } from '@/lib/ai/models'

type Status = {
  enabled: boolean
  provider: string
  baseUrl: string
  keyConfigured: boolean
  textModel: string
  visionModel: string
  textModelSource: 'company' | 'env'
  visionModelSource: 'company' | 'env'
  envTextDefault: string
  envVisionDefault: string
}

export default function AiSettingsForm({
  status,
  textOptions,
  visionOptions,
  action,
}: {
  status: Status
  textOptions: AiModelOption[]
  visionOptions: AiModelOption[]
  action: (formData: FormData) => Promise<void>
}) {
  const [textModel, setTextModel] = useState(
    status.textModelSource === 'company' ? status.textModel : '__env__'
  )
  const [visionModel, setVisionModel] = useState(
    status.visionModelSource === 'company' ? status.visionModel : '__env__'
  )
  const [customText, setCustomText] = useState(
    status.textModelSource === 'company' &&
      !textOptions.some((o) => o.id === status.textModel)
      ? status.textModel
      : ''
  )
  const [customVision, setCustomVision] = useState(
    status.visionModelSource === 'company' &&
      !visionOptions.some((o) => o.id === status.visionModel)
      ? status.visionModel
      : ''
  )
  const [error, setError] = useState('')
  const [ok, setOk] = useState('')
  const [pending, startTransition] = useTransition()

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')
    setOk('')
    const fd = new FormData()
    const text =
      textModel === '__custom__' ? customText.trim() : textModel === '__env__' ? '' : textModel
    const vision =
      visionModel === '__custom__'
        ? customVision.trim()
        : visionModel === '__env__'
          ? ''
          : visionModel
    if (textModel === '__custom__' && !text) {
      setError('請填寫自訂文字模型 ID')
      return
    }
    if (visionModel === '__custom__' && !vision) {
      setError('請填寫自訂 Vision 模型 ID')
      return
    }
    fd.set('aiTextModel', text || '__env__')
    fd.set('aiVisionModel', vision || '__env__')
    startTransition(async () => {
      try {
        await action(fd)
        setOk('已儲存模型設定（API Key 仍只在環境變數）')
      } catch (err) {
        setError(err instanceof Error ? err.message : '儲存失敗')
      }
    })
  }

  return (
    <div className="space-y-6">
      <div
        className={`rounded-xl border p-4 text-sm ${
          status.keyConfigured
            ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
            : 'border-amber-200 bg-amber-50 text-amber-950'
        }`}
      >
        <div className="font-semibold">
          {status.keyConfigured ? 'AI 已接上' : 'AI 未接上（系統仍可用規則／人手）'}
        </div>
        <ul className="mt-2 space-y-1 text-xs opacity-90">
          <li>供應商：{status.provider}</li>
          <li>
            Base URL：<code className="rounded bg-white/60 px-1">{status.baseUrl}</code>
          </li>
          <li>
            API Key：{status.keyConfigured ? '已設定（環境變數，唔會顯示）' : '未設定 OPENAI_API_KEY'}
          </li>
          <li>
            現行文字模型：{status.textModel}（{status.textModelSource === 'company' ? '公司覆寫' : '環境預設'}）
          </li>
          <li>
            現行 Vision：{status.visionModel}（
            {status.visionModelSource === 'company' ? '公司覆寫' : '環境預設'}）
          </li>
        </ul>
      </div>

      <div className="rounded-xl border border-zinc-200 bg-white p-4 text-sm text-zinc-600">
        <p className="font-semibold text-zinc-800">OpenRouter 環境變數（Railway）</p>
        <pre className="mt-2 overflow-x-auto rounded-lg bg-zinc-50 p-3 text-[11px] leading-5 text-zinc-800">
{`OPENAI_API_KEY=sk-or-v1-…
OPENAI_BASE_URL=https://openrouter.ai/api/v1
OPENAI_MODEL=openai/gpt-4o-mini
OPENAI_VISION_MODEL=qwen/qwen3-vl-32b-instruct`}
        </pre>
        <p className="mt-2 text-xs text-zinc-500">
          Key 只放主機環境變數。建議文字＝gpt-4o-mini；Vision＝qwen/qwen3-vl-32b-instruct（OpenRouter
          會對應 30B-A3B）。若 GPT／Gemini 出 ToS 403，多數係帳戶對該供應商嘅限制，唔係截圖問題——請查{' '}
          <a
            href="https://openrouter.ai/settings/privacy"
            target="_blank"
            rel="noreferrer"
            className="underline"
          >
            OpenRouter privacy
          </a>
          ，或改用 Qwen VL。
        </p>
      </div>

      <form onSubmit={onSubmit} className="space-y-4 rounded-xl border border-zinc-200 bg-white p-4">
        <div>
          <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-zinc-500">
            文字模型（WhatsApp／美化／週檢討）
          </label>
          <select
            value={textModel.startsWith('__') || textOptions.some((o) => o.id === textModel) ? textModel : '__custom__'}
            onChange={(e) => setTextModel(e.target.value)}
            className="w-full rounded-xl border border-zinc-200 px-3 py-2.5 text-sm"
          >
            <option value="__env__">跟環境變數（{status.envTextDefault}）</option>
            {textOptions.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label} — {o.note}
              </option>
            ))}
            <option value="__custom__">自訂 OpenRouter ID…</option>
          </select>
          {textModel === '__custom__' ||
          (!textModel.startsWith('__') && !textOptions.some((o) => o.id === textModel)) ? (
            <input
              value={customText || (!textOptions.some((o) => o.id === textModel) ? textModel : '')}
              onChange={(e) => {
                setCustomText(e.target.value)
                setTextModel('__custom__')
              }}
              placeholder="例如 anthropic/claude-sonnet-4"
              className="mt-2 w-full rounded-xl border border-zinc-200 px-3 py-2.5 text-sm"
            />
          ) : null}
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-zinc-500">
            Vision 模型（收支 OCR／報價文件拆解）
          </label>
          <select
            value={
              visionModel.startsWith('__') || visionOptions.some((o) => o.id === visionModel)
                ? visionModel
                : '__custom__'
            }
            onChange={(e) => setVisionModel(e.target.value)}
            className="w-full rounded-xl border border-zinc-200 px-3 py-2.5 text-sm"
          >
            <option value="__env__">跟環境變數（{status.envVisionDefault}）</option>
            {visionOptions.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label} — {o.note}
              </option>
            ))}
            <option value="__custom__">自訂 OpenRouter ID…</option>
          </select>
          {visionModel === '__custom__' ||
          (!visionModel.startsWith('__') && !visionOptions.some((o) => o.id === visionModel)) ? (
            <input
              value={
                customVision || (!visionOptions.some((o) => o.id === visionModel) ? visionModel : '')
              }
              onChange={(e) => {
                setCustomVision(e.target.value)
                setVisionModel('__custom__')
              }}
              placeholder="例如 qwen/qwen3-vl-32b-instruct"
              className="mt-2 w-full rounded-xl border border-zinc-200 px-3 py-2.5 text-sm"
            />
          ) : null}
        </div>

        {error ? <p className="text-sm text-red-600">{error}</p> : null}
        {ok ? <p className="text-sm text-emerald-700">{ok}</p> : null}

        <button
          type="submit"
          disabled={pending}
          className="rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
        >
          {pending ? '儲存中…' : '儲存模型'}
        </button>
      </form>
    </div>
  )
}
