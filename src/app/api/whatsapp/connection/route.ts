/**
 * GET /api/whatsapp/connection — safe connection status (never the token).
 * POST handled by /test and /reconnect routes.
 *
 * `connection` is the site's own number (the «الربط» values / the environment), as it always was. `connections` is every
 * number of the company that is not disconnected — one per country since 02/12 — with the country it serves; `status` is
 * CONNECTED when ANY of them can send, so the inbox opens for a company whose only working number is one the owner added.
 */
import { NextResponse } from 'next/server';
import { requireCompanyTenant } from '@/lib/auth';
import { requirePermission } from '@/lib/auth';
import { db } from '@/lib/db';
import { getActiveConnection, listConnections, serializeConnection, effectiveStatus } from '@/lib/whatsapp/connection';
import { envConfigured, webhookConfigured } from '@/lib/whatsapp/config';
import { apiErrorResponse } from '@/lib/api-error';

export async function GET() {
  try {
    await requirePermission('whatsapp.view');
    const { companyId } = await requireCompanyTenant();
    const [conn, all, countries] = await Promise.all([
      getActiveConnection(companyId),
      listConnections(companyId),
      db.country.findMany({ where: { companyId }, select: { id: true, name: true, code: true } }),
    ]);
    const nameOf = new Map(countries.map((c) => [c.id, c.name]));
    const connections = await Promise.all(
      all.map(async (c) => ({ ...(await serializeConnection(c)), countryName: c.countryId ? nameOf.get(c.countryId) ?? null : null }))
    );
    const status = (await effectiveStatus(conn)) === 'CONNECTED' || connections.some((c) => c.status === 'CONNECTED') ? 'CONNECTED' : 'NEEDS_SETUP';
    return NextResponse.json({
      connection: await serializeConnection(conn),
      connections,
      status,
      envConfigured: await envConfigured(),
      webhookConfigured: await webhookConfigured(),
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
