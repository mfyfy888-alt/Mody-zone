import type { PuzzleServerState, PuzzleStationDef } from './types.ts';

export const SCHOOL_PUZZLE_DEFS: PuzzleStationDef[] = [
  {
    id: 'pz-school-board',
    mapId: 'school',
    kind: 'code',
    titleAr: 'مسألة السبورة',
    promptAr: 'حل المسألة على السبورة وادخل النتيجة',
    hintAr: 'اضرب الأول وبعدين اجمع',
    x: -10.5,
    y: 1.25,
    z: -13.0,
    grantsKey: true,
  },
  {
    id: 'pz-school-bell',
    mapId: 'school',
    kind: 'sequence',
    titleAr: 'جرس الحصص',
    promptAr: 'اضرب الجرس بنفس ترتيب الحصص',
    hintAr: 'راجع جدول الحصص في الورقة',
    x: -10.5,
    y: 1.0,
    z: 9.0,
    options: ['عربي', 'حساب', 'علوم', 'تاريخ'],
    grantsKey: true,
  },
  {
    id: 'pz-school-books',
    mapId: 'school',
    kind: 'books',
    titleAr: 'كتب المكتبة السرية',
    promptAr: 'ارجّع الـ 3 كتب مكانها على الرف عشان يفتح القفل السري',
    hintAr: 'الكتب متوزعة جنب المكاتب',
    x: 0.0,
    y: 1.2,
    z: -12.6,
    secondaryPoints: [
      { id: 'bk1', x: -8.5, y: 0.9, z: -10.0, labelAr: 'كتاب الحساب' },
      { id: 'bk2', x: 10.5, y: 0.9, z: -9.8, labelAr: 'كتاب التاريخ' },
      { id: 'bk3', x: 10.5, y: 0.9, z: 9.0, labelAr: 'كتاب العلوم' },
    ],
    grantsKey: true,
  },
];

export function initSchoolPuzzles(): PuzzleServerState[] {
  const a = 4 + Math.floor(Math.random() * 7);
  const b = 3 + Math.floor(Math.random() * 6);
  const c = 10 + Math.floor(Math.random() * 25);
  const result = String(a * b + c);
  const subjects = ['عربي', 'حساب', 'علوم', 'تاريخ'];
  const bellSeq = [...subjects].sort(() => Math.random() - 0.5);

  return SCHOOL_PUZZLE_DEFS.map((def) => {
    if (def.id === 'pz-school-board') {
      return {
        def,
        solved: false,
        answer: result,
        clueDisplay: `السبورة: (${a} × ${b}) + ${c} = ؟`,
        collectedParts: new Set(),
        partPressTimes: {},
      };
    }
    if (def.id === 'pz-school-bell') {
      return {
        def,
        solved: false,
        answer: bellSeq.join('-'),
        clueDisplay: `جدول الحصص: ${bellSeq.join(' ← ')}`,
        collectedParts: new Set(),
        partPressTimes: {},
      };
    }
    return {
      def,
      solved: false,
      answer: 'bk1+bk2+bk3',
      clueDisplay: 'اجمع 3 كتب من الفصول ومكتب المدير',
      collectedParts: new Set(),
      partPressTimes: {},
    };
  });
}
