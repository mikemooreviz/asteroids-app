/**
 * Core Asteroids game: state machine (title / playing / game-over), wave
 * spawning, scoring, lives, collision resolution, the heartbeat soundtrack,
 * and all HUD / on-screen-control rendering. Driven by {@link Game.update} and
 * {@link Game.render}, called from the main RAF loop in main.ts.
 */
import { SoundEngine } from './audio.ts';
import {
  Asteroid,
  Bullet,
  Particle,
  Saucer,
  Ship,
  World,
  saucerAimAngle,
} from './entities.ts';
import { ButtonId, Input, computeButtons } from './input.ts';
import { TAU, rand, wrappedDelta } from './utils.ts';

type State = 'title' | 'playing' | 'dying' | 'gameover';

const START_LIVES = 3;
const EXTRA_LIFE_EVERY = 10000;
const POINTS: Record<number, number> = { 3: 20, 2: 50, 1: 100 };
const SAUCER_BIG_POINTS = 200;
const SAUCER_SMALL_POINTS = 1000;
const HS_KEY = 'asteroids.highscore';

export class Game {
  state: State = 'title';
  world: World;

  private ship: Ship;
  private asteroids: Asteroid[] = [];
  private bullets: Bullet[] = [];
  private particles: Particle[] = [];
  private saucer: Saucer | null = null;

  private score = 0;
  private highScore = 0;
  private lives = START_LIVES;
  private wave = 0;
  private nextExtraLife = EXTRA_LIFE_EVERY;

  private respawnTimer = 0;
  private waveTimer = 0;
  private saucerTimer = rand(8, 16);
  private beatTimer = 0;
  private beatHigh = false;
  private beatInterval = 1.0;
  private blinkTimer = 0;

  private sound: SoundEngine;
  private input: Input;

  constructor(world: World, input: Input, sound: SoundEngine) {
    this.world = world;
    this.input = input;
    this.sound = sound;
    this.ship = new Ship(world.w / 2, world.h / 2, world.scale);
    this.highScore = Number(localStorage.getItem(HS_KEY) || 0) || 0;
    this.spawnAsteroidField();
  }

  /** Re-measure after a resize / orientation change. */
  resize(world: World): void {
    this.world = world;
  }

  // ---- wave / spawning -------------------------------------------------

  private spawnAsteroidField(): void {
    this.wave += 1;
    const count = Math.min(4 + this.wave, 11);
    this.asteroids = [];
    for (let i = 0; i < count; i++) {
      // Spawn away from the centre so the player isn't hit on a fresh wave.
      let x = 0;
      let y = 0;
      do {
        x = rand(0, this.world.w);
        y = rand(0, this.world.h);
      } while (Math.hypot(x - this.world.w / 2, y - this.world.h / 2) < this.world.h * 0.28);
      this.asteroids.push(new Asteroid(x, y, 3, this.world.scale, 1 + this.wave * 0.06));
    }
    this.beatInterval = 1.0;
  }

  private startNewGame(): void {
    this.score = 0;
    this.lives = START_LIVES;
    this.wave = 0;
    this.nextExtraLife = EXTRA_LIFE_EVERY;
    this.bullets = [];
    this.particles = [];
    this.saucer = null;
    this.sound.setSaucer(false, false);
    this.saucerTimer = rand(8, 16);
    this.spawnAsteroidField();
    this.resetShip();
    this.state = 'playing';
  }

  private resetShip(): void {
    this.ship = new Ship(this.world.w / 2, this.world.h / 2, this.world.scale);
  }

  // ---- update ----------------------------------------------------------

