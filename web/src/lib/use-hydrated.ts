"use client";

import { useSyncExternalStore } from "react";

const noop = () => () => {};

// false while the server renders and during hydration, true afterwards.
// Use it so data that may already be in the client cache doesn't change the first render.
export function useHydrated() {
  return useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
}
