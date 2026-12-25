"""Builds the Upper Mustang props: houses, chortens, mani walls, flags, trees, rocks.

Run: blender --background --factory-startup --python scripts/blender/props.py -- <repo>
Each prop is one mesh with its origin on the ground. Surface texture is added in the
game from the material name (see src/levels/props.js), so no UVs are needed.
"""
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bmesh  # noqa: E402
from mathutils import Vector, noise  # noqa: E402
import common as c  # noqa: E402
from common import box, join, lathe, loft, material, tube  # noqa: E402

REPO = sys.argv[sys.argv.index('--') + 1]
OUT = f'{REPO}/data/build'
rnd = random.Random(7)


def mats():
    c._materials.clear()
    return {k: material(k, *v) for k, v in {
        'Whitewash': ((0.70, 0.65, 0.56), 0.95), 'MudPlaster': ((0.40, 0.28, 0.18), 0.97), 'Stone': ((0.36, 0.30, 0.235), 0.92),
        'Slate': ((0.23, 0.225, 0.22), 0.8), 'Wood': ((0.23, 0.135, 0.07), 0.85), 'DarkWood': ((0.05, 0.032, 0.022), 0.8),
        'Firewood': ((0.30, 0.22, 0.14), 0.95), 'WoodStack': ((0.25, 0.18, 0.115), 0.95), 'BlackPaint': ((0.028, 0.025, 0.025), 0.9), 'RedPaint': ((0.27, 0.05, 0.03), 0.92),
        'OchrePaint': ((0.52, 0.27, 0.06), 0.92), 'GreyPaint': ((0.19, 0.215, 0.24), 0.92), 'Gold': ((0.72, 0.42, 0.1), 0.35, 0.85),
        'Glass': ((0.02, 0.025, 0.03), 0.12), 'BluePaint': ((0.06, 0.18, 0.27), 0.7), 'Metal': ((0.35, 0.36, 0.37), 0.5, 0.8),
        'Bark': ((0.42, 0.38, 0.31), 0.9), 'Rock': ((0.40, 0.31, 0.235), 0.93), 'Twig': ((0.20, 0.145, 0.085), 0.95),
    }.items()} | {
        'Leaf': material('Leaf', (0.55, 0.36, 0.045), 0.8, double=True), 'Scrub': material('Scrub', (0.20, 0.19, 0.095), 0.95, double=True),
        **{f'Cloth{n}': material(f'Cloth{n}', col, 0.9, double=True) for n, col in
           {'White': (0.78, 0.76, 0.7), 'Red': (0.5, 0.035, 0.03), 'Blue': (0.03, 0.12, 0.42), 'Green': (0.03, 0.26, 0.09), 'Yellow': (0.75, 0.46, 0.04)}.items()},
    }


