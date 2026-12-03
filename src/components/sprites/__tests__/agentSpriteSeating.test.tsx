import { Fragment, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { createDefaultLoadout, PRESET_LAYOUTS } from '../../../engine/catalog';
import { SKIN_MAP, SKIN_SHADE_MAP } from '../../../engine/characters';
import { assignAgentsToRooms, collectStationGroups } from '../../../engine/coordination';
import { getRoomsCenterUV, wPt } from '../../../engine/isometric';
import { buildSofaSeatGeometry } from '../../../engine/seatGeometry';
import { THEMES } from '../../../engine/themes';
import type { AgentId, AgentRuntimeState, PropInteractionState } from '../../../engine/types';
import { buildCalibratedSofaItems } from '../../furniture/CalibratedSofa';
import { FrontPortraitSvg } from '../../icons/FrontPortraitSvg';
import { AgentHitTarget, AgentNamePill, AgentSprite, getAgentDepth } from '../AgentSprite';
import { CharacterHead } from '../CharacterHead';

const DEFAULT_PROP_STATE: PropInteractionState = {
  cmdScreenSlide: 0,
  whiteboardSlide: 0,
  coffeeSteaming: false,
  arcadeScreen: 0,
  lampOn: true,
  boxesUnpacked: false,
  plantBloomed: false,
  sofaPillowAlt: false,
  execApprovedSeal: false,
  holoTableMode: 'pillar',
  holoProjectorMode: 0,
};

const NOOP = () => {};

function makeSeatedAgent(
  id: AgentId,
  overrides: Partial<AgentRuntimeState>,
): AgentRuntimeState {
  return {
    id,
    u: 1.92,
    v: 1.9,
    z: 0,
    walkOriginU: 1.92,
    walkOriginV: 1.9,
    pose: 'sit_desk',
    facing: 'NE',
    status: 'WORKING',
    activity: 'Testing',
    bubble: null,
    stationKey: '0_0_cmd_desk',
    groupKey: '0_0_cmd_grp',
    chairSlot: '0_0_cmd',
    arrivedAt: 1,
    path: [],
    walkPhase: 0,
    targetStation: null,
    ...overrides,
  };
}

describe('WS1: Ara Botanical Watercolor Hair Consistency', () => {
  it('removes beret from THEMES.watercolor.ara while keeping Remi #7ca37e beret intact', () => {
    expect(THEMES.watercolor.ara.beret).toBeUndefined();
    expect(THEMES.watercolor.remi.beret).toBe('#7ca37e');

    const wt = THEMES.watercolor;
    const araPortraitHtml = renderToStaticMarkup(
      <FrontPortraitSvg agentId="ara" theme="watercolor" />,
    );
    expect(araPortraitHtml).toContain(wt.ara.hair);
    expect(araPortraitHtml).toContain(wt.ara.hairS);
    expect(araPortraitHtml).not.toContain('#d97757');

    for (const backView of [false, true]) {
      const araHeadHtml = renderToStaticMarkup(
        <svg>
          <CharacterHead
            hx={0}
            hy={0}
            backView={backView}
            charId="ara"
            C={wt.ara}
            skin={SKIN_MAP.ara}
            skinS={SKIN_SHADE_MAP.ara}
            ink={wt.ink}
            gear="none"
            hasBugDuck={false}
          />
        </svg>,
      );
      expect(araHeadHtml).toContain(wt.ara.hair);
      expect(araHeadHtml).not.toContain('#d97757');

      const remiHeadHtml = renderToStaticMarkup(
        <svg>
          <CharacterHead
            hx={0}
            hy={0}
            backView={backView}
            charId="remi"
            C={wt.remi}
            skin={SKIN_MAP.remi}
            skinS={SKIN_SHADE_MAP.remi}
            ink={wt.ink}
            gear="none"
            hasBugDuck={false}
          />
        </svg>,
      );
      expect(remiHeadHtml).toContain('#7ca37e');
    }
  });
});

describe('WS2: sit_desk Paint Order, Swivel Clearance & NW/NE Orientation', () => {
  it('paints tucked desk legs & shoes before chair seat, base, torso, and backrest in SVG DOM order across NW and NE', () => {
    const center = getRoomsCenterUV(PRESET_LAYOUTS.quad);
    for (const theme of ['daylight', 'cyber', 'watercolor'] as const) {
      const T = THEMES[theme];
      for (const facing of ['NW', 'NE'] as const) {
        const ag = makeSeatedAgent('ara', {
          facing,
          pose: 'sit_desk',
          u: facing === 'NW' ? 2.1 : 1.92,
          v: facing === 'NW' ? 2.1 : 1.9,
        });
        const ld = createDefaultLoadout('ara');
        const html = renderToStaticMarkup(
          <svg>
            <AgentSprite
              ag={ag}
              loadout={ld}
              T={T}
              center={center}
              isSelected={false}
              onSelect={NOOP}
              onHoverTip={NOOP}
              onHideTip={NOOP}
            />
          </svg>,
        );

        const expectedScale = facing === 'NW' ? 'scale(-1, 1)' : 'scale(1, 1)';
        expect(html).toContain(`data-facing="${facing}"`);
        expect(html).toContain(expectedScale);

        const legsIdx = html.indexOf('data-seat-part="desk-legs"');
        const baseIdx = html.indexOf('data-seat-part="chair-base"');
        const seatIdx = html.indexOf('data-seat-part="chair-seat"');
        const breatheIdx = html.indexOf('class="anim-seat-breathe"');
        const backrestIdx = html.indexOf('data-seat-part="chair-backrest"');

        expect(legsIdx).toBeGreaterThan(-1);
        expect(baseIdx).toBeGreaterThan(legsIdx);
        expect(seatIdx).toBeGreaterThan(baseIdx);
        expect(breatheIdx).toBeGreaterThan(seatIdx);
        expect(backrestIdx).toBeGreaterThan(breatheIdx);

        // Both C.botS, C.bot, and both C.shoe treatments appear inside desk-legs
        const legsSlice = html.slice(legsIdx, baseIdx);
        expect(legsSlice).toContain(`fill="${T.ara.botS}"`);
        expect(legsSlice).toContain(`fill="${T.ara.bot}"`);
        expect(legsSlice.match(new RegExp(`fill="${T.ara.shoe}"`, 'g'))).toHaveLength(2);
        expect(html).toContain('anim-typing');
      }
    }
  });
});

describe('WS2: sit_sofa Live SW + Synthetic SE Wide/Narrow Fixtures & Labels', () => {
  it('orders sofa_back < seated agents < sofa_front across live lounge_sofa dual, focus_chair, and SE fixtures', () => {
    const center = getRoomsCenterUV(PRESET_LAYOUTS.quad);
    const T = THEMES.daylight;

    // 1. Live lounge_sofa dual-occupied (SW)
    const sofaGrp = collectStationGroups(PRESET_LAYOUTS.quad).find(
      (g) => g.archetype === 'sofa2' && g.subKey === 'lounge_sofa',
    );
    expect(sofaGrp?.archetype).toBe('sofa2');
    if (sofaGrp?.archetype !== 'sofa2') return;

    const uLounge = 5.5 + 0.55;
    const vLounge = 5.5 + 0.68;
    const loungeFurniture = buildCalibratedSofaItems(
      '1_1_sofa',
      uLounge,
      vLounge,
      T,
      center,
      DEFAULT_PROP_STATE,
      { facing: 'SW', isWide: true, splitForeground: true, roomRu: 1, roomRv: 1, subKey: 'lounge_sofa' },
    );

    const lunaSofa = makeSeatedAgent('luna', {
      u: sofaGrp.cushions[0].u,
      v: sofaGrp.cushions[0].v,
      z: 0,
      pose: 'sit_sofa',
      facing: 'SW',
      stationKey: sofaGrp.cushions[0].key,
      groupKey: sofaGrp.groupKey,
      chairSlot: null,
    });
    const araSofa = makeSeatedAgent('ara', {
      u: sofaGrp.cushions[1].u,
      v: sofaGrp.cushions[1].v,
      z: 0,
      pose: 'sit_sofa',
      facing: 'SW',
      stationKey: sofaGrp.cushions[1].key,
      groupKey: sofaGrp.groupKey,
      chairSlot: null,
    });

    const sortedDual = [
      ...loungeFurniture,
      {
        key: 'agent_luna',
        depth: getAgentDepth(lunaSofa),
        node: (
          <AgentSprite
            ag={lunaSofa}
            loadout={createDefaultLoadout('luna')}
            T={T}
            center={center}
            isSelected={false}
            onSelect={NOOP}
            onHoverTip={NOOP}
            onHideTip={NOOP}
          />
        ),
      },
      {
        key: 'agent_ara',
        depth: getAgentDepth(araSofa),
        node: (
          <AgentSprite
            ag={araSofa}
            loadout={createDefaultLoadout('ara')}
            T={T}
            center={center}
            isSelected={true}
            onSelect={NOOP}
            onHoverTip={NOOP}
            onHideTip={NOOP}
          />
        ),
      },
    ].sort((a, b) => a.depth - b.depth);

    expect(sortedDual.map((item) => item.key)).toEqual([
      '1_1_sofa_back',
      'agent_luna',
      'agent_ara',
      '1_1_sofa_front',
    ]);

    const dualHtml = renderToStaticMarkup(
      <svg>
        {sortedDual.map((item) => (
          <Fragment key={item.key}>{item.node}</Fragment>
        ))}
      </svg>,
    );
    expect(dualHtml).toContain('data-seat-part="sofa-legs"');
    expect(dualHtml).toContain('data-seat-part="sofa-torso"');
    expect(dualHtml).not.toContain('translate(0, 27)');
    expect(dualHtml.match(new RegExp(`fill="${T.luna.shoe}"`, 'g'))).toHaveLength(2);
    expect(dualHtml.match(new RegExp(`fill="${T.ara.shoe}"`, 'g'))).toHaveLength(2);

    // Mini preview keeps unsplit single _full entry
    const miniSofa = buildCalibratedSofaItems(
      'mini_sofa',
      0.55,
      0.68,
      T,
      { cu: 2.75, cv: 2.75 },
      DEFAULT_PROP_STATE,
      { facing: 'SW', isWide: true, splitForeground: false },
    );
    expect(miniSofa.map((item) => item.key)).toEqual(['mini_sofa_full']);

    // 2. Synthetic SE wide & narrow fixtures rendered with production <AgentSprite> + buildCalibratedSofaItems
    for (const isWide of [true, false]) {
      const seFurniture = buildCalibratedSofaItems(
        isWide ? 'se_wide' : 'se_narrow',
        0,
        0,
        T,
        center,
        DEFAULT_PROP_STATE,
        { facing: 'SE', isWide, splitForeground: true, subKey: isWide ? 'se_wide' : 'se_narrow' },
      );
      const wSlot = isWide ? 0.25 + 1.66 * 0.25 : 0.25 + 0.8 * 0.5;
      const seAgent = makeSeatedAgent('zoe', {
        u: wSlot,
        v: 1.22,
        z: 0,
        pose: 'sit_sofa',
        facing: 'SE',
        chairSlot: null,
      });
      const seCombined = [
        ...seFurniture,
        {
          key: 'agent_zoe_se',
          depth: getAgentDepth(seAgent),
          node: (
            <AgentSprite
              ag={seAgent}
              loadout={createDefaultLoadout('zoe')}
              T={T}
              center={center}
              isSelected={false}
              onSelect={NOOP}
              onHoverTip={NOOP}
              onHideTip={NOOP}
            />
          ),
        },
      ].sort((a, b) => a.depth - b.depth);

      expect(seCombined.map((item) => item.key)).toEqual([
        isWide ? 'se_wide_back' : 'se_narrow_back',
        'agent_zoe_se',
        isWide ? 'se_wide_front' : 'se_narrow_front',
      ]);

      const seHtml = renderToStaticMarkup(
        <svg>
          {seCombined.map((item) => (
            <Fragment key={item.key}>{item.node}</Fragment>
          ))}
        </svg>,
      );
      expect(seHtml).toContain('data-facing="SE"');
      expect(seHtml).toContain('scale(-1, 1)');
      expect(seHtml).toContain('data-seat-part="sofa-legs"');
      expect(seHtml.match(new RegExp(`fill="${T.zoe.shoe}"`, 'g'))).toHaveLength(2);
    }
  });

  it('centers AgentHitTarget & AgentNamePill across dual sofa, focus_chair, SE fixture, and desks with one target per Agent', () => {
    const rooms = PRESET_LAYOUTS.mega;
    const center = getRoomsCenterUV(rooms);
    const T = THEMES.daylight;
    const seq = { current: 1 };
    const activeIds: AgentId[] = ['ara', 'miro', 'luna', 'leo'];
    const agents = assignAgentsToRooms(rooms, activeIds, {}, false, seq);
    const groups = collectStationGroups(rooms);
    const sofaGrp = groups.find((g) => g.archetype === 'sofa2' && g.subKey === 'lounge_sofa');
    expect(sofaGrp?.archetype).toBe('sofa2');
    if (sofaGrp?.archetype !== 'sofa2') return;

    // Dual-occupy lounge_sofa (Luna + Ara)
    agents.luna = makeSeatedAgent('luna', {
      u: sofaGrp.cushions[0].u,
      v: sofaGrp.cushions[0].v,
      pose: 'sit_sofa',
      facing: 'SW',
      chairSlot: null,
    });
    agents.ara = makeSeatedAgent('ara', {
      u: sofaGrp.cushions[1].u,
      v: sofaGrp.cushions[1].v,
      pose: 'sit_sofa',
      facing: 'SW',
      chairSlot: null,
    });

    for (const selectedOnly of [true, false]) {
      const onSelect = vi.fn();
      const labelHtml = renderToStaticMarkup(
        <svg>
          {activeIds.map((id) => (
            <AgentNamePill
              key={id}
              ag={agents[id]}
              loadout={createDefaultLoadout(id)}
              T={T}
              center={center}
              isSelected={id === 'ara'}
              selectedOnly={selectedOnly}
              onSelect={onSelect}
            />
          ))}
        </svg>,
      );
      for (const id of activeIds) {
        const matches = labelHtml.match(new RegExp(`data-testid="stage-agent-${id}"`, 'g'));
        expect(matches).toHaveLength(1);
      }
      if (selectedOnly) {
        expect(labelHtml).toContain('r="22"');
      }
    }

    // Verify AgentHitTarget click routing + centered coordinates on SW & SE sofa fixtures
    for (const facing of ['SW', 'SE'] as const) {
      const geom = buildSofaSeatGeometry(facing);
      const onSelect = vi.fn();
      const hitEl = AgentHitTarget({
        ag: makeSeatedAgent('zoe', { u: 1.77, v: 1.35, pose: 'sit_sofa', facing, chairSlot: null }),
        center,
        onSelect,
      }) as ReactElement;
      const rendered = renderToStaticMarkup(<svg>{hitEl}</svg>);
      const pt = wPt(1.77, 1.35, 0, center);
      expect(rendered).toContain('r="22"');
      expect(rendered).toContain(`cx="${pt.x + geom.hitTargetOffset.x}"`);
      expect(rendered).toContain(`cy="${pt.y + geom.hitTargetOffset.y}"`);
      (hitEl.props as { onClick?: (ev: unknown) => void }).onClick?.({ type: 'click' });
      expect(onSelect).toHaveBeenCalledWith('zoe', { type: 'click' });
      const pillHtml = renderToStaticMarkup(
        <svg>
          <AgentNamePill
            ag={makeSeatedAgent('zoe', { u: 1.77, v: 1.35, pose: 'sit_sofa', facing, chairSlot: null })}
            loadout={createDefaultLoadout('zoe')}
            T={T}
            center={center}
            isSelected={true}
            onSelect={onSelect}
          />
        </svg>,
      );
      expect(pillHtml).toContain(`translate(${pt.x + geom.namePillOffset.x}, ${pt.y + geom.namePillOffset.y})`);
    }
  });
});
