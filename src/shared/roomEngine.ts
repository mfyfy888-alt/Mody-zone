import {
  DOOR_INTERACT_DIST,
  DRAWER_INTERACT_DIST,
  PLAYER_RADIUS,
  WARDROBE_INTERACT_DIST,
  getWardrobeFrontPosition,
  getWardrobeInsidePosition,
} from './houseMap.ts';
import {
  getConnectingStair,
  getHouseFloorIndex,
  getHouseFloorY,
  getHouseSurfaceY,
} from './houseFloors.ts';
import {
  HOUSE_ESCAPE_LOCK_META,
  cloneHouseEscape,
  createInitialHouseEscape,
  getHouseEscapeMissingLabels,
  isHouseEscapeComplete,
  tryUnlockHouseEscapeLock,
  type HouseEscapeState,
} from './houseEscape.ts';
import {
  notifyExtraMonstersSound,
  pickExtraMonstersForMap,
  stepBehindYouMonster,
  stepDoorkeeperMonster,
  toExtraMonsterSnapshot,
  toExtraMonsterSnapshots,
  type ExtraMonsterServerState,
} from './extraMonsters.ts';
import {
  CEMETERY_HOUSE_DOOR_ID,
  CEMETERY_HOUSE_PROPS,
  FOREST_GENERATOR_SPOTS,
  FOREST_STAGE_BANNERS_AR,
  cloneForestMission,
  createInitialForestMission,
  isInsideCemeteryHouse,
  type ForestMissionState,
} from './forestMission.ts';
import {
  CEMETERY_GATE_ID,
  CEMETERY_GATE_PART_SPAWNS,
  CEMETERY_GRAVES,
} from './maps/forest.ts';
import {
  getMapDefinition,
  isValidMapId,
  resolveCircleCollisionsForMap,
  type MapDefinition,
  type MapId,
} from './maps/index.ts';
import {
  getModeDefinition,
  isValidModeSelection,
  resolveModeSelection,
  type GameModeId,
  type GameModeSelection,
  type SoundWaveEvent,
  type SoundWaveSource,
} from './modes/index.ts';
import { stepPlayerPhysics } from './movement.ts';
import {
  PLAYER_COLORS,
  ROUND_SONG_2_DURATION_MS,
  ROUND_SONG_2_GAP_AFTER_FIRST_MS,
  ROUND_SONG_2_URL,
  ROUND_SONG_DELAY_MS,
  ROUND_SONG_DURATION_MS,
  ROUND_SONG_URL,
  TOOL_MAX_CHARGES,
  type BananaState,
  type CemeteryGateState,
  type ClientMessage,
  type DefenseToolId,
  type EmoteId,
  type EndRoundSummary,
  type GeneratorState,
  type KeyState,
  type MonsterSnapshot,
  type MonsterStateId,
  type PlayerRoundAward,
  type PlayerSnapshot,
  type ReplayFrame,
  type RoomSnapshot,
  type ServerMessage,
  type ToolPickupState,
} from './protocol.ts';
import {
  DUAL_BUTTON_HOLD_MS,
  createPuzzlesForMap,
  toPuzzlePublicState,
  validatePuzzleSubmission,
  type PuzzleServerState,
} from './puzzles/index.ts';

export const TICK_RATE = 30;
export const TICK_DT = 1 / TICK_RATE;
export const EMPTY_ROOM_TTL_MS = 20_000;

const VALID_TOOLS = new Set<DefenseToolId>(['alarm', 'pan', 'water_gun']);
const VALID_EMOTES = new Set<EmoteId>(['wave', 'laugh', 'scared', 'point']);

const CRAWLER_RADIUS = 0.42;
const CRAWLER_PATROL_SPEED = 1.65;
const CRAWLER_CHASE_SPEED = 4.35;
const CRAWLER_ALERT_PAUSE_MS = 1000;
const CRAWLER_CATCH_DURATION_MS = 2200;
const CRAWLER_CATCH_DIST = 1.25;
const CRAWLER_VOICE_THRESHOLD = 0.24;
const CRAWLER_VOICE_THRESHOLD_SONG = 0.32;

export interface MonsterServerState {
  active: boolean;
  x: number;
  y: number;
  z: number;
  yaw: number;
  state: MonsterStateId;
  speed: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  alertUntil: number;
  stateUntil: number;
  slowUntil: number;
  patrolWaitUntil: number;
  lastSoundPriority: number;
  lastSoundAt: number;
  stuckTimer: number;
  pendingEndAt: number | null;
  lastBroadcastX: number;
  lastBroadcastY: number;
  lastBroadcastZ: number;
  lastBroadcastState: MonsterStateId;
}

export interface PlayerStats {
  slips: number;
  bananasThrown: number;
  propsBroken: number;
  puzzlesSolved: number;
  emotesSent: number;
  hideSeconds: number;
  mirrorScares: number;
  keysFound: number;
  generatorsOn: number;
}

export interface SharedPlayer {
  id: string;
  name: string;
  color: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  grounded: boolean;
  coyoteTimer: number;
  jumpBufferTimer: number;
  moving: boolean;
  sprinting: boolean;
  flashlightOn: boolean;
  hidingInWardrobeId: string | null;
  lastSeq: number;
  lastInputAt: number;
  simBudget: number;
  lastBudgetRefill: number;
  lastSprintWaveAt: number;
  lastVoiceWaveAt: number;
  tool: DefenseToolId;
  toolCharges: number;
  emote: EmoteId | null;
  emoteUntil: number;
  isSeeker: boolean;
  found: boolean;
  caught: boolean;
  loudInWardrobeUntil: number;
  hideStartedAt: number | null;
  stats: PlayerStats;
}

export interface SharedRoom {
  code: string;
  hostId: string;
  phase: 'lobby' | 'exploring' | 'ended';
  mapId: MapId;
  modeSelection: GameModeSelection;
  activeMode: GameModeId;
  toolsEnabled: boolean;
  monsterEnabled: boolean;
  extraMonstersEnabled: boolean;
  monster: MonsterServerState;
  extraMonsters: ExtraMonsterServerState[];
  blackout: boolean;
  nextBlackoutToggleAt: number | null;
  nextKeyRelocateAt: number | null;
  players: Map<string, SharedPlayer>;
  doors: Record<string, boolean>;
  drawers: Record<string, boolean>;
  wardrobesOccupied: Record<string, string>;
  brokenProps: Set<string>;
  bananas: BananaState[];
  keys: KeyState[];
  keysCollected: number;
  keysRequired: number;
  generators: GeneratorState[];
  generatorsOn: number;
  generatorsRequired: number;
  toolPickups: ToolPickupState[];
  puzzles: PuzzleServerState[];
  seekerId: string | null;
  hideSeekPhase: 'hiding' | 'seeking' | null;
  hideSeekEndsAt: number | null;
  exitUnlocked: boolean;
  gate: CemeteryGateState | null;
  forestMission: ForestMissionState | null;
  houseEscape: HouseEscapeState | null;
  nextForestKnockAt: number | null;
  nextForestBellAt: number | null;
  roundStartedAt: number;
  endSummary: EndRoundSummary | null;
  replayRing: ReplayFrame[];
  lastReplaySampleAt: number;
  lastClip: ReplayFrame[];
  lastClipTitleAr: string;
  dirtyTick: boolean;
  songTriggerAt: number | null;
  song2TriggerAt: number | null;
  songStartedAt: number | null;
  songDurationMs: number;
}

export interface RoomTransport {
  sendToPlayer: (playerId: string, msg: ServerMessage) => void;
  broadcast: (room: SharedRoom, msg: ServerMessage, excludeId?: string) => void;
  onMetaChanged?: (room: SharedRoom) => void;
}

export function sanitizeName(raw: unknown): string {
  if (typeof raw !== 'string') return 'لاعب';
  const cleaned = raw.trim().replace(/\s+/g, ' ').slice(0, 18);
  return cleaned.length > 0 ? cleaned : 'لاعب';
}

export function sanitizeTool(raw: unknown): DefenseToolId {
  return typeof raw === 'string' && VALID_TOOLS.has(raw as DefenseToolId)
    ? (raw as DefenseToolId)
    : 'alarm';
}

export function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(min, Math.min(max, v));
}

function emptyStats(): PlayerStats {
  return {
    slips: 0,
    bananasThrown: 0,
    propsBroken: 0,
    puzzlesSolved: 0,
    emotesSent: 0,
    hideSeconds: 0,
    mirrorScares: 0,
    keysFound: 0,
    generatorsOn: 0,
  };
}

export function getRoomMap(room: SharedRoom): MapDefinition {
  return getMapDefinition(room.mapId);
}

export function isMonsterAllowed(room: SharedRoom): boolean {
  return room.monsterEnabled && room.activeMode !== 'hide_seek';
}

function createInitialDoors(map: MapDefinition): Record<string, boolean> {
  const doors: Record<string, boolean> = {};
  for (const d of map.doors) doors[d.id] = false;
  return doors;
}

function createInitialDrawers(map: MapDefinition): Record<string, boolean> {
  const drawers: Record<string, boolean> = {};
  for (const d of map.drawers ?? []) drawers[d.id] = false;
  return drawers;
}

function createInitialKeys(
  map: MapDefinition,
  mode: GameModeId,
): { keys: KeyState[]; required: number } {
  const required =
    mode === 'keys_generators' || mode === 'friday_night'
      ? 3
      : Math.min(3, map.keySpawns.length);
  const shuffled = [...map.keySpawns].sort(() => Math.random() - 0.5);
  const keys = shuffled.slice(0, required).map((k) => ({
    id: k.id,
    x: k.x,
    y: k.y,
    z: k.z,
    labelAr: k.labelAr,
    collected: false,
    drawerId: k.drawerId,
  }));
  return { keys, required };
}

function createInitialGenerators(
  map: MapDefinition,
): { generators: GeneratorState[]; required: number } {
  if (map.id === 'forest') {
    const shuffled = [...FOREST_GENERATOR_SPOTS].sort(() => Math.random() - 0.5).slice(0, 3);
    const generators = shuffled.map((g, idx) => ({
      id: `fg-${idx + 1}`,
      x: g.x,
      z: g.z,
      labelAr: g.labelAr,
      on: false,
    }));
    return { generators, required: generators.length };
  }
  const generators = map.generators.map((g) => ({
    id: g.id,
    x: g.x,
    z: g.z,
    labelAr: g.labelAr,
    on: false,
  }));
  return { generators, required: Math.min(3, generators.length) };
}

function createInitialToolPickups(map: MapDefinition): ToolPickupState[] {
  const shuffled = [...map.toolPickups].sort(() => Math.random() - 0.5);
  return shuffled.map((t) => ({
    id: t.id,
    x: t.x,
    y: t.y,
    z: t.z,
    rotY: t.rotY,
    available: true,
  }));
}

function createInitialMonster(
  map: MapDefinition,
  active: boolean,
): MonsterServerState {
  const sp0 = map.spawnPoints[0] ?? { x: 0, z: 6 };
  let best = { x: 0, z: -6 };
  let bestDist = -1;
  for (const r of map.rooms) {
    if (map.id === 'house' && (r.floor ?? 0) !== 0) continue;
    const cx = (r.minX + r.maxX) / 2;
    const cz = (r.minZ + r.maxZ) / 2;
    const d = Math.hypot(cx - sp0.x, cz - sp0.z);
    if (d > bestDist) {
      bestDist = d;
      best = { x: cx, z: cz };
    }
  }
  const safe = resolveCircleCollisionsForMap(
    map,
    best.x,
    best.z,
    CRAWLER_RADIUS,
    {},
    0,
  );
  return {
    active,
    x: safe.x,
    y: 0,
    z: safe.z,
    yaw: 0,
    state: 'patrol',
    speed: 0,
    targetX: safe.x,
    targetY: 0,
    targetZ: safe.z,
    alertUntil: 0,
    stateUntil: 0,
    slowUntil: 0,
    patrolWaitUntil: 0,
    lastSoundPriority: 0,
    lastSoundAt: 0,
    stuckTimer: 0,
    pendingEndAt: null,
    lastBroadcastX: safe.x,
    lastBroadcastY: 0,
    lastBroadcastZ: safe.z,
    lastBroadcastState: 'patrol',
  };
}