def block(cx, cz, w, d, y0, y1, mat, batter=0.0, bevel=0.03):
    """Upright block whose walls lean inwards by `batter` metres per metre of height."""
    bm = bmesh.new()
    k = batter * (y1 - y0)
    lo = [bm.verts.new(c.P((cx + sx * w / 2, y0, cz + sz * d / 2))) for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    hi = [bm.verts.new(c.P((cx + sx * (w / 2 - k), y1, cz + sz * (d / 2 - k)))) for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    bm.faces.new(lo)
    bm.faces.new(hi)
    for i in range(4):
        bm.faces.new((lo[i], lo[(i + 1) % 4], hi[(i + 1) % 4], hi[i]))
    if bevel:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=1, affect='EDGES')
    return c.finish(bm, 'block', mat, 30)


class Wall:
    """Places parts on one outside wall of a block. u = along the wall, v = up, n = outwards."""

    def __init__(self, cx, cz, w, d, side, batter):
        self.a = {'front': 0, 'left': math.pi / 2, 'back': math.pi, 'right': -math.pi / 2}[side]
        self.o = (cx, cz)
        self.half = (d if side in ('front', 'back') else w) / 2
        self.batter = batter

    def at(self, u, v, n):
        n += self.half - self.batter * v
        s, k = math.sin(self.a), math.cos(self.a)
        return (self.o[0] + k * u + s * n, v, self.o[1] - s * u + k * n)

    def box(self, u, v, n, size, mat, bevel=0.0):
        return box(self.at(u, v, n), size, mat, bevel=bevel, segments=1, rot=(0, self.a, 0))


def window(m, wall, u, v, w=0.85, h=1.05, frame='Wood'):
    out = []
    # Black surround, wider at the foot, as on houses all over the Tibetan plateau
    bm = bmesh.new()
    pts = [(-w / 2 - 0.2, -h / 2 - 0.16), (w / 2 + 0.2, -h / 2 - 0.16), (w / 2 + 0.1, h / 2 + 0.05), (-w / 2 - 0.1, h / 2 + 0.05)]
    front = [bm.verts.new(c.P(wall.at(u + a, v + b, 0.03))) for a, b in pts]
    back = [bm.verts.new(c.P(wall.at(u + a, v + b, -0.08))) for a, b in pts]
    bm.faces.new(front)
    for i in range(4):
        bm.faces.new((front[i], front[(i + 1) % 4], back[(i + 1) % 4], back[i]))
    out.append(c.finish(bm, 'surround', m['BlackPaint'], 30))
    out.append(wall.box(u, v, 0.035, (w, h, 0.02), m['Glass']))
    for du in (-w / 2, 0, w / 2):
        out.append(wall.box(u + du, v, 0.06, (0.07 if du else 0.045, h, 0.07), m[frame]))
    for dv in (-h / 2, h * 0.16, h / 2):
        out.append(wall.box(u, v + dv, 0.06, (w + 0.07, 0.07 if abs(dv) > h * 0.3 else 0.04, 0.075), m[frame]))
    # Little eave on beam ends
    out.append(wall.box(u, v + h / 2 + 0.24, 0.16, (w + 0.5, 0.06, 0.36), m['Slate']))
    n = 6
    for i in range(n):
        out.append(wall.box(u - w / 2 - 0.1 + (w + 0.2) * i / (n - 1), v + h / 2 + 0.16, 0.1, (0.075, 0.09, 0.22), m['RedPaint' if i % 2 else 'Wood']))
    return out


def door(m, wall, u, w=1.05, h=1.95, paint='BluePaint'):
    out = [wall.box(u, h / 2, 0.03, (w, h, 0.05), m[paint])]
    out += [wall.box(u + s * w / 2, h / 2, 0.06, (0.12, h + 0.1, 0.14), m['Wood']) for s in (-1, 1)]
    out += [wall.box(u, h + 0.05, 0.07, (w + 0.4, 0.14, 0.18), m['Wood']), wall.box(u, h / 2, 0.065, (0.03, h, 0.03), m['DarkWood']),
            wall.box(u, 0.05, 0.22, (w + 0.5, 0.18, 0.45), m['Slate'], bevel=0.02)]
    return out


def firewood(m, cx, cz, w, d, y, sides=('front', 'back', 'left', 'right')):
    """Winter fuel stacked on the edge of the flat roof."""
    out = []
    for side in sides:
        wall = Wall(cx, cz, w, d, side, 0)
        length = w if side in ('front', 'back') else d
        n = int(length / 0.17)
        bm = bmesh.new()
        for row in range(3):
            for i in range(n):
                u = -length / 2 + (i + 0.5 + 0.5 * (row % 2)) * length / n
                if u > length / 2 - 0.05 or (row == 2 and rnd.random() < 0.35):
                    continue
                r = rnd.uniform(0.06, 0.088)
                a0, out_n, in_n = rnd.random() * 6, rnd.uniform(0.02, 0.16), -0.42
                yy = y + 0.075 + row * 0.13 + rnd.uniform(-0.015, 0.015)
                ring = lambda nn: [bm.verts.new(c.P(wall.at(u + math.cos(a0 + q * 1.2566) * r, yy + math.sin(a0 + q * 1.2566) * r, nn))) for q in range(5)]
                a, b = ring(out_n), ring(in_n)
                bm.faces.new(a)
                for q in range(5):
                    bm.faces.new((a[q], a[(q + 1) % 5], b[(q + 1) % 5], b[q]))
        out.append(c.finish(bm, 'firewood', m['Firewood'], 0))
        # Plain block behind the ends; from far away it stands in for the whole stack.
        out.append(wall.box(0, y + 0.18, -0.2, (length - 0.06, 0.33, 0.4), m['WoodStack']))
    return out


def roof(m, cx, cz, w, d, y, wood=('front', 'back', 'left', 'right')):
    return [block(cx, cz, w + 0.34, d + 0.34, y - 0.02, y + 0.09, m['Slate'], bevel=0.015),
            block(cx, cz, w + 0.1, d + 0.1, y + 0.08, y + 0.2, m['MudPlaster'], bevel=0.04)] + firewood(m, cx, cz, w, d, y + 0.19, wood)


def roof_flag(m, x, z, y, h=2.6):
    out = [tube([(x, y, z), (x, y + h, z)], 0.028, m['Wood'], sides=6)]
    for i, col in enumerate(('Blue', 'White', 'Red', 'Green', 'Yellow')):
        bm = bmesh.new()
        t = y + h - 0.12 - i * 0.24
        grid = [[bm.verts.new(c.P((x + 0.03 + 0.42 * a / 4, t - 0.23 * b, z))) for a in range(5)] for b in (0, 1)]
        for a in range(4):
            bm.faces.new((grid[0][a], grid[0][a + 1], grid[1][a + 1], grid[1][a]))
        out.append(c.finish(bm, 'flag', m['Cloth' + col], 60, recalc=False))
    return out


def house_a(m):
    B = 0.035
    w, d, h = 9.0, 7.0, 5.7
    p = [block(0, 0, w + 0.25, d + 0.25, -2.6, 0.45, m['Stone']), block(0, 0, w, d, 0, h, m['Whitewash'], B)]
    front, left, back, right = (Wall(0, 0, w, d, s, B) for s in ('front', 'left', 'back', 'right'))
    p += door(m, front, -0.4)
    for u in (-3.0, 0.0, 3.0):
        p += window(m, front, u, 4.1)
    p += window(m, front, 2.8, 1.5, 0.7, 0.8) + window(m, left, -1.4, 4.1) + window(m, left, 1.4, 4.1) + window(m, right, 0.2, 4.0) + window(m, back, -1.5, 4.1, 0.7, 0.8)
    top = 2 * B * h
    p += roof(m, 0, 0, w - top, d - top, h)
    # Red band below the roof
    p.append(block(0, 0, w - top + 0.05, d - top + 0.05, h - 0.42, h - 0.02, m['RedPaint'], 0, 0.01))
    p += roof_flag(m, w / 2 - 0.8, d / 2 - 0.8, h) + roof_flag(m, -w / 2 + 0.8, -d / 2 + 0.8, h)
    return p


def house_b(m):
    B = 0.03
    w, d, h = 7.4, 5.6, 3.05
    p = [block(0, 0, w + 0.2, d + 0.2, -2.4, 0.3, m['Stone']), block(0, 0, w, d, 0, h, m['Whitewash'], B)]
    front, left = Wall(0, 0, w, d, 'front', B), Wall(0, 0, w, d, 'left', B)
    p += door(m, front, 1.9, paint='DarkWood') + window(m, front, -0.2, 1.65) + window(m, front, -2.3, 1.65) + window(m, left, 0, 1.7, 0.7, 0.75)
    p += roof(m, 0, 0, w - 2 * B * h, d - 2 * B * h, h)
    p += roof_flag(m, -w / 2 + 0.6, d / 2 - 0.6, h, 2.2)
    # Notched log ladder
    p.append(tube([(w / 2 + 0.75, -0.1, 1.2), (w / 2 + 0.05, 3.5, 1.2)], 0.1, m['Wood'], sides=7))
    p += [box((w / 2 + 0.72 - 0.7 * i / 9, 0.25 + 3.2 * i / 9, 1.2), (0.12, 0.05, 0.3), m['Wood'], bevel=0, rot=(0, 0, 0)) for i in range(9)]
    return p


def house_c(m):
    B = 0.035
    p = [block(0, 0, 11.2, 6.7, -2.6, 0.4, m['Stone']), block(-2.6, 0, 5.8, 6.5, 0, 5.4, m['MudPlaster'], B), block(3.0, 0, 5.4, 6.4, 0, 2.95, m['Whitewash'], B)]
    f1, f2, l1 = Wall(-2.6, 0, 5.8, 6.5, 'front', B), Wall(3.0, 0, 5.4, 6.4, 'front', B), Wall(-2.6, 0, 5.8, 6.5, 'right', B)
    p += window(m, f1, -1.3, 3.9) + window(m, f1, 1.3, 3.9) + door(m, f1, 0.6, paint='RedPaint') + window(m, f2, 0.9, 1.6) + window(m, l1, 0, 3.9)
    p += roof(m, -2.6, 0, 5.8 - 0.38, 6.5 - 0.38, 5.4) + roof(m, 3.0, 0, 5.4 - 0.2, 6.4 - 0.2, 2.95, ('front', 'back', 'left'))
    p += [tube([(x, 2.9, -2.4), (x, 4.6, -2.4)], 0.06, m['Wood'], sides=6) for x in (1.2, 3.0, 4.8)] + [box((3.0, 4.66, -2.0), (4.4, 0.12, 1.7), m['Wood'], bevel=0.01)]
    return p + roof_flag(m, -4.7, 2.4, 5.4)


def chorten(m):
    """Mustang-style stupa: stepped base, painted body, dome, and thirteen-ring spire."""
    p = [block(0, 0, 5.4, 5.4, -1.6, 0.55, m['Stone']), block(0, 0, 4.7, 4.7, 0.5, 0.95, m['Whitewash']),
         block(0, 0, 4.1, 4.1, 0.95, 2.35, m['OchrePaint'], 0.015)]
    for side in ('front', 'left', 'back', 'right'):
        w = Wall(0, 0, 4.1, 4.1, side, 0)
        for i, col in enumerate(('RedPaint', 'Whitewash', 'GreyPaint', 'Whitewash', 'RedPaint', 'Whitewash', 'GreyPaint')):
            p.append(w.box(-1.62 + i * 0.54, 1.65, 0.0, (0.27, 1.38, 0.05), m[col]))
    p += [block(0, 0, 4.6, 4.6, 2.35, 2.52, m['Slate']), block(0, 0, 4.2, 4.2, 2.52, 2.72, m['RedPaint'])]
    for i in range(4):
        s = 3.7 - i * 0.42
        p.append(block(0, 0, s, s, 2.72 + i * 0.24, 2.96 + i * 0.24, m['Whitewash']))
    p.append(lathe((0, 3.68, 0), [(0, 0), (0.86, 0), (0.92, 0.08), (1.08, 0.75), (1.1, 1.1), (0.98, 1.38), (0.66, 1.56), (0, 1.6)], m['Whitewash'], axis='y', steps=32))
    p.append(lathe((0, 3.68, 0), [(1.09, 0.72), (1.13, 0.74), (1.145, 0.95), (1.1, 0.97)], m['OchrePaint'], axis='y', steps=32))
    p += [block(0, 0, 0.92, 0.92, 5.22, 5.72, m['OchrePaint']), block(0, 0, 1.16, 1.16, 5.72, 5.82, m['RedPaint'])]
    rings = [(0, 0)]
    for i in range(13):
        r = 0.42 - i * 0.026
        rings += [(r, i * 0.125), (r, i * 0.125 + 0.08), (r * 0.8, i * 0.125 + 0.09), (r * 0.8, i * 0.125 + 0.125)]
    p.append(lathe((0, 5.82, 0), rings + [(0, 1.63)], m['RedPaint'], axis='y', steps=18))
    p.append(lathe((0, 7.42, 0), [(0, 0), (0.42, 0), (0.44, 0.06), (0.1, 0.16), (0.07, 0.3), (0.14, 0.4), (0.14, 0.5), (0, 0.68)], m['Gold'], axis='y', steps=18))
    return p


def small_chorten(m):
    p = [block(0, 0, 2.5, 2.5, -1.2, 0.5, m['Stone']), block(0, 0, 2.0, 2.0, 0.5, 1.45, m['Whitewash'], 0.02), block(0, 0, 2.3, 2.3, 1.45, 1.56, m['Slate']),
         block(0, 0, 1.75, 1.75, 1.56, 1.72, m['RedPaint']), block(0, 0, 1.45, 1.45, 1.72, 1.9, m['Whitewash'])]
    p.append(lathe((0, 1.9, 0), [(0, 0), (0.5, 0), (0.62, 0.42), (0.62, 0.62), (0.45, 0.86), (0, 0.94)], m['Whitewash'], axis='y', steps=26))
    p.append(block(0, 0, 0.5, 0.5, 2.8, 3.06, m['OchrePaint']))
    p.append(lathe((0, 3.06, 0), [(0, 0), (0.22, 0), (0.07, 0.75), (0.2, 0.78), (0.2, 0.84), (0.05, 0.92), (0, 1.12)], m['RedPaint'], axis='y', steps=16))
    return p


def mani_wall(m):
    p = [block(0, 0, 1.5, 10, -1.2, 1.1, m['Stone'], 0.05), block(0, 0, 1.62, 10.2, 1.08, 1.2, m['Whitewash']), block(0, 0, 1.0, 9.6, 1.18, 1.42, m['Stone'], 0.3)]
    for s in (1, -1):
        z = -4.8
        while z < 4.75:
            w, h = rnd.uniform(0.28, 0.55), rnd.uniform(0.4, 0.78)
            p.append(box((s * 0.79, 0.42 + h / 2 - 0.08, z + w / 2), (0.07, h, w - 0.03), m[rnd.choice(('Slate', 'Slate', 'Slate', 'GreyPaint', 'RedPaint', 'OchrePaint'))], bevel=0.025, segments=1,
                         rot=(rnd.uniform(-0.05, 0.05), 0, s * 0.1)))
            z += w
    p += [box((rnd.uniform(-0.3, 0.3), 1.47, z), (rnd.uniform(0.4, 0.7), 0.07, rnd.uniform(0.4, 0.8)), m['Slate'], bevel=0.02, segments=1, rot=(0, rnd.random() * 3, 0)) for z in [-4.2 + i * 0.85 for i in range(11)]]
    return p


def stone(bm, at, size, seed, sub=1):
    r = bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=0.5)
    for v in r['verts']:
        n = v.co.normalized()
        q = n * 1.3 + Vector((seed * 7.3, seed * 1.7, 0))
        k = 1 + 0.42 * noise.noise(q) + 0.18 * noise.noise(q * 2.6)
        # Flattened planes make it look broken, not melted.
        k = min(k, *(0.92 / max(0.25, n.dot(d)) for d in PLANES[seed % 3]))
        p = Vector((n.x * size[0], n.y * size[2], n.z * size[1])) * 0.5 * k
        if sub > 2:
            p += n * noise.noise(q * 7) * 0.03 * min(size)
        v.co = c.P(at) + p


