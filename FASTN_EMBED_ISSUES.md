# Embedding fastn into Cal.com — platform bugs found

**Engineer:** Umair Irshad · **Project:** [Cal.com](https://cal.com) (open-source scheduling) · **Date:** 2026-11-25
**Goal:** embed fastn into an existing open-source SaaS through the agents (Claude Code + fastn MCP), the way a
normal user would, and record what went wrong.

**Result:** working end to end. A real Cal.com booking created a HubSpot contact, posted a Slack message
and logged a Google Sheets row, all as the Cal.com user (a fastn customer) on their own connections, through
an Integrations page embedded in Cal.com. Event-based: Cal.com has no HubSpot/Slack/Sheets code.

**No blockers.** Two platform bugs, both reproduced and both worked around. Problems caused by my own setup,
expected behaviour, documentation gaps and the local environment are not listed.

---

## 1. Inbound webhook body is re-ordered, so third-party signatures can't be verified

- **What happens:** fastn hands the workflow a re-serialized copy of the webhook body with its keys re-ordered.
  Cal.com sent `triggerEvent, createdAt, payload{uid, bookingId, title, …}`; the workflow's `ctx.input` arrived as
  `payload{uid, type, price, title, length, …}, createdAt, triggerEvent`. The raw request body isn't available to
  the workflow (`ctx` has no raw-body field).
- **Impact:** a workflow can't verify an HMAC signature computed over the raw body (Cal.com, Stripe, GitHub,
  Shopify, …). A correctly signed real Cal.com event failed the check.
- **Evidence:** execution `exec_cfe20fb5e827` → `invalid signature`; the same check passes on events whose key
  order survived.
- **Workaround used:** changed Cal.com to also send `X-Cal-Signature-256-Canonical` (HMAC over key-sorted JSON),
  which the workflow can recompute. Not possible when you don't control the sender.
- **Suggested fix:** expose the raw body to the workflow, or verify the signature at the webhook trigger.

## 2. A webhook event that can't be matched to a customer is dropped silently

- **What happens:** when a webhook trigger's tenant resolver finds no customer, the event is marked
  `dispatched`, but nothing runs: no execution, no dead-letter entry, no error. The only trace is a `missing`
  counter in the trigger's route stats.
- **Impact:** a wrong or unknown customer value loses events with no way to notice or replay them.
- **Evidence:** trigger `d73bd8a5-2735-446a-90c3-3c3ac3876c60`, route stats `missing: 3`, DLQ empty; reproduced
  with test events whose `payload.organizer.id` didn't match a customer id (one with a matching fastn customer id
  resolved and ran: `exec_2374e6582e0e`).
- **Workaround used:** route each customer's events through the per-customer trigger copies fastn creates when
  the customer activates a widget.
- **Suggested fix:** send unresolved events to the dead-letter queue (replayable) and surface an error.

---

## What worked well
- The fit-check prompt and skills produced a correct event-based design quickly; the Cal.com, HubSpot, Salesforce, Slack, Teams and Sheets connectors all existed with the needed actions and events.
- Unified CRM contact (HubSpot search/create/update) and unified messaging worked first time.
- Test-case approval, probes with real data, and the regression gate on every edit caught real problems early.
- `@fastn-ai/embed` (`mintEmbedToken` + `<FastnHub>`) embedded the hub in a Next.js app in about 60 lines; customer provisioning on first token worked first time.
- Per-customer trigger copies route each customer's events with the right connections and setup.
- Execution traces (inputs, headers, every step) made each failure diagnosable in one read.
