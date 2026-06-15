#!/usr/bin/env python3
"""Generate PWA / Apple home-screen icons for the Asteroids game.

Renders the classic vector ship over a black starfield and writes the icon
sizes a PWA + iOS "Add to Home Screen" install needs into ``public/icons/``.
Run from the repo root:

    python3 scripts/generate_icons.py

Outputs: icon-192.png, icon-512.png (purpose "any"), maskable-512.png
(extra padding for Android adaptive masks), apple-touch-icon.png (180px,
opaque), and favicon-32.png.
"""

import math
import os
import random

from PIL import Image, ImageDraw

BG = (0, 0, 0, 255)              # space black
SHIP = (255, 255, 255, 255)      # white vector ship
ROCK = (170, 170, 170, 255)      # grey asteroid outline
STAR = (120, 130, 150, 255)
THRUST = (255, 138, 61, 255)     # orange flame

SS = 4  # supersample factor for anti-aliasing
OUT_DIR = os.path.join(os.path.dirname(__file__), "..", "public", "icons")


def rounded_rect(draw, box, radius, fill):
    draw.rounded_rectangle(box, radius=radius, fill=fill)


def _ship(d, cx, cy, r, lw):
    """Draw an upward-pointing vector ship centred at (cx, cy)."""
    # Triangle with a notched tail, rotated so the nose points up.
    pts = [(r, 0), (-r * 0.8, -r * 0.7), (-r * 0.5, 0), (-r * 0.8, r * 0.7)]
    rot = -math.pi / 2  # nose up
    tp = []
    for px, py in pts:
        rx = px * math.cos(rot) - py * math.sin(rot)
        ry = px * math.sin(rot) + py * math.cos(rot)
        tp.append((cx + rx, cy + ry))
    d.line(tp + [tp[0]], fill=SHIP, width=lw, joint="curve")
    # Thrust flame out the back (bottom).
    fx, fy = tp[2]
    d.line([(fx, fy), (cx, cy + r * 1.5)], fill=THRUST, width=max(2, lw - 1))


def _asteroid(d, cx, cy, r, lw, seed):
    rng = random.Random(seed)
    n = 10
    pts = []
    for i in range(n):
        a = (i / n) * 2 * math.pi
        rr = r * rng.uniform(0.72, 1.08)
        pts.append((cx + math.cos(a) * rr, cy + math.sin(a) * rr))
    d.line(pts + [pts[0]], fill=ROCK, width=lw, joint="curve")


def render(size, padding_frac, with_bg=True):
    """Render the icon at ``size`` px. ``padding_frac`` shrinks the artwork
    toward the centre (used for the maskable safe zone)."""
    s = size * SS
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    if with_bg:
        rounded_rect(d, (0, 0, s - 1, s - 1), radius=int(s * 0.22), fill=BG)

    pad = int(s * padding_frac)
    region = s - 2 * pad
    cx = pad + region / 2
    cy = pad + region / 2
    lw = max(2, int(region * 0.045))

    # A few faint stars.
    rng = random.Random(7)
    for _ in range(14):
        sx = pad + rng.uniform(0, region)
        sy = pad + rng.uniform(0, region)
        sr = max(1, int(region * 0.006))
        d.ellipse((sx - sr, sy - sr, sx + sr, sy + sr), fill=STAR)

    # Asteroids flanking the ship.
    _asteroid(d, cx + region * 0.30, cy - region * 0.28, region * 0.14, lw, 3)
    _asteroid(d, cx - region * 0.31, cy + region * 0.26, region * 0.10, lw, 11)

    # Hero ship, centred.
    _ship(d, cx, cy, region * 0.22, lw)

    return img.resize((size, size), Image.LANCZOS)


def save(img, name, opaque=False):
    os.makedirs(OUT_DIR, exist_ok=True)
    path = os.path.join(OUT_DIR, name)
    if opaque:
        flat = Image.new("RGB", img.size, BG[:3])
        flat.paste(img, mask=img.split()[3])
        flat.save(path)
    else:
        img.save(path)
    print("wrote", os.path.relpath(path))


def main():
    save(render(192, 0.14), "icon-192.png")
    save(render(512, 0.14), "icon-512.png")
    # Maskable: extra padding so the mark survives Android circle/squircle masks.
    save(render(512, 0.24), "maskable-512.png")
    # Apple touch icon must be opaque (no alpha) and full-bleed; iOS rounds it.
    save(render(180, 0.14), "apple-touch-icon.png", opaque=True)
    save(render(32, 0.10), "favicon-32.png")


if __name__ == "__main__":
    main()
