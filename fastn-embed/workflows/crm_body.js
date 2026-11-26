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
