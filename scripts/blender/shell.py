"""Car bodies as one smooth surface.

A body is a surface S(z, t): z runs along the car, t from the middle of the floor (0) round the
side to the middle of the roof (1). Glass, lamps, vents and the gaps between panels are cut from
the same surface, so they follow every curve of it.
"""
import math

import bmesh
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

import common as c


def curve(keys):
    """Smooth function through (position, value) pairs without overshooting."""
    keys = sorted(keys)
    xs, ys = [k[0] for k in keys], [k[1] for k in keys]
    n = len(xs)
    d = [(ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]) for i in range(n - 1)]
    m = [d[0]] + [0 if d[i - 1] * d[i] <= 0 else 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]) for i in range(1, n - 1)] + [d[-1]]

    def f(x):
        if x <= xs[0]:
            return ys[0]
        if x >= xs[-1]:
            return ys[-1]
        i = next(k for k in range(n - 1) if x <= xs[k + 1])
        h = xs[i + 1] - xs[i]
        t = (x - xs[i]) / h
        return ((1 + 2 * t) * (1 - t) ** 2 * ys[i] + t * (1 - t) ** 2 * h * m[i] + t * t * (3 - 2 * t) * ys[i + 1] + t * t * (t - 1) * h * m[i + 1])
    return f


class Shell:
    """rows: list of (x keys, y keys) from the floor to the roof; sharp: rows that are edges."""

    def __init__(self, rows, z0, z1, nose, tail, sharp=()):
        self.rows = [(curve(x), curve(y)) for x, y in rows]
        self.z0, self.z1 = z0, z1
        self.nose, self.tail = curve(nose), curve(tail)  # how far the corners sweep back, by z
        self.sharp = set(sharp)

    def at(self, z, t, side=1):
        n = len(self.rows)
        u = min(max(t, 0), 1) * (n - 1)
        i = min(int(u), n - 2)
        f = u - i
        P = [(x(z), y(z)) for x, y in self.rows]
        p1, p2 = P[i], P[i + 1]
        p0 = P[i - 1] if i > 0 else (-P[1][0], P[1][1])
        p3 = P[i + 2] if i + 2 < n else (-P[n - 2][0], P[n - 2][1])
        # An edge stops the curve from running on smoothly.
        if i in self.sharp:
            p0 = (2 * p1[0] - p2[0], 2 * p1[1] - p2[1])
        if i + 1 in self.sharp:
            p3 = (2 * p2[0] - p1[0], 2 * p2[1] - p1[1])
        q = [0.5 * (2 * b + (e - a) * f + (2 * a - 5 * b + 4 * e - g) * f * f + (3 * b - a - 3 * e + g) * f ** 3) for a, b, e, g in zip(p0, p1, p2, p3)]
        widest = max(p[0] for p in P) or 1
        k = min(abs(q[0]) / widest, 1)
        return Vector((side * max(q[0], 0), q[1], z - self.nose(z) * k ** 2.2 + self.tail(z) * k ** 2.2))

    def normal(self, z, t, side=1):
        e = 0.004
        a = self.at(min(z + e, self.z1), t, side) - self.at(max(z - e, self.z0), t, side)
        b = self.at(z, min(t + e, 1), side) - self.at(z, max(t - e, 0), side)
        n = b.cross(a) * side
        if n.length < 1e-9:
            return Vector((0, 1, 0))
        n.normalize()
        return n

    def body(self, mat, stations=110, around=64, wheels=(), dark=None, name='body'):
        """The closed skin, with the wheel openings cut out: wheels = (z, y, radius, inner x)."""
        bm = bmesh.new()
        rings = []
        for i in range(stations + 1):
            # More rings at both ends, where the skin bends most.
            f = i / stations
            z = self.z0 + (self.z1 - self.z0) * (f - 0.10 * math.sin(2 * math.pi * f) / math.pi * 1.2)
            half = [self.at(z, k / around) for k in range(around + 1)]
            ring = [bm.verts.new(c.P(p)) for p in half] + [bm.verts.new(c.P((-p.x, p.y, p.z))) for p in half[-2:0:-1]]
            rings.append(ring)
        n = len(rings[0])
        for a, b in zip(rings, rings[1:]):
            for k in range(n):
                bm.faces.new((a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]))
        bm.faces.new(rings[0])
        bm.faces.new(rings[-1])
        ob = c.finish(bm, name, mat, 32)
        for z, y, r, inner in wheels:
            for s in (1, -1):
                tool = c.lathe((s * (inner + 0.4), y, z), [(0, -0.4), (r, -0.4), (r, 0.4), (0, 0.4)], dark, steps=72, smooth=30)
                m = ob.modifiers.new('arch', 'BOOLEAN')
                m.operation, m.object, m.solver = 'DIFFERENCE', tool, 'EXACT'
                bpy.context.view_layer.objects.active = ob
                bpy.ops.object.modifier_apply(modifier=m.name)
                bpy.data.objects.remove(tool)
        return ob

    def patch(self, area, mat, lift=0.003, nz=16, nt=10, sides=(1, -1), sink=0.012, name='patch'):
        """A panel on the skin. area(u, v) gives (z, t) for u, v from 0 to 1. Its rim goes down into the body."""
        out = []
        for s in sides:
            bm = bmesh.new()
            def point(u, v, up):
                z, t = area(u, v)
                return bm.verts.new(c.P(self.at(z, t, s) + self.normal(z, t, s) * up))
            grid = [[point(i / nz, j / nt, lift) for j in range(nt + 1)] for i in range(nz + 1)]
            for a, b in zip(grid, grid[1:]):
                for j in range(nt):
                    bm.faces.new((a[j], a[j + 1], b[j + 1], b[j]) if s > 0 else (a[j], b[j], b[j + 1], a[j + 1]))
            if sink:
                rim = [(i, 0) for i in range(nz)] + [(nz, j) for j in range(nt)] + [(i, nt) for i in range(nz, 0, -1)] + [(0, j) for j in range(nt, 0, -1)]
                low = [point(i / nz, j / nt, lift - sink) for i, j in rim]
                for k in range(len(rim)):
                    q = (k + 1) % len(rim)
                    a, b = grid[rim[k][0]][rim[k][1]], grid[rim[q][0]][rim[q][1]]
                    bm.faces.new((a, b, low[q], low[k]) if s > 0 else (a, low[k], low[q], b))
            bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
            out.append(self._outwards(c.finish(bm, name, mat, 32, recalc=False), s, lift))
        return out

    def _outwards(self, ob, side, lift):
        """Turns the faces so that they look away from the body."""
        me = ob.data
        if not hasattr(self, 'tree'):
            grid = [(self.z0 + (self.z1 - self.z0) * i / 90, k / 48) for i in range(91) for k in range(49)]
            self.near = [(c.P(self.at(z, t, 1)), c.P(self.normal(z, t, 1))) for z, t in grid]
            from mathutils.kdtree import KDTree
            self.tree = KDTree(len(self.near))
            for i, (p, _) in enumerate(self.near):
                self.tree.insert(p, i)
            self.tree.balance()
        total = 0
        for p in me.polygons:
            v = p.center
            _, i, _ = self.tree.find((abs(v.x), v.y, v.z))
            n = self.near[i][1]
            total += (p.normal.x * n.x * (1 if v.x >= 0 else -1) + p.normal.y * n.y + p.normal.z * n.z) * p.area
        if total < 0:
            me.flip_normals()
        return ob

    def line(self, points, mat, width=0.006, lift=0.0035, sides=(1, -1), per=10):
        """A gap between two panels: a thin dark ribbon along (z, t) points."""
        path = c.smooth_path(points, per)
        out = []
        for s in sides:
            bm = bmesh.new()
            pos = [self.at(z, t, s) for z, t in path]
            nor = [self.normal(z, t, s) for z, t in path]
            rows = []
            for i, p in enumerate(pos):
                d = (pos[min(i + 1, len(pos) - 1)] - pos[max(i - 1, 0)]).normalized()
                a = d.cross(nor[i]).normalized() * width / 2
                rows.append((bm.verts.new(c.P(p + a + nor[i] * lift)), bm.verts.new(c.P(p - a + nor[i] * lift))))
            for a, b in zip(rows, rows[1:]):
                bm.faces.new((a[0], b[0], b[1], a[1]))
            ob = c.finish(bm, 'line', mat, 0, recalc=False)
            out.append(self._outwards(ob, s, lift))
        return out


