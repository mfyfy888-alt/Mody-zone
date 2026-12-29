import type { PuzzleServerState, PuzzleStationDef } from './types.ts';

export const HOSPITAL_PUZZLE_DEFS: PuzzleStationDef[] = [
  {
    id: 'pz-hosp-files',
    mapId: 'hospital',
    kind: 'code',
    titleAr: 'كود الصيدلية',
    promptAr: 'رتّب ملفات المرضى وادخل كود الصيدلية (4 أرقام)',
    hintAr: 'تواريخ الملفات بالترتيب بتكوّن الكود',
    x: 10.5,
    y: 1.0,
    z: -7.2,
    grantsKey: true,
  },
  {
    id: 'pz-hosp-xray',
    mapId: 'hospital',
    kind: 'code',
    titleAr: 'جهاز الأشعة',
    promptAr: 'ادخل الرقم المخفي اللي ظهر على لوحة الأشعة (3 أرقام)',
    hintAr: 'ركّز في الأرقام على الصورة',
    x: 0.0,
    y: 1.25,
    z: -11.0,
    grantsKey: true,
  },
  {
    id: 'pz-hosp-ecg',
    mapId: 'hospital',
    kind: 'rhythm',
    titleAr: 'جهاز رسم القلب',
    promptAr: 'اضغط على نفس إيقاع النبضات (سريع / بطيء)',
    hintAr: 'اقرا الإيقاع ودوس بنفس الترتيب',
    x: 10.5,
    y: 1.0,
    z: 9.0,
    options: ['بطيء', 'سريع'],
    grantsKey: true,
  },
];

export function initHospitalPuzzles(): PuzzleServerState[] {
  const pharmCode = String(1000 + Math.floor(Math.random() * 8999));
  const xrayCode = String(100 + Math.floor(Math.random() * 899));
  const beats = ['بطيء', 'سريع'];
  const ecgSeq = Array.from({ length: 4 }, () => beats[Math.floor(Math.random() * beats.length)]);

  return HOSPITAL_PUZZLE_DEFS.map((def) => {
    if (def.id === 'pz-hosp-files') {
      return {
        def,
        solved: false,
        answer: pharmCode,
        clueDisplay: `ملف ١: ${pharmCode[0]} · ملف ٢: ${pharmCode[1]} · ملف ٣: ${pharmCode[2]} · ملف ٤: ${pharmCode[3]}`,
        collectedParts: new Set(),
        partPressTimes: {},
      };
    }
    if (def.id === 'pz-hosp-xray') {
      return {
        def,
        solved: false,
        answer: xrayCode,
        clueDisplay: `على لوحة الأشعة بيلمع رقم: ${xrayCode}`,
        collectedParts: new Set(),
        partPressTimes: {},
      };
    }
    return {
      def,
      solved: false,
      answer: ecgSeq.join('-'),
      clueDisplay: `رسم القلب: ${ecgSeq.join(' ← ')}`,
      collectedParts: new Set(),
      partPressTimes: {},
    };
  });
}
