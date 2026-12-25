"""Builds the BP Highway props: forest, hill houses, tea house, road furniture and the fort ruins.

Run: blender --background --factory-startup --python scripts/blender/highway_props.py -- <repo>
A name ending in __mid or __low is the same prop with less detail, for further away.
Plants are opaque shapes, not see-through pictures: layered transparent leaves are what
slows down a small graphics chip.
"""
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bmesh  # noqa: E402
from mathutils import Vector, noise  # noqa: E402
import common as c  # noqa: E402
from common import box, lathe, material, tube  # noqa: E402
from props import Wall, block, build, stone  # noqa: E402

rnd = random.Random(11)


def mats():
    c._materials.clear()
    m = {k: material(k, *v) for k, v in {
        'Lime': ((0.66, 0.62, 0.54), 0.95), 'Clay': ((0.40, 0.17, 0.085), 0.96), 'Concrete': ((0.36, 0.35, 0.32), 0.93), 'Tin': ((0.22, 0.26, 0.29), 0.6, 0.2),
        'RustTin': ((0.33, 0.19, 0.12), 0.75, 0.2), 'Timber': ((0.20, 0.125, 0.07), 0.85), 'BlueTimber': ((0.05, 0.19, 0.30), 0.75), 'GreenTimber': ((0.05, 0.20, 0.13), 0.75),
        'Shade': ((0.022, 0.02, 0.018), 0.95), 'Paint': ((0.72, 0.71, 0.67), 0.8), 'PaintBlack': ((0.03, 0.03, 0.03), 0.8), 'PaintYellow': ((0.66, 0.40, 0.04), 0.8),
        'Stone': ((0.33, 0.30, 0.25), 0.92), 'OldStone': ((0.29, 0.275, 0.215), 0.95), 'Rock': ((0.33, 0.29, 0.23), 0.93),
        'Trunk': ((0.20, 0.155, 0.115), 0.93), 'PineTrunk': ((0.27, 0.155, 0.095), 0.93),
    }.items()}
    for k, col in {'CrownSal': (0.105, 0.165, 0.034), 'CrownChilaune': (0.070, 0.125, 0.030), 'CrownPine': (0.080, 0.130, 0.045), 'CrownBush': (0.125, 0.175, 0.040),
                   'CrownBanana': (0.165, 0.27, 0.045), 'Blade': (0.20, 0.215, 0.065), 'ClothRed': (0.5, 0.035, 0.03), 'ClothBlue': (0.03, 0.12, 0.42)}.items():
        m[k] = material(k, col, 0.9, double=True)
    return m


# --- Plants --------------------------------------------------------------------------------------
def blob(bm, at, r, ry, seed, sub, rough=1.0):
    for v in bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1)['verts']:
        n = v.co.normalized()
        k = 1 + 0.38 * noise.noise(n * 1.7 * rough + Vector((seed * 3.1, seed * 1.3, 0))) * rough ** 0.5
        v.co = c.P((at[0] + n.x * r * k, at[1] + n.z * ry * k, at[2] + n.y * r * k))


def leaf(bm, at, out, size, slim, r):
    """One pointed leaf spray lying across `out`, facing outwards."""
    n = (out + Vector((r.gauss(0, 0.45), r.gauss(0, 0.45), r.gauss(0, 0.45)))).normalized()
    u = n.cross(Vector((r.gauss(0, 1), r.gauss(0, 1), r.gauss(0, 1)))).normalized()
    v = n.cross(u)
    q = [bm.verts.new(c.P(at + u * x * size * slim + v * y * size)) for x, y in ((0, -1), (0.8, 0.1), (0, 1), (-0.8, -0.1))]
    f = bm.faces.new(q)
    f.normal_update()
    if f.normal.dot(c.P(n)) < 0:
        f.normal_flip()


