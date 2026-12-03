'use client';
/**
 * Original educational artwork for Wasl: a small library of vector study objects
 * (books, pencils, atoms, rulers…) and a FloatingScene that arranges them per role.
 * Decorative only: every scene is aria-hidden, CSS-animated (so the global
 * reduced-motion rule freezes it), paused while the tab is hidden or the scene is
 * off-screen, and pointer parallax is skipped when the user prefers reduced motion.
 */
import { useEffect, useRef } from 'react';
import type { CSSProperties, ReactNode, RefObject } from 'react';

export type ArtKind =
  | 'book' | 'pencil' | 'atom' | 'ruler' | 'star' | 'bulb' | 'cap' | 'globe' | 'flask'
  | 'plane' | 'block' | 'glyph' | 'chart' | 'school' | 'heart' | 'squiggle' | 'dot' | 'triangle' | 'compass' | 'clock';

const glyphFont = '"Wasl Arabic", "Segoe UI", Tahoma, sans-serif';

/** A single study object drawn on a 64×64 grid. Colours come from CSS (--art-*). */
export function ArtObject({ kind, text }: { kind: ArtKind; text?: string }) {
  switch (kind) {
    case 'book':
      return <g>
        <path className="ea-p" d="M4 19 32 23 60 19v34l-28 4-28-4z" />
        <path className="ea-w" d="M7 15c9-2 18-1 25 5v33c-7-5-16-6-25-4z" />
        <path className="ea-w" d="M57 15c-9-2-18-1-25 5v33c7-5 16-6 25-4z" />
        <path className="ea-ln" d="M12 25c6-1 11 0 15 2M12 32c6-1 11 0 15 2M12 39c6-1 11 0 15 2M37 27c4-2 9-3 15-2M37 34c4-2 9-3 15-2" />
      </g>;
    case 'pencil':
      return <g transform="rotate(-38 32 32)">
        <rect className="ea-t" x="13" y="25" width="31" height="14" rx="2" />
        <path className="ea-ln-soft" d="M14 32h29" />
        <rect className="ea-s" x="43" y="25" width="7" height="14" rx="1.5" />
        <rect className="ea-p" x="50" y="25" width="8" height="14" rx="3" />
        <path className="ea-w" d="M13 25 2 32l11 7z" />
        <path className="ea-ink" d="M6 29.4 2 32l4 2.6z" />
      </g>;
    case 'atom':
      return <g>
        <ellipse className="ea-orbit" cx="32" cy="32" rx="27" ry="10" />
        <ellipse className="ea-orbit" cx="32" cy="32" rx="27" ry="10" transform="rotate(60 32 32)" />
        <ellipse className="ea-orbit" cx="32" cy="32" rx="27" ry="10" transform="rotate(-60 32 32)" />
        <circle className="ea-t" cx="32" cy="32" r="6" />
        <circle className="ea-s" cx="59" cy="32" r="3" />
      </g>;
    case 'ruler':
      return <g transform="rotate(-18 32 32)">
        <rect className="ea-t" x="3" y="23" width="58" height="18" rx="3" />
        <path className="ea-ln" d="M10 23v7M16 23v4M22 23v7M28 23v4M34 23v7M40 23v4M46 23v7M52 23v4" />
      </g>;
    case 'star':
      return <path className="ea-t" d="m32 5 8 16.3 18 2.6-13 12.7 3 17.9-16-8.5-16 8.5 3-17.9-13-12.7 18-2.6z" />;
    case 'bulb':
      return <g>
        <path className="ea-t" d="M32 5a18 18 0 0 0-10.5 32.6c2 1.6 3.5 4.1 3.5 7.4h14c0-3.3 1.5-5.8 3.5-7.4A18 18 0 0 0 32 5z" />
        <path className="ea-ln" d="m27 29 5 6 5-6M32 35v10" />
        <rect className="ea-s" x="24.5" y="47" width="15" height="5" rx="2" />
        <rect className="ea-s" x="27" y="54" width="10" height="5" rx="2" />
      </g>;
    case 'cap':
      return <g>
        <path className="ea-s" d="M15 29v13c9 7 25 7 34 0V29L32 37z" />
        <path className="ea-p" d="M32 11 61 24 32 37 3 24z" />
        <path className="ea-ln" d="M55 27v14" />
        <circle className="ea-t" cx="55" cy="44" r="3.5" />
      </g>;
    case 'globe':
      return <g>
        <circle className="ea-s" cx="32" cy="28" r="21" />
        <path className="ea-p" d="M17 18c5-4 12-3 13 2s-4 7-1 11-2 9-8 8-9-8-7-13 1-6 3-8zM37 10c5 1 12 6 13 13s-4 6-7 4-2-6-6-8-4-8 0-9z" />
        <path className="ea-ln" d="M32 49v7M22 58h20M12 14a26 26 0 0 0 36 36" />
      </g>;
    case 'flask':
      return <g>
        <path className="ea-w" d="M25 6h14v17l13 24a7 7 0 0 1-6 10H18a7 7 0 0 1-6-10l13-24z" />
        <path className="ea-p" d="M18.5 36h27l6.4 11.6A7 7 0 0 1 46 57H18a7 7 0 0 1-5.9-9.4z" />
        <circle className="ea-w-soft" cx="27" cy="47" r="3" />
        <circle className="ea-w-soft" cx="37" cy="42" r="2" />
        <path className="ea-ln" d="M23 6h18" />
      </g>;
    case 'plane':
      return <g>
        <path className="ea-w" d="M4 31 60 8 47 56 31 41z" />
        <path className="ea-s" d="M31 41 60 8 25 47z" />
        <path className="ea-ln-soft" d="M31 41 60 8" />
      </g>;
    case 'block':
      return <g>
        <rect className="ea-p" x="9" y="9" width="46" height="46" rx="10" />
        <rect className="ea-w-soft" x="14" y="14" width="36" height="36" rx="7" />
        <text x="32" y="43" textAnchor="middle" fontSize="27" fontWeight="800" fontFamily={glyphFont} className="ea-glyph-ink">{text ?? 'أ'}</text>
      </g>;
    case 'glyph':
      return <text x="32" y="46" textAnchor="middle" fontSize="40" fontWeight="800" fontFamily={glyphFont} className="ea-glyph">{text ?? 'π'}</text>;
    case 'chart':
      return <g>
        <rect className="ea-w" x="5" y="8" width="54" height="48" rx="7" />
        <rect className="ea-s" x="14" y="34" width="8" height="14" rx="2" />
        <rect className="ea-p" x="28" y="24" width="8" height="24" rx="2" />
        <rect className="ea-t" x="42" y="16" width="8" height="32" rx="2" />
      </g>;
    case 'school':
      return <g>
        <path className="ea-s" d="M7 57V28l25-16 25 16v29z" />
        <path className="ea-w" d="M26 57V43h12v14z" />
        <rect className="ea-w" x="13" y="32" width="8" height="8" rx="1.5" />
        <rect className="ea-w" x="43" y="32" width="8" height="8" rx="1.5" />
        <path className="ea-ln" d="M32 13V3" />
        <path className="ea-t" d="M32 3h11l-3 3.5 3 3.5H32z" />
      </g>;
    case 'heart':
      return <path className="ea-t" d="M32 55S7 41 7 23.5A12.5 12.5 0 0 1 32 19a12.5 12.5 0 0 1 25 4.5C57 41 32 55 32 55z" />;
    case 'squiggle':
      return <path className="ea-curl" d="M4 40c6-12 12-12 18 0s12 12 18 0 12-12 18 0" />;
    case 'dot':
      return <circle className="ea-t" cx="32" cy="32" r="12" />;
    case 'triangle':
      return <path className="ea-tri" d="M32 9 57 53H7z" />;
    case 'compass':
      return <g>
        <path className="ea-ln-bold" d="M32 12 16 56M32 12l16 44" />
        <circle className="ea-p" cx="32" cy="12" r="6" />
        <path className="ea-curl" d="M14 44c10 8 26 8 36 0" />
      </g>;
    case 'clock':
      return <g>
        <circle className="ea-w" cx="32" cy="32" r="24" />
        <path className="ea-ln" d="M32 18v14l9 6" />
        <circle className="ea-p" cx="32" cy="32" r="3" />
      </g>;
  }
}

