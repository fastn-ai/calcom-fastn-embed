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
// Cal.com booking → append a row to the customer's "Cal.com Bookings" sheet (created automatically on first use).
const HEADER = ["Booked at", "Event", "Start time", "End time", "Attendee name", "Attendee email", "Status", "Booking ID"];
async function ensureSheet(ctx) {
  const k = key(ctx, "sheet");
  const id = await fastn.state.get(k);
  if (id) {
    try { await fastn.connector.googleSheets.getSpreadsheet({ spreadsheetId: id }); return { id, created: false }; }
    catch (e) { /* deleted or no access: recreate below */ }
  }
  const c = await fastn.connector.googleSheets.createSpreadsheet({ title: "Cal.com Bookings" });
  const newId = (c.output || c).spreadsheetId;
  await fastn.connector.googleSheets.appendValues({ spreadsheetId: newId, range: "A1", valueInputOption: "RAW", values: [HEADER] });
  await fastn.state.set(k, newId);
  return { id: newId, created: true };
}
export default async function (ctx) {
  const g = await guard(ctx); if (g.result) return g.result;
  const { ev } = g;
  const out = { appended: 0, skipped: 0, errors: 0, errorDetails: [] };
  const status = { BOOKING_CREATED: ev.p.status || "ACCEPTED", BOOKING_RESCHEDULED: "RESCHEDULED", BOOKING_CANCELLED: "CANCELLED" }[ev.event];
  const dedupeKey = key(ctx, "sheetrow", ev.p.uid, status);
  if (await fastn.state.get(dedupeKey)) { out.skipped = 1; out.skipReason = "row already logged"; return out; }
  try {
    const sheet = await ensureSheet(ctx);
    out.spreadsheetId = sheet.id; out.sheetCreated = sheet.created;
    for (const a of (ev.attendees.length ? ev.attendees : [{}])) {
      const row = [ev.createdAt, ev.p.eventTitle || ev.p.type || ev.p.title, ev.p.startTime, ev.p.endTime, a.name || "", a.email || "", status, ev.p.uid];
      await fastn.connector.googleSheets.appendValues({ spreadsheetId: sheet.id, range: "A1", valueInputOption: "RAW", values: [row] });
      out.appended++;
    }
    await fastn.state.set(dedupeKey, true);
  } catch (e) { out.errors = 1; out.errorDetails.push({ reason: String(e.message || e).slice(0, 300) }); }
  return out;
}
