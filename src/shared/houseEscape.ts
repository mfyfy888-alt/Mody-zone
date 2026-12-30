export type HouseEscapeItemId = 'hammer' | 'padlock_key' | 'pliers' | 'red_key';

export type HouseEscapeLockId = 'planks' | 'chain' | 'keypad' | 'alarm' | 'red_lock';

export interface HouseEscapeItemState {
  id: HouseEscapeItemId;
  nameAr: string;
  x: number;
  y: number;
  z: number;
  drawerId?: string;
  collected: boolean;
  collectedByName?: string;
}

export interface HouseEscapeCodeNoteState {
  titleAr: string;
  x: number;
  y: number;
  z: number;
  drawerId?: string;
}

export interface HouseEscapeState {
  planksRemoved: boolean;
  chainRemoved: boolean;
  keypadSolved: boolean;
  alarmCut: boolean;
  redLockOpened: boolean;
  doorOpen: boolean;
  keypadCode: string;
  codeNote: HouseEscapeCodeNoteState;
  items: HouseEscapeItemState[];
}

export type PublicHouseEscapeState = Omit<HouseEscapeState, 'keypadCode'>;

export const HOUSE_ESCAPE_LOCK_ORDER: HouseEscapeLockId[] = [
  'planks',
  'chain',
  'keypad',
  'alarm',
  'red_lock',
];

export interface HouseEscapeLockMeta {
  id: HouseEscapeLockId;
  labelAr: string;
  requiredItemId?: HouseEscapeItemId;
  requiredLabelAr: string;
  actionAr: string;
  doneAr: string;
  missingAr: string;
}

export const HOUSE_ESCAPE_LOCK_META: Record<HouseEscapeLockId, HouseEscapeLockMeta> = {
  planks: {
    id: 'planks',
    labelAr: 'الخشبتين المسمرين',
    requiredItemId: 'hammer',
    requiredLabelAr: 'الشاكوش',
    actionAr: 'اخلع الخشبتين بالشاكوش',
    doneAr: 'الخشبتين اتخلعوا ووقعوا!',
    missingAr: 'الخشبتين (محتاج الشاكوش)',
  },
  chain: {
    id: 'chain',
    labelAr: 'السلسلة والقفل الحديد',
    requiredItemId: 'padlock_key',
    requiredLabelAr: 'مفتاح القفل',
    actionAr: 'افتح القفل الحديد',
    doneAr: 'السلسلة والقفل وقعوا!',
    missingAr: 'السلسلة والقفل (محتاج مفتاح القفل)',
  },
  keypad: {
    id: 'keypad',
    labelAr: 'لوحة الأرقام (4 خانات)',
    requiredLabelAr: 'ورقة الكود',
    actionAr: 'ادخل الكود',
    doneAr: 'الكود صح! لوحة الأرقام فتحت.',
    missingAr: 'لوحة الأرقام (الكود في ورقة)',
  },
  alarm: {
    id: 'alarm',
    labelAr: 'جهاز الإنذار',
    requiredItemId: 'pliers',
    requiredLabelAr: 'الكماشة',
    actionAr: 'اقطع سلك الإنذار بالكماشة',
    doneAr: 'السلك اتقطع واللمبتين خضروا!',
    missingAr: 'جهاز الإنذار (محتاج الكماشة)',
  },
  red_lock: {
    id: 'red_lock',
    labelAr: 'القفل الرئيسي الأحمر',
    requiredItemId: 'red_key',
    requiredLabelAr: 'المفتاح الأحمر',
    actionAr: 'افتح القفل الأحمر',
    doneAr: 'القفل الأحمر وقع!',
    missingAr: 'القفل الأحمر (محتاج المفتاح الأحمر)',
  },
};

export const HOUSE_ESCAPE_ITEM_LABELS_AR: Record<HouseEscapeItemId, string> = {
  hammer: 'الشاكوش',
  padlock_key: 'مفتاح القفل',
  pliers: 'الكماشة',
  red_key: 'المفتاح الأحمر',
};

/**
 * All House escape items rest cleanly on furniture tops or inside openable drawers
 * with zero collisions against existing props, notes, keys, or charge crates.
 */
