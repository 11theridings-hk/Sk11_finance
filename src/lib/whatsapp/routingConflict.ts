import type { RoutingConflictDetail, RoutingGroup } from './gatewayClient'

export type SkippedRoutingGroup = {
  jid: string
  existingProjectId?: string
}

/**
 * Drop groups that another active project already owns (409 routing_conflict).
 * When the gateway reports no per-group details, treat every requested group as
 * skipped so we can still PUT phones without stealing JIDs.
 */
export function excludeConflictingGroups(
  groups: RoutingGroup[],
  conflicts: RoutingConflictDetail[] | undefined,
): { kept: RoutingGroup[]; skipped: SkippedRoutingGroup[] } {
  if (groups.length === 0) {
    return { kept: [], skipped: [] }
  }

  const groupConflicts = (conflicts || []).filter((c) => {
    if (c.kind === 'group') return true
    if (!c.kind && c.value.toLowerCase().includes('@g.us')) return true
    return false
  })

  if (groupConflicts.length === 0) {
    // Conflict without details → do not claim any local groups on retry.
    return {
      kept: [],
      skipped: groups.map((g) => ({ jid: g.jid })),
    }
  }

  const byJid = new Map<string, SkippedRoutingGroup>()
  for (const c of groupConflicts) {
    const jid = c.value.trim()
    if (!jid) continue
    byJid.set(jid, { jid, existingProjectId: c.existingProjectId })
  }

  const kept: RoutingGroup[] = []
  const skipped: SkippedRoutingGroup[] = []
  const seenSkipped = new Set<string>()
  for (const g of groups) {
    const hit = byJid.get(g.jid)
    if (hit) {
      if (!seenSkipped.has(g.jid)) {
        skipped.push(hit)
        seenSkipped.add(g.jid)
      }
      continue
    }
    kept.push(g)
  }
  return { kept, skipped }
}

export function formatSkippedGroupsWarning(skipped: SkippedRoutingGroup[]): string {
  const parts = skipped.map((g) =>
    g.existingProjectId ? `${g.jid} (owned by ${g.existingProjectId})` : g.jid,
  )
  return (
    `Phones synced; skipped ${skipped.length} group(s) already bound to another project: ` +
    `${parts.join(', ')}. Group was not moved.`
  ).slice(0, 400)
}
