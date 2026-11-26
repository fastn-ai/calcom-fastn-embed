// Cal.com booking → post to the customer's chosen Slack channel (edited in place on reschedule/cancel) or Teams channel.
function fmt(ev, label) {
  const a = ev.attendees[0] || {}; const when = new Date(ev.p.startTime).toUTCString().replace(":00 GMT", " UTC");
  return `:calendar: *${label}:* ${ev.p.eventTitle || ev.p.type || ev.p.title} with ${a.name || "a guest"}${a.email ? ` (${a.email})` : ""}\n${when}`;
}
export default async function (ctx) {
  const g = await guard(ctx); if (g.result) return g.result;
  const { ev } = g;
  const out = { posted: 0, updated: 0, skipped: 0, errors: 0, errorDetails: [] };
  const label = { BOOKING_CREATED: "New booking", BOOKING_RESCHEDULED: "Rescheduled", BOOKING_CANCELLED: "Cancelled" }[ev.event];
  const cfg = (await fastn.config.getByInstallation()) || {};
  const uv = cfg.unifiedValues || {};
  const slackChannel = uv.slack && uv.slack.channel;
  const teams = uv.microsoftTeams && uv.microsoftTeams.team_id && uv.microsoftTeams.channel_id ? uv.microsoftTeams : null;
  if (!slackChannel && !teams) { out.skipped = 1; out.skipReason = "no channel configured"; return out; }
  const dedupeKey = key(ctx, "chat", ev.p.uid, ev.event);
  if (await fastn.state.get(dedupeKey)) { out.skipped = 1; out.skipReason = "already posted"; return out; }
  try {
    if (slackChannel) {
      // Reschedules create a new uid in Cal.com; rescheduleUid points at the original booking.
      const prevKey = key(ctx, "slackmsg", ev.event === "BOOKING_RESCHEDULED" && ev.p.rescheduleUid ? ev.p.rescheduleUid : ev.p.uid);
      const prev = ev.event === "BOOKING_CREATED" ? null : await fastn.state.get(prevKey);
      let msg;
      if (prev) {
        const r = await fastn.connector.slack.createChatUpdate({ channel: prev.channel, ts: prev.ts, text: fmt(ev, label) });
        const o = r.output || r; if (o.ok === false) throw new Error(o.error);
        msg = prev; out.updated = 1;
      } else {
        const r = await fastn.unified.messaging.channel_message.create({ channel_id: slackChannel, text: fmt(ev, label) }, { provider: "slack" });
        msg = { channel: slackChannel, ts: r.id }; out.posted = 1;
      }
      await fastn.state.set(key(ctx, "slackmsg", ev.p.uid), msg);
    } else {
      await fastn.unified.messaging.channel_message.create({ team_id: teams.team_id, channel_id: teams.channel_id, text: fmt(ev, label) }, { provider: "microsoftTeams" });
      out.posted = 1;
    }
    await fastn.state.set(dedupeKey, true);
  } catch (e) { out.errors = 1; out.errorDetails.push({ reason: String(e.message || e).slice(0, 300) }); }
  return out;
}
