import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  DoorOpen,
  Eye,
  EyeOff,
  Flashlight,
  FlashlightOff,
  HeadphoneOff,
  Headphones,
  KeyRound,
  LogOut,
  Map as MapIcon,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Music,
  Shield,
  Smartphone,
  Smile,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { MobileControls } from './components/MobileControls';
import { ModyZoneLogo } from './components/ModyZoneLogo';
import { EndRoundModal } from './components/ReplayModal';
import { ToolsCatalogModal } from './components/ToolsCatalogModal';
import {
  HorrorViewport,
  type HudTelemetry,
  type InputBridge,
  type WorldSyncState,
} from './game/HorrorViewport';
import { GameSocket, type ConnectionState } from './game/network';
import { soundEngine } from './game/soundEngine';
import { VoiceChatManager, type VoicePeerState } from './game/voiceChat';
import {
  MAP_LIST,
  getMapDefinition,
  type MapId,
  type NoteDef,
} from './shared/maps';
import {
  CEMETERY_HOUSE_BOUNDS,
  CEMETERY_HOUSE_PROPS,
  FOREST_PORTRAIT_CARDS,
  getForestArrowTarget,
  getForestStageSummaryAr,
  type ForestMissionState,
} from './shared/forestMission';
import {
  HOUSE_ESCAPE_LOCK_META,
  HOUSE_ESCAPE_LOCK_ORDER,
  getHouseEscapeMissingLabels,
  getHouseEscapeUnlockedCount,
  hasHouseEscapeItem,
  isHouseEscapeComplete,
  isHouseEscapeLockDone,
  type HouseEscapeItemId,
  type HouseEscapeLockId,
  type HouseEscapeState,
} from './shared/houseEscape';
import { CEMETERY_GATE_ID, CEMETERY_GRAVES } from './shared/maps/forest';
import {
  MODE_SELECTION_OPTIONS,
  getModeDefinition,
  type GameModeId,
  type GameModeSelection,
} from './shared/modes';
import {
  DEFENSE_TOOLS,
  EMOTE_LIST,
  MAX_PLAYERS,
  type CemeteryGateState,
  type DefenseToolId,
  type EmoteId,
  type EndRoundSummary,
  type PlayerSnapshot,
  type RoomSnapshot,
  type ServerMessage,
} from './shared/protocol';
import type { PuzzlePublicState } from './shared/puzzles';

type ScreenMode = 'home' | 'lobby' | 'exploring' | 'ended';

const DEFAULT_HUD: HudTelemetry = {
  roomName: 'البهو الرئيسي',
  flashlightOn: true,
  battery: 100,
  hiding: false,
  pointerLocked: false,
  prompt: null,
  fps: 60,
  cigarettePuffs: 0,
};

const noop = () => {};