export function pickSpawn(
  map: MapDefinition,
  playerIndex: number,
): { x: number; z: number; yaw: number } {
  return map.spawnPoints[playerIndex % map.spawnPoints.length];
}

export function pickColor(room: SharedRoom): string {
  const used = new Set(Array.from(room.players.values()).map((p) => p.color));
  for (const c of PLAYER_COLORS) {
    if (!used.has(c)) return c;
  }
  return PLAYER_COLORS[room.players.size % PLAYER_COLORS.length];
}

export function makeSharedPlayer(
  name: string,
  color: string,
  spawn: { x: number; z: number; yaw: number },
  tool: DefenseToolId,
  now = Date.now(),
): SharedPlayer {
  return {
    id: crypto.randomUUID(),
    name,
    color,
    x: spawn.x,
    y: 0,
    z: spawn.z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: spawn.yaw,
    pitch: 0,
    grounded: true,
    coyoteTimer: 0,
    jumpBufferTimer: 0,
    moving: false,
    sprinting: false,
    flashlightOn: true,
    hidingInWardrobeId: null,
    lastSeq: 0,
    lastInputAt: now,
    simBudget: 0.25,
    lastBudgetRefill: now,
    lastSprintWaveAt: 0,
    lastVoiceWaveAt: 0,
    tool,
    toolCharges: TOOL_MAX_CHARGES[tool],
    emote: null,
    emoteUntil: 0,
    isSeeker: false,
    found: false,
    caught: false,
    loudInWardrobeUntil: 0,
    hideStartedAt: null,
    stats: emptyStats(),
  };
}

export function createSharedRoom(
  code: string,
  hostName: string,
  hostTool: unknown,
  now = Date.now(),
): { room: SharedRoom; host: SharedPlayer } {
  const map = getMapDefinition('house');
  const spawn = pickSpawn(map, 0);
  const host = makeSharedPlayer(
    sanitizeName(hostName),
    PLAYER_COLORS[0],
    spawn,
    sanitizeTool(hostTool),
    now,
  );
  const { keys, required: keysReq } = createInitialKeys(map, 'classic');
  const { generators, required: gensReq } = createInitialGenerators(map);

  const room: SharedRoom = {
    code,
    hostId: host.id,
    phase: 'lobby',
    mapId: 'house',
    modeSelection: 'classic',
    activeMode: 'classic',
    toolsEnabled: true,
    monsterEnabled: true,
    extraMonstersEnabled: true,
    monster: createInitialMonster(map, false),
    extraMonsters: [],
    blackout: false,
    nextBlackoutToggleAt: null,
    nextKeyRelocateAt: null,
    players: new Map([[host.id, host]]),
    doors: createInitialDoors(map),
    drawers: createInitialDrawers(map),
    wardrobesOccupied: {},
    brokenProps: new Set(),
    bananas: [],
    keys,
    keysCollected: 0,
    keysRequired: keysReq,
    generators,
    generatorsOn: 0,
    generatorsRequired: gensReq,
    toolPickups: createInitialToolPickups(map),
    puzzles: createPuzzlesForMap('house'),
    seekerId: null,
    hideSeekPhase: null,
    hideSeekEndsAt: null,
    exitUnlocked: true,
    gate: null,
    forestMission: null,
    houseEscape: createInitialHouseEscape(),
    nextForestKnockAt: null,
    nextForestBellAt: null,
    roundStartedAt: now,
    endSummary: null,
    replayRing: [],
    lastReplaySampleAt: 0,
    lastClip: [],
    lastClipTitleAr: '',
    dirtyTick: false,
    songTriggerAt: null,
    song2TriggerAt: null,
    songStartedAt: null,
    songDurationMs: ROUND_SONG_DURATION_MS,
  };

  return { room, host };
}

export function addPlayerToRoom(
  room: SharedRoom,
  rawName: unknown,
  rawTool: unknown,
  now = Date.now(),
): SharedPlayer {
  const wasEmpty = room.players.size === 0;
  const map = getRoomMap(room);
  const spawn = pickSpawn(map, room.players.size);
  const player = makeSharedPlayer(
    sanitizeName(rawName),
    pickColor(room),
    spawn,
    sanitizeTool(rawTool),
    now,
  );
  room.players.set(player.id, player);
  if (wasEmpty) {
    room.hostId = player.id;
  }
  return player;
}

export function releasePlayerWardrobe(
  room: SharedRoom,
  player: SharedPlayer,
  transport: RoomTransport,
  now = Date.now(),
): void {
  if (!player.hidingInWardrobeId) return;
  const wid = player.hidingInWardrobeId;
  player.hidingInWardrobeId = null;
  if (player.hideStartedAt) {
    player.stats.hideSeconds += Math.round((now - player.hideStartedAt) / 1000);
    player.hideStartedAt = null;
  }
  if (room.wardrobesOccupied[wid] === player.id) {
    delete room.wardrobesOccupied[wid];
    transport.broadcast(room, {
      type: 'wardrobe:updated',
      wardrobeId: wid,
      playerId: null,
    });
  }
}

export function toPlayerSnapshot(
  p: SharedPlayer,
  now = Date.now(),
): PlayerSnapshot {
  return {
    id: p.id,
    name: p.name,
    color: p.color,
    x: Number(p.x.toFixed(3)),
    y: Number(p.y.toFixed(3)),
    z: Number(p.z.toFixed(3)),
    vx: Number(p.vx.toFixed(3)),
    vy: Number(p.vy.toFixed(3)),
    vz: Number(p.vz.toFixed(3)),
    yaw: Number(p.yaw.toFixed(4)),
    pitch: Number(p.pitch.toFixed(4)),
    grounded: p.grounded,
    moving: p.moving,
    sprinting: p.sprinting,
    flashlightOn: p.flashlightOn,
    hidingInWardrobeId: p.hidingInWardrobeId,
    lastSeq: p.lastSeq,
    tool: p.tool,
    toolCharges: p.toolCharges,
    emote: p.emote && p.emoteUntil > now ? p.emote : null,
    emoteUntil: p.emoteUntil,
    isSeeker: p.isSeeker,
    found: p.found,
    caught: p.caught,
  };
}

export function toMonsterSnapshot(
  m: MonsterServerState,
): MonsterSnapshot | null {
  if (!m.active) return null;
  return {
    x: Number(m.x.toFixed(3)),
    y: Number(m.y.toFixed(3)),
    z: Number(m.z.toFixed(3)),
    yaw: Number(m.yaw.toFixed(3)),
    state: m.state,
    speed: Number(m.speed.toFixed(2)),
    targetX: Number(m.targetX.toFixed(2)),
    targetZ: Number(m.targetZ.toFixed(2)),
    active: m.active,
  };
}

export function toRoomSnapshot(
  room: SharedRoom,
  now = Date.now(),
): RoomSnapshot {
  return {
    code: room.code,
    hostId: room.hostId,
    phase: room.phase,
    mapId: room.mapId,
    modeSelection: room.modeSelection,
    activeMode: room.activeMode,
    toolsEnabled: room.toolsEnabled,
    monsterEnabled: room.monsterEnabled,
    extraMonstersEnabled: room.extraMonstersEnabled,
    monster: toMonsterSnapshot(room.monster),
    extraMonster: toExtraMonsterSnapshot(room.extraMonsters[0] ?? null),
    extraMonsters: toExtraMonsterSnapshots(room.extraMonsters),
    blackout: room.blackout,
    players: Array.from(room.players.values()).map((p) =>
      toPlayerSnapshot(p, now),
    ),
    doors: { ...room.doors },
    drawers: { ...room.drawers },
    wardrobesOccupied: { ...room.wardrobesOccupied },
    brokenProps: Array.from(room.brokenProps),
    bananas: room.bananas,
    keys: room.keys,
    keysCollected: room.keysCollected,
    keysRequired: room.keysRequired,
    generators: room.generators,
    generatorsOn: room.generatorsOn,
    generatorsRequired: room.generatorsRequired,
    toolPickups: room.toolPickups,
    puzzles: room.puzzles.map((p) => toPuzzlePublicState(p, now)),
    seekerId: room.seekerId,
    hideSeekPhase: room.hideSeekPhase,
    hideSeekEndsAt: room.hideSeekEndsAt,
    exitUnlocked: room.exitUnlocked,
    gate: room.gate
      ? {
          unlocked: room.gate.unlocked,
          open: room.gate.open,
          parts: room.gate.parts.map((pt) => ({ ...pt })),
        }
      : null,
    forestMission: room.forestMission
      ? cloneForestMission(room.forestMission)
      : null,
    houseEscape: room.houseEscape
      ? (() => {
          const cloned = cloneHouseEscape(room.houseEscape);
          const { keypadCode: _secret, ...pub } = cloned;
          void _secret;
          return pub;
        })()
      : null,
    endSummary: room.endSummary,
  };
}

export function isSongPlaying(room: SharedRoom, now = Date.now()): boolean {
  return (
    room.songStartedAt !== null &&
    now - room.songStartedAt < room.songDurationMs
  );
}

/**
 * Returns true if the room currently needs the 30 Hz simulation loop.
 * Keeping this false during empty/lobby/ended idle states prevents wasted CPU
 * on Cloudflare Durable Objects free tier.
 */
export function roomNeedsTickLoop(room: SharedRoom): boolean {
  if (room.players.size === 0) return false;
  return room.phase === 'exploring' || room.dirtyTick;
}

function pickRandomPatrolTarget(
  map: MapDefinition,
  curX: number,
  curY: number,
  curZ: number,
): { x: number; y: number; z: number } {
  const candidates = map.rooms.map((r) => ({
    x:
      (r.minX + r.maxX) / 2 +
      (Math.random() - 0.5) * Math.min(2.4, (r.maxX - r.minX) * 0.45),
    y: map.id === 'house' ? getHouseFloorY(r.floor ?? 0) : 0,
    z:
      (r.minZ + r.maxZ) / 2 +
      (Math.random() - 0.5) * Math.min(2.4, (r.maxZ - r.minZ) * 0.45),
  }));
  const far = candidates.filter((c) => Math.hypot(c.x - curX, c.y - curY, c.z - curZ) > 3.5);
  const pool = far.length > 0 ? far : candidates;
  const pick = pool[Math.floor(Math.random() * pool.length)] ?? { x: 0, y: 0, z: 0 };
  const safe = resolveCircleCollisionsForMap(map, pick.x, pick.z, CRAWLER_RADIUS, {}, pick.y);
  return { x: safe.x, y: pick.y, z: safe.z };
}

function captureReplayClip(room: SharedRoom, label: string): void {
  const frames = room.replayRing.slice(-20);
  if (frames.length > 0) {
    frames[frames.length - 1] = {
      ...frames[frames.length - 1],
      eventLabel: label,
    };
    room.lastClip = frames;
    room.lastClipTitleAr = label;
  }
}

function buildAwards(room: SharedRoom, now: number): PlayerRoundAward[] {
  const list = Array.from(room.players.values());
  for (const p of list) {
    if (p.hideStartedAt) {
      p.stats.hideSeconds += Math.round((now - p.hideStartedAt) / 1000);
      p.hideStartedAt = null;
    }
  }

  return list.map((p) => {
    const s = p.stats;
    let titleAr = 'المستكشف الشجاع';
    let subtitleAr = 'دخل المكان وطلع سليم';

    if (s.slips >= 2) {
      titleAr = 'ملك الزحلقة 🍌';
      subtitleAr = `اتزحلق ${s.slips} مرات بقشر الموز`;
    } else if (s.bananasThrown >= 2) {
      titleAr = 'عمّ المقالب 😂';
      subtitleAr = `رمى ${s.bananasThrown} قشر موز للصحاب`;
    } else if (s.puzzlesSolved >= 1) {
      titleAr = 'حلال الألغاز 🧠';
      subtitleAr = `حل ${s.puzzlesSolved} لغز للمجموعة`;
    } else if (s.mirrorScares >= 1) {
      titleAr = 'خبير المرايات 🪞';
      subtitleAr = `اتخض من المراية ${s.mirrorScares} مرة`;
    } else if (s.hideSeconds >= 15) {
      titleAr = 'بطل الدواليب 🚪';
      subtitleAr = `قعد مستخبي ${s.hideSeconds} ثانية`;
    } else if (s.propsBroken >= 2) {
      titleAr = 'المكسرجي 💥';
      subtitleAr = `كسر ${s.propsBroken} حاجات في المكان`;
    } else if (s.emotesSent >= 3) {
      titleAr = 'روح القعدة 👋';
      subtitleAr = `عمل ${s.emotesSent} إيموشنات`;
    } else if (s.keysFound >= 1) {
      titleAr = 'صاحب المفاتيح 🔑';
      subtitleAr = `جمع ${s.keysFound} مفتاح`;
    } else if (s.generatorsOn >= 1) {
      titleAr = 'باشمهندس النور ⚡';
      subtitleAr = `شغّل ${s.generatorsOn} مولد`;
    }

    return {
      playerId: p.id,
      name: p.name,
      color: p.color,
      titleAr,
      subtitleAr,
      stats: { ...s },
    };
  });
}

