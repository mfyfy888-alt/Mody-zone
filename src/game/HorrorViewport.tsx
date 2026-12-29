import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  DOOR_INTERACT_DIST,
  DOORS,
  PLAYER_EYE_HEIGHT,
  WARDROBE_INTERACT_DIST,
  WARDROBES,
  getFloorTypeAt,
  getRoomNameAt,
  getWardrobeInsidePosition,
} from '../shared/houseMap';
import { getModeDefinition, type GameModeId, type SoundWaveEvent } from '../shared/modes';
import { stepPlayerPhysics, type PlayerKinematics } from '../shared/movement';
import type { PlayerSnapshot } from '../shared/protocol';
import { buildAbandonedHouse, createPlayerAvatar, type RemotePlayerRig } from './houseBuilder';
import { soundEngine } from './soundEngine';
import { createHouseTextures } from './textures';

export interface InteractionPrompt {
  kind: 'door' | 'wardrobe' | 'wardrobe-exit';
  id: string;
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
}

export interface InputBridge {
  joyX: number;
  joyY: number;
  sprint: boolean;
  triggerJump: () => void;
  addLookDelta: (dx: number, dy: number) => void;
  toggleFlashlight: () => void;
  triggerInteract: () => void;
  requestLock: () => void;
}

export interface TimedSnapshot {
  t: number; // local performance.now() timestamp when received
  serverTime: number;
  players: PlayerSnapshot[];
}

export interface WorldSyncState {
  phase: 'home' | 'lobby' | 'exploring';
  activeMode: GameModeId;
  blindVisionPreview: boolean;
  selfId: string | null;
  players: PlayerSnapshot[];
  doors: Record<string, boolean>;
  wardrobesOccupied: Record<string, string>;
  latestServerSelf: PlayerSnapshot | null;
  latestServerSelfVersion: number;
  snapshotBuffer: TimedSnapshot[];
  serverTimeOffset: number; // estimated (serverNow - perfNow)
  pendingSoundWaves: SoundWaveEvent[];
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
  onInteractWardrobe: (wardrobeId: string) => void;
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
  // CrossFade blend weights (sum naturally via smooth exponential damping)
  idleW: number;
  walkW: number;
  runW: number;
  airW: number;
}

