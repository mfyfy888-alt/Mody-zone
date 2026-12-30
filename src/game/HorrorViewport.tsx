import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  DOOR_INTERACT_DIST,
  DRAWER_INTERACT_DIST,
  PLAYER_EYE_HEIGHT,
  WARDROBE_INTERACT_DIST,
  getWardrobeInsidePosition,
} from '../shared/houseMap';
import { getHouseFloorIndex, getHouseFloorY } from '../shared/houseFloors';
import {
  getFloorTypeForMap,
  getMapDefinition,
  getReverbZoneForMap,
  getRoomNameForMap,
  type MapDefinition,
  type MapId,
} from '../shared/maps';
import { getModeDefinition, type GameModeId, type SoundWaveEvent } from '../shared/modes';
import { stepPlayerPhysics, type PlayerKinematics } from '../shared/movement';
import {
  CEMETERY_HOUSE_DOOR_ID,
  CEMETERY_HOUSE_PROPS,
  type ForestMissionState,
} from '../shared/forestMission';
import {
  getHouseEscapeUnlockedCount,
  isHouseEscapeComplete,
  type HouseEscapeItemId,
  type HouseEscapeState,
} from '../shared/houseEscape';
import { CEMETERY_GATE_ID, CEMETERY_GRAVES } from '../shared/maps/forest';
import {
  EMOTE_LIST,
  type BananaState,
  type CemeteryGateState,
  type EmoteId,
  type GeneratorState,
  type KeyState,
  type MonsterSnapshot,
  type PlayerSnapshot,
  type ToolPickupState,
} from '../shared/protocol';
import type { PuzzlePublicState } from '../shared/puzzles';
import type { ExtraMonsterSnapshot } from '../shared/extraMonsters';
import { createBehindYouMonster } from './behindYouModel';
import { createCrawlerMonster } from './crawlerModel';
import { createDoorkeeperMonster } from './doorkeeperModel';
import {
  buildExtraDecorForMap,
  createHeldCigaretteRig,
  type ExtraDecorHandle,
} from './extraProps';
import { createPlayerAvatar, type RemotePlayerRig } from './houseBuilder';
import { soundEngine } from './soundEngine';
import { createHouseTextures } from './textures';
import { buildWorldForMap, type BuiltWorld } from './worldBuilder';

export interface InteractionPrompt {
  kind:
    | 'door'
    | 'drawer'
    | 'wardrobe'
    | 'wardrobe-exit'
    | 'prop'
    | 'note'
    | 'key'
    | 'generator'
    | 'pickup'
    | 'puzzle'
    | 'puzzle-part'
    | 'gate-part'
    | 'forest-lantern'
    | 'forest-grave-note'
    | 'forest-grave'
    | 'forest-matches'
    | 'forest-candle'
    | 'forest-portraits'
    | 'forest-safe'
    | 'house-escape-item'
    | 'house-escape-note'
    | 'house-escape-door'
    | 'cigarette-pack'
    | 'exit'
    | 'tag';
  id: string;
  secondaryId?: string;
  label: string;
}

export interface HudTelemetry {
  roomName: string;
  flashlightOn: boolean;
  battery: number;
  hiding: boolean;
  pointerLocked: boolean;
  prompt: InteractionPrompt | null;
  fps: number;
  cigarettePuffs?: number;
}

export interface InputBridge {
  joyX: number;
  joyY: number;
  sprint: boolean;
  triggerJump: () => void;
  addLookDelta: (dx: number, dy: number) => void;
  toggleFlashlight: () => void;
  triggerInteract: () => void;
  triggerToolUse: () => void;
  triggerBanana: () => void;
  triggerEmote: (emote: EmoteId) => void;
  triggerCigarettePuff: () => void;
  triggerCigaretteDrop: () => void;
  requestLock: () => void;
}

export interface TimedSnapshot {
  t: number; // local performance.now() timestamp when received
  serverTime: number;
  players: PlayerSnapshot[];
}

export interface PendingShardBurst {
  x: number;
  y: number;
  z: number;
  material: 'glass' | 'ceramic';
}

export interface WorldSyncState {
  phase: 'home' | 'lobby' | 'exploring' | 'ended';
  mapId: MapId;
  activeMode: GameModeId;
  toolsEnabled: boolean;
  monsterEnabled: boolean;
  extraMonstersEnabled?: boolean;
  monster: MonsterSnapshot | null;
  extraMonster: ExtraMonsterSnapshot | null;
  extraMonsters?: ExtraMonsterSnapshot[];
  monsterScareUntil: number;
  blackout: boolean;
  blindVisionPreview: boolean;
  selfId: string | null;
  players: PlayerSnapshot[];
  doors: Record<string, boolean>;
  drawers?: Record<string, boolean>;
  wardrobesOccupied: Record<string, string>;
  brokenProps: string[];
  bananas: BananaState[];
  keys: KeyState[];
  generators: GeneratorState[];
  toolPickups: ToolPickupState[];
  puzzles: PuzzlePublicState[];
  gate: CemeteryGateState | null;
  forestMission: ForestMissionState | null;
  houseEscape?: Omit<HouseEscapeState, 'keypadCode'> | null;
  exitUnlocked: boolean;
  seekerId: string | null;
  latestServerSelf: PlayerSnapshot | null;
  latestServerSelfVersion: number;
  snapshotBuffer: TimedSnapshot[];
  serverTimeOffset: number; // estimated (serverNow - perfNow)
  pendingSoundWaves: SoundWaveEvent[];
  pendingShardBursts: PendingShardBurst[];
  pendingSlipSpin: boolean;
}

interface PendingInput {
  seq: number;
  moveX: number;
  moveZ: number;
  yaw: number;
  sprint: boolean;
  jump: boolean;
  dt: number;
}

interface HorrorViewportProps {
  syncRef: React.MutableRefObject<WorldSyncState>;
  inputBridgeRef: React.MutableRefObject<InputBridge>;
  onSendInput: (payload: {
    seq: number;
    moveX: number;
    moveZ: number;
    yaw: number;
    pitch: number;
    sprint: boolean;
    jump: boolean;
    dt: number;
  }) => void;
  onToggleFlashlight: (on: boolean) => void;
  onInteractDoor: (doorId: string) => void;
  onInteractDrawer: (drawerId: string) => void;
  onInteractWardrobe: (wardrobeId: string) => void;
  onInteractProp: (propId: string) => void;
  onReadNote: (noteId: string) => void;
  onPickupKey: (keyId: string) => void;
  onToggleGenerator: (generatorId: string) => void;
  onPickupTool: (pickupId: string) => void;
  onOpenPuzzle: (puzzleId: string) => void;
  onTriggerPuzzlePart: (puzzleId: string, partId: string) => void;
  onGatePickup: (partId: string) => void;
  onForestLightLantern: (lanternId: string) => void;
  onForestReadGraveNote: () => void;
  onForestInspectGrave: (graveIndex: number) => void;
  onForestPickupMatches: () => void;
  onForestLightCandle: () => void;
  onForestOpenPortraits: () => void;
  onForestOpenSafe: () => void;
  onHouseEscapePickup: (itemId: HouseEscapeItemId) => void;
  onHouseEscapeReadCodeNote: () => void;
  onHouseEscapeOpenDoor: () => void;
  onEscapeExit: () => void;
  onTagPlayer: (targetId: string) => void;
  onBananaSlip: (bananaId: string) => void;
  onThrowBanana: () => void;
  onUseTool: () => void;
  onSendEmote: (emote: EmoteId) => void;
  onMirrorScare: () => void;
  onReverbZoneChange: (zone: 'room' | 'corridor' | 'outdoor') => void;
  onNotice?: (text: string) => void;
  onHudChange: (hud: HudTelemetry) => void;
  onContextError?: (msg: string) => void;
}

const _camForward = new THREE.Vector3();
const _targetPos = new THREE.Vector3();
const FIXED_DT = 1 / 30; // Exact lockstep with server TICK_DT (30 Hz) for 1:1 deterministic reconciliation
const SEND_INTERVAL_MS = FIXED_DT * 1000;
const BASE_INTERP_DELAY_MS = 90;
const MIN_INTERP_DELAY_MS = 75;
const MAX_INTERP_DELAY_MS = 165;
const MAX_EXTRAPOLATION_MS = 110;
const SNAPSHOT_RETENTION_MS = 1400;

function detectSoftwareGl(): boolean {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
}

function detectMobileDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const narrow = window.innerWidth < 768;
  const uaMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  return coarse || uaMobile || (narrow && navigator.maxTouchPoints > 0);
}

function angleDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

interface RemoteEntry {
  rig: RemotePlayerRig;
  x: number;
  y: number;
  z: number;
  bodyYaw: number;
  pitch: number;
  walkPhase: number;
  lastStepHalfCycle: number;
  wasVisible: boolean;
  idleW: number;
  walkW: number;
  runW: number;
  airW: number;
  emoteSprite: THREE.Sprite | null;
  emoteKey: string;
}

function makeEmojiSprite(emoji: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 128, 128);
    ctx.font = '88px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(emoji, 64, 68);
  }
  const tex = new THREE.CanvasTexture(canvas);
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.65, 0.65, 1);
  sprite.position.set(0, 2.38, 0);
  return sprite;
}

