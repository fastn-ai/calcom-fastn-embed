// fastn embed — server-side configuration (never import from client code).
//
// Cal.com sends each booking event once, to fastn. Every Cal.com user is one fastn "customer"
// (externalRef = their Cal.com user id), and picks inside the fastn hub where the event goes:
// HubSpot or Salesforce, Slack or Teams, Google Sheets. Cal.com has no per-app code.

/** fastn webhook triggers, one per integration (see FASTN_EMBED_FINDINGS.md). */
export const FASTN_BOOKING_WEBHOOKS = [
  { key: "crm", url: process.env.FASTN_WEBHOOK_CRM_URL },
  { key: "chat", url: process.env.FASTN_WEBHOOK_CHAT_URL },
  { key: "sheets", url: process.env.FASTN_WEBHOOK_SHEETS_URL },
] as const;

/** The booking events fastn's flows handle. */
export const FASTN_BOOKING_EVENTS = ["BOOKING_CREATED", "BOOKING_RESCHEDULED", "BOOKING_CANCELLED"] as const;

export function fastnConfigured(): boolean {
  return Boolean(process.env.FASTN_API_KEY && process.env.FASTN_CALCOM_WEBHOOK_SECRET);
}