PLANES = [[Vector(v).normalized() for v in ((1, .3, .5), (-.6, .8, .2), (-.3, -1, .4), (.2, .1, 1), (.5, -.7, -.2))],
          [Vector(v).normalized() for v in ((.8, -.5, .3), (-1, .1, .5), (.1, 1, .3), (-.3, -.2, 1))],
          [Vector(v).normalized() for v in ((1, 1, .2), (-.8, -.5, .6), (.4, -1, .1), (-.5, .9, .5), (.3, 0, 1))]]


def rocks(m, seed, sub, size):
    bm = bmesh.new()
    stone(bm, (0, size[1] * 0.22, 0), size, seed, sub)
    return [c.finish(bm, 'rock', m['Rock'], 38 if sub > 2 else 0)]


def stone_wall(m):
    p = [block(0, 0, 0.5, 4.1, -0.9, 0.78, m['Stone'], 0.04, 0.05)]
    bm = bmesh.new()
    z = -2.0
    i = 0
    while z < 2.0:
        l = rnd.uniform(0.22, 0.42)
        stone(bm, (rnd.uniform(-0.05, 0.05), 0.84, z + l / 2), (rnd.uniform(0.42, 0.62), rnd.uniform(0.2, 0.34), l * 1.25), i)
        z += l
        i += 1
    return p + [c.finish(bm, 'caps', m['Rock'], 0)]


