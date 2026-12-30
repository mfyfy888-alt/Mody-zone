import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { X } from 'lucide-react';
import {
  GAME_TOOLS_CATALOG,
  buildToolPreviewGroup,
  type GameToolCatalogItem,
} from '../game/itemModels3d';

interface ToolsCatalogModalProps {
  onClose: () => void;
}

const PREVIEW_W = 240;
const PREVIEW_H = 160;

/**
 * Full-screen Tools & Keys showcase opened from the home screen button "الأدوات".
 * Uses ONE shared offscreen WebGLRenderer + IntersectionObserver so ONLY cards
 * currently visible in the scroll viewport are rendered (safe for mobile GPUs).
 */
export function ToolsCatalogModal({ onClose }: ToolsCatalogModalProps) {
  const scrollRootRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const canvasRefs = useRef<Record<string, HTMLCanvasElement | null>>({});

  useEffect(() => {
    const visibleIds = new Set<GameToolCatalogItem['id']>();

    // Single shared WebGL context for all cards (prevents mobile WebGL context loss!)
    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'low-power',
        preserveDrawingBuffer: true,
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.setSize(PREVIEW_W, PREVIEW_H, false);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.2;
    } catch {
      renderer = null;
    }

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, PREVIEW_W / PREVIEW_H, 0.1, 20);
    camera.position.set(0, 0.42, 2.55);
    camera.lookAt(0, 0, 0);

    // Clean 3-point studio lighting
    const ambient = new THREE.AmbientLight(0xd9e0ec, 0.85);
    const keyLight = new THREE.DirectionalLight(0xfff1d6, 1.75);
    keyLight.position.set(2.4, 3.2, 2.8);
    const rimLight = new THREE.DirectionalLight(0x9ec5f0, 0.85);
    rimLight.position.set(-2.6, 1.2, -2.0);
    scene.add(ambient, keyLight, rimLight);

    // Lazy-built scene cache ONLY for cards that actually entered view
    const builtModels = new Map<
      GameToolCatalogItem['id'],
      { group: THREE.Group; dispose: () => void }
    >();

    const ensureModel = (id: GameToolCatalogItem['id']) => {
      let entry = builtModels.get(id);
      if (!entry) {
        entry = buildToolPreviewGroup(id);
        builtModels.set(id, entry);
      }
      return entry;
    };

    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const id = (e.target as HTMLElement).dataset.toolId as GameToolCatalogItem['id'] | undefined;
          if (!id) continue;
          if (e.isIntersecting) {
            visibleIds.add(id);
          } else {
            visibleIds.delete(id);
          }
        }
      },
      {
        root: scrollRootRef.current,
        threshold: 0.08,
      },
    );

    for (const item of GAME_TOOLS_CATALOG) {
      const el = cardRefs.current[item.id];
      if (el) observer.observe(el);
    }

    let rafId = 0;
    let lastTime = performance.now();
    let spinAngle = 0;

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      spinAngle += dt * 0.65;

      if (!renderer || visibleIds.size === 0) return;

      for (const id of visibleIds) {
        const dstCanvas = canvasRefs.current[id];
        if (!dstCanvas) continue;
        const ctx = dstCanvas.getContext('2d');
        if (!ctx) continue;

        const model = ensureModel(id);
        const prevY = model.group.position.y;
        const prevRotY = model.group.rotation.y;

        model.group.position.y = Math.sin(spinAngle * 1.4) * 0.05;
        model.group.rotation.y = spinAngle;
        scene.add(model.group);
        renderer.clear();
        renderer.render(scene, camera);
        scene.remove(model.group);

        model.group.position.y = prevY;
        model.group.rotation.y = prevRotY;

        ctx.clearRect(0, 0, dstCanvas.width, dstCanvas.height);
        ctx.drawImage(renderer.domElement, 0, 0, dstCanvas.width, dstCanvas.height);
      }
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
      for (const m of builtModels.values()) {
        m.dispose();
      }
      builtModels.clear();
      if (renderer) {
        renderer.dispose();
        renderer.forceContextLoss?.();
      }
    };
  }, []);

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-[#0b0b0e]/96 text-stone-100">
      <div className="flex shrink-0 items-center justify-between border-b border-stone-800 bg-[#101014] px-4 py-3 sm:px-6">
        <div>
          <h2 className="text-lg font-extrabold text-amber-200">الأدوات والمفاتيح</h2>
          <p className="text-[11px] text-stone-400">
            كل الأدوات والمفاتيح الموجودة فعلاً في اللعبة بموديلها الـ 3D
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="flex h-9 w-9 items-center justify-center border border-stone-700 bg-[#18181d] text-stone-200 transition-colors hover:border-amber-500/70 hover:text-amber-100"
          aria-label="إغلاق"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div
        ref={scrollRootRef}
        className="touch-scroll flex-1 overflow-y-auto px-4 py-5 sm:px-6"
      >
        <div className="mx-auto grid max-w-4xl grid-cols-1 gap-3.5 sm:grid-cols-2 md:grid-cols-3">
          {GAME_TOOLS_CATALOG.map((item) => (
            <div
              key={item.id}
              data-tool-id={item.id}
              ref={(el) => {
                cardRefs.current[item.id] = el;
              }}
              className="flex flex-col overflow-hidden border border-stone-800 bg-[#141419] shadow-lg"
            >
              <div className="relative flex h-36 items-center justify-center bg-gradient-to-b from-[#1e1e26] to-[#111115]">
                <canvas
                  ref={(el) => {
                    canvasRefs.current[item.id] = el;
                  }}
                  width={PREVIEW_W}
                  height={PREVIEW_H}
                  className="h-full w-full object-contain"
                />
              </div>
              <div className="flex flex-1 flex-col gap-1.5 p-3">
                <div className="text-sm font-extrabold text-amber-100">{item.nameAr}</div>
                <p className="flex-1 text-xs leading-relaxed text-stone-300">{item.usageAr}</p>
                <div className="mt-1 border-t border-stone-800/80 pt-1.5 text-[11px] font-medium text-amber-400/90">
                  المكان: {item.mapsAr}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
