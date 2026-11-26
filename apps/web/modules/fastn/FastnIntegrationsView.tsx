"use client";

import { FastnHub } from "@fastn-ai/embed/react";

async function getToken() {
  const r = await fetch("/api/fastn/token", { method: "POST" });
  const body = await r.json();
  if (!r.ok) throw new Error(body.hint ? `${body.message} — ${body.hint}` : body.message);
  return { token: body.token as string, baseUrl: body.baseUrl as string };
}

export function FastnIntegrationsView() {
  return (
    <div className="border-subtle rounded-md border p-2">
      <FastnHub
        getToken={getToken}
        title="Integrations"
        style={{ width: "100%", minHeight: 640, border: 0 }}
        renderError={(message, retry) => (
          <div className="text-default p-6 text-sm">
            <p className="mb-2 font-semibold">Couldn&apos;t load integrations</p>
            <p className="text-subtle mb-4">{message}</p>
            <button className="underline" onClick={retry}>Try again</button>
          </div>
        )}
      />
    </div>
  );
}
