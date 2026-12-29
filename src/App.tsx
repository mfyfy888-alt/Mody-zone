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
  LogOut,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Music,
  Smartphone,
  VolumeX,
} from 'lucide-react';
import { MobileControls } from './components/MobileControls';
import { ModyZoneLogo } from './components/ModyZoneLogo';
import {
  HorrorViewport,
  type HudTelemetry,
  type InputBridge,
  type WorldSyncState,
} from './game/HorrorViewport';
import { GameSocket, type ConnectionState } from './game/network';
import { soundEngine } from './game/soundEngine';
import { VoiceChatManager, type VoicePeerState } from './game/voiceChat';
import { DOORS, WARDROBES } from './shared/houseMap';
import {
  MODE_SELECTION_OPTIONS,
  getModeDefinition,
  type GameModeId,
  type GameModeSelection,
} from './shared/modes';
import { MAX_PLAYERS, type PlayerSnapshot, type RoomSnapshot, type ServerMessage } from './shared/protocol';

type ScreenMode = 'home' | 'lobby' | 'exploring';

const DEFAULT_HUD: HudTelemetry = {
  roomName: 'البهو الرئيسي',
  flashlightOn: true,
  battery: 100,
  hiding: false,
  pointerLocked: false,
  prompt: null,
  fps: 60,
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
  const [copied, setCopied] = useState(false);

  const [selfId, setSelfId] = useState<string | null>(null);
  const [roomCode, setRoomCode] = useState('');
  const [hostId, setHostId] = useState('');
  const [players, setPlayers] = useState<PlayerSnapshot[]>([]);
  const [hud, setHud] = useState<HudTelemetry>(DEFAULT_HUD);
  const [pingMs, setPingMs] = useState<number | null>(null);

  const [modeSelection, setModeSelection] = useState<GameModeSelection>('classic');
  const [activeMode, setActiveMode] = useState<GameModeId>('classic');
  const [blindVisionPreview, setBlindVisionPreview] = useState(false);
  const [micOn, setMicOn] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [deafened, setDeafened] = useState(false);
  const [peerVoiceStates, setPeerVoiceStates] = useState<Record<string, VoicePeerState>>({});
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const [isTouchDevice, setIsTouchDevice] = useState(false);
  const [showMobileControls, setShowMobileControls] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isPortrait, setIsPortrait] = useState(false);
  const [dismissRotateHint, setDismissRotateHint] = useState(false);
  const [songMuted, setSongMuted] = useState(false);
  const [songPlaying, setSongPlaying] = useState(false);

  const toastTimerRef = useRef<number | null>(null);
  const rejoiningRef = useRef(false);
  const songAudioRef = useRef<HTMLAudioElement | null>(null);
  const songMutedRef = useRef(false);
  const pendingSongRef = useRef<{ startedAt: number; url: string } | null>(null);

  const socketRef = useRef<GameSocket | null>(null);
  const voiceRef = useRef<VoiceChatManager | null>(null);
  const syncRef = useRef<WorldSyncState>({
    phase: 'home',
    activeMode: 'classic',
    blindVisionPreview: false,
    selfId: null,
    players: [],
    doors: {},
    wardrobesOccupied: {},
    latestServerSelf: null,
    latestServerSelfVersion: 0,
    snapshotBuffer: [],
    serverTimeOffset: 0,
    pendingSoundWaves: [],
  });

  const inputBridgeRef = useRef<InputBridge>({
    joyX: 0,
    joyY: 0,
    sprint: false,
    triggerJump: noop,
    addLookDelta: noop,
    toggleFlashlight: noop,
    triggerInteract: noop,
    requestLock: noop,
  });

  useEffect(() => {
    const coarse =
      typeof window !== 'undefined' &&
      (window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0);
    setIsTouchDevice(coarse);
    if (coarse) setShowMobileControls(true);

    const playSyncedSong = (startedAt: number, url: string) => {
      const audio = songAudioRef.current;
      if (!audio) return;
      const estServerNow =
        syncRef.current.serverTimeOffset !== 0
          ? performance.now() + syncRef.current.serverTimeOffset
          : Date.now();
      const offsetSec = Math.max(0, (estServerNow - startedAt) / 1000);
      if (offsetSec >= 19.6) {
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
            pendingSongRef.current = { startedAt, url };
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
        playSyncedSong(pending.startedAt, pending.url);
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
    };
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
    syncRef.current.phase = snapshot.phase;
    syncRef.current.activeMode = snapshot.activeMode;
    syncRef.current.players = snapshot.players;
    syncRef.current.doors = { ...snapshot.doors };
    syncRef.current.wardrobesOccupied = { ...snapshot.wardrobesOccupied };
    syncRef.current.snapshotBuffer = [];
    syncRef.current.pendingSoundWaves = [];
    const activeId = nextSelfId ?? syncRef.current.selfId;
    if (activeId) {
      const me = snapshot.players.find((p) => p.id === activeId) ?? null;
      syncRef.current.latestServerSelf = me;
      syncRef.current.latestServerSelfVersion += 1;
    }

    setModeSelection(snapshot.modeSelection);
    setActiveMode(snapshot.activeMode);
    if (!getModeDefinition(snapshot.activeMode).blindVisionEnabled) {
      setBlindVisionPreview(false);
      syncRef.current.blindVisionPreview = false;
    }
    setRoomCode(snapshot.code);
    setHostId(snapshot.hostId);
    setPlayers(snapshot.players);
    setScreen(snapshot.phase);
  }, []);

  useEffect(() => {
    const handleMessage = (msg: ServerMessage) => {
      switch (msg.type) {
        case 'error':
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
          setErrorMsg(null);
          const myPlayer = msg.snapshot.players.find((p) => p.id === msg.selfId);
          if (myPlayer) {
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
          voiceRef.current?.setSelfId(msg.selfId);
          voiceRef.current?.syncPeers(msg.snapshot.players);
          voiceRef.current?.updateProximity(msg.snapshot.players, msg.snapshot.phase === 'lobby');
          applyRoomSnapshot(msg.snapshot, msg.selfId);
          break;
        }

        case 'room:state':
          voiceRef.current?.syncPeers(msg.snapshot.players);
          voiceRef.current?.updateProximity(msg.snapshot.players, msg.snapshot.phase === 'lobby');
          applyRoomSnapshot(msg.snapshot);
          break;

        case 'room:modeUpdated':
          setModeSelection(msg.modeSelection);
          setActiveMode(msg.activeMode);
          syncRef.current.activeMode = msg.activeMode;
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
          const estServerNow =
            syncRef.current.serverTimeOffset !== 0
              ? performance.now() + syncRef.current.serverTimeOffset
              : Date.now();
          const offsetSec = Math.max(0, (estServerNow - msg.startedAt) / 1000);
          if (offsetSec >= 19.6) break;
          pendingSongRef.current = { startedAt: msg.startedAt, url: msg.url };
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
          if (audio.readyState >= 1) {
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
          syncRef.current.doors[msg.doorId] = msg.open;
          const door = DOORS.find((d) => d.id === msg.doorId);
          if (door) {
            soundEngine.playDoor(door.x, 1.2, door.z, msg.open);
          }
          break;
        }

        case 'wardrobe:updated': {
          if (msg.playerId) {
            syncRef.current.wardrobesOccupied[msg.wardrobeId] = msg.playerId;
          } else {
            delete syncRef.current.wardrobesOccupied[msg.wardrobeId];
          }
          const wardrobe = WARDROBES.find((w) => w.id === msg.wardrobeId);
          if (wardrobe) {
            soundEngine.playWardrobe(wardrobe.x, 1.1, wardrobe.z, Boolean(msg.playerId));
          }
          break;
        }

        case 'player:joined': {
          const exists = syncRef.current.players.some((p) => p.id === msg.player.id);
          if (!exists) {
            syncRef.current.players = [...syncRef.current.players, msg.player];
            setPlayers(syncRef.current.players);
            voiceRef.current?.syncPeers(syncRef.current.players);
          }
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

    const socket = new GameSocket(handleMessage, (status) => {
      setConnStatus(status);
      if (status === 'disconnected' && socket.getActiveSession()?.code) {
        rejoiningRef.current = true;
      }
      if (status === 'connected') {
        socket.send({ type: 'net:ping', sentAt: performance.now() });
      }
    });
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
  }, [applyRoomSnapshot]);

  const persistName = (raw: string): string => {
    const name = raw.trim() || 'لاعب';
    try {
      localStorage.setItem('monster_dark_name', name);
    } catch {
      // ignore storage errors
    }
    return name;
  };

  const handleCreateRoom = () => {
    void soundEngine.unlock();
    setErrorMsg(null);
    const name = persistName(playerName);
    if (!playerName.trim()) setPlayerName(name);
    void socketRef.current?.createRoom(name);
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
    const name = persistName(playerName);
    if (!playerName.trim()) setPlayerName(name);
    void socketRef.current?.joinRoom(code, name);
  };

  const handleStartExplore = () => {
    void soundEngine.unlock();
    voiceRef.current?.unlockPlayback();
    socketRef.current?.send({ type: 'room:start' });
    if (!isTouchDevice) {
      inputBridgeRef.current.requestLock();
    }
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
      activeMode: 'classic',
      blindVisionPreview: false,
      selfId: null,
      players: [],
      doors: {},
      wardrobesOccupied: {},
      latestServerSelf: null,
      latestServerSelfVersion: 0,
      snapshotBuffer: [],
      serverTimeOffset: 0,
      pendingSoundWaves: [],
    };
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

  const handleInteractWardrobe = useCallback((wardrobeId: string) => {
    socketRef.current?.send({ type: 'wardrobe:toggle', wardrobeId });
  }, []);

  const isHost = Boolean(selfId && selfId === hostId);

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
          if (offsetSec < 19.6) {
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
        onInteractWardrobe={handleInteractWardrobe}
        onHudChange={setHud}
        onContextError={setErrorMsg}
      />

      {/* Atmospheric vignette */}
      <div className="vignette-overlay pointer-events-none fixed inset-0 z-10" />

      {/* Slatted wardrobe peek frame when hiding inside a wardrobe */}
      {screen === 'exploring' && hud.hiding && (
        <div className="wardrobe-slats pointer-events-none fixed inset-0 z-10" />
      )}

      {/* HOME SCREEN */}
      {screen === 'home' && (
        <div className="fixed inset-0 z-20 flex flex-col items-center justify-center bg-black/45 px-4">
          <div className="w-full max-w-md border border-stone-700/60 bg-[#0d0d10]/88 p-7 shadow-2xl">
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

              <button
                type="button"
                disabled={connStatus !== 'connected'}
                onClick={handleCreateRoom}
                className="w-full bg-amber-700 py-3 text-sm font-bold text-stone-50 transition-colors hover:bg-amber-600 disabled:cursor-not-allowed disabled:opacity-50"
              >
                إنشاء أوضة جديدة
              </button>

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
                  disabled={connStatus !== 'connected'}
                  className="shrink-0 border border-stone-600 bg-stone-800 px-5 py-2.5 text-sm font-medium text-stone-100 transition-colors hover:bg-stone-700 disabled:opacity-50 whitespace-nowrap"
                >
                  دخول
                </button>
              </form>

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
        <div className="fixed inset-0 z-20 flex flex-col items-center justify-center bg-black/50 px-4">
          <div className="w-full max-w-md border border-stone-700/60 bg-[#0d0d10]/90 p-7 shadow-2xl">
            <div className="mb-5 flex items-center justify-between gap-4 border-b border-stone-800 pb-4">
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

            <ul className="mb-5 space-y-2.5">
              {players.map((p) => {
                const vState = p.id !== selfId ? peerVoiceStates[p.id] : undefined;
                return (
                  <li
                    key={p.id}
                    className="flex items-center justify-between gap-2 border-b border-stone-800/70 pb-2 text-sm"
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className="inline-block h-3 w-3 shrink-0"
                        style={{ backgroundColor: p.color }}
                      />
                      <span className="font-medium text-stone-100">{p.name}</span>
                      {p.id === selfId && (
                        <span className="text-xs text-stone-500">(أنت)</span>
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

            {/* Game Mode Selector */}
            <div className="mb-5 border-t border-stone-800/80 pt-4">
              <div className="mb-2 flex items-center justify-between text-xs text-stone-400">
                <span>مود اللعب</span>
                {!isHost && <span>يختاره صاحب الأوضة</span>}
              </div>
              <div className="grid grid-cols-3 gap-1.5 bg-[#141418] p-1">
                {MODE_SELECTION_OPTIONS.map((opt) => {
                  const selected = modeSelection === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={!isHost}
                      onClick={() => handleSelectMode(opt.id)}
                      className={`px-2 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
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
              <p className="mt-2 text-xs leading-relaxed text-stone-400">
                {MODE_SELECTION_OPTIONS.find((m) => m.id === modeSelection)?.descAr}
              </p>
            </div>

            {/* Friends-only voice chat controls in Lobby */}
            <div className="mb-4 flex items-center gap-2">
              <button
                type="button"
                onClick={handleToggleMic}
                className={`relative flex flex-1 items-center justify-center gap-2 overflow-hidden border py-2.5 text-xs font-medium transition-colors ${
                  micOn
                    ? 'border-sky-400/65 bg-sky-950/75 text-sky-100'
                    : 'border-stone-700/80 bg-[#141418] text-stone-200 hover:border-sky-500/55'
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
                {micOn ? <Mic className="relative h-4 w-4" /> : <MicOff className="relative h-4 w-4" />}
                <span className="relative whitespace-nowrap">
                  {micOn ? 'المايك شغال' : 'المايك مقفول'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleToggleDeafen}
                className={`flex flex-1 items-center justify-center gap-2 border py-2.5 text-xs font-medium transition-colors ${
                  deafened
                    ? 'border-red-500/65 bg-red-950/75 text-red-100'
                    : 'border-stone-700/80 bg-[#141418] text-stone-200 hover:border-amber-500/55'
                }`}
              >
                {deafened ? <HeadphoneOff className="h-4 w-4" /> : <Headphones className="h-4 w-4" />}
                <span className="whitespace-nowrap">
                  {deafened ? 'السماعة مقفولة' : 'السماعة شغالة'}
                </span>
              </button>
            </div>

            <div className="flex items-center gap-3">
              {isHost ? (
                <button
                  type="button"
                  onClick={handleStartExplore}
                  className="flex flex-1 items-center justify-center gap-2 bg-amber-700 py-3 text-sm font-bold text-stone-50 transition-colors hover:bg-amber-600"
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
                className="flex items-center justify-center gap-1.5 border border-stone-700 px-4 py-3 text-sm text-stone-300 transition-colors hover:border-stone-500 hover:text-stone-100 whitespace-nowrap"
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
                  title="تشغيل/إطفاء الكشاف (F)"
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
              <span>Space نط</span>
              <span aria-hidden="true">·</span>
              <span>E تفاعل</span>
              <span aria-hidden="true">·</span>
              <span>F كشاف</span>
            </div>
          )}

          {/* Mobile virtual joystick & touch-look */}
          {showMobileControls && (
            <MobileControls
              inputBridgeRef={inputBridgeRef}
              flashlightOn={hud.flashlightOn}
              battery={hud.battery}
              prompt={hud.prompt}
            />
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
    </div>
  );
}