def crown(m, mat, clumps, seed, level, leaves, size, slim):
    """clumps = (x, y, z, radius, half height)."""
    r = random.Random(seed)
    bm = bmesh.new()
    if level == 'low':
        lo, hi = [min(q[k] - q[3 if k != 1 else 4] for q in clumps) for k in range(3)], [max(q[k] + q[3 if k != 1 else 4] for q in clumps) for k in range(3)]
        blob(bm, [(a + b) / 2 for a, b in zip(lo, hi)], (hi[0] - lo[0] + hi[2] - lo[2]) / 4.2, (hi[1] - lo[1]) / 2, seed, 2, 2.2)
        return c.finish(bm, 'crown', m[mat], 180)
    for i, (x, y, z, R, ry) in enumerate(clumps):
        blob(bm, (x, y, z), R * 0.9, ry * 0.9, seed + i, 2 if level == 'near' else 1)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    n = leaves if level == 'near' else leaves // 5
    grow = 1 if level == 'near' else 2.1
    weight = [q[3] ** 2 for q in clumps]
    for _ in range(n):
        x, y, z, R, ry = r.choices(clumps, weight)[0]
        d = Vector((r.gauss(0, 1), r.gauss(0.15, 1), r.gauss(0, 1))).normalized()
        k = r.uniform(0.78, 1.12)
        leaf(bm, Vector((x + d.x * R * k, y + d.y * ry * k, z + d.z * R * k)), d, size * grow * r.uniform(0.7, 1.25), slim, r)
    return c.finish(bm, 'crown', m[mat], 60, recalc=False)


def broadleaf(m, seed, level, H, spread, mat, leaves):
    r = random.Random(seed)
    sides, per = {'near': (7, 3), 'mid': (4, 1), 'low': (3, 1)}[level]
    lean = r.uniform(-0.3, 0.3)
    p = [tube([(0, -0.8, 0), (lean * 0.4, H * 0.3, 0.05), (lean, H * 0.62, -0.1)], [0.26, 0.17, 0.09], m['Trunk'], sides=sides, per=per)]
    clumps = [(lean, H * 0.82, 0, spread * 0.55, H * 0.17)]
    for i in range(7):
        a = i * 2.4 + r.random()
        y = H * r.uniform(0.36, 0.74)
        o = spread * r.uniform(0.45, 0.72)
        q = (math.cos(a) * o + lean * 0.6, y, math.sin(a) * o)
        clumps.append((*q, spread * r.uniform(0.42, 0.6), H * r.uniform(0.12, 0.17)))
        if level == 'near':
            p.append(tube([(lean * 0.6, y - H * 0.2, 0), (q[0] * 0.6, y - H * 0.08, q[2] * 0.6), q], [0.08, 0.05, 0.02], m['Trunk'], sides=4, per=2))
    return p + [crown(m, mat, clumps, seed, level, leaves, 0.42, 0.75)]


def pine(m, seed, level, H, leaves):
    """Chir pine: a tall bare trunk with an open, layered crown of long needles."""
    r = random.Random(seed)
    sides, per = {'near': (7, 2), 'mid': (4, 1), 'low': (3, 1)}[level]
    p = [tube([(0, -0.8, 0), (0.12, H * 0.5, 0), (0, H * 0.97, 0.05)], [0.24, 0.16, 0.04], m['PineTrunk'], sides=sides, per=per)]
    clumps = [(0, H * 0.96, 0, 0.75, 0.9)]
    for i in range(13):
        t = i / 12
        a = i * 2.4 + r.random() * 0.7
        y = H * (0.46 + 0.46 * t)
        o = (2.35 - 1.55 * t) * r.uniform(0.75, 1.1)
        q = (math.cos(a) * o, y + 0.3, math.sin(a) * o)
        clumps.append((*q, 0.95 - 0.3 * t, 0.42))
        if level == 'near':
            p.append(tube([(0, y - 0.35, 0), q], [0.05, 0.02], m['PineTrunk'], sides=3, per=1))
    return p + [crown(m, 'CrownPine', clumps, seed, level, leaves, 0.5, 0.5)]


def bush(m, seed, level):
    r = random.Random(seed)
    clumps = [(r.uniform(-0.5, 0.5), r.uniform(0.35, 0.7), r.uniform(-0.5, 0.5), r.uniform(0.4, 0.62), r.uniform(0.32, 0.5)) for _ in range(3)]
    return [crown(m, 'CrownBush', clumps, seed, level, 130, 0.22, 0.75)]


def grass(m):
    r = random.Random(5)
    bm = bmesh.new()
    for i in range(16):
        a, l = i * 2.4, r.uniform(0.28, 0.62)
        o = Vector((math.cos(a), 0, math.sin(a))) * r.uniform(0.02, 0.16)
        d = Vector((math.cos(a) * r.uniform(0.2, 0.6), 1, math.sin(a) * r.uniform(0.2, 0.6))).normalized() * l
        s = Vector((-math.sin(a), 0, math.cos(a))) * 0.016
        bm.faces.new([bm.verts.new(c.P(q)) for q in (o - s, o + s, o + d)])
    return [c.finish(bm, 'grass', m['Blade'], 0, recalc=False)]


