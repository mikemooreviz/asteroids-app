/**
 * Unified input layer: on-screen touch buttons for the phone plus a keyboard
 * fallback for desktop testing. The game reads boolean "held" flags each frame
 * and consumes edge-triggered actions (fire / hyperspace / confirm).
 */
import { clamp } from './utils.ts';

export type ButtonId = 'left' | 'right' | 'thrust' | 'fire' | 'hyper';

export interface ButtonRect {
  id: ButtonId;
  x: number;
  y: number;
  r: number;
  label: string;
}

/**
 * Compute the touch-button layout for the current logical canvas size. The
 * same geometry is used both to hit-test touches and to render the buttons,
 * so they always line up.
 */
export function computeButtons(w: number, h: number): ButtonRect[] {
  const r = clamp(Math.min(w, h) * 0.085, 34, 64);
  const margin = r + Math.min(w, h) * 0.05;
  const bottom = h - margin;
  const gap = r * 2.4;
  return [
    { id: 'left', x: margin, y: bottom, r, label: '\u25C0' },
    { id: 'right', x: margin + gap, y: bottom, r, label: '\u25B6' },
    { id: 'fire', x: w - margin, y: bottom, r: r * 1.15, label: 'FIRE' },
    { id: 'thrust', x: w - margin - gap, y: bottom - gap * 0.55, r, label: '\u25B2' },
    { id: 'hyper', x: w - margin, y: bottom - gap * 1.0, r: r * 0.78, label: 'WARP' },
  ];
}

export class Input {
  left = false;
  right = false;
  thrust = false;
  private fireHeld = false;
  private fireQueued = false;
  private hyperQueued = false;
  private confirmQueued = false;

  /** Set true on the very first user gesture (used to unlock audio). */
  gestureStarted = false;

  private w = 0;
  private h = 0;
  private touchButtons = new Map<number, ButtonId>();
  private keyButtons = new Set<ButtonId>();

  constructor(target: HTMLElement) {
    target.addEventListener('touchstart', this.onTouchStart, { passive: false });
    target.addEventListener('touchmove', this.onTouchMove, { passive: false });
    target.addEventListener('touchend', this.onTouchEnd, { passive: false });
    target.addEventListener('touchcancel', this.onTouchEnd, { passive: false });

    // Mouse fallback so the on-screen buttons are clickable on desktop too.
    target.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
  }

  layout(w: number, h: number): void {
    this.w = w;
    this.h = h;
  }

  private hitButton(x: number, y: number): ButtonId | null {
    const buttons = computeButtons(this.w, this.h);
    for (const b of buttons) {
      const dx = x - b.x;
      const dy = y - b.y;
      // Generous square-ish hit area so fingers don't slip off the circle.
      const pad = b.r * 1.35;
      if (Math.abs(dx) <= pad && Math.abs(dy) <= pad) return b.id;
    }
    return null;
  }

  private press(id: ButtonId): void {
    switch (id) {
      case 'left':
        this.left = true;
        break;
      case 'right':
        this.right = true;
        break;
      case 'thrust':
        this.thrust = true;
        break;
      case 'fire':
        if (!this.fireHeld) this.fireQueued = true;
        this.fireHeld = true;
        this.confirmQueued = true;
        break;
      case 'hyper':
        this.hyperQueued = true;
        break;
    }
  }

  private recomputeHeld(): void {
    // Rebuild held flags from whatever touches/keys are still active.
    const active = new Set<ButtonId>([
      ...this.touchButtons.values(),
      ...this.keyButtons,
    ]);
    this.left = active.has('left');
    this.right = active.has('right');
    this.thrust = active.has('thrust');
    this.fireHeld = active.has('fire');
  }

  private onTouchStart = (e: TouchEvent): void => {
    e.preventDefault();
    this.gestureStarted = true;
    for (const t of Array.from(e.changedTouches)) {
      const id = this.hitButton(t.clientX, t.clientY);
      if (id) {
        this.touchButtons.set(t.identifier, id);
        this.press(id);
      } else {
        // A tap anywhere off the buttons counts as confirm (start / restart).
        this.confirmQueued = true;
      }
    }
  };

  private onTouchMove = (e: TouchEvent): void => {
    e.preventDefault();
    for (const t of Array.from(e.changedTouches)) {
      const id = this.hitButton(t.clientX, t.clientY);
      const prev = this.touchButtons.get(t.identifier);
      if (id !== prev) {
        if (id) this.touchButtons.set(t.identifier, id);
        else this.touchButtons.delete(t.identifier);
        this.recomputeHeld();
      }
    }
  };

  private onTouchEnd = (e: TouchEvent): void => {
    e.preventDefault();
    for (const t of Array.from(e.changedTouches)) {
      this.touchButtons.delete(t.identifier);
    }
    this.recomputeHeld();
  };

  private onMouseDown = (e: MouseEvent): void => {
    this.gestureStarted = true;
    const id = this.hitButton(e.clientX, e.clientY);
    if (id) {
      this.touchButtons.set(-1, id);
      this.press(id);
    } else {
      this.confirmQueued = true;
    }
  };

  private onMouseUp = (): void => {
    this.touchButtons.delete(-1);
    this.recomputeHeld();
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    this.gestureStarted = true;
    let id: ButtonId | null = null;
    switch (e.code) {
      case 'ArrowLeft':
      case 'KeyA':
        id = 'left';
        break;
      case 'ArrowRight':
      case 'KeyD':
        id = 'right';
        break;
      case 'ArrowUp':
      case 'KeyW':
        id = 'thrust';
        break;
      case 'Space':
        id = 'fire';
        break;
      case 'ShiftLeft':
      case 'ShiftRight':
      case 'KeyH':
        id = 'hyper';
        break;
      case 'Enter':
        this.confirmQueued = true;
        break;
    }
    if (id) {
      e.preventDefault();
      if (!this.keyButtons.has(id)) {
        this.keyButtons.add(id);
        this.press(id);
      }
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    const map: Record<string, ButtonId> = {
      ArrowLeft: 'left',
      KeyA: 'left',
      ArrowRight: 'right',
      KeyD: 'right',
      ArrowUp: 'thrust',
      KeyW: 'thrust',
      Space: 'fire',
      ShiftLeft: 'hyper',
      ShiftRight: 'hyper',
      KeyH: 'hyper',
    };
    const id = map[e.code];
    if (id) {
      this.keyButtons.delete(id);
      this.recomputeHeld();
    }
  };

  /** True once per fire press (auto-fire is disabled — tap to shoot). */
  consumeFire(): boolean {
    const v = this.fireQueued;
    this.fireQueued = false;
    return v;
  }

  consumeHyper(): boolean {
    const v = this.hyperQueued;
    this.hyperQueued = false;
    return v;
  }

  consumeConfirm(): boolean {
    const v = this.confirmQueued;
    this.confirmQueued = false;
    return v;
  }

  /** Buttons currently held (touch or key) — used to highlight on-screen pads. */
  activeButtons(): Set<ButtonId> {
    return new Set<ButtonId>([
      ...this.touchButtons.values(),
      ...this.keyButtons,
    ]);
  }

  /** Whether the device reports touch support (controls are drawn for it). */
  static hasTouch(): boolean {
    return 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  }
}
