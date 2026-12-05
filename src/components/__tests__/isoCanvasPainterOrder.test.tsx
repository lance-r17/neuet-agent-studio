import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { createDefaultLoadout, PRESET_LAYOUTS } from '../../engine/catalog';
import { buildStageWorldSnapshot } from '../../engine/choreography';
import { assignAgentsToRooms } from '../../engine/coordination';
import { THEMES } from '../../engine/themes';
import type {
  AgentId,
  AgentLoadout,
  PropInteractionState,
  RoomModuleInstance,
} from '../../engine/types';
import { IsoCanvas } from '../stage/IsoCanvas';

const TEST_PROP_STATE: PropInteractionState = {
  cmdScreenSlide: 0,
  whiteboardSlide: 0,
  coffeeSteaming: false,
  arcadeScreen: 0,
  lampOn: false,
  boxesUnpacked: false,
  plantBloomed: false,
  sofaPillowAlt: false,
  execApprovedSeal: false,
  holoTableMode: 'floating',
  holoProjectorMode: 0,
};

function makeLoadouts(): Record<AgentId, AgentLoadout> {
  return {
    ara: createDefaultLoadout('ara'),
    miro: createDefaultLoadout('miro'),
    remi: createDefaultLoadout('remi'),
    ace: createDefaultLoadout('ace'),
    zoe: createDefaultLoadout('zoe'),
    kai: createDefaultLoadout('kai'),
    luna: createDefaultLoadout('luna'),
    leo: { ...createDefaultLoadout('leo'), role: 'auditor' },
    nia: createDefaultLoadout('nia'),
    finn: createDefaultLoadout('finn'),
  };
}

