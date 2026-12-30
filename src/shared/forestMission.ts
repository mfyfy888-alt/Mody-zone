export type ForestMissionStage =
  | 'gate'
  | 'lanterns'
  | 'missing_grave'
  | 'cottage_enter'
  | 'cottage_trap'
  | 'generators'
  | 'escape';

export interface ForestLanternState {
  id: string;
  x: number;
  z: number;
  lit: boolean;
}

export interface ForestCreatureState {
  id: string;
  kind: 'wolf' | 'bellman';
  x: number;
  z: number;
  yaw: number;
  speed: number;
  active: boolean;
  targetX: number;
  targetZ: number;
  patrolWaitUntil: number;
}

export interface ForestPortraitCard {
  index: number; // 0, 1, 2 (correct order is 0 -> 1 -> 2)
  titleAr: string;
  yearLabel: string;
  hintAr: string;
}

export interface ForestMissionState {
  stage: ForestMissionStage;
  objectiveAr: string;
  lanterns: ForestLanternState[];
  graveNotePos: { x: number; y: number; z: number };
  graveNoteRead: boolean;
  missingGraveIndex: number;
  missingGraveNameAr: string;
  missingGraveFound: boolean;
  cottageUnlocked: boolean;
  cottageTrapped: boolean;
  cottageEscaped: boolean;
  cottageBlackout: boolean;
  cottageMonsterSpawned: boolean;
  cottageMonsterSpawnAt: number | null;
  matchesPos: { x: number; y: number; z: number };
  matchesFound: boolean;
  candleLit: boolean;
  portraitsSolved: boolean;
  safeCode: string;
  safeOpened: boolean;
  exitKeyFound: boolean;
  creatures: ForestCreatureState[];
}

export const CEMETERY_HOUSE_DOOR_ID = 'fd-cem-house';

export const CEMETERY_HOUSE_BOUNDS = {
  minX: 5.5,
  maxX: 11.5,
  minZ: -2.2,
  maxZ: 3.2,
  height: 3.6,
  doorX: 5.5,
  doorZ: 0.5,
  windowMinX: 7.4,
  windowMaxX: 9.4,
  windowZ: 3.2,
  windowSillY: 1.05,
  windowTopY: 2.35,
};

export const CEMETERY_HOUSE_PROPS = {
  candle: { x: 8.6, y: 0.84, z: 0.5 },
  portraits: { x: 5.78, y: 1.72, z: -1.1 },
  safe: { x: 10.9, y: 0.78, z: -0.2 },
  windowCode: { x: 8.4, y: 1.68, z: -1.94 },
  rockingChair: { x: 7.2, y: 0, z: 1.85 },
  bed: { x: 10.2, y: 0, z: 1.85 },
  mirror: { x: 7.0, y: 1.65, z: -1.92 },
  wardrobe: { x: 10.72, y: 0, z: -1.45 },
};

export const FOREST_ESCAPE_GATE = {
  x: -10,
  z: -20,
  width: 3.0,
  height: 3.0,
};

export const FOREST_GRAVE_NAMES: string[] = [
  'الشيخ محمود',
  'سعيد الحارس',
  'مريم الصغرى',
  'عباس الكاتب',
  'إبراهيم البواب',
  'زينب القديمة',
  'خليل النجار',
  'فؤاد الطبيب',
  'نادية الخياطة',
  'سالم الصياد',
  'لطفي العطار',
  'بهيجة أم صالح',
  'عوض البناي',
  'حسين المأذون',
  'رجاء الغريبة',
  'كمال الساعاتي',
  'جمال القارئ',
  'توحيدة الخالة',
  'يوسف الدفان',
  'أمينة المفقودة',
];

export const FOREST_PORTRAIT_CARDS: ForestPortraitCard[] = [
  { index: 0, titleAr: 'صورة الجد', yearLabel: '1932', hintAr: 'أول صورة بالأبيض والأسود' },
  { index: 1, titleAr: 'صورة الأب والأم', yearLabel: '1964', hintAr: 'في حوش البيت القديم' },
  { index: 2, titleAr: 'صورة الطفل', yearLabel: '1991', hintAr: 'أحدث صورة قبل الهجر' },
];

