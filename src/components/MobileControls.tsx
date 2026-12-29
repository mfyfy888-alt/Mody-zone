import { useEffect, useRef, useState } from 'react';
import { ArrowUp, Flashlight, FlashlightOff, Footprints, Hand, Smile } from 'lucide-react';
import type { InputBridge, InteractionPrompt } from '../game/HorrorViewport';
import { EMOTE_LIST, type EmoteId } from '../shared/protocol';

interface MobileControlsProps {
  inputBridgeRef: React.MutableRefObject<InputBridge>;
  flashlightOn: boolean;
  battery: number;
  prompt: InteractionPrompt | null;
  toolsEnabled?: boolean;
  toolEmoji?: string;
  toolCharges?: number;
}

const MAX_R = 46;
const DEAD_ZONE = 0.08;

export function MobileControls({
  inputBridgeRef,
  flashlightOn,
  battery,
  prompt,
  toolsEnabled = false,
  toolEmoji = '⏰',
  toolCharges = 0,
}: MobileControlsProps) {
  const joyPointerId = useRef<number | null>(null);
  const joyOriginRef = useRef<{ x: number; y: number } | null>(null);
  const lookPointerId = useRef<number | null>(null);
  const lastLook = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const [draggingJoy, setDraggingJoy] = useState(false);
  const [joyOrigin, setJoyOrigin] = useState<{ x: number; y: number } | null>(null);
  const [knob, setKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [sprintLocked, setSprintLocked] = useState(false);
  const [emoteOpen, setEmoteOpen] = useState(false);

  // Never leave player stuck moving/sprinting if controls unmount
  useEffect(() => {
    const bridge = inputBridgeRef.current;
    return () => {
      bridge.joyX = 0;
      bridge.joyY = 0;
      bridge.sprint = false;
    };
  }, [inputBridgeRef]);

  const updateJoystick = (clientX: number, clientY: number) => {
    const origin = joyOriginRef.current;
    if (!origin) return;
    let dx = clientX - origin.x;
    let dy = clientY - origin.y;
    const dist = Math.hypot(dx, dy);
    if (dist > MAX_R) {
      dx = (dx / dist) * MAX_R;
      dy = (dy / dist) * MAX_R;
    }
    setKnob({ x: dx, y: dy });

    const rawX = dx / MAX_R;
    const rawY = -dy / MAX_R;
    const mag = Math.hypot(rawX, rawY);
    if (mag < DEAD_ZONE) {
      inputBridgeRef.current.joyX = 0;
      inputBridgeRef.current.joyY = 0;
      return;
    }
    // Smooth radial dead-zone remap so tiny thumb pushes move gently with zero jump
    const remapped = Math.min(1, (mag - DEAD_ZONE) / (1 - DEAD_ZONE));
    inputBridgeRef.current.joyX = (rawX / mag) * remapped;
    inputBridgeRef.current.joyY = (rawY / mag) * remapped;
  };

  const resetJoystick = () => {
    joyPointerId.current = null;
    joyOriginRef.current = null;
    setDraggingJoy(false);
    setJoyOrigin(null);
    setKnob({ x: 0, y: 0 });
    inputBridgeRef.current.joyX = 0;
    inputBridgeRef.current.joyY = 0;
  };

  const toggleSprint = () => {
    setSprintLocked((prev) => {
      const next = !prev;
      inputBridgeRef.current.sprint = next;
      return next;
    });
  };

  const knobDist = Math.hypot(knob.x, knob.y);
  const joyActive = knobDist > 4;

  return (
    <div className="pointer-events-none fixed inset-0 z-20 select-none touch-none" dir="ltr">
      {/* Right half touch-look area (generous full height below top HUD bar) */}
      <div
        className="pointer-events-auto absolute top-14 right-0 bottom-0 left-[44%] touch-none"
        onPointerDown={(e) => {
          if (lookPointerId.current !== null) return;
          lookPointerId.current = e.pointerId;
          lastLook.current = { x: e.clientX, y: e.clientY };
          (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (e.pointerId !== lookPointerId.current) return;
          const dx = e.clientX - lastLook.current.x;
          const dy = e.clientY - lastLook.current.y;
          lastLook.current = { x: e.clientX, y: e.clientY };
          inputBridgeRef.current.addLookDelta(dx, dy);
        }}
        onPointerUp={(e) => {
          if (e.pointerId === lookPointerId.current) {
            lookPointerId.current = null;
          }
        }}
        onPointerCancel={(e) => {
          if (e.pointerId === lookPointerId.current) {
            lookPointerId.current = null;
          }
        }}
      />

      {/* Left dynamic touch zone — spawns joystick right under your thumb! */}
      <div
        className="pointer-events-auto absolute top-14 bottom-0 left-0 right-[56%] touch-none"
        onPointerDown={(e) => {
          if (joyPointerId.current !== null) return;
          joyPointerId.current = e.pointerId;
          const origin = { x: e.clientX, y: e.clientY };
          joyOriginRef.current = origin;
          setJoyOrigin(origin);
          setDraggingJoy(true);
          setKnob({ x: 0, y: 0 });
          (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (e.pointerId !== joyPointerId.current) return;
          updateJoystick(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          if (e.pointerId === joyPointerId.current) resetJoystick();
        }}
        onPointerCancel={(e) => {
          if (e.pointerId === joyPointerId.current) resetJoystick();
        }}
      />

      {/* Idle anchor joystick guide (subtle, safe-area aware) */}
      {!joyOrigin && (
        <div
          className="pointer-events-none absolute flex h-32 w-32 items-center justify-center rounded-full border border-stone-400/25 bg-[#0b0c0e]/38"
          style={{
            left: 'max(1.5rem, env(safe-area-inset-left))',
            bottom: 'max(1.5rem, env(safe-area-inset-bottom))',
          }}
        >
          <div className="h-20 w-20 rounded-full border border-dashed border-stone-500/20" />
          <div className="absolute h-12 w-12 rounded-full border border-amber-400/35 bg-stone-200/12" />
        </div>
      )}

      {/* Active floating joystick centered right where the thumb landed (zero CSS lag!) */}
      {joyOrigin && (
        <div
          className={`pointer-events-none fixed flex h-32 w-32 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border transition-colors ${
            sprintLocked && joyActive
              ? 'border-amber-400/60 bg-[#171108]/58'
              : 'border-stone-400/45 bg-[#0b0c0e]/52'
          }`}
          style={{
            left: `${joyOrigin.x}px`,
            top: `${joyOrigin.y}px`,
          }}
        >
          <div className="h-20 w-20 rounded-full border border-stone-400/20" />
          <div
            className={`absolute h-13 w-13 rounded-full border ${
              sprintLocked && joyActive
                ? 'border-amber-300/80 bg-amber-300/28 shadow-[0_0_16px_rgba(245,158,11,0.35)]'
                : 'border-amber-400/65 bg-stone-100/24'
            } ${draggingJoy ? '' : 'transition-transform duration-100'}`}
            style={{
              transform: `translate3d(${knob.x}px, ${knob.y}px, 0)`,
            }}
          />
        </div>
      )}

      {/* Right-thumb ergonomic action cluster (safe-area aware) */}
      <div
        className="pointer-events-auto absolute flex flex-col items-end gap-3"
        style={{
          right: 'max(1.25rem, env(safe-area-inset-right))',
          bottom: 'max(1.25rem, env(safe-area-inset-bottom))',
        }}
      >
        {/* Quick emote tray */}
        {emoteOpen && (
          <div className="flex items-center gap-1.5 rounded-full border border-stone-600/60 bg-[#0b0c0e]/92 px-2 py-1.5 shadow-lg">
            {EMOTE_LIST.map((em) => (
              <button
                key={em.id}
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  inputBridgeRef.current.triggerEmote(em.id as EmoteId);
                  setEmoteOpen(false);
                }}
                className="touch-btn flex h-10 w-10 items-center justify-center rounded-full bg-stone-800/80 text-lg active:scale-90"
                aria-label={em.labelAr}
              >
                {em.emoji}
              </button>
            ))}
          </div>
        )}

        {/* Contextual Interact button directly above primary Jump thumb spot */}
        {prompt && (
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              inputBridgeRef.current.triggerInteract();
            }}
            className="touch-btn flex h-13 min-w-16 items-center justify-center gap-2 rounded-full border border-amber-400/75 bg-[#1b130a]/92 px-4 text-sm font-bold text-amber-50 shadow-lg active:scale-95"
            aria-label={prompt.label}
          >
            <Hand className="h-4 w-4 shrink-0" />
            <span className="whitespace-nowrap">
              {prompt.kind === 'wardrobe-exit' ? 'خروج' : 'تفاعل'}
            </span>
          </button>
        )}

        {/* Utility row: Tool, Banana, Emote */}
        <div className="flex items-center gap-2">
          {toolsEnabled && (
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                inputBridgeRef.current.triggerToolUse();
              }}
              className={`touch-btn flex h-11 items-center justify-center gap-1 rounded-full border px-3 text-xs font-bold shadow-lg active:scale-95 ${
                toolCharges > 0
                  ? 'border-amber-400/65 bg-[#1a140b]/88 text-amber-100'
                  : 'border-stone-700/60 bg-[#0b0c0e]/75 text-stone-500'
              }`}
              aria-label="استخدم الأداة"
            >
              <span>{toolEmoji}</span>
              <span className="font-mono-code tabular-nums">{toolCharges}</span>
            </button>
          )}
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              inputBridgeRef.current.triggerBanana();
            }}
            className="touch-btn flex h-11 w-11 items-center justify-center rounded-full border border-yellow-500/50 bg-[#1a170a]/86 text-base shadow-lg active:scale-95"
            aria-label="ارمي قشرة موز"
          >
            🍌
          </button>
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setEmoteOpen((v) => !v);
            }}
            className={`touch-btn flex h-11 w-11 items-center justify-center rounded-full border shadow-lg active:scale-95 ${
              emoteOpen
                ? 'border-sky-400/75 bg-sky-950/85 text-sky-100'
                : 'border-stone-500/45 bg-[#0b0c0e]/82 text-stone-200'
            }`}
            aria-label="إيموشن"
          >
            <Smile className="h-4 w-4" />
          </button>
        </div>

        {/* Secondary row: Flashlight + Sprint toggle */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              inputBridgeRef.current.toggleFlashlight();
            }}
            className={`touch-btn flex h-14 w-14 flex-col items-center justify-center gap-1 rounded-full border shadow-lg active:scale-95 ${
              flashlightOn
                ? battery < 20
                  ? 'border-red-400/80 bg-red-950/80 text-red-100'
                  : 'border-amber-400/70 bg-amber-950/75 text-amber-100'
                : 'border-stone-500/45 bg-[#0b0c0e]/82 text-stone-300'
            }`}
            aria-label="تبديل الكشاف"
          >
            {flashlightOn ? <Flashlight className="h-4 w-4" /> : <FlashlightOff className="h-4 w-4" />}
            <span className="h-1 w-7 overflow-hidden rounded-full bg-stone-800/90">
              <span
                className={`block h-full ${
                  battery < 20
                    ? 'bg-red-500'
                    : battery < 40
                      ? 'bg-amber-400'
                      : 'bg-emerald-400'
                }`}
                style={{ width: `${battery}%` }}
              />
            </span>
          </button>

          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              toggleSprint();
            }}
            className={`touch-btn flex h-14 w-14 flex-col items-center justify-center gap-0.5 rounded-full border text-[11px] font-bold shadow-lg active:scale-95 ${
              sprintLocked
                ? 'border-amber-400/85 bg-amber-700/85 text-stone-50 shadow-[0_0_16px_rgba(245,158,11,0.35)]'
                : 'border-stone-500/45 bg-[#0b0c0e]/82 text-stone-200'
            }`}
            aria-label={sprintLocked ? 'مشي هادي' : 'جري'}
            aria-pressed={sprintLocked}
          >
            <Footprints className="h-4 w-4" />
            <span>{sprintLocked ? 'جري' : 'مشي'}</span>
          </button>
        </div>

        {/* Primary big Jump button right under natural resting thumb */}
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            inputBridgeRef.current.triggerJump();
          }}
          className="touch-btn flex h-16 w-16 flex-col items-center justify-center gap-0.5 rounded-full border border-stone-400/60 bg-[#121318]/85 text-xs font-bold text-stone-100 shadow-xl active:scale-92 active:border-amber-400/80 active:bg-amber-950/70"
          aria-label="نط"
        >
          <ArrowUp className="h-5 w-5" />
          <span>نط</span>
        </button>
      </div>
    </div>
  );
}
