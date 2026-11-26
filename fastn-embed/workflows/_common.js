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