export const FOREST_LANTERN_SPOTS: Array<{ x: number; z: number }> = [
  { x: -2.2, z: 10.4 },
  { x: 2.2, z: 10.4 },
  { x: -4.8, z: 9.0 },
  { x: 4.8, z: 9.0 },
  { x: -7.2, z: 6.1 },
  { x: 7.2, z: 6.1 },
  { x: -2.4, z: 6.0 },
  { x: 2.4, z: 6.0 },
  { x: -9.8, z: 6.3 },
  { x: 9.8, z: 6.3 },
];

export const COTTAGE_MATCH_SPOTS: Array<{ x: number; y: number; z: number }> = [
  { x: 10.2, y: 0.72, z: 1.85 }, // on bed corner
  { x: 7.2, y: 0.48, z: 1.85 }, // near rocking chair
  { x: 8.4, y: 1.08, z: 2.85 }, // on south window sill
  { x: 6.2, y: 0.14, z: -1.6 }, // corner near mirror
];

export const FOREST_GENERATOR_SPOTS: Array<{ x: number; z: number; labelAr: string }> = [
  { x: -12.0, z: -9.5, labelAr: 'مولد الكوخ' },
  { x: -15.5, z: -16.5, labelAr: 'مولد ورا الكوخ' },
  { x: 12.5, z: -12.0, labelAr: 'مولد الشمال' },
  { x: -3.5, z: -16.0, labelAr: 'مولد الغابة' },
  { x: 14.5, z: -4.5, labelAr: 'مولد الشرق' },
];

export const FOREST_STAGE_BANNERS_AR: Record<ForestMissionStage, string> = {
  gate: 'افتحوا البوابة — جزئين المفتاح برا السور',
  lanterns: 'ولّعوا الفوانيس — 4 فوانيس بين القبور',
  missing_grave: 'دوّروا على القبر المفقود — اقروا الورقة واطلعوا المفتاح',
  cottage_enter: 'البيت الصغير اتفتح! ادخلوا جوه',
  cottage_trap: 'الباب اتقفل! دوّروا على طريقة تطلعوا',
  generators: 'شغّلوا مولد الكوخ (3 مولدات متفرقة)',
  escape: 'اهربوا! البوابة اللي ورا الكوخ اتفتحت',
};

