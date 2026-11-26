import prisma from "@calcom/prisma";
import type { WebhookTriggerEvents } from "@calcom/prisma/enums";

import { FASTN_BOOKING_EVENTS, FASTN_BOOKING_WEBHOOKS } from "./fastn-config";

/**
 * Point this Cal.com user's booking events at fastn, using Cal.com's own webhook system.
 * Idempotent: one row per (user, integration), id `fastn-<key>-<userId>`.
 * Cal.com signs each delivery with X-Cal-Signature-256 using FASTN_CALCOM_WEBHOOK_SECRET;
 * the fastn flows verify it before doing anything.
 */
export async function registerFastnWebhooks(userId: number) {
  const secret = process.env.FASTN_CALCOM_WEBHOOK_SECRET;
  if (!secret) throw new Error("FASTN_CALCOM_WEBHOOK_SECRET is not set");
  const registered: string[] = [];
  for (const hook of FASTN_BOOKING_WEBHOOKS) {
    if (!hook.url) continue;
    const id = `fastn-${hook.key}-${userId}`;
    const data = {
      subscriberUrl: hook.url,
      active: true,
      eventTriggers: [...FASTN_BOOKING_EVENTS] as WebhookTriggerEvents[],
      secret,
      payloadTemplate: null,
    };
    // On update keep the existing subscriberUrl: once it points at this customer's own fastn
    // trigger copy, resetting it to the shared trigger URL would drop their events.
    const { subscriberUrl: _keepExistingUrl, ...updateData } = data;
    await prisma.webhook.upsert({ where: { id }, update: updateData, create: { id, userId, ...data } });
    registered.push(hook.key);
  }
  return registered;
}
