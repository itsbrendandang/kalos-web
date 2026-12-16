"use client";

import { useCallback, useSyncExternalStore } from "react";

/*
 * Layout preferences (which panels are open, how wide they are), remembered
 * in localStorage under "kalos.shell.*". A tiny external store, so every
 * reader of a key updates together and the server render uses the default.
 */
const listeners = new Set<() => void>();

function subscribe(fn: () => void) {
  listeners.add(fn);
  window.addEventListener("storage", fn);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", fn);
  };
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(`kalos.shell.${key}`);
  } catch {
    return null;
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(`kalos.shell.${key}`, value);
  } catch {
    /* private mode: the choice lasts for this page only */
  }
  listeners.forEach((fn) => fn());
}

export function useBoolPref(key: string, fallback: boolean): [boolean, (next: boolean) => void] {
  const raw = useSyncExternalStore(subscribe, () => read(key), () => null);
  const value = raw == null ? fallback : raw === "1";
  const set = useCallback((next: boolean) => write(key, next ? "1" : "0"), [key]);
  return [value, set];
}

export function useNumberPref(key: string, fallback: number, min: number, max: number): [number, (next: number) => void] {
  const raw = useSyncExternalStore(subscribe, () => read(key), () => null);
  const parsed = raw == null ? NaN : Number(raw);
  const value = Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
  const set = useCallback((next: number) => write(key, String(Math.round(Math.min(max, Math.max(min, next))))), [key, min, max]);
  return [value, set];
}

export function useStringPref<T extends string>(key: string, fallback: T, allowed: readonly T[]): [T, (next: T) => void] {
  const raw = useSyncExternalStore(subscribe, () => read(key), () => null);
  const value = raw != null && (allowed as readonly string[]).includes(raw) ? (raw as T) : fallback;
  const set = useCallback((next: T) => write(key, next), [key]);
  return [value, set];
}

/** True when the viewport matches; false on the server and where matchMedia is missing. */
export function matches(query: string): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(query).matches;
}