def banana(m):
    r = random.Random(9)
    p = [tube([(x, -0.3, z), (x * 1.2, 1.9, z * 1.2)], [0.13, 0.08], m['CrownBanana'], sides=6, per=1) for x, z in ((0, 0), (0.7, 0.4), (-0.4, 0.7))]
    bm = bmesh.new()
    for x, z in ((0, 0), (0.84, 0.48), (-0.48, 0.84)):
        for i in range(7):
            a, l = i * 0.9 + r.random() * 0.5, r.uniform(1.3, 1.9)
            d, s = Vector((math.cos(a), 0, math.sin(a))), Vector((-math.sin(a), 0, math.cos(a)))
            rows = []
            for k in range(5):
                t = k / 4
                w = 0.27 * math.sin(math.pi * min(0.97, t * 0.9 + 0.08)) ** 0.6
                q = Vector((x, 1.8, z)) + d * l * t * 0.8 + Vector((0, l * (0.75 * t - 0.95 * t * t), 0))
                rows.append([bm.verts.new(c.P(q + s * w * e + Vector((0, 0.05 * abs(e), 0)))) for e in (-1, 0, 1)])
            for u, v in zip(rows, rows[1:]):
                for k in range(2):
                    bm.faces.new((u[k], u[k + 1], v[k + 1], v[k]))
    return p + [c.finish(bm, 'leaves', m['CrownBanana'], 60, recalc=False)]


# --- Houses ----------------------------------------------------------------------------------------
def tin_roof(m, w, d, eave, ridge, mat='Tin', over=0.55, ribs=26, x=0, z=0):
    """Gabled sheet-metal roof with the ridge along x. ribs = 0 gives a plain one."""
    bm = bmesh.new()
    n = max(1, ribs * 2)
    W, D = w / 2 + over, d / 2 + over
    drop = (ridge - eave) * D / (d / 2)
    rows = []
    for i in range(n + 1):
        u = -W + 2 * W * i / n
        up = 0.028 * (i % 2)
        rows.append([bm.verts.new(c.P((x + u, y + up, z + s))) for y, s in ((ridge - drop, -D), (ridge, 0), (ridge - drop, D))])
    for a, b in zip(rows, rows[1:]):
        for k in range(2):
            bm.faces.new((a[k], b[k], b[k + 1], a[k + 1]))
    top = c.finish(bm, 'roof', m[mat], 20)
    under = bmesh.new()
    q = [under.verts.new(c.P((x + sx * W, y - 0.05, z + sz))) for sx in (-1, 1) for y, sz in ((ridge - drop, -D), (ridge, 0), (ridge - drop, D))]
    for a, b, e, f in ((0, 1, 4, 3), (1, 2, 5, 4), (0, 3, 5, 2)):
        under.faces.new((q[a], q[b], q[e], q[f]))
    under.faces.new((q[0], q[2], q[1]))
    under.faces.new((q[3], q[4], q[5]))
    return [top, c.finish(under, 'under', m['Timber'], 0)]


def gable(m, w, d, y0, y1, mat, x=0, z=0):
    bm = bmesh.new()
    a, b = [[bm.verts.new(c.P((x + s * w / 2, y, z + o))) for y, o in ((y0, -d / 2), (y0, d / 2), (y1, 0))] for s in (-1, 1)]
    bm.faces.new(a)
    bm.faces.new(b)
    for i in range(3):
        bm.faces.new((a[i], a[(i + 1) % 3], b[(i + 1) % 3], b[i]))
    return c.finish(bm, 'gable', m[mat], 20)


def shutter(m, wall, u, v, w, h, paint):
    out = [wall.box(u, v, 0.02, (w, h, 0.05), m['Shade'])]
    out += [wall.box(u + s * w / 2, v, 0.05, (0.08, h + 0.14, 0.1), m['Timber']) for s in (-1, 1)] + [wall.box(u, v + s * h / 2, 0.05, (w + 0.16, 0.08, 0.1), m['Timber']) for s in (-1, 1)]
    return out + [wall.box(u + s * (w * 0.75 + 0.02), v, 0.07, (w / 2, h, 0.035), m[paint]) for s in (-1, 1)]


