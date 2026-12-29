import { useEffect, useRef, useState } from 'react';
import { Play, RotateCcw, Trophy } from 'lucide-react';
import type { EndRoundSummary } from '../shared/protocol';

interface EndRoundModalProps {
  summary: EndRoundSummary;
  isHost: boolean;
  onRestart: () => void;
  onLeave: () => void;
}

export function EndRoundModal({ summary, isHost, onRestart, onLeave }: EndRoundModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [playingReplay, setPlayingReplay] = useState(true);
  const [replaySeed, setReplaySeed] = useState(0);

  useEffect(() => {
    if (!playingReplay || !canvasRef.current || summary.replayClip.length === 0) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const frames = summary.replayClip;
    let idx = 0;
    const timer = window.setInterval(() => {
      const f = frames[idx];
      ctx.fillStyle = '#0c0c10';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Subtle floor grid
      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 1;
      for (let gx = 0; gx <= canvas.width; gx += 32) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, canvas.height);
        ctx.stroke();
      }
      for (let gy = 0; gy <= canvas.height; gy += 32) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(canvas.width, gy);
        ctx.stroke();
      }

      // Draw players at scaled coordinates
      const cx = canvas.width / 2;
      const cy = canvas.height / 2;
      const scale = Math.min(canvas.width / 42, canvas.height / 36);
      for (const p of f.players) {
        const px = cx + p.x * scale;
        const py = cy + p.z * scale;
        // Direction tick
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px - Math.sin(p.yaw) * 14, py - Math.cos(p.yaw) * 14);
        ctx.stroke();

        // Character dot
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(px, py, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        // Name tag
        ctx.fillStyle = '#f5f5f4';
        ctx.font = '11px Tajawal, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(p.name, px, py - 12);
      }

      if (f.eventLabel) {
        ctx.fillStyle = 'rgba(245, 158, 11, 0.92)';
        ctx.font = 'bold 13px Tajawal, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(f.eventLabel, cx, canvas.height - 14);
      }

      idx = (idx + 1) % frames.length;
    }, 240);

    return () => window.clearInterval(timer);
  }, [playingReplay, replaySeed, summary.replayClip]);

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 px-4 py-6">
      <div className="max-h-full w-full max-w-2xl overflow-y-auto border border-amber-500/45 bg-[#0e0e12]/95 p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between gap-3 border-b border-stone-800 pb-3">
          <div>
            <h2 className="flex items-center gap-2 text-2xl font-bold text-amber-200">
              <Trophy className="h-6 w-6 text-amber-400" />
              <span>نهاية الجولة</span>
            </h2>
            <p className="mt-1 text-sm text-stone-300">{summary.reasonAr}</p>
          </div>
          <span className="font-mono-code border border-stone-700 bg-stone-900 px-3 py-1 text-xs text-stone-300" dir="ltr">
            {summary.durationSec}s
          </span>
        </div>

        {/* Mini Replay */}
        {summary.replayClip.length > 0 && (
          <div className="mb-5 border border-stone-800 bg-[#09090c] p-3">
            <div className="mb-2 flex items-center justify-between text-xs text-stone-400">
              <span>إعادة آخر لحظة: {summary.replayEventTitleAr}</span>
              <button
                type="button"
                onClick={() => {
                  setReplaySeed((s) => s + 1);
                  setPlayingReplay(true);
                }}
                className="flex items-center gap-1 border border-stone-700 px-2 py-1 text-stone-200 hover:border-amber-500"
              >
                <Play className="h-3 w-3" />
                <span>إعادة</span>
              </button>
            </div>
            <canvas
              ref={canvasRef}
              width={560}
              height={210}
              className="h-44 w-full border border-stone-800/80 bg-[#0c0c10]"
            />
          </div>
        )}

        {/* Funny Awards */}
        <div className="mb-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {summary.awards.map((a) => (
            <div
              key={a.playerId}
              className="border border-stone-800 bg-[#15151b] p-3"
            >
              <div className="flex items-center gap-2">
                <span className="inline-block h-3 w-3 shrink-0" style={{ backgroundColor: a.color }} />
                <span className="font-bold text-stone-100">{a.name}</span>
              </div>
              <div className="mt-1 text-sm font-bold text-amber-300">{a.titleAr}</div>
              <div className="text-xs text-stone-400">{a.subtitleAr}</div>
            </div>
          ))}
        </div>

        <div className="flex items-center gap-3">
          {isHost ? (
            <button
              type="button"
              onClick={onRestart}
              className="flex flex-1 items-center justify-center gap-2 bg-amber-700 py-3 text-sm font-bold text-stone-50 hover:bg-amber-600"
            >
              <RotateCcw className="h-4 w-4" />
              <span>جولة جديدة</span>
            </button>
          ) : (
            <div className="flex-1 border border-stone-700 bg-stone-900/60 py-3 text-center text-xs text-stone-300">
              في انتظار صاحب الأوضة يبدأ جولة جديدة...
            </div>
          )}
          <button
            type="button"
            onClick={onLeave}
            className="border border-stone-700 px-5 py-3 text-sm text-stone-300 hover:border-stone-500 hover:text-stone-100"
          >
            خروج
          </button>
        </div>
      </div>
    </div>
  );
}
