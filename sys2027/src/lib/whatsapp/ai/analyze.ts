import { matchShortCodeIntent } from '@/lib/whatsapp/short-codes'
import type { AnalyzeResult, WhatsAppIntent } from '../skills/types'

const VALID_INTENTS: WhatsAppIntent[] = [
  'create_contact',
  'record_payment',
  'add_project_update',
  'query_receivables',
  'query_overdue',
  'payment_notice',
  'remind_receivables',
  'list_projects',
  'list_quotes',
  'open_schedule',
  'project_finance_report',
  'company_finance_report',
  'pull_menu',
  'upload_menu',
  'open_ledger_entry',
  'reset_password',
  'help',
  'unknown',
]

function pickIntent(raw: unknown): WhatsAppIntent {
  const s = String(raw || '')
  return (VALID_INTENTS.includes(s as WhatsAppIntent) ? s : 'unknown') as WhatsAppIntent
}

/** Match "標籤：值" on a single line so "新建聯絡人：\\n公司名…" is not eaten as name. */
function lineField(text: string, labels: string[]) {
  const lines = text.split(/\r?\n/)
  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed) continue
    for (const label of labels) {
      const re = new RegExp(`^${label}\\s*[:：]?\\s*(.*)$`, 'i')
      const m = trimmed.match(re)
      if (!m) continue
      const value = (m[1] || '').trim()
      // Bare "聯絡人：" / "我想新建聯絡人" headers without a value — skip.
      if (!value) continue
      if (/^(幫我|我想|請|怎樣|如何|點)/.test(trimmed) && /新建|新增/.test(trimmed)) continue
      return value
    }
  }
  // Same-line fallback: "聯絡人alex曾" not starting a dedicated label-only header.
  for (const label of labels) {
    const re = new RegExp(`(?:^|[\\s　])${label}\\s*[:：]?\\s*([^\\n]+)`, 'i')
    const m = text.match(re)
    if (m?.[1]?.trim() && !/新建|新增/.test(m[0])) return m[1].trim()
  }
  return ''
}

function extractMonthFields(text: string): { month?: string; monthOffset?: number } {
  const ym = text.match(/(20\d{2})\s*[-/年]\s*(\d{1,2})\s*月?/)
  if (ym) {
    return { month: `${ym[1]}-${String(Number(ym[2])).padStart(2, '0')}` }
  }
  if (/下下?個?月|next\s*month/i.test(text)) return { monthOffset: 1 }
  if (/上個?月|last\s*month|prev/i.test(text)) return { monthOffset: -1 }
  if (/本月|這個月|今個月|this\s*month/i.test(text)) return { monthOffset: 0 }
  return { monthOffset: 0 }
}

function looksLikeProjectCode(raw: string): boolean {
  const v = raw.trim()
  if (!v || v.length > 48) return false
  if (
    /^(財報|財務|報表|盈虧|報告|通知|項目|查詢|生成|付款|應收|應付|清單|列表|PDF|pdf)$/i.test(v)
  ) {
    return false
  }
  // Prefer real codes (digit / P-… style); reject pure CJK.
  if (/^[\u4e00-\u9fff]+$/.test(v)) return false
  return /[A-Za-z0-9]/.test(v) && (/\d/.test(v) || /[A-Za-z]/.test(v))
}

function extractProjectKey(text: string): string {
  const labeled = lineField(text, ['項目編號', '項目', '編號', 'project', 'code'])
  if (labeled) {
    const cleaned = labeled
      .replace(/^(付款通知|財務報告|財務報表|項目盈虧|盈虧|生成|查詢|查)\s*/i, '')
      .trim()
    if (looksLikeProjectCode(cleaned)) return cleaned
  }

  const afterNotice = text.match(
    /(?:付款通知|payment\s*notice|生成\s*付款通知|下載\s*付款通知|財務報告|財務報表|項目財務|項目盈虧|項目財報|盈虧報告)\s*[:：]?\s*([A-Za-z0-9][\w\-./]*)/i
  )
  if (afterNotice?.[1] && looksLikeProjectCode(afterNotice[1])) return afterNotice[1].trim()

  const codeLike = text.match(/\b([A-Z]{1,5}-?\d{2,}[\w\-]*)\b/)
  if (codeLike?.[1] && !/^Q-/i.test(codeLike[1])) return codeLike[1]
  return ''
}

