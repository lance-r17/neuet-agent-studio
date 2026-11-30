import type { AgentId, CharacterOutfitPalette, ThemePalette } from './types';

export const SKIN_MAP: Record<AgentId, string> = {
  ara: '#fbd3b6',
  miro: '#c99372',
  remi: '#fad2b8',
  ace: '#b57c5c',
  zoe: '#fce0cb',
  kai: '#f0c4a5',
  luna: '#fae2cc',
  leo: '#eab999',
  nia: '#9c6648',
  finn: '#f7cfb3',
};

export const SKIN_SHADE_MAP: Record<AgentId, string> = {
  ara: '#e6b493',
  miro: '#ad7757',
  remi: '#e3b296',
  ace: '#966144',
  zoe: '#e5bea2',
  kai: '#d4a382',
  luna: '#e3c0a3',
  leo: '#cc9876',
  nia: '#7d4d34',
  finn: '#deb090',
};

export interface ResolvedCharacterAppearance {
  style: CharacterOutfitPalette;
  skin: string;
  skinShade: string;
  armCol: string;
  armColS: string;
}

export function resolveCharacterAppearance(
  T: ThemePalette,
  charId: AgentId,
): ResolvedCharacterAppearance {
  const style = T[charId] || T.ara;
  const skin = SKIN_MAP[charId] || '#fbd3b6';
  const skinShade = SKIN_SHADE_MAP[charId] || '#e6b493';
  const armCol = style.sleeve || style.top;
  const armColS = style.sleeve ? style.inner : style.topS;
  return { style, skin, skinShade, armCol, armColS };
}