def hill_house(m, level, upper, lower, paint, roof):
    """Two storeys, red clay below and limewash above, a deep eave: the usual house of the middle hills."""
    w, d, h = 7.6, 4.8, 4.7
    near = level == 'near'
    p = [block(0, 0, w + 0.9, d + 1.8, -3.2, 0.35, m['Stone'], bevel=0.04 if near else 0), block(0, 0, w, d, 0.3, 2.05, m[lower], bevel=0.03 if near else 0),
         block(0, 0, w - 0.02, d - 0.02, 2.05, h, m[upper], bevel=0), gable(m, w - 0.1, d, h - 0.02, h + 1.45, upper)]
    p += tin_roof(m, w, d, h, h + 1.5, roof, 0.75, 24 if near else 0)
    front, left, right = (Wall(0, 0, w, d, s, 0) for s in ('front', 'left', 'right'))
    if not near:
        return p + [front.box(u, v, 0.02, (0.9, hh, 0.05), m['Shade']) for u, v, hh in ((0, 1.2, 1.7), (-2.4, 3.3, 1), (0, 3.3, 1), (2.4, 3.3, 1))]
    p += [front.box(0.1, 1.2, 0.03, (0.95, 1.75, 0.06), m[paint])]
    for u in (-2.4, 0.1, 2.5):
        p += shutter(m, front, u, 3.3, 0.7, 0.95, paint)
    p += shutter(m, front, -2.4, 1.35, 0.6, 0.7, paint) + shutter(m, left, 0, 3.3, 0.6, 0.8, paint) + shutter(m, right, 0, 3.3, 0.6, 0.8, paint)
    # Veranda posts, a bench and maize drying below the eave
    p += [tube([(x, 0.3, d / 2 + 0.7), (x, h - 0.15, d / 2 + 0.68)], 0.055, m['Timber'], sides=5, per=1) for x in (-3.6, -1.3, 1.3, 3.6)]
    p += [box((0, h - 0.18, d / 2 + 0.68), (w + 0.6, 0.1, 0.1), m['Timber'], bevel=0), box((2.4, 0.62, d / 2 + 0.25), (1.6, 0.07, 0.4), m['Timber'], bevel=0)]
    for i in range(16):
        p.append(tube([(-3.3 + i * 0.22, h - 0.25, d / 2 + 0.68), (-3.3 + i * 0.22, h - 0.55, d / 2 + 0.68)], [0.05, 0.03], m['PaintYellow'], sides=5, per=1))
    return p