type Motion = 'bob' | 'sway' | 'spin' | 'drift';
export type Placement = { k: ArtKind; x: number; y: number; s: number; r?: number; d?: number; m?: Motion; z?: number; text?: string; o?: number };

/** Hand-placed arrangements (x/y are % of the scene box, s is px). */
const scenes = {
  student: [
    { k: 'book', x: 50, y: 48, s: 112, r: -6, d: 5.5, m: 'bob', z: 1 },
    { k: 'pencil', x: 20, y: 22, s: 70, r: 0, d: 4.6, m: 'sway', z: 2.2 },
    { k: 'atom', x: 82, y: 20, s: 64, d: 14, m: 'spin', z: 1.6 },
    { k: 'star', x: 86, y: 70, s: 40, r: 12, d: 3.8, m: 'bob', z: 2.6 },
    { k: 'block', x: 16, y: 74, s: 56, r: -10, d: 5, m: 'sway', z: 1.8, text: 'أ' },
    { k: 'bulb', x: 66, y: 86, s: 46, r: 8, d: 4.2, m: 'bob', z: 2 },
    { k: 'plane', x: 38, y: 10, s: 44, r: 4, d: 7, m: 'drift', z: 3 },
    { k: 'glyph', x: 96, y: 44, s: 34, d: 6, m: 'sway', z: 2.4, text: 'π' },
    { k: 'squiggle', x: 4, y: 46, s: 46, d: 5, m: 'drift', z: 1.2 },
    { k: 'dot', x: 64, y: 8, s: 14, d: 3, m: 'bob', z: 3.2 },
    { k: 'triangle', x: 34, y: 88, s: 26, r: 18, d: 9, m: 'spin', z: 2.8 },
  ],
  parent: [
    { k: 'heart', x: 52, y: 44, s: 92, r: -4, d: 6, m: 'bob', z: 1 },
    { k: 'book', x: 18, y: 66, s: 70, r: 6, d: 6.5, m: 'sway', z: 1.6 },
    { k: 'star', x: 84, y: 22, s: 40, r: 10, d: 5, m: 'bob', z: 2.2 },
    { k: 'cap', x: 82, y: 74, s: 58, r: -8, d: 7, m: 'sway', z: 1.8 },
    { k: 'dot', x: 24, y: 18, s: 14, d: 4, m: 'bob', z: 2.6 },
    { k: 'squiggle', x: 52, y: 92, s: 44, d: 8, m: 'drift', z: 1.4 },
  ],
  teacher: [
    { k: 'glyph', x: 18, y: 26, s: 46, d: 7, m: 'drift', z: 2, text: '√' },
    { k: 'book', x: 52, y: 52, s: 96, r: -5, d: 6.5, m: 'bob', z: 1 },
    { k: 'glyph', x: 84, y: 20, s: 40, d: 8, m: 'sway', z: 2.4, text: 'x²' },
    { k: 'flask', x: 84, y: 74, s: 54, r: 10, d: 6, m: 'sway', z: 1.8 },
    { k: 'ruler', x: 20, y: 76, s: 66, d: 7.5, m: 'bob', z: 1.4 },
    { k: 'glyph', x: 52, y: 8, s: 34, d: 9, m: 'drift', z: 2.8, text: '÷' },
    { k: 'bulb', x: 4, y: 52, s: 36, r: -8, d: 5.5, m: 'bob', z: 2.2 },
  ],
  school: [
    { k: 'school', x: 54, y: 50, s: 100, d: 8, m: 'bob', z: 1 },
    { k: 'cap', x: 18, y: 28, s: 58, r: -8, d: 7, m: 'sway', z: 1.8 },
    { k: 'chart', x: 86, y: 26, s: 50, d: 8, m: 'bob', z: 2 },
    { k: 'book', x: 18, y: 78, s: 54, r: 6, d: 7.5, m: 'sway', z: 1.6 },
    { k: 'globe', x: 86, y: 78, s: 46, d: 9, m: 'bob', z: 2.2 },
  ],
  platform: [
    { k: 'chart', x: 54, y: 50, s: 96, d: 8, m: 'bob', z: 1 },
    { k: 'school', x: 16, y: 30, s: 54, d: 9, m: 'bob', z: 1.8 },
    { k: 'globe', x: 86, y: 24, s: 50, d: 10, m: 'sway', z: 2 },
    { k: 'school', x: 86, y: 78, s: 42, d: 8.5, m: 'bob', z: 2.2 },
    { k: 'clock', x: 18, y: 80, s: 42, d: 9, m: 'sway', z: 1.6 },
  ],
  empty: [
    { k: 'book', x: 50, y: 56, s: 76, r: -6, d: 5, m: 'bob', z: 1 },
    { k: 'star', x: 82, y: 22, s: 26, d: 4, m: 'bob', z: 2 },
    { k: 'pencil', x: 18, y: 26, s: 38, d: 5.5, m: 'sway', z: 2 },
    { k: 'dot', x: 22, y: 82, s: 10, d: 3.5, m: 'bob', z: 2 },
  ],
  /* Satellites around the login connection thread. */
  login: [
    { k: 'plane', x: 6, y: 8, s: 46, r: 6, d: 7, m: 'drift', z: 2 },
    { k: 'atom', x: 94, y: 6, s: 50, d: 16, m: 'spin', z: 1.6 },
    { k: 'glyph', x: 50, y: 50, s: 30, d: 6, m: 'bob', z: 2.6, text: 'أ' },
    { k: 'bulb', x: 2, y: 92, s: 40, r: -10, d: 5, m: 'sway', z: 2.2 },
    { k: 'ruler', x: 96, y: 96, s: 52, d: 6.5, m: 'bob', z: 1.8 },
    { k: 'dot', x: 26, y: 2, s: 12, d: 3.6, m: 'bob', z: 3 },
    { k: 'triangle', x: 76, y: 46, s: 18, r: 12, d: 12, m: 'spin', z: 2.8 },
  ],
  /* Small scenes for page banners (box ≈ 260×120). */
  learn: [
    { k: 'book', x: 50, y: 54, s: 66, r: -6, d: 5, m: 'bob', z: 1 },
    { k: 'bulb', x: 16, y: 34, s: 38, r: -8, d: 4.4, m: 'sway', z: 2 },
    { k: 'star', x: 86, y: 26, s: 26, r: 10, d: 3.8, m: 'bob', z: 2.6 },
    { k: 'dot', x: 82, y: 80, s: 10, d: 3, m: 'bob', z: 3 },
  ],
  tools: [
    { k: 'pencil', x: 30, y: 44, s: 54, d: 4.6, m: 'sway', z: 1.6 },
    { k: 'ruler', x: 70, y: 64, s: 58, d: 5.5, m: 'bob', z: 1 },
    { k: 'plane', x: 86, y: 20, s: 32, d: 6, m: 'drift', z: 2.6 },
  ],
  tasks: [
    { k: 'clock', x: 52, y: 50, s: 60, d: 5, m: 'bob', z: 1 },
    { k: 'star', x: 86, y: 24, s: 26, d: 3.6, m: 'bob', z: 2.4 },
    { k: 'pencil', x: 16, y: 66, s: 40, d: 4.4, m: 'sway', z: 2 },
  ],
  grades: [
    { k: 'star', x: 50, y: 50, s: 62, r: -8, d: 4.2, m: 'bob', z: 1 },
    { k: 'cap', x: 16, y: 32, s: 42, d: 5, m: 'sway', z: 2 },
    { k: 'triangle', x: 86, y: 70, s: 22, d: 10, m: 'spin', z: 2.6 },
    { k: 'dot', x: 84, y: 20, s: 10, d: 3, m: 'bob', z: 3 },
  ],
  news: [
    { k: 'bulb', x: 50, y: 50, s: 58, d: 4.6, m: 'bob', z: 1 },
    { k: 'plane', x: 16, y: 28, s: 38, d: 6, m: 'drift', z: 2.2 },
    { k: 'squiggle', x: 86, y: 74, s: 40, d: 5, m: 'drift', z: 2 },
  ],
  people: [
    { k: 'heart', x: 50, y: 52, s: 54, d: 5, m: 'bob', z: 1 },
    { k: 'cap', x: 16, y: 32, s: 40, r: -8, d: 5.5, m: 'sway', z: 2 },
    { k: 'star', x: 86, y: 28, s: 24, d: 3.8, m: 'bob', z: 2.6 },
  ],
  classes: [
    { k: 'globe', x: 50, y: 52, s: 60, d: 6, m: 'bob', z: 1 },
    { k: 'atom', x: 16, y: 34, s: 42, d: 14, m: 'spin', z: 2 },
    { k: 'block', x: 86, y: 68, s: 36, r: 10, d: 4.6, m: 'sway', z: 2.4, text: 'أ' },
  ],
  /* Full-viewport doodles behind student / parent workspaces (very low contrast). */
  backdrop: [
    { k: 'star', x: 8, y: 14, s: 30, d: 11, m: 'drift', o: .5 },
    { k: 'pencil', x: 92, y: 12, s: 52, d: 14, m: 'sway', o: .45 },
    { k: 'atom', x: 72, y: 46, s: 70, d: 40, m: 'spin', o: .32 },
    { k: 'glyph', x: 30, y: 36, s: 40, d: 16, m: 'drift', text: '+', o: .45 },
    { k: 'book', x: 14, y: 76, s: 64, d: 13, m: 'bob', o: .38 },
    { k: 'triangle', x: 52, y: 90, s: 34, d: 30, m: 'spin', o: .4 },
    { k: 'squiggle', x: 88, y: 84, s: 60, d: 15, m: 'drift', o: .4 },
    { k: 'dot', x: 46, y: 8, s: 14, d: 9, m: 'bob', o: .5 },
    { k: 'glyph', x: 96, y: 58, s: 36, d: 18, m: 'drift', text: '÷', o: .4 },
  ],
} satisfies Record<string, Placement[]>;
export type SceneName = keyof typeof scenes;

