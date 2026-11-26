# Cal.com × fastn — embedded integrations

Cal.com users get **Settings → Integrations**, an embedded [fastn](https://fastn.ai) hub where each user
connects their own apps:

| Integration (fastn widget) | What happens on a booking |
|---|---|
| **CRM Contacts** — HubSpot *or* Salesforce | The attendee is created or updated as a contact (matched by email) |
| **Slack & Teams Notifications** — Slack *or* Microsoft Teams | The booking is posted to the channel the user picks; on reschedule/cancel the same Slack message is edited (Teams posts a follow-up) |
| **Google Sheets Bookings** | A "Cal.com Bookings" sheet is created in the user's Drive on first use; every booking event adds a row |

**Event model (no per-app code in Cal.com).** Cal.com only emits its normal booking webhooks
(`BOOKING_CREATED`, `BOOKING_RESCHEDULED`, `BOOKING_CANCELLED`). fastn holds each user's connections and
choices and routes the event. Adding Teams instead of Slack, or Salesforce instead of HubSpot, needs no change
in Cal.com.

## How it fits together

```
Cal.com user ──(Settings → Integrations)──► fastn hub (iframe, @fastn-ai/embed)
     │                                         connects HubSpot/Slack/Sheets as a fastn customer
     │ POST /api/fastn/token  (apps/web/app/api/fastn/token/route.ts)
     │   1. mintEmbedToken({ customerId: <Cal.com user id> })  → provisions the fastn customer
     │   2. registerFastnWebhooks(userId) → Cal.com Webhook rows pointing at fastn
     ▼
Booking ──► Cal.com webhook (signed: X-Cal-Signature-256 + X-Cal-Signature-256-Canonical)
     ──► fastn webhook trigger (per customer) ──► workflow runs with that customer's connections
```

## Files

| Path | What |
|---|---|
| `apps/web/app/api/fastn/token/route.ts` | Partner backend: session → fastn customer + embed token, registers webhooks |
| `apps/web/modules/fastn/registerFastnWebhooks.ts` | Upserts the user's Cal.com webhooks to fastn |
| `apps/web/modules/fastn/FastnIntegrationsView.tsx` | `<FastnHub getToken=…/>` |
| `apps/web/app/(use-page-wrapper)/settings/(settings-layout)/my-account/integrations-hub/page.tsx` | The settings page |
| `apps/web/app/(use-page-wrapper)/settings/(settings-layout)/SettingsLayoutAppDirClient.tsx` | Nav entry "Integrations" |
| `packages/features/webhooks/lib/sendPayload.ts` | Adds `X-Cal-Signature-256-Canonical` (see FASTN_EMBED_ISSUES.md #1) |
| `fastn-embed/workflows/{crm,chat,sheets}.js` | The three fastn workflow sources (as published) |
| `fastn-embed/workflows/approved_cases.json` | The 33 approved acceptance test cases |
| `FASTN_EMBED_ISSUES.md` | The fastn platform bugs found while embedding, with evidence and workarounds |

## Run it with your own fastn workspace

1. Run Cal.com locally (see the main README): Postgres, `yarn`, `yarn workspace @calcom/prisma db-deploy && db-seed`, `yarn dev`.
2. In **your** fastn workspace, recreate the three workflows from `fastn-embed/workflows/*.js`, a webhook
   trigger per workflow, and three widgets (CRM Contacts — unified `crm.contact` with HubSpot + Salesforce
   marked optional; Slack & Teams — unified `messaging.channel_message` with a channel `configForm`; Google
   Sheets Bookings). Set per-customer connectors to `MULTI_TENANT`.
3. Create a fastn secret `CALCOM_WEBHOOK_SECRET` and the same value in Cal.com's `.env` as
   `FASTN_CALCOM_WEBHOOK_SECRET`.
4. Create a **Full-access** API key in the fastn dashboard (Settings → API keys) — agents cannot mint one —
   and set `FASTN_API_KEY` plus the three `FASTN_WEBHOOK_*_URL`s in `.env` (see `.env.example`).
5. Log in, open **Settings → Integrations**, show **All available**, connect your apps, make a booking.

## Known gaps (see FASTN_EMBED_ISSUES.md)

- Webhook routing: a shared webhook trigger's `tenantResolver` matches **fastn's customer id**, not your own
  reference (the Cal.com user id), and an event it can't match is dropped without an error. This demo routes
  each customer's bookings through the per-customer trigger copies fastn creates when the customer activates
  a widget. `registerFastnWebhooks` creates the user's webhooks with the shared URLs from `.env` and never
  overwrites a URL afterwards, so point each user's webhooks at their trigger copies once (or send fastn's
  customer id, returned by `mintEmbedToken` as `endOrgId`).
- The workflows run on the "standard" (background) tier, so results can take a minute or two to appear.
