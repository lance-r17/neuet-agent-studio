import { describe, expect, it } from 'vitest';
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
});