function useScenePlayback(ref: RefObject<HTMLElement | null>, parallax: boolean) {
  useEffect(() => {
    const scene = ref.current;
    if (!scene) return;
    const root = document.documentElement;
    const sync = () => { root.dataset.motionPaused = String(document.hidden); };
    sync();
    document.addEventListener('visibilitychange', sync);
    const io = new IntersectionObserver(([entry]) => { scene.dataset.visible = String(entry.isIntersecting); }, { rootMargin: '80px' });
    io.observe(scene);
    let frame = 0;
    const host = scene.closest<HTMLElement>('[data-parallax-host], .role-hero') ?? scene.parentElement;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const fine = window.matchMedia('(pointer: fine)');
    const move = (event: PointerEvent) => {
      if (reduce.matches || !host) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const box = host.getBoundingClientRect();
        scene.style.setProperty('--px', (((event.clientX - box.left) / box.width) - .5).toFixed(3));
        scene.style.setProperty('--py', (((event.clientY - box.top) / box.height) - .5).toFixed(3));
      });
    };
    const leave = () => { scene.style.setProperty('--px', '0'); scene.style.setProperty('--py', '0'); };
    if (parallax && host && fine.matches) {
      host.addEventListener('pointermove', move);
      host.addEventListener('pointerleave', leave);
    }
    return () => {
      document.removeEventListener('visibilitychange', sync);
      io.disconnect();
      cancelAnimationFrame(frame);
      host?.removeEventListener('pointermove', move);
      host?.removeEventListener('pointerleave', leave);
    };
  }, [ref, parallax]);
}

