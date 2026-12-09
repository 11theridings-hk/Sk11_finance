import { NextResponse } from 'next/server'
import {
  buildEntitlementsPayload,
  verifyInstanceManagementRequest,
} from '@/lib/platform-management'

export const dynamic = 'force-dynamic'

/**
 * Optional control-plane entry (read-only).
 * Without INSTANCE_MANAGEMENT_TOKEN (≥16 chars) → 503, zero effect on the app.
 * See docs/CONTROL_PLANE_DEV_REPORT.md
 */
export async function GET(request: Request) {
  const gate = verifyInstanceManagementRequest(request.headers.get('authorization'))
  if (!gate.ok) {
    return NextResponse.json({ ok: false, error: gate.error }, { status: gate.status })
  }

  const payload = await buildEntitlementsPayload()
  return NextResponse.json({ ok: true, ...payload })
}
