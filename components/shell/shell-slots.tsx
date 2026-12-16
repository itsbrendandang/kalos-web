"use client";

import { createContext, useContext, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * Places in the shell a page may fill (the HeaderSlot pattern from
 * agent-test): the middle of the 48px header row and the inspector's
 * Selection tab. Outside the shell (unit tests, print) the content renders
 * where it is written.
 */
export type ShellSlotName = "header" | "inspector";

export const ShellSlotsContext = createContext<Partial<Record<ShellSlotName, HTMLElement | null>> | null>(null);

/** True when the named shell region exists, so a component can pick its compact form. */
export function useInShellSlot(name: ShellSlotName): boolean {
  return Boolean(useContext(ShellSlotsContext)?.[name]);
}

export function ShellSlot({ name, children }: { name: ShellSlotName; children: ReactNode }) {
  const slots = useContext(ShellSlotsContext);
  if (!slots) return <>{children}</>;
  const el = slots[name];
  return el ? createPortal(children, el) : null;
}