  update(dt: number, now: number): void {
    this.blinkTimer += dt;

    if (this.state === 'title' || this.state === 'gameover') {
      // Drift asteroids in the background of the menu for ambience.
      for (const a of this.asteroids) a.update(dt, this.world);
      this.updateParticles(dt);
      if (this.input.consumeConfirm()) {
        this.startNewGame();
      }
      return;
    }

    this.handleHeartbeat(dt);

    if (this.state === 'playing') {
      this.ship.update(dt, this.world, this.input.left, this.input.right, this.input.thrust);
      this.sound.setThrust(this.ship.thrusting);

      if (this.input.consumeFire()) this.fireFromShip();
      if (this.input.consumeHyper()) this.hyperspace();
    } else {
      // 'dying' — ship is gone; keep updating debris until respawn.
      this.sound.setThrust(false);
    }

    for (const b of this.bullets) b.update(dt, this.world);
    for (const a of this.asteroids) a.update(dt, this.world);
    this.updateParticles(dt);
    this.bullets = this.bullets.filter((b) => !b.dead);

    this.updateSaucer(dt, now);
    this.resolveCollisions();

    if (this.state === 'dying') {
      this.respawnTimer -= dt;
      if (this.respawnTimer <= 0) {
        if (this.lives > 0) {
          this.resetShip();
          this.state = 'playing';
        } else {
          this.endGame();
        }
      }
    }

    // Wave cleared?
    if (this.asteroids.length === 0 && !this.saucer && this.state === 'playing') {
      this.waveTimer += dt;
      if (this.waveTimer > 1.6) {
        this.waveTimer = 0;
        this.spawnAsteroidField();
      }
    }
  }

  private handleHeartbeat(dt: number): void {
    // The two-tone beat accelerates as a wave is whittled down.
    const remaining = this.asteroids.length;
    const target = remaining > 0 ? 0.35 + Math.min(remaining, 12) * 0.06 : 1.0;
    this.beatInterval += (target - this.beatInterval) * Math.min(1, dt * 2);
    this.beatTimer -= dt;
    if (this.beatTimer <= 0 && this.state === 'playing') {
      this.beatTimer = this.beatInterval;
      this.sound.beat(this.beatHigh);
      this.beatHigh = !this.beatHigh;
    }
  }

  private updateParticles(dt: number): void {
    for (const p of this.particles) p.update(dt, this.world);
    this.particles = this.particles.filter((p) => !p.dead);
  }

  private updateSaucer(dt: number, now: number): void {
    if (this.saucer) {
      const gone = this.saucer.update(dt, this.world);
      this.sound.warbleSaucer(now);
      if (gone) {
        this.saucer = null;
        this.sound.setSaucer(false, false);
      } else {
        // Fire on a timer.
        this.saucer.fireTimer -= dt;
        if (this.saucer.fireTimer <= 0) {
          this.saucer.fireTimer = rand(0.8, 1.8);
          const angle = saucerAimAngle(
            this.saucer,
            this.state === 'playing' ? this.ship : null,
            this.world,
          );
          this.bullets.push(
            new Bullet(this.saucer.x, this.saucer.y, angle, 0, 0, this.world.scale, false),
          );
          this.sound.fire();
        }
      }
    } else if (this.state === 'playing') {
      this.saucerTimer -= dt;
      if (this.saucerTimer <= 0) {
        // Small (deadly, aimed) saucers grow more likely with score.
        const smallChance = Math.min(0.8, 0.2 + this.score / 40000);
        const big = Math.random() > smallChance;
        this.saucer = new Saucer(this.world, big);
        this.sound.setSaucer(true, big);
        this.saucerTimer = rand(16, 28);
      }
    }
  }

  private fireFromShip(): void {
    if (this.bullets.filter((b) => b.fromPlayer).length >= 5) return;
    const nose = this.ship.nose();
    this.bullets.push(
      new Bullet(nose.x, nose.y, this.ship.angle, this.ship.vx, this.ship.vy, this.world.scale, true),
    );
    this.sound.fire();
  }

  private hyperspace(): void {
    if (this.state !== 'playing') return;
    this.spawnDebris(this.ship.x, this.ship.y, '#7fd0ff', 10);
    this.ship.x = rand(0, this.world.w);
    this.ship.y = rand(0, this.world.h);
    this.ship.vx = 0;
    this.ship.vy = 0;
    this.ship.invuln = 1.0;
  }

  // ---- collisions ------------------------------------------------------