export function HorrorViewport({
  syncRef,
  inputBridgeRef,
  onSendInput,
  onToggleFlashlight,
  onInteractDoor,
  onInteractWardrobe,
  onHudChange,
  onContextError,
}: HorrorViewportProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const callbacksRef = useRef({
    onSendInput,
    onToggleFlashlight,
    onInteractDoor,
    onInteractWardrobe,
    onHudChange,
    onContextError,
  });
  callbacksRef.current = {
    onSendInput,
    onToggleFlashlight,
    onInteractDoor,
    onInteractWardrobe,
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
    // Lower pixel ratio cap on mobile for smooth FPS
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : isMobile ? Math.min(window.devicePixelRatio, 1.25) : Math.min(window.devicePixelRatio, 2),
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

    const hemi = new THREE.HemisphereLight(0x465d78, 0x1b1510, 0.42);
    scene.add(hemi);

    const textures = createHouseTextures(isMobile ? 2 : renderer.capabilities.getMaxAnisotropy());
    const house = buildAbandonedHouse(textures, isSoftwareGl, isMobile);
    scene.add(house.group);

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
      const roomName = getRoomNameAt(kin.x, kin.z);
      const batteryInt = Math.round(batteryLevel);
      const sig = `${roomName}|${flashlightOn}|${batteryInt}|${hiding}|${pointerLocked}|${currentFps}|${curPrompt?.id ?? ''}|${curPrompt?.label ?? ''}`;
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

      for (const d of DOORS) {
        const dist = Math.hypot(kin.x - d.x, kin.z - d.z);
        if (dist <= DOOR_INTERACT_DIST && dist < bestDist) {
          bestDist = dist;
          const isOpen = Boolean(state.doors[d.id]);
          best = {
            kind: 'door',
            id: d.id,
            label: isOpen ? `اقفل ${d.label}` : `افتح ${d.label}`,
          };
        }
      }

      for (const w of WARDROBES) {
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

      return best;
    };

    const triggerInteract = () => {
      const prompt = computeNearestPrompt();
      if (!prompt) return;
      if (prompt.kind === 'door') {
        callbacksRef.current.onInteractDoor(prompt.id);
      } else if (prompt.kind === 'wardrobe' || prompt.kind === 'wardrobe-exit') {
        callbacksRef.current.onInteractWardrobe(prompt.id);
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
        const w = WARDROBES.find((it) => it.id === self.hidingInWardrobeId);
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

    inputBridgeRef.current = {
      joyX: 0,
      joyY: 0,
      sprint: false,
      triggerJump,
      addLookDelta: (dx, dy) => addLookDelta(dx, dy, 0.0046),
      toggleFlashlight,
      triggerInteract,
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
        toggleFlashlight();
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

      // 1. Sconce flicker
      for (const sc of house.sconces) {
        const wave =
          Math.sin(elapsed * sc.flickerSpeed + sc.phase) * 0.14 +
          Math.sin(elapsed * sc.flickerSpeed * 2.7 + sc.phase * 1.3) * 0.08;
        const factor = Math.max(0.55, 1 + wave);
        sc.light.intensity = sc.baseIntensity * factor;
        sc.bulbMat.emissiveIntensity = 1.4 * factor;
      }

      // 2. Drift dust particles
      house.dustPoints.rotation.y = elapsed * 0.012;
      house.dustPoints.position.y = Math.sin(elapsed * 0.35) * 0.08;

      // 3. Smooth interactive doors
      for (const [doorId, rig] of house.doors.entries()) {
        const isOpen = Boolean(state.doors[doorId]);
        const openAngle = Math.PI * 0.49 * rig.def.swingDir * rig.def.hingeSide;
        rig.targetAngle = isOpen ? openAngle : 0;
        rig.currentAngle = THREE.MathUtils.damp(rig.currentAngle, rig.targetAngle, 8.5, dt);
        rig.pivot.rotation.y = rig.currentAngle;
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
        let renderX = kin.x;
        let renderY = kin.y;
        let renderZ = kin.z;

        if (isHiding && self?.hidingInWardrobeId) {
          const w = WARDROBES.find((it) => it.id === self.hidingInWardrobeId);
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
            kin.y = THREE.MathUtils.damp(kin.y, 0, 14, dt);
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
                0.05,
                renderZ,
                getFloorTypeAt(renderX, renderZ),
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
        camY = (isHiding ? 1.56 : PLAYER_EYE_HEIGHT + renderY + errY) + landingDip;
        camZ = renderZ + errZ;

        const bobY = isHiding ? 0 : Math.sin(bobTime) * 0.038 * bobWeight;
        const bobX = isHiding ? 0 : Math.cos(bobTime * 0.5) * 0.016 * bobWeight;

        camera.position.set(
          camX + Math.cos(localYaw) * bobX,
          camY + bobY,
          camZ - Math.sin(localYaw) * bobX,
        );
        camera.rotation.set(localPitch, localYaw, 0, 'YXZ');

        // Smooth handheld flashlight follow
        const modeDef = getModeDefinition(state.activeMode);
        const blindActive = modeDef.blindVisionEnabled && state.blindVisionPreview;
        const fogExp = scene.fog as THREE.FogExp2;
        const targetFog = blindActive ? modeDef.blindVisionFogDensity : 0.082;
        const targetExposure = blindActive ? modeDef.blindVisionExposure : 1.08;
        const targetHemi = blindActive ? 0.05 : 0.42;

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
          };
          remoteRigs.set(id, entry);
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
              0.05,
              entry.z,
              getFloorTypeAt(entry.x, entry.z),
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
          scene.remove(entry.rig.group);
          entry.rig.dispose();
          remoteRigs.delete(id);
        }
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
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
