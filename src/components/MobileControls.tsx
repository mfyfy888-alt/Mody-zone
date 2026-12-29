import { useRef, useState } from 'react';
import { Flashlight, FlashlightOff, Hand } from 'lucide-react';
import type { InputBridge, InteractionPrompt } from '../game/HorrorViewport';

interface MobileControlsProps {
  inputBridgeRef: React.MutableRefObject<InputBridge>;
  flashlightOn: boolean;
  battery: number;
  prompt: InteractionPrompt | null;
}

export function MobileControls({
  inputBridgeRef,
  flashlightOn,
  battery,
  prompt,
}: MobileControlsProps) {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const joyPointerId = useRef<number | null>(null);
  const lookPointerId = useRef<number | null>(null);
  const lastLook = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const [knob, setKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const MAX_R = 42;

  const updateJoystick = (clientX: number, clientY: number) => {
    const el = baseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > MAX_R) {
      dx = (dx / dist) * MAX_R;
      dy = (dy / dist) * MAX_R;
    }
    setKnob({ x: dx, y: dy });
    // Right = +X, Forward (up on screen) = +Y
    inputBridgeRef.current.joyX = dx / MAX_R;
    inputBridgeRef.current.joyY = -dy / MAX_R;
  };

  const resetJoystick = () => {
    joyPointerId.current = null;
    setKnob({ x: 0, y: 0 });
    inputBridgeRef.current.joyX = 0;
    inputBridgeRef.current.joyY = 0;
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-20" dir="ltr">
      {/* Right half touch-look area */}
      <div
        className="pointer-events-auto absolute inset-y-16 right-0 left-1/2"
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

      {/* Left thumb virtual joystick */}
      <div
        ref={baseRef}
        className="pointer-events-auto absolute bottom-6 left-6 flex h-28 w-28 items-center justify-center rounded-full border border-stone-500/35 bg-[#0b0c0e]/70"
        onPointerDown={(e) => {
          if (joyPointerId.current !== null) return;
          joyPointerId.current = e.pointerId;
          (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
          updateJoystick(e.clientX, e.clientY);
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
      >
        <div
          className="h-12 w-12 rounded-full border border-amber-400/50 bg-stone-300/20 transition-transform duration-75"
          style={{
            transform: `translate3d(${knob.x}px, ${knob.y}px, 0)`,
          }}
        />
      </div>

      {/* Right bottom thumb action buttons */}
      <div className="pointer-events-auto absolute bottom-6 right-6 flex items-end gap-2.5">
        {prompt && (
          <button
            type="button"
            onClick={() => inputBridgeRef.current.triggerInteract()}
            className="flex h-13 min-w-13 items-center justify-center gap-1.5 rounded-full border border-amber-500/60 bg-[#17120c]/90 px-3.5 text-xs font-medium text-amber-100 active:scale-95"
            aria-label={prompt.label}
          >
            <Hand className="h-4 w-4" />
            <span className="whitespace-nowrap">{prompt.kind === 'wardrobe-exit' ? 'خروج' : 'تفاعل'}</span>
          </button>
        )}

        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            inputBridgeRef.current.triggerJump();
          }}
          className="flex h-13 w-13 items-center justify-center rounded-full border border-stone-500/45 bg-[#0b0c0e]/80 text-xs font-medium text-stone-200 active:scale-95 active:border-amber-400/70"
          aria-label="نط"
        >
          نط
        </button>

        <button
          type="button"
          onClick={() => inputBridgeRef.current.toggleFlashlight()}
          className={`flex h-13 w-13 flex-col items-center justify-center gap-0.5 rounded-full border transition-colors active:scale-95 ${
            flashlightOn
              ? battery < 20
                ? 'border-red-400/75 bg-red-950/75 text-red-100'
                : 'border-amber-400/60 bg-amber-900/65 text-amber-100'
              : 'border-stone-500/40 bg-[#0b0c0e]/80 text-stone-300'
          }`}
          aria-label="تبديل الكشاف"
        >
          {flashlightOn ? <Flashlight className="h-4 w-4" /> : <FlashlightOff className="h-4 w-4" />}
          <span
            className={`font-mono-code text-[9px] leading-none tabular-nums ${
              battery < 20 ? 'text-red-300' : battery < 40 ? 'text-amber-300' : 'text-stone-300'
            }`}
            dir="ltr"
          >
            {battery}%
          </span>
        </button>
      </div>
    </div>
  );
}