export function endRound(
  room: SharedRoom,
  reasonAr: string,
  won: boolean,
  transport: RoomTransport,
  now = Date.now(),
): void {
  if (room.phase === 'ended') return;
  room.phase = 'ended';
  room.songTriggerAt = null;
  room.nextBlackoutToggleAt = null;
  room.nextKeyRelocateAt = null;

  const summary: EndRoundSummary = {
    reasonAr,
    won,
    durationSec: Math.max(1, Math.round((now - room.roundStartedAt) / 1000)),
    awards: buildAwards(room, now),
    replayClip:
      room.lastClip.length > 0 ? room.lastClip : room.replayRing.slice(-18),
    replayEventTitleAr: room.lastClipTitleAr || 'ملخص آخر لحظات الجولة',
  };
  room.endSummary = summary;
  transport.onMetaChanged?.(room);
  transport.broadcast(room, { type: 'room:ended', summary });
}

function toPublicHouseEscape(
  state: HouseEscapeState,
): Omit<HouseEscapeState, 'keypadCode'> {
  const cloned = cloneHouseEscape(state);
  const { keypadCode: _secret, ...pub } = cloned;
  void _secret;
  return pub;
}

function checkExitUnlock(
  room: SharedRoom,
  transport: RoomTransport,
): boolean {
  const prev = room.exitUnlocked;
  let modeReady = true;
  if (room.activeMode === 'keys_generators') {
    modeReady =
      room.keysCollected >= room.keysRequired &&
      room.generatorsOn >= room.generatorsRequired;
  } else if (room.activeMode === 'friday_night') {
    modeReady = room.keysCollected >= room.keysRequired;
  }
  const locksReady = !room.houseEscape || isHouseEscapeComplete(room.houseEscape);
  room.exitUnlocked = modeReady && locksReady;
  if (!prev && room.exitUnlocked) {
    transport.broadcast(room, {
      type: 'room:notice',
      text: 'باب الخروج اتفتح! اجروا على المخرج!',
    });
  }
  return room.exitUnlocked;
}

function emitSoundWave(
  room: SharedRoom,
  transport: RoomTransport,
  source: SoundWaveSource,
  x: number,
  y: number,
  z: number,
  intensity = 1,
  ownerId?: string,
  force = false,
): void {
  const mode = getModeDefinition(room.activeMode);
  if (!force && !mode.soundWavesEnabled) return;
  const rule = mode.sounds[source];
  const maxRadius =
    rule && rule.enabled ? rule.maxRadius : source === 'door' ? 10 : 8;
  const duration = rule && rule.enabled ? rule.duration : 1.3;
  const color = rule && rule.enabled ? rule.color : '#f59e0b';

  const clampedIntensity = clamp(intensity, 0.25, 1.0);
  const wave: SoundWaveEvent = {
    id: crypto.randomUUID(),
    source,
    x: Number(x.toFixed(2)),
    y: Number(y.toFixed(2)),
    z: Number(z.toFixed(2)),
    maxRadius: Number((maxRadius * (0.65 + clampedIntensity * 0.35)).toFixed(2)),
    duration,
    intensity: Number(clampedIntensity.toFixed(2)),
    color,
    ownerId,
  };
  transport.broadcast(room, { type: 'sound:wave', wave });
}

function notifyMonsterSound(
  room: SharedRoom,
  transport: RoomTransport,
  x: number,
  z: number,
  priority: number,
  now = Date.now(),
  y = 0,
): void {
  if (room.phase !== 'exploring') return;
  if (room.extraMonsters.length > 0) {
    notifyExtraMonstersSound(room.extraMonsters, getRoomMap(room), x, y, z, priority, now);
  }
  const m = room.monster;
  if (!m.active) return;
  if (m.state === 'catching' || m.state === 'stunned') return;

  const floorDiff = room.mapId === 'house' ? Math.abs(getHouseFloorIndex(y) - getHouseFloorIndex(m.y)) : 0;
  const dist = Math.hypot(x - m.x, z - m.z) + floorDiff * 5.5;
  const hearingRange = priority >= 0.75 ? 34 : 24;
  if (dist > hearingRange) return;

  const stale = now - m.lastSoundAt > 2400;
  if (m.state === 'chase' && !stale && priority + 0.08 < m.lastSoundPriority) {
    return;
  }

  m.targetX = x;
  m.targetY = room.mapId === 'house' ? getHouseFloorY(getHouseFloorIndex(y)) : 0;
  m.targetZ = z;
  m.lastSoundPriority = priority;
  m.lastSoundAt = now;
  m.yaw = Math.atan2(x - m.x, z - m.z);

  if (m.state === 'patrol') {
    m.state = 'alert';
    m.alertUntil = now + CRAWLER_ALERT_PAUSE_MS;
    m.speed = 0;
    transport.broadcast(room, {
      type: 'monster:alert',
      x: Number(x.toFixed(2)),
      z: Number(z.toFixed(2)),
    });
  }
}

function stepMonsterAI(
  room: SharedRoom,
  map: MapDefinition,
  dt: number,
  transport: RoomTransport,
  now: number,
): boolean {
  const m = room.monster;
  if (room.phase !== 'exploring' || !m.active) return false;

  if (m.pendingEndAt !== null && now >= m.pendingEndAt) {
    m.pendingEndAt = null;
    endRound(room, 'الزحّاف مسك كل اللاعبين!', false, transport, now);
    return false;
  }

  if (m.state === 'catching') {
    m.speed = 0;
    if (now >= m.stateUntil) {
      m.state = 'patrol';
      const next = pickRandomPatrolTarget(map, m.x, m.y, m.z);
      m.targetX = next.x;
      m.targetY = next.y;
      m.targetZ = next.z;
    }
    return m.state !== m.lastBroadcastState;
  }

  if (m.state === 'stunned') {
    m.speed = 0;
    if (now >= m.stateUntil) {
      m.state = 'patrol';
    }
    return m.state !== m.lastBroadcastState;
  }

  if (m.state === 'alert') {
    m.speed = 0;
    if (now >= m.alertUntil) {
      m.state = 'chase';
    }
    return true;
  }

  // On the multi-floor House map, steer toward the connecting stair landing when changing floors
  let navX = m.targetX;
  let navZ = m.targetZ;
  const isHouse = map.id === 'house';
  if (isHouse) {
    const monsterFloor = getHouseFloorIndex(m.y);
    const targetFloor = getHouseFloorIndex(m.targetY);
    if (monsterFloor !== targetFloor) {
      const stair = getConnectingStair(monsterFloor, targetFloor);
      if (stair) {
        const cx = (stair.minX + stair.maxX) / 2;
        const goingUp = targetFloor > monsterFloor;
        const inLaneX = m.x >= stair.minX + 0.2 && m.x <= stair.maxX - 0.2;
        if (goingUp) {
          if (inLaneX && m.z <= stair.zBottom + 0.25 && m.z >= stair.zTop - 0.4) {
            navX = cx;
            navZ = stair.zTop - 1.0;
          } else {
            navX = cx;
            navZ = stair.zBottom + 0.75;
          }
        } else {
          if (inLaneX && m.z >= stair.zTop - 0.25 && m.z <= stair.zBottom + 0.4) {
            navX = cx;
            navZ = stair.zBottom + 1.0;
          } else {
            navX = cx;
            navZ = stair.zTop - 0.75;
          }
        }
      }
    }
  }

  const dx = navX - m.x;
  const dz = navZ - m.z;
  const distToNav = Math.hypot(dx, dz);
  const distToFinal = Math.hypot(m.targetX - m.x, m.targetZ - m.z);
  const sameFinalFloor = !isHouse || getHouseFloorIndex(m.y) === getHouseFloorIndex(m.targetY);

  if (sameFinalFloor && distToFinal < 0.9) {
    if (m.state === 'chase') {
      m.state = 'patrol';
      m.patrolWaitUntil = now + 900;
      m.lastSoundPriority = 0;
    }
    if (now >= m.patrolWaitUntil) {
      const next = pickRandomPatrolTarget(map, m.x, m.y, m.z);
      m.targetX = next.x;
      m.targetY = next.y;
      m.targetZ = next.z;
    }
    m.speed = 0;
  } else if (distToNav > 0.05) {
    const slowMult = now < m.slowUntil ? 0.5 : 1;
    const baseSpeed =
      m.state === 'chase' ? CRAWLER_CHASE_SPEED : CRAWLER_PATROL_SPEED;
    const moveSpeed = baseSpeed * slowMult;
    const step = Math.min(distToNav, moveSpeed * dt);
    const dirX = dx / distToNav;
    const dirZ = dz / distToNav;

    let next = resolveCircleCollisionsForMap(
      map,
      m.x + dirX * step,
      m.z + dirZ * step,
      CRAWLER_RADIUS,
      room.doors,
      m.y,
    );
    let moved = Math.hypot(next.x - m.x, next.z - m.z);

    if (moved < step * 0.35) {
      const baseAngle = Math.atan2(dirX, dirZ);
      const probes = [0.95, -0.95, 1.65, -1.65];
      let bestPos = next;
      let bestGain = moved;
      for (const offset of probes) {
        const ax = Math.sin(baseAngle + offset);
        const az = Math.cos(baseAngle + offset);
        const cand = resolveCircleCollisionsForMap(
          map,
          m.x + ax * step,
          m.z + az * step,
          CRAWLER_RADIUS,
          room.doors,
          m.y,
        );
        const g = Math.hypot(cand.x - m.x, cand.z - m.z);
        if (g > bestGain + 0.005) {
          bestGain = g;
          bestPos = cand;
        }
      }
      next = bestPos;
      moved = bestGain;
    }

    if (moved < step * 0.22) {
      m.stuckTimer += dt;
      if (m.stuckTimer > 1.2) {
        m.stuckTimer = 0;
        m.state = 'patrol';
        m.lastSoundPriority = 0;
        const alt = pickRandomPatrolTarget(map, m.x, m.y, m.z);
        m.targetX = alt.x;
        m.targetY = alt.y;
        m.targetZ = alt.z;
      }
    } else {
      m.stuckTimer = 0;
      const moveYaw = Math.atan2(next.x - m.x, next.z - m.z);
      let dYaw = moveYaw - m.yaw;
      while (dYaw > Math.PI) dYaw -= Math.PI * 2;
      while (dYaw < -Math.PI) dYaw += Math.PI * 2;
      m.yaw += dYaw * Math.min(1, dt * 8);
    }

    m.x = next.x;
    m.z = next.z;
    if (isHouse) {
      m.y = getHouseSurfaceY(m.x, m.z, m.y);
    } else {
      m.y = 0;
    }
    m.speed = moved / Math.max(0.001, dt);
  }

  // Catch check: blind — catches only if physically close on the same floor
  // Wardrobe hides players completely as long as they stay quiet.
  for (const p of room.players.values()) {
    if (p.caught) continue;
    if (Math.abs(p.y - m.y) > 1.85) continue;
    const isHidingQuiet =
      Boolean(p.hidingInWardrobeId) && now > p.loudInWardrobeUntil;
    if (isHidingQuiet) continue;

    const d = Math.hypot(p.x - m.x, p.z - m.z);
    const catchRange = p.hidingInWardrobeId ? 1.85 : CRAWLER_CATCH_DIST;
    if (d <= catchRange) {
      m.yaw = Math.atan2(p.x - m.x, p.z - m.z);
      m.state = 'catching';
      m.speed = 0;
      m.stateUntil = now + CRAWLER_CATCH_DURATION_MS;
      p.caught = true;
      p.moving = false;
      p.sprinting = false;
      if (p.hidingInWardrobeId) {
        const wid = p.hidingInWardrobeId;
        p.hidingInWardrobeId = null;
        if (p.hideStartedAt) {
          p.stats.hideSeconds += Math.round((now - p.hideStartedAt) / 1000);
          p.hideStartedAt = null;
        }
        if (room.wardrobesOccupied[wid] === p.id) {
          delete room.wardrobesOccupied[wid];
          transport.broadcast(room, {
            type: 'wardrobe:updated',
            wardrobeId: wid,
            playerId: null,
          });
        }
      }
      captureReplayClip(room, `الزحّاف مسك ${p.name}!`);
      transport.broadcast(room, {
        type: 'player:updated',
        player: toPlayerSnapshot(p, now),
      });
      transport.broadcast(room, {
        type: 'monster:catch',
        playerId: p.id,
        x: m.x,
        z: m.z,
      });
      transport.broadcast(room, {
        type: 'room:notice',
        text: `الزحّاف مسك ${p.name}!`,
      });

      const alive = Array.from(room.players.values()).filter((pl) => !pl.caught);
      if (alive.length === 0) {
        m.pendingEndAt = now + CRAWLER_CATCH_DURATION_MS + 350;
      }
      return true;
    }
  }

  return (
    m.state !== m.lastBroadcastState ||
    Math.hypot(m.x - m.lastBroadcastX, m.z - m.lastBroadcastZ) > 0.015 ||
    Math.abs(m.y - m.lastBroadcastY) > 0.02
  );
}