function extractQuoteKey(text: string): string {
  const labeled = lineField(text, ['報價單', '報價編號', '報價號', 'quote'])
  if (labeled) return labeled.replace(/^(PDF|pdf|列印)\s*/i, '').trim()

  const after = text.match(
    /(?:報價單|報價\s*PDF|quote\s*pdf|下載\s*報價)\s*[:：]?\s*(Q-?[\w\-./]+)/i
  )
  if (after?.[1]) return after[1].trim()

  const q = text.match(/\b(Q-\d{4}-\d+)\b/i)
  if (q?.[1]) return q[1]
  return ''
}

function extractCompanyPeriodFields(text: string): Record<string, unknown> {
  if (
    (/(20\d{2})\s*年/.test(text) || /全年|整年|本年|今年|this\s*year/i.test(text)) &&
    !/\d{1,2}\s*月/.test(text) &&
    !/本月|上月|下月|這個月|今個月/i.test(text)
  ) {
    const y = text.match(/(20\d{2})\s*年/)
    if (y) return { mode: 'year', year: Number(y[1]) }
    return { mode: 'year' }
  }
  return { mode: 'month', ...extractMonthFields(text) }
}

function heuristicAnalyze(text: string): AnalyzeResult {
  const t = text.trim()
  const lower = t.toLowerCase()

  const wantsHelp =
    /^(help|幫助|說明|使用說明|指令|menu)\s*$/i.test(t) ||
    /^(help|幫助|說明|點做|怎樣|怎麼|教我)/i.test(t) ||
    /我想新建聯絡人\s*$/i.test(t) ||
    /怎樣新建|如何新建|點新建|怎樣查應收|怎樣付款通知|怎樣催收|如何查逾期|怎樣查項目|怎樣查報價|怎樣財務報告|怎樣排程|怎樣工作項目|怎樣拉取|怎樣報表|怎樣上傳|怎樣收支入帳|怎樣重設密碼|如何重設密碼|點重設密碼/.test(
      t
    )

  const wantsOverdue =
    /逾期|過期未付|過期未收|逾期未收|overdue/i.test(t) &&
    /應收|未收|未付|款|查|列表|有幾|多少|催/i.test(t)

  const wantsReceivablesQuery =
    /應收|到期應收|應收款|receivable|ar\b/i.test(t) &&
    /(本月|下月|上月|這個月|查|查詢|預算|有幾|多少|列表|20\d{2})/i.test(t)

  const wantsPaymentNotice =
    /付款通知|payment\s*notice|催款通知|應收通知/i.test(t) ||
    (/生成|下載|pdf/i.test(t) && /付款|應收|通知/i.test(t))

  const wantsRemind =
    /發送?\s*(收款|應收|逾期|應付)?\s*提醒|催收提醒|自動提醒|應付應收日報|remind\s*(receivable|payment)?/i.test(
      t
    ) || (/提醒/.test(t) && /(應收|逾期|收款|應付|財務)/.test(t))

  const wantsListProjects =
    /項目清單|項目列表|查項目|列出項目|進行中項目|list\s*projects?/i.test(t) ||
    (/^(項目|projects?)\s*$/i.test(t) && t.length < 12)

  const quoteNumber = extractQuoteKey(t)
  const wantsListQuotes =
    /報價清單|報價列表|查報價|列出報價|最近報價|報價單|報價\s*PDF|list\s*quotes?/i.test(t) ||
    Boolean(quoteNumber) ||
    (/^(報價|quotes?)\s*$/i.test(t) && t.length < 12)

  const projectCodeForFinance = extractProjectKey(t)
  /** 口語「睇項目財報／項目既報表」等（未必帶編號）。 */
  const mentionsProjectScope =
    /項目|project/i.test(t) && !/綜合|公司|全公司|全部收支/.test(t)
  const mentionsFinanceDoc =
    /財報|財務報告|財務報表|盈虧報告|finance\s*report/i.test(t) ||
    (/盈虧|毛利|現金盈虧/i.test(t) && /報告|報表|查|睇/i.test(t)) ||
    (/報表/.test(t) && /(財|盈虧|收支|財務|項目)/.test(t))
  const colloquialWantSeeReport =
    /(可唔可以|可否|想|想要|幫我|唔該|請)?\s*(睇|睇下|睇吓|查看|查)\s*.*(報表|財報|財務)/i.test(t) ||
    /(報表|財報|財務)\s*.*(睇|睇下|睇吓)/i.test(t)

  const wantsCompanyFinanceReport =
    /綜合財務|公司財務|全公司|全部收支|公司盈虧|綜合盈虧|公司報表|綜合報表|company\s*(finance|pnl|report)/i.test(
      t
    ) ||
    ((/財務報告|財務報表|盈虧報告|財報/i.test(t) ||
      (/盈虧|毛利/i.test(t) && /報告|報表|查|睇/i.test(t))) &&
      !projectCodeForFinance &&
      !/項目/.test(t) &&
      !colloquialWantSeeReport)

  const wantsProjectFinanceReport =
    /項目財務|項目盈虧|項目財報|項目財務報告|項目財務報表|針對項目.*財|財報.*項目|項目.*報表|報表.*項目|project\s*(pnl|finance)/i.test(
      t
    ) ||
    (mentionsProjectScope && (mentionsFinanceDoc || colloquialWantSeeReport)) ||
    ((/財務報告|財務報表|盈虧報告|finance\s*report|財報/i.test(t) ||
      (/盈虧|毛利|現金盈虧/i.test(t) && /報告|報表|查|睇/i.test(t))) &&
      Boolean(projectCodeForFinance))

  const wantsSchedule =
    /工作項目|工作清單|排程\s*PDF|排程清單|本月工作|工作排程|schedule\s*(pdf|list)?/i.test(t) ||
    (/^(排程|工作|schedule)\s*$/i.test(t) && t.length < 12)

  /** Bare「拉取／報表」→ menu（具體報表指令另判，例如「本月財務報表」）。 */
  const wantsPullMenu =
    /^(拉取|pull|拉取清單|報表|報表清單|pull\s*menu|pull\s*list)\s*$/i.test(t) ||
    /拉取清單|報表清單/i.test(t)

  const wantsUploadMenu =
    /^(上傳|upload|上傳清單|upload\s*menu)\s*$/i.test(t) ||
    /上傳清單|upload\s*list/i.test(t)

  const wantsLedgerLink =
    /收支入帳|ledger\s*(entry|入帳)|輸入帳目|收入入帳|支出入帳|開.*入帳頁/i.test(t)

  const wantsContact =
    /新建\s*聯絡人|新增\s*聯絡人|加\s*聯絡人|create\s*contact|新聯絡人/i.test(t) ||
    (/聯絡人/.test(t) && /(公司|電話|email|電郵|備註)/i.test(t))

  // 「收支入帳」走網頁連結，唔好當「登記收款」。
  const wantsPayment =
    !wantsLedgerLink &&
    (/登記收款|record\s*payment|記一筆收(?!支)/i.test(t) ||
      (/入帳|記帳/i.test(t) && /(收款|應收|期數)/i.test(t)))
  const wantsUpdate = /項目更新|代輸入|寫日誌|project\s*update/i.test(t)

  const wantsResetPassword =
    /重設密碼|重置密碼|改密碼|更改密碼|忘記密碼|reset\s*password|forgot\s*password|change\s*password/i.test(
      t
    )

  const hasContactFields = Boolean(
    lineField(t, ['聯絡人', '姓名']) || lineField(t, ['公司名', '公司名稱', '公司'])
  )

  if (wantsHelp && !hasContactFields) {
    let focus: WhatsAppIntent = 'help'
    if (wantsPullMenu || /怎樣拉取|如何拉取|點拉取|怎樣報表|如何報表/.test(t)) {
      focus = 'pull_menu'
    } else if (wantsUploadMenu || /怎樣上傳|如何上傳|點上傳/.test(t)) {
      focus = 'upload_menu'
    } else if (wantsLedgerLink || /怎樣收支入帳/.test(t)) {
      focus = 'open_ledger_entry'
    } else if (wantsResetPassword || /怎樣重設密碼|如何重設密碼|點重設密碼/.test(t)) {
      focus = 'reset_password'
    } else if (wantsContact) focus = 'create_contact'
    else if (wantsOverdue) focus = 'query_overdue'
    else if (wantsReceivablesQuery) focus = 'query_receivables'
    else if (wantsPaymentNotice) focus = 'payment_notice'
    else if (wantsProjectFinanceReport) focus = 'project_finance_report'
    else if (wantsCompanyFinanceReport) focus = 'company_finance_report'
    else if (wantsSchedule) focus = 'open_schedule'
    else if (wantsRemind) focus = 'remind_receivables'
    else if (wantsListProjects) focus = 'list_projects'
    else if (wantsListQuotes) focus = 'list_quotes'
    else if (wantsPayment) focus = 'record_payment'
    else if (wantsUpdate) focus = 'add_project_update'
    // Keep intent=help so we show skill helpText instead of running the query.
    if (focus !== 'help' && focus !== 'create_contact') {
      return {
        intent: 'help',
        confidence: 0.7,
        fields: { focusIntent: focus },
        missing: [],
        notes: 'heuristic_help',
      }
    }
    return {
      intent: focus,
      confidence: 0.7,
      fields: {},
      missing: wantsContact ? ['name'] : [],
      notes: 'heuristic_help',
    }
  }

  if (wantsPullMenu) {
    return {
      intent: 'pull_menu',
      confidence: 0.95,
      fields: {},
      missing: [],
      notes: 'heuristic_pull_menu',
    }
  }

  if (wantsUploadMenu) {
    return {
      intent: 'upload_menu',
      confidence: 0.95,
      fields: {},
      missing: [],
      notes: 'heuristic_upload_menu',
    }
  }

  if (wantsLedgerLink) {
    return {
      intent: 'open_ledger_entry',
      confidence: 0.95,
      fields: {},
      missing: [],
      notes: 'heuristic_ledger_link',
    }
  }

  if (wantsResetPassword) {
    const labeled = lineField(t, ['密碼', '新密碼', 'password', 'newPassword'])
    const after =
      labeled ||
      t
        .replace(
          /^(重設密碼|重置密碼|改密碼|更改密碼|忘記密碼|reset\s*password|forgot\s*password|change\s*password)\s*[:：]?\s*/i,
          ''
        )
        .trim()
    const password = after && !/^(怎樣|如何|點|help|幫助)/i.test(after) ? after : ''
    return {
      intent: 'reset_password',
      confidence: 0.95,
      fields: password ? { password } : {},
      missing: [],
      notes: 'heuristic_reset_password',
    }
  }

  // Finance queries before generic "收款" / payment recording.
  if (wantsOverdue) {
    return {
      intent: 'query_overdue',
      confidence: 0.9,
      fields: {},
      missing: [],
      notes: 'heuristic_overdue',
    }
  }

  if (wantsRemind) {
    return {
      intent: 'remind_receivables',
      confidence: 0.85,
      fields: {},
      missing: [],
      notes: 'heuristic_remind',
    }
  }

  if (wantsPaymentNotice) {
    const projectCode = extractProjectKey(t)
    return {
      intent: 'payment_notice',
      confidence: projectCode ? 0.9 : 0.6,
      fields: { projectCode },
      missing: projectCode ? [] : ['projectCode'],
      notes: 'heuristic_payment_notice',
    }
  }

  if (wantsProjectFinanceReport) {
    const projectCode = projectCodeForFinance
    return {
      intent: 'project_finance_report',
      // 意圖清楚但欠編號：仍給高分，避免被 LLM unknown 蓋過；skill 會 ask projectCode。
      confidence: projectCode ? 0.92 : 0.88,
      fields: { projectCode },
      missing: projectCode ? [] : ['projectCode'],
      notes: 'heuristic_project_finance_report',
    }
  }

  if (wantsCompanyFinanceReport) {
    return {
      intent: 'company_finance_report',
      confidence: 0.9,
      fields: extractCompanyPeriodFields(t),
      missing: [],
      notes: 'heuristic_company_finance_report',
    }
  }

  if (wantsSchedule) {
    return {
      intent: 'open_schedule',
      confidence: 0.9,
      fields: extractMonthFields(t),
      missing: [],
      notes: 'heuristic_schedule',
    }
  }

  if (wantsReceivablesQuery) {
    const monthFields = extractMonthFields(t)
    return {
      intent: 'query_receivables',
      confidence: 0.9,
      fields: monthFields,
      missing: [],
      notes: 'heuristic_receivables',
    }
  }

  if (wantsListProjects) {
    return {
      intent: 'list_projects',
      confidence: 0.9,
      fields: {},
      missing: [],
      notes: 'heuristic_list_projects',
    }
  }

  if (wantsListQuotes) {
    return {
      intent: 'list_quotes',
      confidence: quoteNumber ? 0.95 : 0.9,
      fields: quoteNumber ? { quoteNumber } : {},
      missing: [],
      notes: 'heuristic_list_quotes',
    }
  }

  if (wantsContact) {
    const name = lineField(t, ['聯絡人', '姓名', 'name'])
    const companyName = lineField(t, ['公司名', '公司名稱', '公司', 'company'])
    const phone = lineField(t, ['電話', '手機', 'phone', 'tel']).replace(/\s+/g, '')
    const email = lineField(t, ['email', 'e-mail', '電郵', '郵箱']).replace(/\s+/g, '')
    const note = lineField(t, ['備註', '备注', 'note', 'remark'])
    const missing = name ? [] : ['name']
    return {
      intent: 'create_contact',
      confidence: name ? 0.85 : 0.55,
      fields: { name, companyName, phone, email, note },
      missing,
      notes: 'heuristic_contact',
    }
  }

  if (wantsPayment) {
    const projectCode = extractProjectKey(t)
    const amountRaw =
      lineField(t, ['金額', '收款', 'amount']) ||
      (t.match(/(?:HK\$|HKD|\$)?\s*(\d{1,3}(?:,\d{3})*(?:\.\d+)?|\d+(?:\.\d+)?)\s*(?:元|蚊)?/i)?.[1] ||
        '')
    const amount = amountRaw.replace(/,/g, '')
    const receivableLabel = lineField(t, ['期數', '應收', 'label', 'installment'])
    const paidAt =
      lineField(t, ['日期', '收款日', 'paidAt', 'date']).match(/(\d{4}-\d{2}-\d{2})/)?.[1] ||
      lineField(t, ['日期', '收款日', 'paidAt', 'date'])
    const method = lineField(t, ['方法', '付款方法', 'method'])
    const note = lineField(t, ['備註', '备注', 'note', 'remark'])
    const missing = [
      !projectCode ? 'projectCode' : '',
      !(Number(amount) > 0) ? 'amount' : '',
    ].filter(Boolean)
    return {
      intent: 'record_payment',
      confidence: missing.length ? 0.55 : 0.85,
      fields: { projectCode, amount, receivableLabel, paidAt, method, note },
      missing,
      notes: 'heuristic_payment',
    }
  }

  if (wantsUpdate) {
    const projectCode =
      extractProjectKey(t) ||
      (t.match(/項目更新\s+([A-Za-z0-9][\w\-./]*)/i)?.[1] || '')
    let body =
      lineField(t, ['內容', '日誌', '更新', 'body', 'content', 'note']) ||
      ''
    if (!body) {
      const m = t.match(/項目更新\s+[A-Za-z0-9][\w\-./]*\s+([\s\S]+)/i)
      if (m?.[1]) body = m[1].trim()
    }
    const missing = [
      !projectCode ? 'projectCode' : '',
      !body ? 'body' : '',
    ].filter(Boolean)
    return {
      intent: 'add_project_update',
      confidence: missing.length ? 0.55 : 0.85,
      fields: { projectCode, body },
      missing,
      notes: 'heuristic_update',
    }
  }

  if (wantsHelp || lower === '?' || t.length < 4) {
    return { intent: 'help', confidence: 0.8, fields: {}, missing: [], notes: 'heuristic_short' }
  }

  return { intent: 'unknown', confidence: 0.3, fields: {}, missing: [], notes: 'heuristic_unknown' }
}

