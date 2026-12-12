import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useSyncExternalStore,
} from 'react';
import type { ThemeId } from '../engine/types';
import { parseHarnessParams } from '../engine/urlHarness';
import {
  createWorkspaceStore,
  selectDisplayedStage,
  type WorkspaceActions,
  type WorkspaceState,
  type WorkspaceStore,
  type WorkspaceStoreOptions,
} from './createWorkspaceStore';
import {
  selectDisplayedActiveAgentIds,
  selectDisplayedArchivedOutputs,
  selectDisplayedLoadouts,
  selectDisplayedPendingApprovalGate,
  selectDisplayedSelectedAgentId,
  selectDisplayedThread,
  selectDisplayedThreadEntries,
  selectHasBackgroundGate,
  selectIsDisplayedViewLocked,
  selectIsViewingAuthoritativeLiveRun,
  selectThreadsForDisplayedSquad,
} from './slices/threadSlice';

export type { WorkspaceActions, WorkspaceState, WorkspaceStore, WorkspaceStoreOptions };
export {
  createWorkspaceStore,
  selectDisplayedActiveAgentIds,
  selectDisplayedArchivedOutputs,
  selectDisplayedLoadouts,
  selectDisplayedPendingApprovalGate,
  selectDisplayedSelectedAgentId,
  selectDisplayedStage,
  selectDisplayedThread,
  selectDisplayedThreadEntries,
  selectHasBackgroundGate,
  selectIsDisplayedViewLocked,
  selectIsViewingAuthoritativeLiveRun,
  selectThreadsForDisplayedSquad,
};

const WorkspaceStoreContext = createContext<WorkspaceStore | null>(null);
const NOOP_UNSUBSCRIBE = () => {};

export const WorkspaceProvider: React.FC<{
  store?: WorkspaceStore;
  options?: WorkspaceStoreOptions;
  children: React.ReactNode;
}> = ({ store: externalStore, options, children }) => {
  const internalStoreRef = useRef<WorkspaceStore | null>(null);
  if (!externalStore && !internalStoreRef.current) {
    const urlHarness =
      typeof window !== 'undefined' && window.location
        ? parseHarnessParams(window.location.search)
        : undefined;
    internalStoreRef.current = createWorkspaceStore({
      autoAnimate: true,
      harness: urlHarness,
      ...options,
    });
  }
  const activeStore = externalStore ?? internalStoreRef.current!;

  const activeInternalRef = useRef(false);

  useEffect(() => {
    if (externalStore) {
      activeInternalRef.current = false;
      return undefined;
    }
    activeInternalRef.current = true;
    const ownedStore = internalStoreRef.current;
    if (ownedStore && ownedStore.getState().liveEnabled) {
      void ownedStore.actions.retryRuntimeConnection();
    }
    return () => {
      activeInternalRef.current = false;
      queueMicrotask(() => {
        if (!activeInternalRef.current && ownedStore) {
          ownedStore.dispose();
          if (internalStoreRef.current === ownedStore) {
            internalStoreRef.current = null;
          }
        }
      });
    };
  }, [externalStore]);

  return (
    <WorkspaceStoreContext.Provider value={activeStore}>{children}</WorkspaceStoreContext.Provider>
  );
};

function useOptionalWorkspaceStore(): WorkspaceStore | null {
  return useContext(WorkspaceStoreContext);
}

export function useOptionalWorkspaceTheme(
  explicitTheme?: ThemeId,
  fallbackTheme: ThemeId = 'daylight',
): ThemeId {
  const store = useOptionalWorkspaceStore();
  const subscribe = useCallback(
    (onStoreChange: () => void) => (store ? store.subscribe(onStoreChange) : NOOP_UNSUBSCRIBE),
    [store],
  );
  const getSnapshot = useCallback(
    (): ThemeId => (store ? store.getState().theme : fallbackTheme),
    [fallbackTheme, store],
  );
  const storeTheme = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return explicitTheme ?? storeTheme;
}

function useWorkspaceStore(): WorkspaceStore {
  const store = useContext(WorkspaceStoreContext);
  if (!store) {
    throw new Error('useWorkspaceStore must be used within a <WorkspaceProvider>');
  }
  return store;
}

export function useWorkspaceSelector<T>(selector: (s: WorkspaceState) => T): T {
  const store = useWorkspaceStore();
  return useSyncExternalStore(
    store.subscribe,
    () => selector(store.getState()),
    () => selector(store.getState()),
  );
}

export function useWorkspaceActions(): WorkspaceActions {
  return useWorkspaceStore().actions;
}
