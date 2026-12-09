'use client'

import { useState, useTransition } from 'react'
import { isRedirectError } from 'next/dist/client/components/redirect-error'

type Profile = {
  companyName: string
  tagline: string | null
  address: string | null
  phone: string | null
  email: string | null
  website: string | null
  bankInfo: string | null
  defaultTerms: string | null
  defaultChangeOrderTerms: string | null
  defaultPaymentNoticeTerms: string | null
  paymentNoticeWorkingDays: number
  footerText: string | null
  logoDataUrl: string | null
  watermarkDataUrl: string | null
  whatsappDefaultGroupJid?: string | null
}

type Props = {
  action: (formData: FormData) => Promise<void>
  initial: Profile
}

async function fileToDataUrl(file: File, maxSide = 800): Promise<string> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
  const w = Math.max(1, Math.round(bitmap.width * scale))
  const h = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('無法處理圖片')
  ctx.drawImage(bitmap, 0, 0, w, h)
  return canvas.toDataURL('image/png')
}

export default function CompanySettingsForm({ action, initial }: Props) {
  const [logoPreview, setLogoPreview] = useState(initial.logoDataUrl || '')
  const [watermarkPreview, setWatermarkPreview] = useState(initial.watermarkDataUrl || '')
  const [logoDataUrl, setLogoDataUrl] = useState('')
  const [watermarkDataUrl, setWatermarkDataUrl] = useState('')
  const [clearLogo, setClearLogo] = useState(false)
  const [clearWatermark, setClearWatermark] = useState(false)
  const [error, setError] = useState('')
  const [ok, setOk] = useState('')
  const [pending, startTransition] = useTransition()

  const inputClass =
    'w-full rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-base outline-none focus:border-zinc-900 sm:text-sm'

  async function onFile(
    file: File | null,
    kind: 'logo' | 'watermark'
  ) {
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setError('請上傳圖片檔')
      return
    }
    if (file.size > 4_000_000) {
      setError('圖片請小於 4MB')
      return
    }
    const dataUrl = await fileToDataUrl(file)
    if (kind === 'logo') {
      setLogoDataUrl(dataUrl)
      setLogoPreview(dataUrl)
      setClearLogo(false)
    } else {
      setWatermarkDataUrl(dataUrl)
      setWatermarkPreview(dataUrl)
      setClearWatermark(false)
    }
  }

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')
    setOk('')
    const formData = new FormData(e.currentTarget)
    if (logoDataUrl) formData.set('logoDataUrl', logoDataUrl)
    if (watermarkDataUrl) formData.set('watermarkDataUrl', watermarkDataUrl)
    if (clearLogo) formData.set('clearLogo', '1')
    if (clearWatermark) formData.set('clearWatermark', '1')
    startTransition(async () => {
      try {
        await action(formData)
        setOk('已儲存')
      } catch (err) {
        if (isRedirectError(err)) throw err
        setError(err instanceof Error ? err.message : '儲存失敗')
      }
    })
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm">
      {[
        { name: 'companyName', label: '公司名稱', value: initial.companyName, required: true },
        { name: 'tagline', label: '標語', value: initial.tagline || '' },
        { name: 'phone', label: '電話', value: initial.phone || '' },
        { name: 'email', label: '電郵', value: initial.email || '' },
        { name: 'website', label: '網站', value: initial.website || '' },
      ].map((field) => (
        <div key={field.name}>
          <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-zinc-500">
            {field.label}
          </label>
          <input
            name={field.name}
            defaultValue={field.value}
            required={field.required}
            className={inputClass}
          />
        </div>
      ))}

      <div>
        <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-zinc-500">
          地址
        </label>
        <textarea name="address" defaultValue={initial.address || ''} rows={2} className={inputClass} />
      </div>

      <div>
        <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-zinc-500">
          預設付款方法／銀行資料
        </label>
        <textarea name="bankInfo" defaultValue={initial.bankInfo || ''} rows={3} className={inputClass} />
      </div>

      <div>
        <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-zinc-500">
          預設報價條款細則
        </label>
        <textarea
          name="defaultTerms"
          defaultValue={initial.defaultTerms || ''}
          rows={4}
          className={inputClass}
        />
      </div>

      <div>
        <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-zinc-500">
          預設後加／減單變更條款
        </label>
        <textarea
          name="defaultChangeOrderTerms"
          defaultValue={initial.defaultChangeOrderTerms || ''}
          rows={6}
          placeholder="留空則使用系統內建預設；建立後加單時會帶入，每張單仍可改。"
          className={inputClass}
        />
        <p className="mt-1 text-[11px] text-zinc-500">
          用於後加單 PDF「變更條款」區塊。可在公司層改默認，亦可每張單覆寫。
        </p>
      </div>

      <div>
        <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-zinc-500">
          預設付款通知條款（中英）
        </label>
        <textarea
          name="defaultPaymentNoticeTerms"
          defaultValue={initial.defaultPaymentNoticeTerms || ''}
          rows={8}
          placeholder="留空則用系統內建中英條款；可用 {{N}} 代表工作日數。"
          className={inputClass}
        />
        <p className="mt-1 text-[11px] text-zinc-500">
          用於項目「付款通知」PDF。發出後須於 N 個工作日內支付逾期款等條款可在此改默認。
        </p>
      </div>

      <div>
        <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-zinc-500">
          付款通知：逾期款工作日數 N
        </label>
        <input
          type="number"
          name="paymentNoticeWorkingDays"
          min={1}
          max={60}
          defaultValue={initial.paymentNoticeWorkingDays ?? 7}
          className={inputClass}
        />
      </div>

      <div>
        <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-zinc-500">
          文件頁尾
        </label>
        <input name="footerText" defaultValue={initial.footerText || ''} className={inputClass} />
      </div>

      <div>
        <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-zinc-500">
          WhatsApp 大眾群組 JID
        </label>
        <input
          name="whatsappDefaultGroupJid"
          defaultValue={initial.whatsappDefaultGroupJid || ''}
          placeholder="貼上真實群組 JID（須以 @g.us 結尾）"
          className={inputClass}
        />
        <p className="mt-1 text-[11px] text-zinc-500">
          灰色提示字唔係真實 JID。項目未綁專屬群時，排程等營運提醒會發到此群；訊息會附項目編號以免混淆。取得方式見「設定
          → WhatsApp」。
        </p>
      </div>

      <div className="rounded-xl border border-zinc-100 bg-zinc-50 px-3 py-2 text-xs text-zinc-600">
        Ledger 多層分類請到{' '}
        <a href="/finance?tab=categories" className="font-semibold underline">
          財務 → 分類設置
        </a>
        （最多 4 層）。
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-zinc-500">
            LOGO（文件名頭）
          </label>
          <input
            type="file"
            accept="image/*"
            onChange={(e) => onFile(e.target.files?.[0] || null, 'logo')}
            className="block w-full text-sm"
          />
          {logoPreview && !clearLogo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoPreview} alt="logo" className="mt-2 h-16 w-auto object-contain" />
          ) : null}
          <button
            type="button"
            className="mt-2 text-xs font-semibold text-red-600"
            onClick={() => {
              setClearLogo(true)
              setLogoPreview('')
              setLogoDataUrl('')
            }}
          >
            清除 LOGO
          </button>
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-zinc-500">
            水印
          </label>
          <input
            type="file"
            accept="image/*"
            onChange={(e) => onFile(e.target.files?.[0] || null, 'watermark')}
            className="block w-full text-sm"
          />
          {watermarkPreview && !clearWatermark ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={watermarkPreview}
              alt="watermark"
              className="mt-2 h-16 w-auto object-contain opacity-40"
            />
          ) : null}
          <button
            type="button"
            className="mt-2 text-xs font-semibold text-red-600"
            onClick={() => {
              setClearWatermark(true)
              setWatermarkPreview('')
              setWatermarkDataUrl('')
            }}
          >
            清除水印
          </button>
        </div>
      </div>

      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      {ok ? <p className="text-sm text-emerald-700">{ok}</p> : null}

      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-xl bg-zinc-900 px-5 py-3 text-sm font-semibold text-white disabled:opacity-50 sm:w-auto"
      >
        {pending ? '儲存中…' : '儲存公司資料'}
      </button>
    </form>
  )
}