/** Role-tuned arrangement of floating study objects. Fills its positioned parent. */
export function FloatingScene({ scene, className = '', parallax = false, interactive = false, children }: {
  scene: SceneName; className?: string; parallax?: boolean; interactive?: boolean; children?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useScenePlayback(ref, parallax);
  return <div ref={ref} className={`fs-scene fs-${scene} ${interactive ? 'fs-interactive' : ''} ${className}`} aria-hidden="true">
    {children}
    {(scenes[scene] as Placement[]).map((p, i) => <span key={i} className={`fs-item fs-${p.m ?? 'bob'}`} style={{
      '--x': p.x + '%', '--y': p.y + '%', '--s': p.s + 'px', '--r': (p.r ?? 0) + 'deg', '--d': (p.d ?? 6) + 's',
      '--delay': (i * 70) + 'ms', '--phase': (-(i * 0.9)).toFixed(1) + 's', '--z': p.z ?? 1, '--o': p.o ?? 1,
    } as CSSProperties}>
      <svg viewBox="0 0 64 64" focusable="false">{<ArtObject kind={p.k} text={p.text} />}</svg>
    </span>)}
  </div>;
}

/**
 * The Wasl signature: a thread that draws itself between the people a school connects
 * (platform, school, teacher, student, parent), then carries small pulses along it.
 */
const threadNodes = [
  { x: 200, y: 52, k: 'school' as ArtKind, tone: 'school' },
  { x: 70, y: 150, k: 'book' as ArtKind, tone: 'teacher' },
  { x: 330, y: 150, k: 'heart' as ArtKind, tone: 'parent' },
  { x: 128, y: 262, k: 'pencil' as ArtKind, tone: 'student' },
  { x: 282, y: 262, k: 'star' as ArtKind, tone: 'platform' },
];
const threadPaths = [
  'M200 52C140 60 92 96 70 150',
  'M200 52C262 60 312 96 330 150',
  'M70 150C70 210 96 246 128 262',
  'M330 150C330 210 306 246 282 262',
  'M128 262C170 284 240 284 282 262',
  'M70 150C150 120 250 120 330 150',
];
export function ConnectionThread({ className = '', compact = false }: { className?: string; compact?: boolean }) {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const svg = ref.current;
    if (!svg) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => { if (document.hidden || reduce.matches) svg.pauseAnimations(); else svg.unpauseAnimations(); };
    sync();
    document.addEventListener('visibilitychange', sync);
    reduce.addEventListener('change', sync);
    return () => { document.removeEventListener('visibilitychange', sync); reduce.removeEventListener('change', sync); };
  }, []);
  return <svg ref={ref} className={`thread ${compact ? 'thread-compact' : ''} ${className}`} viewBox="0 0 400 310" aria-hidden="true" focusable="false">
    {threadPaths.map((d, i) => <path key={d} className="thread-line" d={d} pathLength={1} style={{ '--i': i } as CSSProperties} />)}
    {threadPaths.slice(0, compact ? 3 : 6).map((d, i) => {
      const begin = (1.6 + i * .45).toFixed(2) + 's';
      return <circle key={'pulse' + i} className="thread-pulse" r="4" style={{ '--b': begin } as CSSProperties}>
        <animateMotion dur={(3.4 + i * .5) + 's'} begin={begin} repeatCount="indefinite" path={d} keyPoints={i % 2 ? '1;0' : '0;1'} keyTimes="0;1" calcMode="linear" />
      </circle>;
    })}
    {threadNodes.map((n, i) => <g key={i} transform={`translate(${n.x - 30} ${n.y - 30})`}>
      <g className={`thread-node tone-${n.tone}`} style={{ '--i': i } as CSSProperties}>
        <circle className="thread-halo" cx="30" cy="30" r="30" />
        <circle className="thread-disc" cx="30" cy="30" r="24" />
        <svg x="12" y="12" width="36" height="36" viewBox="0 0 64 64"><ArtObject kind={n.k} /></svg>
      </g>
    </g>)}
  </svg>;
}