def quad(a, b, d, e, bulge=0.0):
    """Area between four (z, t) corners: a-b is the lower edge, d-e the upper one."""
    def f(u, v):
        lo = (a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u)
        hi = (d[0] + (e[0] - d[0]) * u, d[1] + (e[1] - d[1]) * u)
        k = v + bulge * math.sin(math.pi * u) * v
        return lo[0] + (hi[0] - lo[0]) * v, lo[1] + (hi[1] - lo[1]) * k
    return f


def between(z0, z1, low, high):
    """Area from z0 to z1 between two curves t(z)."""
    lo, hi = curve(low), curve(high)
    def f(u, v):
        z = z0 + (z1 - z0) * u
        a, b = lo(z), hi(z)
        return z, a + (b - a) * v
    return f


def alloy_wheel(m, name, root, at, radius, width, side, spokes=5, rim=None, disc=0.17, slim=False):
    """Tyre with rounded shoulders, deep rim, forked spokes, vented disc. `side` 1 = left."""
    rim = rim or radius * 0.76
    w, x, y, z = width / 2, at[0], at[1], at[2]
    s = radius - rim
    tyre = [(rim - 0.004, -w * 0.80), (rim + s * 0.12, -w * 0.93), (rim + s * 0.45, -w), (rim + s * 0.78, -w * 0.95), (radius - 0.006, -w * 0.80), (radius, -w * 0.55),
            (radius, -w * 0.34), (radius - 0.007, -w * 0.33), (radius - 0.007, -w * 0.28), (radius, -w * 0.27), (radius, -0.007), (radius - 0.007, -0.005), (radius - 0.007, 0.005), (radius, 0.007),
            (radius, w * 0.27), (radius - 0.007, w * 0.28), (radius - 0.007, w * 0.33), (radius, w * 0.34), (radius, w * 0.55), (radius - 0.006, w * 0.80), (rim + s * 0.78, w * 0.95), (rim + s * 0.45, w), (rim + s * 0.12, w * 0.93), (rim - 0.004, w * 0.80)]
    o = side  # outwards
    parts = [c.lathe(at, tyre, m['rubber'], steps=56, smooth=50),
             c.lathe(at, [(rim + 0.004, w * 0.84 * o), (rim - 0.004, w * 0.86 * o), (rim - 0.012, w * 0.80 * o), (rim - 0.020, w * 0.55 * o), (rim - 0.030, 0), (rim - 0.026, -w * 0.8 * o)], m['rim'], steps=56, smooth=50),
             c.lathe(at, [(0.03, -w * 0.05 * o), (disc, -w * 0.05 * o), (disc, -w * 0.05 * o - 0.022 * o), (0.03, -w * 0.05 * o - 0.022 * o)], m['disc'], steps=44),
             c.lathe(at, [(0, w * 0.70 * o), (0.026, w * 0.70 * o), (0.032, w * 0.66 * o), (0.055, w * 0.58 * o), (0.062, w * 0.4 * o), (0.05, 0)], m['rim'], steps=28)]
    outer = rim - 0.012
    for i in range(spokes):
        a = 2 * math.pi * i / spokes
        for q in (-1, 1):  # every spoke forks towards the rim
            b = a + q * (0.30 if spokes <= 5 else 0.17)
            mid = a + q * (0.10 if spokes <= 5 else 0.06)
            pts = []
            for r, ang, dx, hw, hh in ((0.040, a + q * 0.12, 0.52, 0.016, 0.018), (outer * 0.42, mid, 0.60, 0.0125, 0.015), (outer * 0.72, (mid + b) / 2, 0.70, 0.011, 0.013), (outer, b, 0.76, 0.012, 0.012)):
                k = 0.7 if slim else 1
                pts.append((x + w * dx * o, y + math.cos(ang) * r, z + math.sin(ang) * r, hh * k, hw * k))
            parts.append(c.loft(pts, m['rim'], sides=8, exp=3.2, per=4))
        n = a + math.pi / spokes
        parts.append(c.lathe((x + w * 0.62 * o, y + math.cos(n) * 0.036, z + math.sin(n) * 0.036), [(0, 0.009 * o), (0.006, 0.009 * o), (0.006, -0.004 * o)], m['dark'], steps=6))
    node = c.empty(name, at, parent=root)
    c.join(parts, name + '_mesh', node)
    return node