type AiJson = {
  intent?: string
  confidence?: number
  fields?: Record<string, unknown>
  missing?: string[]
}

async function llmAnalyze(
  text: string,
  recentContext?: string
): Promise<AnalyzeResult | null> {
  const { aiApiKey, aiBaseUrl, resolveAiTextModel } = await import('@/lib/ai/config')
  const apiKey = aiApiKey()
  if (!apiKey) return null

  const base = aiBaseUrl()
  const model = await resolveAiTextModel()

  const system = `你是工程作業系統的 WhatsApp 指令過濾器。只輸出 JSON，不要 markdown。
任務：把用戶自然句（含粵語口語）映射到系統 intent／fields（等同短代號），以便後端執行。
若有「最近對話」：可借鑒前文釐清意圖（例如前文在講財報／拉取，用戶再說「項目嗰個」→ project_finance_report）；不可把閒聊當指令；不可發明系統外能力。
意圖 intent 只能是: create_contact | record_payment | add_project_update | query_receivables | query_overdue | payment_notice | project_finance_report | company_finance_report | open_schedule | pull_menu | upload_menu | open_ledger_entry | reset_password | remind_receivables | list_projects | list_quotes | help | unknown
短代號對照：P=pull_menu；P1=company_finance_report；P2=project_finance_report；P3=list_quotes；P4=payment_notice；P5=open_schedule；P6=query_receivables；P7=query_overdue；P8=list_projects；U=upload_menu；U1=open_ledger_entry；U2=create_contact；U3=record_payment；U4=add_project_update；PW=reset_password；R1=remind_receivables；H=help。
create_contact fields: name, companyName, title, phone, email, address, taxId, note
record_payment fields: projectCode, amount, receivableLabel(期數可選), paidAt(YYYY-MM-DD可選), method, note
add_project_update fields: projectCode, body
reset_password fields: password（可空；空則系統產生臨時密碼）
query_receivables fields: month (YYYY-MM) 或 monthOffset (0本月/1下月/-1上月)
payment_notice / project_finance_report fields: projectCode（可空；空則 missing 含 projectCode）
company_finance_report fields: mode(month|year)、month 或 monthOffset、year
open_schedule fields: month 或 monthOffset
list_quotes fields: quoteNumber（可空；有則開該報價 PDF）
pull_menu / upload_menu / open_ledger_entry / remind_receivables / query_overdue: fields 可空
禁止：閒聊、天氣、私人助理、私人記帳／記事、系統範圍外問答。無法對應上列 intent → intent=unknown（或 help 若只是問怎麼用系統）。
「拉取」單獨 → pull_menu；單獨「報表」→ pull_menu；「上傳」→ upload_menu；「收支入帳」→ open_ledger_entry；「重設密碼」→ reset_password。
粵語／口語對照（重要）：
·「可唔可以睇針對項目既財報」「我想睇項目既報表喎」「項目財報」「睇下項目財務」→ project_finance_report（冇編號也要此 intent，missing=["projectCode"]）
·「綜合財報／公司報表／本月財務報表」→ company_finance_report
·「查應收／逾期／付款通知／排程／催收提醒」優先於「入帳／登記收款」
電話／email 去掉多餘空白；粵語備註保留原文。`

  const userContent = recentContext
    ? `最近對話（僅供釐清意圖，勿當私人記事）：\n${recentContext}\n\n本則用戶訊息：\n${text}`
    : text

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 6000)
  try {
    const res = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: userContent },
        ],
      }),
      signal: controller.signal,
    })
    if (!res.ok) return null
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>
    }
    const content = json.choices?.[0]?.message?.content
    if (!content) return null
    const parsed = JSON.parse(content) as AiJson
    const intent = pickIntent(parsed.intent)
    return {
      intent,
      confidence: typeof parsed.confidence === 'number' ? parsed.confidence : 0.75,
      fields: parsed.fields && typeof parsed.fields === 'object' ? parsed.fields : {},
      missing: Array.isArray(parsed.missing) ? parsed.missing.map(String) : [],
      notes: recentContext ? 'llm+context' : 'llm',
    }
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

