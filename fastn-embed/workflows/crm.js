// ---- shared by all three Cal.com booking flows (inlined into each; the sandbox has no imports) ----
const SUPPORTED = ["BOOKING_CREATED", "BOOKING_RESCHEDULED", "BOOKING_CANCELLED"];
function hdr(ctx, name) {
  const h = ctx.headers || {}; const k = Object.keys(h).find(x => x.toLowerCase() === name.toLowerCase());
  return k ? String(h[k]) : "";
}
// Cal.com signs JSON.stringify(body) with HMAC-SHA256 (hex) in X-Cal-Signature-256.
async function verifyCalSignature(ctx) {
  const secret = await fastn.secrets.get("CALCOM_WEBHOOK_SECRET");
  if (!secret) return { ok: false, reason: "CALCOM_WEBHOOK_SECRET not configured" };
  const got = hdr(ctx, "x-cal-signature-256");
  if (!got) return { ok: false, reason: "invalid signature (missing X-Cal-Signature-256)" };
  const want = await fastn.crypto.hmacSha256(secret, JSON.stringify(ctx.input));
  return got === want ? { ok: true } : { ok: false, reason: "invalid signature" };
}
function readEvent(ctx) {
  const body = ctx.input || {}; const p = body.payload || {};
  return { event: body.triggerEvent, createdAt: body.createdAt, p, attendees: Array.isArray(p.attendees) ? p.attendees : [] };
}
function splitName(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  return { first: parts[0] || "", last: parts.slice(1).join(" ") };
}
// State keys are always prefixed with the customer, so two customers never share a key.
function key(ctx, ...parts) { return ["calcom", ctx.endOrgId || "self", ...parts].join(":"); }
async function guard(ctx) {
  const sig = await verifyCalSignature(ctx);
  if (!sig.ok) return { result: { created: 0, updated: 0, skipped: 0, errors: 1, errorDetails: [{ reason: sig.reason }] } };
  const ev = readEvent(ctx);
  if (!SUPPORTED.includes(ev.event)) return { result: { created: 0, updated: 0, skipped: 1, errors: 0, skipReason: "unsupported event", event: ev.event || null } };
  return { ev };
}
// Cal.com booking → create or update the attendee as a contact in the customer's CRM (HubSpot or Salesforce).
export default async function (ctx) {
  const g = await guard(ctx); if (g.result) return g.result;
  const { ev } = g;
  const out = { created: 0, updated: 0, skipped: 0, errors: 0, errorDetails: [], contacts: [] };
  if (ev.event !== "BOOKING_CREATED") { out.skipped = 1; out.skipReason = "contact only synced on new bookings"; return out; }
  for (const a of ev.attendees) {
    const email = String(a.email || "").trim().toLowerCase();
    if (!email) { out.skipped++; out.errorDetails.push({ reason: "attendee has no email" }); continue; }
    const dedupeKey = key(ctx, "crm", ev.p.uid, email);
    if (await fastn.state.get(dedupeKey)) { out.skipped++; continue; } // same event delivered twice
    const { first, last } = splitName(a.name);
    try {
      let rec;
      try {
        const found = await fastn.unified.crm.contact.search({ email });
        const hit = (found.records || [])[0];
        if (hit) { rec = await fastn.unified.crm.contact.update(hit.id, { first_name: first, last_name: last }, { provider: hit.provider }); out.updated++; }
        else { rec = await fastn.unified.crm.contact.create({ email, first_name: first, last_name: last }); out.created++; }
        out.contacts.push({ provider: rec.provider, id: rec.id, email });
      } catch (e) {
        // Salesforce's unified contact has no search/update: upsert by Email with its own action.
        if (!/UNIFIED_UNSUPPORTED_OPERATION|UNIFIED_MULTIPLE_PROVIDERS/.test(String(e.message))) throw e;
        const r = await fastn.connector.salesforce.upsertRecord({ sobject: "Contact", externalIdField: "Email", externalId: email, FirstName: first, LastName: last || first || email });
        const o = r.output || r;
        if (o.created) out.created++; else out.updated++;
        out.contacts.push({ provider: "salesforce", id: o.id, email });
      }
      await fastn.state.set(dedupeKey, true);
    } catch (e) { out.errors++; out.errorDetails.push({ email, reason: String(e.message || e).slice(0, 300) }); }
  }
  return out;
}