def flag_pole(m):
    """Darchor: tall pole with one long vertical prayer flag."""
    p = [tube([(0, -0.8, 0), (0, 4, 0), (0, 8.2, 0)], [0.075, 0.06, 0.04], m['Wood'], sides=8),
         lathe((0, 8.2, 0), [(0, 0), (0.1, 0.02), (0.1, 0.1), (0.04, 0.16), (0, 0.4)], m['Gold'], axis='y', steps=12)]
    bm = bmesh.new()
    for i in range(9):
        a = i * 0.7
        stone(bm, (math.cos(a) * 0.35, 0.1, math.sin(a) * 0.35), (0.5, 0.35, 0.45), i)
    p.append(c.finish(bm, 'foot', m['Rock'], 0))
    for col, y0, y1 in (('White', 1.9, 7.3), ('Red', 7.3, 7.6), ('Blue', 7.6, 7.9)):
        bm = bmesh.new()
        rows = max(1, int((y1 - y0) / 0.22))
        g = [[bm.verts.new(c.P((0.05 + 0.62 * a / 6, y0 + (y1 - y0) * b / rows, 0))) for a in range(7)] for b in range(rows + 1)]
        for b in range(rows):
            for a in range(6):
                bm.faces.new((g[b][a], g[b][a + 1], g[b + 1][a + 1], g[b + 1][a]))
        p.append(c.finish(bm, 'cloth', m['Cloth' + col], 60, recalc=False))
    return p


