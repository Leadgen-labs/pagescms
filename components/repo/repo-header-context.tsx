"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";

type RepoHeaderSlots = {
  header: ReactNode | null;
  pageUrl?: string | null;
  ownsActions?: boolean;
};

type RepoHeaderContextValue = {
  slots: RepoHeaderSlots;
  setSlots: (next: Partial<RepoHeaderSlots>) => void;
  clearSlots: () => void;
};

const RepoHeaderContext = createContext<RepoHeaderContextValue | null>(null);

export function RepoHeaderProvider({ children }: { children: ReactNode }) {
  const [slots, setSlotsState] = useState<RepoHeaderSlots>({
    header: null,
  });

  const setSlots = useCallback((next: Partial<RepoHeaderSlots>) => {
    setSlotsState((prev) => {
      const merged = { ...prev, ...next };
      if (prev.header === merged.header && prev.pageUrl === merged.pageUrl && prev.ownsActions === merged.ownsActions) {
        return prev;
      }
      return merged;
    });
  }, []);

  const clearSlots = useCallback(() => {
    setSlotsState({
      header: null,
    });
  }, []);

  const value = useMemo(
    () => ({
      slots,
      setSlots,
      clearSlots,
    }),
    [slots, setSlots, clearSlots],
  );

  return <RepoHeaderContext.Provider value={value}>{children}</RepoHeaderContext.Provider>;
}

export function useRepoHeaderState() {
  const context = useContext(RepoHeaderContext);
  if (!context) {
    throw new Error("useRepoHeaderState must be used within a RepoHeaderProvider");
  }

  return context.slots;
}

export function useRepoHeader(slots: Partial<RepoHeaderSlots>) {
  const context = useContext(RepoHeaderContext);
  if (!context) {
    throw new Error("useRepoHeader must be used within a RepoHeaderProvider");
  }

  const { setSlots, clearSlots } = context;

  useEffect(() => {
    setSlots({
      header: slots.header ?? null,
      pageUrl: slots.pageUrl ?? null,
      ownsActions: slots.ownsActions ?? false,
    });
  }, [slots.header, slots.pageUrl, slots.ownsActions, setSlots]);

  useEffect(() => {
    return () => {
      clearSlots();
    };
  }, [clearSlots]);
}

export function useOptionalRepoHeader(
  slots: Partial<RepoHeaderSlots>,
  { enabled = true }: { enabled?: boolean } = {},
) {
  const context = useContext(RepoHeaderContext);
  const setSlots = context?.setSlots;
  const clearSlots = context?.clearSlots;

  useEffect(() => {
    if (!setSlots || !enabled) return;

    setSlots({
      header: slots.header ?? null,
      pageUrl: slots.pageUrl ?? null,
      ownsActions: slots.ownsActions ?? false,
    });
  }, [enabled, setSlots, slots.header, slots.pageUrl, slots.ownsActions]);

  useEffect(() => {
    if (!clearSlots || !enabled) return;

    return () => {
      clearSlots();
    };
  }, [clearSlots, enabled]);
}