  private resolveCollisions(): void {
    // Player bullets vs asteroids and saucer.
    for (const b of this.bullets) {
      if (b.dead) continue;
      if (b.fromPlayer) {
        for (let i = 0; i < this.asteroids.length; i++) {
          const a = this.asteroids[i];
          if (this.hit(b.x, b.y, a.x, a.y, a.radius)) {
            b.life = 0;
            this.destroyAsteroid(i);
            break;
          }
        }
        if (b.dead) continue;
        if (this.saucer && this.hit(b.x, b.y, this.saucer.x, this.saucer.y, this.saucer.radius)) {
          b.life = 0;
          this.destroySaucer();
        }
      } else {
        // Saucer bullet vs player.
        if (this.state === 'playing' && this.ship.invuln <= 0 &&
          this.hit(b.x, b.y, this.ship.x, this.ship.y, this.ship.radius)) {
          b.life = 0;
          this.killShip();
        }
      }
    }
    this.bullets = this.bullets.filter((b) => !b.dead);

    if (this.state !== 'playing') return;

    // Ship vs asteroids.
    if (this.ship.invuln <= 0) {
      for (let i = 0; i < this.asteroids.length; i++) {
        const a = this.asteroids[i];
        if (this.hit(this.ship.x, this.ship.y, a.x, a.y, a.radius + this.ship.radius * 0.6)) {
          this.killShip();
          this.destroyAsteroid(i);
          return;
        }
      }
      // Ship vs saucer (ramming).
      if (this.saucer && this.hit(this.ship.x, this.ship.y, this.saucer.x, this.saucer.y, this.saucer.radius + this.ship.radius * 0.6)) {
        this.killShip();
        this.destroySaucer();
      }
    }
  }

  /** Toroidal circle hit-test so collisions work across wrapped edges. */
  private hit(ax: number, ay: number, bx: number, by: number, r: number): boolean {
    const dx = wrappedDelta(ax, bx, this.world.w);
    const dy = wrappedDelta(ay, by, this.world.h);
    return dx * dx + dy * dy <= r * r;
  }

  private destroyAsteroid(index: number): void {
    const a = this.asteroids[index];
    this.asteroids.splice(index, 1);
    this.addScore(POINTS[a.size] ?? 0);
    this.sound.explosion(a.size);
    this.spawnDebris(a.x, a.y, '#cfcfcf', a.size * 5);
    if (a.size > 1) {
      for (let i = 0; i < 2; i++) {
        const child = new Asteroid(a.x, a.y, a.size - 1, this.world.scale, 1 + this.wave * 0.06);
        this.asteroids.push(child);
      }
    }
  }

  private destroySaucer(): void {
    if (!this.saucer) return;
    this.addScore(this.saucer.big ? SAUCER_BIG_POINTS : SAUCER_SMALL_POINTS);
    this.sound.explosion(this.saucer.big ? 3 : 2);
    this.spawnDebris(this.saucer.x, this.saucer.y, '#9ad7ff', 14);
    this.saucer = null;
    this.sound.setSaucer(false, false);
  }

  private killShip(): void {
    this.sound.explosion(3);
    this.sound.setThrust(false);
    this.spawnDebris(this.ship.x, this.ship.y, '#fff', 18);
    this.lives -= 1;
    this.state = 'dying';
    this.respawnTimer = 1.8;
  }

  private endGame(): void {
    this.state = 'gameover';
    this.sound.setSaucer(false, false);
    this.sound.setThrust(false);
    if (this.score > this.highScore) {
      this.highScore = this.score;
      localStorage.setItem(HS_KEY, String(this.highScore));
    }
  }

  private addScore(pts: number): void {
    this.score += pts;
    if (this.score >= this.nextExtraLife) {
      this.lives += 1;
      this.nextExtraLife += EXTRA_LIFE_EVERY;
      this.sound.extraLife();
    }
  }

  private spawnDebris(x: number, y: number, color: string, count: number): void {
    for (let i = 0; i < count; i++) {
      const a = rand(0, TAU);
      const sp = rand(40, 200) * this.world.scale;
      this.particles.push(
        new Particle(x, y, Math.cos(a) * sp, Math.sin(a) * sp, rand(0.4, 0.9), color),
      );
    }
  }

  // ---- render ----------------------------------------------------------

  render(ctx: CanvasRenderingContext2D): void {
    ctx.clearRect(0, 0, this.world.w, this.world.h);

    for (const p of this.particles) p.draw(ctx);
    for (const a of this.asteroids) a.draw(ctx, this.world.scale);
    for (const b of this.bullets) b.draw(ctx, this.world.scale);
    if (this.saucer) this.saucer.draw(ctx, this.world.scale);
    if (this.state === 'playing') this.ship.draw(ctx);

    this.drawHud(ctx);

    if (this.state === 'title') this.drawTitle(ctx);
    else if (this.state === 'gameover') this.drawGameOver(ctx);

    if (this.state === 'playing' || this.state === 'dying') {
      if (Input.hasTouch()) this.drawControls(ctx);
    }
  }