export function createInitialHouseEscape(): HouseEscapeState {
  const code = String(1000 + Math.floor(Math.random() * 9000));
  return {
    planksRemoved: false,
    chainRemoved: false,
    keypadSolved: false,
    alarmCut: false,
    redLockOpened: false,
    doorOpen: false,
    keypadCode: code,
    codeNote: {
      titleAr: 'ورقة كود باب الخروج',
      // Center of dining room table (f-din-tbl: x=10.6, z=-9.2, h=0.82), clear of bottles & candlesticks
      x: 10.6,
      y: 0.82,
      z: -9.2,
    },
    items: [
      {
        id: 'hammer',
        nameAr: 'الشاكوش',
        // Left side of kitchen table (f-kit-tbl: x=-10.8, z=4.0, h=0.80)
        x: -11.35,
        y: 0.8,
        z: 3.85,
        collected: false,
      },
      {
        id: 'padlock_key',
        nameAr: 'مفتاح القفل',
        // Inside bedroom cabinet drawer (dr-bed-cab, f-bed-cab)
        x: -7.5,
        y: 0.86,
        z: -13.2,
        drawerId: 'dr-bed-cab',
        collected: false,
      },
      {
        id: 'pliers',
        nameAr: 'الكماشة',
        // West side of living room coffee table (f-liv-ct: x=10.6, z=4.4, h=0.48)
        x: 10.12,
        y: 0.48,
        z: 4.4,
        collected: false,
      },
      {
        id: 'red_key',
        nameAr: 'المفتاح الأحمر',
        // Inside foyer north console table drawer (dr-foy-con1, f-foy-con1)
        x: -4.9,
        y: 0.66,
        z: 1.5,
        drawerId: 'dr-foy-con1',
        collected: false,
      },
    ],
  };
}

export function cloneHouseEscape(state: HouseEscapeState): HouseEscapeState {
  return {
    ...state,
    codeNote: { ...state.codeNote },
    items: state.items.map((it) => ({ ...it })),
  };
}

export function isHouseEscapeLockDone(
  state: PublicHouseEscapeState,
  lockId: HouseEscapeLockId,
): boolean {
  switch (lockId) {
    case 'planks':
      return state.planksRemoved;
    case 'chain':
      return state.chainRemoved;
    case 'keypad':
      return state.keypadSolved;
    case 'alarm':
      return state.alarmCut;
    case 'red_lock':
      return state.redLockOpened;
  }
}

export function hasHouseEscapeItem(
  state: PublicHouseEscapeState,
  itemId: HouseEscapeItemId,
): boolean {
  return state.items.some((it) => it.id === itemId && it.collected);
}

export function getHouseEscapeUnlockedCount(state: PublicHouseEscapeState): number {
  let count = 0;
  for (const id of HOUSE_ESCAPE_LOCK_ORDER) {
    if (isHouseEscapeLockDone(state, id)) count += 1;
  }
  return count;
}

export function isHouseEscapeComplete(state: PublicHouseEscapeState): boolean {
  return (
    state.planksRemoved &&
    state.chainRemoved &&
    state.keypadSolved &&
    state.alarmCut &&
    state.redLockOpened
  );
}

export function getHouseEscapeMissingLabels(state: PublicHouseEscapeState): string[] {
  const missing: string[] = [];
  for (const id of HOUSE_ESCAPE_LOCK_ORDER) {
    if (!isHouseEscapeLockDone(state, id)) {
      missing.push(HOUSE_ESCAPE_LOCK_META[id].missingAr);
    }
  }
  return missing;
}

export function tryUnlockHouseEscapeLock(
  state: HouseEscapeState,
  lockId: HouseEscapeLockId,
  codeInput?: string,
): { ok: boolean; errorAr?: string; alreadyDone?: boolean; unlockedAll?: boolean } {
  if (isHouseEscapeLockDone(state, lockId)) {
    return { ok: false, alreadyDone: true };
  }

  const meta = HOUSE_ESCAPE_LOCK_META[lockId];

  if (lockId === 'keypad') {
    const cleaned = String(codeInput ?? '').trim().replace(/[^0-9]/g, '');
    if (cleaned.length !== 4) {
      return { ok: false, errorAr: 'لازم تكتب كود من 4 أرقام.' };
    }
    if (cleaned !== state.keypadCode) {
      return { ok: false, errorAr: 'الكود غلط! دوّر على ورقة الكود في غرفة الطعام.' };
    }
    state.keypadSolved = true;
  } else {
    if (meta.requiredItemId && !hasHouseEscapeItem(state, meta.requiredItemId)) {
      return { ok: false, errorAr: `محتاج ${meta.requiredLabelAr} الأول!` };
    }
    if (lockId === 'planks') state.planksRemoved = true;
    else if (lockId === 'chain') state.chainRemoved = true;
    else if (lockId === 'alarm') state.alarmCut = true;
    else if (lockId === 'red_lock') state.redLockOpened = true;
  }

  const allDone = isHouseEscapeComplete(state);
  if (allDone) {
    state.doorOpen = true;
  }

  return { ok: true, unlockedAll: allDone };
}