export function resetRoomForRound(
  room: SharedRoom,
  phase: 'lobby' | 'exploring',
  now = Date.now(),
): void {
  const map = getRoomMap(room);
  room.phase = phase;
  room.doors = createInitialDoors(map);
  room.drawers = createInitialDrawers(map);
  room.wardrobesOccupied = {};
  room.brokenProps.clear();
  room.bananas = [];
  room.blackout = false;
  room.endSummary = null;
  room.replayRing = [];
  room.lastClip = [];
  room.lastClipTitleAr = '';
  room.roundStartedAt = now;
  room.seekerId = null;
  room.hideSeekPhase = null;
  room.hideSeekEndsAt = null;
  room.songStartedAt = null;
  room.song2TriggerAt = null;
  room.songDurationMs = ROUND_SONG_DURATION_MS;

  const { keys, required: keysReq } = createInitialKeys(map, room.activeMode);
  room.keys = keys;
  room.keysCollected = 0;
  room.keysRequired = keysReq;

  const { generators, required: gensReq } = createInitialGenerators(map);
  room.generators = generators;
  room.generatorsOn = 0;
  room.generatorsRequired = gensReq;

  room.toolPickups = createInitialToolPickups(map);
  room.puzzles = createPuzzlesForMap(map.id);
  room.monster = createInitialMonster(
    map,
    phase === 'exploring' && isMonsterAllowed(room) && map.id !== 'forest',
  );
  room.extraMonsters =
    phase === 'exploring'
      ? pickExtraMonstersForMap(map, room.extraMonstersEnabled, room.activeMode)
      : [];
  room.houseEscape =
    map.id === 'house' && room.activeMode !== 'hide_seek'
      ? createInitialHouseEscape()
      : null;
  room.exitUnlocked =
    map.id !== 'forest' &&
    room.houseEscape === null &&
    room.activeMode !== 'keys_generators' &&
    room.activeMode !== 'friday_night';
  room.nextForestKnockAt = null;
  room.nextForestBellAt = null;

  if (map.id === 'forest') {
    const westPick =
      CEMETERY_GATE_PART_SPAWNS.west[
        Math.floor(Math.random() * CEMETERY_GATE_PART_SPAWNS.west.length)
      ];
    const eastPick =
      CEMETERY_GATE_PART_SPAWNS.east[
        Math.floor(Math.random() * CEMETERY_GATE_PART_SPAWNS.east.length)
      ];
    room.doors[CEMETERY_GATE_ID] = false;
    room.doors[CEMETERY_HOUSE_DOOR_ID] = false;
    room.gate = {
      unlocked: false,
      open: false,
      parts: [
        { ...westPick, collected: false },
        { ...eastPick, collected: false },
      ],
    };
    room.forestMission = createInitialForestMission();
  } else {
    room.gate = null;
    room.forestMission = null;
  }

  if (phase === 'exploring') {
    room.songTriggerAt = now + ROUND_SONG_DELAY_MS;
    room.song2TriggerAt = null;
    if (room.activeMode === 'friday_night') {
      room.nextBlackoutToggleAt = now + 22_000;
      room.nextKeyRelocateAt = now + 35_000;
    } else {
      room.nextBlackoutToggleAt = null;
      room.nextKeyRelocateAt = null;
    }
    if (room.activeMode === 'hide_seek' && room.players.size > 0) {
      const list = Array.from(room.players.values());
      const seeker = list[Math.floor(Math.random() * list.length)];
      room.seekerId = seeker.id;
      room.hideSeekPhase = 'hiding';
      room.hideSeekEndsAt = now + 25_000;
    }
  } else {
    room.songTriggerAt = null;
    room.song2TriggerAt = null;
    room.nextBlackoutToggleAt = null;
    room.nextKeyRelocateAt = null;
  }

  let idx = 0;
  for (const p of room.players.values()) {
    const sp = map.spawnPoints[idx % map.spawnPoints.length];
    idx++;
    p.x = sp.x;
    p.y = 0;
    p.z = sp.z;
    p.vx = 0;
    p.vy = 0;
    p.vz = 0;
    p.yaw = sp.yaw;
    p.pitch = 0;
    p.grounded = true;
    p.moving = false;
    p.sprinting = false;
    p.hidingInWardrobeId = null;
    p.hideStartedAt = null;
    p.toolCharges = TOOL_MAX_CHARGES[p.tool];
    p.emote = null;
    p.emoteUntil = 0;
    p.isSeeker = room.seekerId === p.id;
    p.found = false;
    p.caught = false;
    p.loudInWardrobeUntil = 0;
    p.stats = emptyStats();
  }
  room.dirtyTick = true;
}

