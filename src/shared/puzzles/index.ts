import type { MapId } from '../maps/types.ts';
import { initForestPuzzles } from './forestPuzzles.ts';
import { initHospitalPuzzles } from './hospitalPuzzles.ts';
import { initHousePuzzles } from './housePuzzles.ts';
import { initSchoolPuzzles } from './schoolPuzzles.ts';
import type { PuzzlePublicState, PuzzleServerState } from './types.ts';

export const DUAL_BUTTON_HOLD_MS = 25_000;

export function createPuzzlesForMap(mapId: MapId): PuzzleServerState[] {
  switch (mapId) {
    case 'hospital':
      return initHospitalPuzzles();
    case 'school':
      return initSchoolPuzzles();
    case 'forest':
      return initForestPuzzles();
    case 'house':
    default:
      return initHousePuzzles();
  }
}

export function toPuzzlePublicState(p: PuzzleServerState, now = Date.now()): PuzzlePublicState {
  const sec = p.def.secondaryPoints?.map((pt) => {
    const active =
      p.def.kind === 'dual_button'
        ? now - (p.partPressTimes[pt.id] ?? 0) < DUAL_BUTTON_HOLD_MS
        : p.collectedParts.has(pt.id);
    return { ...pt, active };
  });

  const progress =
    p.def.kind === 'dual_button'
      ? (sec?.filter((s) => s.active).length ?? 0)
      : p.collectedParts.size;

  const total = p.def.secondaryPoints?.length ?? 1;

  return {
    id: p.def.id,
    kind: p.def.kind,
    titleAr: p.def.titleAr,
    promptAr: p.def.promptAr,
    hintAr: p.def.hintAr,
    x: p.def.x,
    y: p.def.y,
    z: p.def.z,
    solved: p.solved,
    clueDisplay: p.clueDisplay,
    options: p.def.options,
    progress: p.solved ? total : progress,
    total,
    collectedParts: Array.from(p.collectedParts),
    secondaryPoints: sec,
  };
}

export function validatePuzzleSubmission(
  p: PuzzleServerState,
  rawAnswer: string,
): boolean {
  if (p.solved) return false;
  const clean = rawAnswer.trim().replace(/\s+/g, '');
  const expected = p.answer.trim().replace(/\s+/g, '');
  return clean === expected;
}

export type {
  PuzzleKind,
  PuzzlePublicState,
  PuzzleServerState,
  PuzzleStationDef,
} from './types.ts';