export function isInsideCemeteryHouse(x: number, z: number, margin = 0.25): boolean {
  return (
    x > CEMETERY_HOUSE_BOUNDS.minX + margin &&
    x < CEMETERY_HOUSE_BOUNDS.maxX - margin &&
    z > CEMETERY_HOUSE_BOUNDS.minZ + margin &&
    z < CEMETERY_HOUSE_BOUNDS.maxZ - margin
  );
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

export function createInitialForestMission(): ForestMissionState {
  const pickedLanterns = shuffle(FOREST_LANTERN_SPOTS).slice(0, 4);
  const lanterns: ForestLanternState[] = pickedLanterns.map((pt, idx) => ({
    id: `fl-${idx + 1}`,
    x: pt.x,
    z: pt.z,
    lit: false,
  }));

  const missingGraveIndex = Math.floor(Math.random() * FOREST_GRAVE_NAMES.length);
  const matchesPos = COTTAGE_MATCH_SPOTS[Math.floor(Math.random() * COTTAGE_MATCH_SPOTS.length)];
  const codeNum = 1000 + Math.floor(Math.random() * 9000);

  return {
    stage: 'gate',
    objectiveAr: FOREST_STAGE_BANNERS_AR.gate,
    lanterns,
    graveNotePos: { x: 0.0, y: 0.08, z: 10.6 },
    graveNoteRead: false,
    missingGraveIndex,
    missingGraveNameAr: FOREST_GRAVE_NAMES[missingGraveIndex] ?? 'المفقود',
    missingGraveFound: false,
    cottageUnlocked: false,
    cottageTrapped: false,
    cottageEscaped: false,
    cottageBlackout: false,
    cottageMonsterSpawned: false,
    cottageMonsterSpawnAt: null,
    matchesPos: { ...matchesPos },
    matchesFound: false,
    candleLit: false,
    portraitsSolved: false,
    safeCode: String(codeNum),
    safeOpened: false,
    exitKeyFound: false,
    creatures: [
      {
        id: 'wolf-1',
        kind: 'wolf',
        x: -11.5,
        z: 1.5,
        yaw: 0,
        speed: 0,
        active: false,
        targetX: -5.0,
        targetZ: 5.0,
        patrolWaitUntil: 0,
      },
      {
        id: 'wolf-2',
        kind: 'wolf',
        x: 12.5,
        z: -6.5,
        yaw: 0,
        speed: 0,
        active: false,
        targetX: 4.0,
        targetZ: 6.0,
        patrolWaitUntil: 0,
      },
      {
        id: 'bellman-1',
        kind: 'bellman',
        x: 0.0,
        z: -14.5,
        yaw: 0,
        speed: 0,
        active: false,
        targetX: -10.0,
        targetZ: -9.0,
        patrolWaitUntil: 0,
      },
    ],
  };
}

export function cloneForestMission(m: ForestMissionState): ForestMissionState {
  return {
    ...m,
    lanterns: m.lanterns.map((l) => ({ ...l })),
    graveNotePos: { ...m.graveNotePos },
    matchesPos: { ...m.matchesPos },
    creatures: m.creatures.map((c) => ({ ...c })),
  };
}

export function getForestStageSummaryAr(m: ForestMissionState): string {
  switch (m.stage) {
    case 'gate':
      return 'افتحوا البوابة';
    case 'lanterns': {
      const lit = m.lanterns.filter((l) => l.lit).length;
      return `ولّعوا الفوانيس (${lit}/${m.lanterns.length})`;
    }
    case 'missing_grave':
      return m.graveNoteRead
        ? `دوّروا على قبر: ${m.missingGraveNameAr}`
        : 'اقروا الورقة عند المقابر';
    case 'cottage_enter':
      return 'ادخلوا البيت الصغير';
    case 'cottage_trap': {
      const done = (m.candleLit ? 1 : 0) + (m.portraitsSolved ? 1 : 0) + (m.exitKeyFound ? 1 : 0);
      return `اطلعوا من البيت (${done}/3)`;
    }
    case 'generators':
      return 'شغّلوا مولد الكوخ';
    case 'escape':
      return 'اهربوا من بوابة ورا الكوخ!';
  }
}

export function getForestArrowTarget(
  m: ForestMissionState,
  generators: Array<{ x: number; z: number; on: boolean }>,
  gateParts: Array<{ x: number; z: number; collected: boolean }>,
  graveCoords: Array<{ x: number; z: number }>,
): { x: number; z: number } | null {
  switch (m.stage) {
    case 'gate': {
      const p = gateParts.find((pt) => !pt.collected);
      return p ? { x: p.x, z: p.z } : { x: 0, z: 12.2 };
    }
    case 'lanterns': {
      const l = m.lanterns.find((it) => !it.lit);
      return l ? { x: l.x, z: l.z } : null;
    }
    case 'missing_grave': {
      if (!m.graveNoteRead) return { x: m.graveNotePos.x, z: m.graveNotePos.z };
      const g = graveCoords[m.missingGraveIndex];
      return g ? { x: g.x, z: g.z } : null;
    }
    case 'cottage_enter':
      return { x: CEMETERY_HOUSE_BOUNDS.doorX, z: CEMETERY_HOUSE_BOUNDS.doorZ };
    case 'cottage_trap': {
      if (!m.matchesFound) return { x: m.matchesPos.x, z: m.matchesPos.z };
      if (!m.candleLit) return { x: CEMETERY_HOUSE_PROPS.candle.x, z: CEMETERY_HOUSE_PROPS.candle.z };
      if (!m.portraitsSolved) return { x: CEMETERY_HOUSE_PROPS.portraits.x, z: CEMETERY_HOUSE_PROPS.portraits.z };
      if (!m.exitKeyFound) return { x: CEMETERY_HOUSE_PROPS.safe.x, z: CEMETERY_HOUSE_PROPS.safe.z };
      return { x: CEMETERY_HOUSE_BOUNDS.doorX, z: CEMETERY_HOUSE_BOUNDS.doorZ };
    }
    case 'generators': {
      const g = generators.find((it) => !it.on);
      return g ? { x: g.x, z: g.z } : null;
    }
    case 'escape':
      return { x: FOREST_ESCAPE_GATE.x, z: FOREST_ESCAPE_GATE.z };
  }
}