export function handleRoomMessage(
  room: SharedRoom,
  player: SharedPlayer,
  msg: ClientMessage,
  transport: RoomTransport,
  now = Date.now(),
): void {
  const map = getRoomMap(room);

  switch (msg.type) {
    case 'room:setMode': {
      if (room.hostId !== player.id) return;
      if (!isValidModeSelection(msg.mode)) return;
      room.modeSelection = msg.mode;
      room.activeMode = msg.mode === 'random' ? room.activeMode : msg.mode;
      transport.onMetaChanged?.(room);
      transport.broadcast(room, {
        type: 'room:modeUpdated',
        modeSelection: room.modeSelection,
        activeMode: room.activeMode,
      });
      break;
    }

    case 'room:setMap': {
      if (room.hostId !== player.id || room.phase !== 'lobby') return;
      if (!isValidMapId(msg.mapId)) return;
      room.mapId = msg.mapId;
      resetRoomForRound(room, 'lobby', now);
      transport.onMetaChanged?.(room);
      transport.broadcast(room, { type: 'room:mapUpdated', mapId: room.mapId });
      transport.broadcast(room, {
        type: 'room:state',
        snapshot: toRoomSnapshot(room, now),
      });
      break;
    }

    case 'room:setToolsEnabled': {
      if (room.hostId !== player.id || room.phase !== 'lobby') return;
      room.toolsEnabled = Boolean(msg.enabled);
      transport.onMetaChanged?.(room);
      transport.broadcast(room, {
        type: 'room:toolsEnabledUpdated',
        enabled: room.toolsEnabled,
      });
      break;
    }

    case 'room:setMonsterEnabled': {
      if (room.hostId !== player.id || room.phase !== 'lobby') return;
      room.monsterEnabled = Boolean(msg.enabled);
      transport.onMetaChanged?.(room);
      transport.broadcast(room, {
        type: 'room:monsterEnabledUpdated',
        enabled: room.monsterEnabled,
      });
      break;
    }

    case 'room:setExtraMonstersEnabled': {
      if (room.hostId !== player.id || room.phase !== 'lobby') return;
      room.extraMonstersEnabled = Boolean(msg.enabled);
      transport.onMetaChanged?.(room);
      transport.broadcast(room, {
        type: 'room:extraMonstersEnabledUpdated',
        enabled: room.extraMonstersEnabled,
      });
      break;
    }

    case 'player:setTool': {
      if (room.phase !== 'lobby') return;
      const tool = sanitizeTool(msg.tool);
      player.tool = tool;
      player.toolCharges = TOOL_MAX_CHARGES[tool];
      transport.broadcast(room, {
        type: 'player:updated',
        player: toPlayerSnapshot(player, now),
      });
      break;
    }

    case 'room:start': {
      if (room.hostId === player.id && room.phase === 'lobby') {
        room.activeMode = resolveModeSelection(room.modeSelection);
        resetRoomForRound(room, 'exploring', now);
        transport.onMetaChanged?.(room);
        transport.broadcast(room, {
          type: 'room:state',
          snapshot: toRoomSnapshot(room, now),
        });
        if (room.mapId === 'forest' && room.forestMission) {
          transport.broadcast(room, {
            type: 'forest:updated',
            mission: cloneForestMission(room.forestMission),
            bannerAr: FOREST_STAGE_BANNERS_AR.gate,
          });
        }
        if (room.activeMode === 'hide_seek' && room.seekerId) {
          const seekerName = room.players.get(room.seekerId)?.name ?? 'لاعب';
          transport.broadcast(room, {
            type: 'room:notice',
            text: `الباحث هو: ${seekerName}! قدامكم 25 ثانية تستخبوا!`,
          });
        }
      }
      break;
    }

    case 'room:restart': {
      if (room.hostId !== player.id) return;
      resetRoomForRound(room, 'lobby', now);
      transport.onMetaChanged?.(room);
      transport.broadcast(room, {
        type: 'room:state',
        snapshot: toRoomSnapshot(room, now),
      });
      break;
    }

    case 'sound:voice': {
      if (room.phase !== 'exploring' || player.caught) return;
      const level = clamp(msg.level, 0, 1);
      const monsterThreshold = isSongPlaying(room, now)
        ? CRAWLER_VOICE_THRESHOLD_SONG
        : CRAWLER_VOICE_THRESHOLD;

      if (level >= monsterThreshold) {
        if (player.hidingInWardrobeId) {
          player.loudInWardrobeUntil = now + 4500;
        }
        notifyMonsterSound(
          room,
          transport,
          player.x,
          player.z,
          clamp(level * 1.15, 0.55, 1.0),
          now,
          player.y,
        );
      }

      const mode = getModeDefinition(room.activeMode);
      if (!mode.soundWavesEnabled || !mode.micLevelDetectionEnabled) return;
      if (level < 0.04) return;
      const rule = mode.sounds.voice;
      if (now - player.lastVoiceWaveAt < rule.cooldownMs) return;
      player.lastVoiceWaveAt = now;
      const scaled = clamp(0.35 + level * 0.9, 0.35, 1.0);
      emitSoundWave(
        room,
        transport,
        'voice',
        player.x,
        player.y + 1.35,
        player.z,
        scaled,
        player.id,
      );
      break;
    }

    case 'player:input': {
      if (player.caught) return;
      const refill = Math.min(
        0.2,
        Math.max(0, (now - player.lastBudgetRefill) / 1000),
      );
      player.simBudget = Math.min(0.28, player.simBudget + refill);
      player.lastBudgetRefill = now;

      const seq = Number.isFinite(msg.seq) ? Math.floor(msg.seq) : player.lastSeq;
      if (seq <= player.lastSeq && seq !== 1) return;

      const yaw = Number.isFinite(msg.yaw) ? msg.yaw : player.yaw;
      const pitch = clamp(msg.pitch, -1.25, 1.25);

      if (player.hidingInWardrobeId) {
        const wardrobe = map.wardrobes.find(
          (w) => w.id === player.hidingInWardrobeId,
        );
        if (wardrobe) {
          let deltaYaw = yaw - wardrobe.facingYaw;
          while (deltaYaw > Math.PI) deltaYaw -= Math.PI * 2;
          while (deltaYaw < -Math.PI) deltaYaw += Math.PI * 2;
          player.yaw = wardrobe.facingYaw + clamp(deltaYaw, -0.42, 0.42);
          player.pitch = clamp(pitch, -0.35, 0.35);
        }
        player.lastSeq = seq;
        player.lastInputAt = now;
        room.dirtyTick = true;
        break;
      }

      player.yaw = yaw;
      player.pitch = pitch;
      player.lastSeq = seq;
      player.lastInputAt = now;

      if (room.phase === 'exploring') {
        const requestedDt = clamp(msg.dt, 0.004, 0.055);
        const dt = Math.min(requestedDt, player.simBudget);
        if (dt > 0.001) {
          player.simBudget -= dt;
          stepPlayerPhysics(
            player,
            {
              moveX: clamp(msg.moveX, -1, 1),
              moveZ: clamp(msg.moveZ, -1, 1),
              yaw,
              sprint: Boolean(msg.sprint),
              jumpPressed: Boolean(msg.jump),
            },
            dt,
            room.doors,
            map,
          );
          room.dirtyTick = true;

          const mode = getModeDefinition(room.activeMode);
          if (mode.soundWavesEnabled && player.grounded && player.sprinting) {
            if (now - player.lastSprintWaveAt >= mode.sounds.sprint.cooldownMs) {
              player.lastSprintWaveAt = now;
              emitSoundWave(
                room,
                transport,
                'sprint',
                player.x,
                player.y + 0.12,
                player.z,
                0.88,
                player.id,
              );
            }
          }
          if (player.grounded && player.sprinting) {
            notifyMonsterSound(room, transport, player.x, player.z, 0.62, now, player.y);
          }
        }
      }
      break;
    }

    case 'player:flashlight': {
      player.flashlightOn = Boolean(msg.on);
      room.dirtyTick = true;
      break;
    }

    case 'drawer:toggle': {
      if (player.hidingInWardrobeId) return;
      const drawer = map.drawers?.find((d) => d.id === msg.drawerId);
      if (!drawer) return;
      const drawerY = map.id === 'house' ? getHouseFloorY(drawer.floor ?? 0) : 0;
      if (Math.abs(player.y - drawerY) > 2.2) return;
      const dist = Math.hypot(player.x - drawer.x, player.z - drawer.z);
      if (dist > DRAWER_INTERACT_DIST + 0.9) return;
      const nextOpen = !room.drawers[drawer.id];
      room.drawers[drawer.id] = nextOpen;
      transport.broadcast(room, {
        type: 'drawer:updated',
        drawerId: drawer.id,
        open: nextOpen,
      });
      break;
    }

    case 'door:toggle': {
      if (player.hidingInWardrobeId) return;
      const door = map.doors.find((d) => d.id === msg.doorId);
      if (!door) return;
      const doorY = map.id === 'house' ? getHouseFloorY(door.floor ?? 0) : 0;
      if (Math.abs(player.y - doorY) > 2.2) return;
      const dist = Math.hypot(player.x - door.x, player.z - door.z);
      if (dist > DOOR_INTERACT_DIST + 0.7) return;

      if (door.id === CEMETERY_GATE_ID && room.gate && !room.gate.unlocked) {
        transport.sendToPlayer(player.id, {
          type: 'room:notice',
          text: 'البوابة مقفولة! دوّروا على جزئين المفتاح برا السور.',
        });
        return;
      }

      if (door.id === CEMETERY_HOUSE_DOOR_ID && room.forestMission) {
        const fm = room.forestMission;
        if (!fm.cottageUnlocked) {
          transport.sendToPlayer(player.id, {
            type: 'room:notice',
            text: 'الباب مقفول! دوّروا على القبر المفقود الأول.',
          });
          return;
        }
        if (fm.cottageTrapped && !fm.exitKeyFound) {
          transport.sendToPlayer(player.id, {
            type: 'room:notice',
            text: 'الباب اتقفل! ولّعوا الشمعة وحلّوا صور العيلة وطلعوا المفتاح من الخزنة.',
          });
          return;
        }
      }

      const nextOpen = !room.doors[door.id];
      room.doors[door.id] = nextOpen;
      if (door.id === CEMETERY_GATE_ID && room.gate) {
        room.gate.open = nextOpen;
        transport.broadcast(room, { type: 'gate:updated', gate: room.gate });
      }
      if (
        door.id === CEMETERY_HOUSE_DOOR_ID &&
        nextOpen &&
        room.forestMission &&
        room.forestMission.cottageTrapped &&
        room.forestMission.exitKeyFound
      ) {
        const fm = room.forestMission;
        fm.cottageTrapped = false;
        fm.cottageEscaped = true;
        fm.cottageBlackout = false;
        fm.cottageMonsterSpawnAt = null;
        fm.stage = 'generators';
        fm.objectiveAr = FOREST_STAGE_BANNERS_AR.generators;
        room.nextForestKnockAt = null;
        const bellman = fm.creatures.find((c) => c.id === 'bellman-1');
        if (bellman) bellman.active = true;
        room.nextForestBellAt = now + 4_500;
        transport.broadcast(room, {
          type: 'forest:updated',
          mission: cloneForestMission(fm),
          bannerAr: FOREST_STAGE_BANNERS_AR.generators,
          soundEvent: 'unlock',
        });
      }
      if (!nextOpen) {
        for (const p of room.players.values()) {
          if (p.hidingInWardrobeId) continue;
          const resolved = resolveCircleCollisionsForMap(
            map,
            p.x,
            p.z,
            PLAYER_RADIUS,
            room.doors,
            p.y,
          );
          p.x = resolved.x;
          p.z = resolved.z;
        }
        room.dirtyTick = true;
      }
      transport.broadcast(room, {
        type: 'door:updated',
        doorId: door.id,
        open: nextOpen,
      });
      emitSoundWave(room, transport, 'door', door.x, doorY + 1.0, door.z, 1.0, player.id);
      notifyMonsterSound(room, transport, door.x, door.z, 0.68, now, doorY);
      break;
    }

    case 'gate:pickup': {
      if (room.phase !== 'exploring' || !room.gate || room.gate.unlocked) return;
      if (player.hidingInWardrobeId || player.caught) return;
      const part = room.gate.parts.find((pt) => pt.id === msg.partId && !pt.collected);
      if (!part) return;
      if (Math.hypot(player.x - part.x, player.z - part.z) > 3.2) return;

      part.collected = true;
      const collectedCount = room.gate.parts.filter((pt) => pt.collected).length;
      if (collectedCount >= room.gate.parts.length) {
        room.gate.unlocked = true;
        room.gate.open = true;
        room.doors[CEMETERY_GATE_ID] = true;
        transport.broadcast(room, {
          type: 'gate:updated',
          gate: {
            unlocked: true,
            open: true,
            parts: room.gate.parts.map((pt) => ({ ...pt })),
          },
        });
        transport.broadcast(room, {
          type: 'door:updated',
          doorId: CEMETERY_GATE_ID,
          open: true,
        });
        transport.broadcast(room, {
          type: 'room:notice',
          text: 'البوابة اتفتحت!',
        });
        if (room.forestMission && room.forestMission.stage === 'gate') {
          room.forestMission.stage = 'lanterns';
          room.forestMission.objectiveAr = FOREST_STAGE_BANNERS_AR.lanterns;
          transport.broadcast(room, {
            type: 'forest:updated',
            mission: cloneForestMission(room.forestMission),
            bannerAr: FOREST_STAGE_BANNERS_AR.lanterns,
            soundEvent: 'unlock',
          });
        }
        emitSoundWave(room, transport, 'door', 0, 1.4, 12.2, 1.0, player.id, true);
        notifyMonsterSound(room, transport, 0, 12.2, 0.8, now);
      } else {
        transport.broadcast(room, {
          type: 'gate:updated',
          gate: {
            unlocked: false,
            open: false,
            parts: room.gate.parts.map((pt) => ({ ...pt })),
          },
        });
        transport.broadcast(room, {
          type: 'room:notice',
          text: 'لقيت جزء من مفتاح البوابة! فاضل جزء واحد.',
        });
      }
      break;
    }

    case 'forest:lightLantern': {
      const fm = room.forestMission;
      if (room.phase !== 'exploring' || !fm || fm.stage !== 'lanterns') return;
      if (player.caught || player.hidingInWardrobeId) return;
      const lantern = fm.lanterns.find((l) => l.id === msg.lanternId && !l.lit);
      if (!lantern) return;
      if (Math.hypot(player.x - lantern.x, player.z - lantern.z) > 3.2) return;
      lantern.lit = true;
      const litCount = fm.lanterns.filter((l) => l.lit).length;
      if (litCount >= fm.lanterns.length) {
        fm.stage = 'missing_grave';
        fm.objectiveAr = FOREST_STAGE_BANNERS_AR.missing_grave;
        for (const c of fm.creatures) {
          if (c.kind === 'wolf') c.active = true;
        }
        transport.broadcast(room, {
          type: 'forest:updated',
          mission: cloneForestMission(fm),
          bannerAr: FOREST_STAGE_BANNERS_AR.missing_grave,
          soundEvent: 'wolf',
        });
      } else {
        transport.broadcast(room, {
          type: 'forest:updated',
          mission: cloneForestMission(fm),
          soundEvent: 'lantern',
        });
        transport.broadcast(room, {
          type: 'room:notice',
          text: `ولّعتم فانوس (${litCount}/${fm.lanterns.length})`,
        });
      }
      break;
    }

    case 'forest:readGraveNote': {
      const fm = room.forestMission;
      if (room.phase !== 'exploring' || !fm) return;
      if (player.caught || player.hidingInWardrobeId) return;
      if (Math.hypot(player.x - fm.graveNotePos.x, player.z - fm.graveNotePos.z) > 3.4) return;
      if (!fm.graveNoteRead) {
        fm.graveNoteRead = true;
        transport.broadcast(room, {
          type: 'forest:updated',
          mission: cloneForestMission(fm),
        });
        transport.broadcast(room, {
          type: 'room:notice',
          text: `الاسم المكتوب في الورقة: ${fm.missingGraveNameAr}`,
        });
      }
      break;
    }

    case 'forest:inspectGrave': {
      const fm = room.forestMission;
      if (room.phase !== 'exploring' || !fm || fm.stage !== 'missing_grave') return;
      if (player.caught || player.hidingInWardrobeId) return;
      const idx = Math.floor(msg.graveIndex);
      const grave = CEMETERY_GRAVES[idx];
      if (!grave) return;
      if (Math.hypot(player.x - grave.x, player.z - grave.z) > 3.1) return;
      if (idx === fm.missingGraveIndex) {
        fm.missingGraveFound = true;
        fm.cottageUnlocked = true;
        fm.stage = 'cottage_enter';
        fm.objectiveAr = FOREST_STAGE_BANNERS_AR.cottage_enter;
        room.doors[CEMETERY_HOUSE_DOOR_ID] = true;
        transport.broadcast(room, {
          type: 'door:updated',
          doorId: CEMETERY_HOUSE_DOOR_ID,
          open: true,
        });
        transport.broadcast(room, {
          type: 'forest:updated',
          mission: cloneForestMission(fm),
          bannerAr: FOREST_STAGE_BANNERS_AR.cottage_enter,
          soundEvent: 'dig',
        });
      } else {
        transport.sendToPlayer(player.id, {
          type: 'room:notice',
          text: 'ده مش القبر المطلوب… كمّلوا تدوير.',
        });
      }
      break;
    }

    case 'forest:pickupMatches': {
      const fm = room.forestMission;
      if (room.phase !== 'exploring' || !fm || !fm.cottageTrapped || fm.matchesFound) return;
      if (player.caught || player.hidingInWardrobeId) return;
      if (Math.hypot(player.x - fm.matchesPos.x, player.z - fm.matchesPos.z) > 3.2) return;
      fm.matchesFound = true;
      transport.broadcast(room, {
        type: 'forest:updated',
        mission: cloneForestMission(fm),
        soundEvent: 'lantern',
      });
      transport.broadcast(room, {
        type: 'room:notice',
        text: 'لقيتوا علبة الكبريت! ولّعوا الشمعة على الترابيزة.',
      });
      break;
    }

    case 'forest:lightCandle': {
      const fm = room.forestMission;
      if (room.phase !== 'exploring' || !fm || !fm.cottageTrapped || fm.candleLit) return;
      if (player.caught || player.hidingInWardrobeId) return;
      if (!fm.matchesFound) {
        transport.sendToPlayer(player.id, {
          type: 'room:notice',
          text: 'محتاجين علبة الكبريت المتخبية في البيت الأول!',
        });
        return;
      }
      if (Math.hypot(player.x - CEMETERY_HOUSE_PROPS.candle.x, player.z - CEMETERY_HOUSE_PROPS.candle.z) > 3.2) return;
      fm.candleLit = true;
      transport.broadcast(room, {
        type: 'forest:updated',
        mission: cloneForestMission(fm),
        soundEvent: 'candle',
      });
      transport.broadcast(room, {
        type: 'room:notice',
        text: 'الشمعة ولعت! دلوقتي رتّبوا صور العيلة على الحيطة.',
      });
      break;
    }

    case 'forest:solvePortraits': {
      const fm = room.forestMission;
      if (room.phase !== 'exploring' || !fm || !fm.cottageTrapped || fm.portraitsSolved) return;
      if (player.caught || player.hidingInWardrobeId) return;
      if (Math.hypot(player.x - CEMETERY_HOUSE_PROPS.portraits.x, player.z - CEMETERY_HOUSE_PROPS.portraits.z) > 3.6) return;
      const order = Array.isArray(msg.order) ? msg.order : [];
      if (order.length === 3 && order[0] === 0 && order[1] === 1 && order[2] === 2) {
        fm.portraitsSolved = true;
        transport.broadcast(room, {
          type: 'forest:updated',
          mission: cloneForestMission(fm),
          soundEvent: 'portraits',
        });
        transport.broadcast(room, {
          type: 'room:notice',
          text: `الصور اترتبت صح! كود الخزنة: ${fm.safeCode}`,
        });
      } else {
        transport.sendToPlayer(player.id, {
          type: 'room:notice',
          text: 'ترتيب الصور غلط… رتّبوهم من الأقدم للأحدث.',
        });
      }
      break;
    }

    case 'forest:openSafe': {
      const fm = room.forestMission;
      if (room.phase !== 'exploring' || !fm || !fm.cottageTrapped || fm.safeOpened) return;
      if (player.caught || player.hidingInWardrobeId) return;
      if (Math.hypot(player.x - CEMETERY_HOUSE_PROPS.safe.x, player.z - CEMETERY_HOUSE_PROPS.safe.z) > 3.4) return;
      const cleaned = String(msg.code ?? '').trim();
      if (cleaned === fm.safeCode) {
        fm.safeOpened = true;
        fm.exitKeyFound = true;
        fm.portraitsSolved = true;
        transport.broadcast(room, {
          type: 'forest:updated',
          mission: cloneForestMission(fm),
          soundEvent: 'safe',
        });
        transport.broadcast(room, {
          type: 'room:notice',
          text: 'الخزنة اتفتحت وأخدتم مفتاح الباب! اجروا برّا البيت!',
        });
      } else {
        transport.sendToPlayer(player.id, {
          type: 'room:notice',
          text: 'الكود غلط! شوفوه بعد ترتيب الصور أو من الشباك.',
        });
      }
      break;
    }

    case 'wardrobe:toggle': {
      const wardrobe = map.wardrobes.find((w) => w.id === msg.wardrobeId);
      if (!wardrobe) return;
      const wardrobeY = map.id === 'house' ? getHouseFloorY(wardrobe.floor ?? 0) : 0;

      if (player.hidingInWardrobeId === wardrobe.id) {
        player.hidingInWardrobeId = null;
        if (player.hideStartedAt) {
          player.stats.hideSeconds += Math.round(
            (now - player.hideStartedAt) / 1000,
          );
          player.hideStartedAt = null;
        }
        if (room.wardrobesOccupied[wardrobe.id] === player.id) {
          delete room.wardrobesOccupied[wardrobe.id];
        }
        const exitPos = getWardrobeFrontPosition(wardrobe);
        const resolved = resolveCircleCollisionsForMap(
          map,
          exitPos.x,
          exitPos.z,
          PLAYER_RADIUS,
          room.doors,
          wardrobeY,
        );
        player.x = resolved.x;
        player.y = wardrobeY;
        player.z = resolved.z;
        player.vx = 0;
        player.vy = 0;
        player.vz = 0;
        player.grounded = true;
        player.yaw = wardrobe.facingYaw;
        player.pitch = 0;
        room.dirtyTick = true;
        transport.broadcast(room, {
          type: 'wardrobe:updated',
          wardrobeId: wardrobe.id,
          playerId: null,
        });
        return;
      }

      if (player.hidingInWardrobeId) return;
      if (room.wardrobesOccupied[wardrobe.id]) {
        transport.sendToPlayer(player.id, {
          type: 'error',
          message: 'الدولاب مشغول بالفعل.',
        });
        return;
      }

      if (Math.abs(player.y - wardrobeY) > 2.2) return;
      const dist = Math.hypot(player.x - wardrobe.x, player.z - wardrobe.z);
      if (dist > WARDROBE_INTERACT_DIST + 0.7) return;

      player.hidingInWardrobeId = wardrobe.id;
      player.hideStartedAt = now;
      room.wardrobesOccupied[wardrobe.id] = player.id;
      const inside = getWardrobeInsidePosition(wardrobe);
      player.x = inside.x;
      player.y = wardrobeY;
      player.z = inside.z;
      player.vx = 0;
      player.vy = 0;
      player.vz = 0;
      player.grounded = true;
      player.yaw = wardrobe.facingYaw;
      player.pitch = 0;
      player.moving = false;
      player.sprinting = false;
      room.dirtyTick = true;
      transport.broadcast(room, {
        type: 'wardrobe:updated',
        wardrobeId: wardrobe.id,
        playerId: player.id,
      });
      break;
    }

    case 'prop:break': {
      if (room.phase !== 'exploring' || room.brokenProps.has(msg.propId)) return;
      const prop = map.props.find((pr) => pr.id === msg.propId);
      if (!prop) return;
      if (Math.abs(player.y - prop.y) > 2.4) return;
      if (Math.hypot(player.x - prop.x, player.z - prop.z) > 3.6) return;
      room.brokenProps.add(prop.id);
      player.stats.propsBroken += 1;
      transport.broadcast(room, {
        type: 'prop:broken',
        propId: prop.id,
        x: prop.x,
        y: prop.y,
        z: prop.z,
        material: prop.material,
      });
      emitSoundWave(
        room,
        transport,
        'door',
        prop.x,
        prop.y,
        prop.z,
        0.95,
        player.id,
        room.activeMode === 'blind_monster' || room.activeMode === 'friday_night',
      );
      notifyMonsterSound(room, transport, prop.x, prop.z, 0.85, now, prop.y);
      break;
    }

    case 'banana:throw': {
      if (room.phase !== 'exploring' || player.hidingInWardrobeId) return;
      if (room.bananas.length >= 16) room.bananas.shift();
      const fx = -Math.sin(player.yaw);
      const fz = -Math.cos(player.yaw);
      const placed = resolveCircleCollisionsForMap(
        map,
        player.x + fx * 1.4,
        player.z + fz * 1.4,
        0.25,
        room.doors,
      );
      const banana: BananaState = {
        id: crypto.randomUUID(),
        x: Number(placed.x.toFixed(2)),
        z: Number(placed.z.toFixed(2)),
        ownerId: player.id,
        placedAt: now,
      };
      room.bananas.push(banana);
      player.stats.bananasThrown += 1;
      transport.broadcast(room, { type: 'banana:added', banana });
      break;
    }

    case 'banana:slip': {
      const idx = room.bananas.findIndex((b) => b.id === msg.bananaId);
      if (idx === -1) return;
      const banana = room.bananas[idx];
      room.bananas.splice(idx, 1);
      player.stats.slips += 1;
      captureReplayClip(room, `${player.name} اتزحلق على قشر موز! 🍌`);
      transport.broadcast(room, {
        type: 'banana:removed',
        bananaId: banana.id,
        slippedById: player.id,
        x: banana.x,
        z: banana.z,
      });
      break;
    }

    case 'emote:send': {
      if (!VALID_EMOTES.has(msg.emote)) return;
      const until = now + 2600;
      player.emote = msg.emote;
      player.emoteUntil = until;
      player.stats.emotesSent += 1;
      transport.broadcast(room, {
        type: 'emote:shown',
        playerId: player.id,
        emote: msg.emote,
        until,
      });
      break;
    }

    case 'mirror:scare': {
      player.stats.mirrorScares += 1;
      captureReplayClip(room, `${player.name} اتخض من المراية! 🪞`);
      break;
    }

    case 'key:pickup': {
      if (room.phase !== 'exploring') return;
      const key = room.keys.find((k) => k.id === msg.keyId && !k.collected);
      if (!key) return;
      if (key.drawerId && !room.drawers[key.drawerId]) return;
      if (Math.abs(player.y - key.y) > 2.4) return;
      if (Math.hypot(player.x - key.x, player.z - key.z) > 3.2) return;
      key.collected = true;
      room.keysCollected += 1;
      player.stats.keysFound += 1;
      const exitUnlocked = checkExitUnlock(room, transport);
      transport.broadcast(room, {
        type: 'key:updated',
        keys: room.keys,
        collected: room.keysCollected,
        required: room.keysRequired,
        exitUnlocked,
      });
      break;
    }

    case 'generator:toggle': {
      if (room.phase !== 'exploring') return;
      const gen = room.generators.find((g) => g.id === msg.generatorId);
      if (!gen || gen.on) return;
      if (Math.abs(player.y) > 2.2) return;
      if (Math.hypot(player.x - gen.x, player.z - gen.z) > 3.2) return;
      gen.on = true;
      room.generatorsOn += 1;
      player.stats.generatorsOn += 1;
      const exitUnlocked = checkExitUnlock(room, transport);
      transport.broadcast(room, {
        type: 'generator:updated',
        generators: room.generators,
        onCount: room.generatorsOn,
        required: room.generatorsRequired,
        exitUnlocked,
      });
      if (
        room.forestMission &&
        room.forestMission.stage === 'generators' &&
        room.generatorsOn >= room.generatorsRequired
      ) {
        room.forestMission.stage = 'escape';
        room.forestMission.objectiveAr = FOREST_STAGE_BANNERS_AR.escape;
        room.exitUnlocked = true;
        transport.broadcast(room, {
          type: 'forest:updated',
          mission: cloneForestMission(room.forestMission),
          bannerAr: FOREST_STAGE_BANNERS_AR.escape,
          soundEvent: 'unlock',
        });
      }
      emitSoundWave(room, transport, 'door', gen.x, 1.0, gen.z, 1.0, player.id);
      break;
    }

    case 'puzzle:part': {
      if (room.phase !== 'exploring') return;
      const pz = room.puzzles.find((p) => p.def.id === msg.puzzleId);
      if (!pz || pz.solved) return;
      const part = pz.def.secondaryPoints?.find((pt) => pt.id === msg.partId);
      if (!part) return;
      if (Math.hypot(player.x - part.x, player.z - part.z) > 3.5) return;

      let solvedNow = false;
      if (pz.def.kind === 'dual_button') {
        pz.partPressTimes[part.id] = now;
        const allPressed = (pz.def.secondaryPoints ?? []).every(
          (pt) => now - (pz.partPressTimes[pt.id] ?? 0) < DUAL_BUTTON_HOLD_MS,
        );
        if (allPressed) {
          pz.solved = true;
          solvedNow = true;
        }
      } else {
        pz.collectedParts.add(part.id);
        if (pz.collectedParts.size >= (pz.def.secondaryPoints?.length ?? 1)) {
          pz.solved = true;
          solvedNow = true;
        }
      }

      if (solvedNow) {
        player.stats.puzzlesSolved += 1;
        if (pz.def.grantsKey) {
          room.keysCollected += 1;
          checkExitUnlock(room, transport);
        }
      }

      transport.broadcast(room, {
        type: 'puzzle:updated',
        puzzle: toPuzzlePublicState(pz, now),
        solvedNow,
        keysCollected: room.keysCollected,
        exitUnlocked: room.exitUnlocked,
      });
      break;
    }

    case 'puzzle:submit': {
      if (room.phase !== 'exploring') return;
      const pz = room.puzzles.find((p) => p.def.id === msg.puzzleId);
      if (!pz || pz.solved) return;
      const ok = validatePuzzleSubmission(pz, String(msg.answer || ''));
      if (ok) {
        pz.solved = true;
        player.stats.puzzlesSolved += 1;
        if (pz.def.grantsKey) {
          room.keysCollected += 1;
          checkExitUnlock(room, transport);
        }
        transport.broadcast(room, {
          type: 'puzzle:updated',
          puzzle: toPuzzlePublicState(pz, now),
          solvedNow: true,
          keysCollected: room.keysCollected,
          exitUnlocked: room.exitUnlocked,
        });
      } else {
        emitSoundWave(
          room,
          transport,
          'door',
          pz.def.x,
          pz.def.y,
          pz.def.z,
          1.0,
          player.id,
          true,
        );
        transport.sendToPlayer(player.id, {
          type: 'puzzle:updated',
          puzzle: toPuzzlePublicState(pz, now),
          wrongNow: true,
        });
      }
      break;
    }

    case 'tool:use': {
      if (room.phase !== 'exploring' || !room.toolsEnabled) return;
      if (player.toolCharges <= 0) {
        transport.sendToPlayer(player.id, {
          type: 'room:notice',
          text: 'أداتك خلصت! دوّر على شحن متوزع في المكان.',
        });
        return;
      }
      player.toolCharges -= 1;
      transport.broadcast(room, {
        type: 'tool:used',
        playerId: player.id,
        tool: player.tool,
        x: player.x,
        y: 1.0,
        z: player.z,
        chargesLeft: player.toolCharges,
      });
      if (player.tool === 'alarm') {
        emitSoundWave(
          room,
          transport,
          'door',
          player.x,
          player.y + 1.0,
          player.z,
          1.0,
          player.id,
          true,
        );
        notifyMonsterSound(room, transport, player.x, player.z, 1.0, now, player.y);
      } else if (player.tool === 'pan' && room.monster.active) {
        if (
          Math.abs(player.y - room.monster.y) <= 2.2 &&
          Math.hypot(player.x - room.monster.x, player.z - room.monster.z) <= 3.4
        ) {
          room.monster.state = 'stunned';
          room.monster.stateUntil = now + 2200;
          transport.broadcast(room, {
            type: 'room:notice',
            text: `${player.name} دوّخ الزحّاف بالمقلاية!`,
          });
        }
      } else if (player.tool === 'water_gun' && room.monster.active) {
        if (
          Math.abs(player.y - room.monster.y) <= 2.2 &&
          Math.hypot(player.x - room.monster.x, player.z - room.monster.z) <= 5.6
        ) {
          room.monster.slowUntil = now + 4000;
          transport.broadcast(room, {
            type: 'room:notice',
            text: `${player.name} بطّأ الزحّاف بمسدس المية!`,
          });
        }
      }
      room.dirtyTick = true;
      break;
    }

    case 'tool:pickup': {
      if (room.phase !== 'exploring' || !room.toolsEnabled) return;
      const pickup = room.toolPickups.find(
        (t) => t.id === msg.pickupId && t.available,
      );
      if (!pickup) return;
      if (Math.abs(player.y - (pickup.y ?? 0)) > 2.4) return;
      if (Math.hypot(player.x - pickup.x, player.z - pickup.z) > 3.0) return;
      const maxC = TOOL_MAX_CHARGES[player.tool];
      if (player.toolCharges >= maxC) {
        transport.sendToPlayer(player.id, {
          type: 'room:notice',
          text: 'أداتك مشحونة على الآخر!',
        });
        return;
      }
      pickup.available = false;
      player.toolCharges = Math.min(maxC, player.toolCharges + 1);
      transport.broadcast(room, {
        type: 'tool:pickupsUpdated',
        pickups: room.toolPickups,
      });
      transport.sendToPlayer(player.id, {
        type: 'player:updated',
        player: toPlayerSnapshot(player, now),
      });
      room.dirtyTick = true;
      break;
    }

    case 'hideSeek:tag': {
      if (room.phase !== 'exploring' || room.activeMode !== 'hide_seek') return;
      if (player.id !== room.seekerId) return;
      const target = room.players.get(msg.targetId);
      if (!target || target.id === player.id || target.found) return;
      if (Math.abs(player.y - target.y) > 2.2) return;
      if (Math.hypot(player.x - target.x, player.z - target.z) > 3.2) return;
      target.found = true;
      releasePlayerWardrobe(room, target, transport, now);
      transport.broadcast(room, {
        type: 'player:updated',
        player: toPlayerSnapshot(target, now),
      });
      transport.broadcast(room, {
        type: 'room:notice',
        text: `${player.name} لقى ${target.name}!`,
      });
      const remaining = Array.from(room.players.values()).filter(
        (p) => !p.isSeeker && !p.found,
      );
      if (remaining.length === 0) {
        endRound(
          room,
          `${player.name} لقى كل اللاعبين في الاستغماية!`,
          true,
          transport,
          now,
        );
      }
      break;
    }

    case 'houseEscape:pickup': {
      if (room.phase !== 'exploring' || !room.houseEscape) return;
      const item = room.houseEscape.items.find((it) => it.id === msg.itemId && !it.collected);
      if (!item) return;
      if (item.drawerId && !room.drawers[item.drawerId]) return;
      if (Math.abs(player.y - item.y) > 2.4) return;
      if (Math.hypot(player.x - item.x, player.z - item.z) > 3.2) return;
      item.collected = true;
      item.collectedByName = player.name;
      transport.broadcast(room, {
        type: 'houseEscape:updated',
        state: toPublicHouseEscape(room.houseEscape),
        bannerAr: `${player.name} لقى ${item.nameAr}!`,
      });
      break;
    }

    case 'houseEscape:readCodeNote': {
      if (room.phase !== 'exploring' || !room.houseEscape) return;
      const note = room.houseEscape.codeNote;
      if (note.drawerId && !room.drawers[note.drawerId]) return;
      if (Math.abs(player.y - note.y) > 2.4) return;
      if (Math.hypot(player.x - note.x, player.z - note.z) > 3.2) return;
      transport.sendToPlayer(player.id, {
        type: 'houseEscape:codeNote',
        code: room.houseEscape.keypadCode,
        titleAr: note.titleAr,
      });
      break;
    }

    case 'houseEscape:unlockLock': {
      if (room.phase !== 'exploring' || !room.houseEscape) return;
      if (Math.abs(player.y) > 2.4) return;
      if (Math.hypot(player.x - map.exitDoor.x, player.z - map.exitDoor.z) > 4.2) return;

      const res = tryUnlockHouseEscapeLock(room.houseEscape, msg.lockId, msg.code);
      if (!res.ok) {
        if (res.errorAr) {
          transport.sendToPlayer(player.id, {
            type: 'room:notice',
            text: res.errorAr,
          });
          if (msg.lockId === 'keypad') {
            emitSoundWave(
              room,
              transport,
              'door',
              map.exitDoor.x,
              1.4,
              map.exitDoor.z - 0.5,
              0.9,
              player.id,
              true,
            );
            notifyMonsterSound(room, transport, map.exitDoor.x, map.exitDoor.z - 0.5, 0.72, now, 0);
          }
        }
        return;
      }

      // Loud metallic/wood drop sound that the blind Crawler hears immediately!
      emitSoundWave(
        room,
        transport,
        'door',
        map.exitDoor.x,
        1.4,
        map.exitDoor.z - 0.5,
        1.0,
        player.id,
        true,
      );
      notifyMonsterSound(room, transport, map.exitDoor.x, map.exitDoor.z - 0.5, 1.0, now, 0);

      checkExitUnlock(room, transport);
      const meta = HOUSE_ESCAPE_LOCK_META[msg.lockId];
      const bannerAr = res.unlockedAll
        ? `${meta.doneAr} الخمس أقفال اتفتحوا — اهربوا من الباب!`
        : `${player.name}: ${meta.doneAr}`;
      transport.broadcast(room, {
        type: 'houseEscape:updated',
        state: toPublicHouseEscape(room.houseEscape),
        unlockedLockId: msg.lockId,
        bannerAr,
      });
      break;
    }

    case 'exit:escape': {
      if (room.phase !== 'exploring') return;
      if (room.forestMission && room.forestMission.stage !== 'escape') {
        transport.sendToPlayer(player.id, {
          type: 'room:notice',
          text: 'كمّلوا مهمات الغابة الأول عشان تفتح بوابة ورا الكوخ!',
        });
        return;
      }
      if (!room.exitUnlocked) {
        const parts: string[] = [];
        if (room.houseEscape && !isHouseEscapeComplete(room.houseEscape)) {
          parts.push(...getHouseEscapeMissingLabels(room.houseEscape));
        }
        if ((room.activeMode === 'keys_generators' || room.activeMode === 'friday_night') && room.keysCollected < room.keysRequired) {
          parts.push(`مفاتيح الجولة (${room.keysCollected}/${room.keysRequired})`);
        }
        if (room.activeMode === 'keys_generators' && room.generatorsOn < room.generatorsRequired) {
          parts.push(`المولدات (${room.generatorsOn}/${room.generatorsRequired})`);
        }
        transport.sendToPlayer(player.id, {
          type: 'room:notice',
          text:
            parts.length > 0
              ? `الباب لسه مقفول! ناقص: ${parts.join(' · ')}`
              : 'باب الخروج لسه مقفول!',
        });
        return;
      }
      if (Math.abs(player.y) > 2.2) return;
      if (Math.hypot(player.x - map.exitDoor.x, player.z - map.exitDoor.z) > 4.2) {
        return;
      }
      endRound(
        room,
        `مبروك! ${player.name} فتح باب الخروج وهربتوا سوا!`,
        true,
        transport,
        now,
      );
      break;
    }
  }
}

