import { createRef } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PRESET_LAYOUTS } from '../../engine/catalog';
import { assignAgentsToRooms } from '../../engine/coordination';
import { getRoomsCenterUV } from '../../engine/isometric';
import type { AgentId, StageConversationCallout, StageQaProbe } from '../../engine/types';
import {
  estimateCalloutDimensions,
  placeConversationCallouts,
  placeStageCaption,
  resolveSafeOverlayBounds,
  StageConversationOverlay,
} from '../stage/StageConversationOverlay';

describe('StageConversationOverlay & One-Way Hard Rule 11 Placement', () => {
  it('computes safe overlay bounds across desktop, cramped, mobile & WKWebView detents and sizes moods accurately', () => {
    const desktopBounds = resolveSafeOverlayBounds({
      stageWidth: 1440,
      stageHeight: 900,
      viewportMode: 'desktop',
      inspectorOpen: true,
    });
    expect(desktopBounds.left).toBe(14);
    expect(desktopBounds.right).toBeLessThan(1440 - 300);

    const mobileFullBounds = resolveSafeOverlayBounds({
      stageWidth: 390,
      stageHeight: 736,
      viewportMode: 'mobile',
      sheetDetent: 'full',
    });
    expect(mobileFullBounds.bottom).toBeLessThan(260);

    const focusDim = estimateCalloutDimensions('Syncing', 'desktop', 'focus');
    const approvedDim = estimateCalloutDimensions('Syncing verified output now', 'mobile', 'approved');
    expect(focusDim.height).toBeGreaterThanOrEqual(36);
    expect(approvedDim.width).toBeLessThanOrEqual(184);
  });

  it('places callouts around chrome & gateBox one-way and suppresses constrained or >220px displaced callouts', () => {
    const calloutA: StageConversationCallout = {
      id: 'c_a',
      cueId: 'cue_1',
      speakerId: 'zoe',
      listenerId: 'kai',
      mode: 'co_room',
      mood: 'question',
      text: 'Checking grid alignment',
      progress: 0.45,
    };
    const calloutB: StageConversationCallout = {
      id: 'c_b',
      cueId: 'cue_1',
      speakerId: 'kai',
      listenerId: 'zoe',
      mode: 'holo_comms',
      mood: 'approved',
      text: 'Grid ready for review',
      progress: 0.55,
    };

    const bounds = { left: 14, top: 56, right: 1080, bottom: 820 };
    const gateObs = { left: 460, top: 200, right: 728, bottom: 404 };

    const placed = placeConversationCallouts({
      anchors: [
        { callout: calloutA, x: 300, y: 310 },
        { callout: calloutB, x: 860, y: 320 },
      ],
      bounds,
      obstacles: [gateObs],
      viewportMode: 'desktop',
    });
    expect(placed).toHaveLength(2);
    for (const p of placed) {
      const overlapsGate =
        p.left < gateObs.right + 6 &&
        p.left + p.width > gateObs.left - 6 &&
        p.top < gateObs.bottom + 6 &&
        p.top + p.height > gateObs.top - 6;
      expect(overlapsGate).toBe(false);
    }

    // Speaker completely enclosed inside gateBox -> suppressed rather than overlapping Gate or teleporting
    const suppressedPlaced = placeConversationCallouts({
      anchors: [{ callout: calloutA, x: 590, y: 300 }],
      bounds,
      obstacles: [{ left: 320, top: 50, right: 860, bottom: 560 }],
      viewportMode: 'desktop',
    });
    expect(suppressedPlaced).toEqual([]);

    const cap = placeStageCaption({
      key: 'cap_1',
      text: 'Zoe -> Kai: Shipping token spec',
      fullLabel: 'Zoe -> Kai: Shipping token spec',
      kind: 'dialogue',
      mode: 'holo_comms',
      bounds,
      obstacles: [gateObs],
      viewportMode: 'desktop',
    });
    expect(cap).not.toBeNull();
    expect(cap!.top).toBeLessThan(gateObs.top);
  });

  it('renders getScreenCTM()-projected RPG callouts at 1x/2x, omits offstage speakers, honors Gate suppression, and consolidates 3x/4x into one HUD Caption', () => {
    const rooms = PRESET_LAYOUTS.quad.map((r) => ({ ...r }));
    const activeIds: AgentId[] = ['ara', 'miro', 'zoe', 'kai'];
    const agents = assignAgentsToRooms(rooms, activeIds, {}, false, { current: 1 });
    const center = getRoomsCenterUV(rooms);
    agents.zoe = { ...agents.zoe, u: 5.5, v: 2.0, z: 0 };
    agents.kai = { ...agents.kai, u: 2.5, v: 7.5, z: 0 };

    const viewportRef = createRef<HTMLDivElement>();
    const camGroupRef = createRef<SVGGElement>();
    (viewportRef as { current: unknown }).current = {
      clientWidth: 1440,
      clientHeight: 900,
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 1440, height: 900, right: 1440, bottom: 900 }),
    };
    (camGroupRef as { current: unknown }).current = {
      getScreenCTM: () => ({ a: 1, b: 0, c: 0, d: 1, e: 700, f: 420 }),
    };

    const callouts: StageConversationCallout[] = [
      {
        id: 'call_zoe',
        cueId: 'cue_comm',
        speakerId: 'zoe',
        listenerId: 'kai',
        mode: 'holo_comms',
        mood: 'focus',
        text: 'Holo handoff active',
        progress: 0.4,
      },
      {
        id: 'call_kai',
        cueId: 'cue_comm',
        speakerId: 'kai',
        listenerId: 'zoe',
        mode: 'co_room',
        mood: 'approved',
        text: 'Confirmed receipt',
        progress: 0.5,
      },
    ];

    for (const sp of [0.5, 1, 2] as const) {
      const htmlCallout = renderToStaticMarkup(
        <StageConversationOverlay
          callouts={callouts}
          agents={agents}
          center={center}
          theme="cyber"
          viewportMode="desktop"
          replaySpeed={sp}
          isReplaying
          camGroupRef={camGroupRef}
          viewportRef={viewportRef}
          camX={0}
          camY={0}
          camZoom={0.9}
        />,
      );
      expect(htmlCallout).toContain('data-testid="stage-conversation-callout-call_zoe"');
      expect(htmlCallout).toContain('data-testid="stage-conversation-callout-call_kai"');
      expect(htmlCallout).not.toContain('data-testid="stage-conversation-caption"');
    }

    // Offstage speaker omission (shift e far right off 1440px stage)
    (camGroupRef as { current: unknown }).current = {
      getScreenCTM: () => ({ a: 1, b: 0, c: 0, d: 1, e: 2600, f: 420 }),
    };
    const offstageHtml = renderToStaticMarkup(
      <StageConversationOverlay
        callouts={callouts}
        agents={agents}
        center={center}
        theme="cyber"
        viewportMode="desktop"
        camGroupRef={camGroupRef}
        viewportRef={viewportRef}
        camX={0}
        camY={0}
        camZoom={0.9}
      />,
    );
    expect(offstageHtml).not.toContain('stage-conversation-callout-');

    // Gate immediately suppresses zoe's callout
    (camGroupRef as { current: unknown }).current = {
      getScreenCTM: () => ({ a: 1, b: 0, c: 0, d: 1, e: 700, f: 420 }),
    };
    const suppressedHtml = renderToStaticMarkup(
      <StageConversationOverlay
        callouts={callouts}
        agents={agents}
        center={center}
        theme="daylight"
        viewportMode="desktop"
        suppressedAgentId="zoe"
        gateBox={{ left: 320, top: 180, width: 268 }}
        hasActiveGate
        camGroupRef={camGroupRef}
        viewportRef={viewportRef}
        camX={0}
        camY={0}
        camZoom={0.9}
      />,
    );
    expect(suppressedHtml).not.toContain('stage-conversation-callout-call_zoe');

    // Replay 3x/4x consolidates callouts into ONE compact HUD Caption
    for (const fastSpeed of [3, 4] as const) {
      const htmlFast = renderToStaticMarkup(
        <StageConversationOverlay
          callouts={callouts}
          agents={agents}
          center={center}
          theme="watercolor"
          viewportMode="desktop"
          replaySpeed={fastSpeed}
          isReplaying
          camGroupRef={camGroupRef}
          viewportRef={viewportRef}
          camX={0}
          camY={0}
          camZoom={0.9}
        />,
      );
      expect(htmlFast).toContain('data-testid="stage-conversation-caption"');
      expect(htmlFast).toContain('Kai -&gt; Zoe: Confirmed receipt (+1)');
      expect(htmlFast).not.toContain('stage-conversation-callout-');
    }

    // Mobile narrow QA verdict caption without active dialogue or Gate
    (viewportRef as { current: unknown }).current = {
      clientWidth: 390,
      clientHeight: 736,
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 390, height: 736, right: 390, bottom: 736 }),
    };
    const qaProbes: StageQaProbe[] = [
      {
        id: 'probe_mob',
        auditorId: 'leo',
        targetId: 'kai',
        verdict: 'REVISE',
        orbUV: { u: 2.5, v: 7.0 },
        orbZ: 42,
        targetUV: { u: 2.5, v: 7.5 },
        targetZ: 28,
        progress: 0.7,
      },
    ];
    const mobileQaHtml = renderToStaticMarkup(
      <StageConversationOverlay
        callouts={[]}
        qaProbes={qaProbes}
        agents={agents}
        center={center}
        theme="cyber"
        viewportMode="mobile"
        camGroupRef={camGroupRef}
        viewportRef={viewportRef}
        camX={0}
        camY={0}
        camZoom={0.85}
      />,
    );
    expect(mobileQaHtml).toContain('data-testid="stage-conversation-caption"');
    expect(mobileQaHtml).toContain('data-caption-kind="qa-verdict"');
    expect(mobileQaHtml).toContain('data-verdict="REVISE"');
    expect(mobileQaHtml).toContain('QA REVISE');
  });
});