function helpFromShortCode(text: string): AnalyzeResult | null {
  const t = text.trim()
  if (/^(H|幫助|\?)\s*$/i.test(t)) {
    return {
      intent: 'help',
      confidence: 0.98,
      fields: {},
      missing: [],
      notes: 'short_code:H',
    }
  }
  return null
}

export type AnalyzeWhatsAppOptions = {
  /** Formatted recent user/assistant turns for LLM disambiguation. */
  recentContext?: string
}

/** After need_info「請回覆項目編號」, user often sends bare code — use dialog intent. */
function heuristicFollowUp(text: string, recentContext?: string): AnalyzeResult | null {
  if (!recentContext) return null
  const t = text.trim()
  if (!t || t.length > 48) return null
  const code =
    extractProjectKey(t) ||
    (t.match(/^[A-Za-z][A-Za-z0-9._/-]*\d[\w./-]*$/)?.[0] || '')
  if (!code) return null
  // Avoid eating full sentences that happen to contain a code.
  if (t !== code && t.replace(/\s+/g, '') !== code) return null

  if (
    /intent=project_finance_report/.test(recentContext) ||
    /項目財務報告|請回覆項目編號|項目財報/.test(recentContext)
  ) {
    return {
      intent: 'project_finance_report',
      confidence: 0.9,
      fields: { projectCode: code },
      missing: [],
      notes: 'heuristic_followup_project_finance',
    }
  }
  if (/intent=payment_notice/.test(recentContext) || /付款通知/.test(recentContext)) {
    return {
      intent: 'payment_notice',
      confidence: 0.9,
      fields: { projectCode: code },
      missing: [],
      notes: 'heuristic_followup_payment_notice',
    }
  }
  return null
}

