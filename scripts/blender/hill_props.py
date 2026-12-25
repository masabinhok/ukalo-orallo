"""Builds the props of Nagarkot and Thorong La: view tower, hotels, stone lodge, pass sign, markers, snowy rocks.

Run: blender --background --factory-startup --python scripts/blender/hill_props.py -- <repo>
"""
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bmesh  # noqa: E402
import common as c  # noqa: E402
from common import box, material, tube  # noqa: E402
import highway_props as hw  # noqa: E402
from highway_props import TWO, gable, km_stone, lettering, levels, shutter, tin_roof  # noqa: E402
from props import Wall, block, build, stone  # noqa: E402


def mats():
    m = hw.mats()
    for k, v in {'Snow': ((0.80, 0.83, 0.88), 0.8), 'Steel': ((0.30, 0.31, 0.32), 0.5, 0.6), 'SteelRed': ((0.36, 0.07, 0.04), 0.6, 0.3), 'Pane': ((0.05, 0.075, 0.09), 0.15), 'Marker': ((0.75, 0.27, 0.02), 0.8), 'Slab': ((0.30, 0.27, 0.235), 0.93),
                 'PaintBlue': ((0.03, 0.12, 0.30), 0.7), 'Orange': ((0.52, 0.24, 0.10), 0.95)}.items():
        m[k] = material(k, *v)
    return m


def view_tower(m, level):
    """A steel frame with three decks and stairs that turn back and forth: everybody climbs it at sunrise."""
    near = level == 'near'
    H, W, top = (3.4, 6.8, 10.2), 2.3, 1.75
    side = lambda y: W + (top - W) * y / H[-1]
    p = [block(0, 0, 6.6, 6.6, -3, 0.18, m['Concrete'], bevel=0.03 if near else 0)]
    for sx in (-1, 1):
        for sz in (-1, 1):
            p.append(tube([(sx * W, 0.1, sz * W), (sx * top, H[-1], sz * top)], 0.09, m['SteelRed'], sides=6 if near else 4, per=1))
    for i, y in enumerate(H):
        s = side(y) + 0.45
        p.append(box((0, y, 0), (2 * s, 0.09, 2 * s), m['Steel'], bevel=0))
        for a in range(4):
            q = a * math.pi / 2
            at = lambda u, h: (math.cos(q) * u + math.sin(q) * s, y + h, -math.sin(q) * u + math.cos(q) * s)
            for h in (0.55, 1.08) if near else (1.08,):
                p.append(tube([at(-s, h), at(s, h)], 0.024, m['PaintYellow'], sides=5 if near else 3, per=1))
            if near:
                p += [tube([at(-s + 2 * s * k / 5, 0), at(-s + 2 * s * k / 5, 1.08)], 0.02, m['PaintYellow'], sides=4, per=1) for k in range(5)]
        # Cross braces under every deck.
        y0 = H[i - 1] if i else 0.1
        for a in range(4):
            q = a * math.pi / 2
            pt = lambda u, yy: (math.cos(q) * u * side(yy) + math.sin(q) * side(yy), yy, -math.sin(q) * u * side(yy) + math.cos(q) * side(yy))
            p += [tube([pt(-1, y0), pt(1, y)], 0.03, m['SteelRed'], sides=4, per=1), tube([pt(1, y0), pt(-1, y)], 0.03, m['SteelRed'], sides=4, per=1)]
        if near:
            for k in range(14):
                t = (k + 0.5) / 14
                p.append(box(((-1) ** i * (-1.2 + 2.4 * t), y0 + (y - y0) * t, (-1) ** i * 0.7), (0.26, 0.04, 0.8), m['Steel'], bevel=0))
    p += [tube([(0, H[-1], 0), (0, H[-1] + 4.2, 0)], 0.04, m['Steel'], sides=5, per=1)]
    return p


