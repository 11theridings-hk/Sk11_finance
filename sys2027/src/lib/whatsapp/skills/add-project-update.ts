import { can } from '@/lib/roles'
import { prisma } from '@/lib/prisma'
import { addProjectUpdateForActor } from '@/lib/project-updates'
import type { AnalyzeResult, WhatsAppSkill } from './types'

async function resolveProject(raw: string) {
  const q = raw.trim()
  if (!q) return null
  const byCode = await prisma.project.findFirst({
    where: { code: { equals: q, mode: 'insensitive' } },
    select: { id: true, code: true, title: true },
  })
  if (byCode) return byCode

  const matches = await prisma.project.findMany({
    where: {
      OR: [
        { code: { contains: q, mode: 'insensitive' } },
        { title: { contains: q, mode: 'insensitive' } },
      ],
    },
    select: { id: true, code: true, title: true },
    take: 5,
  })
  if (matches.length === 1) return matches[0]
  return matches
}

export const addProjectUpdateSkill: WhatsAppSkill = {
  intent: 'add_project_update',
  pillar: 'upload',
  capability: 'updateProjectLog',
  label: '項目日誌更新',
  shortCodes: ['U4'],
  helpText: [
    '【項目日誌】短代號 U4。例：',
    'U4 P-2026-001 今日完成天花批盪',
    '或：',
    'U4',
    '項目：P-2026-001',
    '內容：今日完成天花批盪，明日上漆',
    '',
    '系統會先回摘要，回「確認」才寫入項目日誌。',
  ].join('\n'),

  async prepare(actor, analysis: AnalyzeResult) {
    if (!can(actor, 'updateProjectLog')) {
      return {
        ok: false,
        kind: 'forbidden',
        replyText: '你的帳號無權寫入項目日誌。',
      }
    }

    const projectKey = String(
      analysis.fields.projectCode || analysis.fields.project || analysis.fields.code || ''
    ).trim()
    const body = String(analysis.fields.body || analysis.fields.content || analysis.fields.note || '').trim()

    if (!projectKey || !body) {
      const missing = [
        !projectKey ? '項目編號' : '',
        !body ? '日誌內容' : '',
      ]
        .filter(Boolean)
        .join('、')
      return {
        ok: false,
        kind: 'need_info',
        replyText: `${addProjectUpdateSkill.helpText}\n\n（尚缺：${missing}）`,
      }
    }

    const resolved = await resolveProject(projectKey)
    if (!resolved) {
      return {
        ok: false,
        kind: 'need_info',
        replyText: `找不到項目「${projectKey}」。請確認編號後再試。`,
      }
    }
    if (Array.isArray(resolved)) {
      if (!resolved.length) {
        return {
          ok: false,
          kind: 'need_info',
          replyText: `找不到項目「${projectKey}」。請確認編號後再試。`,
        }
      }
      const list = resolved.map((p) => `· ${p.code} ${p.title}`).join('\n')
      return {
        ok: false,
        kind: 'need_info',
        replyText: `找到多個項目，請用完整編號指定：\n${list}`,
      }
    }

    return {
      ok: true,
      intent: 'add_project_update',
      payload: {
        projectId: resolved.id,
        projectCode: resolved.code,
        projectTitle: resolved.title,
        body,
      },
      previewText: [
        '將寫入項目日誌：',
        `項目：${resolved.code} ${resolved.title}`,
        `內容：${body}`,
        '',
        '回「確認」儲存，回「取消」作廢。',
      ].join('\n'),
    }
  },

  async execute(actor, payload) {
    try {
      const result = await addProjectUpdateForActor(actor, {
        projectId: String(payload.projectId || ''),
        body: String(payload.body || ''),
      })
      return {
        ok: true,
        replyText: `已寫入項目日誌：${result.project.code} ${result.project.title}`,
      }
    } catch (err) {
      return {
        ok: false,
        replyText: err instanceof Error ? err.message : '寫入日誌失敗',
      }
    }
  },
}
