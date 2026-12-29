import type { PuzzleServerState, PuzzleStationDef } from './types.ts';

export const HOUSE_PUZZLE_DEFS: PuzzleStationDef[] = [
  {
    id: 'pz-house-safe',
    mapId: 'house',
    kind: 'code',
    titleAr: 'الخزنة القديمة',
    promptAr: 'ادخل رقم الخزنة المكوّن من 4 أرقام',
    hintAr: 'الرقم متوزع في أوض البيت',
    x: 13.8,
    y: 1.0,
    z: 11.4,
    grantsKey: true,
  },
  {
    id: 'pz-house-piano',
    mapId: 'house',
    kind: 'sequence',
    titleAr: 'بيانو الصالة',
    promptAr: 'اعزف النغمات بنفس الترتيب المكتوب على الورقة',
    hintAr: 'الغلط بيطلع صوت عالي!',
    x: 10.6,
    y: 0.95,
    z: 1.2,
    options: ['دو', 'ري', 'مي', 'صول', 'لا'],
    grantsKey: true,
  },
  {
    id: 'pz-house-lights',
    mapId: 'house',
    kind: 'sequence',
    titleAr: 'لوحة اللمبتين',
    promptAr: 'اضغط المفاتيح بنفس ترتيب الوميض',
    hintAr: 'راقب الترتيب كويس',
    x: -14.8,
    y: 1.3,
    z: 1.2,
    options: ['أحمر', 'أصفر', 'أزرق', 'أخضر'],
    grantsKey: true,
  },
  {
    id: 'pz-house-clock',
    mapId: 'house',
    kind: 'clock',
    titleAr: 'ساعة البهو الطويلة',
    promptAr: 'اظبط الساعة على الوقت الموجود في الصورة المخفية',
    hintAr: 'اختار الساعة الصح (HH:MM)',
    x: 4.9,
    y: 1.35,
    z: 1.2,
    grantsKey: true,
  },
  {
    id: 'pz-house-dual',
    mapId: 'house',
    kind: 'dual_button',
    titleAr: 'باب الزرارين',
    promptAr: 'اضغط الزرارين في أوضتين (الزرار بيفضل شغال 25 ثانية للعب لوحدك)',
    hintAr: 'زرار في المكتبة وزرار في غرفة الطعام',
    x: 0.0,
    y: 1.2,
    z: -13.4,
    secondaryPoints: [
      { id: 'b1', x: -3.2, y: 1.2, z: -12.4, labelAr: 'زرار المكتبة' },
      { id: 'b2', x: 13.8, y: 1.2, z: -12.4, labelAr: 'زرار غرفة الطعام' },
    ],
    grantsKey: true,
  },
];

export function initHousePuzzles(): PuzzleServerState[] {
  const safeCode = String(1000 + Math.floor(Math.random() * 8999));
  const pianoNotes = ['دو', 'ري', 'مي', 'صول', 'لا'];
  const pianoSeq = Array.from({ length: 4 }, () => pianoNotes[Math.floor(Math.random() * pianoNotes.length)]);
  const colors = ['أحمر', 'أصفر', 'أزرق', 'أخضر'];
  const lightSeq = Array.from({ length: 4 }, () => colors[Math.floor(Math.random() * colors.length)]);
  const hours = ['02', '03', '04', '07', '09', '11'];
  const mins = ['15', '30', '45'];
  const clockTime = `${hours[Math.floor(Math.random() * hours.length)]}:${mins[Math.floor(Math.random() * mins.length)]}`;

  return HOUSE_PUZZLE_DEFS.map((def) => {
    if (def.id === 'pz-house-safe') {
      return {
        def,
        solved: false,
        answer: safeCode,
        clueDisplay: `غرفة النوم: ${safeCode[0]} · المطبخ: ${safeCode[1]} · المكتبة: ${safeCode[2]} · المكتب: ${safeCode[3]}`,
        collectedParts: new Set(),
        partPressTimes: {},
      };
    }
    if (def.id === 'pz-house-piano') {
      return {
        def,
        solved: false,
        answer: pianoSeq.join('-'),
        clueDisplay: `ورقة النغمات: ${pianoSeq.join(' ← ')}`,
        collectedParts: new Set(),
        partPressTimes: {},
      };
    }
    if (def.id === 'pz-house-lights') {
      return {
        def,
        solved: false,
        answer: lightSeq.join('-'),
        clueDisplay: `الوميض: ${lightSeq.join(' ← ')}`,
        collectedParts: new Set(),
        partPressTimes: {},
      };
    }
    if (def.id === 'pz-house-clock') {
      return {
        def,
        solved: false,
        answer: clockTime,
        clueDisplay: `الصورة المخفية بتشير للساعة ${clockTime}`,
        collectedParts: new Set(),
        partPressTimes: {},
      };
    }
    return {
      def,
      solved: false,
      answer: 'b1+b2',
      clueDisplay: 'زرارين: المكتبة + غرفة الطعام',
      collectedParts: new Set(),
      partPressTimes: {},
    };
  });
}