def hotel(m, level, tall, wall, trim):
    """A hill hotel: concrete frame, balconies that all look at the mountains, tank on the roof."""
    near = level == 'near'
    w, d, s = 11, 8.4, 3.0
    p = [block(0, 0, w + 0.6, d + 0.6, -7, 0.2, m['Stone'], bevel=0.03 if near else 0), block(0, -0.6, w, d - 1.2, 0.2, tall * s + 0.2, m[wall], bevel=0)]
    front, back, left, right = (Wall(0, -0.6, w, d - 1.2, side, 0) for side in ('front', 'back', 'left', 'right'))
    for f in range(tall):
        y = 0.2 + f * s
        p.append(box((0, y + s, 0), (w + 0.3, 0.2, d + 0.3), m['Concrete'], bevel=0))
        for k in range(4):
            u = -w / 2 + w * (k + 0.5) / 4
            p.append(front.box(u, y + 1.15, 0.02, (1.9, 2.1, 0.05), m['Pane']))
            if near:
                p += [front.box(u + q, y + 1.15, 0.05, (0.07, 2.1, 0.06), m[trim]) for q in (-0.95, 0, 0.95)]
            if k < 3:
                p.append(back.box(-w / 2 + w * (k + 0.5) / 3, y + 1.6, 0.02, (1.2, 1.2, 0.05), m['Pane']))
        for wall_ in (left, right):
            p.append(wall_.box(0, y + 1.6, 0.02, (1.1, 1.2, 0.05), m['Pane']))
        if f:
            for h in (0.35, 0.68, 1.0) if near else (1.0,):
                p.append(tube([(-w / 2, y + h, d / 2 + 0.08), (w / 2, y + h, d / 2 + 0.08)], 0.026, m[trim], sides=5 if near else 3, per=1))
            if near:
                p += [tube([(-w / 2 + w * k / 16, y, d / 2 + 0.08), (-w / 2 + w * k / 16, y + 1.0, d / 2 + 0.08)], 0.018, m[trim], sides=4, per=1) for k in range(17)]
    p += [box((x, tall * s / 2 + 0.2, d / 2 - 0.12), (0.26, tall * s, 0.26), m['Concrete'], bevel=0) for x in (-w / 2 + 0.13, -w / 4, 0, w / 4, w / 2 - 0.13)]
    y = tall * s + 0.3
    p += [box((x, y + 0.45, z), (sx, 0.9, sz), m[wall], bevel=0) for x, z, sx, sz in ((0, d / 2, w + 0.2, 0.14), (0, -d / 2, w + 0.2, 0.14), (-w / 2, 0, 0.14, d), (w / 2, 0, 0.14, d))]
    p += [block(-3.2, -1.8, 3, 3, y, y + 2.5, m[wall], bevel=0), tube([(-3.2, y + 2.6, -1.8), (-3.2, y + 3.9, -1.8)], [0.62, 0.58], m['PaintBlack'], sides=12 if near else 6, per=1)]
    return p


def lodge(m, level):
    """A long low lodge of dry stone under sheet metal held down with stones; snow lies on the lee side."""
    near = level == 'near'
    w, d, h = 13, 5.2, 2.6
    p = [block(0, 0, w + 0.8, d + 2.2, -3, 0.12, m['OldStone'], bevel=0.04 if near else 0), block(0, 0, w, d, 0, h, m['OldStone'], 0.02, bevel=0.03 if near else 0), gable(m, w - 0.1, d, h - 0.02, h + 0.95, 'Timber')]
    p += tin_roof(m, w, d, h, h + 1.0, 'PaintBlue', 0.4, 34 if near else 0)
    # The roof falls 1 m over half the depth.
    fall = 1.0 / (d / 2)
    bm = bmesh.new()
    n = 26
    rows = [[bm.verts.new(c.P((-w / 2 - 0.35 + (w + 0.7) * i / n, h + 1.0 - fall * z + up, -z))) for z, up in ((-0.05 + 0.04 * math.sin(i * 1.9), 0.05), (0.7, 0.17), (1.5, 0.19), (2.5 + 0.28 * math.sin(i * 0.9) + 0.12 * math.sin(i * 2.3), 0.13), (2.62 + 0.28 * math.sin(i * 0.9) + 0.12 * math.sin(i * 2.3), 0.03))] for i in range(n + 1)]
    for a, b in zip(rows, rows[1:]):
        for k in range(4):
            bm.faces.new((a[k], a[k + 1], b[k + 1], b[k]))
    p.append(c.finish(bm, 'snow', m['Snow'], 60))
    front, back = Wall(0, 0, w, d, 'front', 0.02), Wall(0, 0, w, d, 'back', 0.02)
    for u in (-5, -2.6, 2.2, 4.8):
        p += shutter(m, front, u, 1.45, 0.75, 0.8, 'BlueTimber') if near else [front.box(u, 1.45, 0.02, (0.9, 0.9, 0.05), m['Shade'])]
    p += [front.box(-0.2, 1.0, 0.03, (1.0, 1.95, 0.08), m['BlueTimber'])]
    if near:
        p += [front.box(-0.2 + s * 0.56, 1.0, 0.05, (0.1, 2.05, 0.12), m['Timber']) for s in (-1, 1)]
        p += [box((x, 0.42, d / 2 + 0.45), (1.9, 0.07, 0.36), m['Timber'], bevel=0) for x in (-3.8, 3.4)] + [box((x + s * 0.7, 0.24, d / 2 + 0.45), (0.08, 0.34, 0.3), m['Timber'], bevel=0) for x in (-3.8, 3.4) for s in (-1, 1)]
        st = bmesh.new()
        for i in range(16):
            stone(st, (-6 + i * 0.8, h + 0.42 + 0.1 * (i % 2), d / 2 - 0.95 + 0.25 * (i % 3)), (0.28, 0.16, 0.24), i)
        p.append(c.finish(st, 'stones', m['Rock'], 0))
        p.append(tube([(4.6, h + 0.6, -0.4), (4.6, h + 1.75, -0.4)], 0.08, m['Tin'], sides=8, per=1))
    return p