  private drawHud(ctx: CanvasRenderingContext2D): void {
    const s = this.world.scale;
    const top = this.world.safeTop ?? 12 * s;
    ctx.fillStyle = '#fff';
    ctx.font = `${Math.round(26 * s)}px "Courier New", monospace`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(String(this.score).padStart(2, '0'), 16 * s, top);

    // High score, centred.
    ctx.textAlign = 'center';
    ctx.font = `${Math.round(16 * s)}px "Courier New", monospace`;
    ctx.fillStyle = '#9aa';
    ctx.fillText(`HI ${this.highScore}`, this.world.w / 2, top + 4 * s);

    // Lives, drawn as little ships.
    for (let i = 0; i < this.lives; i++) {
      this.drawLifeIcon(ctx, 24 * s + i * 22 * s, top + 40 * s, s);
    }
  }

  private drawLifeIcon(ctx: CanvasRenderingContext2D, x: number, y: number, s: number): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-Math.PI / 2);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = Math.max(1, 1.4 * s);
    const r = 9 * s;
    ctx.beginPath();
    ctx.moveTo(r, 0);
    ctx.lineTo(-r * 0.8, -r * 0.7);
    ctx.lineTo(-r * 0.5, 0);
    ctx.lineTo(-r * 0.8, r * 0.7);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }

  private drawTitle(ctx: CanvasRenderingContext2D): void {
    const s = this.world.scale;
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `${Math.round(56 * s)}px "Courier New", monospace`;
    ctx.fillText('ASTEROIDS', this.world.w / 2, this.world.h * 0.38);

    ctx.font = `${Math.round(20 * s)}px "Courier New", monospace`;
    this.pulse(ctx);
    ctx.fillText(
      Input.hasTouch() ? 'TAP TO START' : 'PRESS ENTER TO START',
      this.world.w / 2,
      this.world.h * 0.52,
    );
    ctx.globalAlpha = 1;

    ctx.font = `${Math.round(14 * s)}px "Courier New", monospace`;
    ctx.fillStyle = '#9aa';
    const hint = Input.hasTouch()
      ? 'ROTATE \u25C0 \u25B6   THRUST \u25B2   FIRE   WARP'
      : 'ARROWS to fly  \u2022  SPACE to fire  \u2022  SHIFT to warp';
    ctx.fillText(hint, this.world.w / 2, this.world.h * 0.62);
  }

  private drawGameOver(ctx: CanvasRenderingContext2D): void {
    const s = this.world.scale;
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `${Math.round(48 * s)}px "Courier New", monospace`;
    ctx.fillText('GAME OVER', this.world.w / 2, this.world.h * 0.4);

    ctx.font = `${Math.round(22 * s)}px "Courier New", monospace`;
    ctx.fillText(`SCORE ${this.score}`, this.world.w / 2, this.world.h * 0.5);
    if (this.score >= this.highScore) {
      ctx.fillStyle = '#ffd24d';
      ctx.fillText('NEW HIGH SCORE!', this.world.w / 2, this.world.h * 0.56);
    }

    ctx.font = `${Math.round(18 * s)}px "Courier New", monospace`;
    ctx.fillStyle = '#fff';
    this.pulse(ctx);
    ctx.fillText(
      Input.hasTouch() ? 'TAP TO PLAY AGAIN' : 'PRESS ENTER TO PLAY AGAIN',
      this.world.w / 2,
      this.world.h * 0.66,
    );
    ctx.globalAlpha = 1;
  }

  private pulse(ctx: CanvasRenderingContext2D): void {
    ctx.globalAlpha = 0.5 + 0.5 * Math.sin(this.blinkTimer * 4);
  }

  private drawControls(ctx: CanvasRenderingContext2D): void {
    const active = this.input.activeButtons();
    const buttons = computeButtons(this.world.w, this.world.h);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const b of buttons) {
      const on = active.has(b.id as ButtonId);
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, TAU);
      ctx.fillStyle = on ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.06)';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = on ? 'rgba(255,255,255,0.85)' : 'rgba(255,255,255,0.35)';
      ctx.stroke();
      ctx.fillStyle = on ? '#fff' : 'rgba(255,255,255,0.6)';
      ctx.font = `${Math.round(b.r * (b.label.length > 2 ? 0.42 : 0.8))}px "Courier New", monospace`;
      ctx.fillText(b.label, b.x, b.y + 1);
    }
  }
}
