import type { ButtonHTMLAttributes, ReactNode } from "react";

type Variant = "primary" | "secondary" | "quiet";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-accent text-paper-strong hover:bg-accent/90",
  secondary: "border border-ink/25 bg-paper-strong text-ink hover:border-ink/50",
  quiet: "text-muted hover:text-ink",
};

export function buttonClass(variant: Variant = "primary", size: "small" | "regular" = "regular"): string {
  const spacing = size === "small" ? "px-3 py-1.5 text-[13px]" : "px-5 py-2.5 text-sm";
  return `inline-flex items-center justify-center gap-2 rounded-sm font-medium transition-colors disabled:opacity-50 ${spacing} ${VARIANTS[variant]}`;
}

export function Button({
  variant,
  size,
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "small" | "regular" }) {
  return <button type="button" {...props} className={`${buttonClass(variant, size)} ${className}`} />;
}

export const inputClass =
  "w-full rounded-sm border border-ink/20 bg-paper-strong px-3 py-2 text-sm text-ink placeholder:text-muted/70 focus:border-accent focus:outline-none";

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[13px] text-muted">{label}</span>
      {children}
    </label>
  );
}