export function HorrorViewport({
  syncRef,
  inputBridgeRef,
  onSendInput,
  onToggleFlashlight,
  onInteractDoor,
  onInteractDrawer,
  onInteractWardrobe,
  onInteractProp,
  onReadNote,
  onPickupKey,
  onToggleGenerator,
  onPickupTool,
  onOpenPuzzle,
  onTriggerPuzzlePart,
  onGatePickup,
  onForestLightLantern,
  onForestReadGraveNote,
  onForestInspectGrave,
  onForestPickupMatches,
  onForestLightCandle,
  onForestOpenPortraits,
  onForestOpenSafe,
  onHouseEscapePickup,
  onHouseEscapeReadCodeNote,
  onHouseEscapeOpenDoor,
  onEscapeExit,
  onTagPlayer,
  onBananaSlip,
  onThrowBanana,
  onUseTool,
  onSendEmote,
  onMirrorScare,
  onReverbZoneChange,
  onNotice,
  onHudChange,
  onContextError,
}: HorrorViewportProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const callbacksRef = useRef({
    onSendInput,
    onToggleFlashlight,
    onInteractDoor,
    onInteractDrawer,
    onInteractWardrobe,
    onInteractProp,
    onReadNote,
    onPickupKey,
    onToggleGenerator,
    onPickupTool,
    onOpenPuzzle,
    onTriggerPuzzlePart,
    onGatePickup,
    onForestLightLantern,
    onForestReadGraveNote,
    onForestInspectGrave,
    onForestPickupMatches,
    onForestLightCandle,
    onForestOpenPortraits,
    onForestOpenSafe,
    onHouseEscapePickup,
    onHouseEscapeReadCodeNote,
    onHouseEscapeOpenDoor,
    onEscapeExit,
    onTagPlayer,
    onBananaSlip,
    onThrowBanana,
    onUseTool,
    onSendEmote,
    onMirrorScare,
    onReverbZoneChange,
    onNotice,
    onHudChange,
    onContextError,
  });
  callbacksRef.current = {
    onSendInput,
    onToggleFlashlight,
    onInteractDoor,
    onInteractDrawer,
    onInteractWardrobe,
    onInteractProp,
    onReadNote,
    onPickupKey,
    onToggleGenerator,
    onPickupTool,
    onOpenPuzzle,
    onTriggerPuzzlePart,
    onGatePickup,
    onForestLightLantern,
    onForestReadGraveNote,
    onForestInspectGrave,
    onForestPickupMatches,
    onForestLightCandle,
    onForestOpenPortraits,
    onForestOpenSafe,
    onHouseEscapePickup,
    onHouseEscapeReadCodeNote,
    onHouseEscapeOpenDoor,
    onEscapeExit,
    onTagPlayer,
    onBananaSlip,
    onThrowBanana,
    onUseTool,
    onSendEmote,
    onMirrorScare,
    onReverbZoneChange,
    onNotice,
    onHudChange,
    onContextError,
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const isMobile = detectMobileDevice();
    const lowPerf = isSoftwareGl || isMobile;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !lowPerf,
        powerPreference: 'high-performance',
      });
    } catch {
      callbacksRef.current.onContextError?.('تعذر تشغيل الرسوم ثلاثية الأبعاد (WebGL) على هذا المتصفح.');
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    // Cap pixelRatio to <= 1.5 for smooth mobile and desktop FPS
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : isMobile ? Math.min(window.devicePixelRatio, 1.25) : Math.min(window.devicePixelRatio, 1.5),
    );
    renderer.shadowMap.enabled = !lowPerf;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      callbacksRef.current.onContextError?.('انقطع عرض الرسوم مؤقتًا، جاري الاستعادة...');
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x060709);
    scene.fog = new THREE.FogExp2(0x060709, 0.082);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.28;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(
      70,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.08,
      55,
    );
    camera.rotation.order = 'YXZ';

    scene.add(camera);

    const hemi = new THREE.HemisphereLight(0x465d78, 0x1b1510, 0.42);
    scene.add(hemi);

    const maxAniso = lowPerf ? 2 : Math.min(4, renderer.capabilities.getMaxAnisotropy());
    const textures = createHouseTextures(maxAniso, lowPerf);
    let activeMapId: MapId = syncRef.current.mapId || 'house';
    let activeMap: MapDefinition = getMapDefinition(activeMapId);
    let house: BuiltWorld = buildWorldForMap(activeMap, textures, isSoftwareGl, isMobile);
    scene.add(house.group);
    let extraDecor: ExtraDecorHandle = buildExtraDecorForMap(activeMapId, isMobile);
    scene.add(extraDecor.group);
    const heldCig = createHeldCigaretteRig();
    camera.add(heldCig.group);
    scene.background = new THREE.Color(activeMap.atmosphere.bgColor);
    (scene.fog as THREE.FogExp2).color.setHex(activeMap.atmosphere.fogColor);
    (scene.fog as THREE.FogExp2).density = activeMap.atmosphere.fogDensity;

    // Mirror scare client-only state (strictly max once per 2 minutes, no blood)
    let mirrorArmed = false;
    let mirrorArmedYaw = 0;
    let mirrorStareAccum = 0;
    let lastMirrorScareAt = -120_000;
    let slipSpinTimer = 0;
    const localSlippedBananas = new Set<string>();
    let lastReverbZone: 'room' | 'corridor' | 'outdoor' = 'room';

    const swapWorldMap = (nextMapId: MapId) => {
      if (nextMapId === activeMapId) return;
      scene.remove(house.group);
      house.dispose();
      scene.remove(extraDecor.group);
      extraDecor.dispose();
      activeMapId = nextMapId;
      activeMap = getMapDefinition(nextMapId);
      house = buildWorldForMap(activeMap, textures, isSoftwareGl, isMobile);
      scene.add(house.group);
      extraDecor = buildExtraDecorForMap(activeMapId, isMobile);
      scene.add(extraDecor.group);
      scene.background = new THREE.Color(activeMap.atmosphere.bgColor);
      (scene.fog as THREE.FogExp2).color.setHex(activeMap.atmosphere.fogColor);
      hemi.color.setHex(activeMap.atmosphere.hemiSky);
      hemi.groundColor.setHex(activeMap.atmosphere.hemiGround);
      prevWardrobesOccupied.clear();
      mirrorArmed = false;
      mirrorStareAccum = 0;
      localSlippedBananas.clear();
    };

    // Local player's handheld flashlight
    const flashlight = new THREE.SpotLight(0xffebd0, 18, 22, Math.PI / 5.6, 0.6, 1.35);
    flashlight.castShadow = !lowPerf;
    if (flashlight.castShadow) {
      flashlight.shadow.mapSize.width = 512;
      flashlight.shadow.mapSize.height = 512;
      flashlight.shadow.camera.near = 0.3;
      flashlight.shadow.camera.far = 22;
      flashlight.shadow.bias = -0.0005;
      flashlight.shadow.normalBias = 0.02;
    }
    scene.add(flashlight);
    scene.add(flashlight.target);

    const selfBounce = new THREE.PointLight(0xd9c5a8, 0.9, 3.8, 1.8);
    scene.add(selfBounce);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Authoritative-matching local kinematics (client-side prediction)
    const kin: PlayerKinematics = {
      x: 0,
      y: 0,
      z: 9.6,
      vx: 0,
      vy: 0,
      vz: 0,
      grounded: true,
      coyoteTimer: 0,
      jumpBufferTimer: 0,
      moving: false,
      sprinting: false,
    };

    // Previous tick kinematics for silky sub-frame interpolation (60/120/144 Hz)
    const prevKin = { x: 0, y: 0, z: 9.6 };

    // Exponentially damped visual correction offsets (zero rubber-band snaps!)
    let errX = 0;
    let errY = 0;
    let errZ = 0;

    // Smooth camera follow state
    let camX = 0;
    let camY = PLAYER_EYE_HEIGHT;
    let camZ = 9.6;
    let landingDip = 0;
    let landingDipVel = 0;
    let wasGrounded = true;

    let localYaw = 0;
    let localPitch = 0;
    let flashlightOn = true;
    let batteryLevel = 100;
    let batteryRechargeDelay = 0;
    let pointerLocked = false;
    let draggingLook = false;
    let lastDragX = 0;
    let lastDragY = 0;
    const prevWardrobesOccupied = new Map<string, boolean>();

    // Fixed-timestep accumulator & input buffer for 30Hz deterministic prediction + reconciliation
    let seq = 0;
    let pendingInputs: PendingInput[] = [];
    let physAccum = 0;
    let queuedJumpForStep = false;
    let lastReconciledVersion = 0;
    let lastSpawnedSelfId: string | null = null;
    let prevHiding = false;

    // Adaptive interpolation delay tracks snapshot arrival jitter
    let lastSnapshotSeenAt = 0;
    let lastSnapshotServerTime = 0;
    let jitterEstimateMs = 12;
    let interpDelayMs = BASE_INTERP_DELAY_MS;

    let bobTime = 0;
    let bobWeight = 0;
    let lastLocalStepCycle = 0;
    let curPrompt: InteractionPrompt | null = null;

    // Smooth FPS meter (updated every 500ms)
    let fpsFrames = 0;
    let fpsTimer = 0;
    let currentFps = 60;

    // Smoothly interpolated flashlight direction
    const flashPos = new THREE.Vector3(0, PLAYER_EYE_HEIGHT, 9.6);
    const flashTarget = new THREE.Vector3(0, PLAYER_EYE_HEIGHT, 4.0);

    const keys = new Set<string>();
    const remoteRigs = new Map<string, RemoteEntry>();

    // Procedural "الزحّاف" (The Crawler) — zero external 3D files, lightweight mobile geometry
    const crawler = createCrawlerMonster(isMobile);
    crawler.root.visible = false;
    crawler.setLastStrideStep(() => {
      if (crawler.root.visible) {
        soundEngine.playCrawlerStep(crawler.root.position.x, crawler.root.position.y + 0.25, crawler.root.position.z);
      }
    });
    scene.add(crawler.root);
    let crawlerX = 0;
    let crawlerY = 0;
    let crawlerZ = -6;
    let crawlerYaw = 0;
    let crawlerInitialized = false;

    // Original lightweight monster: "الواقف وراك" (House map only, non-bloody)
    const behindYou = createBehindYouMonster();
    scene.add(behindYou.root);
    let byX = 4.1;
    let byY = 0;
    let byZ = -5.6;
    let byYaw = 0;
    let byInit = false;

    // Original lightweight monster: "البوّاب" (House, School, Hospital, non-bloody)
    const doorkeeper = createDoorkeeperMonster(isMobile);
    doorkeeper.setStepCallback(() => {
      if (doorkeeper.root.visible) {
        soundEngine.playDoorkeeperStep(
          doorkeeper.root.position.x,
          doorkeeper.root.position.y + 0.2,
          doorkeeper.root.position.z,
        );
      }
    });
    scene.add(doorkeeper.root);
    let dkX = -10.5;
    let dkY = 0;
    let dkZ = 0;
    let dkYaw = 0;
    let dkInit = false;

    // Shared geometries for expanding 3D sonar sound waves (zero per-wave geometry allocation)
    const waveRingGeo = new THREE.RingGeometry(0.84, 1.0, 32);
    waveRingGeo.rotateX(-Math.PI / 2);
    const waveCoreGeo = new THREE.SphereGeometry(0.24, 12, 10);

    interface ActiveWaveVisual {
      group: THREE.Group;
      ring1: THREE.Mesh;
      ring1Mat: THREE.MeshBasicMaterial;
      ring2: THREE.Mesh;
      ring2Mat: THREE.MeshBasicMaterial;
      core: THREE.Mesh;
      coreMat: THREE.MeshBasicMaterial;
      maxRadius: number;
      duration: number;
      intensity: number;
      age: number;
    }
    const activeWaves: ActiveWaveVisual[] = [];
    const MAX_ACTIVE_WAVES = 28;

    const spawnWaveVisual = (ev: SoundWaveEvent) => {
      if (activeWaves.length >= MAX_ACTIVE_WAVES) {
        const oldest = activeWaves.shift()!;
        scene.remove(oldest.group);
        oldest.ring1Mat.dispose();
        oldest.ring2Mat.dispose();
        oldest.coreMat.dispose();
      }
      const color = new THREE.Color(ev.color);
      const wg = new THREE.Group();
      wg.position.set(ev.x, ev.y, ev.z);

      const ring1Mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.9 * ev.intensity,
        side: THREE.DoubleSide,
        depthTest: false,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const ring1 = new THREE.Mesh(waveRingGeo, ring1Mat);
      ring1.renderOrder = 12;

      const ring2Mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthTest: false,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const ring2 = new THREE.Mesh(waveRingGeo, ring2Mat);
      ring2.position.y = 0.04;
      ring2.renderOrder = 12;

      const coreMat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.72 * ev.intensity,
        depthTest: false,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const core = new THREE.Mesh(waveCoreGeo, coreMat);
      core.renderOrder = 13;

      wg.add(ring1, ring2, core);
      scene.add(wg);

      activeWaves.push({
        group: wg,
        ring1,
        ring1Mat,
        ring2,
        ring2Mat,
        core,
        coreMat,
        maxRadius: Math.max(1.5, ev.maxRadius),
        duration: Math.max(0.4, ev.duration),
        intensity: ev.intensity,
        age: 0,
      });
    };

    let lastHudSignature = '';
    const emitHudIfChanged = (force = false) => {
      const state = syncRef.current;
      const self = state.selfId ? state.players.find((p) => p.id === state.selfId) : undefined;
      const hiding = Boolean(self?.hidingInWardrobeId);
      const roomName = getRoomNameForMap(activeMap, kin.x, kin.z, kin.y);
      const batteryInt = Math.round(batteryLevel);
      const cigPuffs = heldCig.getState().active ? heldCig.getState().puffsLeft : 0;
      const sig = `${roomName}|${flashlightOn}|${batteryInt}|${hiding}|${pointerLocked}|${currentFps}|${cigPuffs}|${curPrompt?.kind ?? ''}|${curPrompt?.id ?? ''}|${curPrompt?.label ?? ''}`;
      if (force || sig !== lastHudSignature) {
        lastHudSignature = sig;
        callbacksRef.current.onHudChange({
          roomName,
          flashlightOn,
          battery: batteryInt,
          hiding,
          pointerLocked,
          prompt: curPrompt,
          fps: currentFps,
          cigarettePuffs: cigPuffs,
        });
      }
    };

    const computeNearestPrompt = (): InteractionPrompt | null => {
      const state = syncRef.current;
      if (state.phase !== 'exploring') return null;
      const self = state.selfId ? state.players.find((p) => p.id === state.selfId) : undefined;
      if (!self) return null;

      if (self.hidingInWardrobeId) {
        return {
          kind: 'wardrobe-exit',
          id: self.hidingInWardrobeId,
          label: 'اخرج من الدولاب',
        };
      }

      let best: InteractionPrompt | null = null;
      let bestDist = Infinity;

      const selfY = kin.y;
      const isHouseMap = activeMap.id === 'house';
      const sameFloor = (itemY: number) => !isHouseMap || Math.abs(selfY - itemY) <= 2.3;

      // Hide & Seek tag prompt for seeker
      if (state.activeMode === 'hide_seek' && state.seekerId === self.id) {
        for (const other of state.players) {
          if (other.id === self.id || other.found || !sameFloor(other.y)) continue;
          const d = Math.hypot(kin.x - other.x, kin.z - other.z);
          if (d <= 2.6 && d < bestDist) {
            bestDist = d;
            best = { kind: 'tag', id: other.id, label: `امسك ${other.name}!` };
          }
        }
      }

      // Exit door (ground floor)
      if (sameFloor(0)) {
        const exitDist = Math.hypot(kin.x - activeMap.exitDoor.x, kin.z - activeMap.exitDoor.z);
        if (exitDist <= 3.1 && exitDist < bestDist) {
          bestDist = exitDist;
          if (state.houseEscape && !isHouseEscapeComplete(state.houseEscape)) {
            const done = getHouseEscapeUnlockedCount(state.houseEscape);
            best = {
              kind: 'house-escape-door',
              id: 'exit-locks',
              label: `فك أقفال باب الخروج (${done}/5)`,
            };
          } else {
            best = {
              kind: 'exit',
              id: 'exit',
              label: state.exitUnlocked ? 'اهرب من المكان!' : 'باب الخروج مقفول',
            };
          }
        }
      }

      // House escape tools, keys & code paper (gated behind open drawer when inside a drawer)
      if (state.houseEscape && isHouseMap) {
        const he = state.houseEscape;
        for (const it of he.items) {
          if (it.collected || !sameFloor(it.y)) continue;
          if (it.drawerId && !state.drawers?.[it.drawerId]) continue;
          const drDef = it.drawerId ? activeMap.drawers?.find((dr) => dr.id === it.drawerId) : undefined;
          const ix = it.x + (drDef ? drDef.slideDirX * drDef.maxSlide : 0);
          const iz = it.z + (drDef ? drDef.slideDirZ * drDef.maxSlide : 0);
          const d = Math.hypot(kin.x - ix, kin.z - iz);
          const score = it.drawerId ? d - 0.35 : d;
          if (d <= 2.4 && score < bestDist) {
            bestDist = score;
            best = { kind: 'house-escape-item', id: it.id, label: `خد ${it.nameAr}` };
          }
        }
        const cn = he.codeNote;
        if (sameFloor(cn.y) && (!cn.drawerId || state.drawers?.[cn.drawerId])) {
          const drDef = cn.drawerId ? activeMap.drawers?.find((dr) => dr.id === cn.drawerId) : undefined;
          const cx = cn.x + (drDef ? drDef.slideDirX * drDef.maxSlide : 0);
          const cz = cn.z + (drDef ? drDef.slideDirZ * drDef.maxSlide : 0);
          const d = Math.hypot(kin.x - cx, kin.z - cz);
          const score = cn.drawerId ? d - 0.35 : d;
          if (d <= 2.25 && score < bestDist) {
            bestDist = score;
            best = { kind: 'house-escape-note', id: 'code-note', label: `اقرأ: ${cn.titleAr}` };
          }
        }
      }

      if (state.activeMode === 'keys_generators' || state.activeMode === 'friday_night') {
        for (const k of state.keys) {
          if (k.collected || !sameFloor(k.y)) continue;
          if (k.drawerId && !state.drawers?.[k.drawerId]) continue;
          const drDef = k.drawerId ? activeMap.drawers?.find((dr) => dr.id === k.drawerId) : undefined;
          const kx = k.x + (drDef ? drDef.slideDirX * drDef.maxSlide : 0);
          const kz = k.z + (drDef ? drDef.slideDirZ * drDef.maxSlide : 0);
          const d = Math.hypot(kin.x - kx, kin.z - kz);
          const score = k.drawerId ? d - 0.35 : d;
          if (d <= 2.5 && score < bestDist) {
            bestDist = score;
            best = { kind: 'key', id: k.id, label: `خد ${k.labelAr}` };
          }
        }
      }

      if (state.gate && !state.gate.unlocked) {
        for (const pt of state.gate.parts) {
          if (pt.collected || !sameFloor(pt.y)) continue;
          const d = Math.hypot(kin.x - pt.x, kin.z - pt.z);
          if (d <= 2.6 && d < bestDist) {
            bestDist = d;
            best = { kind: 'gate-part', id: pt.id, label: 'خد جزء مفتاح البوابة' };
          }
        }
      }

      if (state.forestMission) {
        const fm = state.forestMission;
        if (fm.stage === 'lanterns') {
          for (const l of fm.lanterns) {
            if (l.lit) continue;
            const d = Math.hypot(kin.x - l.x, kin.z - l.z);
            if (d <= 2.7 && d < bestDist) {
              bestDist = d;
              best = { kind: 'forest-lantern', id: l.id, label: 'ولّع الفانوس' };
            }
          }
        }
        if (!fm.missingGraveFound && (fm.stage === 'missing_grave' || fm.stage === 'lanterns' || fm.stage === 'gate')) {
          const nd = Math.hypot(kin.x - fm.graveNotePos.x, kin.z - fm.graveNotePos.z);
          if (nd <= 2.7 && nd < bestDist) {
            bestDist = nd;
            best = { kind: 'forest-grave-note', id: 'grave-note', label: 'اقرأ ورقة القبر المفقود' };
          }
        }
        if (fm.stage === 'missing_grave') {
          for (let i = 0; i < CEMETERY_GRAVES.length; i++) {
            const gv = CEMETERY_GRAVES[i];
            const d = Math.hypot(kin.x - gv.x, kin.z - gv.z);
            if (d <= 2.25 && d < bestDist) {
              bestDist = d;
              best = { kind: 'forest-grave', id: String(i), label: 'افتح القبر' };
            }
          }
        }
        if (fm.cottageTrapped) {
          if (!fm.matchesFound) {
            const md = Math.hypot(kin.x - fm.matchesPos.x, kin.z - fm.matchesPos.z);
            if (md <= 2.6 && md < bestDist) {
              bestDist = md;
              best = { kind: 'forest-matches', id: 'matches', label: 'خد علبة الكبريت' };
            }
          }
          if (!fm.candleLit) {
            const cd = Math.hypot(kin.x - CEMETERY_HOUSE_PROPS.candle.x, kin.z - CEMETERY_HOUSE_PROPS.candle.z);
            if (cd <= 2.6 && cd < bestDist) {
              bestDist = cd;
              best = {
                kind: 'forest-candle',
                id: 'candle',
                label: fm.matchesFound ? 'ولّع الشمعة' : 'محتاج علبة الكبريت',
              };
            }
          }
          if (!fm.portraitsSolved) {
            const pd = Math.hypot(kin.x - CEMETERY_HOUSE_PROPS.portraits.x, kin.z - CEMETERY_HOUSE_PROPS.portraits.z);
            if (pd <= 2.8 && pd < bestDist) {
              bestDist = pd;
              best = { kind: 'forest-portraits', id: 'portraits', label: 'رتّب صور العيلة' };
            }
          }
          if (!fm.safeOpened) {
            const sd = Math.hypot(kin.x - CEMETERY_HOUSE_PROPS.safe.x, kin.z - CEMETERY_HOUSE_PROPS.safe.z);
            if (sd <= 2.7 && sd < bestDist) {
              bestDist = sd;
              best = { kind: 'forest-safe', id: 'safe', label: 'افتح الخزنة (4 أرقام)' };
            }
          }
        }
      }

      if (
        (state.activeMode === 'keys_generators' || state.forestMission?.stage === 'generators') &&
        sameFloor(0)
      ) {
        for (const g of state.generators) {
          if (g.on) continue;
          const d = Math.hypot(kin.x - g.x, kin.z - g.z);
          if (d <= 2.6 && d < bestDist) {
            bestDist = d;
            best = { kind: 'generator', id: g.id, label: `شغّل ${g.labelAr}` };
          }
        }
      }

      if (state.toolsEnabled && sameFloor(0)) {
        for (const tp of state.toolPickups) {
          if (!tp.available) continue;
          const d = Math.hypot(kin.x - tp.x, kin.z - tp.z);
          if (d <= 2.3 && d < bestDist) {
            bestDist = d;
            best = { kind: 'pickup', id: tp.id, label: 'اشحن أداتك' };
          }
        }
      }

      for (const pz of state.puzzles) {
        if (pz.solved) continue;
        if (pz.secondaryPoints) {
          for (const pt of pz.secondaryPoints) {
            if (pt.active || !sameFloor(pt.y)) continue;
            const d = Math.hypot(kin.x - pt.x, kin.z - pt.z);
            if (d <= 2.5 && d < bestDist) {
              bestDist = d;
              best = {
                kind: 'puzzle-part',
                id: pz.id,
                secondaryId: pt.id,
                label: `${pt.labelAr} (${pz.titleAr})`,
              };
            }
          }
        }
        if (
          (pz.kind === 'code' || pz.kind === 'sequence' || pz.kind === 'clock' || pz.kind === 'rhythm') &&
          sameFloor(pz.y)
        ) {
          const d = Math.hypot(kin.x - pz.x, kin.z - pz.z);
          if (d <= 2.6 && d < bestDist) {
            bestDist = d;
            best = { kind: 'puzzle', id: pz.id, label: `حل لغز: ${pz.titleAr}` };
          }
        }
      }

      for (const n of activeMap.notes) {
        if (!sameFloor(n.y)) continue;
        if (n.drawerId && !state.drawers?.[n.drawerId]) continue;
        const drDef = n.drawerId ? activeMap.drawers?.find((dr) => dr.id === n.drawerId) : undefined;
        const nx = n.x + (drDef ? drDef.slideDirX * drDef.maxSlide : 0);
        const nz = n.z + (drDef ? drDef.slideDirZ * drDef.maxSlide : 0);
        const d = Math.hypot(kin.x - nx, kin.z - nz);
        const score = n.drawerId ? d - 0.35 : d;
        if (d <= 2.2 && score < bestDist) {
          bestDist = score;
          best = { kind: 'note', id: n.id, label: `اقرأ: ${n.titleAr}` };
        }
      }

      for (const pr of activeMap.props) {
        if (state.brokenProps.includes(pr.id) || !sameFloor(pr.y)) continue;
        const d = Math.hypot(kin.x - pr.x, kin.z - pr.z);
        if (d <= 2.1 && d < bestDist) {
          bestDist = d;
          best = { kind: 'prop', id: pr.id, label: `وقّع/اكسر ${pr.labelAr}` };
        }
      }

      for (const d of activeMap.doors) {
        const doorY = isHouseMap ? getHouseFloorY(d.floor ?? 0) : 0;
        if (!sameFloor(doorY)) continue;
        const dist = Math.hypot(kin.x - d.x, kin.z - d.z);
        if (dist <= DOOR_INTERACT_DIST && dist < bestDist) {
          bestDist = dist;
          if (d.id === CEMETERY_GATE_ID && state.gate && !state.gate.unlocked) {
            const got = state.gate.parts.filter((p) => p.collected).length;
            best = {
              kind: 'door',
              id: d.id,
              label: `البوابة مقفولة (${got}/${state.gate.parts.length})`,
            };
          } else if (d.id === CEMETERY_HOUSE_DOOR_ID && state.forestMission && !state.forestMission.cottageUnlocked) {
            best = {
              kind: 'door',
              id: d.id,
              label: 'البيت مقفول — دوّروا على القبر المفقود',
            };
          } else if (d.id === CEMETERY_HOUSE_DOOR_ID && state.forestMission && state.forestMission.cottageTrapped && !state.forestMission.exitKeyFound) {
            best = {
              kind: 'door',
              id: d.id,
              label: 'الباب اتقفل! هاتوا مفتاح الخزنة',
            };
          } else {
            const isOpen = Boolean(state.doors[d.id]);
            best = {
              kind: 'door',
              id: d.id,
              label: isOpen ? `اقفل ${d.label}` : `افتح ${d.label}`,
            };
          }
        }
      }

      for (const w of activeMap.wardrobes) {
        const wY = isHouseMap ? getHouseFloorY(w.floor ?? 0) : 0;
        if (!sameFloor(wY)) continue;
        const dist = Math.hypot(kin.x - w.x, kin.z - w.z);
        if (dist <= WARDROBE_INTERACT_DIST && dist < bestDist) {
          const occupied = Boolean(state.wardrobesOccupied[w.id]);
          bestDist = dist;
          best = {
            kind: 'wardrobe',
            id: w.id,
            label: occupied ? 'الدولاب مشغول' : 'استخبى في الدولاب',
          };
        }
      }

      if (activeMap.drawers) {
        for (const dr of activeMap.drawers) {
          const drY = isHouseMap ? getHouseFloorY(dr.floor ?? 0) : 0;
          if (!sameFloor(drY)) continue;
          const isOpen = Boolean(state.drawers?.[dr.id]);
          const frontOff = dr.depth * 0.5 + (isOpen ? dr.maxSlide : 0);
          const fx = dr.x + dr.slideDirX * frontOff;
          const fz = dr.z + dr.slideDirZ * frontOff;
          const dist = Math.hypot(kin.x - fx, kin.z - fz);
          if (dist <= DRAWER_INTERACT_DIST && dist < bestDist) {
            bestDist = dist;
            best = {
              kind: 'drawer',
              id: dr.id,
              label: isOpen ? `اقفل ${dr.labelAr}` : `افتح ${dr.labelAr}`,
            };
          }
        }
      }

      for (const pk of extraDecor.packs) {
        if (!sameFloor(pk.y)) continue;
        const d = Math.hypot(kin.x - pk.x, kin.z - pk.z);
        if (d <= 2.3 && d < bestDist) {
          bestDist = d;
          best = { kind: 'cigarette-pack', id: pk.id, label: 'خد سيجارة (ولّعها)' };
        }
      }

      return best;
    };

    const triggerInteract = () => {
      const prompt = computeNearestPrompt();
      if (!prompt) return;
      switch (prompt.kind) {
        case 'door':
          callbacksRef.current.onInteractDoor(prompt.id);
          break;
        case 'drawer':
          callbacksRef.current.onInteractDrawer(prompt.id);
          break;
        case 'wardrobe':
        case 'wardrobe-exit':
          callbacksRef.current.onInteractWardrobe(prompt.id);
          break;
        case 'prop':
          callbacksRef.current.onInteractProp(prompt.id);
          break;
        case 'note':
          callbacksRef.current.onReadNote(prompt.id);
          break;
        case 'key':
          callbacksRef.current.onPickupKey(prompt.id);
          break;
        case 'generator':
          callbacksRef.current.onToggleGenerator(prompt.id);
          break;
        case 'pickup':
          callbacksRef.current.onPickupTool(prompt.id);
          break;
        case 'puzzle':
          callbacksRef.current.onOpenPuzzle(prompt.id);
          break;
        case 'puzzle-part':
          if (prompt.secondaryId) {
            callbacksRef.current.onTriggerPuzzlePart(prompt.id, prompt.secondaryId);
          }
          break;
        case 'gate-part':
          callbacksRef.current.onGatePickup(prompt.id);
          break;
        case 'forest-lantern':
          callbacksRef.current.onForestLightLantern(prompt.id);
          break;
        case 'forest-grave-note':
          callbacksRef.current.onForestReadGraveNote();
          break;
        case 'forest-grave':
          callbacksRef.current.onForestInspectGrave(Number(prompt.id));
          break;
        case 'forest-matches':
          callbacksRef.current.onForestPickupMatches();
          break;
        case 'forest-candle':
          callbacksRef.current.onForestLightCandle();
          break;
        case 'forest-portraits':
          callbacksRef.current.onForestOpenPortraits();
          break;
        case 'forest-safe':
          callbacksRef.current.onForestOpenSafe();
          break;
        case 'house-escape-item':
          callbacksRef.current.onHouseEscapePickup(prompt.id as HouseEscapeItemId);
          break;
        case 'house-escape-note':
          callbacksRef.current.onHouseEscapeReadCodeNote();
          break;
        case 'house-escape-door':
          callbacksRef.current.onHouseEscapeOpenDoor();
          break;
        case 'cigarette-pack':
          heldCig.pickUp();
          soundEngine.playMatchLight(kin.x, kin.y, kin.z);
          callbacksRef.current.onNotice?.('ولّعت السيجارة! دوس V أو زرار النفس عشان تشربها');
          emitHudIfChanged(true);
          break;
        case 'exit':
          callbacksRef.current.onEscapeExit();
          break;
        case 'tag':
          callbacksRef.current.onTagPlayer(prompt.id);
          break;
      }
    };

    const toggleFlashlight = () => {
      if (!flashlightOn && batteryLevel < 8) {
        soundEngine.playFlashlightClick(false);
        return;
      }
      flashlightOn = !flashlightOn;
      if (!flashlightOn) {
        batteryRechargeDelay = 0.7;
      }
      soundEngine.playFlashlightClick(flashlightOn);
      callbacksRef.current.onToggleFlashlight(flashlightOn);
      emitHudIfChanged(true);
    };

    const triggerJump = () => {
      queuedJumpForStep = true;
    };

    const addLookDelta = (dx: number, dy: number, sensitivity = 0.0024) => {
      const state = syncRef.current;
      const self = state.selfId ? state.players.find((p) => p.id === state.selfId) : undefined;
      localYaw -= dx * sensitivity;
      localPitch -= dy * sensitivity;

      if (self?.hidingInWardrobeId) {
        const w = activeMap.wardrobes.find((it) => it.id === self.hidingInWardrobeId);
        if (w) {
          const diff = THREE.MathUtils.clamp(angleDiff(localYaw, w.facingYaw), -0.42, 0.42);
          localYaw = w.facingYaw + diff;
        }
        localPitch = Math.max(-0.35, Math.min(0.35, localPitch));
      } else {
        localPitch = Math.max(-1.15, Math.min(1.15, localPitch));
      }
    };

    const requestLock = () => {
      try {
        if (document.pointerLockElement !== renderer.domElement && renderer.domElement.requestPointerLock) {
          const res = renderer.domElement.requestPointerLock() as unknown as Promise<void> | undefined;
          if (res && typeof res.catch === 'function') {
            res.catch(() => {
              // Graceful fallback to drag-look inside sandboxed iframe
            });
          }
        }
      } catch {
        // Ignore pointer lock rejection
      }
    };

    const triggerToolUse = () => {
      callbacksRef.current.onUseTool();
    };
    const triggerBanana = () => {
      callbacksRef.current.onThrowBanana();
    };
    const triggerEmote = (emote: EmoteId) => {
      callbacksRef.current.onSendEmote(emote);
    };
    const triggerCigarettePuff = () => {
      const res = heldCig.takePuff();
      if (!res.puffed) return;
      soundEngine.playCigarettePuff();
      if (res.finished) {
        callbacksRef.current.onNotice?.('السيجارة خلصت — خد واحدة تانية من أي علبة');
      }
      emitHudIfChanged(true);
    };
    const triggerCigaretteDrop = () => {
      if (!heldCig.getState().active) return;
      heldCig.drop();
      emitHudIfChanged(true);
    };

    inputBridgeRef.current = {
      joyX: 0,
      joyY: 0,
      sprint: false,
      triggerJump,
      addLookDelta: (dx, dy) => addLookDelta(dx, dy, 0.0046),
      toggleFlashlight,
      triggerInteract,
      triggerToolUse,
      triggerBanana,
      triggerEmote,
      triggerCigarettePuff,
      triggerCigaretteDrop,
      requestLock,
    };

    // Perform smooth server reconciliation by replaying unacked inputs on top of server snapshot
    const reconcileWithServer = (serverSnap: PlayerSnapshot, openDoors: Record<string, boolean>) => {
      const curAlpha = THREE.MathUtils.clamp(physAccum / FIXED_DT, 0, 1);
      const prevVisualX = prevKin.x + (kin.x - prevKin.x) * curAlpha + errX;
      const prevVisualY = prevKin.y + (kin.y - prevKin.y) * curAlpha + errY;
      const prevVisualZ = prevKin.z + (kin.z - prevKin.z) * curAlpha + errZ;

      // Drop acknowledged inputs
      pendingInputs = pendingInputs.filter((inp) => inp.seq > serverSnap.lastSeq);

      // Re-simulate from authoritative server state
      const sim: PlayerKinematics = {
        x: serverSnap.x,
        y: serverSnap.y,
        z: serverSnap.z,
        vx: serverSnap.vx,
        vy: serverSnap.vy,
        vz: serverSnap.vz,
        grounded: serverSnap.grounded,
        coyoteTimer: serverSnap.grounded ? 0.12 : 0,
        jumpBufferTimer: 0,
        moving: serverSnap.moving,
        sprinting: serverSnap.sprinting,
      };

      for (const inp of pendingInputs) {
        stepPlayerPhysics(
          sim,
          {
            moveX: inp.moveX,
            moveZ: inp.moveZ,
            yaw: inp.yaw,
            sprint: inp.sprint,
            jumpPressed: inp.jump,
          },
          inp.dt,
          openDoors,
          activeMap,
        );
      }

      const diffX = sim.x - kin.x;
      const diffY = sim.y - kin.y;
      const diffZ = sim.z - kin.z;
      const dist = Math.hypot(diffX, diffZ);

      if (dist > 2.2) {
        // Huge desync (e.g. respawn/teleport): snap cleanly
        kin.x = sim.x;
        kin.y = sim.y;
        kin.z = sim.z;
        kin.vx = sim.vx;
        kin.vy = sim.vy;
        kin.vz = sim.vz;
        kin.grounded = sim.grounded;
        prevKin.x = sim.x;
        prevKin.y = sim.y;
        prevKin.z = sim.z;
        errX = 0;
        errY = 0;
        errZ = 0;
      } else if (dist > 0.015 || Math.abs(diffY) > 0.03) {
        // Smooth reconciliation: keep rendered position continuous and decay tiny error offset exponentially
        kin.x = sim.x;
        kin.y = sim.y;
        kin.z = sim.z;
        kin.vx = sim.vx;
        kin.vy = sim.vy;
        kin.vz = sim.vz;
        kin.grounded = sim.grounded;
        prevKin.x += diffX;
        prevKin.y += diffY;
        prevKin.z += diffZ;
        errX = prevVisualX - (prevKin.x + (kin.x - prevKin.x) * curAlpha);
        errY = prevVisualY - (prevKin.y + (kin.y - prevKin.y) * curAlpha);
        errZ = prevVisualZ - (prevKin.z + (kin.z - prevKin.z) * curAlpha);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      keys.add(e.code);

      if (syncRef.current.phase !== 'exploring') return;
      if (e.repeat) return;

      if (e.code === 'Space') {
        triggerJump();
      } else if (e.code === 'KeyE') {
        triggerInteract();
      } else if (e.code === 'KeyF') {
        if (syncRef.current.toolsEnabled) {
          triggerToolUse();
        } else {
          toggleFlashlight();
        }
      } else if (e.code === 'KeyQ') {
        toggleFlashlight();
      } else if (e.code === 'KeyG') {
        triggerBanana();
      } else if (e.code === 'KeyV') {
        triggerCigarettePuff();
      } else if (e.code === 'KeyX') {
        triggerCigaretteDrop();
      } else if (e.code === 'Digit1') {
        triggerEmote('wave');
      } else if (e.code === 'Digit2') {
        triggerEmote('laugh');
      } else if (e.code === 'Digit3') {
        triggerEmote('scared');
      } else if (e.code === 'Digit4') {
        triggerEmote('point');
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keys.delete(e.code);
    };

    const onBlur = () => {
      keys.clear();
      draggingLook = false;
    };

    const onPointerLockChange = () => {
      pointerLocked = document.pointerLockElement === renderer.domElement;
      emitHudIfChanged(true);
    };

    const onMouseMove = (e: MouseEvent) => {
      if (syncRef.current.phase !== 'exploring') return;
      if (pointerLocked) {
        addLookDelta(e.movementX, e.movementY, 0.0022);
      } else if (draggingLook) {
        const dx = e.clientX - lastDragX;
        const dy = e.clientY - lastDragY;
        lastDragX = e.clientX;
        lastDragY = e.clientY;
        addLookDelta(dx, dy, 0.0042);
      }
    };

    const onMouseDown = (e: MouseEvent) => {
      if (syncRef.current.phase !== 'exploring') return;
      if (e.button === 0) {
        draggingLook = true;
        lastDragX = e.clientX;
        lastDragY = e.clientY;
      }
    };

    const onMouseUp = () => {
      draggingLook = false;
    };

    const onResize = () => {
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };

    const onOrientationResize = () => {
      window.setTimeout(onResize, 120);
      window.setTimeout(onResize, 320);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onOrientationResize);
    window.visualViewport?.addEventListener('resize', onResize);
    document.addEventListener('fullscreenchange', onOrientationResize);
    document.addEventListener('webkitfullscreenchange', onOrientationResize);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    renderer.domElement.addEventListener('mousedown', onMouseDown);
    document.addEventListener('pointerlockchange', onPointerLockChange);

    // Sample interpolated (or gently extrapolated) remote player states from timestamped snapshot buffer
    const sampleRemotePlayers = (nowPerf: number): Map<string, PlayerSnapshot> => {
      const result = new Map<string, PlayerSnapshot>();
      const state = syncRef.current;
      const buf = state.snapshotBuffer;

      if (buf.length === 0) {
        for (const p of state.players) {
          if (p.id !== state.selfId) result.set(p.id, p);
        }
        return result;
      }

      // Measure arrival jitter against expected server spacing whenever a fresh snapshot arrives
      const newest = buf[buf.length - 1];
      if (newest.serverTime !== lastSnapshotServerTime) {
        if (lastSnapshotSeenAt > 0) {
          const arrivalDt = nowPerf - lastSnapshotSeenAt;
          const serverDt = newest.serverTime - lastSnapshotServerTime;
          if (serverDt > 0 && serverDt < 250) {
            const jitter = Math.abs(arrivalDt - serverDt);
            jitterEstimateMs = jitterEstimateMs * 0.85 + jitter * 0.15;
            const targetDelay = THREE.MathUtils.clamp(
              SEND_INTERVAL_MS * 2.2 + jitterEstimateMs * 1.4,
              MIN_INTERP_DELAY_MS,
              MAX_INTERP_DELAY_MS,
            );
            interpDelayMs = interpDelayMs * 0.9 + targetDelay * 0.1;
          }
        }
        lastSnapshotSeenAt = nowPerf;
        lastSnapshotServerTime = newest.serverTime;
      }

      // Prune stale snapshots so buffer stays tight and fast
      while (buf.length > 2 && newest.serverTime - buf[0].serverTime > SNAPSHOT_RETENTION_MS) {
        buf.shift();
      }

      if (buf.length === 1) {
        for (const p of buf[0].players) {
          if (p.id !== state.selfId) result.set(p.id, p);
        }
        return result;
      }

      const renderTime = nowPerf + state.serverTimeOffset - interpDelayMs;
      const oldest = buf[0];

      // 1) Behind oldest buffered snapshot -> clamp cleanly to oldest (never cross-span the whole buffer)
      if (renderTime <= oldest.serverTime) {
        for (const p of oldest.players) {
          if (p.id !== state.selfId) result.set(p.id, p);
        }
        return result;
      }

      // 2) Ahead of newest snapshot -> short clamped dead-reckoning extrapolation for zero micro-freezes
      if (renderTime >= newest.serverTime) {
        const extraSec = Math.min(MAX_EXTRAPOLATION_MS, renderTime - newest.serverTime) / 1000;
        const damp = Math.exp(-3.5 * extraSec);
        for (const p of newest.players) {
          if (p.id === state.selfId) continue;
          if (p.hidingInWardrobeId || extraSec <= 0.001) {
            result.set(p.id, p);
            continue;
          }
          result.set(p.id, {
            ...p,
            x: p.x + p.vx * extraSec * damp,
            y: Math.max(0, p.y + p.vy * extraSec * damp),
            z: p.z + p.vz * extraSec * damp,
          });
        }
        return result;
      }

      // 3) Inside buffered window -> exact bracketing pair linear/angle interpolation
      let s0 = oldest;
      let s1 = buf[1];
      for (let i = 0; i < buf.length - 1; i++) {
        if (buf[i].serverTime <= renderTime && buf[i + 1].serverTime >= renderTime) {
          s0 = buf[i];
          s1 = buf[i + 1];
          break;
        }
      }

      const span = Math.max(1, s1.serverTime - s0.serverTime);
      const alpha = Math.max(0, Math.min(1, (renderTime - s0.serverTime) / span));

      const map0 = new Map<string, PlayerSnapshot>();
      for (const p of s0.players) map0.set(p.id, p);

      for (const p1 of s1.players) {
        if (p1.id === state.selfId) continue;
        const p0 = map0.get(p1.id);
        if (!p0 || p0.hidingInWardrobeId !== p1.hidingInWardrobeId) {
          result.set(p1.id, p1);
          continue;
        }
        // Guard against teleport jumps (e.g. respawn or wardrobe exit)
        if (Math.hypot(p1.x - p0.x, p1.z - p0.z) > 2.4) {
          result.set(p1.id, p1);
          continue;
        }
        result.set(p1.id, {
          ...p1,
          x: p0.x + (p1.x - p0.x) * alpha,
          y: p0.y + (p1.y - p0.y) * alpha,
          z: p0.z + (p1.z - p0.z) * alpha,
          vx: p0.vx + (p1.vx - p0.vx) * alpha,
          vy: p0.vy + (p1.vy - p0.vy) * alpha,
          vz: p0.vz + (p1.vz - p0.vz) * alpha,
          yaw: p0.yaw + angleDiff(p1.yaw, p0.yaw) * alpha,
          pitch: p0.pitch + (p1.pitch - p0.pitch) * alpha,
        });
      }

      return result;
    };

    let frameId = 0;
    let disposed = false;
    let lastTime = performance.now();
    let elapsed = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (st === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;

      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      elapsed += dt;

      // Update smoothed FPS every 500ms
      fpsFrames += 1;
      fpsTimer += dt;
      if (fpsTimer >= 0.5) {
        currentFps = Math.round(fpsFrames / fpsTimer);
        fpsFrames = 0;
        fpsTimer = 0;
      }

      const state = syncRef.current;
      if (state.mapId !== activeMapId) {
        swapWorldMap(state.mapId);
      }

      // Skip expensive real-time planar mirror passes outside gameplay (keeps mobile UI snappy)
      const mirrorsActive = state.phase === 'exploring';
      for (const m of house.extras.mirrors) {
        if (m.refl && m.refl.visible !== mirrorsActive) {
          m.refl.visible = mirrorsActive;
        }
      }

      // 1. Sconce flicker + Friday Night blackout dimming
      const blackoutMul = state.blackout ? 0.06 : 1;
      for (const sc of house.sconces) {
        const wave =
          Math.sin(elapsed * sc.flickerSpeed + sc.phase) * 0.14 +
          Math.sin(elapsed * sc.flickerSpeed * 2.7 + sc.phase * 1.3) * 0.08;
        const factor = Math.max(0.55, 1 + wave) * blackoutMul;
        sc.light.intensity = sc.baseIntensity * factor;
        sc.bulbMat.emissiveIntensity = 1.4 * factor;
      }

      // 1a. Multi-floor culling on House map: render only player's current floor + adjacent floor(s)
      const selfFloorIdx = activeMap.id === 'house' && state.phase === 'exploring' ? getHouseFloorIndex(kin.y) : 0;
      if (house.floorGroups) {
        for (let fi = 0; fi < house.floorGroups.length; fi++) {
          house.floorGroups[fi].visible = Math.abs(fi - selfFloorIdx) <= 1;
        }
        house.dustPoints.position.y = getHouseFloorY(selfFloorIdx);
      }

      // 1b. Sync dynamic world extras (broken props, keys, generators, tool pickups, bananas, shards)
      for (const [pid, obj] of house.extras.propMeshes.entries()) {
        const pDef = activeMap.id === 'house' ? activeMap.props.find((it) => it.id === pid) : undefined;
        const pFloorOk = !pDef || Math.abs((pDef.floor ?? 0) - selfFloorIdx) <= 1;
        obj.visible = pFloorOk && !state.brokenProps.includes(pid);
      }
      const showKeys = state.activeMode === 'keys_generators' || state.activeMode === 'friday_night';
      for (const [kid, obj] of house.extras.keyMeshes.entries()) {
        const k = state.keys.find((it) => it.id === kid);
        if (!showKeys || !k || k.collected) {
          obj.visible = false;
          continue;
        }
        if (k.drawerId) {
          const dr = house.drawers?.get(k.drawerId);
          const slide = dr ? dr.currentSlide : 0;
          obj.visible = slide > 0.03;
          obj.position.set(
            k.x + (dr ? dr.def.slideDirX * slide : 0),
            k.y + 0.022,
            k.z + (dr ? dr.def.slideDirZ * slide : 0),
          );
        } else {
          obj.visible = true;
          obj.position.set(k.x, k.y + 0.022, k.z);
        }
      }
      for (const [nid, obj] of house.extras.noteMeshes.entries()) {
        const nDef = activeMap.notes.find((it) => it.id === nid);
        if (nDef?.drawerId) {
          const dr = house.drawers?.get(nDef.drawerId);
          const slide = dr ? dr.currentSlide : 0;
          obj.visible = slide > 0.03;
          obj.position.set(
            nDef.x + (dr ? dr.def.slideDirX * slide : 0),
            nDef.y + 0.01,
            nDef.z + (dr ? dr.def.slideDirZ * slide : 0),
          );
        }
      }
      const showGens =
        state.activeMode === 'keys_generators' ||
        state.forestMission?.stage === 'generators' ||
        state.forestMission?.stage === 'escape';
      for (const [gid, gm] of house.extras.genMeshes.entries()) {
        const g = state.generators.find((it) => it.id === gid);
        gm.group.visible = Boolean(showGens && g);
        if (g) {
          gm.group.position.set(g.x, 0, g.z);
          gm.mat.color.setHex(g.on ? 0x22c55e : 0xef4444);
          gm.mat.emissive.setHex(g.on ? 0x22c55e : 0xef4444);
        }
      }
      for (const [tid, pm] of house.extras.pickupMeshes.entries()) {
        const tp = state.toolPickups.find((it) => it.id === tid);
        pm.visible = Boolean(state.toolsEnabled && tp && tp.available);
        if (tp) {
          pm.position.set(tp.x, tp.y ?? 0, tp.z);
        }
      }
      // Sync banana peels
      const bananaIds = new Set(state.bananas.map((b) => b.id));
      for (const b of state.bananas) {
        house.extras.addBananaMesh(b.id, b.x, b.z);
      }
      for (const existingId of Array.from(house.extras.bananaMeshes.keys())) {
        if (!bananaIds.has(existingId)) {
          house.extras.removeBananaMesh(existingId);
        }
      }
      // Drain shard bursts
      while (state.pendingShardBursts.length > 0) {
        const sb = state.pendingShardBursts.shift()!;
        house.extras.spawnShards(sb.x, sb.y, sb.z, sb.material);
      }
      house.extras.updateShards(dt);

      // Dynamic puzzle markers
      for (const pz of state.puzzles) {
        if (!house.extras.puzzleMeshes.has(pz.id)) {
          const pg = new THREE.Group();
          pg.position.set(pz.x, pz.y, pz.z);
          const mat = new THREE.MeshStandardMaterial({
            color: 0xf59e0b,
            emissive: 0xd97706,
            emissiveIntensity: 0.7,
            roughness: 0.4,
          });
          const box = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.38, 0.14), mat);
          pg.add(box);
          house.extras.group.add(pg);
          house.extras.puzzleMeshes.set(pz.id, { group: pg, mat });
        }
        const entry = house.extras.puzzleMeshes.get(pz.id)!;
        entry.mat.color.setHex(pz.solved ? 0x22c55e : 0xf59e0b);
        entry.mat.emissive.setHex(pz.solved ? 0x15803d : 0xd97706);
        entry.group.visible = pz.kind === 'code' || pz.kind === 'sequence' || pz.kind === 'clock' || pz.kind === 'rhythm';

        if (pz.secondaryPoints) {
          for (const pt of pz.secondaryPoints) {
            const pkey = `${pz.id}:${pt.id}`;
            if (!house.extras.partMeshes.has(pkey)) {
              const g = new THREE.Group();
              const label = pt.labelAr || '';
              if (pt.id === 'wood' || label.includes('حطب')) {
                // Stacked firewood log bundle tied with twine
                const logMat = new THREE.MeshStandardMaterial({ color: 0x4b3321, roughness: 0.94, metalness: 0.02 });
                const endMat = new THREE.MeshStandardMaterial({ color: 0x8d6c47, roughness: 0.92, metalness: 0.02 });
                const logGeo = new THREE.CylinderGeometry(0.068, 0.072, 0.56, 7);
                logGeo.rotateZ(Math.PI / 2);
                const ropeMat = new THREE.MeshStandardMaterial({ color: 0x7d6b4d, roughness: 0.96 });
                const l1 = new THREE.Mesh(logGeo, logMat);
                l1.position.set(0, 0.07, -0.08);
                const l2 = new THREE.Mesh(logGeo, logMat);
                l2.position.set(0, 0.07, 0.08);
                const l3 = new THREE.Mesh(logGeo, endMat);
                l3.position.set(0, 0.17, 0);
                l3.rotation.y = 0.08;
                const band = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.012, 5, 10), ropeMat);
                band.rotation.y = Math.PI / 2;
                band.position.set(0, 0.1, 0);
                g.position.set(pt.x, 0.0, pt.z);
                g.rotation.y = 0.35;
                g.add(l1, l2, l3, band);
              } else if (
                pt.id === 'paper' ||
                pt.id.startsWith('mp') ||
                label.includes('ورق') ||
                label.includes('خريطة')
              ) {
                // Aged parchment paper / torn map sheet resting flat
                const paperMat = new THREE.MeshStandardMaterial({
                  color: 0xd8c9a8,
                  emissive: 0x262015,
                  emissiveIntensity: 0.25,
                  roughness: 0.92,
                  side: THREE.DoubleSide,
                });
                const sheet = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.012, 0.28), paperMat);
                sheet.position.y = 0.01;
                const fold = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.014, 0.22), paperMat);
                fold.position.set(0.08, 0.022, -0.02);
                fold.rotation.y = 0.28;
                fold.rotation.z = 0.06;
                g.position.set(pt.x, pt.y >= 0.78 ? pt.y - 0.02 : 0.03, pt.z);
                g.rotation.y = pt.id.charCodeAt(0) * 0.7;
                g.add(sheet, fold);
              } else if (pt.id === 'match' || label.includes('كبريت')) {
                const boxMat = new THREE.MeshStandardMaterial({ color: 0x7c3e2b, roughness: 0.88 });
                const stripMat = new THREE.MeshStandardMaterial({ color: 0x2d2420, roughness: 0.95 });
                const box = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 0.12), boxMat);
                box.position.y = 0.03;
                const striker = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 0.015), stripMat);
                striker.position.set(0, 0.03, 0.062);
                g.position.set(pt.x, pt.y >= 0.78 ? pt.y - 0.02 : 0.03, pt.z);
                g.add(box, striker);
              } else if (pt.id.startsWith('tr') || label.includes('أثر')) {
                // Grounded muddy footprint pair (no glowing sphere)
                const mudMat = new THREE.MeshStandardMaterial({
                  color: 0x1e1812,
                  emissive: 0x16120c,
                  emissiveIntensity: 0.2,
                  roughness: 0.98,
                });
                const printGeo = new THREE.CylinderGeometry(0.09, 0.11, 0.018, 8);
                const leftPrint = new THREE.Mesh(printGeo, mudMat);
                leftPrint.scale.set(0.8, 1, 1.8);
                leftPrint.position.set(-0.14, 0.012, 0.08);
                const rightPrint = new THREE.Mesh(printGeo, mudMat);
                rightPrint.scale.set(0.8, 1, 1.8);
                rightPrint.position.set(0.14, 0.012, -0.08);
                g.position.set(pt.x, 0, pt.z);
                g.rotation.y = 0.25;
                g.add(leftPrint, rightPrint);
              } else if (pt.id.startsWith('bk') || label.includes('كتاب')) {
                const coverMat = new THREE.MeshStandardMaterial({ color: 0x4b2a22, roughness: 0.85 });
                const pagesMat = new THREE.MeshStandardMaterial({ color: 0xd9cdb4, roughness: 0.95 });
                const cover = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.07, 0.36), coverMat);
                cover.position.y = 0.035;
                const pages = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.055, 0.33), pagesMat);
                pages.position.set(0.015, 0.035, 0);
                g.position.set(pt.x, pt.y, pt.z);
                g.rotation.y = 0.4;
                g.add(cover, pages);
              } else if (pt.id.startsWith('b') && label.includes('زرار')) {
                const plateMat = new THREE.MeshStandardMaterial({ color: 0x3f3c37, roughness: 0.6, metalness: 0.5 });
                const btnMat = new THREE.MeshStandardMaterial({ color: 0xb68d40, roughness: 0.35, metalness: 0.8 });
                const plate = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 0.05), plateMat);
                const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.06, 10), btnMat);
                btn.rotation.x = Math.PI / 2;
                btn.position.z = 0.035;
                g.position.set(pt.x, pt.y, pt.z);
                g.add(plate, btn);
              } else {
                // Antique brass key fallback (no glowing blue ball)
                const keyMat = new THREE.MeshStandardMaterial({
                  color: 0xb68d40,
                  emissive: 0x3a2a0b,
                  emissiveIntensity: 0.35,
                  roughness: 0.35,
                  metalness: 0.85,
                });
                const ring = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.02, 7, 14), keyMat);
                ring.rotation.x = Math.PI / 2;
                ring.position.set(-0.07, 0.02, 0);
                const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.026, 0.04), keyMat);
                shaft.position.set(0.09, 0.02, 0);
                const teeth = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.026, 0.085), keyMat);
                teeth.position.set(0.16, 0.02, 0.04);
                g.position.set(pt.x, Math.max(0.04, pt.y), pt.z);
                g.add(ring, shaft, teeth);
              }
              house.extras.group.add(g);
              house.extras.partMeshes.set(pkey, { puzzleId: pz.id, partId: pt.id, mesh: g });
            }
            const pr = house.extras.partMeshes.get(pkey)!;
            pr.mesh.visible = !pz.solved && !pt.active;
          }
        }
      }

      // Cemetery gate key halves (grounded aged-brass/iron broken key resting on the dirt)
      if (state.gate) {
        const activeGateIds = new Set(state.gate.parts.map((p) => p.id));
        for (const existingId of Array.from(house.extras.gatePartMeshes.keys())) {
          if (!activeGateIds.has(existingId)) {
            const old = house.extras.gatePartMeshes.get(existingId);
            if (old) house.extras.group.remove(old);
            house.extras.gatePartMeshes.delete(existingId);
          }
        }
        for (const pt of state.gate.parts) {
          if (!house.extras.gatePartMeshes.has(pt.id)) {
            const kg = new THREE.Group();
            kg.position.set(pt.x, 0.055, pt.z);
            kg.rotation.y = pt.id.includes('west') ? 0.55 : -0.7;

            const metalMat = new THREE.MeshStandardMaterial({
              color: 0xb68d40,
              emissive: 0x3b2a0c,
              emissiveIntensity: 0.45,
              roughness: 0.38,
              metalness: 0.82,
            });
            // Broken key half resting on a small cloth rag so it reads cleanly under flashlight
            const clothMat = new THREE.MeshStandardMaterial({
              color: 0x6b655c,
              roughness: 0.95,
              metalness: 0.02,
            });
            const rag = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.015, 0.28), clothMat);
            rag.position.y = -0.04;
            const ring = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.026, 7, 14), metalMat);
            ring.rotation.x = Math.PI / 2;
            ring.position.set(-0.08, 0.0, 0);
            const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.032, 0.055), metalMat);
            shaft.position.set(0.1, 0.0, 0);
            const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.032, 0.095), metalMat);
            tooth.position.set(0.16, 0.0, 0.05);
            kg.add(rag, ring, shaft, tooth);
            house.extras.group.add(kg);
            house.extras.gatePartMeshes.set(pt.id, kg);
          }
          const mesh = house.extras.gatePartMeshes.get(pt.id)!;
          mesh.visible = !pt.collected;
        }
      } else if (house.extras.gatePartMeshes.size > 0) {
        for (const [gid, old] of house.extras.gatePartMeshes.entries()) {
          house.extras.group.remove(old);
          house.extras.gatePartMeshes.delete(gid);
        }
      }

      // Extended forest mission visuals (lanterns, grave note, matches, candle, safe, window code, rocker, wolves, bell-man)
      if (house.extras.forest && state.forestMission) {
        house.extras.forest.syncMission(state.forestMission, elapsed, state.exitUnlocked);
      }

      // House Exit Door 5-lock escape visuals (items, code note, falling locks, LEDs, blinking alarm, swinging leaves)
      if (activeMap.id === 'house') {
        const heGroupName = '__houseEscapeGroup';
        let heGroup = house.extras.group.getObjectByName(heGroupName) as THREE.Group | undefined;
        if (state.houseEscape) {
          const he = state.houseEscape;
          if (!heGroup) {
            heGroup = new THREE.Group();
            heGroup.name = heGroupName;
            // Code note on dining table
            const noteMat = new THREE.MeshStandardMaterial({
              color: 0xfef3c7,
              emissive: 0xd97706,
              emissiveIntensity: 0.42,
              roughness: 0.85,
            });
            const noteMesh = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.02, 0.36), noteMat);
            noteMesh.name = 'he:codeNote';
            noteMesh.rotation.y = 0.22;
            heGroup.add(noteMesh);

            for (const it of he.items) {
              const ig = new THREE.Group();
              ig.name = `he:${it.id}`;
              if (it.id === 'hammer') {
                const woodMat = new THREE.MeshStandardMaterial({ color: 0x7c4a21, roughness: 0.82 });
                const steelMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.82, roughness: 0.32 });
                const handle = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.036, 0.042), woodMat);
                handle.position.set(-0.04, 0.018, 0);
                const head = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.052, 0.16), steelMat);
                head.position.set(0.14, 0.026, 0);
                ig.add(handle, head);
                ig.rotation.y = 0.32;
              } else if (it.id === 'pliers') {
                const gripMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.6 });
                const steelMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.86, roughness: 0.28 });
                const g1 = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.024, 0.03), gripMat);
                g1.position.set(-0.06, 0.014, -0.026);
                g1.rotation.y = -0.14;
                const g2 = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.024, 0.03), gripMat);
                g2.position.set(-0.06, 0.014, 0.026);
                g2.rotation.y = 0.14;
                const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.028, 0.055), steelMat);
                jaw.position.set(0.08, 0.016, 0);
                ig.add(g1, g2, jaw);
                ig.rotation.y = -0.45;
              } else {
                const isRed = it.id === 'red_key';
                const kMat = new THREE.MeshStandardMaterial({
                  color: isRed ? 0xef4444 : 0xcbd5e1,
                  emissive: isRed ? 0x991b1b : 0x334155,
                  emissiveIntensity: isRed ? 0.85 : 0.45,
                  metalness: isRed ? 0.55 : 0.88,
                  roughness: 0.28,
                });
                const ring = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.022, 8, 14), kMat);
                ring.rotation.x = Math.PI / 2;
                ring.position.set(-0.08, 0.022, 0);
                const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.026, 0.036), kMat);
                shaft.position.set(0.07, 0.022, 0);
                const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.026, 0.062), kMat);
                tooth.position.set(0.14, 0.022, 0.03);
                ig.add(ring, shaft, tooth);
              }
              heGroup.add(ig);
            }
            house.extras.group.add(heGroup);
          }

          // Update code note position/visibility
          const cnObj = heGroup.getObjectByName('he:codeNote');
          if (cnObj) {
            const cn = he.codeNote;
            if (cn.drawerId) {
              const dr = house.drawers?.get(cn.drawerId);
              const slide = dr ? dr.currentSlide : 0;
              cnObj.visible = slide > 0.03;
              cnObj.position.set(
                cn.x + (dr ? dr.def.slideDirX * slide : 0),
                cn.y + 0.01,
                cn.z + (dr ? dr.def.slideDirZ * slide : 0),
              );
            } else {
              cnObj.visible = true;
              cnObj.position.set(cn.x, cn.y + 0.01, cn.z);
            }
          }

          // Update escape tool/key positions & drawer sliding
          for (const it of he.items) {
            const obj = heGroup.getObjectByName(`he:${it.id}`);
            if (!obj) continue;
            if (it.collected) {
              obj.visible = false;
              continue;
            }
            if (it.drawerId) {
              const dr = house.drawers?.get(it.drawerId);
              const slide = dr ? dr.currentSlide : 0;
              obj.visible = slide > 0.03;
              obj.position.set(
                it.x + (dr ? dr.def.slideDirX * slide : 0),
                it.y,
                it.z + (dr ? dr.def.slideDirZ * slide : 0),
              );
            } else {
              obj.visible = true;
              obj.position.set(it.x, it.y, it.z);
            }
          }

          // Animate heavy wooden exit door rig (LEDs red->green, falling locks, blinking alarm, double swing)
          const er = house.exitDoorRig;
          if (er) {
            const setLed = (mat: THREE.MeshStandardMaterial, ok: boolean, blink = false) => {
              const hex = ok ? 0x22c55e : 0xef4444;
              mat.color.setHex(hex);
              mat.emissive.setHex(hex);
              mat.emissiveIntensity = ok ? 1.85 : blink ? (Math.sin(elapsed * 7.5) > 0 ? 2.2 : 0.25) : 1.5;
            };
            setLed(er.ledMats.planks, he.planksRemoved);
            setLed(er.ledMats.chain, he.chainRemoved);
            setLed(er.ledMats.keypad, he.keypadSolved);
            setLed(er.ledMats.alarm, he.alarmCut);
            setLed(er.ledMats.red_lock, he.redLockOpened);

            er.keypadScreenMat.color.setHex(he.keypadSolved ? 0x166534 : 0x7f1d1d);
            er.keypadScreenMat.emissive.setHex(he.keypadSolved ? 0x22c55e : 0xef4444);

            setLed(er.alarmBulbMats[0], he.alarmCut, true);
            setLed(er.alarmBulbMats[1], he.alarmCut, true);

            er.planksFall = THREE.MathUtils.damp(er.planksFall, he.planksRemoved ? 1 : 0, 7, dt);
            er.planksGroup.position.y = -0.82 * er.planksFall;
            er.planksGroup.position.z = -0.16 - 0.34 * er.planksFall;
            er.planksGroup.rotation.x = -1.35 * er.planksFall;

            er.chainFall = THREE.MathUtils.damp(er.chainFall, he.chainRemoved ? 1 : 0, 8, dt);
            er.chainGroup.position.y = 1.32 - 1.24 * er.chainFall;
            er.chainGroup.position.z = -0.17 - 0.28 * er.chainFall;
            er.chainGroup.rotation.x = -1.4 * er.chainFall;

            er.redLockFall = THREE.MathUtils.damp(er.redLockFall, he.redLockOpened ? 1 : 0, 8.5, dt);
            er.redLockGroup.position.y = 1.0 - 0.9 * er.redLockFall;
            er.redLockGroup.position.z = -0.21 - 0.26 * er.redLockFall;
            er.redLockGroup.rotation.x = -1.4 * er.redLockFall;

            er.wireDrop = THREE.MathUtils.damp(er.wireDrop, he.alarmCut ? 1 : 0, 9, dt);
            er.alarmWire.rotation.z = Math.PI / 2 - 1.05 * er.wireDrop;
            er.alarmWire.position.y = -0.08 - 0.22 * er.wireDrop;

            const allOpen = state.exitUnlocked || he.doorOpen;
            er.signMat.emissive.setHex(allOpen ? 0x16a34a : 0x9b2222);
            er.exitLight.color.setHex(allOpen ? 0x22c55e : 0xc93535);
            const targetSwing = allOpen ? Math.PI * 0.46 : 0;
            er.doorOpenAngle = THREE.MathUtils.damp(er.doorOpenAngle, targetSwing, 3.2, dt);
            er.leftPivot.rotation.y = er.doorOpenAngle;
            er.rightPivot.rotation.y = -er.doorOpenAngle;
          }
        } else if (heGroup) {
          house.extras.group.remove(heGroup);
        }
      }

      // 2. Drift dust particles
      house.dustPoints.rotation.y = elapsed * 0.012;
      house.dustPoints.position.y = Math.sin(elapsed * 0.35) * 0.08;

      // 3. Smooth interactive doors (and double-wing cemetery gate)
      for (const [doorId, rig] of house.doors.entries()) {
        const isOpen = Boolean(state.doors[doorId]);
        if (rig.secondPivot) {
          rig.targetAngle = isOpen ? Math.PI * 0.48 : 0;
          rig.currentAngle = THREE.MathUtils.damp(rig.currentAngle, rig.targetAngle, 2.2, dt);
          rig.pivot.rotation.y = rig.currentAngle;
          rig.secondPivot.rotation.y = -rig.currentAngle;
        } else {
          const openAngle = Math.PI * 0.49 * rig.def.swingDir * rig.def.hingeSide;
          rig.targetAngle = isOpen ? openAngle : 0;
          rig.currentAngle = THREE.MathUtils.damp(rig.currentAngle, rig.targetAngle, 8.5, dt);
          rig.pivot.rotation.y = rig.currentAngle;
        }
      }

      // 3b. Smooth sliding drawers (House map)
      if (house.drawers) {
        for (const [drawerId, dr] of house.drawers.entries()) {
          const isOpen = Boolean(state.drawers?.[drawerId]);
          dr.targetSlide = isOpen ? dr.def.maxSlide : 0;
          dr.currentSlide = THREE.MathUtils.damp(dr.currentSlide, dr.targetSlide, 9.5, dt);
          dr.group.position.set(
            dr.def.x + dr.def.slideDirX * dr.currentSlide,
            dr.def.y,
            dr.def.z + dr.def.slideDirZ * dr.currentSlide,
          );
        }
      }

      for (const [wid, wrig] of house.wardrobes.entries()) {
        const occupied = Boolean(state.wardrobesOccupied[wid]);
        const prev = prevWardrobesOccupied.get(wid);
        if (prev !== undefined && prev !== occupied) {
          // Swing both slatted wardrobe doors wide open when someone enters or exits
          wrig.swingTimer = 0.9;
        }
        prevWardrobesOccupied.set(wid, occupied);
        wrig.occupied = occupied;

        if (wrig.swingTimer > 0) {
          wrig.swingTimer = Math.max(0, wrig.swingTimer - dt);
        }
        const selfHidingHere =
          state.selfId && state.wardrobesOccupied[wid] === state.selfId;
        const targetOpen =
          wrig.swingTimer > 0 ? 1.15 : selfHidingHere ? 0.06 : 0;
        wrig.doorAngle = THREE.MathUtils.damp(wrig.doorAngle, targetOpen, 8.5, dt);
        // Outward swing toward local -Z front face
        wrig.leftDoor.rotation.y = wrig.doorAngle;
        wrig.rightDoor.rotation.y = -wrig.doorAngle;
      }

      // 4. Local Player Prediction, Reconciliation & Smooth Camera Follow
      if (state.phase === 'exploring') {
        const self = state.selfId ? state.players.find((p) => p.id === state.selfId) : undefined;

        if (self && self.id !== lastSpawnedSelfId) {
          lastSpawnedSelfId = self.id;
          seq = 0;
          lastReconciledVersion = state.latestServerSelfVersion;
          physAccum = 0;
          queuedJumpForStep = false;
          kin.x = self.x;
          kin.y = self.y;
          kin.z = self.z;
          kin.vx = 0;
          kin.vy = 0;
          kin.vz = 0;
          kin.grounded = true;
          prevKin.x = self.x;
          prevKin.y = self.y;
          prevKin.z = self.z;
          camX = self.x;
          camY = PLAYER_EYE_HEIGHT;
          camZ = self.z;
          localYaw = self.yaw;
          localPitch = self.pitch;
          flashlightOn = self.flashlightOn;
          batteryLevel = 100;
          batteryRechargeDelay = 0;
          pendingInputs = [];
          errX = errY = errZ = 0;
          lastLocalStepCycle = Math.floor((bobTime + Math.PI * 0.5) / (Math.PI * 2));
        }

        const isHiding = Boolean(self?.hidingInWardrobeId);
        const isCaught = Boolean(self?.caught);
        const inJumpScare = state.monsterScareUntil > Date.now();
        let renderX = kin.x;
        let renderY = kin.y;
        let renderZ = kin.z;

        if (isCaught && !inJumpScare) {
          // Spectate camera: smoothly follow first surviving teammate, or slowly orbit house/Crawler
          const targetMate = state.players.find((p) => p.id !== state.selfId && !p.caught);
          if (targetMate) {
            const backX = Math.sin(targetMate.yaw) * 2.1;
            const backZ = Math.cos(targetMate.yaw) * 2.1;
            camX = THREE.MathUtils.damp(camX, targetMate.x + backX, 6, dt);
            camY = THREE.MathUtils.damp(camY, 2.05, 6, dt);
            camZ = THREE.MathUtils.damp(camZ, targetMate.z + backZ, 6, dt);
            camera.position.set(camX, camY, camZ);
            camera.lookAt(targetMate.x, 1.35, targetMate.z);
          } else {
            const orbitX = Math.sin(elapsed * 0.45) * 4.5 + crawlerX;
            const orbitZ = Math.cos(elapsed * 0.45) * 4.5 + crawlerZ;
            camX = THREE.MathUtils.damp(camX, orbitX, 4, dt);
            camY = THREE.MathUtils.damp(camY, 2.3, 4, dt);
            camZ = THREE.MathUtils.damp(camZ, orbitZ, 4, dt);
            camera.position.set(camX, camY, camZ);
            camera.lookAt(crawlerX, 1.0, crawlerZ);
          }
          flashlight.intensity = 8;
          flashlight.position.copy(camera.position);
          camera.getWorldDirection(_camForward);
          flashlight.target.position.copy(camera.position).addScaledVector(_camForward, 8);
          selfBounce.position.copy(camera.position);
          selfBounce.intensity = 0.7;
          curPrompt = null;
          emitHudIfChanged();
        } else if (isCaught && inJumpScare) {
          // Hold camera steady while standing Crawler jumps in front of face screaming!
          const shakeX = (Math.random() - 0.5) * 0.06;
          const shakeY = (Math.random() - 0.5) * 0.06;
          camera.position.set(camX + shakeX, camY + shakeY, camZ);
          camera.rotation.set(0.06, localYaw, (Math.random() - 0.5) * 0.08, 'YXZ');
          flashlight.position.copy(camera.position);
          _camForward.set(0, 0, -1).applyEuler(camera.rotation);
          flashlight.target.position.copy(camera.position).addScaledVector(_camForward, 4);
          flashlight.intensity = 28;
          selfBounce.position.copy(camera.position);
          selfBounce.intensity = 1.6;
          curPrompt = null;
          emitHudIfChanged();
        } else if (isHiding && self?.hidingInWardrobeId) {
          const w = activeMap.wardrobes.find((it) => it.id === self.hidingInWardrobeId);
          if (w) {
            const inside = getWardrobeInsidePosition(w);
            if (!prevHiding) {
              localYaw = w.facingYaw;
              localPitch = 0;
              pendingInputs = [];
              physAccum = 0;
              queuedJumpForStep = false;
            }
            kin.x = THREE.MathUtils.damp(kin.x, inside.x, 14, dt);
            kin.z = THREE.MathUtils.damp(kin.z, inside.z, 14, dt);
            const wFloorY = activeMap.id === 'house' ? getHouseFloorY(w.floor ?? 0) : 0;
            kin.y = THREE.MathUtils.damp(kin.y, wFloorY, 14, dt);
            kin.vx = 0;
            kin.vy = 0;
            kin.vz = 0;
            prevKin.x = kin.x;
            prevKin.y = kin.y;
            prevKin.z = kin.z;
            errX = errY = errZ = 0;
          }
          renderX = kin.x;
          renderY = kin.y;
          renderZ = kin.z;
          prevHiding = true;
          physAccum = Math.min(physAccum + dt, FIXED_DT * 2);
          while (physAccum >= FIXED_DT) {
            physAccum -= FIXED_DT;
            seq += 1;
            callbacksRef.current.onSendInput({
              seq,
              moveX: 0,
              moveZ: 0,
              yaw: localYaw,
              pitch: localPitch,
              sprint: false,
              jump: false,
              dt: FIXED_DT,
            });
          }
        } else if (self) {
          if (prevHiding) {
            kin.x = self.x;
            kin.y = self.y;
            kin.z = self.z;
            kin.vx = 0;
            kin.vy = 0;
            kin.vz = 0;
            kin.grounded = true;
            prevKin.x = self.x;
            prevKin.y = self.y;
            prevKin.z = self.z;
            localYaw = self.yaw;
            pendingInputs = [];
            physAccum = 0;
            queuedJumpForStep = false;
            errX = errY = errZ = 0;
            prevHiding = false;
          }

          // Reconcile first against any newly arrived authoritative server snapshot
          if (state.latestServerSelf && state.latestServerSelfVersion !== lastReconciledVersion) {
            lastReconciledVersion = state.latestServerSelfVersion;
            reconcileWithServer(state.latestServerSelf, state.doors);
          }

          // Gather latest input
          let moveX = inputBridgeRef.current.joyX;
          let moveZ = inputBridgeRef.current.joyY;
          if (keys.has('KeyW') || keys.has('ArrowUp')) moveZ += 1;
          if (keys.has('KeyS') || keys.has('ArrowDown')) moveZ -= 1;
          if (keys.has('KeyD') || keys.has('ArrowRight')) moveX += 1;
          if (keys.has('KeyA') || keys.has('ArrowLeft')) moveX -= 1;
          const mag = Math.hypot(moveX, moveZ);
          if (mag > 1) {
            moveX /= mag;
            moveZ /= mag;
          }

          const sprint =
            keys.has('ShiftLeft') ||
            keys.has('ShiftRight') ||
            inputBridgeRef.current.sprint;

          // Deterministic fixed-timestep (30 Hz) prediction & send in exact lockstep with server
          // Cap accumulator to avoid bursting server simBudget after tab switch/lag spike
          physAccum = Math.min(physAccum + dt, FIXED_DT * 3);

          while (physAccum >= FIXED_DT) {
            physAccum -= FIXED_DT;
            prevKin.x = kin.x;
            prevKin.y = kin.y;
            prevKin.z = kin.z;

            seq += 1;
            const jumpNow = queuedJumpForStep;
            queuedJumpForStep = false;

            const packet: PendingInput = {
              seq,
              moveX,
              moveZ,
              yaw: localYaw,
              sprint,
              jump: jumpNow,
              dt: FIXED_DT,
            };
            pendingInputs.push(packet);
            if (pendingInputs.length > 60) pendingInputs.shift();

            const prevVy = kin.vy;
            const jumped = stepPlayerPhysics(
              kin,
              {
                moveX: packet.moveX,
                moveZ: packet.moveZ,
                yaw: packet.yaw,
                sprint: packet.sprint,
                jumpPressed: packet.jump,
              },
              FIXED_DT,
              state.doors,
              activeMap,
            );
            if (jumped) {
              soundEngine.playJump();
            }

            if (!wasGrounded && kin.grounded) {
              if (prevVy < -2.2) {
                landingDipVel = Math.max(-1.6, prevVy * 0.16);
              }
              if (prevVy < -1.8) {
                soundEngine.playLand(Math.min(1, Math.abs(prevVy) / 7));
              }
            }
            wasGrounded = kin.grounded;

            callbacksRef.current.onSendInput({
              seq: packet.seq,
              moveX: packet.moveX,
              moveZ: packet.moveZ,
              yaw: packet.yaw,
              pitch: localPitch,
              sprint: packet.sprint,
              jump: packet.jump,
              dt: packet.dt,
            });
          }

          // Sub-frame interpolation between prevKin and kin (silky 60/120/144 Hz!)
          const alpha = THREE.MathUtils.clamp(physAccum / FIXED_DT, 0, 1);
          renderX = prevKin.x + (kin.x - prevKin.x) * alpha;
          renderY = prevKin.y + (kin.y - prevKin.y) * alpha;
          renderZ = prevKin.z + (kin.z - prevKin.z) * alpha;

          // Decay reconciliation error offset smoothly (zero snaps!)
          const errDecay = Math.exp(-16 * dt);
          errX *= errDecay;
          errY *= errDecay;
          errZ *= errDecay;
          if (Math.abs(errX) < 0.0015) errX = 0;
          if (Math.abs(errY) < 0.0015) errY = 0;
          if (Math.abs(errZ) < 0.0015) errZ = 0;

          // Smooth head-bob blend weight (idle -> walk -> sprint)
          const horizSpeed = Math.hypot(kin.vx, kin.vz);
          const targetBobW = kin.grounded && horizSpeed > 0.25 ? Math.min(1, horizSpeed / 3.5) : 0;
          bobWeight = THREE.MathUtils.damp(bobWeight, targetBobW, 10, dt);
          if (kin.grounded && horizSpeed > 0.25) {
            bobTime += dt * (kin.sprinting ? 12.6 : 8.4) * Math.min(1.2, horizSpeed / 3.5);
            const stepCycle = Math.floor((bobTime + Math.PI * 0.5) / (Math.PI * 2));
            if (stepCycle > lastLocalStepCycle) {
              lastLocalStepCycle = stepCycle;
              soundEngine.playFootstep(
                renderX,
                renderY + 0.05,
                renderZ,
                getFloorTypeForMap(activeMap, renderX, renderZ, renderY),
                kin.sprinting,
                true,
              );
            }
          }

          // Subtle FOV kick when sprinting
          const targetFov = kin.sprinting ? 74 : 70;
          if (Math.abs(camera.fov - targetFov) > 0.05) {
            camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 7, dt);
            camera.updateProjectionMatrix();
          }
        }

        // Landing dip spring
        landingDipVel += -landingDip * 95 * dt;
        landingDipVel *= Math.exp(-12 * dt);
        landingDip += landingDipVel * dt;

        // Directly follow sub-frame interpolated position + decayed reconciliation offset (crisp, zero lag!)
        camX = renderX + errX;
        camY = (isHiding ? 1.56 + renderY : PLAYER_EYE_HEIGHT + renderY + errY) + landingDip;
        camZ = renderZ + errZ;

        const bobY = isHiding ? 0 : Math.sin(bobTime) * 0.038 * bobWeight;
        const bobX = isHiding ? 0 : Math.cos(bobTime * 0.5) * 0.016 * bobWeight;

        // Banana slip trigger & camera spin wobble
        if (!isHiding) {
          for (const b of state.bananas) {
            if (localSlippedBananas.has(b.id)) continue;
            if (Math.hypot(renderX - b.x, renderZ - b.z) < 0.72 && kin.grounded) {
              localSlippedBananas.add(b.id);
              slipSpinTimer = 0.85;
              soundEngine.playBananaSlip(renderX, 0.2, renderZ, true);
              callbacksRef.current.onBananaSlip(b.id);
              break;
            }
          }
        }
        if (state.pendingSlipSpin) {
          state.pendingSlipSpin = false;
          slipSpinTimer = 0.85;
        }
        let slipRoll = 0;
        let slipDip = 0;
        if (slipSpinTimer > 0) {
          slipSpinTimer = Math.max(0, slipSpinTimer - dt);
          slipRoll = Math.sin(slipSpinTimer * 18) * 0.35 * (slipSpinTimer / 0.85);
          slipDip = -0.35 * Math.sin((slipSpinTimer / 0.85) * Math.PI);
          localYaw += dt * 5.2 * (slipSpinTimer / 0.85);
        }

        // Dynamic reverb zone update (stronger echo in corridors, outdoor on rooftop)
        const nextZone = getReverbZoneForMap(activeMap, camX, camZ, renderY);
        if (nextZone !== lastReverbZone) {
          lastReverbZone = nextZone;
          soundEngine.setReverbZone(nextZone);
          callbacksRef.current.onReverbZoneChange(nextZone);
        }

        // Mirror scare check (client-only, cooldown >= 2 minutes, no blood)
        if (!isHiding && now - lastMirrorScareAt > 120_000) {
          const fwdX = -Math.sin(localYaw);
          const fwdZ = -Math.cos(localYaw);
          let staringMirror = false;
          for (const m of house.extras.mirrors) {
            const dx = m.def.x - camX;
            const dz = m.def.z - camZ;
            const dist = Math.hypot(dx, dz);
            if (dist < 3.6) {
              const dot = (dx * fwdX + dz * fwdZ) / Math.max(0.01, dist);
              if (dot > 0.72) {
                staringMirror = true;
                break;
              }
            }
          }
          if (staringMirror) {
            mirrorStareAccum += dt;
            if (mirrorStareAccum > 1.8 && !mirrorArmed && Math.random() < 0.35 * dt) {
              mirrorArmed = true;
              mirrorArmedYaw = localYaw;
            }
          } else {
            mirrorStareAccum = Math.max(0, mirrorStareAccum - dt * 0.6);
          }
          if (mirrorArmed && Math.abs(angleDiff(localYaw, mirrorArmedYaw)) > 1.35) {
            mirrorArmed = false;
            lastMirrorScareAt = now;
            soundEngine.playMirrorSting();
            callbacksRef.current.onMirrorScare();
          }
        }

        // Skip normal camera/flashlight override when caught (already handled by spectate/jumpscare branches)
        if (!isCaught) {
          camera.position.set(
            camX + Math.cos(localYaw) * bobX,
            camY + bobY + slipDip,
            camZ - Math.sin(localYaw) * bobX,
          );
          camera.rotation.set(localPitch, localYaw, slipRoll, 'YXZ');

          // Smooth handheld flashlight follow
          const modeDef = getModeDefinition(state.activeMode);
          const blindActive = modeDef.blindVisionEnabled && state.blindVisionPreview;
          const fogExp = scene.fog as THREE.FogExp2;
          const targetFog = blindActive
            ? modeDef.blindVisionFogDensity
            : state.blackout
              ? 0.145
              : activeMap.atmosphere.fogDensity;
          const targetExposure = blindActive ? modeDef.blindVisionExposure : state.blackout ? 0.55 : 1.08;
          const targetHemi = blindActive ? 0.05 : state.blackout ? 0.08 : activeMap.atmosphere.hemiIntensity;

          fogExp.density = THREE.MathUtils.damp(fogExp.density, targetFog, 6, dt);
          renderer.toneMappingExposure = THREE.MathUtils.damp(
            renderer.toneMappingExposure,
            targetExposure,
            6,
            dt,
          );
          hemi.intensity = THREE.MathUtils.damp(hemi.intensity, targetHemi, 6, dt);

          // Battery drain while ON, slow recharge while OFF or hiding
          if (flashlightOn && !isHiding && !blindActive) {
            batteryLevel = Math.max(0, batteryLevel - 2.6 * dt);
            batteryRechargeDelay = 0.7;
            if (batteryLevel <= 0) {
              batteryLevel = 0;
              flashlightOn = false;
              soundEngine.playFlashlightClick(false);
              callbacksRef.current.onToggleFlashlight(false);
            }
          } else if (batteryLevel < 100) {
            if (batteryRechargeDelay > 0) {
              batteryRechargeDelay = Math.max(0, batteryRechargeDelay - dt);
            } else {
              batteryLevel = Math.min(100, batteryLevel + 1.5 * dt);
            }
          }

          // Realistic low-battery flicker below 22%
          let batteryFlicker = 1;
          if (flashlightOn && !isHiding && !blindActive && batteryLevel < 22) {
            const lowFactor = 1 - batteryLevel / 22;
            const wave = Math.sin(elapsed * 34) * Math.sin(elapsed * 19 + 1.3);
            batteryFlicker = wave > 0.65 - lowFactor * 0.35 ? 0.25 : 1;
          }

          _camForward.set(0, 0, -1).applyEuler(camera.rotation);
          _targetPos.copy(camera.position).addScaledVector(_camForward, 10);
          flashPos.lerp(camera.position, Math.min(1, dt * 18));
          flashTarget.lerp(_targetPos, Math.min(1, dt * 15));
          flashlight.position.copy(flashPos);
          flashlight.target.position.copy(flashTarget);
          flashlight.intensity = blindActive ? 0 : flashlightOn && !isHiding ? 20 * batteryFlicker : 0;
          selfBounce.position.copy(camera.position);
          selfBounce.intensity = blindActive ? 0.06 : isHiding ? 0.35 : flashlightOn ? 1.05 * batteryFlicker : 0.45;

          soundEngine.updateListener(
            camera.position.x,
            camera.position.y,
            camera.position.z,
            localYaw,
            localPitch,
          );

          curPrompt = computeNearestPrompt();
          emitHudIfChanged();
        }
        heldCig.update(dt, elapsed, Math.hypot(kin.vx, kin.vz) > 0.25 && !isHiding);
      } else {
        // Atmospheric flythrough on Home / Lobby (normal clear visibility)
        const fogExp = scene.fog as THREE.FogExp2;
        fogExp.density = THREE.MathUtils.damp(fogExp.density, 0.082, 5, dt);
        renderer.toneMappingExposure = THREE.MathUtils.damp(renderer.toneMappingExposure, 1.08, 5, dt);
        hemi.intensity = THREE.MathUtils.damp(hemi.intensity, 0.42, 5, dt);

        const swayX = Math.sin(elapsed * 0.16) * 1.4;
        const swayZ = 10.6 + Math.cos(elapsed * 0.11) * 1.6;
        camera.position.set(swayX, 1.95 + Math.sin(elapsed * 0.25) * 0.08, swayZ);
        camera.lookAt(Math.sin(elapsed * 0.12) * 2.2, 1.45, -2.5);

        camera.getWorldDirection(_camForward);
        soundEngine.updateListener(
          camera.position.x,
          camera.position.y,
          camera.position.z,
          Math.atan2(-_camForward.x, -_camForward.z),
          Math.asin(THREE.MathUtils.clamp(_camForward.y, -1, 1)),
        );

        flashlight.position.set(swayX, 1.9, swayZ);
        flashlight.target.position.set(Math.sin(elapsed * 0.18) * 3.0, 1.2, -2.0);
        flashlight.intensity = 10;
        selfBounce.position.copy(camera.position);
        selfBounce.intensity = 0.6;
      }

      // 4b. Drain & animate incoming 3D sound wave pulses
      if (state.pendingSoundWaves.length > 0) {
        while (state.pendingSoundWaves.length > 0) {
          const ev = state.pendingSoundWaves.shift()!;
          spawnWaveVisual(ev);
        }
      }
      for (let i = activeWaves.length - 1; i >= 0; i--) {
        const w = activeWaves[i];
        w.age += dt;
        const p = w.age / w.duration;
        if (p >= 1) {
          scene.remove(w.group);
          w.ring1Mat.dispose();
          w.ring2Mat.dispose();
          w.coreMat.dispose();
          activeWaves.splice(i, 1);
          continue;
        }
        const eased = 1 - Math.pow(1 - p, 2.4);
        const r1 = Math.max(0.2, w.maxRadius * eased);
        w.ring1.scale.set(r1, 1, r1);
        w.ring1Mat.opacity = (1 - p) * 0.92 * w.intensity;

        const p2 = Math.max(0, (p - 0.18) / 0.82);
        if (p2 > 0) {
          const e2 = 1 - Math.pow(1 - p2, 2.2);
          const r2 = Math.max(0.2, w.maxRadius * 0.78 * e2);
          w.ring2.scale.set(r2, 1, r2);
          w.ring2Mat.opacity = (1 - p2) * 0.58 * w.intensity;
        } else {
          w.ring2Mat.opacity = 0;
        }

        const coreScale = 0.8 + eased * 1.4;
        w.core.scale.setScalar(coreScale);
        w.coreMat.opacity = Math.max(0, 1 - p * 1.8) * 0.75 * w.intensity;
      }

      // 5. Remote Players: Snapshot Interpolation + Smooth Turn + CrossFade Pose Blending
      const remoteMap = sampleRemotePlayers(now);
      const seen = new Set<string>();

      for (const [id, p] of remoteMap.entries()) {
        seen.add(id);

        let entry = remoteRigs.get(id);
        if (!entry) {
          const rig = createPlayerAvatar(p.name, p.color, isMobile);
          rig.group.position.set(p.x, p.y, p.z);
          scene.add(rig.group);
          entry = {
            rig,
            x: p.x,
            y: p.y,
            z: p.z,
            bodyYaw: p.yaw,
            pitch: p.pitch,
            walkPhase: 0,
            lastStepHalfCycle: 0,
            wasVisible: !p.hidingInWardrobeId,
            idleW: 1,
            walkW: 0,
            runW: 0,
            airW: 0,
            emoteSprite: null,
            emoteKey: '',
          };
          remoteRigs.set(id, entry);
        }

        // Update floating emote sprite above player
        const activeEmote = p.emote || '';
        if (activeEmote !== entry.emoteKey) {
          if (entry.emoteSprite) {
            entry.rig.group.remove(entry.emoteSprite);
            entry.emoteSprite.material.map?.dispose();
            entry.emoteSprite.material.dispose();
            entry.emoteSprite = null;
          }
          entry.emoteKey = activeEmote;
          if (activeEmote) {
            const em = EMOTE_LIST.find((it) => it.id === activeEmote);
            if (em) {
              entry.emoteSprite = makeEmojiSprite(em.emoji);
              entry.rig.group.add(entry.emoteSprite);
            }
          }
        }

        const visible = !p.hidingInWardrobeId;
        entry.rig.group.visible = visible;
        if (!visible) {
          entry.wasVisible = false;
          continue;
        }

        // Snap cleanly when emerging from wardrobe or after large teleport; otherwise crisp follow on top of exact snapshot interpolation
        const jumpDist = Math.hypot(p.x - entry.x, p.z - entry.z);
        if (!entry.wasVisible || jumpDist > 2.4) {
          entry.x = p.x;
          entry.y = p.y;
          entry.z = p.z;
          entry.bodyYaw = p.yaw;
          entry.pitch = p.pitch;
        } else {
          entry.x = THREE.MathUtils.damp(entry.x, p.x, 30, dt);
          entry.y = THREE.MathUtils.damp(entry.y, p.y, 30, dt);
          entry.z = THREE.MathUtils.damp(entry.z, p.z, 30, dt);
          entry.pitch = THREE.MathUtils.damp(entry.pitch, p.pitch, 16, dt);
        }
        entry.wasVisible = true;

        // Smooth body turn toward walking direction (or look yaw when standing still)
        const speed = Math.hypot(p.vx, p.vz);
        const moveHeading = speed > 0.35 ? Math.atan2(-p.vx, -p.vz) : p.yaw;
        entry.bodyYaw += angleDiff(moveHeading, entry.bodyYaw) * Math.min(1, dt * 10);

        entry.rig.group.position.set(entry.x, entry.y, entry.z);
        entry.rig.body.rotation.y = entry.bodyYaw;
        entry.rig.rightArm.rotation.x = entry.pitch * 0.7;
        entry.rig.beamMesh.visible = p.flashlightOn;
        if (entry.rig.beamLight) {
          entry.rig.beamLight.intensity = p.flashlightOn ? 2.0 : 0;
        }

        // CrossFade animation weights between idle, walk, run, and air/jump
        const targetAir = !p.grounded ? 1 : 0;
        const targetRun = p.grounded && p.sprinting ? 1 : 0;
        const targetWalk = p.grounded && p.moving && !p.sprinting ? 1 : 0;
        const targetIdle = p.grounded && !p.moving ? 1 : 0;

        entry.airW = THREE.MathUtils.damp(entry.airW, targetAir, 12, dt);
        entry.runW = THREE.MathUtils.damp(entry.runW, targetRun, 10, dt);
        entry.walkW = THREE.MathUtils.damp(entry.walkW, targetWalk, 10, dt);
        entry.idleW = THREE.MathUtils.damp(entry.idleW, targetIdle, 10, dt);

        const freq = 7.6 * entry.walkW + 11.8 * entry.runW;
        if (freq > 0.2) {
          entry.walkPhase += dt * freq;
          const halfCycle = Math.floor(entry.walkPhase / Math.PI);
          if (p.grounded && p.moving && halfCycle > entry.lastStepHalfCycle) {
            entry.lastStepHalfCycle = halfCycle;
            soundEngine.playFootstep(
              entry.x,
              entry.y + 0.05,
              entry.z,
              getFloorTypeForMap(activeMap, entry.x, entry.z, entry.y),
              p.sprinting,
              false,
            );
          }
        }

        const swingAmp = 0.34 * entry.walkW + 0.56 * entry.runW;
        const legSwing = Math.sin(entry.walkPhase) * swingAmp;
        const airLegOffset = 0.28 * entry.airW;
        const breath = Math.sin(elapsed * 2.1) * 0.015 * entry.idleW;
        const strideBob = Math.abs(Math.cos(entry.walkPhase)) * (0.032 * entry.walkW + 0.055 * entry.runW);

        entry.rig.leftLeg.rotation.x = legSwing + airLegOffset;
        entry.rig.rightLeg.rotation.x = -legSwing - airLegOffset * 0.5;
        entry.rig.leftArm.rotation.x = -legSwing * 0.75 - 0.3 * entry.airW;
        entry.rig.body.position.y = strideBob + breath;
        entry.rig.body.rotation.x = 0.06 * entry.runW;
      }

      for (const [id, entry] of remoteRigs.entries()) {
        if (!seen.has(id)) {
          if (entry.emoteSprite) {
            entry.emoteSprite.material.map?.dispose();
            entry.emoteSprite.material.dispose();
            entry.emoteSprite = null;
          }
          scene.remove(entry.rig.group);
          entry.rig.dispose();
          remoteRigs.delete(id);
        }
      }

      // 5b. Update procedural "الزحّاف" (The Crawler) monster rig
      const mState = state.monster;
      const inLocalJumpScare = state.phase === 'exploring' && state.monsterScareUntil > Date.now();
      if (inLocalJumpScare) {
        crawler.root.visible = true;
        // Stand tall right in front of the caught player's face!
        _camForward.set(0, 0, -1).applyEuler(camera.rotation);
        const fx = camera.position.x + _camForward.x * 0.92;
        const fz = camera.position.z + _camForward.z * 0.92;
        crawler.root.position.set(fx, camera.position.y - PLAYER_EYE_HEIGHT - 0.35, fz);
        crawler.root.rotation.y = Math.atan2(camera.position.x - fx, camera.position.z - fz);
        crawler.update(dt, elapsed, 'catching', 0, true);
      } else if (state.phase === 'exploring' && mState && mState.active) {
        crawler.root.visible = true;
        const targetMY = mState.y ?? 0;
        if (!crawlerInitialized || Math.hypot(mState.x - crawlerX, targetMY - crawlerY, mState.z - crawlerZ) > 3.5) {
          crawlerX = mState.x;
          crawlerY = targetMY;
          crawlerZ = mState.z;
          crawlerYaw = mState.yaw;
          crawlerInitialized = true;
        } else {
          crawlerX = THREE.MathUtils.damp(crawlerX, mState.x, 14, dt);
          crawlerY = THREE.MathUtils.damp(crawlerY, targetMY, 14, dt);
          crawlerZ = THREE.MathUtils.damp(crawlerZ, mState.z, 14, dt);
          crawlerYaw += angleDiff(mState.yaw, crawlerYaw) * Math.min(1, dt * 12);
        }
        crawler.root.position.set(crawlerX, crawlerY, crawlerZ);
        crawler.root.rotation.y = crawlerYaw;
        crawler.update(dt, elapsed, mState.state, mState.speed, false);
      } else {
        crawler.root.visible = false;
        crawlerInitialized = false;
      }

      const exList =
        state.extraMonsters && state.extraMonsters.length > 0
          ? state.extraMonsters
          : state.extraMonster
            ? [state.extraMonster]
            : [];
      const byState = exList.find((m) => m.kind === 'behind_you' && m.active) ?? null;
      if (
        state.phase === 'exploring' &&
        byState &&
        (activeMap.id === 'house' || activeMap.id === 'school' || activeMap.id === 'hospital')
      ) {
        behindYou.root.visible = true;
        if (!byInit) {
          byX = byState.x;
          byY = byState.y;
          byZ = byState.z;
          byYaw = byState.yaw;
          byInit = true;
        } else {
          byX = THREE.MathUtils.damp(byX, byState.x, 12, dt);
          byY = THREE.MathUtils.damp(byY, byState.y, 12, dt);
          byZ = THREE.MathUtils.damp(byZ, byState.z, 12, dt);
          byYaw += angleDiff(byState.yaw, byYaw) * Math.min(1, dt * 10);
        }
        behindYou.root.position.set(byX, byY, byZ);
        behindYou.root.rotation.y = byYaw;
        const byAnimPhase =
          byState.phase === 'lurk' ||
          byState.phase === 'stalk' ||
          byState.phase === 'warning' ||
          byState.phase === 'strike'
            ? byState.phase
            : 'stalk';
        behindYou.update(elapsed, byState.watched, byAnimPhase);
      } else {
        behindYou.root.visible = false;
        byInit = false;
      }

      const dkState = exList.find((m) => m.kind === 'doorkeeper' && m.active) ?? null;
      if (
        state.phase === 'exploring' &&
        dkState &&
        (activeMap.id === 'house' || activeMap.id === 'school' || activeMap.id === 'hospital')
      ) {
        doorkeeper.root.visible = true;
        if (!dkInit) {
          dkX = dkState.x;
          dkY = dkState.y;
          dkZ = dkState.z;
          dkYaw = dkState.yaw;
          dkInit = true;
        } else {
          dkX = THREE.MathUtils.damp(dkX, dkState.x, 12, dt);
          dkY = THREE.MathUtils.damp(dkY, dkState.y, 12, dt);
          dkZ = THREE.MathUtils.damp(dkZ, dkState.z, 12, dt);
          dkYaw += angleDiff(dkState.yaw, dkYaw) * Math.min(1, dt * 10);
        }
        doorkeeper.root.position.set(dkX, dkY, dkZ);
        doorkeeper.root.rotation.y = dkYaw;
        doorkeeper.update(dt, elapsed, dkState.phase, dkState.speed ?? 0);
      } else {
        doorkeeper.root.visible = false;
        dkInit = false;
      }

      extraDecor.update(dt, elapsed);
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else if (isMobile && state.phase !== 'exploring') {
        frameId = window.setTimeout(tick, 66);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    if (isSoftwareGl) {
      afterDraw(tick);
    } else {
      frameId = requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onOrientationResize);
      window.visualViewport?.removeEventListener('resize', onResize);
      document.removeEventListener('fullscreenchange', onOrientationResize);
      document.removeEventListener('webkitfullscreenchange', onOrientationResize);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      renderer.domElement.removeEventListener('mousedown', onMouseDown);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      document.removeEventListener('pointerlockchange', onPointerLockChange);

      for (const entry of remoteRigs.values()) {
        if (entry.emoteSprite) {
          entry.emoteSprite.material.map?.dispose();
          entry.emoteSprite.material.dispose();
          entry.emoteSprite = null;
        }
        scene.remove(entry.rig.group);
        entry.rig.dispose();
      }
      remoteRigs.clear();

      for (const w of activeWaves) {
        scene.remove(w.group);
        w.ring1Mat.dispose();
        w.ring2Mat.dispose();
        w.coreMat.dispose();
      }
      activeWaves.length = 0;
      waveRingGeo.dispose();
      waveCoreGeo.dispose();

      scene.remove(crawler.root);
      crawler.dispose();
      scene.remove(behindYou.root);
      behindYou.dispose();
      scene.remove(doorkeeper.root);
      doorkeeper.dispose();
      camera.remove(heldCig.group);
      heldCig.dispose();
      scene.remove(extraDecor.group);
      extraDecor.dispose();
      house.dispose();
      textures.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [syncRef, inputBridgeRef]);

  return <div ref={mountRef} className="absolute inset-0 w-full h-full" />;
}
