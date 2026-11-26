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
