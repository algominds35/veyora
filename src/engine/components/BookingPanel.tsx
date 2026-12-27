"use client";

import { useState, type FormEvent } from "react";
import type { Residence, ShowroomConfig } from "../schema";

type BookingPanelProps = {
  config: ShowroomConfig;
  residence?: Residence;
  onClose: () => void;
};

type SubmitState =
  | { status: "idle" }
  | { status: "submitting" }
  | { status: "error"; message: string };

export function BookingPanel({ config, residence, onClose }: BookingPanelProps) {
  const [state, setState] = useState<SubmitState>({ status: "idle" });

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setState({ status: "submitting" });

    const response = await fetch("/api/enquiries", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        organizationId: config.organizationId,
        developmentId: config.developmentId,
        residenceId: residence?.id,
        name: String(form.get("name") ?? ""),
        email: String(form.get("email") ?? ""),
        phone: String(form.get("phone") ?? "") || undefined,
        message: String(form.get("message") ?? "") || undefined,
        intent: "book_viewing",
      }),
    });

    const payload = (await response.json()) as { ok?: boolean; message?: string };
    if (!response.ok || payload.ok !== true) {
      setState({
        status: "error",
        message:
          payload.message ??
          "The viewing request was not saved. Lead storage is not available in this Phase 1 preview.",
      });
      return;
    }

    setState({
      status: "error",
      message: "The server did not confirm that the enquiry was stored.",
    });
  }

  return (
    <div className="absolute inset-0 z-40 flex items-end justify-center bg-[rgba(22,18,14,0.46)] p-4 md:items-center">
      <div className="w-full max-w-lg border border-[var(--line)] bg-paper p-6 text-ink shadow-2xl md:p-8">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs tracking-[0.2em] text-copper uppercase">Private viewing</p>
            <h2 className="mt-2 font-serif text-3xl">Book a viewing</h2>
          </div>
          <button type="button" onClick={onClose} className="text-sm tracking-[0.14em] uppercase">
            Close
          </button>
        </div>
        <p className="mt-3 text-sm leading-6 text-muted">
          {residence
            ? `Request a viewing for ${residence.name}.`
            : `Request a viewing at ${config.branding.displayName}.`}{" "}
          This demonstration does not store enquiries until lead capture is connected.
        </p>
        <form className="mt-6 grid gap-3" onSubmit={onSubmit}>
          <label className="grid gap-1 text-sm">
            Name
            <input required name="name" className="border border-[var(--line)] bg-paper-strong px-3 py-2" />
          </label>
          <label className="grid gap-1 text-sm">
            Email
            <input required type="email" name="email" className="border border-[var(--line)] bg-paper-strong px-3 py-2" />
          </label>
          <label className="grid gap-1 text-sm">
            Phone
            <input name="phone" className="border border-[var(--line)] bg-paper-strong px-3 py-2" />
          </label>
          <label className="grid gap-1 text-sm">
            Message
            <textarea name="message" rows={3} className="border border-[var(--line)] bg-paper-strong px-3 py-2" />
          </label>
          <button
            type="submit"
            disabled={state.status === "submitting"}
            className="mt-2 bg-copper px-4 py-3 text-sm tracking-[0.16em] text-paper uppercase disabled:opacity-60"
          >
            {state.status === "submitting" ? "Sending" : "Request viewing"}
          </button>
        </form>
        {state.status === "error" ? (
          <p className="mt-4 text-sm leading-6 text-copper" role="alert">
            {state.message}
          </p>
        ) : null}
      </div>
    </div>
  );
}