/**
 * Short codes → strong heuristic → LLM (with optional short dialog context) → weaker heuristic.
 * High-confidence colloquial heuristics win so LLM 「unknown」唔會蓋過清楚嘅營運意圖。
 */
export async function analyzeWhatsAppText(
  text: string,
  opts?: AnalyzeWhatsAppOptions
): Promise<AnalyzeResult> {
  const coded = matchShortCodeIntent(text) || helpFromShortCode(text)
  if (coded) return coded

  const followUp = heuristicFollowUp(text, opts?.recentContext)
  if (followUp) return followUp

  const heuristic = heuristicAnalyze(text)
  if (heuristic.intent !== 'unknown' && heuristic.confidence >= 0.85) {
    return heuristic
  }

  const { isModuleActive } = await import('@/lib/modules')
  const llm = (await isModuleActive('ai'))
    ? await llmAnalyze(text, opts?.recentContext)
    : null
  if (llm) {
    if (llm.intent !== 'unknown') {
      // Same intent: merge heuristic fields (e.g. extracted projectCode) when useful.
      if (heuristic.intent === llm.intent && Object.keys(heuristic.fields || {}).length) {
        return {
          ...llm,
          fields: { ...heuristic.fields, ...llm.fields },
          missing:
            Array.isArray(llm.missing) && llm.missing.length
              ? llm.missing
              : heuristic.missing,
          notes: `${llm.notes}|merge_heuristic`,
        }
      }
      return llm
    }
    // LLM unknown → keep medium-confidence heuristic (e.g. 項目財報欠編號).
    if (heuristic.intent !== 'unknown' && heuristic.confidence >= 0.55) {
      return { ...heuristic, notes: `${heuristic.notes}|llm_unknown` }
    }
    return llm
  }

  return heuristic
}

/** Exported for unit tests without LLM. */
export const __test = {
  heuristicAnalyze,
  heuristicFollowUp,
  extractMonthFields,
  extractProjectKey,
  matchShortCodeIntent,
  helpFromShortCode,
}