export default function App() {
  const [screen, setScreen] = useState<ScreenMode>('home');
  const [connStatus, setConnStatus] = useState<ConnectionState>('connecting');
  const [playerName, setPlayerName] = useState<string>(() => {
    try {
      return localStorage.getItem('monster_dark_name') || '';
    } catch {
      return '';
    }
  });
  const [joinCode, setJoinCode] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [creatingRoom, setCreatingRoom] = useState(false);
  const [copied, setCopied] = useState(false);

  const [selfId, setSelfId] = useState<string | null>(null);
  const [roomCode, setRoomCode] = useState('');
  const [hostId, setHostId] = useState('');
  const [players, setPlayers] = useState<PlayerSnapshot[]>([]);
  const [hud, setHud] = useState<HudTelemetry>(DEFAULT_HUD);
  const [pingMs, setPingMs] = useState<number | null>(null);

  const [modeSelection, setModeSelection] = useState<GameModeSelection>('classic');
  const [activeMode, setActiveMode] = useState<GameModeId>('classic');
  const [mapId, setMapId] = useState<MapId>('house');
  const [toolsEnabled, setToolsEnabled] = useState(true);
  const [monsterEnabled, setMonsterEnabled] = useState(true);
  const [extraMonstersEnabled, setExtraMonstersEnabled] = useState(true);
  const [toolsCatalogOpen, setToolsCatalogOpen] = useState(false);
  const [selectedTool, setSelectedTool] = useState<DefenseToolId>(() => {
    try {
      const saved = localStorage.getItem('mody_zone_tool');
      if (saved === 'alarm' || saved === 'pan' || saved === 'water_gun') return saved;
    } catch {
      // ignore storage errors
    }
    return 'alarm';
  });
  const [blindVisionPreview, setBlindVisionPreview] = useState(false);
  const [micOn, setMicOn] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [deafened, setDeafened] = useState(false);
  const [peerVoiceStates, setPeerVoiceStates] = useState<Record<string, VoicePeerState>>({});
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const [blackout, setBlackout] = useState(false);
  const [keysCollected, setKeysCollected] = useState(0);
  const [keysRequired, setKeysRequired] = useState(0);
  const [generatorsOn, setGeneratorsOn] = useState(0);
  const [generatorsRequired, setGeneratorsRequired] = useState(0);
  const [exitUnlocked, setExitUnlocked] = useState(false);
  const [puzzles, setPuzzles] = useState<PuzzlePublicState[]>([]);
  const [gate, setGate] = useState<CemeteryGateState | null>(null);
  const [forestMission, setForestMission] = useState<ForestMissionState | null>(null);
  const [forestBanner, setForestBanner] = useState<string | null>(null);
  const [graveNoteModalOpen, setGraveNoteModalOpen] = useState(false);
  const [portraitsModalOpen, setPortraitsModalOpen] = useState(false);
  const [portraitPickOrder, setPortraitPickOrder] = useState<number[]>([]);
  const [safeModalOpen, setSafeModalOpen] = useState(false);
  const [safeCodeInput, setSafeCodeInput] = useState('');
  const [houseEscape, setHouseEscape] = useState<Omit<HouseEscapeState, 'keypadCode'> | null>(null);
  const [exitDoorModalOpen, setExitDoorModalOpen] = useState(false);
  const [exitKeypadInput, setExitKeypadInput] = useState('');
  const [exitCodeNote, setExitCodeNote] = useState<{ code: string; titleAr: string } | null>(null);
  const [seekerId, setSeekerId] = useState<string | null>(null);
  const [hideSeekPhase, setHideSeekPhase] = useState<'hiding' | 'seeking' | null>(null);
  const [endSummary, setEndSummary] = useState<EndRoundSummary | null>(null);

  const [openNote, setOpenNote] = useState<NoteDef | null>(null);
  const [openPuzzleId, setOpenPuzzleId] = useState<string | null>(null);
  const [puzzleInput, setPuzzleInput] = useState('');
  const [puzzleSeqInput, setPuzzleSeqInput] = useState<string[]>([]);
  const [mirrorFlash, setMirrorFlash] = useState(false);
  const [emoteTrayOpen, setEmoteTrayOpen] = useState(false);

  const [isTouchDevice, setIsTouchDevice] = useState(false);
  const [showMobileControls, setShowMobileControls] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isPortrait, setIsPortrait] = useState(false);
  const [dismissRotateHint, setDismissRotateHint] = useState(false);
  const [songMuted, setSongMuted] = useState(false);
  const [songPlaying, setSongPlaying] = useState(false);

  const toastTimerRef = useRef<number | null>(null);
  const forestBannerTimerRef = useRef<number | null>(null);
  const mirrorTimerRef = useRef<number | null>(null);
  const createTimerRef = useRef<number | null>(null);
  const createTapStartRef = useRef<{ x: number; y: number } | null>(null);
  const lastCreateTriggerRef = useRef(0);
  const rejoiningRef = useRef(false);
  const songAudioRef = useRef<HTMLAudioElement | null>(null);
  const songMutedRef = useRef(false);
  const pendingSongRef = useRef<{ startedAt: number; url: string; durationMs?: number } | null>(null);

  const socketRef = useRef<GameSocket | null>(null);
  const voiceRef = useRef<VoiceChatManager | null>(null);
  const syncRef = useRef<WorldSyncState>({
    phase: 'home',
    mapId: 'house',
    activeMode: 'classic',
    toolsEnabled: true,
    monsterEnabled: true,
    extraMonstersEnabled: true,
    monster: null,
    extraMonster: null,
    extraMonsters: [],
    monsterScareUntil: 0,
    blackout: false,
    blindVisionPreview: false,
    selfId: null,
    players: [],
    doors: {},
    drawers: {},
    wardrobesOccupied: {},
    brokenProps: [],
    bananas: [],
    keys: [],
    generators: [],
    toolPickups: [],
    puzzles: [],
    gate: null,
    forestMission: null,
    houseEscape: null,
    exitUnlocked: false,
    seekerId: null,
    latestServerSelf: null,
    latestServerSelfVersion: 0,
    snapshotBuffer: [],
    serverTimeOffset: 0,
    pendingSoundWaves: [],
    pendingShardBursts: [],
    pendingSlipSpin: false,
  });

  const inputBridgeRef = useRef<InputBridge>({
    joyX: 0,
    joyY: 0,
    sprint: false,
    triggerJump: noop,
    addLookDelta: noop,
    toggleFlashlight: noop,
    triggerInteract: noop,
    triggerToolUse: noop,
    triggerBanana: noop,
    triggerEmote: noop,
    triggerCigarettePuff: noop,
    triggerCigaretteDrop: noop,
    requestLock: noop,
  });

  useEffect(() => {
    const coarse =
      typeof window !== 'undefined' &&
      (window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0);
    setIsTouchDevice(coarse);
    if (coarse) setShowMobileControls(true);

    const playSyncedSong = (startedAt: number, url: string, durationMs = 20_500) => {
      const audio = songAudioRef.current;
      if (!audio) return;
      const estServerNow =
        syncRef.current.serverTimeOffset !== 0
          ? performance.now() + syncRef.current.serverTimeOffset
          : Date.now();
      const offsetSec = Math.max(0, (estServerNow - startedAt) / 1000);
      const maxSec = Math.max(1, durationMs / 1000 - 0.6);
      if (offsetSec >= maxSec) {
        pendingSongRef.current = null;
        setSongPlaying(false);
        return;
      }
      if (!audio.src.endsWith(url)) {
        audio.src = url;
      }
      audio.volume = 0.24;
      audio.muted = songMutedRef.current;
      const startAtOffset = () => {
        try {
          if (Math.abs(audio.currentTime - offsetSec) > 0.35) {
            audio.currentTime = offsetSec;
          }
        } catch {
          // ignore seek errors before metadata loads
        }
        const p = audio.play();
        if (p && typeof p.then === 'function') {
          p.then(() => {
            pendingSongRef.current = null;
            setSongPlaying(true);
          }).catch(() => {
            // Autoplay blocked until next user gesture; keep pending so next tap plays synced
            pendingSongRef.current = { startedAt, url, durationMs };
          });
        }
      };
      if (audio.readyState >= 1) {
        startAtOffset();
      } else {
        audio.addEventListener('loadedmetadata', startAtOffset, { once: true });
        audio.load();
      }
    };

    const unlockOnce = () => {
      void soundEngine.unlock();
      voiceRef.current?.unlockPlayback();
      const pending = pendingSongRef.current;
      if (pending) {
        playSyncedSong(pending.startedAt, pending.url, pending.durationMs);
      }
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('keydown', unlockOnce);
    };
    window.addEventListener('pointerdown', unlockOnce, { passive: true });
    window.addEventListener('keydown', unlockOnce, { passive: true });

    const syncFullscreen = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      setIsFullscreen(Boolean(doc.fullscreenElement || doc.webkitFullscreenElement));
    };
    const syncOrientation = () => {
      const portrait = window.innerHeight > window.innerWidth;
      setIsPortrait(portrait);
      if (!portrait) setDismissRotateHint(false);
    };
    syncOrientation();
    document.addEventListener('fullscreenchange', syncFullscreen);
    document.addEventListener('webkitfullscreenchange', syncFullscreen);
    window.addEventListener('resize', syncOrientation);
    window.addEventListener('orientationchange', syncOrientation);

    return () => {
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('keydown', unlockOnce);
      document.removeEventListener('fullscreenchange', syncFullscreen);
      document.removeEventListener('webkitfullscreenchange', syncFullscreen);
      window.removeEventListener('resize', syncOrientation);
      window.removeEventListener('orientationchange', syncOrientation);
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      if (mirrorTimerRef.current !== null) {
        window.clearTimeout(mirrorTimerRef.current);
      }
      if (createTimerRef.current !== null) {
        window.clearTimeout(createTimerRef.current);
      }
    };
  }, []);

  const showToast = useCallback((text: string, ms = 2400) => {
    setToastMsg(text);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg(null);
    }, ms);
  }, []);

  useEffect(() => {
    soundEngine.setHeartbeat(screen === 'exploring' && hud.hiding, 0.52);
  }, [screen, hud.hiding]);

  useEffect(() => {
    return () => {
      soundEngine.setHeartbeat(false);
    };
  }, []);

  const applyRoomSnapshot = useCallback((snapshot: RoomSnapshot, nextSelfId?: string) => {
    if (nextSelfId) {
      setSelfId(nextSelfId);
      syncRef.current.selfId = nextSelfId;
    }
    const safePhase: ScreenMode =
      snapshot.phase === 'lobby' || snapshot.phase === 'exploring' || snapshot.phase === 'ended'
        ? snapshot.phase
        : 'lobby';
    const safeMapId: MapId =
      snapshot.mapId === 'house' ||
      snapshot.mapId === 'hospital' ||
      snapshot.mapId === 'school' ||
      snapshot.mapId === 'forest'
        ? snapshot.mapId
        : 'house';
    const safeModeSelection: GameModeSelection = snapshot.modeSelection ?? 'classic';
    const safeActiveMode: GameModeId = snapshot.activeMode ?? 'classic';
    const safePlayers = Array.isArray(snapshot.players) ? snapshot.players : [];
    const safeDoors = snapshot.doors && typeof snapshot.doors === 'object' ? { ...snapshot.doors } : {};
    const safeDrawers =
      snapshot.drawers && typeof snapshot.drawers === 'object' ? { ...snapshot.drawers } : {};
    const safeWardrobes =
      snapshot.wardrobesOccupied && typeof snapshot.wardrobesOccupied === 'object'
        ? { ...snapshot.wardrobesOccupied }
        : {};
    const safeBrokenProps = Array.isArray(snapshot.brokenProps) ? [...snapshot.brokenProps] : [];
    const safeBananas = Array.isArray(snapshot.bananas) ? [...snapshot.bananas] : [];
    const safeKeys = Array.isArray(snapshot.keys) ? [...snapshot.keys] : [];
    const safeGenerators = Array.isArray(snapshot.generators) ? [...snapshot.generators] : [];
    const safeToolPickups = Array.isArray(snapshot.toolPickups) ? [...snapshot.toolPickups] : [];
    const safePuzzles = Array.isArray(snapshot.puzzles) ? [...snapshot.puzzles] : [];
    const safeGate = snapshot.gate ?? null;
    const safeForestMission = snapshot.forestMission ?? null;
    const safeHouseEscape = snapshot.houseEscape ?? null;
    const safeToolsEnabled = snapshot.toolsEnabled ?? true;
    const safeMonsterEnabled = snapshot.monsterEnabled ?? true;
    const safeExtraMonstersEnabled = snapshot.extraMonstersEnabled ?? true;
    const safeMonster = snapshot.monster ?? null;
    const safeExtraMonster = snapshot.extraMonster ?? null;
    const safeExtraMonsters = Array.isArray(snapshot.extraMonsters)
      ? snapshot.extraMonsters
      : safeExtraMonster
        ? [safeExtraMonster]
        : [];
    const safeBlackout = Boolean(snapshot.blackout);
    const safeExitUnlocked = Boolean(snapshot.exitUnlocked);
    const safeSeekerId = snapshot.seekerId ?? null;
    const safeHideSeekPhase = snapshot.hideSeekPhase ?? null;
    const safeEndSummary = snapshot.endSummary ?? null;

    syncRef.current.phase = safePhase;
    syncRef.current.mapId = safeMapId;
    syncRef.current.activeMode = safeActiveMode;
    syncRef.current.toolsEnabled = safeToolsEnabled;
    syncRef.current.monsterEnabled = safeMonsterEnabled;
    syncRef.current.extraMonstersEnabled = safeExtraMonstersEnabled;
    syncRef.current.monster = safeMonster;
    syncRef.current.extraMonster = safeExtraMonster;
    syncRef.current.extraMonsters = safeExtraMonsters;
    syncRef.current.monsterScareUntil = 0;
    syncRef.current.blackout = safeBlackout;
    syncRef.current.players = safePlayers;
    syncRef.current.doors = safeDoors;
    syncRef.current.drawers = safeDrawers;
    syncRef.current.wardrobesOccupied = safeWardrobes;
    syncRef.current.brokenProps = safeBrokenProps;
    syncRef.current.bananas = safeBananas;
    syncRef.current.keys = safeKeys;
    syncRef.current.generators = safeGenerators;
    syncRef.current.toolPickups = safeToolPickups;
    syncRef.current.puzzles = safePuzzles;
    syncRef.current.gate = safeGate;
    syncRef.current.forestMission = safeForestMission;
    syncRef.current.houseEscape = safeHouseEscape;
    syncRef.current.exitUnlocked = safeExitUnlocked;
    syncRef.current.seekerId = safeSeekerId;
    syncRef.current.snapshotBuffer = [];
    syncRef.current.pendingSoundWaves = [];
    syncRef.current.pendingShardBursts = [];
    syncRef.current.pendingSlipSpin = false;
    const activeId = nextSelfId ?? syncRef.current.selfId;
    if (activeId) {
      const me = safePlayers.find((p) => p.id === activeId) ?? null;
      syncRef.current.latestServerSelf = me;
      syncRef.current.latestServerSelfVersion += 1;
      if (me && (me.tool === 'alarm' || me.tool === 'pan' || me.tool === 'water_gun')) {
        setSelectedTool(me.tool);
      }
    }

    setMapId(safeMapId);
    setToolsEnabled(safeToolsEnabled);
    setMonsterEnabled(safeMonsterEnabled);
    setExtraMonstersEnabled(safeExtraMonstersEnabled);
    setBlackout(safeBlackout);
    setKeysCollected(typeof snapshot.keysCollected === 'number' ? snapshot.keysCollected : 0);
    setKeysRequired(typeof snapshot.keysRequired === 'number' ? snapshot.keysRequired : 0);
    setGeneratorsOn(typeof snapshot.generatorsOn === 'number' ? snapshot.generatorsOn : 0);
    setGeneratorsRequired(typeof snapshot.generatorsRequired === 'number' ? snapshot.generatorsRequired : 0);
    setExitUnlocked(safeExitUnlocked);
    setPuzzles(safePuzzles);
    setGate(safeGate);
    setForestMission(safeForestMission);
    setHouseEscape(safeHouseEscape);
    setSeekerId(safeSeekerId);
    setHideSeekPhase(safeHideSeekPhase);
    setEndSummary(safeEndSummary);

    setModeSelection(safeModeSelection);
    setActiveMode(safeActiveMode);
    if (!getModeDefinition(safeActiveMode).blindVisionEnabled) {
      setBlindVisionPreview(false);
      syncRef.current.blindVisionPreview = false;
    }
    if (safePhase !== 'exploring') {
      setOpenNote(null);
      setOpenPuzzleId(null);
      setExitDoorModalOpen(false);
      setExitCodeNote(null);
      setExitKeypadInput('');
      setEmoteTrayOpen(false);
    }
    setRoomCode(snapshot.code ?? '');
    setHostId(snapshot.hostId ?? '');
    setPlayers(safePlayers);
    setScreen(safePhase);
  }, []);

  useEffect(() => {
    const handleMessage = (msg: ServerMessage) => {
      switch (msg.type) {
        case 'error':
          if (createTimerRef.current !== null) {
            window.clearTimeout(createTimerRef.current);
            createTimerRef.current = null;
          }
          setCreatingRoom(false);
          setErrorMsg(msg.message);
          if (rejoiningRef.current && msg.message.includes('غير موجود')) {
            rejoiningRef.current = false;
            socketRef.current?.clearActiveSession();
            syncRef.current.phase = 'home';
            syncRef.current.selfId = null;
            setSelfId(null);
            setRoomCode('');
            setScreen('home');
          }
          break;

        case 'room:joined': {
          if (createTimerRef.current !== null) {
            window.clearTimeout(createTimerRef.current);
            createTimerRef.current = null;
          }
          setCreatingRoom(false);
          setErrorMsg(null);
          const snapPlayers = Array.isArray(msg.snapshot?.players) ? msg.snapshot.players : [];
          const myPlayer = snapPlayers.find((p) => p.id === msg.selfId);
          if (myPlayer && msg.snapshot?.code) {
            socketRef.current?.setActiveSession(msg.snapshot.code, myPlayer.name);
            setPlayerName((prev) => prev || myPlayer.name);
          }
          if (rejoiningRef.current) {
            rejoiningRef.current = false;
            setToastMsg('تم الرجوع لنفس الأوضة');
            if (toastTimerRef.current !== null) {
              window.clearTimeout(toastTimerRef.current);
            }
            toastTimerRef.current = window.setTimeout(() => {
              setToastMsg(null);
            }, 2200);
          }
          try {
            voiceRef.current?.setSelfId(msg.selfId);
            voiceRef.current?.syncPeers(snapPlayers);
            voiceRef.current?.updateProximity(snapPlayers, msg.snapshot?.phase === 'lobby');
          } catch {
            // Never block entering the room if WebRTC init fails on a device
          }
          applyRoomSnapshot(msg.snapshot, msg.selfId);
          break;
        }

        case 'room:state': {
          const snapPlayers = Array.isArray(msg.snapshot?.players) ? msg.snapshot.players : [];
          try {
            voiceRef.current?.syncPeers(snapPlayers);
            voiceRef.current?.updateProximity(snapPlayers, msg.snapshot?.phase === 'lobby');
          } catch {
            // Never block room state updates on voice errors
          }
          applyRoomSnapshot(msg.snapshot);
          break;
        }

        case 'room:modeUpdated':
          setModeSelection(msg.modeSelection);
          setActiveMode(msg.activeMode);
          syncRef.current.activeMode = msg.activeMode;
          break;

        case 'room:mapUpdated':
          setMapId(msg.mapId);
          syncRef.current.mapId = msg.mapId;
          break;

        case 'room:toolsEnabledUpdated':
          setToolsEnabled(msg.enabled);
          syncRef.current.toolsEnabled = msg.enabled;
          break;

        case 'room:monsterEnabledUpdated':
          setMonsterEnabled(msg.enabled);
          syncRef.current.monsterEnabled = msg.enabled;
          break;

        case 'room:extraMonstersEnabledUpdated':
          setExtraMonstersEnabled(msg.enabled);
          syncRef.current.extraMonstersEnabled = msg.enabled;
          break;

        case 'extraMonster:warning':
          if (msg.kind === 'doorkeeper') {
            soundEngine.playDoorkeeperWarning(
              msg.x,
              msg.y + 1.2,
              msg.z,
              msg.action ?? 'spot',
            );
            setToastMsg(
              msg.action === 'door'
                ? 'صوت مفاتيح... البوّاب بيفتح باب!'
                : msg.action === 'wardrobe'
                  ? 'صوت مفاتيح... البوّاب بيفتح دولاب!'
                  : 'البوّاب شافك! اجري أو استخبى من غير صوت!',
            );
          } else {
            soundEngine.playBehindYouWarning(msg.x, msg.y + 1.2, msg.z);
            setToastMsg(`${msg.nameAr} وراك! بص عليه أو اجري!`);
          }
          if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
          toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 2400);
          break;

        case 'monster:alert':
          soundEngine.playCrawlerAlert(msg.x, 1.0, msg.z);
          break;

        case 'monster:catch':
          if (msg.playerId === syncRef.current.selfId) {
            syncRef.current.monsterScareUntil = Date.now() + 1850;
            soundEngine.playCrawlerScream();
            if (document.pointerLockElement) document.exitPointerLock?.();
          } else {
            soundEngine.playCrawlerAlert(msg.x, 1.2, msg.z);
          }
          break;

        case 'room:blackout':
          setBlackout(msg.blackout);
          syncRef.current.blackout = msg.blackout;
          if (msg.blackout) {
            soundEngine.playBlackout();
            showToast('النور قطع!', 2800);
          } else {
            showToast('النور رجع!', 2000);
          }
          break;

        case 'room:notice':
          showToast(msg.text, 2800);
          break;

        case 'room:ended':
          setEndSummary(msg.summary);
          syncRef.current.phase = 'ended';
          setOpenNote(null);
          setOpenPuzzleId(null);
          if (document.pointerLockElement) {
            document.exitPointerLock?.();
          }
          setScreen('ended');
          break;

        case 'sound:wave': {
          const pending = syncRef.current.pendingSoundWaves;
          pending.push(msg.wave);
          if (pending.length > 32) pending.shift();
          break;
        }

        case 'round:song': {
          const audio = songAudioRef.current;
          if (!audio) break;
          const durationMs = msg.durationMs ?? 20_500;
          const maxSec = Math.max(1, durationMs / 1000 - 0.6);
          const estServerNow =
            syncRef.current.serverTimeOffset !== 0
              ? performance.now() + syncRef.current.serverTimeOffset
              : Date.now();
          const offsetSec = Math.max(0, (estServerNow - msg.startedAt) / 1000);
          if (offsetSec >= maxSec) break;
          pendingSongRef.current = { startedAt: msg.startedAt, url: msg.url, durationMs };
          if (!audio.src.endsWith(msg.url)) {
            audio.src = msg.url;
          }
          audio.volume = 0.24;
          audio.muted = songMutedRef.current;
          const startPlay = () => {
            try {
              if (Math.abs(audio.currentTime - offsetSec) > 0.35) {
                audio.currentTime = offsetSec;
              }
            } catch {
              // ignore seek errors before metadata
            }
            const p = audio.play();
            if (p && typeof p.then === 'function') {
              p.then(() => {
                pendingSongRef.current = null;
                setSongPlaying(true);
              }).catch(() => {
                // Will retry on next user gesture
              });
            }
          };
          if (audio.readyState >= 1 && audio.src.endsWith(msg.url)) {
            startPlay();
          } else {
            audio.addEventListener('loadedmetadata', startPlay, { once: true });
            audio.load();
          }
          break;
        }

        case 'rtc:offer':
          void voiceRef.current?.handleOffer(msg.fromId, msg.sdp);
          break;

        case 'rtc:answer':
          void voiceRef.current?.handleAnswer(msg.fromId, msg.sdp);
          break;

        case 'rtc:ice':
          void voiceRef.current?.handleIce(msg.fromId, msg.candidate);
          break;

        case 'net:pong': {
          const nowPerf = performance.now();
          const rtt = Math.max(0, Math.round(nowPerf - msg.sentAt));
          setPingMs(rtt);
          // Estimate clock offset between server Date.now() and client performance.now()
          const estServerNow = msg.serverTime + rtt / 2;
          const newOffset = estServerNow - nowPerf;
          syncRef.current.serverTimeOffset =
            syncRef.current.serverTimeOffset === 0
              ? newOffset
              : syncRef.current.serverTimeOffset * 0.8 + newOffset * 0.2;
          break;
        }

        case 'world:tick': {
          const nowPerf = performance.now();
          syncRef.current.players = msg.players;
          if (msg.monster !== undefined) {
            syncRef.current.monster = msg.monster;
          }
          if (msg.extraMonster !== undefined) {
            syncRef.current.extraMonster = msg.extraMonster;
          }
          if (msg.extraMonsters !== undefined) {
            syncRef.current.extraMonsters = msg.extraMonsters;
          }

          // Update authoritative self snapshot for reconciliation
          const myId = syncRef.current.selfId;
          if (myId) {
            const me = msg.players.find((p) => p.id === myId);
            if (me) {
              syncRef.current.latestServerSelf = me;
              syncRef.current.latestServerSelfVersion += 1;
            }
          }

          // Store timestamped snapshot for remote interpolation
          const buf = syncRef.current.snapshotBuffer;
          buf.push({ t: nowPerf, serverTime: msg.t, players: msg.players });
          if (buf.length > 18) buf.shift();

          // Update proximity voice attenuation smoothly
          voiceRef.current?.updateProximity(msg.players, syncRef.current.phase === 'lobby');
          break;
        }

        case 'door:updated': {
          const prevOpen = Boolean(syncRef.current.doors[msg.doorId]);
          syncRef.current.doors[msg.doorId] = msg.open;
          const door = getMapDefinition(syncRef.current.mapId).doors.find((d) => d.id === msg.doorId);
          if (door) {
            if (msg.doorId === CEMETERY_GATE_ID && msg.open && !prevOpen) {
              soundEngine.playGateCreak(door.x, 1.4, door.z);
            } else {
              soundEngine.playDoor(door.x, 1.2, door.z, msg.open);
            }
          }
          break;
        }

        case 'drawer:updated': {
          if (!syncRef.current.drawers) syncRef.current.drawers = {};
          syncRef.current.drawers[msg.drawerId] = msg.open;
          const dr = getMapDefinition(syncRef.current.mapId).drawers?.find((d) => d.id === msg.drawerId);
          if (dr) {
            soundEngine.playDoor(dr.x, dr.y, dr.z, msg.open);
          }
          break;
        }

        case 'houseEscape:updated': {
          syncRef.current.houseEscape = msg.state;
          setHouseEscape(msg.state);
          if (msg.unlockedLockId) {
            const ex = getMapDefinition(syncRef.current.mapId).exitDoor;
            if (msg.unlockedLockId === 'planks') {
              soundEngine.playDrop(ex.x, 1.4, ex.z - 0.3, 'wood');
            } else if (msg.unlockedLockId === 'chain' || msg.unlockedLockId === 'red_lock') {
              soundEngine.playDoorSlam(ex.x, 1.2, ex.z - 0.3);
            } else if (msg.unlockedLockId === 'keypad') {
              soundEngine.playSafeUnlock(ex.x, 1.4, ex.z - 0.3);
            } else if (msg.unlockedLockId === 'alarm') {
              soundEngine.playPuzzleSolve();
            }
            if (isHouseEscapeComplete(msg.state)) {
              setExitKeypadInput('');
            }
          } else {
            soundEngine.playKeyPickup();
          }
          if (msg.bannerAr) {
            showToast(msg.bannerAr, 3800);
          }
          break;
        }

        case 'houseEscape:codeNote': {
          if (document.pointerLockElement) document.exitPointerLock?.();
          setExitCodeNote({ code: msg.code, titleAr: msg.titleAr });
          break;
        }

        case 'gate:updated': {
          syncRef.current.gate = msg.gate;
          setGate(msg.gate);
          soundEngine.playKeyPickup();
          break;
        }

        case 'forest:updated': {
          syncRef.current.forestMission = msg.mission;
          setForestMission(msg.mission);
          if (msg.mission.portraitsSolved) {
            setPortraitsModalOpen(false);
          }
          if (msg.mission.safeOpened) {
            setSafeModalOpen(false);
            setSafeCodeInput('');
          }
          if (msg.bannerAr) {
            setForestBanner(msg.bannerAr);
            if (forestBannerTimerRef.current !== null) {
              window.clearTimeout(forestBannerTimerRef.current);
            }
            forestBannerTimerRef.current = window.setTimeout(() => {
              setForestBanner(null);
            }, 4600);
          }
          if (msg.soundEvent) {
            const cx = CEMETERY_HOUSE_BOUNDS.doorX;
            const cz = CEMETERY_HOUSE_BOUNDS.doorZ;
            switch (msg.soundEvent) {
              case 'slam':
                soundEngine.playDoorSlam(cx, 1.4, cz);
                break;
              case 'knock':
                soundEngine.playCeilingKnock(8.5, 3.6, 0.5);
                break;
              case 'bell': {
                const bell = msg.mission.creatures.find((c) => c.kind === 'bellman');
                soundEngine.playBellChime(bell?.x ?? 0, 1.5, bell?.z ?? -14);
                break;
              }
              case 'wolf': {
                const wolf = msg.mission.creatures.find((c) => c.kind === 'wolf');
                soundEngine.playWolfGrowl(wolf?.x ?? -6, 0.8, wolf?.z ?? 4);
                break;
              }
              case 'lantern':
              case 'candle':
                soundEngine.playMatchLight(CEMETERY_HOUSE_PROPS.candle.x, 1.0, CEMETERY_HOUSE_PROPS.candle.z);
                break;
              case 'dig':
                soundEngine.playKeyPickup();
                break;
              case 'portraits':
              case 'safe':
              case 'unlock':
                soundEngine.playSafeUnlock(CEMETERY_HOUSE_PROPS.safe.x, 1.0, CEMETERY_HOUSE_PROPS.safe.z);
                break;
            }
          }
          break;
        }

        case 'wardrobe:updated': {
          if (msg.playerId) {
            syncRef.current.wardrobesOccupied[msg.wardrobeId] = msg.playerId;
          } else {
            delete syncRef.current.wardrobesOccupied[msg.wardrobeId];
          }
          const wardrobe = getMapDefinition(syncRef.current.mapId).wardrobes.find(
            (w) => w.id === msg.wardrobeId,
          );
          if (wardrobe) {
            soundEngine.playWardrobe(wardrobe.x, 1.1, wardrobe.z, Boolean(msg.playerId));
          }
          break;
        }

        case 'prop:broken': {
          if (!syncRef.current.brokenProps.includes(msg.propId)) {
            syncRef.current.brokenProps = [...syncRef.current.brokenProps, msg.propId];
          }
          syncRef.current.pendingShardBursts.push({
            x: msg.x,
            y: msg.y,
            z: msg.z,
            material: msg.material,
          });
          soundEngine.playDrop(msg.x, msg.y, msg.z, msg.material);
          soundEngine.playShatter(msg.x, msg.y, msg.z, msg.material);
          break;
        }

        case 'banana:added': {
          if (!syncRef.current.bananas.some((b) => b.id === msg.banana.id)) {
            syncRef.current.bananas = [...syncRef.current.bananas, msg.banana];
          }
          break;
        }

        case 'banana:removed': {
          syncRef.current.bananas = syncRef.current.bananas.filter((b) => b.id !== msg.bananaId);
          if (msg.slippedById) {
            if (msg.slippedById === syncRef.current.selfId) {
              syncRef.current.pendingSlipSpin = true;
              showToast('تزحلقت على قشرة موز! 😂', 2000);
            } else if (typeof msg.x === 'number' && typeof msg.z === 'number') {
              soundEngine.playBananaSlip(msg.x, 0.2, msg.z, false);
            }
          }
          break;
        }

        case 'emote:shown': {
          syncRef.current.players = syncRef.current.players.map((p) =>
            p.id === msg.playerId ? { ...p, emote: msg.emote, emoteUntil: msg.until } : p,
          );
          setPlayers(syncRef.current.players);
          soundEngine.playEmotePop();
          break;
        }

        case 'key:updated': {
          syncRef.current.keys = msg.keys;
          syncRef.current.exitUnlocked = msg.exitUnlocked;
          setKeysCollected(msg.collected);
          setKeysRequired(msg.required);
          setExitUnlocked(msg.exitUnlocked);
          soundEngine.playKeyPickup();
          if (msg.exitUnlocked) {
            showToast('المفاتيح اكتملت! باب الخروج فتح!', 3200);
          }
          break;
        }

        case 'generator:updated': {
          syncRef.current.generators = msg.generators;
          syncRef.current.exitUnlocked = msg.exitUnlocked;
          setGeneratorsOn(msg.onCount);
          setGeneratorsRequired(msg.required);
          setExitUnlocked(msg.exitUnlocked);
          const lit = msg.generators.find((g) => g.on);
          soundEngine.playGeneratorStart(lit?.x ?? 0, 1.0, lit?.z ?? 0);
          if (msg.exitUnlocked) {
            showToast('كل المولدات شغالة! باب الخروج فتح!', 3200);
          }
          break;
        }

        case 'puzzle:updated': {
          const next = syncRef.current.puzzles.map((pz) =>
            pz.id === msg.puzzle.id ? msg.puzzle : pz,
          );
          syncRef.current.puzzles = next;
          setPuzzles(next);
          if (typeof msg.keysCollected === 'number') {
            setKeysCollected(msg.keysCollected);
          }
          if (typeof msg.exitUnlocked === 'boolean') {
            syncRef.current.exitUnlocked = msg.exitUnlocked;
            setExitUnlocked(msg.exitUnlocked);
          }
          if (msg.solvedNow) {
            soundEngine.playPuzzleSolve();
            showToast(`تم حل اللغز: ${msg.puzzle.titleAr}`, 2600);
            setOpenPuzzleId((cur) => (cur === msg.puzzle.id ? null : cur));
            setPuzzleInput('');
            setPuzzleSeqInput([]);
          } else if (msg.wrongNow) {
            soundEngine.playPuzzleWrong();
            showToast('إجابة غلط، جرّب تاني!', 1800);
          }
          break;
        }

        case 'tool:used': {
          if (msg.tool === 'alarm') {
            soundEngine.playAlarmRing(msg.x, msg.y, msg.z);
          } else if (msg.tool === 'pan') {
            soundEngine.playPanClang(msg.x, msg.y, msg.z);
          } else {
            soundEngine.playWaterSpray(msg.x, msg.y, msg.z);
          }
          syncRef.current.players = syncRef.current.players.map((p) =>
            p.id === msg.playerId ? { ...p, toolCharges: msg.chargesLeft } : p,
          );
          setPlayers(syncRef.current.players);
          break;
        }

        case 'tool:pickupsUpdated':
          syncRef.current.toolPickups = msg.pickups;
          break;

        case 'player:joined': {
          const exists = syncRef.current.players.some((p) => p.id === msg.player.id);
          if (!exists) {
            syncRef.current.players = [...syncRef.current.players, msg.player];
            setPlayers(syncRef.current.players);
            voiceRef.current?.syncPeers(syncRef.current.players);
            voiceRef.current?.updateProximity(
              syncRef.current.players,
              syncRef.current.phase === 'lobby',
            );
          }
          break;
        }

        case 'player:updated': {
          syncRef.current.players = syncRef.current.players.map((p) =>
            p.id === msg.player.id ? msg.player : p,
          );
          setPlayers(syncRef.current.players);
          break;
        }

        case 'player:left':
          syncRef.current.players = syncRef.current.players.filter((p) => p.id !== msg.playerId);
          setPlayers(syncRef.current.players);
          setHostId(msg.hostId);
          voiceRef.current?.removePeer(msg.playerId);
          break;
      }
    };

    const socket = new GameSocket(
      handleMessage,
      (status) => {
        setConnStatus(status);
        if (status === 'disconnected' && socket.getActiveSession()?.code) {
          rejoiningRef.current = true;
        }
        if (status === 'connected') {
          socket.send({ type: 'net:ping', sentAt: performance.now() });
        }
      },
      (reason) => {
        if (createTimerRef.current !== null) {
          window.clearTimeout(createTimerRef.current);
          createTimerRef.current = null;
        }
        setCreatingRoom(false);
        setErrorMsg(reason);
      },
    );
    socketRef.current = socket;

    const voice = new VoiceChatManager(
      (rtcMsg) => socket.send(rtcMsg),
      (level) => setMicLevel(level),
      (level) => socket.send({ type: 'sound:voice', level }),
      (states) => setPeerVoiceStates(states),
    );
    voiceRef.current = voice;

    socket.connect();

    const pingInterval = window.setInterval(() => {
      socket.send({ type: 'net:ping', sentAt: performance.now() });
    }, 1500);

    return () => {
      window.clearInterval(pingInterval);
      voice.dispose();
      voiceRef.current = null;
      socket.disconnect();
      socketRef.current = null;
    };
  }, [applyRoomSnapshot, showToast]);

  const persistName = (raw: string): string => {
    const name = raw.trim() || 'لاعب';
    try {
      localStorage.setItem('monster_dark_name', name);
    } catch {
      // ignore storage errors
    }
    return name;
  };

  const handleSelectTool = (tool: DefenseToolId) => {
    setSelectedTool(tool);
    try {
      localStorage.setItem('mody_zone_tool', tool);
    } catch {
      // ignore storage errors
    }
    if (screen === 'lobby') {
      socketRef.current?.send({ type: 'player:setTool', tool });
    }
  };

  const handleSelectMap = (nextMap: MapId) => {
    setErrorMsg(null);
    socketRef.current?.send({ type: 'room:setMap', mapId: nextMap });
  };

  const handleToggleToolsEnabled = () => {
    socketRef.current?.send({ type: 'room:setToolsEnabled', enabled: !toolsEnabled });
  };

  const handleToggleMonsterEnabled = () => {
    socketRef.current?.send({ type: 'room:setMonsterEnabled', enabled: !monsterEnabled });
  };

  const handleToggleExtraMonstersEnabled = () => {
    socketRef.current?.send({ type: 'room:setExtraMonstersEnabled', enabled: !extraMonstersEnabled });
  };

  const handleCreateRoom = () => {
    const now = Date.now();
    if (now - lastCreateTriggerRef.current < 450) return;
    lastCreateTriggerRef.current = now;

    void soundEngine.unlock();
    setErrorMsg(null);
    const name = persistName(playerName);
    if (!playerName.trim()) setPlayerName(name);

    const sock = socketRef.current;
    if (!sock) {
      setCreatingRoom(false);
      setErrorMsg('تعذر تجهيز الاتصال، اعمل تحديث للصفحة وجرّب تاني.');
      return;
    }

    setCreatingRoom(true);
    if (createTimerRef.current !== null) {
      window.clearTimeout(createTimerRef.current);
    }
    createTimerRef.current = window.setTimeout(() => {
      createTimerRef.current = null;
      setCreatingRoom(false);
      void fetch('/api/health', { cache: 'no-store' })
        .then((res) => {
          if (res.ok) {
            setErrorMsg('السيرفر شغال لكن الاتصال المباشر متأخر، اضغط إنشاء أوضة تاني أو اعمل تحديث للصفحة.');
          } else {
            setErrorMsg('تعذر الاتصال بالسيرفر، تأكد من النت وجرّب تاني.');
          }
        })
        .catch(() => {
          setErrorMsg('تعذر الاتصال بالسيرفر، تأكد من النت وجرّب تاني.');
        });
    }, 8000);

    sock.createRoom(name, selectedTool);

    // Dismiss mobile keyboard after dispatching so layout shift can never cancel the tap
    const active = document.activeElement as HTMLElement | null;
    if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) {
      active.blur();
    }
  };

  const handleJoinRoom = (e?: React.FormEvent) => {
    e?.preventDefault();
    void soundEngine.unlock();
    setErrorMsg(null);
    const code = joinCode.trim().toUpperCase();
    if (code.length < 4) {
      setErrorMsg('اكتب كود الأوضة الأول.');
      return;
    }
    if (createTimerRef.current !== null) {
      window.clearTimeout(createTimerRef.current);
      createTimerRef.current = null;
    }
    setCreatingRoom(false);
    const name = persistName(playerName);
    if (!playerName.trim()) setPlayerName(name);
    socketRef.current?.joinRoom(code, name, selectedTool);
  };

  const handleStartExplore = () => {
    void soundEngine.unlock();
    voiceRef.current?.unlockPlayback();
    socketRef.current?.send({ type: 'room:start' });
    if (!isTouchDevice) {
      inputBridgeRef.current.requestLock();
    }
  };

  const handleRestartRound = () => {
    void soundEngine.unlock();
    socketRef.current?.send({ type: 'room:restart' });
  };

  const handleToggleFullscreen = async () => {
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    const root = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    const active = Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);

    try {
      if (!active) {
        if (root.requestFullscreen) {
          await root.requestFullscreen();
        } else if (root.webkitRequestFullscreen) {
          await root.webkitRequestFullscreen();
        }
        // Lock screen to landscape on mobile devices when supported
        const orientation = window.screen.orientation as ScreenOrientation & {
          lock?: (type: string) => Promise<void>;
        };
        if (isTouchDevice && orientation?.lock) {
          await orientation.lock('landscape').catch(() => {});
        }
      } else {
        if (doc.exitFullscreen) {
          await doc.exitFullscreen();
        } else if (doc.webkitExitFullscreen) {
          await doc.webkitExitFullscreen();
        }
        const orientation = window.screen.orientation as ScreenOrientation & { unlock?: () => void };
        orientation?.unlock?.();
      }
    } catch {
      // Browser/iframe blocked fullscreen or orientation lock
    }
  };

  const handleSelectMode = (mode: GameModeSelection) => {
    setErrorMsg(null);
    socketRef.current?.send({ type: 'room:setMode', mode });
  };

  const handleToggleMic = async () => {
    void soundEngine.unlock();
    const voice = voiceRef.current;
    if (!voice) return;
    if (micOn) {
      voice.disableMic();
      setMicOn(false);
      setMicLevel(0);
      return;
    }
    setErrorMsg(null);
    const res = await voice.enableMic();
    if (res.ok) {
      setMicOn(true);
    } else {
      setErrorMsg(res.error || 'تعذر تشغيل المايك.');
      setMicOn(false);
    }
  };

  const handleToggleDeafen = () => {
    void soundEngine.unlock();
    setDeafened((prev) => {
      const next = !prev;
      voiceRef.current?.setDeafened(next);
      return next;
    });
  };

  const handleToggleSongMute = () => {
    setSongMuted((prev) => {
      const next = !prev;
      songMutedRef.current = next;
      const audio = songAudioRef.current;
      if (audio) {
        audio.muted = next;
      }
      return next;
    });
  };

  const handleToggleBlindPreview = () => {
    setBlindVisionPreview((prev) => {
      const next = !prev;
      syncRef.current.blindVisionPreview = next;
      return next;
    });
  };

  const handleLeaveRoom = () => {
    if (createTimerRef.current !== null) {
      window.clearTimeout(createTimerRef.current);
      createTimerRef.current = null;
    }
    setCreatingRoom(false);
    if (document.pointerLockElement) {
      document.exitPointerLock?.();
    }
    const songAudio = songAudioRef.current;
    if (songAudio) {
      songAudio.pause();
      try {
        songAudio.currentTime = 0;
      } catch {
        // ignore
      }
    }
    pendingSongRef.current = null;
    setSongPlaying(false);
    voiceRef.current?.disableMic();
    voiceRef.current?.leaveRoom();
    setMicOn(false);
    setMicLevel(0);
    setPeerVoiceStates({});
    setBlindVisionPreview(false);
    socketRef.current?.leaveRoom();
    syncRef.current = {
      phase: 'home',
      mapId: 'house',
      activeMode: 'classic',
      toolsEnabled: true,
      monsterEnabled: true,
      extraMonstersEnabled: true,
      monster: null,
      extraMonster: null,
      extraMonsters: [],
      monsterScareUntil: 0,
      blackout: false,
      blindVisionPreview: false,
      selfId: null,
      players: [],
      doors: {},
      drawers: {},
      wardrobesOccupied: {},
      brokenProps: [],
      bananas: [],
      keys: [],
      generators: [],
      toolPickups: [],
      puzzles: [],
      gate: null,
      forestMission: null,
      houseEscape: null,
      exitUnlocked: false,
      seekerId: null,
      latestServerSelf: null,
      latestServerSelfVersion: 0,
      snapshotBuffer: [],
      serverTimeOffset: 0,
      pendingSoundWaves: [],
      pendingShardBursts: [],
      pendingSlipSpin: false,
    };
    setMapId('house');
    setToolsEnabled(true);
    setBlackout(false);
    setKeysCollected(0);
    setKeysRequired(0);
    setGeneratorsOn(0);
    setGeneratorsRequired(0);
    setExitUnlocked(false);
    setPuzzles([]);
    setGate(null);
    setForestMission(null);
    setHouseEscape(null);
    setExitDoorModalOpen(false);
    setExitCodeNote(null);
    setExitKeypadInput('');
    setForestBanner(null);
    setGraveNoteModalOpen(false);
    setPortraitsModalOpen(false);
    setPortraitPickOrder([]);
    setSafeModalOpen(false);
    setSafeCodeInput('');
    setSeekerId(null);
    setHideSeekPhase(null);
    setEndSummary(null);
    setOpenNote(null);
    setOpenPuzzleId(null);
    setMirrorFlash(false);
    setEmoteTrayOpen(false);
    setModeSelection('classic');
    setActiveMode('classic');
    setSelfId(null);
    setRoomCode('');
    setHostId('');
    setPlayers([]);
    setScreen('home');
    setErrorMsg(null);
    setHud(DEFAULT_HUD);
  };

  const handleCopyCode = async () => {
    if (!roomCode) return;
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked in restricted context
    }
  };

  const handleSendInput = useCallback(
    (payload: {
      seq: number;
      moveX: number;
      moveZ: number;
      yaw: number;
      pitch: number;
      sprint: boolean;
      jump: boolean;
      dt: number;
    }) => {
      socketRef.current?.send({ type: 'player:input', ...payload });
    },
    [],
  );

  const handleToggleFlashlight = useCallback((on: boolean) => {
    socketRef.current?.send({ type: 'player:flashlight', on });
  }, []);

  const handleInteractDoor = useCallback((doorId: string) => {
    socketRef.current?.send({ type: 'door:toggle', doorId });
  }, []);

  const handleInteractDrawer = useCallback((drawerId: string) => {
    socketRef.current?.send({ type: 'drawer:toggle', drawerId });
  }, []);

  const handleInteractWardrobe = useCallback((wardrobeId: string) => {
    socketRef.current?.send({ type: 'wardrobe:toggle', wardrobeId });
  }, []);

  const handleInteractProp = useCallback((propId: string) => {
    socketRef.current?.send({ type: 'prop:break', propId });
  }, []);

  const handleReadNote = useCallback((noteId: string) => {
    const note = getMapDefinition(syncRef.current.mapId).notes.find((n) => n.id === noteId);
    if (note) {
      if (document.pointerLockElement) document.exitPointerLock?.();
      setOpenNote(note);
    }
  }, []);

  const handlePickupKey = useCallback((keyId: string) => {
    socketRef.current?.send({ type: 'key:pickup', keyId });
  }, []);

  const handleToggleGenerator = useCallback((generatorId: string) => {
    socketRef.current?.send({ type: 'generator:toggle', generatorId });
  }, []);

  const handlePickupTool = useCallback((pickupId: string) => {
    socketRef.current?.send({ type: 'tool:pickup', pickupId });
  }, []);

  const handleOpenPuzzle = useCallback((puzzleId: string) => {
    if (document.pointerLockElement) document.exitPointerLock?.();
    setOpenPuzzleId(puzzleId);
    setPuzzleInput('');
    setPuzzleSeqInput([]);
  }, []);

  const handleTriggerPuzzlePart = useCallback((puzzleId: string, partId: string) => {
    socketRef.current?.send({ type: 'puzzle:part', puzzleId, partId });
  }, []);

  const handleGatePickup = useCallback((partId: string) => {
    socketRef.current?.send({ type: 'gate:pickup', partId });
  }, []);

  const handleForestLightLantern = useCallback((lanternId: string) => {
    socketRef.current?.send({ type: 'forest:lightLantern', lanternId });
  }, []);

  const handleForestReadGraveNote = useCallback(() => {
    socketRef.current?.send({ type: 'forest:readGraveNote' });
    setGraveNoteModalOpen(true);
  }, []);

  const handleForestInspectGrave = useCallback((graveIndex: number) => {
    socketRef.current?.send({ type: 'forest:inspectGrave', graveIndex });
  }, []);

  const handleForestPickupMatches = useCallback(() => {
    socketRef.current?.send({ type: 'forest:pickupMatches' });
  }, []);

  const handleForestLightCandle = useCallback(() => {
    socketRef.current?.send({ type: 'forest:lightCandle' });
  }, []);

  const handleForestOpenPortraits = useCallback(() => {
    setPortraitPickOrder([]);
    setPortraitsModalOpen(true);
  }, []);

  const handleForestOpenSafe = useCallback(() => {
    setSafeCodeInput('');
    setSafeModalOpen(true);
  }, []);

  const handleHouseEscapePickup = useCallback((itemId: HouseEscapeItemId) => {
    socketRef.current?.send({ type: 'houseEscape:pickup', itemId });
  }, []);

  const handleHouseEscapeReadCodeNote = useCallback(() => {
    socketRef.current?.send({ type: 'houseEscape:readCodeNote' });
  }, []);

  const handleHouseEscapeOpenDoor = useCallback(() => {
    if (document.pointerLockElement) document.exitPointerLock?.();
    setExitDoorModalOpen(true);
  }, []);

  const handleHouseEscapeUnlockLock = useCallback((lockId: HouseEscapeLockId, code?: string) => {
    socketRef.current?.send({ type: 'houseEscape:unlockLock', lockId, code });
  }, []);

  const handleEscapeExit = useCallback(() => {
    socketRef.current?.send({ type: 'exit:escape' });
  }, []);

  const handleTagPlayer = useCallback((targetId: string) => {
    socketRef.current?.send({ type: 'hideSeek:tag', targetId });
  }, []);

  const handleBananaSlip = useCallback((bananaId: string) => {
    socketRef.current?.send({ type: 'banana:slip', bananaId });
  }, []);

  const handleThrowBanana = useCallback(() => {
    socketRef.current?.send({ type: 'banana:throw' });
  }, []);

  const handleUseTool = useCallback(() => {
    socketRef.current?.send({ type: 'tool:use' });
  }, []);

  const handleSendEmote = useCallback((emote: EmoteId) => {
    socketRef.current?.send({ type: 'emote:send', emote });
  }, []);

  const handleMirrorScare = useCallback(() => {
    socketRef.current?.send({ type: 'mirror:scare' });
    setMirrorFlash(true);
    if (mirrorTimerRef.current !== null) window.clearTimeout(mirrorTimerRef.current);
    mirrorTimerRef.current = window.setTimeout(() => {
      setMirrorFlash(false);
    }, 950);
  }, []);

  const handleReverbZoneChange = useCallback((zone: 'room' | 'corridor' | 'outdoor') => {
    voiceRef.current?.setReverbZone(zone);
  }, []);

  const isHost = Boolean(selfId && selfId === hostId);
  const selfPlayer = selfId ? players.find((p) => p.id === selfId) : undefined;
  const selfToolMeta = DEFENSE_TOOLS.find((t) => t.id === (selfPlayer?.tool ?? selectedTool)) ?? DEFENSE_TOOLS[0];
  const activePuzzle = openPuzzleId ? puzzles.find((p) => p.id === openPuzzleId) ?? null : null;

  return (
    <div
      className="relative h-dvh w-dvw overflow-hidden bg-[#09090b] text-stone-100"
      onPointerDown={() => {
        const pending = pendingSongRef.current;
        const audio = songAudioRef.current;
        if (pending && audio) {
          const estServerNow =
            syncRef.current.serverTimeOffset !== 0
              ? performance.now() + syncRef.current.serverTimeOffset
              : Date.now();
          const offsetSec = Math.max(0, (estServerNow - pending.startedAt) / 1000);
          const maxSec = Math.max(1, (pending.durationMs ?? 20_500) / 1000 - 0.6);
          if (offsetSec < maxSec) {
            if (!audio.src.endsWith(pending.url)) {
              audio.src = pending.url;
              audio.load();
            }
            audio.volume = 0.24;
            audio.muted = songMutedRef.current;
            try {
              audio.currentTime = offsetSec;
            } catch {
              // ignore
            }
            void audio
              .play()
              .then(() => {
                pendingSongRef.current = null;
                setSongPlaying(true);
              })
              .catch(() => {});
          } else {
            pendingSongRef.current = null;
          }
        }
      }}
    >
      {/* Hidden preloaded audio element for synchronized mid-round song */}
      <audio
        ref={songAudioRef}
        src="/sounds/song.mp3"
        preload="auto"
        onEnded={() => {
          pendingSongRef.current = null;
          setSongPlaying(false);
        }}
        className="hidden"
      />
      {/* Live 3D Abandoned House Viewport */}
      <HorrorViewport
        syncRef={syncRef}
        inputBridgeRef={inputBridgeRef}
        onSendInput={handleSendInput}
        onToggleFlashlight={handleToggleFlashlight}
        onInteractDoor={handleInteractDoor}
        onInteractDrawer={handleInteractDrawer}
        onInteractWardrobe={handleInteractWardrobe}
        onInteractProp={handleInteractProp}
        onReadNote={handleReadNote}
        onPickupKey={handlePickupKey}
        onToggleGenerator={handleToggleGenerator}
        onPickupTool={handlePickupTool}
        onOpenPuzzle={handleOpenPuzzle}
        onTriggerPuzzlePart={handleTriggerPuzzlePart}
        onGatePickup={handleGatePickup}
        onForestLightLantern={handleForestLightLantern}
        onForestReadGraveNote={handleForestReadGraveNote}
        onForestInspectGrave={handleForestInspectGrave}
        onForestPickupMatches={handleForestPickupMatches}
        onForestLightCandle={handleForestLightCandle}
        onForestOpenPortraits={handleForestOpenPortraits}
        onForestOpenSafe={handleForestOpenSafe}
        onHouseEscapePickup={handleHouseEscapePickup}
        onHouseEscapeReadCodeNote={handleHouseEscapeReadCodeNote}
        onHouseEscapeOpenDoor={handleHouseEscapeOpenDoor}
        onEscapeExit={handleEscapeExit}
        onNotice={(text) => showToast(text, 2800)}
        onTagPlayer={handleTagPlayer}
        onBananaSlip={handleBananaSlip}
        onThrowBanana={handleThrowBanana}
        onUseTool={handleUseTool}
        onSendEmote={handleSendEmote}
        onMirrorScare={handleMirrorScare}
        onReverbZoneChange={handleReverbZoneChange}
        onHudChange={setHud}
        onContextError={setErrorMsg}
      />

      {/* Atmospheric vignette */}
      <div className="vignette-overlay pointer-events-none fixed inset-0 z-10" />

      {/* Slatted wardrobe peek frame when hiding inside a wardrobe */}
      {screen === 'exploring' && hud.hiding && (
        <div className="wardrobe-slats pointer-events-none fixed inset-0 z-10" />
      )}

      {/* Brief non-bloody mirror scare silhouette flash */}
      {mirrorFlash && (
        <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-black/75 transition-opacity">
          <div className="relative h-72 w-44 rounded-t-full bg-zinc-950 shadow-[0_0_90px_rgba(255,255,255,0.22)]">
            <div className="absolute top-14 left-10 h-4 w-4 rounded-full bg-stone-100/90 blur-[1px]" />
            <div className="absolute top-14 right-10 h-4 w-4 rounded-full bg-stone-100/90 blur-[1px]" />
          </div>
        </div>
      )}

      {/* HOME SCREEN */}
      {screen === 'home' && (
        <div className="touch-scroll fixed inset-0 z-20 flex flex-col items-center overflow-y-auto bg-black/45 px-4 pt-6 pb-8 sm:py-4">
          <div className="w-full max-w-md border border-stone-700/60 bg-[#0d0d10]/88 p-5 shadow-2xl sm:my-auto sm:p-7">
            <div className="mb-5 text-center">
              <ModyZoneLogo />
              <p className="mt-2 text-sm text-stone-400">
                ادخل البيت المهجور مع أصحابك وجرّب الحركة والأبواب والدواليب
              </p>
            </div>

            <div className="space-y-4">
              <div>
                <label htmlFor="player-name" className="mb-1.5 block text-xs font-medium text-stone-300">
                  اسمك في اللعبة
                </label>
                <input
                  id="player-name"
                  type="text"
                  maxLength={18}
                  value={playerName}
                  onChange={(e) => setPlayerName(e.target.value)}
                  placeholder="مثال: أحمد"
                  className="w-full border border-stone-700 bg-[#141418] px-3.5 py-2.5 text-sm text-stone-100 placeholder-stone-500 outline-none transition-colors focus:border-amber-500/80"
                />
              </div>

              {/* Tool selector before creating or joining */}
              <div>
                <span className="mb-1.5 block text-xs font-medium text-stone-300">
                  اختر أداتك الدفاعية
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {DEFENSE_TOOLS.map((tool) => {
                    const active = selectedTool === tool.id;
                    return (
                      <button
                        key={tool.id}
                        type="button"
                        onClick={() => handleSelectTool(tool.id)}
                        className={`touch-btn flex flex-col items-center gap-0.5 border px-2 py-2 text-center text-xs transition-colors ${
                          active
                            ? 'border-amber-500/80 bg-amber-950/70 text-amber-50'
                            : 'border-stone-700/80 bg-[#141418] text-stone-300 hover:border-stone-500'
                        }`}
                        title={tool.descAr}
                      >
                        <span className="text-base">{tool.emoji}</span>
                        <span className="font-medium whitespace-nowrap">{tool.nameAr}</span>
                      </button>
                    );
                  })}
                </div>
                <p className="mt-1 text-[11px] text-stone-400">
                  {DEFENSE_TOOLS.find((t) => t.id === selectedTool)?.descAr}
                </p>
              </div>

              <button
                type="button"
                disabled={creatingRoom}
                onPointerDown={(e) => {
                  if (e.pointerType === 'touch') {
                    createTapStartRef.current = { x: e.clientX, y: e.clientY };
                  }
                }}
                onPointerUp={(e) => {
                  if (e.pointerType !== 'touch' || creatingRoom) return;
                  const start = createTapStartRef.current;
                  createTapStartRef.current = null;
                  if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 14) {
                    handleCreateRoom();
                  }
                }}
                onPointerCancel={() => {
                  createTapStartRef.current = null;
                }}
                onClick={handleCreateRoom}
                className="touch-btn w-full cursor-pointer bg-amber-700 py-3.5 text-sm font-bold text-stone-50 transition-colors hover:bg-amber-600 active:bg-amber-500 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {creatingRoom ? 'جاري الاتصال وإنشاء الأوضة...' : 'إنشاء أوضة جديدة'}
              </button>

              <button
                type="button"
                onClick={() => setToolsCatalogOpen(true)}
                className="touch-btn w-full cursor-pointer border border-amber-600/50 bg-[#171412] py-2.5 text-sm font-bold text-amber-200 transition-colors hover:border-amber-400 hover:bg-amber-950/50"
              >
                الأدوات
              </button>

              {errorMsg && (
                <p className="border border-red-900/70 bg-red-950/60 px-3 py-2 text-center text-xs text-red-200">
                  {errorMsg}
                </p>
              )}

              {connStatus !== 'connected' && (
                <p className="text-center text-xs text-stone-400">
                  {connStatus === 'disconnected'
                    ? 'انقطع الاتصال بالسيرفر، جاري إعادة المحاولة...'
                    : 'جاري الاتصال بالسيرفر...'}
                </p>
              )}

              <div className="flex items-center gap-3 py-1 text-xs text-stone-500">
                <div className="h-px flex-1 bg-stone-800" />
                <span>أو ادخل أوضة بكود</span>
                <div className="h-px flex-1 bg-stone-800" />
              </div>

              <form onSubmit={handleJoinRoom} className="flex gap-2">
                <input
                  type="text"
                  maxLength={6}
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="AB7K2"
                  dir="ltr"
                  className="font-mono-code w-full border border-stone-700 bg-[#141418] px-3.5 py-2.5 text-center text-sm uppercase tracking-widest text-stone-100 placeholder-stone-500 outline-none transition-colors focus:border-amber-500/80"
                />
                <button
                  type="submit"
                  className="touch-btn shrink-0 cursor-pointer border border-stone-600 bg-stone-800 px-5 py-2.5 text-sm font-medium text-stone-100 transition-colors hover:bg-stone-700 active:bg-stone-600 whitespace-nowrap"
                >
                  دخول
                </button>
              </form>
            </div>

            <div className="mt-6 flex items-center justify-between gap-2 border-t border-stone-800/80 pt-4 text-xs text-stone-500">
              <div className="flex items-center gap-2">
                <span>2 إلى 6 لاعبين</span>
                <span aria-hidden="true">·</span>
                <span>كمبيوتر وموبايل</span>
              </div>
              <button
                type="button"
                onClick={handleToggleFullscreen}
                className="touch-btn flex h-9 items-center gap-1.5 border border-stone-700/80 bg-[#141418] px-3 text-xs text-stone-200 transition-colors hover:border-amber-500/60 hover:text-amber-100"
                title={isFullscreen ? 'إنهاء ملء الشاشة' : 'ملء الشاشة بالعرض'}
              >
                {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                <span>{isFullscreen ? 'إنهاء' : 'ملء الشاشة'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ROOM LOBBY */}
      {screen === 'lobby' && (
        <div className="touch-scroll fixed inset-0 z-20 flex flex-col items-center overflow-y-auto bg-black/50 px-4 py-4">
          <div className="my-auto w-full max-w-lg border border-stone-700/60 bg-[#0d0d10]/92 p-5 shadow-2xl sm:p-6">
            <div className="mb-4 flex items-center justify-between gap-4 border-b border-stone-800 pb-3">
              <div>
                <h2 className="font-display text-2xl font-bold text-stone-100">
                  غرفة الانتظار
                </h2>
                <p className="mt-0.5 text-xs text-stone-400 tabular-nums">
                  اللاعبين {players.length} / {MAX_PLAYERS}
                </p>
              </div>

              <button
                type="button"
                onClick={handleCopyCode}
                className="flex items-center gap-2 border border-stone-600 bg-[#16161b] px-3.5 py-2 text-stone-100 transition-colors hover:border-amber-500/70"
                title="نسخ كود الأوضة"
              >
                <span className="font-mono-code text-base font-semibold tracking-widest" dir="ltr">
                  {roomCode}
                </span>
                {copied ? (
                  <Check className="h-4 w-4 text-amber-400" />
                ) : (
                  <Copy className="h-4 w-4 text-stone-400" />
                )}
              </button>
            </div>

            {/* Prominent Lobby Voice Chat Bar (always visible without scrolling on mobile & desktop) */}
            <div className="mb-4 border border-stone-800/80 bg-[#121216]/90 p-2.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleToggleMic}
                  className={`touch-btn relative flex flex-1 items-center justify-center gap-2 overflow-hidden border py-2.5 text-xs font-semibold transition-colors ${
                    micOn
                      ? 'border-sky-400/75 bg-sky-950/80 text-sky-100'
                      : 'border-stone-600/90 bg-[#18181f] text-stone-100 hover:border-sky-400/70'
                  }`}
                >
                  {micOn && (
                    <span
                      className="pointer-events-none absolute inset-y-0 right-0 bg-sky-400/25 transition-transform duration-75"
                      style={{
                        width: '100%',
                        transformOrigin: 'right center',
                        transform: `scaleX(${micLevel})`,
                      }}
                    />
                  )}
                  {micOn ? <Mic className="relative h-4 w-4 text-sky-300" /> : <MicOff className="relative h-4 w-4 text-stone-300" />}
                  <span className="relative whitespace-nowrap">
                    {micOn ? 'المايك شغال' : 'افتح المايك'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleToggleDeafen}
                  className={`touch-btn flex flex-1 items-center justify-center gap-2 border py-2.5 text-xs font-semibold transition-colors ${
                    deafened
                      ? 'border-red-500/70 bg-red-950/75 text-red-100'
                      : 'border-stone-600/90 bg-[#18181f] text-stone-100 hover:border-amber-500/60'
                  }`}
                >
                  {deafened ? <HeadphoneOff className="h-4 w-4 text-red-300" /> : <Headphones className="h-4 w-4 text-stone-200" />}
                  <span className="whitespace-nowrap">
                    {deafened ? 'السماعة مقفولة' : 'السماعة شغالة'}
                  </span>
                </button>
              </div>
              <p className="mt-1.5 text-center text-[11px] text-stone-400">
                تكلم مع أصحابك في غرفة الانتظار قبل ما تدخلوا اللعب
              </p>
            </div>

            <ul className="mb-4 space-y-2">
              {players.map((p) => {
                const vState = p.id !== selfId ? peerVoiceStates[p.id] : undefined;
                const pTool = DEFENSE_TOOLS.find((t) => t.id === p.tool) ?? DEFENSE_TOOLS[0];
                const selfSpeaking = p.id === selfId && micOn && micLevel > 0.08;
                return (
                  <li
                    key={p.id}
                    className="flex items-center justify-between gap-2 border-b border-stone-800/70 pb-1.5 text-sm"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="inline-block h-3 w-3 shrink-0"
                        style={{ backgroundColor: p.color }}
                      />
                      <span className="font-medium text-stone-100">{p.name}</span>
                      <span
                        className="border border-stone-700/80 bg-[#15151a] px-1.5 py-0.5 text-[11px] text-stone-300"
                        title={pTool.descAr}
                      >
                        {pTool.emoji} {pTool.nameAr}
                      </span>
                      {p.id === selfId && (
                        <span className="text-xs text-stone-500">(أنت)</span>
                      )}
                      {selfSpeaking && (
                        <Mic className="h-3.5 w-3.5 text-sky-400" aria-label="تتحدث الآن" />
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {vState && (
                        <span
                          className={`font-mono-code text-[11px] ${
                            vState === 'connected'
                              ? 'text-emerald-400'
                              : vState === 'failed'
                                ? 'text-red-400'
                                : 'text-amber-300'
                          }`}
                          dir="ltr"
                        >
                          {vState}
                        </span>
                      )}
                      {p.id === hostId && (
                        <span className="text-xs text-amber-400/90">صاحب الأوضة</span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>

            {/* Switch your tool in lobby */}
            <div className="mb-3 flex items-center justify-between gap-2 border-t border-stone-800/80 pt-3">
              <span className="text-xs text-stone-400">أداتك</span>
              <div className="flex gap-1.5">
                {DEFENSE_TOOLS.map((tool) => (
                  <button
                    key={tool.id}
                    type="button"
                    onClick={() => handleSelectTool(tool.id)}
                    className={`border px-2 py-1 text-xs transition-colors ${
                      selectedTool === tool.id
                        ? 'border-amber-500 bg-amber-950/70 text-amber-100'
                        : 'border-stone-700/80 bg-[#141418] text-stone-300 hover:border-stone-500'
                    }`}
                  >
                    {tool.emoji} {tool.nameAr}
                  </button>
                ))}
              </div>
            </div>

            {/* Map Selector (host chooses) */}
            <div className="mb-3 border-t border-stone-800/80 pt-3">
              <div className="mb-1.5 flex items-center justify-between text-xs text-stone-400">
                <span className="flex items-center gap-1.5">
                  <MapIcon className="h-3.5 w-3.5" />
                  المكان
                </span>
                {!isHost && <span>يختاره صاحب الأوضة</span>}
              </div>
              <div className="grid grid-cols-4 gap-1 bg-[#141418] p-1">
                {MAP_LIST.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    disabled={!isHost}
                    onClick={() => handleSelectMap(m.id)}
                    className={`px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      mapId === m.id
                        ? 'bg-amber-700 text-stone-50'
                        : 'text-stone-300 hover:bg-stone-800 hover:text-stone-100'
                    } ${!isHost ? 'cursor-default opacity-90' : ''}`}
                  >
                    {m.nameAr}
                  </button>
                ))}
              </div>
            </div>

            {/* Game Mode Selector */}
            <div className="mb-3 border-t border-stone-800/80 pt-3">
              <div className="mb-1.5 flex items-center justify-between text-xs text-stone-400">
                <span>مود اللعب</span>
                <div className="flex items-center gap-1.5">
                  {isHost ? (
                    <>
                      <button
                        type="button"
                        onClick={handleToggleMonsterEnabled}
                        className={`border px-2 py-0.5 text-[11px] transition-colors ${
                          monsterEnabled
                            ? 'border-red-500/60 bg-red-950/60 text-red-100'
                            : 'border-stone-700 bg-stone-900 text-stone-400'
                        }`}
                      >
                        <span>{monsterEnabled ? 'الزحّاف شغال' : 'الزحّاف مقفول'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleToggleExtraMonstersEnabled}
                        className={`border px-2 py-0.5 text-[11px] transition-colors ${
                          extraMonstersEnabled
                            ? 'border-amber-500/60 bg-amber-950/60 text-amber-100'
                            : 'border-stone-700 bg-stone-900 text-stone-400'
                        }`}
                      >
                        <span>{extraMonstersEnabled ? 'الوحوش الإضافية شغالة' : 'الوحوش الإضافية مقفولة'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleToggleToolsEnabled}
                        className={`flex items-center gap-1 border px-2 py-0.5 text-[11px] transition-colors ${
                          toolsEnabled
                            ? 'border-emerald-500/60 bg-emerald-950/60 text-emerald-200'
                            : 'border-stone-700 bg-stone-900 text-stone-400'
                        }`}
                      >
                        <Shield className="h-3 w-3" />
                        <span>{toolsEnabled ? 'الأدوات شغالة' : 'الأدوات مقفولة'}</span>
                      </button>
                    </>
                  ) : (
                    <>
                      <span>{monsterEnabled ? 'الزحّاف شغال' : 'الزحّاف مقفول'}</span>
                      <span aria-hidden="true">·</span>
                      <span>{extraMonstersEnabled ? 'الوحوش الإضافية شغالة' : 'الوحوش الإضافية مقفولة'}</span>
                      <span aria-hidden="true">·</span>
                      <span>{toolsEnabled ? 'الأدوات شغالة' : 'الأدوات مقفولة'}</span>
                    </>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-3 gap-1 bg-[#141418] p-1 sm:grid-cols-4">
                {MODE_SELECTION_OPTIONS.map((opt) => {
                  const selected = modeSelection === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={!isHost}
                      onClick={() => handleSelectMode(opt.id)}
                      className={`px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                        selected
                          ? 'bg-amber-700 text-stone-50'
                          : 'text-stone-300 hover:bg-stone-800 hover:text-stone-100'
                      } ${!isHost ? 'cursor-default opacity-90' : ''}`}
                    >
                      {opt.nameAr}
                    </button>
                  );
                })}
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-stone-400">
                {MODE_SELECTION_OPTIONS.find((m) => m.id === modeSelection)?.descAr}
              </p>
            </div>

            <div className="flex items-center gap-3">
              {isHost ? (
                <button
                  type="button"
                  onClick={handleStartExplore}
                  className="touch-btn flex flex-1 items-center justify-center gap-2 bg-amber-700 py-3 text-sm font-bold text-stone-50 transition-colors hover:bg-amber-600"
                >
                  <DoorOpen className="h-4 w-4" />
                  <span>ادخل البيت</span>
                </button>
              ) : (
                <div className="flex-1 border border-stone-700/70 bg-stone-900/60 py-3 text-center text-xs text-stone-300">
                  في انتظار صاحب الأوضة يبدأ الدخول...
                </div>
              )}

              <button
                type="button"
                onClick={handleLeaveRoom}
                className="touch-btn flex items-center justify-center gap-1.5 border border-stone-700 px-4 py-3 text-sm text-stone-300 transition-colors hover:border-stone-500 hover:text-stone-100 whitespace-nowrap"
              >
                <LogOut className="h-4 w-4" />
                <span>خروج</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* IN-GAME HUD */}
      {screen === 'exploring' && (
        <>
          {/* Click-to-capture overlay hint (desktop when pointer unlocked, subtle & non-blocking) */}
          {!isTouchDevice && !hud.pointerLocked && (
            <div
              className="pointer-events-none fixed top-16 left-1/2 z-20 -translate-x-1/2 text-center text-xs text-stone-300/90"
            >
              اضغط واسحب بالماوس للدوران · أو{' '}
              <button
                type="button"
                onClick={() => inputBridgeRef.current.requestLock()}
                className="pointer-events-auto underline decoration-amber-500/70 underline-offset-4 hover:text-amber-200"
              >
                ثبّت الماوس
              </button>
            </div>
          )}

          {/* Top minimal unboxed HUD bar (safe-area aware for notched landscape phones) */}
          <header
            className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-center justify-between gap-2 py-2.5 text-xs sm:gap-4 sm:py-3 sm:text-sm"
            style={{
              paddingTop: 'max(0.6rem, env(safe-area-inset-top))',
              paddingLeft: 'max(0.85rem, env(safe-area-inset-left))',
              paddingRight: 'max(0.85rem, env(safe-area-inset-right))',
            }}
          >
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-stone-200 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
              <span className="font-bold text-stone-100 whitespace-nowrap">{hud.roomName}</span>
              <span className="hidden text-stone-500 sm:inline" aria-hidden="true">·</span>
              <span className="hidden text-xs text-amber-200/90 whitespace-nowrap sm:inline">
                {getModeDefinition(activeMode).nameAr}
              </span>
              {keysRequired > 0 && (activeMode === 'keys_generators' || activeMode === 'friday_night') && (
                <span className="flex items-center gap-1 rounded border border-amber-500/45 bg-amber-950/70 px-1.5 py-0.5 text-[11px] font-bold text-amber-200">
                  <KeyRound className="h-3 w-3" />
                  <span className="tabular-nums">{keysCollected}/{keysRequired}</span>
                </span>
              )}
              {generatorsRequired > 0 &&
                (activeMode === 'keys_generators' ||
                  (mapId === 'forest' &&
                    (forestMission?.stage === 'generators' || forestMission?.stage === 'escape'))) && (
                <span className="flex items-center gap-1 rounded border border-sky-500/45 bg-sky-950/70 px-1.5 py-0.5 text-[11px] font-bold text-sky-200">
                  <Zap className="h-3 w-3" />
                  <span className="tabular-nums">{generatorsOn}/{generatorsRequired}</span>
                </span>
              )}
              {mapId === 'forest' && forestMission ? (() => {
                const arrowTarget = getForestArrowTarget(
                  forestMission,
                  syncRef.current.generators,
                  gate?.parts ?? [],
                  CEMETERY_GRAVES,
                );
                let relDeg = 0;
                if (arrowTarget && selfPlayer) {
                  const worldAng = Math.atan2(arrowTarget.x - selfPlayer.x, -(arrowTarget.z - selfPlayer.z));
                  relDeg = ((worldAng + selfPlayer.yaw) * 180) / Math.PI;
                }
                return (
                  <span className="flex items-center gap-1.5 rounded border border-amber-400/70 bg-amber-950/90 px-2 py-0.5 text-[11px] font-bold text-amber-100">
                    {arrowTarget && (
                      <span
                        className="inline-block text-xs text-amber-300 transition-transform"
                        style={{ transform: `rotate(${relDeg.toFixed(0)}deg)` }}
                        aria-hidden="true"
                      >
                        ▲
                      </span>
                    )}
                    <span>{getForestStageSummaryAr(forestMission)}</span>
                  </span>
                );
              })() : mapId === 'forest' && gate && !gate.unlocked ? (
                <span className="flex items-center gap-1 rounded border border-amber-400/70 bg-amber-950/85 px-1.5 py-0.5 text-[11px] font-bold text-amber-100">
                  <KeyRound className="h-3 w-3" />
                  <span>
                    افتحوا البوابة ({gate.parts.filter((p) => p.collected).length}/{gate.parts.length})
                  </span>
                </span>
              ) : null}
              {exitUnlocked && (
                <span className="rounded border border-emerald-400/60 bg-emerald-950/80 px-1.5 py-0.5 text-[11px] font-bold text-emerald-200">
                  باب الخروج مفتوح
                </span>
              )}
              {activeMode === 'hide_seek' && hideSeekPhase && (
                <span className="rounded border border-purple-400/55 bg-purple-950/75 px-1.5 py-0.5 text-[11px] font-bold text-purple-100">
                  {seekerId === selfId ? 'أنت الباحث' : hideSeekPhase === 'hiding' ? 'استخبى!' : 'خليك مستخبي'}
                </span>
              )}
              {blackout && (
                <span className="rounded border border-red-500/70 bg-red-950/80 px-1.5 py-0.5 text-[11px] font-bold text-red-100">
                  قطع نور
                </span>
              )}
              {selfPlayer?.caught && (
                <span className="rounded border border-red-400/70 bg-red-950/90 px-2 py-0.5 text-[11px] font-bold text-red-100">
                  تم الإمساك بك · مشاهدة
                </span>
              )}
              <span className="text-stone-500" aria-hidden="true">·</span>
              <span className="font-mono-code text-xs tracking-wider text-stone-300" dir="ltr">
                {roomCode}
              </span>
              <span className="text-stone-500" aria-hidden="true">·</span>
              <span className="font-mono-code text-xs text-stone-300 tabular-nums">
                {players.length}/{MAX_PLAYERS}
              </span>
              <span className="hidden text-stone-500 sm:inline" aria-hidden="true">·</span>
              <span className="hidden font-mono-code text-xs text-stone-300 tabular-nums sm:inline" dir="ltr">
                {hud.fps} FPS
              </span>
              {pingMs !== null && (
                <>
                  <span className="text-stone-500" aria-hidden="true">·</span>
                  <span className="font-mono-code text-xs text-stone-300 tabular-nums" dir="ltr">
                    {pingMs} ms
                  </span>
                </>
              )}
              {Object.entries(peerVoiceStates).map(([pid, vState]) => {
                const peerName = players.find((p) => p.id === pid)?.name || 'لاعب';
                return (
                  <span
                    key={pid}
                    className={`font-mono-code text-[11px] whitespace-nowrap ${
                      vState === 'connected'
                        ? 'text-emerald-400'
                        : vState === 'failed'
                          ? 'text-red-400'
                          : 'text-amber-300'
                    }`}
                    dir="ltr"
                  >
                    · {peerName}: {vState}
                  </span>
                );
              })}
            </div>

            <div className="pointer-events-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={handleToggleMic}
                className={`touch-btn relative flex h-10 min-w-10 items-center justify-center gap-1.5 overflow-hidden border px-2.5 text-xs transition-colors sm:h-9 ${
                  micOn
                    ? 'border-sky-400/60 bg-sky-950/75 text-sky-100'
                    : 'border-stone-700/70 bg-[#0b0c0e]/80 text-stone-300 hover:border-sky-500/50'
                }`}
                title="تشغيل/كتم المايك للشات الصوتي مع الصحاب"
              >
                {micOn && (
                  <span
                    className="pointer-events-none absolute inset-y-0 right-0 bg-sky-400/25 transition-transform duration-75"
                    style={{
                      width: '100%',
                      transformOrigin: 'right center',
                      transform: `scaleX(${micLevel})`,
                    }}
                  />
                )}
                {micOn ? <Mic className="relative h-4 w-4 sm:h-3.5 sm:w-3.5" /> : <MicOff className="relative h-4 w-4 sm:h-3.5 sm:w-3.5" />}
                <span className="relative hidden sm:inline whitespace-nowrap">مايك</span>
              </button>

              <button
                type="button"
                onClick={handleToggleDeafen}
                className={`touch-btn flex h-10 min-w-10 items-center justify-center gap-1.5 border px-2.5 text-xs transition-colors sm:h-9 ${
                  deafened
                    ? 'border-red-500/65 bg-red-950/75 text-red-100'
                    : 'border-stone-700/70 bg-[#0b0c0e]/80 text-stone-300 hover:border-amber-500/55'
                }`}
                title={deafened ? 'شغّل سماع صوت الصحاب' : 'اكتم صوت الصحاب بس'}
              >
                {deafened ? <HeadphoneOff className="h-4 w-4 sm:h-3.5 sm:w-3.5" /> : <Headphones className="h-4 w-4 sm:h-3.5 sm:w-3.5" />}
                <span className="hidden sm:inline whitespace-nowrap">سماعة</span>
              </button>

              <button
                type="button"
                onClick={handleToggleSongMute}
                className={`touch-btn flex h-10 min-w-10 items-center justify-center gap-1.5 border px-2.5 text-xs transition-colors sm:h-9 ${
                  songMuted
                    ? 'border-stone-700/70 bg-[#0b0c0e]/80 text-stone-500 hover:border-stone-500'
                    : songPlaying
                      ? 'border-amber-400/70 bg-amber-950/75 text-amber-100'
                      : 'border-stone-700/70 bg-[#0b0c0e]/80 text-stone-300 hover:border-amber-500/55'
                }`}
                title={songMuted ? 'شغّل الأغنية' : 'كتم الأغنية'}
              >
                {songMuted ? (
                  <VolumeX className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                ) : (
                  <Music className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                )}
              </button>

              {getModeDefinition(activeMode).blindVisionEnabled && (
                <button
                  type="button"
                  onClick={handleToggleBlindPreview}
                  className={`touch-btn flex h-10 min-w-10 items-center justify-center gap-1.5 border px-2.5 text-xs transition-colors sm:h-9 ${
                    blindVisionPreview
                      ? 'border-red-500/65 bg-red-950/80 text-red-100'
                      : 'border-stone-700/70 bg-[#0b0c0e]/80 text-stone-300 hover:border-red-500/50'
                  }`}
                  title="معاينة شاشة الوحش الأعمى وموجات الصوت"
                >
                  {blindVisionPreview ? <EyeOff className="h-4 w-4 sm:h-3.5 sm:w-3.5" /> : <Eye className="h-4 w-4 sm:h-3.5 sm:w-3.5" />}
                  <span className="hidden sm:inline whitespace-nowrap">رؤية أعمى</span>
                </button>
              )}

              {!isTouchDevice && toolsEnabled && (
                <button
                  type="button"
                  onClick={() => inputBridgeRef.current.triggerToolUse()}
                  className="flex h-9 items-center gap-1.5 border border-amber-500/50 bg-[#14110b]/85 px-2.5 text-xs text-amber-100 hover:bg-amber-950/80"
                  title={`${selfToolMeta.nameAr} (F)`}
                >
                  <span>{selfToolMeta.emoji}</span>
                  <span className="font-mono-code tabular-nums">{selfPlayer?.toolCharges ?? 0}</span>
                </button>
              )}

              {(hud.cigarettePuffs ?? 0) > 0 && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => inputBridgeRef.current.triggerCigarettePuff()}
                    className="touch-btn flex h-10 items-center gap-1.5 border border-orange-500/60 bg-[#1a110b]/90 px-2.5 text-xs font-semibold text-orange-100 hover:bg-orange-950/85 sm:h-9"
                    title="اشرب نفس (V)"
                  >
                    <span className="h-2 w-2 rounded-full bg-orange-400" aria-hidden="true" />
                    <span className="whitespace-nowrap">اشرب نفس</span>
                    <span className="font-mono-code text-[11px] tabular-nums text-orange-300">
                      {hud.cigarettePuffs}/5
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => inputBridgeRef.current.triggerCigaretteDrop()}
                    className="touch-btn flex h-10 w-8 items-center justify-center border border-stone-700/70 bg-[#0b0c0e]/85 text-xs text-stone-300 hover:border-red-500/60 hover:text-red-200 sm:h-9"
                    title="ارمي السيجارة (X)"
                  >
                    ×
                  </button>
                </div>
              )}

              {!isTouchDevice && (
                <button
                  type="button"
                  onClick={() => inputBridgeRef.current.triggerBanana()}
                  className="flex h-9 items-center gap-1 border border-yellow-600/45 bg-[#16140b]/85 px-2 text-sm hover:border-yellow-400/70"
                  title="ارمي قشرة موز (G)"
                >
                  <span>🍌</span>
                </button>
              )}

              {!isTouchDevice && (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setEmoteTrayOpen((v) => !v)}
                    className="flex h-9 items-center border border-stone-700/70 bg-[#0b0c0e]/80 px-2 text-xs text-stone-300 hover:border-sky-500/50"
                    title="إيموشنات (1-4)"
                  >
                    <Smile className="h-3.5 w-3.5" />
                  </button>
                  {emoteTrayOpen && (
                    <div className="absolute top-11 left-0 z-30 flex gap-1 border border-stone-700 bg-[#0e0f13]/95 p-1 shadow-xl">
                      {EMOTE_LIST.map((em) => (
                        <button
                          key={em.id}
                          type="button"
                          onClick={() => {
                            inputBridgeRef.current.triggerEmote(em.id);
                            setEmoteTrayOpen(false);
                          }}
                          className="flex h-8 w-8 items-center justify-center text-base hover:bg-stone-800"
                          title={em.labelAr}
                        >
                          {em.emoji}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {!isTouchDevice && (
                <button
                  type="button"
                  onClick={() => inputBridgeRef.current.toggleFlashlight()}
                  className={`flex h-9 items-center gap-2 border px-2.5 text-xs transition-colors ${
                    hud.flashlightOn
                      ? hud.battery < 20
                        ? 'border-red-500/70 bg-red-950/75 text-red-100'
                        : 'border-amber-500/50 bg-amber-950/75 text-amber-100'
                      : 'border-stone-700/70 bg-[#0b0c0e]/80 text-stone-300'
                  }`}
                  title={`تشغيل/إطفاء الكشاف (${toolsEnabled ? 'Q' : 'F'})`}
                >
                  {hud.flashlightOn ? (
                    <Flashlight className="h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <FlashlightOff className="h-3.5 w-3.5 shrink-0" />
                  )}
                  <span className="h-1.5 w-10 overflow-hidden bg-stone-800" dir="ltr">
                    <span
                      className={`block h-full transition-all duration-150 ${
                        hud.battery < 20
                          ? 'bg-red-500'
                          : hud.battery < 40
                            ? 'bg-amber-400'
                            : 'bg-emerald-400'
                      }`}
                      style={{ width: `${hud.battery}%` }}
                    />
                  </span>
                  <span className="font-mono-code text-[11px] tabular-nums" dir="ltr">
                    {hud.battery}%
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={handleToggleFullscreen}
                className={`touch-btn flex h-10 min-w-10 items-center justify-center border px-2.5 text-xs transition-colors sm:h-9 ${
                  isFullscreen
                    ? 'border-amber-500/50 bg-amber-950/70 text-amber-100'
                    : 'border-stone-700/70 bg-[#0b0c0e]/80 text-stone-300 hover:border-amber-500/60'
                }`}
                title={isFullscreen ? 'إنهاء ملء الشاشة' : 'ملء الشاشة وقفل بالعرض'}
              >
                {isFullscreen ? <Minimize2 className="h-4 w-4 sm:h-3.5 sm:w-3.5" /> : <Maximize2 className="h-4 w-4 sm:h-3.5 sm:w-3.5" />}
              </button>

              <button
                type="button"
                onClick={() => setShowMobileControls((v) => !v)}
                className={`touch-btn flex h-10 min-w-10 items-center justify-center border px-2.5 text-xs transition-colors sm:h-9 ${
                  showMobileControls
                    ? 'border-amber-500/50 bg-amber-950/70 text-amber-100'
                    : 'border-stone-700/70 bg-[#0b0c0e]/80 text-stone-300'
                }`}
                title="إظهار/إخفاء جويستيك الموبايل"
              >
                <Smartphone className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
              </button>

              <button
                type="button"
                onClick={handleLeaveRoom}
                className="touch-btn flex h-10 min-w-10 items-center justify-center gap-1.5 border border-stone-700/70 bg-[#0b0c0e]/80 px-2.5 text-xs text-stone-300 transition-colors hover:border-red-500/60 hover:text-red-200 sm:h-9"
                title="خروج من الأوضة"
              >
                <LogOut className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                <span className="hidden sm:inline whitespace-nowrap">خروج</span>
              </button>
            </div>
          </header>

          {/* Subtle non-blocking rotate-to-landscape hint on portrait mobile phones */}
          {isTouchDevice && isPortrait && !dismissRotateHint && (
            <div className="fixed inset-x-4 top-16 z-30 flex items-center justify-between gap-2 border border-amber-500/55 bg-[#161108]/92 px-3 py-2 text-xs text-amber-100 shadow-lg">
              <span>لأفضل تحكم، لف الموبايل بالعرض</span>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={handleToggleFullscreen}
                  className="touch-btn bg-amber-700 px-2.5 py-1 text-[11px] font-bold text-stone-50"
                >
                  ملء الشاشة
                </button>
                <button
                  type="button"
                  onClick={() => setDismissRotateHint(true)}
                  className="touch-btn px-1.5 py-1 text-stone-400 hover:text-stone-200"
                  aria-label="إخفاء"
                >
                  ✕
                </button>
              </div>
            </div>
          )}

          {/* Subtle center reticle dot */}
          <div className="pointer-events-none fixed left-1/2 top-1/2 z-20 -translate-x-1/2 -translate-y-1/2">
            <div className="h-1.5 w-1.5 rounded-full bg-stone-100/55 ring-1 ring-black/60" />
          </div>

          {/* Interact prompt near doors / wardrobes (hidden when MobileControls already shows right-thumb Interact button) */}
          {hud.prompt && !showMobileControls && (
            <button
              type="button"
              onClick={() => inputBridgeRef.current.triggerInteract()}
              className="fixed bottom-16 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2.5 border border-amber-500/55 bg-[#120f0b]/88 px-4 py-2 text-sm text-amber-50 transition-transform active:scale-95"
            >
              <span className="font-mono-code border border-amber-400/50 px-1.5 py-0.5 text-xs text-amber-200">
                E
              </span>
              <span className="whitespace-nowrap">{hud.prompt.label}</span>
            </button>
          )}

          {/* Desktop subtle controls bar */}
          {!showMobileControls && (
            <div className="pointer-events-none fixed bottom-4 left-1/2 z-20 hidden -translate-x-1/2 items-center gap-2 text-xs text-stone-400/90 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)] sm:flex">
              <span>WASD حركة</span>
              <span aria-hidden="true">·</span>
              <span>Shift جري</span>
              <span aria-hidden="true">·</span>
              <span>E تفاعل</span>
              <span aria-hidden="true">·</span>
              <span>{toolsEnabled ? 'F أداة · Q كشاف' : 'F كشاف'}</span>
              <span aria-hidden="true">·</span>
              <span>G موز</span>
              <span aria-hidden="true">·</span>
              <span>1-4 إيموشن</span>
            </div>
          )}

          {/* Mobile virtual joystick & touch-look */}
          {showMobileControls && (
            <MobileControls
              inputBridgeRef={inputBridgeRef}
              flashlightOn={hud.flashlightOn}
              battery={hud.battery}
              prompt={hud.prompt}
              toolsEnabled={toolsEnabled}
              toolEmoji={selfToolMeta.emoji}
              toolCharges={selfPlayer?.toolCharges ?? 0}
            />
          )}

          {/* Story Note reader modal */}
          {openNote && (
            <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 px-4">
              <div className="w-full max-w-md border border-amber-700/50 bg-[#17130e] p-6 shadow-2xl">
                <div className="mb-3 flex items-center justify-between border-b border-amber-900/50 pb-2">
                  <h3 className="font-display text-lg font-bold text-amber-100">{openNote.titleAr}</h3>
                  <button
                    type="button"
                    onClick={() => setOpenNote(null)}
                    className="p-1 text-stone-400 hover:text-stone-100"
                    aria-label="إغلاق"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
                <p className="whitespace-pre-line text-sm leading-relaxed text-amber-50/90">
                  {openNote.bodyAr}
                </p>
                <button
                  type="button"
                  onClick={() => setOpenNote(null)}
                  className="mt-5 w-full bg-amber-700 py-2 text-xs font-bold text-stone-50 hover:bg-amber-600"
                >
                  إغلاق الورقة
                </button>
              </div>
            </div>
          )}

          {/* Interactive Puzzle modal */}
          {activePuzzle && (
            <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 px-4">
              <div className="w-full max-w-md border border-sky-700/50 bg-[#0d1117] p-6 shadow-2xl">
                <div className="mb-3 flex items-center justify-between border-b border-stone-800 pb-2">
                  <h3 className="font-display text-lg font-bold text-sky-100">
                    {activePuzzle.titleAr}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setOpenPuzzleId(null)}
                    className="p-1 text-stone-400 hover:text-stone-100"
                    aria-label="إغلاق"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
                <p className="text-sm text-stone-200">{activePuzzle.promptAr}</p>
                <p className="mt-2 border border-stone-800 bg-black/40 p-2.5 text-xs text-amber-200">
                  {activePuzzle.clueDisplay || activePuzzle.hintAr}
                </p>

                {activePuzzle.kind === 'dual_button' || activePuzzle.kind === 'books' || activePuzzle.kind === 'map_pieces' ? (
                  <div className="mt-4 space-y-2 text-xs text-stone-300">
                    <p>
                      التقدم: <span className="font-mono-code font-bold text-amber-300">{activePuzzle.progress} / {activePuzzle.total}</span>
                    </p>
                    {activePuzzle.secondaryPoints?.map((pt) => (
                      <div key={pt.id} className="flex items-center justify-between border border-stone-800 bg-[#12161d] px-3 py-2">
                        <span>{pt.labelAr}</span>
                        <span className={pt.active ? 'text-emerald-400' : 'text-stone-500'}>
                          {pt.active ? '✓' : 'لسه'}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : activePuzzle.options && activePuzzle.options.length > 0 ? (
                  <div className="mt-4 space-y-3">
                    {activePuzzle.kind === 'sequence' || activePuzzle.kind === 'rhythm' ? (
                      <>
                        <div className="flex flex-wrap gap-2">
                          {activePuzzle.options.map((opt, idx) => (
                            <button
                              key={opt}
                              type="button"
                              onClick={() => {
                                if (activePuzzle.id === 'pz-house-piano') {
                                  soundEngine.playPianoNote(idx);
                                }
                                setPuzzleSeqInput((prev) => [...prev, opt]);
                              }}
                              className="flex-1 border border-stone-600 bg-[#151a24] px-3 py-2.5 text-sm font-bold text-stone-100 hover:border-sky-400"
                            >
                              {opt}
                            </button>
                          ))}
                        </div>
                        <div className="flex items-center justify-between bg-black/40 px-3 py-2 text-xs text-amber-200">
                          <span>الاختيار: {puzzleSeqInput.join(' - ') || '—'}</span>
                          <button
                            type="button"
                            onClick={() => setPuzzleSeqInput([])}
                            className="text-stone-400 hover:text-stone-100"
                          >
                            مسح
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            socketRef.current?.send({
                              type: 'puzzle:submit',
                              puzzleId: activePuzzle.id,
                              answer: puzzleSeqInput.join(','),
                            })
                          }
                          className="w-full bg-sky-700 py-2.5 text-xs font-bold text-white hover:bg-sky-600"
                        >
                          تأكيد الترتيب
                        </button>
                      </>
                    ) : (
                      <div className="grid grid-cols-2 gap-2">
                        {activePuzzle.options.map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            onClick={() =>
                              socketRef.current?.send({
                                type: 'puzzle:submit',
                                puzzleId: activePuzzle.id,
                                answer: opt,
                              })
                            }
                            className="border border-stone-600 bg-[#151a24] px-3 py-2.5 text-xs font-medium text-stone-100 hover:border-sky-400 hover:bg-sky-950/60"
                          >
                            {opt}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <form
                    className="mt-4 flex gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      socketRef.current?.send({
                        type: 'puzzle:submit',
                        puzzleId: activePuzzle.id,
                        answer: puzzleInput.trim(),
                      });
                    }}
                  >
                    <input
                      type="text"
                      value={puzzleInput}
                      onChange={(e) => setPuzzleInput(e.target.value)}
                      placeholder={activePuzzle.kind === 'clock' ? 'مثال: 03:15' : 'اكتب الكود...'}
                      dir="ltr"
                      className="font-mono-code flex-1 border border-stone-700 bg-[#141820] px-3 py-2 text-center text-sm text-stone-100 outline-none focus:border-sky-400"
                    />
                    <button
                      type="submit"
                      className="bg-sky-700 px-4 py-2 text-xs font-bold text-white hover:bg-sky-600"
                    >
                      تأكيد
                    </button>
                  </form>
                )}
              </div>
            </div>
          )}

          {forestBanner && (
            <div className="pointer-events-none fixed left-1/2 top-20 z-40 w-[92%] max-w-lg -translate-x-1/2 border-2 border-amber-500/80 bg-[#120d08]/95 px-5 py-3 text-center shadow-2xl">
              <div className="text-base font-extrabold tracking-wide text-amber-200 sm:text-lg">
                {forestBanner}
              </div>
            </div>
          )}

          {graveNoteModalOpen && forestMission && (
            <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4">
              <div className="w-full max-w-sm border border-amber-500/60 bg-[#18130e] p-5 text-center shadow-2xl">
                <div className="mb-2 text-xs font-bold text-amber-400">ورقة عند المقابر</div>
                <div className="mb-3 text-sm text-stone-300">المفتاح مدفون تحت قبر:</div>
                <div className="mb-5 border border-amber-500/40 bg-black/40 py-3 text-2xl font-extrabold text-amber-200">
                  {forestMission.missingGraveNameAr}
                </div>
                <button
                  type="button"
                  onClick={() => setGraveNoteModalOpen(false)}
                  className="w-full border border-amber-500/70 bg-amber-900/60 py-2.5 text-sm font-bold text-amber-100"
                >
                  حفظت الاسم
                </button>
              </div>
            </div>
          )}

          {portraitsModalOpen && forestMission && (
            <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-4">
              <div className="w-full max-w-md border border-amber-500/60 bg-[#151210] p-5 shadow-2xl">
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-sm font-extrabold text-amber-200">رتّب صور العيلة من الأقدم للأحدث</span>
                  <button
                    type="button"
                    onClick={() => setPortraitsModalOpen(false)}
                    className="p-1 text-stone-400 hover:text-stone-100"
                    aria-label="إغلاق"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="mb-4 grid grid-cols-1 gap-2.5">
                  {[FOREST_PORTRAIT_CARDS[2], FOREST_PORTRAIT_CARDS[0], FOREST_PORTRAIT_CARDS[1]].map((card) => {
                    const pos = portraitPickOrder.indexOf(card.index);
                    return (
                      <button
                        key={card.index}
                        type="button"
                        onClick={() => {
                          if (pos !== -1) return;
                          const next = [...portraitPickOrder, card.index];
                          setPortraitPickOrder(next);
                          if (next.length === 3) {
                            socketRef.current?.send({ type: 'forest:solvePortraits', order: next });
                            window.setTimeout(() => setPortraitPickOrder([]), 350);
                          }
                        }}
                        className={`flex items-center justify-between border px-3 py-2.5 text-right transition-colors ${
                          pos !== -1
                            ? 'border-amber-400 bg-amber-900/50 text-amber-100'
                            : 'border-stone-700 bg-black/45 text-stone-200 hover:border-amber-600/70'
                        }`}
                      >
                        <div>
                          <div className="text-sm font-bold">{card.titleAr}</div>
                          <div className="text-[11px] text-stone-400">{card.hintAr}</div>
                        </div>
                        <span className="font-mono-code text-xs text-amber-300">
                          {pos !== -1 ? `#${pos + 1}` : card.yearLabel}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center justify-between gap-2 text-xs text-stone-400">
                  <span>التلميح: الأقدم 1932 ثم 1964 ثم 1991</span>
                  <button
                    type="button"
                    onClick={() => setPortraitPickOrder([])}
                    className="border border-stone-600 px-3 py-1 text-stone-200"
                  >
                    إعادة
                  </button>
                </div>
              </div>
            </div>
          )}

          {safeModalOpen && forestMission && (
            <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-4">
              <div className="w-full max-w-xs border border-stone-600 bg-[#141518] p-5 text-center shadow-2xl">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-sm font-extrabold text-amber-200">خزنة البيت الصغير</span>
                  <button
                    type="button"
                    onClick={() => setSafeModalOpen(false)}
                    className="p-1 text-stone-400 hover:text-stone-100"
                    aria-label="إغلاق"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="mb-3 font-mono-code border border-amber-500/40 bg-black/60 py-2.5 text-2xl tracking-[0.35em] text-amber-300" dir="ltr">
                  {safeCodeInput.padEnd(4, '•')}
                </div>
                {forestMission.portraitsSolved && (
                  <div className="mb-2 text-xs font-bold text-emerald-300">
                    الكود: <span className="font-mono-code">{forestMission.safeCode}</span>
                  </div>
                )}
                <div className="mb-3 grid grid-cols-3 gap-1.5" dir="ltr">
                  {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '✓'].map((k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => {
                        if (k === 'C') {
                          setSafeCodeInput('');
                        } else if (k === '✓') {
                          if (safeCodeInput.length === 4) {
                            socketRef.current?.send({ type: 'forest:openSafe', code: safeCodeInput });
                          }
                        } else if (safeCodeInput.length < 4) {
                          setSafeCodeInput((prev) => prev + k);
                        }
                      }}
                      className={`border py-2.5 text-sm font-bold ${
                        k === '✓'
                          ? 'border-emerald-500/70 bg-emerald-900/60 text-emerald-100'
                          : k === 'C'
                            ? 'border-red-500/60 bg-red-950/60 text-red-100'
                            : 'border-stone-700 bg-black/50 text-stone-100'
                      }`}
                    >
                      {k}
                    </button>
                  ))}
                </div>
                <div className="text-[11px] text-stone-400">
                  الكود مكتوب على الحيطة وجاهز لصحابك من الشباك!
                </div>
              </div>
            </div>
          )}

          {exitCodeNote && (
            <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-4">
              <div className="w-full max-w-sm border border-amber-500/70 bg-[#1a140d] p-5 text-center shadow-2xl">
                <div className="mb-2 text-xs font-bold text-amber-400">{exitCodeNote.titleAr}</div>
                <div className="mb-3 text-sm text-stone-300">كود لوحة أرقام باب الخروج:</div>
                <div
                  className="font-mono-code mb-5 border border-amber-500/50 bg-black/55 py-3 text-3xl font-extrabold tracking-[0.4em] text-amber-200"
                  dir="ltr"
                >
                  {exitCodeNote.code}
                </div>
                <button
                  type="button"
                  onClick={() => setExitCodeNote(null)}
                  className="w-full border border-amber-500/70 bg-amber-900/60 py-2.5 text-sm font-bold text-amber-100 hover:bg-amber-800/70"
                >
                  حفظت الكود
                </button>
              </div>
            </div>
          )}

          {exitDoorModalOpen && houseEscape && (
            <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-4">
              <div className="w-full max-w-md border border-stone-600 bg-[#141312] p-5 shadow-2xl">
                <div className="mb-3 flex items-center justify-between">
                  <div>
                    <div className="text-base font-extrabold text-amber-200">
                      أقفال باب الخروج ({getHouseEscapeUnlockedCount(houseEscape)}/5)
                    </div>
                    <div className="text-[11px] text-stone-400">
                      أي ترتيب ينفع — كل حاجة تتفك هتطلع صوت عالي للوحش!
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setExitDoorModalOpen(false)}
                    className="p-1 text-stone-400 hover:text-stone-100"
                    aria-label="إغلاق"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="mb-3 flex flex-col gap-2">
                  {HOUSE_ESCAPE_LOCK_ORDER.map((lockId) => {
                    const meta = HOUSE_ESCAPE_LOCK_META[lockId];
                    const done = isHouseEscapeLockDone(houseEscape, lockId);
                    const hasTool =
                      !meta.requiredItemId || hasHouseEscapeItem(houseEscape, meta.requiredItemId);
                    return (
                      <div
                        key={lockId}
                        className={`flex flex-col gap-2 border px-3 py-2.5 ${
                          done
                            ? 'border-emerald-600/60 bg-emerald-950/35'
                            : 'border-stone-700 bg-black/45'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span
                              className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                                done ? 'bg-emerald-400' : 'bg-red-500'
                              }`}
                            />
                            <span className="text-sm font-bold text-stone-100">{meta.labelAr}</span>
                          </div>
                          {done ? (
                            <span className="text-[11px] font-bold text-emerald-300">تم ✓</span>
                          ) : lockId !== 'keypad' ? (
                            <button
                              type="button"
                              disabled={!hasTool}
                              onClick={() => handleHouseEscapeUnlockLock(lockId)}
                              className={`border px-2.5 py-1 text-xs font-bold ${
                                hasTool
                                  ? 'border-amber-500/70 bg-amber-900/60 text-amber-100 hover:bg-amber-800/70'
                                  : 'cursor-not-allowed border-stone-700 bg-stone-900/60 text-stone-500'
                              }`}
                            >
                              {hasTool ? 'فكّها دلوقتي' : `محتاج ${meta.requiredLabelAr}`}
                            </button>
                          ) : null}
                        </div>

                        {lockId === 'keypad' && !done && (
                          <div className="flex items-center gap-2" dir="ltr">
                            <input
                              type="text"
                              inputMode="numeric"
                              maxLength={4}
                              value={exitKeypadInput}
                              onChange={(e) =>
                                setExitKeypadInput(e.target.value.replace(/[^0-9]/g, '').slice(0, 4))
                              }
                              placeholder="----"
                              className="font-mono-code w-28 border border-stone-700 bg-[#1a1c22] px-2.5 py-1.5 text-center text-sm tracking-[0.28em] text-amber-200 outline-none focus:border-amber-500"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                handleHouseEscapeUnlockLock('keypad', exitKeypadInput);
                              }}
                              className="border border-amber-500/70 bg-amber-900/60 px-3 py-1.5 text-xs font-bold text-amber-100 hover:bg-amber-800/70"
                            >
                              تأكيد الكود
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {isHouseEscapeComplete(houseEscape) ? (
                  <button
                    type="button"
                    onClick={() => {
                      setExitDoorModalOpen(false);
                      handleEscapeExit();
                    }}
                    className="w-full border border-emerald-500/80 bg-emerald-800/80 py-2.5 text-sm font-extrabold text-white hover:bg-emerald-700"
                  >
                    اهرب من البيت دلوقتي!
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      const missing = getHouseEscapeMissingLabels(houseEscape);
                      showToast(`الباب لسه مقفول! ناقص: ${missing.join(' · ')}`, 4500);
                      handleEscapeExit();
                    }}
                    className="w-full border border-red-600/60 bg-red-950/50 py-2 text-xs font-bold text-red-200 hover:bg-red-900/60"
                  >
                    حاول تفتح الباب (يشوفلك ناقص إيه)
                  </button>
                )}
              </div>
            </div>
          )}

          {connStatus !== 'connected' && (
            <div className="pointer-events-none fixed left-1/2 top-16 z-30 -translate-x-1/2 border border-amber-600/70 bg-[#1a1308]/92 px-4 py-2 text-xs text-amber-200">
              انقطع الاتصال — جاري الرجوع لنفس الأوضة...
            </div>
          )}

          {toastMsg && (
            <div className="pointer-events-none fixed left-1/2 top-24 z-30 -translate-x-1/2 border border-amber-600/60 bg-[#14100a]/90 px-4 py-2 text-xs text-amber-200">
              {toastMsg}
            </div>
          )}

          {errorMsg && (
            <div className="pointer-events-none fixed left-1/2 top-36 z-30 -translate-x-1/2 border border-red-800/70 bg-red-950/85 px-4 py-2 text-xs text-red-100">
              {errorMsg}
            </div>
          )}
        </>
      )}

      {/* END OF ROUND SCREEN (funny awards + replay canvas) */}
      {screen === 'ended' && endSummary && (
        <EndRoundModal
          summary={endSummary}
          isHost={isHost}
          onRestart={handleRestartRound}
          onLeave={handleLeaveRoom}
        />
      )}
      {/* TOOLS & KEYS 3D SHOWCASE */}
      {toolsCatalogOpen && (
        <ToolsCatalogModal onClose={() => setToolsCatalogOpen(false)} />
      )}
    </div>
  );
}