def poplar(m, seed, leaves):
    r = random.Random(seed)
    H = 10.5
    p = [tube([(0, -0.5, 0), (0.06, 3, 0.03), (-0.05, 7, 0.04), (0.02, H, 0)], [0.17, 0.12, 0.07, 0.015], m['Bark'], sides=7, per=3)]
    tips = []
    for i in range(30):
        y = 1.5 + (H - 2.3) * (i / 30) ** 0.9
        a = i * 2.4 + r.random()
        l = (1.5 - 0.95 * (y / H) ** 1.5) * r.uniform(0.7, 1.1)
        end = (math.cos(a) * l * 0.62, y + l * 1.35, math.sin(a) * l * 0.62)
        p.append(tube([(0, y, 0), (math.cos(a) * l * 0.4, y + l * 0.55, math.sin(a) * l * 0.4), end], [0.032, 0.02, 0.006], m['Bark'], sides=3, per=2))
        tips.append(((0, y, 0), end))
    bm = bmesh.new()
    for _ in range(leaves):
        a, b = r.choice(tips)
        t = r.uniform(0.25, 1.12)
        o = Vector([a[k] + (b[k] - a[k]) * t + r.gauss(0, 0.17) for k in range(3)])
        n = Vector((r.gauss(0, 1), r.gauss(0, 0.6), r.gauss(0, 1))).normalized()
        u = n.cross(Vector((0.3, 1, 0.2))).normalized()
        v = n.cross(u)
        s = r.uniform(0.09, 0.17)
        bm.faces.new([bm.verts.new(c.P(o + u * x * s + v * y * s)) for x, y in ((0, -1.1), (0.75, 0), (0, 1.1), (-0.75, 0))])
    return p + [c.finish(bm, 'leaves', m['Leaf'], 0, recalc=False)]


