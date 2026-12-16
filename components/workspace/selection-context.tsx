"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

export type SelectedRunRow = {
  runId: string;
  clone?: string | null;
  scaleLabel?: string | null;
  batch?: string | null;
  recipe?: Record<string, number | string> | null;
  measured?: number | null;
  censored?: string | null;
  pending?: boolean;
  predAtStart?: number | null;
  loAtStart?: number | null;
  hiAtStart?: number | null;
  unit?: string | null;
  sourceFile?: string | null;
  hash?: string | null;
};

export type SelectedProposalRow = {
  index: number;
  label: string;
  pred: number;
  lo?: number | null;
  hi?: number | null;
  mode: "explore" | "exploit";
  pFeasible?: number | null;
  pImprove?: number | null;
  recipe?: Record<string, number> | null;
};

type WorkspaceSelectionContextValue = {
  inWorkspaceFrame: boolean;
  selectedRunIds: ReadonlySet<string>;
  selectedProposalIndices: ReadonlySet<number>;
  inspectorOpen: boolean;
  setInspectorOpen: (open: boolean) => void;
  runsById: ReadonlyMap<string, SelectedRunRow>;
  proposalsByIndex: ReadonlyMap<number, SelectedProposalRow>;
  toggleRun: (runId: string, additive?: boolean) => void;
  selectRuns: (runIds: readonly string[], additive?: boolean) => void;
  toggleProposal: (index: number, additive?: boolean) => void;
  selectProposals: (indices: readonly number[], additive?: boolean) => void;
  clearSelection: () => void;
  registerRuns: (rows: readonly SelectedRunRow[]) => void;
  registerProposals: (rows: readonly SelectedProposalRow[]) => void;
};

const EMPTY_SET_RUN = new Set<string>();
const EMPTY_SET_PROP = new Set<number>();
const EMPTY_RUNS = new Map<string, SelectedRunRow>();
const EMPTY_PROPS = new Map<number, SelectedProposalRow>();
const NOOP = () => {};

const FALLBACK_CONTEXT: WorkspaceSelectionContextValue = {
  inWorkspaceFrame: false,
  selectedRunIds: EMPTY_SET_RUN,
  selectedProposalIndices: EMPTY_SET_PROP,
  inspectorOpen: false,
  setInspectorOpen: NOOP,
  runsById: EMPTY_RUNS,
  proposalsByIndex: EMPTY_PROPS,
  toggleRun: NOOP,
  selectRuns: NOOP,
  toggleProposal: NOOP,
  selectProposals: NOOP,
  clearSelection: NOOP,
  registerRuns: NOOP,
  registerProposals: NOOP,
};

const WorkspaceSelectionContext = createContext<WorkspaceSelectionContextValue>(FALLBACK_CONTEXT);

/**
 * The shell mounts one provider around the whole campaign frame, so the inspector column and the bottom runs panel
 * share the page's selection. A provider nested inside it (the campaign layout's) passes through.
 */
export function WorkspaceSelectionProvider({ children }: { children: ReactNode }) {
  const outer = useContext(WorkspaceSelectionContext);
  if (outer.inWorkspaceFrame) return <>{children}</>;
  return <SelectionState>{children}</SelectionState>;
}

function SelectionState({ children }: { children: ReactNode }) {
  const [selectedRunIds, setSelectedRunIds] = useState<Set<string>>(() => new Set());
  const [selectedProposalIndices, setSelectedProposalIndices] = useState<Set<number>>(() => new Set());
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [runsById, setRunsById] = useState<Map<string, SelectedRunRow>>(() => new Map());
  const [proposalsByIndex, setProposalsByIndex] = useState<Map<number, SelectedProposalRow>>(() => new Map());

  const toggleRun = useCallback((runId: string, additive = false) => {
    setSelectedRunIds((prev) => {
      const next = additive ? new Set(prev) : new Set<string>();
      if (prev.has(runId) && additive) next.delete(runId);
      else next.add(runId);
      return next;
    });
    if (!additive) setSelectedProposalIndices(new Set());
    setInspectorOpen(true);
  }, []);

  const selectRuns = useCallback((runIds: readonly string[], additive = false) => {
    setSelectedRunIds((prev) => {
      const next = additive ? new Set(prev) : new Set<string>();
      for (const id of runIds) next.add(id);
      return next;
    });
    if (!additive) setSelectedProposalIndices(new Set());
    if (runIds.length > 0) setInspectorOpen(true);
  }, []);

  const toggleProposal = useCallback((index: number, additive = false) => {
    setSelectedProposalIndices((prev) => {
      const next = additive ? new Set(prev) : new Set<number>();
      if (prev.has(index) && additive) next.delete(index);
      else next.add(index);
      return next;
    });
    if (!additive) setSelectedRunIds(new Set());
    setInspectorOpen(true);
  }, []);

  const selectProposals = useCallback((indices: readonly number[], additive = false) => {
    setSelectedProposalIndices((prev) => {
      const next = additive ? new Set(prev) : new Set<number>();
      for (const i of indices) next.add(i);
      return next;
    });
    if (!additive) setSelectedRunIds(new Set());
    if (indices.length > 0) setInspectorOpen(true);
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedRunIds(new Set());
    setSelectedProposalIndices(new Set());
  }, []);

  const registerRuns = useCallback((rows: readonly SelectedRunRow[]) => {
    setRunsById((prev) => {
      let changed = false;
      const next = new Map(prev);
      for (const row of rows) {
        const cur = next.get(row.runId);
        if (
          !cur ||
          cur.measured !== row.measured ||
          cur.pending !== row.pending ||
          cur.predAtStart !== row.predAtStart ||
          cur.loAtStart !== row.loAtStart ||
          cur.hiAtStart !== row.hiAtStart ||
          cur.sourceFile !== row.sourceFile ||
          cur.clone !== row.clone ||
          cur.scaleLabel !== row.scaleLabel ||
          cur.hash !== row.hash
        ) {
          next.set(row.runId, { ...cur, ...row });
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, []);

  const registerProposals = useCallback((rows: readonly SelectedProposalRow[]) => {
    setProposalsByIndex((prev) => {
      let changed = rows.length !== prev.size;
      const next = new Map<number, SelectedProposalRow>();
      for (const row of rows) {
        next.set(row.index, row);
        const cur = prev.get(row.index);
        if (
          !cur ||
          cur.pred !== row.pred ||
          cur.lo !== row.lo ||
          cur.hi !== row.hi ||
          cur.pFeasible !== row.pFeasible ||
          cur.mode !== row.mode ||
          cur.label !== row.label
        ) {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, []);

  const value = useMemo<WorkspaceSelectionContextValue>(
    () => ({
      inWorkspaceFrame: true,
      selectedRunIds,
      selectedProposalIndices,
      inspectorOpen,
      setInspectorOpen,
      runsById,
      proposalsByIndex,
      toggleRun,
      selectRuns,
      toggleProposal,
      selectProposals,
      clearSelection,
      registerRuns,
      registerProposals,
    }),
    [
      selectedRunIds,
      selectedProposalIndices,
      inspectorOpen,
      runsById,
      proposalsByIndex,
      toggleRun,
      selectRuns,
      toggleProposal,
      selectProposals,
      clearSelection,
      registerRuns,
      registerProposals,
    ],
  );

  return <WorkspaceSelectionContext.Provider value={value}>{children}</WorkspaceSelectionContext.Provider>;
}

export function useWorkspaceSelection(): WorkspaceSelectionContextValue {
  return useContext(WorkspaceSelectionContext);
}