/** Which study object represents a workspace page. */
export function pageArt(page: string): ArtKind {
  if (/^school/.test(page)) return 'school';
  if (/student|teacher|parent/.test(page)) return 'cap';
  if (/assignment|class|academ|year|semester|grade$|grades|section|subject/.test(page)) return 'globe';
  if (/lesson|unit/.test(page)) return 'book';
  if (/resource/.test(page)) return 'pencil';
  if (/task|assessment|question|bank/.test(page)) return 'clock';
  if (/submission/.test(page)) return 'plane';
  if (/result|gradebook/.test(page)) return 'star';
  if (/announcement|notification/.test(page)) return 'bulb';
  if (/profile|setting|user|member|link|child|enroll/.test(page)) return 'heart';
  return 'book';
}
/** Which small banner scene suits a workspace page. */
export function pageScene(page: string): SceneName {
  if (/lesson|unit/.test(page)) return 'learn';
  if (/resource|submission/.test(page)) return 'tools';
  if (/task|assessment|question|bank/.test(page)) return 'tasks';
  if (/result|gradebook/.test(page)) return 'grades';
  if (/announcement|notification/.test(page)) return 'news';
  if (/profile|setting|user|member|link|child|enroll|student|teacher|parent/.test(page)) return 'people';
  if (/school|assignment|class|academ|year|semester|grade|section|subject/.test(page)) return 'classes';
  return 'learn';
}
/** A study object on a soft gradient tile; colours come from --b-from / --b-to. */
export function ArtBadge({ kind, size = 'md', style }: { kind: ArtKind; size?: 'sm' | 'md' | 'lg'; style?: CSSProperties }) {
  return <span className={`art-badge art-badge-${size}`} style={style} aria-hidden="true">
    <svg viewBox="0 0 64 64" focusable="false"><ArtObject kind={kind} /></svg>
  </span>;
}

/** Small celebratory sparkle burst; mount it next to a success message. */
export function Sparkles() {
  return <span className="sparkles" aria-hidden="true">{Array.from({ length: 8 }, (_, i) => <i key={i} style={{ '--a': (i * 45) + 'deg', '--i': i } as CSSProperties} />)}</span>;
}
