"use client";

import { Mail, MessageCircle, Phone } from "lucide-react";
import type { Residence, ShowroomConfig } from "../schema";
import { Dialog } from "./Dialog";

export type ContactIntent = "viewing" | "enquiry";

const WORDING = {
  viewing: { label: "Book a viewing", subject: "Viewing", ask: "I would like to arrange a viewing of" },
  enquiry: { label: "Make an enquiry", subject: "Enquiry", ask: "I would like to know more about" },
} as const;

type BookingPanelProps = {
  config: ShowroomConfig;
  residence?: Residence;
  intent: ContactIntent;
  onClose: () => void;
};

export function hasContact({ contact }: ShowroomConfig): boolean {
  return Boolean(contact.email || contact.phone || contact.whatsapp);
}

export function whatsappUrl(config: ShowroomConfig, message?: string): string {
  const text = message ? `?text=${encodeURIComponent(message)}` : "";
  return `https://wa.me/${config.contact.whatsapp}${text}`;
}

export function BookingPanel({ config, residence, intent, onClose }: BookingPanelProps) {
  const { contact } = config;
  const { label: title, subject, ask } = WORDING[intent];
  const place = residence
    ? `${residence.name}, ${config.branding.displayName}`
    : config.branding.displayName;
  const message = `${ask} ${place}.`;
  const channels = [
    contact.whatsapp && { icon: MessageCircle, label: "WhatsApp", value: `+${contact.whatsapp}`, href: whatsappUrl(config, message) },
    contact.phone && { icon: Phone, label: "Call", value: contact.phone, href: `tel:${contact.phone.replace(/[^\d+]/g, "")}` },
    contact.email && {
      icon: Mail,
      label: "Email",
      value: contact.email,
      href: `mailto:${contact.email}?subject=${encodeURIComponent(`${subject}: ${place}`)}&body=${encodeURIComponent(message)}`,
    },
  ].filter((channel) => typeof channel === "object");

  return (
    <Dialog label={title} title={title} onClose={onClose}>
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
    </Dialog>
  );
}
