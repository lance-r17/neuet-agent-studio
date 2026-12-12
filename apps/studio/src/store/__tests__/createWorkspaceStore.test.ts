import { describe, expect, it } from 'vitest';
import { parseHarnessParams } from '../../engine/urlHarness';
import { createWorkspaceStore } from '../createWorkspaceStore';

describe('Isolated WorkspaceStore Factory & Deterministic Simulation', () => {
  it('isolates state, camera, theme, and squad mutations across multiple store instances', () => {
    const storeA = createWorkspaceStore({ initialTheme: 'cyber', initialPreset: 'quad' });
    const storeB = createWorkspaceStore({ initialTheme: 'daylight', initialPreset: 'lshape' });

    expect(storeA.getState().theme).toBe('cyber');
    expect(storeB.getState().theme).toBe('daylight');
    expect(storeA.getState().rooms).toHaveLength(4);
    expect(storeB.getState().rooms).toHaveLength(3);

    storeA.actions.switchTheme('watercolor');
    storeA.actions.deployAllTenAgents();
    storeA.actions.setCamera(120, -45, 1.45);

    // storeB remains completely untouched
    expect(storeB.getState().theme).toBe('daylight');
    expect(storeB.getState().activeAgentIds).toEqual(['ara', 'miro', 'remi', 'luna']);
    expect(storeB.getState().camX).toBe(0);
    expect(storeB.getState().camZoom).toBe(1.02);

    storeA.dispose();
    storeB.dispose();
  });

  it('advances A* walking agents deterministically via stepSimulation without requestAnimationFrame', () => {
    let clockMs = 1_000;
    const store = createWorkspaceStore({
      autoAnimate: false,
      now: () => clockMs,
      initialPreset: 'quad',
    });

    // Ara starts seated at Command Desk in (0,0); dispatch Ara to Coffee Cart in (1,1)
    store.actions.selectAgent('ara');
    store.actions.dispatchSelectedAgentTo('coffee');

    const walkingAra = store.getState().agents.ara;
    expect(walkingAra.path.length).toBeGreaterThan(1);
    expect(walkingAra.targetStation?.status).toBe('COFFEE BREAK');
    expect(store.hasActiveSimulation()).toBe(true);

    // Step deterministically in 100ms increments until arrival
    let ticks = 0;
    while (store.hasActiveSimulation() && ticks < 200) {
      clockMs += 100;
      store.stepSimulation(0.1, clockMs);
      ticks++;
    }

    expect(ticks).toBeGreaterThan(2);
    expect(ticks).toBeLessThan(200);
    expect(store.hasActiveSimulation()).toBe(false);

    const arrivedAra = store.getState().agents.ara;
    expect(arrivedAra.path).toHaveLength(0);
    expect(arrivedAra.targetStation).toBeNull();
    expect(arrivedAra.status).toBe('COFFEE BREAK');

    store.dispose();
  });

  it('expires floor-click walk ripples deterministically after 760ms of simulation time', () => {
    let clockMs = 5_000;
    const store = createWorkspaceStore({
      autoAnimate: false,
      now: () => clockMs,
      initialPreset: 'quad',
    });

    store.actions.sendAgentToFloorPoint('ara', 3.1, 3.1);
    expect(store.getState().walkRipple).not.toBeNull();

    // Advance 400ms -> ripple still visible
    clockMs += 400;
    store.stepSimulation(0.2, clockMs);
    expect(store.getState().walkRipple).not.toBeNull();

    // Advance past 760ms -> ripple expires cleanly
    clockMs += 500;
    store.stepSimulation(0.2, clockMs);
    expect(store.getState().walkRipple).toBeNull();

    store.dispose();
  });

  it('enforces Role-locked Slot 1, validateAgentLoadout whitelist guards, Role migration, and harness.slot initialization', () => {
    const mcpStore = createWorkspaceStore({
      autoAnimate: false,
      harness: parseHarnessParams('?agent=zoe&slot=mcp'),
    });
    const protoStore = createWorkspaceStore({
      autoAnimate: false,
      harness: parseHarnessParams('?agent=luna&slot=protocol'),
    });

    try {
      expect(mcpStore.getState().selectedAgentId).toBe('zoe');
      expect(mcpStore.getState().openLoadoutSlot).toBe('mcp');
      expect(protoStore.getState().selectedAgentId).toBe('luna');
      expect(protoStore.getState().openLoadoutSlot).toBe('protocol');

      // Slot 1 ('primary') is a strict no-op on toggleSlotDrawer
      mcpStore.actions.toggleSlotDrawer(null);
      expect(mcpStore.getState().openLoadoutSlot).toBeNull();
      mcpStore.actions.toggleSlotDrawer('primary');
      expect(mcpStore.getState().openLoadoutSlot).toBeNull();

      // Blocked MCP Module on Zoe (creator -> mcp_sandbox) leaves state unchanged & toasts lock reason
      mcpStore.actions.toggleSlotDrawer('mcp');
      const beforeZoeLd = mcpStore.getState().agentLoadouts.zoe;
      mcpStore.actions.equipMcpModule('mcp_sandbox');
      expect(mcpStore.getState().agentLoadouts.zoe).toBe(beforeZoeLd);
      expect(mcpStore.getState().openLoadoutSlot).toBe('mcp');
      expect(mcpStore.getState().toast.icon).toEqual({ kind: 'icon', icon: 'ui_lock' });
      expect(mcpStore.getState().toast.text).toContain('Content-safety isolation');

      // Allowed MCP Module on Zoe (creator -> mcp_search) updates loadout and closes drawer
      mcpStore.actions.equipMcpModule('mcp_search');
      expect(mcpStore.getState().agentLoadouts.zoe.mcp).toBe('mcp_search');
      expect(mcpStore.getState().openLoadoutSlot).toBeNull();

      // Restore mcp_stylus_bridge and switch Zoe creator -> builder (retains dual-spec bridge + handoff)
      mcpStore.actions.equipMcpModule('mcp_stylus_bridge');
      mcpStore.actions.assignRoleToSelected('builder');
      expect(mcpStore.getState().agentLoadouts.zoe).toEqual({
        role: 'builder',
        primary: 'term_dev',
        mcp: 'mcp_stylus_bridge',
        protocol: 'proto_handoff',
      });
      expect(mcpStore.getState().toast.text).toContain('Zoe assigned to Builder');
      expect(mcpStore.getState().toast.text).toContain('Engineering Terminal');

      // Blocked Protocol on Zoe (now builder -> proto_hitl) leaves state unchanged & toasts lock reason
      const beforeBuilderZoe = mcpStore.getState().agentLoadouts.zoe;
      mcpStore.actions.equipProtocol('proto_hitl');
      expect(mcpStore.getState().agentLoadouts.zoe).toBe(beforeBuilderZoe);
      expect(mcpStore.getState().toast.icon).toEqual({ kind: 'icon', icon: 'ui_lock' });
      expect(mcpStore.getState().toast.text).toContain('Reserved for Orchestrator / Creator / Auditor');

      // Allowed Protocol on Zoe (builder -> proto_pair) updates protocol cleanly
      mcpStore.actions.equipProtocol('proto_pair');
      expect(mcpStore.getState().agentLoadouts.zoe.protocol).toBe('proto_pair');

      // Switch Luna creator -> auditor migrates all 3 slots and toasts migrated items
      protoStore.actions.assignRoleToSelected('auditor');
      expect(protoStore.getState().agentLoadouts.luna).toEqual({
        role: 'auditor',
        primary: 'term_probe',
        mcp: 'mcp_redteam',
        protocol: 'proto_pair',
      });
      expect(protoStore.getState().openLoadoutSlot).toBeNull();
      expect(protoStore.getState().toast.text).toContain('Luna assigned to Auditor');
      expect(protoStore.getState().toast.text).toContain('Auto-migrated');
      expect(protoStore.getState().toast.text).toContain('Diagnostic Audit Probe');
      expect(protoStore.getState().toast.text).toContain('Adversarial Optics');
      expect(protoStore.getState().toast.text).toContain('Over-the-Shoulder Scan');

      // Role Codex modal coupling with mobileTab='dex' and closeAllOverlays
      protoStore.actions.setRoleCodexModalOpen(true);
      expect(protoStore.getState().roleCodexModalOpen).toBe(true);
      expect(protoStore.getState().mobileTab).toBe('dex');
      protoStore.actions.closeAllOverlays();
      expect(protoStore.getState().roleCodexModalOpen).toBe(false);
      expect(protoStore.getState().mobileTab).toBe('stage');
    } finally {
      mcpStore.dispose();
      protoStore.dispose();
    }
  });

  it('enforces bridge-room deletion guard, capability fallback hints, Dossier relay stepping, and ?loop=all initialization', () => {
    const lshapeStore = createWorkspaceStore({
      autoAnimate: false,
      initialPreset: 'lshape',
      initialTheme: 'watercolor',
    });
    const allLoopsStore = createWorkspaceStore({
      autoAnimate: false,
      harness: parseHarnessParams('?preset=mega&loop=all&freeze=1'),
    });

    try {
      // 1. Bridge room (0,0) on lshape is protected; leaf (1,0) deletes cleanly
      expect(lshapeStore.getState().rooms).toHaveLength(3);
      lshapeStore.actions.removeRoomAt(0, 0);
      expect(lshapeStore.getState().rooms).toHaveLength(3);
      expect(lshapeStore.getState().toast.icon).toEqual({ kind: 'icon', icon: 'ui_lock' });
      expect(lshapeStore.getState().toast.text).toContain('bridge Room Module');

      // Degraded capability dispatch on compact lshape routes to Command Desk with hint
      lshapeStore.actions.selectAgent('ara');
      lshapeStore.actions.dispatchSelectedAgentTo('arcade');
      expect(lshapeStore.getState().lastCapabilityFallback?.degraded).toBe(true);
      expect(lshapeStore.getState().lastCapabilityFallback?.missingRoomKind).toBe('maker');
      expect(lshapeStore.getState().toast.text).toContain('Arcade & Supply not on Floorplan');

      // Leaf removal (1,0) succeeds 3 -> 2
      lshapeStore.actions.removeRoomAt(1, 0);
      expect(lshapeStore.getState().rooms).toHaveLength(2);

      // 2. Output relay advances 0.55 -> 1 via stepSimulation and increments archivedOutputCount (8 -> 9)
      expect(lshapeStore.getState().archivedOutputCount).toBe(8);
      lshapeStore.actions.triggerDossierRelay({ kind: 'output' });
      expect(lshapeStore.getState().activeDossierRelay?.progress).toBe(0.55);
      for (let i = 0; i < 12; i++) {
        lshapeStore.stepSimulation(0.2);
      }
      expect(lshapeStore.getState().activeDossierRelay).toBeNull();
      expect(lshapeStore.getState().archivedOutputCount).toBe(9);

      // 3. ?loop=all deploys all 10 Agents deterministically and freezes Research Dossier relay at 0.55
      const allSt = allLoopsStore.getState();
      expect(allSt.activeAgentIds).toHaveLength(10);
      expect(allSt.agents.kai.stationKey).toBe('0_0_cmd_desk');
      expect(allSt.agents.zoe.stationKey).toBe('0_1_col_desk1');
      expect(allSt.agents.miro.stationKey).toBe('0_1_col_desk2');
      expect(allSt.agents.ace.stationKey).toBe('0_1_col2_partner');
      expect(allSt.agents.ace.status).toBe('QA SCANNING');
      expect(allSt.agents.leo.stationKey).toBe('0_2_exec_desk');
      expect(allSt.agents.finn.stationKey).toBe('2_0_arcade_solo');
      expect(allSt.agents.nia.stationKey).toBe('1_1_sofa1');
      expect(allSt.activeDossierRelay).toMatchObject({
        kind: 'dossier',
        label: 'Research Dossier',
        fromAgentId: 'remi',
        toAgentId: 'miro',
        progress: 0.55,
      });

      // Under ?freeze=1, stepSimulation leaves frozen relay intact
      allLoopsStore.stepSimulation(0.25);
      expect(allLoopsStore.getState().activeDossierRelay?.progress).toBe(0.55);
    } finally {
      lshapeStore.dispose();
      allLoopsStore.dispose();
    }
  });

  it('wires Step 3 harness scenarios (?scenario=hitl|completed|factory4|factory2 & ?panel=), popover mutual exclusion, and review/approve/revise actions', () => {
    const hitlStore = createWorkspaceStore({
      autoAnimate: false,
      harness: parseHarnessParams('?freeze=1&scenario=hitl&panel=thread'),
    });
    const completedStore = createWorkspaceStore({
      autoAnimate: false,
      harness: parseHarnessParams('?freeze=1&preset=mega&scenario=completed&panel=outputs'),
    });

    try {
      expect(hitlStore.getState().desktopInspectorTab).toBe('thread');
      expect(hitlStore.getState().mobileAgentSubTab).toBe('thread');
      expect(hitlStore.getState().workflowRunStatus).toBe('awaiting_approval');
      expect(hitlStore.getState().pendingApprovalGate).toMatchObject({
        agentId: 'miro',
        gateKind: 'pre_publish',
        qaVerified: true,
      });

      // Mutual exclusion: opening squadDrawer or spliceMode closes commandPopoverKind/Open, and split popovers swap cleanly
      hitlStore.actions.toggleCommandPopover(undefined, 'agent');
      expect(hitlStore.getState().commandPopoverKind).toBe('agent');
      expect(hitlStore.getState().commandPopoverOpen).toBe(true);
      hitlStore.actions.toggleCommandPopover(undefined, 'presets');
      expect(hitlStore.getState().commandPopoverKind).toBe('presets');
      expect(hitlStore.getState().commandPopoverOpen).toBe(true);
      hitlStore.actions.setSquadDrawerOpen(true);
      expect(hitlStore.getState().commandPopoverKind).toBeNull();
      expect(hitlStore.getState().commandPopoverOpen).toBe(false);

      hitlStore.actions.toggleCommandPopover(true, 'agent');
      expect(hitlStore.getState().commandPopoverKind).toBe('agent');
      expect(hitlStore.getState().squadDrawerOpen).toBe(false);
      hitlStore.actions.toggleSpliceMode(true);
      expect(hitlStore.getState().commandPopoverKind).toBeNull();
      expect(hitlStore.getState().commandPopoverOpen).toBe(false);

      // Review Draft switches desktopInspectorTab & mobileAgentSubTab to 'outputs'
      hitlStore.actions.reviewPendingApprovalDraft({ openMobileSheet: true });
      expect(hitlStore.getState().desktopInspectorTab).toBe('outputs');
      expect(hitlStore.getState().mobileAgentSubTab).toBe('outputs');
      expect(hitlStore.getState().mobileTab).toBe('agent');
      expect(hitlStore.getState().sheetDetent).toBe('half');

      // Completed harness scenario starts with OUTPUT #9 archived on Output Outbox (Arcade & Supply)
      expect(completedStore.getState().workflowRunStatus).toBe('completed');
      expect(completedStore.getState().desktopInspectorTab).toBe('outputs');
      expect(completedStore.getState().archivedOutputCount).toBe(9);
      expect(completedStore.getState().archivedOutputs).toHaveLength(2);
      expect(completedStore.getState().archivedOutputs[0]).toMatchObject({
        number: 9,
        destinationLabel: 'Output Outbox (Arcade & Supply)',
        degradedFallback: false,
      });

      // Request revisions on archived OUTPUT #9 re-opens a live workflow targeting Miro
      completedStore.actions.requestOutputRevisions('output_9', 'Add enterprise SSO bullet');
      expect(completedStore.getState().workflowRunStatus).toBe('awaiting_approval');
      expect(completedStore.getState().pendingApprovalGate?.draftMarkdown).toContain(
        'Add enterprise SSO bullet',
      );
    } finally {
      hitlStore.dispose();
      completedStore.dispose();
    }
  });
});
