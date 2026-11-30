import React, { createContext, useContext, useEffect, useRef, useSyncExternalStore } from 'react';
import {
  createWorkspaceStore,
  type WorkspaceActions,
  type WorkspaceState,
  type WorkspaceStore,
  type WorkspaceStoreOptions,
} from './createWorkspaceStore';

export type { WorkspaceActions, WorkspaceState, WorkspaceStore, WorkspaceStoreOptions };
export { createWorkspaceStore };

const WorkspaceStoreContext = createContext<WorkspaceStore | null>(null);

export const WorkspaceProvider: React.FC<{
  store?: WorkspaceStore;
  options?: WorkspaceStoreOptions;
  children: React.ReactNode;
}> = ({ store: externalStore, options, children }) => {
  const internalStoreRef = useRef<WorkspaceStore | null>(null);
  if (!externalStore && !internalStoreRef.current) {
    internalStoreRef.current = createWorkspaceStore({ autoAnimate: true, ...options });
  }
  const activeStore = externalStore ?? internalStoreRef.current!;

  useEffect(() => {
    const ownedStore = internalStoreRef.current;
    return () => {
      if (!externalStore && ownedStore) {
        ownedStore.dispose();
        internalStoreRef.current = null;
      }
    };
  }, [externalStore]);

  return (
    <WorkspaceStoreContext.Provider value={activeStore}>{children}</WorkspaceStoreContext.Provider>
  );
};

export function useWorkspaceStore(): WorkspaceStore {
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