def heap(m, r, h, count, seed, cap=True):
    """Loose stones piled into a cone."""
    rnd = random.Random(seed)
    bm = bmesh.new()
    for i in range(count):
        t = i / count
        a, q = rnd.uniform(0, 6.28), r * (1 - t) * rnd.uniform(0.55, 1)
        stone(bm, (math.cos(a) * q, h * t, math.sin(a) * q), (rnd.uniform(0.3, 0.55), rnd.uniform(0.2, 0.32), rnd.uniform(0.28, 0.5)), i)
    return c.finish(bm, 'heap', m['Rock'], 0)


def pass_sign(m, level):
    p = [heap(m, 1.7, 1.0, 70 if level == 'near' else 24, 5), block(0, 0, 2.2, 2.2, -1.5, 0.35, m['Rock'], 0.3, 0.1)]
    p += [tube([(s * 1.0, 0, 0), (s * 1.0, 2.75, 0)], 0.055, m['Timber'], sides=6, per=1) for s in (-1, 1)]
    p += [box((0, 2.12, 0), (2.5, 1.15, 0.07), m['PaintBlue'], bevel=0.01), box((0, 2.12, 0), (2.62, 1.27, 0.05), m['Timber'], bevel=0.01)]
    return p + lettering(m, (('THORONG LA', 2.32, 0.27), ('5416 m', 1.98, 0.27), ('Welcome to the pass', 1.72, 0.14)), 0.038, 'Paint')


def cairn(m):
    return [heap(m, 0.75, 1.3, 34, 9), block(0, 0, 0.9, 0.9, -0.6, 0.5, m['Rock'], 0.4, 0.05)]


def trail_pole(m):
    return [tube([(0, -0.6, 0), (0, 2.0, 0)], 0.035, m['Marker'], sides=6, per=1), tube([(0, 1.55, 0), (0, 1.8, 0)], 0.038, m['PaintBlack'], sides=6, per=1)]


def snow_rock(m, seed, size, level):
    """A boulder with snow on top."""
    a, b = bmesh.new(), bmesh.new()
    sub = 3 if level == 'near' else 1
    stone(a, (0, size[1] * 0.22, 0), size, seed, sub)
    stone(b, (0.02, size[1] * 0.35, 0.03), (size[0] * 0.9, size[1] * 0.94, size[2] * 0.9), seed, sub)
    return [c.finish(a, 'rock', m['Rock'], 38), c.finish(b, 'cap', m['Snow'], 60)]


PROPS = {
    **levels('view_tower', view_tower, TWO),
    **levels('hotel_a', lambda m, l: hotel(m, l, 4, 'Lime', 'BlueTimber'), TWO), **levels('hotel_b', lambda m, l: hotel(m, l, 3, 'Orange', 'Timber'), TWO), **levels('hotel_c', lambda m, l: hotel(m, l, 5, 'Clay', 'Paint'), TWO),
    **{f'nkm_{n}': (lambda m, n=n: km_stone(m, n, 'NAGARKOT', 0.066)) for n in (1, 2, 3, 4)},
    **levels('lodge', lodge, TWO), **levels('pass_sign', pass_sign, TWO), 'cairn': cairn, 'trail_pole': trail_pole,
    **levels('snow_rock_a', lambda m, l: snow_rock(m, 0, (1.5, 1.05, 1.2), l), TWO), **levels('snow_rock_b', lambda m, l: snow_rock(m, 1, (1.2, 1.2, 1.3), l), TWO), **levels('snow_rock_c', lambda m, l: snow_rock(m, 2, (1.7, 0.8, 1.1), l), TWO),
}

if __name__ == '__main__':
    c.reset()
    build('hill-props', PROPS, mats())
