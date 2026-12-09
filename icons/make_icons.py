"""Génère les icônes PNG de la PWA Atlas sans dépendance (pas de Pillow).

Monogramme « A » sur fond graphite, trait os, barre d’accent.
Anticrénelage par suréchantillonnage. Variante « maskable » pleine page.
"""
from __future__ import annotations
import math
import struct
import zlib
from pathlib import Path

OUT = Path(__file__).parent

# Palette Atlas System
BG_TOP = (23, 28, 36)
BG_BOTTOM = (10, 13, 18)
INK = (242, 239, 230)
ACCENT = (155, 124, 255)  # accent par défaut ; remplacer si la marque change


def clamp(v: int, lo: int = 0, hi: int = 255) -> int:
    return max(lo, min(hi, v))


def inside_rounded(x: float, y: float, size: int, radius: float) -> bool:
    px = x * size
    py = y * size
    r = radius * size
    left = r
    right = size - r
    top = r
    bottom = size - r
    if left <= px <= right and top <= py <= bottom:
        return True
    cx = min(max(px, left), right)
    cy = min(max(py, top), bottom)
    return (px - cx) ** 2 + (py - cy) ** 2 <= r * r


def dist_seg(px: float, py: float, ax: float, ay: float, bx: float, by: float) -> float:
    dx = bx - ax
    dy = by - ay
    if dx == dy == 0:
        return math.hypot(px - ax, py - ay)
    t = ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)
    t = max(0.0, min(1.0, t))
    x = ax + t * dx
    y = ay + t * dy
    return math.hypot(px - x, py - y)


def mix(a, b, t):
    return tuple(clamp(round(a[i] * (1 - t) + b[i] * t)) for i in range(3))


def sample(nx: float, ny: float, rounded: bool, size: int):
    """Renvoie (r, g, b, a) pour un point normalisé."""
    if rounded and not inside_rounded(nx, ny, size, 0.22):
        return None
    # fond : dégradé vertical discret
    color = mix(BG_TOP, BG_BOTTOM, ny)
    # monogramme A
    stroke = 0.062
    apex = (0.50, 0.19)
    left_foot = (0.215, 0.81)
    right_foot = (0.785, 0.81)
    on_left = dist_seg(nx, ny, apex[0], apex[1], left_foot[0], left_foot[1]) < stroke
    on_right = dist_seg(nx, ny, apex[0], apex[1], right_foot[0], right_foot[1]) < stroke
    # barre horizontale : le A s’élargit linéairement de l’apex aux pieds
    bar_y = 0.605
    t = (bar_y - apex[1]) / (left_foot[1] - apex[1])
    bar_x0 = apex[0] + (left_foot[0] - apex[0]) * t
    bar_x1 = apex[0] + (right_foot[0] - apex[0]) * t
    on_bar = bar_x0 <= nx <= bar_x1 and abs(ny - bar_y) < stroke * 0.82
    if on_bar:
        color = ACCENT
    elif on_left or on_right:
        color = INK
    return color + (255,)


def render(size: int, rounded: bool = True, ss: int = 3) -> bytes:
    rows: list[bytes] = []
    for y in range(size):
        row = bytearray([0])
        for x in range(size):
            r = g = b = a = 0
            hits = 0
            for sy in range(ss):
                for sx in range(ss):
                    nx = (x + (sx + 0.5) / ss) / size
                    ny = (y + (sy + 0.5) / ss) / size
                    px = sample(nx, ny, rounded, size)
                    if px is None:
                        continue
                    r += px[0]
                    g += px[1]
                    b += px[2]
                    a += px[3]
                    hits += 1
            if not hits:
                row += bytes((0, 0, 0, 0))
            else:
                row += bytes((clamp(round(r / hits)), clamp(round(g / hits)), clamp(round(b / hits)), clamp(round(a / hits))))
        rows.append(bytes(row))
    return make_png(size, size, b''.join(rows))


def make_png(width: int, height: int, raw_scanlines: bytes) -> bytes:
    def chunk(typ: bytes, data: bytes) -> bytes:
        return struct.pack('>I', len(data)) + typ + data + struct.pack('>I', zlib.crc32(typ + data) & 0xFFFFFFFF)

    sig = b'\x89PNG\r\n\x1a\n'
    ihdr = struct.pack('>IIBBBBB', width, height, 8, 6, 0, 0, 0)
    idat = zlib.compress(raw_scanlines, 9)
    return sig + chunk(b'IHDR', ihdr) + chunk(b'IDAT', idat) + chunk(b'IEND', b'')


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    targets = [
        (192, 'icon-192.png', True, 3),
        (512, 'icon-512.png', True, 3),
        (512, 'icon-512-maskable.png', False, 2),
        (180, 'apple-touch-icon.png', False, 3),
    ]
    for size, name, rounded, ss in targets:
        (OUT / name).write_bytes(render(size, rounded=rounded, ss=ss))
        print(f'written {name} {size}px')


if __name__ == '__main__':
    main()