export function stepRoomTick(
  room: SharedRoom,
  dt: number,
  transport: RoomTransport,
  now = Date.now(),
): void {
  if (room.players.size === 0) return;

  // Synchronized mid-round songs (song 2 fires 1 minute after song 1 finishes)
  if (
    room.phase === 'exploring' &&
    room.songTriggerAt !== null &&
    now >= room.songTriggerAt
  ) {
    room.songTriggerAt = null;
    room.songStartedAt = now;
    room.songDurationMs = ROUND_SONG_DURATION_MS;
    room.song2TriggerAt = now + ROUND_SONG_DURATION_MS + ROUND_SONG_2_GAP_AFTER_FIRST_MS;
    transport.broadcast(room, {
      type: 'round:song',
      startedAt: now,
      url: ROUND_SONG_URL,
      durationMs: ROUND_SONG_DURATION_MS,
    });
  } else if (
    room.phase === 'exploring' &&
    room.song2TriggerAt !== null &&
    now >= room.song2TriggerAt
  ) {
    room.song2TriggerAt = null;
    room.songStartedAt = now;
    room.songDurationMs = ROUND_SONG_2_DURATION_MS;
    transport.broadcast(room, {
      type: 'round:song',
      startedAt: now,
      url: ROUND_SONG_2_URL,
      durationMs: ROUND_SONG_2_DURATION_MS,
    });
  }

  // Friday Night mode: sudden power cuts & relocating uncollected keys
  if (room.phase === 'exploring' && room.activeMode === 'friday_night') {
    if (
      room.nextBlackoutToggleAt !== null &&
      now >= room.nextBlackoutToggleAt
    ) {
      room.blackout = !room.blackout;
      room.nextBlackoutToggleAt = now + (room.blackout ? 9_500 : 22_000);
      transport.broadcast(room, {
        type: 'room:blackout',
        blackout: room.blackout,
      });
      transport.broadcast(room, {
        type: 'room:notice',
        text: room.blackout
          ? '⚡ ليلة الجمعة: النور قطع فجأة!'
          : '💡 النور رجع تاني!',
      });
    }
    if (room.nextKeyRelocateAt !== null && now >= room.nextKeyRelocateAt) {
      room.nextKeyRelocateAt = now + 38_000;
      const map = getRoomMap(room);
      const pool = [...map.keySpawns].sort(() => Math.random() - 0.5);
      let poolIdx = 0;
      let movedAny = false;
      for (const k of room.keys) {
        if (!k.collected && pool[poolIdx]) {
          const np = pool[poolIdx++];
          k.x = np.x;
          k.y = np.y;
          k.z = np.z;
          k.labelAr = np.labelAr;
          k.drawerId = np.drawerId;
          movedAny = true;
        }
      }
      if (movedAny) {
        transport.broadcast(room, {
          type: 'key:updated',
          keys: room.keys,
          collected: room.keysCollected,
          required: room.keysRequired,
          exitUnlocked: room.exitUnlocked,
        });
        transport.broadcast(room, {
          type: 'room:notice',
          text: '🔑 المفاتيح غيّرت مكانها في الضلمة!',
        });
      }
    }
  }

  // Hide & Seek hiding timer transition
  if (
    room.phase === 'exploring' &&
    room.activeMode === 'hide_seek' &&
    room.hideSeekPhase === 'hiding' &&
    room.hideSeekEndsAt !== null &&
    now >= room.hideSeekEndsAt
  ) {
    room.hideSeekPhase = 'seeking';
    room.hideSeekEndsAt = now + 180_000;
    transport.broadcast(room, {
      type: 'room:notice',
      text: 'الوقت خلص! الباحث بدأ يدوّر!',
    });
  }

  // Sample lightweight replay frames (4 Hz) during exploration
  if (room.phase === 'exploring' && now - room.lastReplaySampleAt >= 250) {
    room.lastReplaySampleAt = now;
    room.replayRing.push({
      t: now - room.roundStartedAt,
      players: Array.from(room.players.values()).map((p) => ({
        id: p.id,
        name: p.name,
        color: p.color,
        x: Number(p.x.toFixed(2)),
        z: Number(p.z.toFixed(2)),
        yaw: Number(p.yaw.toFixed(2)),
      })),
    });
    if (room.replayRing.length > 28) room.replayRing.shift();
  }

  if (room.phase !== 'exploring' && !room.dirtyTick) return;

  let anyChanged = room.dirtyTick;
  room.dirtyTick = false;
  const map = getRoomMap(room);

  for (const p of room.players.values()) {
    if (p.hidingInWardrobeId) continue;

    if (
      now - p.lastInputAt > 140 &&
      (p.moving || !p.grounded || Math.abs(p.vx) > 0.02 || Math.abs(p.vz) > 0.02)
    ) {
      stepPlayerPhysics(
        p,
        { moveX: 0, moveZ: 0, yaw: p.yaw, sprint: false, jumpPressed: false },
        dt,
        room.doors,
        map,
      );
      anyChanged = true;
    }
  }

  const monsterMoved = stepMonsterAI(room, map, dt, transport, now);
  if (monsterMoved) anyChanged = true;

  if (room.phase === 'exploring' && room.extraMonsters.length > 0) {
    const playerList = Array.from(room.players.values());
    for (const ex of room.extraMonsters) {
      if (!ex.active) continue;
      const res =
        ex.kind === 'doorkeeper'
          ? stepDoorkeeperMonster(
              ex,
              map,
              playerList,
              room.doors,
              room.wardrobesOccupied,
              dt,
              now,
            )
          : stepBehindYouMonster(ex, map, playerList, room.doors, dt, now);

      if (res.changed) anyChanged = true;

      if (res.openedDoorId) {
        const d = map.doors.find((door) => door.id === res.openedDoorId);
        if (d && !room.doors[d.id]) {
          room.doors[d.id] = true;
          const doorY = map.id === 'house' ? getHouseFloorY(d.floor ?? 0) : 0;
          transport.broadcast(room, {
            type: 'door:updated',
            doorId: d.id,
            open: true,
          });
          emitSoundWave(room, transport, 'door', d.x, doorY + 1.1, d.z, 0.72, undefined);
        }
      }

      if (res.openedWardrobeId) {
        const occupantId = room.wardrobesOccupied[res.openedWardrobeId];
        const w = map.wardrobes.find((wd) => wd.id === res.openedWardrobeId);
        if (occupantId) {
          const occupant = room.players.get(occupantId);
          if (occupant) {
            releasePlayerWardrobe(room, occupant, transport, now);
            if (w) {
              const outDist = (w.depth ?? 0.9) * 0.5 + 0.55;
              occupant.x = w.x - Math.sin(w.facingYaw) * outDist;
              occupant.z = w.z - Math.cos(w.facingYaw) * outDist;
              transport.broadcast(room, {
                type: 'player:updated',
                player: toPlayerSnapshot(occupant, now),
              });
            }
            transport.broadcast(room, {
              type: 'room:notice',
              text: `${ex.nameAr} فتح الدولاب ولقى ${occupant.name}!`,
            });
          }
        }
        if (w) {
          const wY = map.id === 'house' ? getHouseFloorY(w.floor ?? 0) : 0;
          emitSoundWave(room, transport, 'door', w.x, wY + 1.15, w.z, 0.76, undefined);
        }
      } else if (res.rattledWardrobeId) {
        const w = map.wardrobes.find((wd) => wd.id === res.rattledWardrobeId);
        if (w) {
          const wY = map.id === 'house' ? getHouseFloorY(w.floor ?? 0) : 0;
          emitSoundWave(room, transport, 'door', w.x, wY + 1.1, w.z, 0.5, undefined);
        }
      }

      if (res.warned) {
        transport.broadcast(room, {
          type: 'extraMonster:warning',
          x: ex.x,
          y: ex.y,
          z: ex.z,
          nameAr: ex.nameAr,
          kind: ex.kind,
          action: res.warningAction ?? (ex.kind === 'doorkeeper' ? 'spot' : 'warn'),
        });
      }

      if (res.caughtPlayerId) {
        const victim = room.players.get(res.caughtPlayerId);
        if (victim && !victim.caught) {
          victim.caught = true;
          victim.moving = false;
          victim.sprinting = false;
          releasePlayerWardrobe(room, victim, transport, now);
          transport.broadcast(room, {
            type: 'player:updated',
            player: toPlayerSnapshot(victim, now),
          });
          transport.broadcast(room, {
            type: 'room:notice',
            text: `${ex.nameAr} مسك ${victim.name}!`,
          });
          const alive = Array.from(room.players.values()).filter((pl) => !pl.caught);
          if (alive.length === 0) {
            endRound(room, `${ex.nameAr} مسك كل اللاعبين!`, false, transport, now);
            return;
          }
        }
      }
    }
  }

  // Extended forest mission tick logic (cottage trap slam, knocks, 60s monster, wolves, bell-man)
  if (room.phase === 'exploring' && room.forestMission) {
    const fm = room.forestMission;
    if (fm.stage === 'cottage_enter') {
      const entered = Array.from(room.players.values()).some(
        (pl) => !pl.caught && isInsideCemeteryHouse(pl.x, pl.z, 0.35),
      );
      if (entered) {
        fm.stage = 'cottage_trap';
        fm.cottageTrapped = true;
        fm.cottageBlackout = true;
        fm.cottageMonsterSpawnAt = now + 60_000;
        fm.objectiveAr = FOREST_STAGE_BANNERS_AR.cottage_trap;
        room.doors[CEMETERY_HOUSE_DOOR_ID] = false;
        room.nextForestKnockAt = now + 6_500;
        transport.broadcast(room, {
          type: 'door:updated',
          doorId: CEMETERY_HOUSE_DOOR_ID,
          open: false,
        });
        transport.broadcast(room, {
          type: 'forest:updated',
          mission: cloneForestMission(fm),
          bannerAr: FOREST_STAGE_BANNERS_AR.cottage_trap,
          soundEvent: 'slam',
        });
      }
    }

    if (fm.cottageTrapped) {
      if (room.nextForestKnockAt !== null && now >= room.nextForestKnockAt) {
        room.nextForestKnockAt = now + 7_000 + Math.floor(Math.random() * 4_500);
        transport.broadcast(room, {
          type: 'forest:updated',
          mission: cloneForestMission(fm),
          soundEvent: 'knock',
        });
      }
      if (
        !fm.cottageMonsterSpawned &&
        fm.cottageMonsterSpawnAt !== null &&
        now >= fm.cottageMonsterSpawnAt &&
        isMonsterAllowed(room)
      ) {
        fm.cottageMonsterSpawned = true;
        fm.cottageMonsterSpawnAt = null;
        room.monster.active = true;
        room.monster.x = 8.5;
        room.monster.y = 0;
        room.monster.z = -0.85;
        room.monster.targetX = 8.5;
        room.monster.targetY = 0;
        room.monster.targetZ = 1.6;
        room.monster.state = 'alert';
        room.monster.alertUntil = now + 1200;
        anyChanged = true;
        transport.broadcast(room, {
          type: 'forest:updated',
          mission: cloneForestMission(fm),
          soundEvent: 'wolf',
        });
        transport.broadcast(room, {
          type: 'room:notice',
          text: 'في حاجة دخلت البيت الصغير! استخبوا في الدولاب!',
        });
      }
    }

    let creaturesMoved = false;
    for (const c of fm.creatures) {
      if (!c.active) continue;
      if (now < c.patrolWaitUntil) {
        c.speed = 0;
        continue;
      }
      const dx = c.targetX - c.x;
      const dz = c.targetZ - c.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.7) {
        c.speed = 0;
        c.patrolWaitUntil = now + 1100;
        if (c.kind === 'wolf') {
          c.targetX = (Math.random() - 0.5) * 26;
          c.targetZ = -4 + Math.random() * 14;
        } else {
          c.targetX = -14 + Math.random() * 26;
          c.targetZ = -18 + Math.random() * 12;
        }
        // Keep targets outside cemetery house
        if (isInsideCemeteryHouse(c.targetX, c.targetZ, -0.8)) {
          c.targetX = -3.0;
          c.targetZ = 6.0;
        }
      } else {
        const moveSpd = c.kind === 'wolf' ? 2.15 : 1.35;
        const step = Math.min(dist, moveSpd * dt);
        c.x += (dx / dist) * step;
        c.z += (dz / dist) * step;
        c.yaw = Math.atan2(dx, dz);
        c.speed = moveSpd;
        creaturesMoved = true;
      }
    }

    if (
      fm.creatures.some((c) => c.kind === 'bellman' && c.active) &&
      room.nextForestBellAt !== null &&
      now >= room.nextForestBellAt
    ) {
      room.nextForestBellAt = now + 8_500;
      transport.broadcast(room, {
        type: 'forest:updated',
        mission: cloneForestMission(fm),
        soundEvent: 'bell',
      });
    } else if (creaturesMoved && now % 150 < 40) {
      transport.broadcast(room, {
        type: 'forest:updated',
        mission: cloneForestMission(fm),
      });
    }
  }

  if (anyChanged) {
    const mSnap = toMonsterSnapshot(room.monster);
    if (mSnap) {
      room.monster.lastBroadcastX = room.monster.x;
      room.monster.lastBroadcastY = room.monster.y;
      room.monster.lastBroadcastZ = room.monster.z;
      room.monster.lastBroadcastState = room.monster.state;
    }
    const players = Array.from(room.players.values()).map((p) =>
      toPlayerSnapshot(p, now),
    );
    transport.broadcast(room, {
      type: 'world:tick',
      t: now,
      players,
      monster: mSnap,
      extraMonster: toExtraMonsterSnapshot(room.extraMonsters[0] ?? null),
      extraMonsters: toExtraMonsterSnapshots(room.extraMonsters),
    });
  }
}
