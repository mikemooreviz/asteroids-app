/**
 * Game entities, each responsible for its own physics integration and vector
 * (line-art) rendering in the classic Asteroids style. All motion wraps around
 * the playfield edges. Sizes and speeds are multiplied by a `scale` factor so
 * the game feels consistent across phone and desktop screen sizes.
 */
import { TAU, rand, randInt, wrap, wrappedDelta } from './utils.ts';

export interface World {
  w: number;
  h: number;
  scale: number;
  /** Top safe-area inset (notch / status bar) in CSS px, for HUD placement. */
  safeTop?: number;
}

const FRICTION = 0.7; // velocity retained per second (space drag, very mild)
const SHIP_THRUST = 360; // px/s^2 at scale 1
const SHIP_TURN = 4.2; // rad/s
const SHIP_MAX_SPEED = 480;
const BULLET_SPEED = 620;
const BULLET_LIFE = 0.85; // seconds

export class Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;

  constructor(x: number, y: number, vx: number, vy: number, life: number, color: string) {
    this.x = x;
    this.y = y;
    this.vx = vx;
    this.vy = vy;
    this.life = life;
    this.maxLife = life;
    this.color = color;
  }

  update(dt: number, world: World): void {
    this.x = wrap(this.x + this.vx * dt, world.w);
    this.y = wrap(this.y + this.vy * dt, world.h);
    this.life -= dt;
  }

  get dead(): boolean {
    return this.life <= 0;
  }

  draw(ctx: CanvasRenderingContext2D): void {
    ctx.globalAlpha = Math.max(0, this.life / this.maxLife);
    ctx.fillStyle = this.color;
    ctx.fillRect(this.x - 1, this.y - 1, 2, 2);
    ctx.globalAlpha = 1;
  }
}

export class Bullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life = BULLET_LIFE;
  fromPlayer: boolean;

  constructor(x: number, y: number, angle: number, inheritVx: number, inheritVy: number, scale: number, fromPlayer: boolean) {
    this.x = x;
    this.y = y;
    const speed = BULLET_SPEED * scale;
    this.vx = Math.cos(angle) * speed + inheritVx;
    this.vy = Math.sin(angle) * speed + inheritVy;
    this.fromPlayer = fromPlayer;
  }

  update(dt: number, world: World): void {
    this.x = wrap(this.x + this.vx * dt, world.w);
    this.y = wrap(this.y + this.vy * dt, world.h);
    this.life -= dt;
  }

  get dead(): boolean {
    return this.life <= 0;
  }

  draw(ctx: CanvasRenderingContext2D, scale: number): void {
    ctx.fillStyle = '#fff';
    const s = 2 * scale;
    ctx.fillRect(this.x - s / 2, this.y - s / 2, s, s);
  }
}

export class Ship {
  x: number;
  y: number;
  vx = 0;
  vy = 0;
  angle = -Math.PI / 2; // pointing up
  radius: number;
  thrusting = false;
  /** Brief flicker of invulnerability after (re)spawning. */
  invuln = 2.5;
  scale: number;
  private flameToggle = 0;

  constructor(x: number, y: number, scale: number) {
    this.x = x;
    this.y = y;
    this.scale = scale;
    this.radius = 14 * scale;
  }

  update(dt: number, world: World, left: boolean, right: boolean, thrust: boolean): void {
    if (left) this.angle -= SHIP_TURN * dt;
    if (right) this.angle += SHIP_TURN * dt;

    this.thrusting = thrust;
    if (thrust) {
      const a = SHIP_THRUST * this.scale * dt;
      this.vx += Math.cos(this.angle) * a;
      this.vy += Math.sin(this.angle) * a;
    }

    // Mild drag so the ship eventually coasts to a stop.
    const drag = Math.pow(FRICTION, dt);
    this.vx *= drag;
    this.vy *= drag;

    const max = SHIP_MAX_SPEED * this.scale;
    const sp = Math.hypot(this.vx, this.vy);
    if (sp > max) {
      this.vx = (this.vx / sp) * max;
      this.vy = (this.vy / sp) * max;
    }

    this.x = wrap(this.x + this.vx * dt, world.w);
    this.y = wrap(this.y + this.vy * dt, world.h);

    if (this.invuln > 0) this.invuln -= dt;
    this.flameToggle += dt;
  }

  /** Nose position — where bullets spawn from. */
  nose(): { x: number; y: number } {
    return {
      x: this.x + Math.cos(this.angle) * this.radius * 1.1,
      y: this.y + Math.sin(this.angle) * this.radius * 1.1,
    };
  }

  draw(ctx: CanvasRenderingContext2D): void {
    // Blink while invulnerable.
    if (this.invuln > 0 && Math.floor(this.invuln * 10) % 2 === 0) return;

    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.angle);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = Math.max(1, 1.6 * this.scale);
    ctx.lineJoin = 'round';
    const r = this.radius;
    ctx.beginPath();
    ctx.moveTo(r, 0);
    ctx.lineTo(-r * 0.8, -r * 0.7);
    ctx.lineTo(-r * 0.5, 0);
    ctx.lineTo(-r * 0.8, r * 0.7);
    ctx.closePath();
    ctx.stroke();

