"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Expand, Map as MapIcon, Menu, Shrink, X } from "lucide-react";
import { useState } from "react";

export type NavigationItem = { label: string; current: boolean; onSelect: () => void };

type ShowroomHeaderProps = {
  wordmark: string;
  notice?: string;
  items: NavigationItem[];
  onHome: () => void;
  /** Left out when there is only one place to be. */
  onMap?: () => void;
  onPaper: boolean;
  fullscreen: boolean;
  onToggleFullscreen: () => void;
};

export function ShowroomHeader({
  wordmark,
  notice,
  items,
  onHome,
  onMap,
  onPaper,
  fullscreen,
  onToggleFullscreen,
}: ShowroomHeaderProps) {
  const [open, setOpen] = useState(false);

  return (
    <header
      className={`pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-3 px-4 py-3.5 @3xl:gap-6 @3xl:px-8 @3xl:py-5 [&_button]:pointer-events-auto ${onPaper ? "text-ink" : "text-paper"}`}
    >
      <div className="min-w-0">
        <button type="button" onClick={onHome} className="block text-left text-xs leading-5 tracking-[0.16em] @3xl:text-sm @3xl:tracking-[0.24em]">
          {wordmark}
        </button>
        {notice ? (
          <p className={`mt-0.5 text-[11px] leading-4 ${onPaper ? "text-muted" : "text-paper/80"}`}>{notice}</p>
        ) : null}
      </div>
      <nav aria-label="Showroom" className="ml-auto hidden items-center gap-5 text-sm whitespace-nowrap @3xl:flex @5xl:gap-7">
        {items.map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={item.onSelect}
            aria-current={item.current ? "true" : undefined}
            className={`border-b py-1 transition-colors ${item.current ? "border-current" : "border-transparent hover:border-current/50"}`}
          >
            {item.label}
          </button>
        ))}
      </nav>
      <div className="flex shrink-0 items-center gap-1 @3xl:gap-2">
        {onMap ? (
          <button type="button" onClick={onMap} aria-label="Map" className="flex size-10 items-center justify-center">
            <MapIcon size={18} />
          </button>
        ) : null}
        <button
          type="button"
          onClick={onToggleFullscreen}
          aria-label={fullscreen ? "Exit fullscreen" : "Fullscreen"}
          className="flex size-10 items-center justify-center"
        >
          {fullscreen ? <Shrink size={18} /> : <Expand size={18} />}
        </button>
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-label={open ? "Close menu" : "Open menu"}
          aria-expanded={open}
          className="flex size-10 items-center justify-center @3xl:hidden"
        >
          {open ? <X size={22} /> : <Menu size={22} />}
        </button>
      </div>
      <AnimatePresence>
        {open ? (
          <motion.nav
            aria-label="Showroom menu"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="absolute top-full right-4 grid min-w-52 rounded-sm bg-paper py-2 text-ink shadow-xl @3xl:hidden"
          >
            {items.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => {
                  setOpen(false);
                  item.onSelect();
                }}
                className="px-5 py-3 text-left"
              >
                {item.label}
              </button>
            ))}
          </motion.nav>
        ) : null}
      </AnimatePresence>
    </header>
  );
}
