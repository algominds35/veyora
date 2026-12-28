import { useSyncExternalStore } from "react";

let supported: boolean | undefined;

function hasWebgl(): boolean {
  supported ??= Boolean(document.createElement("canvas").getContext("webgl2"));
  return supported;
}

const unchanging = () => () => {};

/** False while the page is being rendered on the server, so pictures are always the first thing sent. */
export function useWebgl(): boolean {
  return useSyncExternalStore(unchanging, hasWebgl, () => false);
}