    // Thrust flame, flickering.
    if (this.thrusting && Math.floor(this.flameToggle * 30) % 2 === 0) {
      ctx.beginPath();
      ctx.moveTo(-r * 0.5, 0);
      ctx.lineTo(-r * 1.5, 0);
      ctx.moveTo(-r * 0.65, -r * 0.35);
      ctx.lineTo(-r * 1.2, 0);
      ctx.lineTo(-r * 0.65, r * 0.35);
      ctx.strokeStyle = '#ff8a3d';
      ctx.stroke();
    }
    ctx.restore();
  }
}

export class Asteroid {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number; // 3 = large, 2 = medium, 1 = small
  radius: number;
  angle = rand(0, TAU);
  spin: number;
  private verts: number[];

  constructor(x: number, y: number, size: number, scale: number, speedBoost = 1) {
    this.x = x;
    this.y = y;
    this.size = size;
    this.radius = size * 18 * scale;
    const baseSpeed = rand(30, 70) * scale * speedBoost * (4 - size) * 0.6;
    const dir = rand(0, TAU);
    this.vx = Math.cos(dir) * baseSpeed;
    this.vy = Math.sin(dir) * baseSpeed;
    this.spin = rand(-1.4, 1.4);

    // Jagged polygon: random radius per vertex.
    const n = randInt(9, 13);
    this.verts = [];
    for (let i = 0; i < n; i++) {
      this.verts.push(rand(0.72, 1.1));
    }
  }

  update(dt: number, world: World): void {
    this.x = wrap(this.x + this.vx * dt, world.w);
    this.y = wrap(this.y + this.vy * dt, world.h);
    this.angle += this.spin * dt;
  }

  draw(ctx: CanvasRenderingContext2D, scale: number): void {
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.angle);
    ctx.strokeStyle = '#cfcfcf';
    ctx.lineWidth = Math.max(1, 1.4 * scale);
    ctx.lineJoin = 'round';
    ctx.beginPath();
    const n = this.verts.length;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      const rr = this.radius * this.verts[i];
      const px = Math.cos(a) * rr;
      const py = Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }
}

export class Saucer {
  x: number;
  y: number;
  vx: number;
  vy = 0;
  big: boolean;
  radius: number;
  fireTimer: number;
  dirTimer = 0;
  scale: number;

  constructor(world: World, big: boolean) {
    this.big = big;
    this.scale = world.scale;
    this.radius = (big ? 20 : 12) * world.scale;
    // Enter from a random vertical position on one side.
    const fromLeft = Math.random() < 0.5;
    this.x = fromLeft ? -this.radius : world.w + this.radius;
    this.y = rand(world.h * 0.15, world.h * 0.85);
    const speed = (big ? 90 : 130) * world.scale;
    this.vx = fromLeft ? speed : -speed;
    this.fireTimer = rand(0.6, 1.4);
  }

  update(dt: number, world: World): boolean {
    this.x += this.vx * dt;
    // Saucers drift vertically, periodically changing direction.
    this.dirTimer -= dt;
    if (this.dirTimer <= 0) {
      this.dirTimer = rand(0.6, 1.6);
      this.vy = rand(-1, 1) * (this.big ? 50 : 90) * this.scale;
    }
    this.y = wrap(this.y + this.vy * dt, world.h);
    // Returns true when it has flown fully off the far side (despawn).
    return this.x < -this.radius * 2 || this.x > world.w + this.radius * 2;
  }

  draw(ctx: CanvasRenderingContext2D, scale: number): void {
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.strokeStyle = '#9ad7ff';
    ctx.lineWidth = Math.max(1, 1.5 * scale);
    ctx.lineJoin = 'round';
    const r = this.radius;
    ctx.beginPath();
    ctx.moveTo(-r, 0);
    ctx.lineTo(-r * 0.45, -r * 0.45);
    ctx.lineTo(r * 0.45, -r * 0.45);
    ctx.lineTo(r, 0);
    ctx.lineTo(r * 0.45, r * 0.45);
    ctx.lineTo(-r * 0.45, r * 0.45);
    ctx.closePath();
    ctx.moveTo(-r, 0);
    ctx.lineTo(r, 0);
    // Cockpit dome.
    ctx.moveTo(-r * 0.45, -r * 0.45);
    ctx.lineTo(-r * 0.22, -r * 0.8);
    ctx.lineTo(r * 0.22, -r * 0.8);
    ctx.lineTo(r * 0.45, -r * 0.45);
    ctx.stroke();
    ctx.restore();
  }
}

/** Compute a firing angle for a saucer; small saucers aim at the target. */
export function saucerAimAngle(
  s: Saucer,
  target: { x: number; y: number } | null,
  world: World,
): number {
  if (s.big || !target) return rand(0, TAU);
  const dx = wrappedDelta(s.x, target.x, world.w);
  const dy = wrappedDelta(s.y, target.y, world.h);
  // Add a touch of inaccuracy so it's beatable.
  return Math.atan2(dy, dx) + rand(-0.12, 0.12);
}

export { BULLET_SPEED };