describe('IsoCanvas Painter Order, Carrier Mount & Targeted Prop Overrides (C3/C4)', () => {
  it('sorts EphemeralHoloRigSvg inside #depthSortedLayer between far and near items and breaks equal-depth ties stably', () => {
    const rooms: RoomModuleInstance[] = PRESET_LAYOUTS.lshape.map((r) => ({ ...r }));
    const activeAgentIds: AgentId[] = ['ara', 'zoe', 'kai'];
    const loadouts = makeLoadouts();
    const agents = assignAgentsToRooms(rooms, activeAgentIds, {}, false, { current: 1 });
    // Put Ara strictly behind rig depth (u+v = 3.0), Zoe at exact tie depth (u+v = 5.5), Kai in front (u+v = 8.0)
    agents.ara.pose = 'stand_tablet';
    agents.ara.u = 1.5;
    agents.ara.v = 1.5;
    agents.zoe.pose = 'stand_tablet';
    agents.zoe.u = 2.75;
    agents.zoe.v = 2.75;
    agents.kai.pose = 'stand_tablet';
    agents.kai.u = 4.0;
    agents.kai.v = 4.0;

    const displayedStage = buildStageWorldSnapshot({
      rooms,
      activeAgentIds,
      agentLoadouts: loadouts,
      agents,
      propState: TEST_PROP_STATE,
      archivedOutputCount: 0,
      activeDossierRelay: null,
      carriedByAgent: {
        ara: {
          kind: 'dossier_relay',
          carrierKind: 'design_kit',
          carrierPhase: 'carry',
        },
        kai: {
          kind: 'output_case',
          outputNumber: 42,
          carrierKind: 'audit_verdict',
          carrierPhase: 'seal',
          verdict: 'REVISE',
        },
      },
      ephemeralProps: [
        {
          id: 'rig_b_tie',
          kind: 'fold_diff_rig',
          u: 2.75,
          v: 2.75,
          roomKey: '0_0',
          participantAgentIds: ['zoe'],
          footprint: { minU: 2.35, maxU: 3.15, minV: 2.35, maxV: 3.15 },
          approaches: [{ agentId: 'zoe', uv: { u: 2.25, v: 2.75 } }],
          phase: 'active',
          phaseProgress: 0.5,
        },
        {
          id: 'rig_a_tie',
          kind: 'audit_spec_grid',
          u: 2.75,
          v: 2.75,
          roomKey: '0_0',
          participantAgentIds: ['kai'],
          footprint: { minU: 2.35, maxU: 3.15, minV: 2.35, maxV: 3.15 },
          approaches: [{ agentId: 'kai', uv: { u: 3.25, v: 2.75 } }],
          phase: 'active',
          phaseProgress: 0.5,
          verdict: 'PASS',
        },
      ],
      propPresentationOverrides: [
        {
          roomKey: '1_0',
          placementKey: '1_0_board',
          whiteboardSlide: 2,
        },
      ],
      agentPresentation: {
        zoe: {
          silhouette: 'feminine',
          localYOffsetPx: -1,
          strideMultiplier: 1.04,
          envelope: 0.85,
        },
      },
      camera: { camX: 0, camY: 18, camZoom: 0.9 },
    });

    const html = renderToStaticMarkup(
      <IsoCanvas
        rooms={rooms}
        activeAgentIds={activeAgentIds}
        agents={agents}
        agentLoadouts={loadouts}
        T={THEMES.daylight}
        propState={TEST_PROP_STATE}
        selectedAgentId="zoe"
        camX={0}
        camY={18}
        camZoom={0.9}
        spliceMode={false}
        pickerTarget={null}
        walkRipple={null}
        activeDossierRelay={null}
        floatingFx={[]}
        toast={{ icon: { kind: 'icon', icon: 'ui_sparkle' }, text: '', visible: false }}
        labelsMode="selected"
        pendingApprovalGate={null}
        archivedOutputCount={0}
        displayedStage={displayedStage}
        onSetCamera={() => {}}
        onStepZoom={() => {}}
        onSelectAgent={() => {}}
        onFloorClick={() => {}}
        onOpenRoomPicker={() => {}}
        onCloseRoomPicker={() => {}}
        onRemoveRoom={() => {}}
        onPropClick={() => {}}
        onApproveGate={() => {}}
        onRequestGateRevisions={() => {}}
      />,
    );

    const idxDepthLayer = html.indexOf('id="depthSortedLayer"');
    const idxCmdDesk = html.indexOf('data-prop="cmd_desk"');
    const idxAra = html.indexOf('data-agent="ara"');
    const idxRigA = html.indexOf('data-rig-id="rig_a_tie"');
    const idxRigB = html.indexOf('data-rig-id="rig_b_tie"');
    const idxZoe = html.indexOf('data-agent="zoe"');
    const idxKai = html.indexOf('data-agent="kai"');
    const idxHoloTable = html.indexOf('data-prop="holo_table"');

    expect(idxDepthLayer).toBeGreaterThan(-1);
    expect(idxCmdDesk).toBeGreaterThan(idxDepthLayer);
    expect(idxAra).toBeGreaterThan(idxCmdDesk);
    expect(idxRigA).toBeGreaterThan(idxAra);
    expect(idxRigB).toBeGreaterThan(idxRigA);
    expect(idxZoe).toBeGreaterThan(idxRigB);
    expect(idxKai).toBeGreaterThan(idxZoe);
    expect(idxHoloTable).toBeGreaterThan(idxKai);

    // Distinct carrier attributes & PASS/REVISE markers
    expect(html).toContain('data-carrier-kind="design_kit"');
    expect(html).toContain('data-carrier-kind="audit_verdict"');
    expect(html).toContain('data-carrier-verdict="REVISE"');
    expect(html).toContain('data-rig-verdict="PASS"');

    // Targeted whiteboard slide=2 only in room 1,0 while cmd_desk stays slide=0
    expect(html).toContain('data-prop="whiteboard" data-room="1,0" data-sub="board" data-prop-slide="2"');
    expect(html).toContain('data-prop="cmd_desk" data-room="0,0" data-sub="cmd" data-screen-mode="orchestrator_dag" data-side-dock="memory_tube" data-prop-slide="0"');
  });
});
