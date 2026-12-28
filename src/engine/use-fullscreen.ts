import { useCallback, useEffect, useState, type RefObject } from "react";

/**
 * Fullscreen for one element. Safari on iPhone cannot make an element fullscreen, so there
 * `filled` asks the caller to cover the page instead.
 */
export function useFullscreen(ref: RefObject<HTMLElement | null>) {
  const [native, setNative] = useState(false);
  const [filled, setFilled] = useState(false);

  useEffect(() => {
    const update = () => setNative(document.fullscreenElement !== null && document.fullscreenElement === ref.current);
    document.addEventListener("fullscreenchange", update);
    return () => document.removeEventListener("fullscreenchange", update);
  }, [ref]);

  useEffect(() => {
    if (!filled) {
      return;
    }
    const { overflow } = document.documentElement.style;
    document.documentElement.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFilled(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.documentElement.style.overflow = overflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [filled]);

  const toggle = useCallback(async () => {
    if (filled) {
      setFilled(false);
      return;
    }
    if (document.fullscreenElement) {
      await document.exitFullscreen();
      return;
    }
    try {
      if (!ref.current?.requestFullscreen) throw new Error("unsupported");
      await ref.current.requestFullscreen();
    } catch {
      setFilled(true);
    }
  }, [filled, ref]);

  return { active: native || filled, filled, toggle };
}
