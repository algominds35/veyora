"use client";

import { Check, Mail, MessageCircle, Phone } from "lucide-react";
import { useState, type FormEvent, type InputHTMLAttributes } from "react";
import type { Residence, ShowroomConfig } from "../schema";
import { Dialog } from "./Dialog";

export type ContactIntent = "viewing" | "enquiry";

const WORDING = {
  viewing: { label: "Book a viewing", ask: "I would like to arrange a viewing of", send: "Request a viewing" },
  enquiry: { label: "Make an enquiry", ask: "I would like to know more about", send: "Send enquiry" },
} as const;

const FIELD = "mt-1 w-full rounded-sm border border-[var(--line)] bg-transparent px-3 py-2.5 text-base outline-none focus:border-accent";

type BookingPanelProps = {
  config: ShowroomConfig;
  residence?: Residence;
  intent: ContactIntent;
  onClose: () => void;
};

export function whatsappUrl(config: ShowroomConfig, message?: string): string {
  const text = message ? `?text=${encodeURIComponent(message)}` : "";
  return `https://wa.me/${config.contact.whatsapp}${text}`;
}

function Input({ label, ...input }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className="block text-sm text-muted">
      {label}
      <input {...input} className={`${FIELD} text-ink`} />
    </label>
  );
}

function EnquiryForm({ config, residence, intent, place }: Omit<BookingPanelProps, "onClose"> & { place: string }) {
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);
  const { ask, send } = WORDING[intent];
  const live = config.publicationStatus === "published";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const entries = Object.entries(Object.fromEntries(new FormData(event.currentTarget))).filter(([, value]) => value !== "");
    setState("sending");
    setError(null);
    const response = await fetch(`/api/showrooms/${config.slug}/enquiries`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...Object.fromEntries(entries), intent, residenceId: residence?.id }),
    }).catch(() => null);
    if (response?.ok) {
      setState("sent");
      return;
    }
    const answer = (await response?.json().catch(() => null)) as { message?: string } | null;
    setState("idle");
    setError(answer?.message ?? "Your message was not sent. Check your connection and try again.");
  }

  if (state === "sent") {
    return (
      <div role="status" className="mt-6 flex items-start gap-3 border-t border-[var(--line)] pt-6">
        <Check size={20} className="mt-0.5 shrink-0 text-accent" aria-hidden />
        <p className="text-base leading-7">
          {intent === "viewing" ? "Your request has been sent." : "Your enquiry has been sent."} The sales team will reply by
          email about {place}.
        </p>
      </div>
    );
  }
  return (
    <form onSubmit={(event) => void submit(event)} className="mt-5 grid gap-4 @3xl:grid-cols-2">
      <Input label="Name" name="name" autoComplete="name" required minLength={2} maxLength={120} />
      <Input label="Email" name="email" type="email" autoComplete="email" required maxLength={200} />
      <Input label="Phone, if you prefer a call" name="phone" type="tel" autoComplete="tel" maxLength={40} />
      {intent === "viewing" ? (
        <Input label="Preferred date" name="preferredDate" type="date" min={new Date().toISOString().slice(0, 10)} />
      ) : null}
      <label className="block text-sm text-muted @3xl:col-span-2">
        Message
        <textarea name="message" rows={3} maxLength={2000} defaultValue={`${ask} ${place}.`} className={`${FIELD} text-ink`} />
      </label>
      <input name="website" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />
      {error ? (
        <p role="alert" className="text-sm @3xl:col-span-2">
          {error}
        </p>
      ) : null}
      <div className="@3xl:col-span-2">
        <button
          type="submit"
          disabled={!live || state === "sending"}
          className="w-full rounded-sm bg-accent px-5 py-3 text-paper disabled:opacity-60"
        >
          {state === "sending" ? "Sending" : send}
        </button>
        <p className="mt-2 text-[13px] leading-5 text-muted">
          {live ? "Your details go only to the sales team for this property." : "Buyers can send this once the showroom is published."}
        </p>
      </div>
    </form>
  );
}

export function BookingPanel({ config, residence, intent, onClose }: BookingPanelProps) {
  const { contact, specs } = config;
  const { label: title, ask } = WORDING[intent];
  const place = residence ? `${residence.name}, ${config.branding.displayName}` : config.branding.displayName;
  const message = `${ask} ${place}.`;
  const channels = [
    contact.whatsapp && { icon: MessageCircle, label: "WhatsApp", href: whatsappUrl(config, message) },
    contact.phone && { icon: Phone, label: "Call", href: `tel:${contact.phone.replace(/[^\d+]/g, "")}` },
    contact.email && {
      icon: Mail,
      label: "Email",
      href: `mailto:${contact.email}?subject=${encodeURIComponent(`${title}: ${place}`)}&body=${encodeURIComponent(message)}`,
    },
  ].filter((channel) => typeof channel === "object");

  return (
    <Dialog label={title} title={title} onClose={onClose}>
      <p className="mt-3 text-sm leading-6 text-muted">
        {specs.fictionalNotice ? `${place} is a fictional demonstration, so there is nobody to contact.` : place}
      </p>
      {specs.fictionalNotice ? null : (
        <>
          <EnquiryForm config={config} residence={residence} intent={intent} place={place} />
          {channels.length > 0 ? (
            <ul className="mt-5 flex flex-wrap gap-2 border-t border-[var(--line)] pt-5 text-sm">
              {channels.map(({ icon: Icon, label, href }) => (
                <li key={label} className="flex-1">
                  <a href={href} className="flex min-h-11 items-center justify-center gap-2 rounded-sm border border-[var(--line)] px-3">
                    <Icon size={16} className="text-accent" aria-hidden /> {label}
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
        </>
      )}
      {specs.disclaimer ? <p className="mt-5 text-[13px] leading-5 text-muted">{specs.disclaimer}</p> : null}
    </Dialog>
  );
}
