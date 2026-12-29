import type { PuzzleServerState, PuzzleStationDef } from './types.ts';

export const FOREST_PUZZLE_DEFS: PuzzleStationDef[] = [
  {
    id: 'pz-forest-tracks',
    mapId: 'forest',
    kind: 'tracks',
    titleAr: 'آثار الأقدام',
    promptAr: 'اتبع الآثار واضغط على العلامات بالترتيب',
    hintAr: '3 علامات على الأرض',
    x: 0.0,
    y: 0.5,
    z: -10.5,
    secondaryPoints: [
      { id: 'tr1', x: -3.5, y: 0.4, z: 5.5, labelAr: 'أثر ١' },
      { id: 'tr2', x: -6.5, y: 0.4, z: -2.0, labelAr: 'أثر ٢' },
      { id: 'tr3', x: -2.5, y: 0.4, z: -9.0, labelAr: 'أثر ٣' },
    ],
    grantsKey: true,
  },
  {
    id: 'pz-forest-fire',
    mapId: 'forest',
    kind: 'campfire',
    titleAr: 'نار المخيم',
    promptAr: 'اجمع الحطب والورق والكبريت وولّع النار',
    hintAr: '3 حاجات متوزعة في الغابة',
    x: 0.0,
    y: 0.6,
    z: 0.0,
    secondaryPoints: [
      { id: 'wood', x: 7.2, y: 0.5, z: 4.5, labelAr: 'حطب جاف' },
      { id: 'paper', x: -8.5, y: 0.85, z: -12.0, labelAr: 'ورق إشعال' },
      { id: 'match', x: 11.0, y: 0.5, z: -6.0, labelAr: 'كبريت' },
    ],
    grantsKey: true,
  },
  {
    id: 'pz-forest-map',
    mapId: 'forest',
    kind: 'map_pieces',
    titleAr: 'الخريطة المقطوعة',
    promptAr: 'اجمع الـ 3 حتت من الخريطة المقطوعة',
    hintAr: 'كل حتة بتكشف جزء من الطريق',
    x: -10.0,
    y: 0.9,
    z: -12.0,
    secondaryPoints: [
      { id: 'mp1', x: -12.0, y: 0.5, z: 8.5, labelAr: 'حتة خريطة ١' },
      { id: 'mp2', x: 12.0, y: 0.5, z: 10.0, labelAr: 'حتة خريطة ٢' },
      { id: 'mp3', x: 11.5, y: 0.5, z: -11.5, labelAr: 'حتة خريطة ٣' },
    ],
    grantsKey: true,
  },
];

export function initForestPuzzles(): PuzzleServerState[] {
  return FOREST_PUZZLE_DEFS.map((def) => ({
    def,
    solved: false,
    answer: (def.secondaryPoints ?? []).map((p) => p.id).join('+'),
    clueDisplay: def.hintAr,
    collectedParts: new Set(),
    partPressTimes: {},
  }));
}