def caliper(m, at, radius, side, colour='caliper'):
    """Sits on the disc at the back upper edge; belongs to the body because it does not turn."""
    pts = []
    for i in range(7):
        a = 2.0 + i * 0.13
        pts.append((at[0], at[1] + math.sin(a) * radius * 0.86, at[2] + math.cos(a) * radius * 0.86, 0.036, 0.030))
    return [c.loft(pts, m[colour], sides=10, exp=5, per=2)]


def steel_wheel(m, name, root, at, radius, width, side, rim=None, holes=10, colour='rim', cap='steel', lugs=0, twin=False):
    """Pressed steel wheel with a hub cap, or a lorry wheel with nuts; `twin` puts a second tyre inside."""
    rim = rim or radius * 0.62
    w, x, y, z, s, o = width / 2, at[0], at[1], at[2], radius - (rim or radius * 0.62), side
    tyre = [(rim - 0.004, -0.80), (rim + s * 0.14, -0.96), (rim + s * 0.48, -1), (rim + s * 0.80, -0.93), (radius - 0.005, -0.78), (radius, -0.60), (radius, -0.38), (radius - 0.008, -0.36), (radius - 0.008, -0.30), (radius, -0.28), (radius, -0.05),
            (radius - 0.008, -0.03), (radius - 0.008, 0.03), (radius, 0.05), (radius, 0.28), (radius - 0.008, 0.30), (radius - 0.008, 0.36), (radius, 0.38), (radius, 0.60), (radius - 0.005, 0.78), (rim + s * 0.80, 0.93), (rim + s * 0.48, 1), (rim + s * 0.14, 0.96), (rim - 0.004, 0.80)]
    parts = [c.lathe((x + dx, y, z), [(r, k * w) for r, k in tyre], m['rubber'], steps=48, smooth=50) for dx in ((0, -side * (width + 0.03)) if twin else (0,))]
    dish = -0.35 if twin else 0.42
    parts += [c.lathe(at, [(rim + 0.006, w * 0.82 * o), (rim - 0.004, w * 0.86 * o), (rim - 0.012, w * 0.78 * o), (rim - 0.022, w * 0.40 * o), (rim - 0.03, w * dish * o), (rim * 0.80, w * (dish + 0.10) * o), (rim * 0.62, w * (dish + 0.22) * o), (rim * 0.44, w * (dish + 0.14) * o), (0, w * (dish + 0.14) * o)], m[colour], steps=48, smooth=40)]
    for i in range(holes):
        a = 2 * math.pi * i / holes
        parts.append(c.lathe((x + w * (dish + 0.135) * o, y + math.cos(a) * rim * 0.735, z + math.sin(a) * rim * 0.735), [(0, 0.006 * o), (rim * 0.085, 0.006 * o), (rim * 0.085, -0.006 * o)], m['black'], steps=10))
    h = w * (dish + 0.14)
    parts.append(c.lathe(at, [(0, (h + 0.045) * o), (rim * 0.16, (h + 0.042) * o), (rim * 0.27, (h + 0.024) * o), (rim * 0.31, h * o)], m[cap], steps=28, smooth=50))
    for i in range(lugs):
        a = 2 * math.pi * i / lugs
        parts.append(c.lathe((x + h * o, y + math.cos(a) * rim * 0.42, z + math.sin(a) * rim * 0.42), [(0, 0.030 * o), (0.012, 0.030 * o), (0.012, -0.004 * o)], m['steel'], steps=6))
    node = c.empty(name, at, parent=root)
    c.join(parts, name + '_mesh', node)
    return node


def words(text, at, size, mat, facing=1, depth=0.004, turn=0):
    """Raised capitals, centred at `at`; facing 1 is readable from the front, -1 from behind, turn in degrees about the height."""
    cu = bpy.data.curves.new('words', 'FONT')
    cu.body, cu.size, cu.extrude, cu.align_x, cu.align_y, cu.resolution_u = text, size, depth, 'CENTER', 'CENTER', 1
    ob = bpy.data.objects.new('words', cu)
    bpy.context.scene.collection.objects.link(ob)
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(ob)
    from mathutils import Matrix
    me.transform(Matrix.Translation(c.P(at)) @ Matrix.Rotation(math.radians((0 if facing > 0 else 180) + turn), 4, 'Z') @ Matrix.Rotation(math.radians(90), 4, 'X'))
    me.materials.clear()
    me.materials.append(mat)
    out = bpy.data.objects.new('words', me)
    bpy.context.scene.collection.objects.link(out)
    return out
