"""Builds the temples and palace fronts of Kathmandu's Durbar Square at their mapped sizes.

Run: blender --background --factory-startup --python scripts/blender/durbar_props.py -- <repo>
Every model stands on its mapped outline: x along the longest side. __mid is for further away.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bmesh  # noqa: E402
import common as c  # noqa: E402
from common import box, lathe, material, tube  # noqa: E402
from highway_props import TWO, levels  # noqa: E402
from props import block, build  # noqa: E402


def mats():
    c._materials.clear()
    m = {k: material(k, *v) for k, v in {
        'OldBrick': ((0.30, 0.125, 0.08), 0.93), 'StoneStep': ((0.33, 0.275, 0.235), 0.93), 'Carved': ((0.085, 0.043, 0.024), 0.8), 'CarvedLight': ((0.17, 0.085, 0.04), 0.8), 'Dark': ((0.014, 0.011, 0.009), 0.95),
        'RoofTile': ((0.25, 0.105, 0.065), 0.92), 'Gold': ((0.83, 0.55, 0.17), 0.35, 0.85), 'Stucco': ((0.70, 0.68, 0.62), 0.92), 'StuccoShade': ((0.48, 0.47, 0.44), 0.93), 'Vermilion': ((0.42, 0.045, 0.03), 0.85), 'Bronze': ((0.20, 0.15, 0.075), 0.45, 0.8)}.items()}
    for k, col in {'ClothRed': (0.5, 0.035, 0.03), 'ClothGold': (0.62, 0.38, 0.05)}.items():
        m[k] = material(k, col, 0.9, double=True)
    return m


def ring(w, d, y, n=4):
    """Corners of a storey; four on a rectangle, or eight on an octagon. The outside is to the right of each side."""
    if n == 4:
        return [(-w / 2, y, d / 2), (w / 2, y, d / 2), (w / 2, y, -d / 2), (-w / 2, y, -d / 2)]
    r = w / 2 / math.cos(math.pi / n)
    return [(math.cos(-2 * math.pi * (i + 0.5) / n) * r, y, math.sin(-2 * math.pi * (i + 0.5) / n) * r) for i in range(n)]


def skin(m, mat, *pairs, cap=False, smooth=0, under=False):
    """Bands between pairs of rings, lower first, as one object. `under` turns them to be seen from below."""
    bm = bmesh.new()
    for lo, hi in pairs:
        a, b = [[bm.verts.new(c.P(p)) for p in q] for q in (lo, hi)]
        for i in range(len(a)):
            j = (i + 1) % len(a)
            bm.faces.new((b[i], b[j], a[j], a[i]) if under else (a[i], a[j], b[j], b[i]))
        if cap:
            bm.faces.new(b)
    return c.finish(bm, 'skin', m[mat], smooth, recalc=False)


class Side:
    """Places parts on one side of a ring. u = along, v = height, n = outwards."""

    def __init__(self, r, i):
        a, b = r[i], r[(i + 1) % len(r)]
        self.len = math.hypot(b[0] - a[0], b[2] - a[2])
        self.t = ((b[0] - a[0]) / self.len, (b[2] - a[2]) / self.len)
        self.o = ((a[0] + b[0]) / 2, (a[2] + b[2]) / 2)
        self.yaw = math.atan2(-self.t[1], self.t[0])

    def at(self, u, v, n):
        return (self.o[0] + self.t[0] * u - self.t[1] * n, v, self.o[1] + self.t[1] * u + self.t[0] * n)

    def box(self, u, v, n, size, mat):
        return box(self.at(u, v, n), size, mat, bevel=0, segments=1, rot=(0, self.yaw, 0))


def opening(m, s, u, y, w, h, door=False):
    """A carved window or door: sill and lintel run out past the frame like wings, with lattice or darkness inside."""
    p = [s.box(u, y + h / 2, 0.03, (w, h, 0.05), m['Dark'])]
    p += [s.box(u, y + h + 0.09, 0.1, (w * 1.75, 0.18, 0.22), m['Carved']), s.box(u, y + h + 0.24, 0.13, (w * 1.35, 0.13, 0.28), m['CarvedLight'])]
    p += [s.box(u + k * (w / 2 + 0.08), y + h / 2, 0.09, (0.17, h, 0.18), m['Carved']) for k in (-1, 1)] + [s.box(u + k * (w / 2 - 0.05), y + h / 2, 0.06, (0.08, h, 0.12), m['CarvedLight']) for k in (-1, 1)]
    if door:
        p += [s.box(u, y + h + 0.42 + 0.2 * k, 0.15 + 0.03 * k, (w * (1.15 - 0.3 * k), 0.2, 0.12), m['Gold']) for k in range(3)]  # the tympanum above the door
    else:
        p.append(s.box(u, y - 0.08, 0.1, (w * 1.6, 0.16, 0.24), m['Carved']))
        n = max(3, int(w / 0.17))
        p += [s.box(u - w / 2 + w * (k + 0.5) / n, y + h / 2, 0.06, (0.045, h, 0.05), m['CarvedLight']) for k in range(n)] + [s.box(u, y + h * k / 4, 0.065, (w, 0.045, 0.05), m['CarvedLight']) for k in (1, 2, 3)]
    return p


def roof(m, near, w, d, y, over, rise, n, top=None, top_y=None):
    """Tiled roof in lapped courses, timber below; returns parts and the height of its upper edge."""
    tw, td = top or (max(0.25, w - min(w, d) + 0.25) if w > d else 0.25, max(0.25, d - min(w, d) + 0.25) if d > w else 0.25)
    W, D = w + 2 * over, d + 2 * over
    rows = 11 if near else 1
    lerp = lambda a, b, t: a + (b - a) * t
    # The slope is a little hollow, so that the eaves flatten out.
    at = lambda t, up=0.0: ring(lerp(W, tw, t), lerp(D, td, t), y + rise * (0.82 * t + 0.18 * t * t) + up, n)
    pairs = [(at(k / rows, 0.07 if near else 0.03), at(min(1, (k + 1.35) / rows), -0.03)) for k in range(rows)]
    pairs += [(at(k / rows, -0.07), at(k / rows, 0.07)) for k in range(1, rows)]  # the front edge of each course
    p = [skin(m, 'RoofTile', *pairs), skin(m, 'Carved', (at(0, -0.1), at(0, 0.07))), skin(m, 'Carved', (at(0, -0.1), ring(w, d, y + rise * 0.2, n)), under=True)]
    if near:
        lo, mid, hi = at(0, 0.09), at(0.5, 0.09), at(1, 0.06)
        p += [tube([lo[i], mid[i], hi[i]], 0.1, m['RoofTile'], sides=5, per=2) for i in range(n)]
        # Gilded corners that curl up.
        for x, yy, z in lo:
            r = math.hypot(x, z)
            p.append(tube([(x * (1 - 0.5 / r), yy, z * (1 - 0.5 / r)), (x, yy + 0.02, z), (x * (1 + 0.28 / r), yy + 0.32, z * (1 + 0.28 / r))], [0.07, 0.06, 0.015], m['Gold'], sides=5, per=2))
    return p


def struts(m, near, w, d, y, over, n):
    """Carved timbers that lean out from the wall and carry the eaves."""
    r = ring(w, d, y, n)
    p = []
    if not near:
        return [skin(m, 'Carved', (ring(w, d, y - over * 0.95, n), ring(w + over * 1.3, d + over * 1.3, y, n)))]
    for i in range(n):
        s = Side(r, i)
        count = max(2, round(s.len / 1.25))
        for k in range(count + 1):
            u = -s.len / 2 + s.len * k / count
            a, b = s.at(u, y - over * 1.05, 0.03), s.at(u, y + 0.06, over * 0.7)
            p.append(tube([a, b], [0.075, 0.1], m['Carved' if k % 2 else 'CarvedLight'], sides=4, per=1))
        p += [s.box(0, y - over * 1.08, 0.09, (s.len + 0.25, 0.14, 0.2), m['Carved']), s.box(0, y - 0.12, over * 0.62, (s.len + over * 1.3, 0.1, 0.1), m['CarvedLight'])]
    return p


def valance(m, w, d, over, y, n):
    """Pleated cloth that hangs from the eaves and moves in the wind."""
    p = []
    for i in range(n):
        s = Side(ring(w + 2 * over - 0.1, d + 2 * over - 0.1, y, n), i)
        for band, (mat, top, h) in enumerate((('ClothRed', 0.0, 0.42), ('ClothGold', -0.42, 0.1))):
            bm = bmesh.new()
            k = max(4, int(s.len / 0.35))
            rows = [[bm.verts.new(c.P(s.at(-s.len / 2 + s.len * j / k, y + top - v, 0.05 * (j % 2)))) for v in (0, h)] for j in range(k + 1)]
            for a, b in zip(rows, rows[1:]):
                bm.faces.new((a[0], b[0], b[1], a[1]))
            p.append(c.finish(bm, 'cloth', m[mat], 0, recalc=False))
    return p


def finial(m, x, y, z, k=1.0):
    return [lathe((x, y, z), [(0, -0.2), (0.34 * k, -0.2), (0.36 * k, 0), (0.2 * k, 0.12 * k), (0.4 * k, 0.45 * k), (0.34 * k, 0.75 * k), (0.12 * k, 0.95 * k), (0.2 * k, 1.12 * k), (0.07 * k, 1.35 * k), (0.02 * k, 2.0 * k), (0, 2.0 * k)], m['Gold'], axis='y', steps=12)]


def lion(m, x, y, z, yaw, k=1.0):
    """Seated guardian beside the stairs."""
    s, q = math.sin(yaw), math.cos(yaw)
    at = lambda f, u, side=0: (x + s * f * k + q * side * k, y + u * k, z + q * f * k - s * side * k)
    p = [box(at(0, 0.15), (0.62 * k, 0.3 * k, 0.95 * k), m['StoneStep'], bevel=0.02, segments=1, rot=(0, yaw, 0)), tube([at(-0.28, 0.35), at(-0.2, 0.62), at(0.08, 1.02)], [0.24 * k, 0.27 * k, 0.21 * k], m['StoneStep'], sides=8, per=3)]
    p += [tube([at(0.0, 1.0), at(0.14, 1.2), at(0.3, 1.18)], [0.2 * k, 0.25 * k, 0.13 * k], m['StoneStep'], sides=8, per=3)]
    p += [tube([at(0.2, 0.3, e * 0.15), at(0.14, 0.95, e * 0.14)], [0.085 * k, 0.09 * k], m['StoneStep'], sides=6, per=1) for e in (-1, 1)]
    return p


def temple(m, level, w, d, steps, step_h, core, tiers, n=4, eave=1.35, first=3.0, arcade=False, cloth=True, lions=True, tall=0.62, shrink=0.66):
    """A tiered temple on a stepped plinth. core = side of the ground floor as a share of the plinth."""
    near = level == 'near'
    y, p, cw, cd = 0.0, [], w * core, d * core
    lane = 1.5
    for k in range(steps):
        t = k / max(1, steps)
        a, b = w + (cw + 2 * lane - w) * t, d + (cd + 2 * lane - d) * t
        p.append(skin(m, 'StoneStep' if k % 2 == 0 or steps < 4 else 'OldBrick', (ring(a, b, y - (1.6 if k == 0 else 0.3), n), ring(a, b, y + step_h, n)), cap=True))
        y += step_h
    if lions and near and n == 4:
        p += lion(m, -1.5, 0, d / 2 + 0.7, 0) + lion(m, 1.5, 0, d / 2 + 0.7, 0)
    for t in range(tiers):
        h = first if t == 0 else max(1.7, cw * 0.36)
        over = eave * (0.96 ** t) * (1.0 if t < tiers - 1 or tiers == 1 else 0.95)
        r0 = ring(cw, cd, y, n)
        if t == 0 and arcade:
            inner = 0.52
            p.append(skin(m, 'OldBrick', (ring(cw * inner, cd * inner, y, n), ring(cw * inner, cd * inner, y + h + 0.6, n))))
            p.append(skin(m, 'Carved', (ring(cw, cd, y + h - 0.45, n), ring(cw, cd, y + h + 0.6, n)), (ring(cw - 0.6, cd - 0.6, y + h - 0.45, n), ring(cw, cd, y + h - 0.45, n))))
            for i in range(n):
                s = Side(r0, i)
                count = max(3, round(s.len / 2.4)) if near else 3
                for k in range(count):
                    u = -s.len / 2 + s.len * k / count
                    p.append(s.box(u, y + h / 2, -0.17, (0.3, h, 0.3), m['Carved']))
                    if near:
                        p += [s.box(u, y + h - 0.55, -0.17, (1.15, 0.2, 0.24), m['CarvedLight']), s.box(u, y + 0.15, -0.17, (0.44, 0.3, 0.44), m['StoneStep'])]
        else:
            p.append(skin(m, 'OldBrick', (r0, ring(cw, cd, y + h + 0.6, n))))
            for i in range(n):
                s = Side(r0, i)
                if t == 0:
                    dw, dh = min(1.25, s.len * 0.3), min(2.1, h * 0.7)
                    p += opening(m, s, 0, y, dw, dh, True) if near else [s.box(0, y + dh / 2, 0.03, (dw * 1.6, dh, 0.08), m['Carved'])]
                    if s.len > 5.5:
                        for u in (-s.len * 0.33, s.len * 0.33):
                            p += opening(m, s, u, y + h * 0.3, 0.7, 0.85) if near else [s.box(u, y + h * 0.45, 0.03, (1.1, 1.1, 0.08), m['Carved'])]
                elif s.len > 1.4:
                    ww = min(1.5, s.len * 0.36)
                    p += opening(m, s, 0, y + h * 0.36, ww, h * 0.34) if near else [s.box(0, y + h * 0.5, 0.03, (ww * 1.5, h * 0.45, 0.08), m['Carved'])]
                if near:
                    p += [s.box(0, y + 0.12, 0.05, (s.len + 0.14, 0.24, 0.1), m['StoneStep'])]
        y += h
        last = t == tiers - 1
        nw, nd = cw * shrink, cd * shrink
        rise = (min(cw, cd) / 2 + over) * tall if last else ((cw - nw) / 2 + over) * tall
        p += struts(m, near, cw, cd, y, over, n) + roof(m, near, cw, cd, y, over, rise, n, None if last else (nw, nd))
        if cloth and near and t == 0:
            p += valance(m, cw, cd, over, y - 0.1, n)
        y += rise
        if last:
            ridge = abs(cw - cd) / 2
            spots = [(0, 0)] if ridge < 1 else [(-ridge * 0.9, 0), (0, 0), (ridge * 0.9, 0)] if cw > cd else [(0, -ridge * 0.9), (0, 0), (0, ridge * 0.9)]
            for x, z in spots:
                p += finial(m, x, y, z, min(1.0, 0.45 + cw * 0.05)) if near else [tube([(x, y - 0.2, z), (x, y + 1.3, z)], [0.3, 0.04], m['Gold'], sides=5, per=1)]
        else:
            y -= 0.35
            cw, cd = nw, nd
    return p


def move(parts, dx, dy, dz):
    for o in parts:
        o.data.transform(__import__('mathutils').Matrix.Translation(c.P((dx, dy, dz))))
    return parts


def taleju(m, level):
    """The great temple on its twelve-stepped mound, with small shrines around a lower terrace. Seen from below; nobody goes up."""
    near = level == 'near'
    p, y, side = [], 0.0, 44.0
    for k in range(12):
        p.append(skin(m, 'OldBrick' if k % 3 else 'StoneStep', (ring(side, side, y - (3 if k == 0 else 0.4)), ring(side, side, y + 0.95)), cap=True))
        y += 0.95
        if k == 6:
            terrace = (y, side / 2 - 1.6)
        side -= 3.4 if k == 6 else 1.5
    p += move(temple(m, level, side, side, 1, 0.4, 0.62, 3, eave=2.1, first=4.6, cloth=False, lions=False), 0, y, 0)
    ty, r = terrace
    for i in range(12):
        a = i % 3 - 1
        x, z = ((a * r * 0.62, r) if i < 3 else (a * r * 0.62, -r) if i < 6 else (r, a * r * 0.62) if i < 9 else (-r, a * r * 0.62))
        p += move(temple(m, 'mid', 2.0, 2.0, 1, 0.2, 0.8, 1, eave=0.55, first=1.5, cloth=False, lions=False), x, ty, z)
    return p


def tower(m, level):
    """Basantapur tower: nine storeys of brick and carved windows over the palace."""
    near = level == 'near'
    p, w, d, y = [], 15.4, 11.6, -1.0
    for t, (floors, over, shrink) in enumerate(((4, 1.6, 0.8), (2, 1.5, 0.74), (1, 1.4, 0.62), (1, 1.2, 0))):
        h = floors * 2.95 + (1.0 if t == 0 else 0)
        p.append(skin(m, 'OldBrick', (ring(w, d, y), ring(w, d, y + h + 0.6))))
        for i in range(4):
            s = Side(ring(w, d, y), i)
            for f in range(floors):
                v, count = y + (1.0 if t == 0 else 0) + f * 2.95 + 0.95, max(1, round(s.len / 2.9))
                if t == 0 and f == 0 and near:
                    p += opening(m, s, 0, v - 0.95, 1.5, 2.1, True)
                for k in range(count):
                    u = (k + 0.5 - count / 2) * s.len / count
                    if t == 0 and f == 0 and abs(u) < 1.8:
                        continue
                    big = f == floors - 1
                    ww, hh = (1.5, 1.35) if big else (0.85, 1.05)
                    p += opening(m, s, u, v, ww, hh) if near else [s.box(u, v + hh / 2, 0.03, (ww * 1.5, hh * 1.25, 0.08), m['Carved'])]
                if near:
                    p.append(s.box(0, v - 0.6, 0.05, (s.len + 0.12, 0.14, 0.12), m['Carved']))
        y += h
        last = not shrink
        nw, nd = w * shrink, d * shrink
        rise = (d / 2 + over) * 0.7 if last else ((w - nw) / 2 + over) * 0.55
        p += struts(m, near, w, d, y, over, 4) + roof(m, near, w, d, y, over, rise, 4, None if last else (nw, nd))
        y += rise - (0 if last else 0.3)
        if last:
            for x in (-1, 0, 1):
                p += finial(m, x * (w - d) * 0.45, y, 0, 0.8)
        w, d = nw, nd
    return p


def gaddi_front(m, level):
    """The white court front of 1908: paired columns, tall arched windows, balustrade. 45 m long; its back is at z = 0."""
    near = level == 'near'
    L, h = 45.0, 10.6
    p = [block(0, 0.12, L, 0.5, -1, h, m['Stucco'], bevel=0), box((0, 0.25, 0.35), (L + 0.4, 1.3, 1.0), m['StuccoShade'], bevel=0), box((0, 5.15, 0.45), (L + 0.3, 0.32, 0.95), m['Stucco'], bevel=0), box((0, h, 0.6), (L + 0.7, 0.45, 1.5), m['Stucco'], bevel=0), box((0, h - 0.4, 0.45), (L + 0.4, 0.35, 0.9), m['StuccoShade'], bevel=0)]
    bays = 13
    bw = L / bays
    for i in range(bays + 1):
        x = -L / 2 + i * bw
        for e in ((-0.24, 0.24) if near else (0,)):
            for y0, y1 in ((0.9, 4.95), (5.35, 10.1)):
                xx = max(-L / 2 + 0.3, min(L / 2 - 0.3, x + e))
                p.append(tube([(xx, y0, 0.62), (xx, y0 + (y1 - y0) * 0.4, 0.62), (xx, y1, 0.62)], [0.2, 0.19, 0.16] if near else [0.34, 0.33, 0.3], m['Stucco'], sides=8 if near else 5, per=2 if near else 1))
                if near:
                    p += [box((xx, y1 - 0.08, 0.62), (0.5, 0.22, 0.5), m['Stucco'], bevel=0), box((xx, y0 + 0.08, 0.62), (0.48, 0.18, 0.48), m['StuccoShade'], bevel=0)]
    for i in range(bays):
        x = -L / 2 + (i + 0.5) * bw
        for y, hh, door in ((1.0, 2.6, i == bays // 2), (5.75, 2.9, False)):
            y, hh = (0.0, 3.6) if door else (y, hh)
            bm = bmesh.new()
            pts = [(-0.68, 0), (0.68, 0), (0.68, hh)] + [(math.cos(a) * 0.68, hh + math.sin(a) * 0.68) for a in [math.pi * k / 8 for k in range(1, 8)]] + [(-0.68, hh)]
            bm.faces.new([bm.verts.new(c.P((x + u, y + v, 0.39))) for u, v in pts])
            p.append(c.finish(bm, 'pane', m['Dark'], 0, recalc=False))
            if near:
                p.append(tube([(x + u * 1.12, y + v * 1.02, 0.42) for u, v in pts[2:]], 0.09, m['Stucco'], sides=5, per=1))
                p += [box((x + e * 0.76, y + hh / 2, 0.42), (0.16, hh, 0.14), m['Stucco'], bevel=0) for e in (-1, 1)] + [box((x, y + hh / 2 + 0.3, 0.42), (0.07, hh + 0.7, 0.05), m['Stucco'], bevel=0), box((x, y + hh, 0.42), (1.3, 0.07, 0.05), m['Stucco'], bevel=0)]
                p += [box((x + e * 0.36, y + hh / 2, 0.42), (0.05, hh, 0.04), m['CarvedLight'], bevel=0) for e in (-1, 1)] + ([box((x, y - 0.12, 0.6), (1.9, 0.16, 0.5), m['StuccoShade'], bevel=0)] if not door else [])
    # Balustrade and the raised middle
    p += [box((0, h + 1.15, 0.75), (L + 0.4, 0.16, 0.34), m['Stucco'], bevel=0)]
    if near:
        p += [lathe((-L / 2 + 0.3 + k * (L - 0.6) / 74, h + 0.22, 0.75), [(0, 0), (0.09, 0), (0.06, 0.12), (0.12, 0.4), (0.06, 0.72), (0.09, 0.86), (0, 0.86)], m['Stucco'], axis='y', steps=6) for k in range(75)]
    else:
        p.append(box((0, h + 0.65, 0.75), (L, 0.9, 0.12), m['StuccoShade'], bevel=0))
    p.append(block(0, 0.55, bw * 3, 1.1, h, h + 2.3, m['Stucco'], bevel=0))
    bm = bmesh.new()
    a, b = [[bm.verts.new(c.P((s * (bw * 1.6), h + 2.3 + v, z))) for s, v in ((-1, 0), (1, 0), (0, 1.5))] for z in (0.1, 1.25)]
    bm.faces.new(a), bm.faces.new(b)
    for i in range(3):
        bm.faces.new((a[i], a[(i + 1) % 3], b[(i + 1) % 3], b[i]))
    p.append(c.finish(bm, 'pediment', m['Stucco'], 0))
    return p


def bell(m, level):
    near = level == 'near'
    p = [block(0, 0, 7.4, 7.0, -1.2, 0.36, m['StoneStep'], bevel=0), block(0, 0, 6.2, 5.8, 0.36, 0.72, m['OldBrick'], bevel=0), block(0, 0, 5.0, 4.6, 0.72, 1.08, m['StoneStep'], bevel=0)]
    p += [box((x, 2.7, z), (0.34, 3.3, 0.34), m['Carved'], bevel=0) for x in (-1.6, 1.6) for z in (-1.4, 1.4)] + [box((0, 4.1, 0), (3.6, 0.36, 0.4), m['Carved'], bevel=0)]
    p += struts(m, near, 3.5, 3.1, 4.5, 0.9, 4) + roof(m, near, 3.5, 3.1, 4.5, 0.9, 1.7, 4)
    p.append(lathe((0, 2.0, 0), [(0.98, 0), (0.92, 0.12), (0.8, 0.45), (0.74, 1.0), (0.62, 1.45), (0.3, 1.75), (0, 1.8)], m['Bronze'], axis='y', steps=22 if near else 8))
    return p + finial(m, 0, 6.2, 0, 0.6)


def column(m, level):
    """A tall stone column that carries a gilded canopy, facing the palace shrine."""
    near = level == 'near'
    p = [block(0, 0, 2.6, 2.6, -0.8, 0.36, m['StoneStep'], bevel=0), block(0, 0, 1.8, 1.8, 0.36, 0.72, m['StoneStep'], bevel=0), block(0, 0, 0.8, 0.8, 0.72, 2.0, m['StoneStep'], bevel=0.03)]
    p.append(lathe((0, 2, 0), [(0, 0), (0.36, 0), (0.32, 0.3), (0.3, 4.6), (0.36, 4.7), (0.36, 4.85), (0.62, 5.05), (0.8, 5.35), (0.5, 5.4), (0, 5.4)], m['StoneStep'], axis='y', steps=16 if near else 7))
    p += [block(0, 0, 1.1, 1.1, 7.4, 7.6, m['Gold'], bevel=0)] + [tube([(x, 7.6, z), (x, 8.7, z)], 0.04, m['Gold'], sides=5, per=1) for x in (-0.45, 0.45) for z in (-0.45, 0.45)]
    return p + move(roof(m, False, 0.9, 0.9, 8.7, 0.25, 0.7, 4), 0, 0, 0) + finial(m, 0, 9.4, 0, 0.35)


def niche(m, level):
    """A small open shrine: black stone slab in a painted frame below its own roof."""
    near = level == 'near'
    p = [block(0, 0, 5.6, 5.2, -1.2, 0.36, m['StoneStep'], bevel=0), block(0, -1.2, 4.6, 0.7, 0.36, 4.0, m['OldBrick'], bevel=0), box((0, 2.2, -0.82), (3.4, 3.2, 0.12), m['Vermilion'], bevel=0), box((0, 2.2, -0.76), (2.7, 2.7, 0.14), m['Dark'], bevel=0), box((0, 0.55, -0.5), (3.6, 0.38, 0.7), m['StoneStep'], bevel=0)]
    p += [box((x, 2.2, -0.7), (0.16, 3.2, 0.16), m['Gold'], bevel=0) for x in (-1.5, 1.5)] + move(roof(m, near, 4.6, 0.8, 4.0, 0.55, 0.8, 4, (4.0, 0.2)), 0, 0, -1.2)
    return p


T = lambda *a, **k: (lambda m, l: temple(m, l, *a, **k))
PROPS = {
    **levels('taleju', taleju, TWO), **levels('basantapur', tower, TWO), **levels('gaddi_front', gaddi_front, TWO), **levels('bell', bell, TWO), **levels('column', column, TWO), **levels('niche', niche, TWO),
    **levels('maju_dega', T(22.5, 22.2, 9, 0.4, 0.42, 3, eave=1.7, first=3.6), TWO),
    **levels('kasthamandap', T(21.6, 21.2, 1, 0.4, 0.84, 3, eave=1.9, first=4.2, arcade=True, cloth=False, lions=False, shrink=0.6), TWO),
    **levels('narayan', T(12.8, 12.4, 5, 0.38, 0.46, 3, first=2.8), TWO),
    **levels('jagannath', T(14.7, 14.4, 3, 0.4, 0.56, 2, eave=1.6, first=3.4), TWO),
    **levels('gopinath', T(10.4, 10.2, 4, 0.38, 0.5, 3, eave=1.15, first=2.7), TWO),
    **levels('trailokya', T(13.1, 12.5, 5, 0.38, 0.48, 3, first=2.9), TWO),
    **levels('shiva', T(8.2, 8.1, 3, 0.36, 0.52, 2, eave=1.0, first=2.4), TWO),
    **levels('saraswati', T(5.9, 5.8, 2, 0.36, 0.56, 1, eave=0.9, first=2.3, lions=False), TWO),
    **levels('krishna', T(11.7, 11.7, 3, 0.38, 0.52, 3, n=8, eave=1.15, first=2.9, lions=False), TWO),
    **levels('shiva_parvati', T(15.8, 11.0, 3, 0.4, 0.72, 1, eave=1.3, first=4.2), TWO),
}

if __name__ == '__main__':
    c.reset()
    build('durbar-props', PROPS, mats())
