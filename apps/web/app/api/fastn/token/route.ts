import { mintEmbedToken } from "@fastn-ai/embed/server";
import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";

import { getServerSession } from "@calcom/features/auth/lib/getServerSession";

import { buildLegacyRequest } from "@lib/buildLegacyCtx";

import { fastnConfigured } from "~/fastn/fastn-config";
import { registerFastnWebhooks } from "~/fastn/registerFastnWebhooks";

/**
 * POST /api/fastn/token — the partner backend for the fastn hub.
 * 1. Registers the signed-in Cal.com user as a fastn customer (first call only).
 * 2. Makes sure their booking events are sent to fastn (Cal.com webhooks).
 * 3. Returns a short-lived, customer-scoped embed token for the browser.
 * The fastn API key never leaves the server.
 */
export async function POST() {
  const session = await getServerSession({ req: buildLegacyRequest(await headers(), await cookies()) });
  const user = session?.user;
  if (!user?.id) return NextResponse.json({ message: "Not authenticated" }, { status: 401 });
  if (!fastnConfigured()) {
    return NextResponse.json({ message: "fastn is not configured (FASTN_API_KEY / FASTN_CALCOM_WEBHOOK_SECRET)" }, { status: 503 });
  }
  try {
    const minted = await mintEmbedToken({
      customerId: String(user.id), // must equal payload.organizer.id in Cal.com webhooks (fastn tenantResolver)
      customerName: user.name || user.username || user.email || `Cal.com user ${user.id}`,
      userId: String(user.id),
      userEmail: user.email ?? undefined,
      userName: user.name ?? undefined,
    });
    const webhooks = await registerFastnWebhooks(user.id);
    return NextResponse.json({ token: minted.token, baseUrl: minted.baseUrl, endOrgId: minted.endOrgId, webhooks });
  } catch (e) {
    const err = e as { message?: string; status?: number; hint?: string };
    return NextResponse.json({ message: err.message, hint: err.hint }, { status: err.status ?? 502 });
  }
}
