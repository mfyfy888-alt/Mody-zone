import type { MapId } from '../maps/types.ts';

export type PuzzleKind =
  | 'code'
  | 'sequence'
  | 'clock'
  | 'dual_button'
  | 'rhythm'
  | 'books'
  | 'tracks'
  | 'campfire'
  | 'map_pieces';

export interface PuzzleStationDef {
  id: string;
  mapId: MapId;
  kind: PuzzleKind;
  titleAr: string;
  promptAr: string;
  hintAr: string;
  x: number;
  y: number;
  z: number;
  /** Optional clue / second station positions (e.g. dual buttons, note clues, map pieces) */
  secondaryPoints?: Array<{ id: string; x: number; y: number; z: number; labelAr: string }>;
  options?: string[];
  grantsKey: boolean;
}

export interface PuzzlePublicState {
  id: string;
  kind: PuzzleKind;
  titleAr: string;
  promptAr: string;
  hintAr: string;
  x: number;
  y: number;
  z: number;
  solved: boolean;
  clueDisplay: string;
  options?: string[];
  progress: number;
  total: number;
  collectedParts: string[];
  secondaryPoints?: Array<{ id: string; x: number; y: number; z: number; labelAr: string; active: boolean }>;
}

export interface PuzzleServerState {
  def: PuzzleStationDef;
  solved: boolean;
  answer: string;
  clueDisplay: string;
  collectedParts: Set<string>;
  partPressTimes: Record<string, number>;
}
