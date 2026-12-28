import type { PointerEvent } from "react";

/** A finger has no hover, and would leave the last thing it touched highlighted. */
export function hoverHandlers(onHover: (over: boolean) => void) {
  return {
    onPointerEnter: (event: PointerEvent) => {
      if (event.pointerType === "mouse") onHover(true);
    },
    onPointerLeave: (event: PointerEvent) => {
      if (event.pointerType === "mouse") onHover(false);
    },
  };
}
