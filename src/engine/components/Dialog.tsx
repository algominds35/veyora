"use client";

import { X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";

type DialogProps = { label: string; title: string; wide?: boolean; onClose: () => void; children: ReactNode };

/** Covers the showroom, not the page, so it also works where the showroom is embedded. */
export function Dialog({ label, title, wide = false, onClose, children }: DialogProps) {
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);

  useEffect(() => {
    close.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const before = document.activeElement;
    panel.current?.focus({ preventScroll: true });
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      close.current();
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      if (before instanceof HTMLElement) before.focus({ preventScroll: true });
    };
  }, []);

  return (
    <div
      className="absolute inset-0 z-40 flex items-end justify-center bg-ink/50 p-4 @3xl:items-center"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        className={`max-h-full w-full overflow-y-auto rounded-sm bg-paper p-5 text-ink shadow-2xl outline-none @3xl:p-8 ${wide ? "max-w-4xl" : "max-w-lg"}`}
      >
        <div className="flex items-start justify-between gap-4">
          <h2 className="font-serif text-3xl">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="-m-2 flex size-11 items-center justify-center">
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
