"use client";

import { Mail, MessageCircle, Phone, X } from "lucide-react";
import type { Residence, ShowroomConfig } from "../schema";

type BookingPanelProps = {
  config: ShowroomConfig;
  residence?: Residence;
  onClose: () => void;
};

export function hasContact({ contact }: ShowroomConfig): boolean {
  return Boolean(contact.email || contact.phone || contact.whatsapp);
}

export function whatsappUrl(config: ShowroomConfig, message?: string): string {
  const text = message ? `?text=${encodeURIComponent(message)}` : "";
  return `https://wa.me/${config.contact.whatsapp}${text}`;
}

export function BookingPanel({ config, residence, onClose }: BookingPanelProps) {
  const { contact } = config;
  const place = residence
    ? `${residence.name}, ${config.branding.displayName}`
    : config.branding.displayName;
  const message = `I would like to arrange a viewing of ${place}.`;
  const channels = [
    contact.whatsapp && { icon: MessageCircle, label: "WhatsApp", value: `+${contact.whatsapp}`, href: whatsappUrl(config, message) },
    contact.phone && { icon: Phone, label: "Call", value: contact.phone, href: `tel:${contact.phone.replace(/[^\d+]/g, "")}` },
    contact.email && {
      icon: Mail,
      label: "Email",
      value: contact.email,
      href: `mailto:${contact.email}?subject=${encodeURIComponent(`Viewing: ${place}`)}&body=${encodeURIComponent(message)}`,
    },
  ].filter((channel) => typeof channel === "object");

  return (
    <div className="absolute inset-0 z-40 flex items-end justify-center bg-ink/46 p-4 @3xl:items-center">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Book a viewing"
        className="w-full max-w-lg border border-[var(--line)] bg-paper p-6 text-ink shadow-2xl @3xl:p-8"
      >
        <div className="flex items-start justify-between gap-4">
          <h2 className="font-serif text-3xl">Book a viewing</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1">
            <X size={20} />
          </button>
        </div>
        <p className="mt-3 text-sm leading-6 text-muted">
          {config.specs.fictionalNotice
            ? `${place} is a fictional demonstration, so there is nobody to contact.`
            : `Contact the sales team about ${place}.`}
        </p>
        {config.specs.fictionalNotice ? null : (
          <ul className="mt-6 grid gap-2">
            {channels.map(({ icon: Icon, label, value, href }) => (
              <li key={label}>
                <a href={href} className="flex items-center gap-4 border border-[var(--line)] px-4 py-3">
                  <Icon size={18} className="shrink-0 text-accent" aria-hidden />
                  <span className="min-w-0">
                    <span className="block text-sm">{label}</span>
                    <span className="block truncate text-sm text-muted">{value}</span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
