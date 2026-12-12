import {
  FAIL_CLOSED_RUNTIME_CAPABILITIES,
  isSafeBrowserRuntimeOrigin,
  type AgentRuntimeAdapter,
  type PairTargetRequest,
  type RuntimeCapabilities,
  type RuntimeEvent,
  type RuntimeReplayDescriptor,
} from '@nas/shared-contracts';
import {
  LiveRuntimeMutationError,
  LiveSseAdapter,
  type LiveConnectionPhase,
} from '../../engine/liveSseAdapter';
import type { ChromeHooks, StateAccess } from './types';

export const DEFAULT_RUNTIME_URL = 'http://127.0.0.1:4174';

export interface RuntimeConnectionSliceDeps {
  stateAccess: StateAccess;
  chrome: ChromeHooks;
  fetchImpl?: typeof fetch;
  runtimeHooks: {
    setActiveAdapter: (adapter: AgentRuntimeAdapter) => void;
    restoreDefaultMockAdapter: () => void;
    injectLiveReplayThread: (
      descriptor: RuntimeReplayDescriptor,
      events: readonly RuntimeEvent[],
    ) => string;
  };
}

export function createRuntimeConnectionSlice({
  stateAccess,
  chrome,
  fetchImpl,
  runtimeHooks,
}: RuntimeConnectionSliceDeps) {
  // Auth bearer token stays strictly in this private closure — never serialized into store state or storage.
  let sessionAuthToken: string | null = null;
  let activeLiveAdapter: LiveSseAdapter | null = null;
  let activeConnectAbort: AbortController | null = null;
  let connectionGen = 0;

  function abortInFlightConnection() {
    if (activeConnectAbort) {
      activeConnectAbort.abort();
      activeConnectAbort = null;
    }
  }

  function tearDownLiveAdapter(nextPhase: LiveConnectionPhase = 'demo', errorMsg: string | null = null) {
    connectionGen += 1;
    abortInFlightConnection();
    if (activeLiveAdapter) {
      activeLiveAdapter.dispose();
      activeLiveAdapter = null;
    }
    runtimeHooks.restoreDefaultMockAdapter();
    stateAccess.commit({
      liveEnabled: false,
      runtimePhase: nextPhase,
      hasRuntimeAuthToken: false,
      runtimeCapabilities: { ...FAIL_CLOSED_RUNTIME_CAPABILITIES },
      runtimeError: errorMsg,
      runtimeSubmittingPair: false,
      liveReplayDescriptors: [],
      liveReplayLoadingId: null,
      runtimeMutationConflict: null,
    });
  }

  async function refreshReplaysForGen(myGen: number, adapter: LiveSseAdapter, signal: AbortSignal) {
    if (!adapter.getCapabilities().hasHistoricalReplays) {
      if (myGen === connectionGen && !stateAccess.isDisposed()) {
        stateAccess.commit({ liveReplayDescriptors: [] });
      }
      return;
    }
    try {
      const replays = await adapter.listReplays(signal);
      if (myGen !== connectionGen || stateAccess.isDisposed() || signal.aborted) {
        return;
      }
      stateAccess.commit({ liveReplayDescriptors: replays });
    } catch (err) {
      if (myGen !== connectionGen || stateAccess.isDisposed() || signal.aborted) {
        return;
      }
      const message = err instanceof Error ? err.message : 'Unable to fetch replay list.';
      stateAccess.commit({
        liveReplayDescriptors: [],
        runtimeError: message,
      });
    }
  }

  async function establishConnection(baseUrl: string): Promise<void> {
    const originCheck = isSafeBrowserRuntimeOrigin(baseUrl);
    if (!originCheck.ok) {
      stateAccess.commit({
        runtimePhase: 'error',
        runtimeCapabilities: { ...FAIL_CLOSED_RUNTIME_CAPABILITIES },
        runtimeError: originCheck.reason,
      });
      return;
    }

    const myGen = ++connectionGen;
    abortInFlightConnection();
    const ctrl = new AbortController();
    activeConnectAbort = ctrl;

    if (activeLiveAdapter) {
      activeLiveAdapter.dispose();
      activeLiveAdapter = null;
    }

    const adapter = new LiveSseAdapter({
      baseUrl: originCheck.origin,
      getAuthToken: () => sessionAuthToken,
      fetchImpl,
      onPhaseChange: (phase, errorMessage) => {
        if (myGen !== connectionGen || stateAccess.isDisposed()) return;
        stateAccess.commit({
          runtimePhase: phase,
          ...(errorMessage !== undefined ? { runtimeError: errorMessage } : {}),
        });
      },
      onCapabilitiesChange: (caps: RuntimeCapabilities) => {
        if (myGen !== connectionGen || stateAccess.isDisposed()) return;
        stateAccess.commit({ runtimeCapabilities: caps });
      },
    });
    activeLiveAdapter = adapter;

    stateAccess.commit({
      liveEnabled: true,
      runtimeUrl: originCheck.origin,
      runtimePhase: 'connecting',
      runtimeCapabilities: { ...FAIL_CLOSED_RUNTIME_CAPABILITIES },
      runtimeError: null,
      runtimeMutationConflict: null,
    });

    runtimeHooks.setActiveAdapter(adapter);

    try {
      const caps = await adapter.connect(ctrl.signal);
      if (myGen !== connectionGen || stateAccess.isDisposed() || ctrl.signal.aborted) {
        return;
      }
      const curState = stateAccess.getState();
      stateAccess.commit({
        runtimeCapabilities: caps,
        ...(curState.runtimePhase !== 'error' ? { runtimeError: null } : {}),
      });
      await refreshReplaysForGen(myGen, adapter, ctrl.signal);
    } catch (err) {
      if (myGen !== connectionGen || stateAccess.isDisposed() || ctrl.signal.aborted) {
        return;
      }
      const message =
        err instanceof Error ? err.message : 'Unable to reach runtime backend.';
      stateAccess.commit({
        runtimePhase: 'error',
        runtimeCapabilities: { ...FAIL_CLOSED_RUNTIME_CAPABILITIES },
        runtimeError: message,
        liveReplayDescriptors: [],
      });
    } finally {
      if (activeConnectAbort === ctrl) {
        activeConnectAbort = null;
      }
    }
  }

  async function reconnectExistingOrEstablish(): Promise<void> {
    const state = stateAccess.getState();
    await establishConnection(state.runtimeUrl);
  }

  const actions = {
    toggleRuntimePopover(forceVal?: boolean) {
      const state = stateAccess.getState();
      const nextOpen =
        typeof forceVal === 'boolean' ? forceVal : !state.runtimePopoverOpen;
      if (nextOpen === state.runtimePopoverOpen) return;
      stateAccess.commit({
        runtimePopoverOpen: nextOpen,
        ...(nextOpen
          ? {
              squadDrawerOpen: false,
              desktopHelpOpen: false,
              commandPopoverKind: null,
              commandPopoverOpen: false,
              sheetDetent: 'collapsed' as const,
            }
          : {}),
      });
    },

    closeRuntimePopover() {
      if (!stateAccess.getState().runtimePopoverOpen) return;
      stateAccess.commit({ runtimePopoverOpen: false });
    },

    setLiveEnabled(enabled: boolean) {
      if (!enabled) {
        sessionAuthToken = null;
        tearDownLiveAdapter('demo', null);
        return;
      }
      void establishConnection(stateAccess.getState().runtimeUrl);
    },

    applyRuntimeUrl(rawUrl: string) {
      const trimmed = rawUrl.trim();
      const valid = isSafeBrowserRuntimeOrigin(trimmed);
      if (!valid.ok) {
        stateAccess.commit({ runtimeError: valid.reason });
        return;
      }
      const prev = stateAccess.getState();
      const changed = valid.origin !== prev.runtimeUrl;
      if (changed) {
        sessionAuthToken = null;
      }
      stateAccess.commit({
        runtimeUrl: valid.origin,
        ...(changed ? { hasRuntimeAuthToken: false } : {}),
        runtimeError: null,
      });
      if (prev.liveEnabled && changed) {
        void establishConnection(valid.origin);
      }
    },

    applyRuntimeAuthToken(token: string) {
      const cleaned = token.trim();
      sessionAuthToken = cleaned.length > 0 ? cleaned : null;
      stateAccess.commit({
        hasRuntimeAuthToken: sessionAuthToken !== null,
        runtimeError: null,
      });
      if (stateAccess.getState().liveEnabled) {
        void establishConnection(stateAccess.getState().runtimeUrl);
      }
    },

    async retryRuntimeConnection(): Promise<void> {
      const state = stateAccess.getState();
      if (!state.liveEnabled) {
        await establishConnection(state.runtimeUrl);
        return;
      }
      await establishConnection(state.runtimeUrl);
    },

    async selectRuntimeTarget(targetId: string): Promise<void> {
      const state = stateAccess.getState();
      if (!state.liveEnabled || !activeLiveAdapter) return;
      const myGen = ++connectionGen;
      abortInFlightConnection();
      const ctrl = new AbortController();
      activeConnectAbort = ctrl;

      try {
        activeLiveAdapter.disconnect();
        await activeLiveAdapter.selectTarget(targetId);
        if (myGen !== connectionGen || stateAccess.isDisposed()) return;
        const caps = await activeLiveAdapter.connect(ctrl.signal);
        if (myGen !== connectionGen || stateAccess.isDisposed() || ctrl.signal.aborted) return;
        stateAccess.commit({
          runtimeCapabilities: caps,
          runtimeError: null,
          runtimeMutationConflict: null,
        });
        await refreshReplaysForGen(myGen, activeLiveAdapter, ctrl.signal);
      } catch (err) {
        if (myGen !== connectionGen || stateAccess.isDisposed() || ctrl.signal.aborted) return;
        const message = err instanceof Error ? err.message : 'Unable to switch target.';
        stateAccess.commit({ runtimeError: message });
      } finally {
        if (activeConnectAbort === ctrl) {
          activeConnectAbort = null;
        }
      }
    },

    async removeRuntimeTarget(targetId: string): Promise<void> {
      const state = stateAccess.getState();
      if (!state.liveEnabled || !activeLiveAdapter) return;
      const myGen = ++connectionGen;
      abortInFlightConnection();
      const ctrl = new AbortController();
      activeConnectAbort = ctrl;
      try {
        await activeLiveAdapter.removeTarget(targetId);
        if (myGen !== connectionGen || stateAccess.isDisposed()) return;
        const caps = await activeLiveAdapter.connect(ctrl.signal);
        if (myGen !== connectionGen || stateAccess.isDisposed() || ctrl.signal.aborted) return;
        stateAccess.commit({
          runtimeCapabilities: caps,
          runtimeError: null,
        });
        await refreshReplaysForGen(myGen, activeLiveAdapter, ctrl.signal);
      } catch (err) {
        if (myGen !== connectionGen || stateAccess.isDisposed()) return;
        const message = err instanceof Error ? err.message : 'Unable to remove paired target.';
        stateAccess.commit({ runtimeError: message });
      } finally {
        if (activeConnectAbort === ctrl) {
          activeConnectAbort = null;
        }
      }
    },

    async pairRuntimeTarget(payload: PairTargetRequest): Promise<void> {
      const state = stateAccess.getState();
      if (!state.liveEnabled || !activeLiveAdapter) return;
      const myGen = ++connectionGen;
      abortInFlightConnection();
      const ctrl = new AbortController();
      activeConnectAbort = ctrl;

      stateAccess.commit({ runtimeSubmittingPair: true, runtimeError: null });
      try {
        await activeLiveAdapter.pairTarget({
          pairingUri: payload.pairingUri,
          ...(payload.alias ? { alias: payload.alias } : {}),
        });
        if (myGen !== connectionGen || stateAccess.isDisposed()) return;
        activeLiveAdapter.disconnect();
        const caps = await activeLiveAdapter.connect(ctrl.signal);
        if (myGen !== connectionGen || stateAccess.isDisposed() || ctrl.signal.aborted) return;
        stateAccess.commit({
          runtimeSubmittingPair: false,
          runtimeCapabilities: caps,
          runtimeError: null,
          runtimeMutationConflict: null,
        });
        await refreshReplaysForGen(myGen, activeLiveAdapter, ctrl.signal);
      } catch (err) {
        if (myGen !== connectionGen || stateAccess.isDisposed()) return;
        const message = err instanceof Error ? err.message : 'Unable to pair target host.';
        stateAccess.commit({
          runtimeSubmittingPair: false,
          runtimeError: message,
        });
      } finally {
        if (activeConnectAbort === ctrl) {
          activeConnectAbort = null;
        }
      }
    },

    async loadLiveReplay(replayId: string): Promise<string | null> {
      const state = stateAccess.getState();
      if (!state.liveEnabled || !activeLiveAdapter) return null;
      const myGen = connectionGen;
      stateAccess.commit({ liveReplayLoadingId: replayId, runtimeError: null });
      try {
        const timeline = await activeLiveAdapter.fetchReplayTimeline(replayId);
        if (myGen !== connectionGen || stateAccess.isDisposed()) return null;
        const threadId = runtimeHooks.injectLiveReplayThread(timeline.replay, timeline.events);
        stateAccess.commit({ liveReplayLoadingId: null });
        return threadId;
      } catch (err) {
        if (myGen !== connectionGen || stateAccess.isDisposed()) return null;
        const message =
          err instanceof LiveRuntimeMutationError || err instanceof Error
            ? err.message
            : 'Unable to load replay timeline.';
        stateAccess.commit({ liveReplayLoadingId: null, runtimeError: message });
        chrome.showToast({ kind: 'icon', icon: 'ui_alert' }, message);
        return null;
      }
    },

    clearRuntimeMutationConflict() {
      if (!stateAccess.getState().runtimeMutationConflict) return;
      stateAccess.commit({ runtimeMutationConflict: null });
    },

    async refreshRuntimeStateAfterConflict(): Promise<void> {
      if (!stateAccess.getState().liveEnabled) return;
      await reconnectExistingOrEstablish();
    },
  };

  function disposeLiveConnection() {
    connectionGen += 1;
    sessionAuthToken = null;
    abortInFlightConnection();
    if (activeLiveAdapter) {
      activeLiveAdapter.dispose();
      activeLiveAdapter = null;
    }
  }

  return {
    actions,
    disposeLiveConnection,
  };
}
