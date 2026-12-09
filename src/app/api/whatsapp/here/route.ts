import { NextResponse } from 'next/server';
import { requirePermission, tenantOf } from '@/lib/auth';
import { apiErrorResponse } from '@/lib/api-error';
import { whatsappHere } from '@/lib/whatsapp/here';

/**
 * GET /api/whatsapp/here — «is the company's WhatsApp here?» for the screens (`here.ts`, the owner 09/12): whether the store
 * the person stands in is served, and which countries' numbers are (`only`, null = every country). «واتساب OMS» on an order
 * or a customer reads it once per page to leave itself out where the number does not serve. Whoever may open the inbox.
 */
export async function GET() {
  try {
    const user = await requirePermission('whatsapp.view');
    const { companyId } = await tenantOf(user);
    return NextResponse.json(await whatsappHere(user.id, companyId));
  } catch (error) {
    return apiErrorResponse(error);
  }
}