def shrub(m):
    r = random.Random(3)
    bm = bmesh.new()
    leaf = bmesh.new()
    for _ in range(46):
        a, e, l = r.random() * 6.283, r.uniform(0.35, 1.35), r.uniform(0.3, 0.55)
        d = Vector((math.cos(a) * math.cos(e), math.sin(e), math.sin(a) * math.cos(e)))
        s = d.cross(Vector((0, 1, 0.1))).normalized() * 0.008
        o = Vector((r.gauss(0, 0.08), -0.03, r.gauss(0, 0.08)))
        bm.faces.new([bm.verts.new(c.P(q)) for q in (o - s, o + s, o + d * l)])
        for _ in range(3):
            q = o + d * l * r.uniform(0.45, 1.05) + Vector((r.gauss(0, 0.03), r.gauss(0, 0.03), r.gauss(0, 0.03)))
            u = Vector((r.gauss(0, 1), r.gauss(0, 1), r.gauss(0, 1))).normalized() * 0.042
            w = u.cross(d).normalized() * 0.022
            leaf.faces.new([leaf.verts.new(c.P(k)) for k in (q - u, q + w, q + u, q - w)])
    m['Twig'].use_backface_culling = False
    return [c.finish(bm, 'twigs', m['Twig'], 0, recalc=False), c.finish(leaf, 'leaves', m['Scrub'], 0, recalc=False)]