def tea_house(m, level):
    """Open-fronted roadside shop: counter, shelves, benches, kettle on a clay stove."""
    near = level == 'near'
    w, d, h = 8.2, 4.4, 2.75
    p = [block(0, 0, w + 0.6, d + 3.4, -1.6, 0.16, m['Concrete'], bevel=0.03 if near else 0), block(0, -d / 2 + 0.1, w, 0.2, 0, h, m['Clay'], bevel=0), gable(m, w, d, h, h + 0.95, 'BlueTimber')]
    p += [block(s * (w / 2 - 0.1), 0, 0.2, d, 0, h, m['Lime'], bevel=0) for s in (-1, 1)] + [block(1.3, 0, 0.16, d, 0, h, m['Lime'], bevel=0), block(2.7, d / 2 - 0.1, 2.7, 0.2, 0, h, m['Lime'], bevel=0)]
    p += tin_roof(m, w, d, h, h + 1.0, 'RustTin', 0.5, 28 if near else 0)
    # Awning over the benches
    p.append(box((-1.4, h - 0.22, d / 2 + 1.15), (5.4, 0.04, 2.3), m['Tin'], bevel=0, rot=(0.16, 0, 0)))
    if not near:
        return p
    front = Wall(0, 0, w, d, 'front', 0)
    p += shutter(m, front, 2.7, 1.5, 0.9, 1.0, 'GreenTimber')
    p += [tube([(x, 0, d / 2 + 2.15), (x, h - 0.4, d / 2 + 2.15)], 0.05, m['Timber'], sides=6, per=1) for x in (-4.0, -1.4, 1.2)]
    p += [box((-2.6, 0.55, d / 2 - 0.35), (2.5, 0.95, 0.5), m['BlueTimber'], bevel=0.01), box((-2.6, 1.05, d / 2 - 0.35), (2.7, 0.06, 0.62), m['Timber'], bevel=0)]
    for y in (1.0, 1.5, 2.0):
        p.append(box((-1.4, y, -d / 2 + 0.38), (4.6, 0.04, 0.32), m['Timber'], bevel=0))
        for i in range(17):
            hh = rnd.uniform(0.14, 0.3)
            p.append(box((-3.5 + i * 0.26, y + 0.02 + hh / 2, -d / 2 + 0.38), (0.14, hh, 0.14), m[rnd.choice(('PaintYellow', 'Clay', 'Paint', 'GreenTimber', 'BlueTimber'))], bevel=0))
    for x, z, l in ((-3.0, d / 2 + 0.8, 1.9), (-0.3, d / 2 + 0.8, 1.7), (-2.6, d / 2 + 1.75, 2.2)):
        p += [box((x, 0.6, z), (l, 0.05, 0.3), m['Timber'], bevel=0)] + [box((x + s * l * 0.42, 0.36, z), (0.06, 0.44, 0.24), m['Timber'], bevel=0) for s in (-1, 1)]
    p += [block(0.35, d / 2 - 0.5, 0.9, 0.7, 0.1, 0.72, m['Clay']), lathe((0.35, 0.72, d / 2 - 0.5), [(0, 0), (0.17, 0.01), (0.2, 0.1), (0.13, 0.24), (0.05, 0.27), (0, 0.32)], m['Tin'], axis='y', steps=12)]
    p += [tube([(x, 0.16, z), (x, 0.95, z)], [0.22, 0.2], m['Tin'], sides=12, per=1) for x, z in ((3.6, d / 2 + 0.5), (3.1, d / 2 + 0.55))]
    return p


# --- Road furniture -----------------------------------------------------------------------------------
def guard_stone(m):
    return [block(0, 0, 0.3, 0.3, -0.5, 0.62, m['Paint'], 0.04, 0.03), block(0, 0, 0.27, 0.27, 0.6, 0.82, m['PaintBlack'], 0.04, 0.03)]


def km_stone(m, number, place='GADHI', letters=0.085):
    bm = bmesh.new()
    pts = [(-0.21, -0.4), (0.21, -0.4), (0.21, 0.62)] + [(math.cos(a) * 0.21, 0.62 + math.sin(a) * 0.21) for a in [math.pi * i / 8 for i in range(1, 8)]] + [(-0.21, 0.62)]
    a, b = [[bm.verts.new(c.P((x, y, z))) for x, y in pts] for z in (-0.1, 0.1)]
    bm.faces.new(a)
    bm.faces.new(b)
    for i in range(len(pts)):
        bm.faces.new((a[i], a[(i + 1) % len(pts)], b[(i + 1) % len(pts)], b[i]))
    p = [c.finish(bm, 'stone', m['Paint'], 30), box((0, 0.605, 0), (0.428, 0.05, 0.21), m['PaintYellow'], bevel=0)]
    return p + lettering(m, ((place, 0.66, letters), (str(number), 0.3, 0.28), ('km', 0.17, 0.11)), 0.104)


def lettering(m, lines, out, mat='PaintBlack'):
    """Raised text on both faces of a stone or board; lines = (text, height above ground, size)."""
    import bpy
    p = []
    for text, y, size in lines:
        for turn in (1, -1):
            curve = bpy.data.curves.new('text', 'FONT')
            curve.body, curve.size, curve.align_x, curve.resolution_u = text, size, 'CENTER', 2
            ob = bpy.data.objects.new('text', curve)
            bpy.context.scene.collection.objects.link(ob)
            ob.rotation_euler = (math.pi / 2, 0, 0 if turn > 0 else math.pi)
            ob.location = c.P((0, y, turn * out))
            bpy.context.view_layer.update()
            me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
            solid = bpy.data.objects.new('letters', me)
            solid.matrix_world = ob.matrix_world.copy()
            bpy.context.scene.collection.objects.link(solid)
            bpy.data.objects.remove(ob)
            me.materials.clear()
            me.materials.append(m[mat])
            p.append(solid)
    return p


