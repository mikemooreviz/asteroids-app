/**
 * Bootstrap: size the canvas to the device (HiDPI-aware), wire up input and
 * audio, read iOS safe-area insets so the HUD clears the notch, and run a
 * fixed-timestep-ish requestAnimationFrame loop that drives the Game.
 */
import './style.css';
import { SoundEngine } from './audio.ts';
import { Game } from './game.ts';
import { Input } from './input.ts';
import type { World } from './entities.ts';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;

const sound = new SoundEngine();
const input = new Input(canvas);

function readSafeTop(): number {
  // env(safe-area-inset-top) isn't readable directly; measure via a probe.
  const probe = document.createElement('div');
  probe.style.cssText =
    'position:fixed;top:0;left:0;height:env(safe-area-inset-top);width:0;';
  document.body.appendChild(probe);
  const top = probe.getBoundingClientRect().height;
  probe.remove();
  return top;
}

function makeWorld(): World {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const scale = Math.min(w, h) / 700;
  const safeTop = Math.max(readSafeTop() + 8, 14 * scale);
  return { w, h, scale, safeTop };
}

let world = makeWorld();
const game = new Game(world, input, sound);

function resize(): void {
  world = makeWorld();
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  canvas.width = Math.floor(world.w * dpr);
  canvas.height = Math.floor(world.h * dpr);
  canvas.style.width = `${world.w}px`;
  canvas.style.height = `${world.h}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  input.layout(world.w, world.h);
  game.resize(world);
}

resize();
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 200));

// Unlock audio on the first user gesture (required by iOS WKWebView).
function unlock(): void {
  sound.resume();
}
window.addEventListener('touchstart', unlock, { once: true });
window.addEventListener('mousedown', unlock, { once: true });
window.addEventListener('keydown', unlock, { once: true });

// Register the service worker so the game installs as a PWA and runs offline
// once it's been added to the home screen.
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js`)
      .catch(() => {
        /* offline install is best-effort; the game still runs without it */
      });
  });
}

let last = performance.now();
function frame(now: number): void {
  // Clamp dt so a backgrounded tab / paused app doesn't teleport everything.
  const dt = Math.min((now - last) / 1000, 1 / 20);
  last = now;
  game.update(dt, now / 1000);
  game.render(ctx);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