def power_pole(m):
    p = [tube([(0, -1, 0), (0, 7.4, 0)], [0.12, 0.085], m['Wood'], sides=8, per=1), box((0, 6.9, 0), (1.5, 0.1, 0.09), m['Wood'], bevel=0)]
    return p + [lathe((x, 6.95, 0), [(0, 0), (0.04, 0), (0.045, 0.06), (0.02, 0.14), (0, 0.14)], m['Whitewash'], axis='y', steps=8) for x in (-0.65, 0, 0.65)]


def build(name, makers, m):
    """Writes art/<name>.blend for browsing and data/build/<name>.glb for the game."""
    import bpy
    os.makedirs(OUT, exist_ok=True)
    objects = [join(make(m), key) for key, make in makers.items()]
    for i, o in enumerate(objects):
        o.location = c.P(((i % 6) * 14, 0, (i // 6) * 14))
    bpy.ops.wm.save_as_mainfile(filepath=f'{REPO}/art/{name}.blend', compress=True)
    for o in objects:
        o.location = (0, 0, 0)
    c.export(objects, f'{OUT}/{name}.glb')
    for o in objects:
        print('PROP', o.name, sum(len(p.vertices) - 2 for p in o.data.polygons), len(o.data.materials))


PROPS = {
    'house_a': house_a, 'house_b': house_b, 'house_c': house_c, 'chorten': chorten, 'small_chorten': small_chorten, 'mani_wall': mani_wall,
    'stone_wall': stone_wall, 'flag_pole': flag_pole, 'poplar_a': lambda m: poplar(m, 1, 1500), 'poplar_b': lambda m: poplar(m, 2, 1150), 'shrub': shrub, 'power_pole': power_pole,
    'boulder_a': lambda m: rocks(m, 0, 3, (1.5, 1.05, 1.2)), 'boulder_b': lambda m: rocks(m, 1, 3, (1.2, 1.2, 1.3)), 'boulder_c': lambda m: rocks(m, 2, 3, (1.7, 0.8, 1.1)),
    'stone_a': lambda m: rocks(m, 0, 1, (0.24, 0.13, 0.19)), 'stone_b': lambda m: rocks(m, 4, 1, (0.17, 0.12, 0.2)),
}

if __name__ == '__main__':
    c.reset()
    build('mustang-props', PROPS, mats())