# --- Sindhuli Gadhi: ruined stone walls ------------------------------------------------------------------
def ruin(m, length, thick, heights, seed, level):
    """A wall along z whose broken crest follows `heights`, with fallen stones at its foot."""
    r = random.Random(seed)
    bm = bmesh.new()
    n = len(heights) - 1
    rows = []
    for i, h in enumerate(heights):
        z = -length / 2 + length * i / n
        lean = 0.05 * h
        rows.append([bm.verts.new(c.P(q)) for q in ((-thick / 2 - lean, -2.5, z), (-thick / 2 + lean, h - r.uniform(0, 0.25), z), (thick / 2 - lean, h, z), (thick / 2 + lean, -2.5, z))])
    for a, b in zip(rows, rows[1:]):
        for k in range(3):
            bm.faces.new((a[k], a[k + 1], b[k + 1], b[k]))
    bm.faces.new(rows[0])
    bm.faces.new(rows[-1])
    p = [c.finish(bm, 'wall', m['OldStone'], 25)]
    if level == 'near':
        rubble = bmesh.new()
        for i in range(n * 3):
            t = r.random()
            h = heights[min(n, round(t * n))]
            crest = i % 3
            at = (r.uniform(-0.3, 0.3) * thick, h + 0.04, (t - 0.5) * length) if crest else (r.choice((-1, 1)) * (thick / 2 + r.uniform(0.2, 1.1)), 0.08, (t - 0.5) * length)
            stone(rubble, at, (r.uniform(0.3, 0.7), r.uniform(0.2, 0.4), r.uniform(0.3, 0.7)), i)
        p.append(c.finish(rubble, 'rubble', m['Rock'], 0))
    return p


def fort_gate(m, level):
    p = []
    for s in (-1, 1):
        p += [block(s * 2.3, 0, 2.2, 2.6, -2.5, 4.3 if s < 0 else 3.5, m['OldStone'], 0.02, 0.05)]
    p += [box((0, 2.75, 0), (3.2, 0.32, 2.3), m['Timber'], bevel=0.02), block(-0.4, 0, 2.6, 2.2, 2.9, 3.7, m['OldStone'], 0.02, 0.06)]
    return p + [block(0, 0, 2.6, 3.4, -1.5, 0.12, m['Stone'], bevel=0.04)]


def levels(name, make, which=('near', 'mid', 'low')):
    return {name + {'near': '', 'mid': '__mid', 'low': '__low'}[l]: (lambda m, l=l: make(m, l)) for l in which}


TWO = ('near', 'mid')
PROPS = {
    **levels('tree_a', lambda m, l: broadleaf(m, 3, l, 11.5, 4.3, 'CrownSal', 420)),
    **levels('tree_b', lambda m, l: broadleaf(m, 8, l, 9.0, 3.8, 'CrownChilaune', 380)),
    **levels('pine_a', lambda m, l: pine(m, 5, l, 15.5, 420)),
    **levels('bush', lambda m, l: bush(m, 4, l), TWO), 'grass': grass, 'banana': banana,
    **levels('house_red', lambda m, l: hill_house(m, l, 'Lime', 'Clay', 'BlueTimber', 'Tin'), TWO),
    **levels('house_clay', lambda m, l: hill_house(m, l, 'Clay', 'Clay', 'GreenTimber', 'RustTin'), TWO),
    **levels('tea_house', tea_house, TWO),
    'guard_stone': guard_stone, **{f'km_{n}': (lambda m, n=n: km_stone(m, n)) for n in (1, 2, 3, 4)},
    **levels('fort_wall', lambda m, l: ruin(m, 9, 1.1, (2.6, 3.1, 3.0, 2.2, 2.5, 3.3, 3.2), 1, l), TWO),
    **levels('fort_broken', lambda m, l: ruin(m, 9, 1.1, (3.0, 2.4, 1.1, 0.5, 0.8, 1.9, 2.6), 2, l), TWO),
    **levels('fort_gate', fort_gate, TWO),
    'rock_a': lambda m: [rock(m, 0, (1.5, 1.05, 1.2))], 'rock_b': lambda m: [rock(m, 2, (1.7, 0.8, 1.1))],
}


def rock(m, seed, size):
    bm = bmesh.new()
    stone(bm, (0, size[1] * 0.22, 0), size, seed, 2)
    return c.finish(bm, 'rock', m['Rock'], 38)


if __name__ == '__main__':
    c.reset()
    build('highway-props', PROPS, mats())
