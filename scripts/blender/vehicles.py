"""Builds the generic motorbike and scooter, each with its rider.

Run: blender --background --factory-startup --python scripts/blender/vehicles.py -- <repo>
Nodes the game animates: Steering (tilted by the rake), WheelFront, WheelRear, Arm*,
Forearm*, GripL/R (hand targets) and Head.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as c  # noqa: E402
from common import attach, box, empty, join, lathe, loft, material, mirror_x, tube  # noqa: E402

REPO = sys.argv[sys.argv.index('--') + 1]


def materials(paint):
    c._materials.clear()
    return {
        'paint': material('Paint', paint, 0.32, 0.0, coat=1.0),
        'trim': material('Trim', (0.75, 0.72, 0.66), 0.35, 0.0, coat=0.6),
        'black': material('BlackPlastic', (0.018, 0.018, 0.02), 0.55),
        'rubber': material('Rubber', (0.022, 0.021, 0.02), 0.92),
        'steel': material('Steel', (0.62, 0.62, 0.63), 0.24, 1.0),
        'alloy': material('Alloy', (0.36, 0.36, 0.37), 0.45, 1.0),
        'dark': material('DarkMetal', (0.05, 0.05, 0.055), 0.42, 0.85),
        'seat': material('Vinyl', (0.024, 0.021, 0.02), 0.62),
        'lens': material('Lens', (0.85, 0.87, 0.9), 0.06, 0.0, coat=1.0, emit=(0.35, 0.34, 0.3)),
        'tail': material('TailLight', (0.5, 0.012, 0.01), 0.2, coat=1.0, emit=(0.35, 0.01, 0.006)),
        'amber': material('Indicator', (0.8, 0.28, 0.02), 0.2, coat=1.0),
        'plate': material('Plate', (0.42, 0.02, 0.025), 0.5),
        'dial': material('Dial', (0.01, 0.012, 0.014), 0.1, coat=1.0),
        'jacket': material('Jacket', (0.05, 0.072, 0.06), 0.86),
        'panel': material('JacketPanel', (0.42, 0.2, 0.03), 0.84),
        'jeans': material('Trousers', (0.105, 0.092, 0.075), 0.93),
        'leather': material('Leather', (0.05, 0.03, 0.02), 0.6),
        'helmet': material('Helmet', (0.78, 0.76, 0.71), 0.25, coat=1.0),
        'visor': material('Visor', (0.012, 0.014, 0.018), 0.05, 0.3, coat=1.0),
        'scarf': material('Scarf', (0.42, 0.05, 0.035), 0.95),
        'canvas': material('Canvas', (0.17, 0.14, 0.085), 0.95),
    }


def wheel(m, name, at, radius, width, rim, spokes, disc, parent):
    """Wheel around x at `at`; tyre, rim, spokes, hub and brake disc in one mesh."""
    w = width / 2
    s = radius - rim
    tyre = [(rim, -w * 0.72), (rim + s * 0.35, -w * 0.98), (rim + s * 0.68, -w * 0.94), (radius - s * 0.12, -w * 0.62),
            (radius - 0.005, -w * 0.3), (radius - 0.004, 0), (radius - 0.005, w * 0.3), (radius - s * 0.12, w * 0.62),
            (rim + s * 0.68, w * 0.94), (rim + s * 0.35, w * 0.98), (rim, w * 0.72)]
    parts = [lathe(at, tyre, m['rubber'], steps=48)]
    n = round(2 * math.pi * radius / 0.05)
    for i in range(n):
        a = 2 * math.pi * i / n
        for x, tilt in ((-w * 0.52, -0.55), (0, 0), (w * 0.52, 0.55)):
            a2 = a + (0 if x else math.pi / n)
            r = radius - (0.012 if x else 0.004)
            parts.append(box((at[0] + x, at[1] + math.cos(a2) * r, at[2] + math.sin(a2) * r), (w * 0.44, 0.014, 0.026), m['rubber'],
                             bevel=0, rot=(a2, 0, -tilt)))
    parts.append(lathe(at, [(rim + 0.006, -w * 0.74), (rim + 0.004, -w * 0.6), (rim - 0.022, -w * 0.45), (rim - 0.026, 0),
                            (rim - 0.022, w * 0.45), (rim + 0.004, w * 0.6), (rim + 0.006, w * 0.74)], m['dark'], steps=48))
    hub = radius * 0.15
    parts.append(lathe(at, [(0, -w * 1.25), (hub * 0.55, -w * 1.25), (hub * 0.6, -w * 0.8), (hub, -w * 0.7), (hub, w * 0.7),
                            (hub * 0.6, w * 0.8), (hub * 0.55, w * 1.25), (0, w * 1.25)], m['alloy'], steps=24))
    for i in range(spokes):
        a = 2 * math.pi * i / spokes
        for o in (-0.09, 0.09):
            parts.append(loft([(at[0] + math.copysign(0.012, o), at[1] + math.cos(a + o * 0.6) * hub * 0.8, at[2] + math.sin(a + o * 0.6) * hub * 0.8, 0.011, 0.012),
                               (at[0], at[1] + math.cos(a + o * 1.4) * (rim - 0.015), at[2] + math.sin(a + o * 1.4) * (rim - 0.015), 0.009, 0.008)],
                              m['dark'], sides=8, exp=3))
    if disc:
        parts.append(lathe((at[0] + w * 1.02, at[1], at[2]), [(disc * 0.62, -0.002), (disc, -0.002), (disc, 0.002), (disc * 0.62, 0.002), (disc * 0.62, -0.002)], m['steel'], steps=40))
        parts.append(lathe((at[0] + w * 0.98, at[1], at[2]), [(hub * 0.8, 0), (disc * 0.66, 0), (disc * 0.66, 0.004), (hub * 0.8, 0.004)], m['dark'], steps=24))
    node = empty(name, at, parent=parent)
    join(parts, name + 'Mesh', node)
    return node


def spring(m, a, b, radius, turns, wire):
    pts = []
    n = turns * 10
    for i in range(n + 1):
        t = i / n
        q = 2 * math.pi * turns * t
        p = [a[k] + (b[k] - a[k]) * t for k in range(3)]
        pts.append((p[0] + math.cos(q) * radius, p[1], p[2] + math.sin(q) * radius))
    return tube(pts, wire, m['steel'], sides=6, per=2)


def indicators(m, x, y, z, stalk):
    return mirror_x(lambda s: [
        tube([(s * (x - stalk), y, z), (s * x, y, z)], 0.007, m['black'], sides=6),
        loft([(s * (x + 0.022), y, z + 0.022, 0.006, 0.006), (s * (x + 0.022), y, z + 0.008, 0.026, 0.018), (s * (x + 0.022), y, z - 0.022, 0.022, 0.015)], m['amber'], sides=12, per=3)])


def mirrors(m, bar, tip):
    return mirror_x(lambda s: [
        tube([(s * bar[0], bar[1], bar[2]), (s * (bar[0] + 0.02), bar[1] + 0.09, bar[2] + 0.02), (s * tip[0], tip[1] - 0.03, tip[2] + 0.012)], 0.006, m['black'], sides=6),
        loft([(s * tip[0], tip[1], tip[2] + 0.028, 0.02, 0.012), (s * tip[0], tip[1], tip[2] + 0.014, 0.06, 0.036), (s * tip[0], tip[1], tip[2], 0.064, 0.04)], m['black'], per=3),
        loft([(s * tip[0], tip[1], tip[2], 0.058, 0.034), (s * tip[0], tip[1], tip[2] - 0.002, 0.058, 0.034)], m['steel'], per=1)])


def controls(m, grip, inner):
    """Grips and levers. grip/inner are the outer and inner ends on the left side."""
    out = mirror_x(lambda s: [
        tube([(s * inner[0], inner[1], inner[2]), (s * grip[0], grip[1], grip[2])], 0.0175, m['rubber'], sides=12),
        tube([(s * (inner[0] - 0.015), inner[1], inner[2] + 0.02), (s * (inner[0] + 0.03), inner[1] - 0.004, inner[2] + 0.062), (s * (grip[0] - 0.01), grip[1] - 0.01, grip[2] + 0.052)], 0.0055, m['steel'], sides=6),
        box((s * (inner[0] - 0.018), inner[1], inner[2] + 0.008), (0.05, 0.036, 0.042), m['black'], bevel=0.008)])
    return out


def hand(m, s, at, direction):
    """Glove closed around a grip."""
    x, y, z = at
    parts = [loft([(s * (x - 0.045), y + 0.012, z - 0.012, 0.02, 0.018), (s * (x - 0.025), y + 0.014, z - 0.012, 0.036, 0.029),
                   (s * (x + 0.025), y + 0.014, z - 0.014, 0.036, 0.029), (s * (x + 0.045), y + 0.01, z - 0.012, 0.022, 0.018)], m['leather'], sides=14, side_hint=(0, 0, 1), per=4)]
    for i in range(4):
        fx = x - 0.034 + i * 0.022
        parts.append(tube([(s * fx, y + 0.026, z + 0.012), (s * fx, y + 0.006, z + 0.036), (s * fx, y - 0.02, z + 0.02), (s * fx, y - 0.024, z)], 0.0105, m['leather'], sides=8, per=3))
    parts.append(tube([(s * (x - 0.03), y + 0.012, z - 0.028), (s * (x - 0.055), y - 0.01, z - 0.012), (s * (x - 0.052), y - 0.018, z + 0.01)], 0.012, m['leather'], sides=8, per=3))
    # Cuff reaching towards the forearm.
    w = [x * s, y + 0.012, z - 0.03]
    parts.append(loft([(w[0], w[1], w[2], 0.03, 0.026), (w[0] + direction[0] * s * 0.05, w[1] + direction[1] * 0.05, w[2] + direction[2] * 0.05, 0.034, 0.032),
                       (w[0] + direction[0] * s * 0.085, w[1] + direction[1] * 0.085, w[2] + direction[2] * 0.085, 0.042, 0.04)], m['leather'], sides=14, per=3))
    return parts


def rider(m, root, steering, hip, neck, knee, ankle, grip, toe=0.17):
    """Seated rider. Left-side points; the right side is mirrored. Arms are posed by the game."""
    hx, hy, hz = hip
    nx, ny, nz = neck
    mid = lambda t, back=0.0: (0, hy + (ny - hy) * t, hz + (nz - hz) * t - back)
    parts = [
        # Trousers: hips, then thighs and shins with the fabric bunching at the knee.
        loft([(0, hy - 0.085, hz + 0.02, 0.11, 0.09), (0, hy - 0.05, hz, 0.168, 0.135), (0, hy + 0.03, hz - 0.01, 0.172, 0.132), (0, hy + 0.11, hz + 0.005, 0.15, 0.115)],
             m['jeans'], exp=2.6, wrinkle=0.006, sides=28),
        # Jacket: waist, chest, shoulders, collar.
        loft([(*mid(0.10, 0.0), 0.168, 0.13), (*mid(0.16, 0.0), 0.176, 0.138), (*mid(0.36, 0.022), 0.168, 0.13), (*mid(0.62, 0.034), 0.186, 0.138),
              (*mid(0.82, 0.03), 0.198, 0.128), (*mid(0.93, 0.015), 0.158, 0.095), (*mid(1.0), 0.078, 0.07), (*mid(1.07, -0.005), 0.068, 0.064)],
             m['jacket'], exp=2.7, wrinkle=0.009, sides=36, per=7),
        # Shoulder yoke in a second colour.
        loft([(*mid(0.70, 0.034), 0.2, 0.146), (*mid(0.82, 0.03), 0.207, 0.137), (*mid(0.90, 0.02), 0.186, 0.116)], m['panel'], exp=2.7, wrinkle=0.009, sides=36, per=7, cap=False),
        loft([(*mid(1.0, 0.0), 0.076, 0.074), (*mid(1.08, -0.006), 0.083, 0.08), (*mid(1.16, -0.012), 0.07, 0.068)], m['scarf'], wrinkle=0.012, wrinkle_scale=16, sides=24),
    ]
    for s in (1, -1):
        k = (s * knee[0], knee[1], knee[2])
        a = (s * ankle[0], ankle[1], ankle[2])
        h = (s * 0.092, hy - 0.022, hz + 0.055)
        lerp = lambda p, q, t: tuple(p[i] + (q[i] - p[i]) * t for i in range(3))
        parts.append(loft([(*h, 0.088, 0.095), (*lerp(h, k, 0.35), 0.083, 0.086), (*lerp(h, k, 0.8), 0.066, 0.068), (*k, 0.062, 0.066),
                           (*lerp(k, a, 0.2), 0.058, 0.064), (*lerp(k, a, 0.55), 0.056, 0.063), (*lerp(k, a, 0.9), 0.055, 0.06)],
                          m['jeans'], wrinkle=0.009, wrinkle_scale=11, sides=22, per=6))
        parts.append(loft([(*lerp(k, a, 0.72), 0.05, 0.052), (*a, 0.05, 0.056), (a[0], a[1] - 0.045, a[2] + 0.015, 0.046, 0.062)], m['leather'], sides=18, per=4))
        y = a[1] - 0.052
        parts.append(loft([(a[0], y + 0.012, a[2] - 0.075, 0.03, 0.03), (a[0], y + 0.018, a[2] - 0.045, 0.041, 0.042), (a[0], y + 0.018, a[2] + 0.03, 0.044, 0.044),
                           (a[0], y + 0.003, a[2] + toe * 0.7, 0.048, 0.031), (a[0], y - 0.004, a[2] + toe, 0.034, 0.022)], m['leather'], sides=18, per=4))
        parts.append(box((a[0], y - 0.03, a[2] + toe * 0.28), (0.092, 0.018, toe + 0.1), m['rubber'], bevel=0.008))
    # A small daypack.
    parts.append(loft([(*mid(0.30, 0.20), 0.11, 0.045), (*mid(0.36, 0.215), 0.142, 0.072), (*mid(0.62, 0.228), 0.142, 0.078), (*mid(0.82, 0.2), 0.118, 0.056), (*mid(0.87, 0.18), 0.075, 0.03)],
                      m['canvas'], exp=3.4, wrinkle=0.009, sides=28))
    parts.append(loft([(*mid(0.36, 0.305), 0.09, 0.012), (*mid(0.4, 0.31), 0.1, 0.02), (*mid(0.54, 0.318), 0.1, 0.02), (*mid(0.58, 0.31), 0.09, 0.012)], m['canvas'], exp=4, sides=20))
    parts += mirror_x(lambda s: tube([(s * 0.10, *mid(0.86, 0.15)[1:]), (s * 0.108, *mid(0.985, 0.02)[1:]), (s * 0.112, *mid(0.84, -0.112)[1:]), (s * 0.125, *mid(0.55, -0.108)[1:]), (s * 0.128, *mid(0.34, 0.0)[1:])],
                                     0.014, m['black'], sides=8))
    body = empty('Rider', (0, 0, 0), parent=root)
    join(parts, 'RiderBody', body)

    # Head: open-face helmet with peak and visor.
    head_at = (0, ny + 0.165, nz + 0.03)
    hy2, hz2 = head_at[1], head_at[2]
    head = empty('Head', head_at, parent=body)
    shell = [(0, -0.135), (0.066, -0.127), (0.106, -0.09), (0.128, -0.035), (0.133, 0.02), (0.121, 0.075), (0.09, 0.117), (0.045, 0.138), (0, 0.143)]
    h = [lathe(head_at, shell, m['helmet'], axis='y', steps=36, smooth=60)]
    h[0].scale = (1, 1, 1)
    h.append(loft([(0, hy2 + 0.052, hz2 + 0.128, 0.1, 0.012), (0, hy2 + 0.055, hz2 + 0.155, 0.095, 0.009), (0, hy2 + 0.045, hz2 + 0.195, 0.078, 0.005)], m['black'], sides=20))
    # Visor follows the shell, a little outside it.
    import bmesh
    from mathutils import Vector
    bm = bmesh.new()
    grid = []
    for i in range(9):
        v = -0.052 + 0.096 * i / 8
        r = 0.137 * math.sqrt(max(0, 1 - (v / 0.16) ** 2))
        grid.append([bm.verts.new(c.P((math.sin(q) * r, hy2 + v, hz2 + math.cos(q) * r))) for q in [math.radians(-84 + 168 * j / 24) for j in range(25)]])
    for a, b in zip(grid, grid[1:]):
        for j in range(24):
            bm.faces.new((a[j], a[j + 1], b[j + 1], b[j]))
    h.append(c.finish(bm, 'visor', m['visor'], 60, recalc=False))
    # Chin bar: a thick band that carries the shell forward below the visor.
    bm = bmesh.new()
    rows = []
    for v, out in ((-0.05, 0.0), (-0.052, 0.02), (-0.075, 0.027), (-0.102, 0.02), (-0.112, 0.004), (-0.112, -0.03)):
        row = []
        for j in range(29):
            q = math.radians(-98 + 196 * j / 28)
            r = 0.134 * math.sqrt(1 - (v / 0.19) ** 2) + out * max(0.12, math.cos(q)) ** 0.8
            row.append(bm.verts.new(c.P((math.sin(q) * r * 0.97, hy2 + v, hz2 + math.cos(q) * r))))
        rows.append(row)
    for a, b in zip(rows, rows[1:]):
        for j in range(28):
            bm.faces.new((a[j], b[j], b[j + 1], a[j + 1]))
    h.append(c.finish(bm, 'chin', m['helmet'], 50, recalc=False))
    h.append(box((0, hy2 - 0.08, hz2 + 0.156), (0.05, 0.014, 0.008), m['black'], bevel=0.003))
    h.append(lathe(head_at, [(0.1345, 0.052), (0.1355, 0.058), (0.1305, 0.074), (0.1285, 0.073)], m['paint'], axis='y', steps=36))
    join(h, 'HeadMesh', head)

    # Arms hang straight down from their pivots; the game aims them at the grips.
    upper, lower = 0.30, 0.27
    sx, sy, sz = 0.17, ny - 0.078, nz - 0.012
    for s, tag in ((1, 'L'), (-1, 'R')):
        o = (s * sx, sy, sz)
        arm = empty('Arm' + tag, o, parent=body)
        a = loft([(o[0], o[1] + 0.046, o[2], 0.022, 0.03), (o[0], o[1] + 0.03, o[2], 0.05, 0.058), (o[0], o[1] - 0.03, o[2], 0.066, 0.072), (o[0], o[1] - 0.15, o[2], 0.056, 0.06),
                  (o[0], o[1] - upper, o[2], 0.05, 0.053), (o[0], o[1] - upper - 0.032, o[2], 0.032, 0.034)], m['jacket'], wrinkle=0.008, wrinkle_scale=12, sides=20, per=6)
        join([a], 'ArmMesh' + tag, arm)
        q = (o[0], o[1], o[2])
        fore = empty('Forearm' + tag, q, parent=body)
        f = loft([(q[0], q[1] + 0.036, q[2], 0.032, 0.034), (q[0], q[1], q[2], 0.05, 0.053), (q[0], q[1] - 0.1, q[2], 0.05, 0.052), (q[0], q[1] - lower + 0.035, q[2], 0.041, 0.042), (q[0], q[1] - lower + 0.01, q[2], 0.036, 0.037)],
                 m['jacket'], wrinkle=0.008, wrinkle_scale=12, sides=20, per=6)
        join([f], 'ForearmMesh' + tag, fore)
        target = (s * grip[0], grip[1] + 0.012, grip[2] - 0.03)
        empty('Grip' + tag, target, parent=steering)
    d = [0.05, sy - 0.16 - grip[1], sz + 0.05 - grip[2]]
    l = math.sqrt(sum(v * v for v in d))
    d = (-0.05 / l, d[1] / l, d[2] / l)
    join(hand(m, 1, grip, d) + hand(m, -1, grip, d), 'Hands', steering)


def motorbike():
    c.reset()
    m = materials((0.24, 0.016, 0.012))
    root = empty('Motorbike')
    chassis = empty('Chassis', parent=root)
    R, half, rake = 0.315, 0.68, math.radians(25)
    steer = empty('Steering', (0, 0.90, 0.36), tilt=-rake, parent=root)
    axis = lambda t, x=0.0, fwd=0.0: (x, R + math.cos(rake) * t + math.sin(rake) * fwd, half - math.sin(rake) * t + math.cos(rake) * fwd)

    wheel(m, 'WheelFront', (0, R, half), R, 0.092, 0.222, 5, 0.12, steer)
    wheel(m, 'WheelRear', (0, R, -half), R, 0.118, 0.215, 5, 0, root)

    # Fork, lights, bars
    f = mirror_x(lambda s: [
        tube([axis(0.36, s * 0.092), axis(0.75, s * 0.092)], 0.0165, m['steel'], sides=14),
        tube([axis(-0.03, s * 0.092), axis(0.02, s * 0.092), axis(0.4, s * 0.092)], [0.02, 0.026, 0.0235], m['alloy'], sides=14),
        box((s * 0.07, R, half), (0.05, 0.03, 0.03), m['alloy'], bevel=0.008)])
    f += [box(axis(0.72), (0.235, 0.034, 0.062), m['dark'], rot=(-rake, 0, 0)), box(axis(0.56), (0.235, 0.036, 0.066), m['dark'], rot=(-rake, 0, 0)),
          box((0.075, R + 0.085, half - 0.095), (0.03, 0.09, 0.05), m['dark'], rot=(0.8, 0, 0)),
          c.arc_strip((0, R, half), R + 0.034, 28, 162, 0.062, m['paint'], crown=0.03)]
    f += mirror_x(lambda s: tube([(s * 0.05, R + 0.29, half + 0.0), axis(0.3, s * 0.085)], 0.006, m['black'], sides=6))
    lamp = (0, 0.925, 0.495)
    f += [lathe(lamp, [(0, -0.095), (0.045, -0.088), (0.078, -0.055), (0.094, 0.0), (0.097, 0.018), (0.090, 0.022)], m['black'], axis='z'),
          lathe(lamp, [(0.092, 0.012), (0.098, 0.016), (0.098, 0.026), (0.088, 0.028)], m['steel'], axis='z'),
          lathe(lamp, [(0.089, 0.022), (0.07, 0.033), (0.035, 0.041), (0, 0.043)], m['lens'], axis='z'),
          loft([(0, 1.0, 0.485, 0.075, 0.012), (0, 1.055, 0.46, 0.098, 0.008), (0, 1.115, 0.425, 0.085, 0.005)], m['dial'], sides=20),
          lathe((0, 1.045, 0.405), [(0, -0.03), (0.04, -0.028), (0.052, 0.0), (0.05, 0.012), (0.046, 0.012)], m['black'], axis='y', tilt=0.6, steps=28),
          lathe((0, 1.045, 0.405), [(0.047, 0.008), (0, 0.009)], m['dial'], axis='y', tilt=0.6, steps=28)]
    f += mirror_x(lambda s: tube([axis(0.62, s * 0.09), (s * 0.075, 0.925, 0.475)], 0.01, m['dark'], sides=6))
    grip, inner = (0.365, 1.055, 0.20), (0.235, 1.082, 0.262)
    f += [tube([(-0.25, 1.08, 0.255), (-0.17, 1.088, 0.29), (-0.08, 1.04, 0.325), (0, 1.03, 0.33), (0.08, 1.04, 0.325), (0.17, 1.088, 0.29), (0.25, 1.08, 0.255)], 0.0115, m['dark'], sides=12)]
    f += controls(m, grip, inner) + mirrors(m, (0.225, 1.09, 0.27), (0.33, 1.235, 0.285)) + indicators(m, 0.15, 0.90, 0.46, 0.06)
    join(f, 'SteeringMesh', steer)

    # Frame, engine, bodywork
    b = [
        tube([(0, 0.93, 0.355), (0, 0.80, 0.18), (0, 0.76, -0.12), (0, 0.74, -0.3)], 0.021, m['dark']),
        tube([(0, 0.90, 0.37), (0, 0.62, 0.31), (0, 0.36, 0.24)], 0.018, m['dark']),
        lathe((0, 0.90, 0.36), [(0, -0.08), (0.03, -0.08), (0.03, 0.08), (0, 0.08)], m['dark'], axis='y', tilt=-rake, steps=20),
    ]
    b += mirror_x(lambda s: [
        tube([(s * 0.02, 0.37, 0.24), (s * 0.09, 0.265, 0.17), (s * 0.095, 0.25, -0.02), (s * 0.095, 0.40, -0.17), (s * 0.09, 0.74, -0.24)], 0.0135, m['dark']),
        tube([(s * 0.07, 0.75, -0.2), (s * 0.105, 0.77, -0.42), (s * 0.1, 0.81, -0.74)], 0.012, m['dark']),
        tube([(s * 0.095, 0.44, -0.18), (s * 0.115, 0.70, -0.42)], 0.011, m['dark']),
        tube([(s * 0.10, 0.415, -0.16), (s * 0.106, 0.36, -0.42), (s * 0.104, R, -half)], [0.022, 0.018, 0.016], m['dark'], sides=12),
        box((s * 0.104, R, -half), (0.02, 0.045, 0.085), m['alloy'], bevel=0.006),
        spring(m, (s * 0.135, 0.69, -0.46), (s * 0.135, 0.47, -0.58), 0.026, 7, 0.0055),
        tube([(s * 0.135, 0.735, -0.435), (s * 0.135, 0.52, -0.552)], 0.013, m['dark'], sides=10),
        tube([(s * 0.135, 0.50, -0.563), (s * 0.135, 0.345, -0.648)], 0.011, m['steel'], sides=10),
        tube([(s * 0.09, 0.335, -0.03), (s * 0.155, 0.345, -0.03)], 0.012, m['dark']),
        tube([(s * 0.155, 0.35, -0.03), (s * 0.25, 0.355, -0.03)], 0.0155, m['rubber']),
        tube([(s * 0.10, 0.40, -0.25), (s * 0.15, 0.44, -0.40), (s * 0.215, 0.45, -0.42)], 0.01, m['dark']),
        loft([(s * 0.098, 0.70, 0.02, 0.012, 0.05), (s * 0.12, 0.69, -0.1, 0.02, 0.085), (s * 0.125, 0.70, -0.27, 0.02, 0.08), (s * 0.115, 0.76, -0.42, 0.012, 0.03)], m['paint'], exp=2.6),
        loft([(s * 0.15, 0.785, 0.36, 0.008, 0.02), (s * 0.158, 0.80, 0.27, 0.016, 0.07), (s * 0.152, 0.815, 0.13, 0.014, 0.05), (s * 0.13, 0.82, 0.05, 0.006, 0.015)], m['paint'], exp=2.6),
    ])
    b += [
        loft([(0, 0.885, 0.335, 0.045, 0.03), (0, 0.905, 0.29, 0.112, 0.078), (0, 0.912, 0.19, 0.148, 0.108), (0, 0.900, 0.07, 0.145, 0.104), (0, 0.868, -0.05, 0.105, 0.07), (0, 0.845, -0.11, 0.07, 0.035)],
             m['paint'], sides=36, exp=2.5, per=8),
        loft([(0, 0.8925, 0.29, 0.1135, 0.02), (0, 0.9, 0.19, 0.1495, 0.02), (0, 0.888, 0.07, 0.1465, 0.02), (0, 0.862, -0.04, 0.109, 0.014)], m['trim'], sides=28, exp=4, per=8),
        lathe((0, 1.018, 0.19), [(0, 0.012), (0.03, 0.012), (0.036, 0.004), (0.036, -0.008)], m['steel'], axis='y', steps=24),
        # Two-level seat
        loft([(0, 0.848, -0.02, 0.055, 0.02), (0, 0.838, -0.08, 0.1, 0.045), (0, 0.835, -0.2, 0.132, 0.05), (0, 0.852, -0.34, 0.128, 0.05), (0, 0.885, -0.44, 0.12, 0.05), (0, 0.893, -0.60, 0.108, 0.043), (0, 0.892, -0.68, 0.075, 0.025)],
             m['seat'], sides=30, exp=3.2, per=7),
        loft([(0, 0.79, -0.38, 0.115, 0.05), (0, 0.815, -0.55, 0.112, 0.048), (0, 0.85, -0.74, 0.082, 0.036), (0, 0.868, -0.82, 0.055, 0.02)], m['paint'], sides=28, exp=3),
        loft([(0, 0.845, -0.80, 0.06, 0.024), (0, 0.85, -0.832, 0.055, 0.02), (0, 0.852, -0.845, 0.04, 0.012)], m['tail'], sides=20, exp=3),
        c.arc_strip((0, R, -half), R + 0.05, 95, 208, 0.075, m['black'], crown=0.025),
        box((0, 0.60, -1.035), (0.15, 0.115, 0.006), m['plate'], bevel=0.002, rot=(0.3, 0, 0)),
        tube([(0, 0.80, -0.78), (0, 0.72, -0.93), (0, 0.62, -1.02)], 0.014, m['black']),
        # Engine
        box((0, 0.385, -0.03), (0.20, 0.20, 0.34), m['alloy'], bevel=0.045, segments=4),
        box((0, 0.30, 0.03), (0.16, 0.06, 0.26), m['dark'], bevel=0.02),
        lathe((0.10, 0.39, 0.055), [(0, 0.055), (0.05, 0.053), (0.08, 0.04), (0.088, 0.0)], m['dark'], steps=30),
        lathe((-0.10, 0.385, 0.03), [(0, -0.06), (0.07, -0.056), (0.1, -0.038), (0.105, 0.0)], m['alloy'], steps=30),
        lathe((0.10, 0.40, -0.14), [(0, 0.035), (0.055, 0.033), (0.066, 0.0)], m['dark'], steps=26),
        box((0, 0.705, 0.175), (0.13, 0.065, 0.14), m['alloy'], bevel=0.02, rot=(0.18, 0, 0)),
        box((0, 0.59, 0.145), (0.10, 0.2, 0.10), m['dark'], bevel=0.01, rot=(0.18, 0, 0)),
    ]
    for i in range(9):
        t = i / 8
        b.append(box((0, 0.51 + 0.165 * t, 0.13 + 0.03 * t), (0.158, 0.0065, 0.155), m['alloy'], bevel=0.003, segments=1, rot=(0.18, 0, 0)))
    b += [
        tube([(-0.03, 0.69, 0.235), (-0.055, 0.64, 0.32), (-0.09, 0.45, 0.31), (-0.12, 0.275, 0.21), (-0.135, 0.255, 0.0), (-0.15, 0.30, -0.25), (-0.165, 0.335, -0.36)], 0.0185, m['steel'], sides=14, per=8),
        loft([(-0.165, 0.33, -0.33, 0.02, 0.02), (-0.172, 0.35, -0.42, 0.045, 0.045), (-0.18, 0.40, -0.70, 0.048, 0.048), (-0.184, 0.43, -0.85, 0.042, 0.042), (-0.185, 0.434, -0.872, 0.026, 0.026)], m['dark'], sides=24, exp=2.2),
        loft([(-0.212, 0.37, -0.46, 0.012, 0.032), (-0.22, 0.395, -0.62, 0.012, 0.034), (-0.222, 0.405, -0.70, 0.01, 0.026)], m['steel'], sides=16, exp=3),
        loft([(0.112, 0.40, -0.14, 0.012, 0.055), (0.115, 0.375, -0.40, 0.012, 0.04), (0.112, 0.335, -0.70, 0.012, 0.05), (0.112, 0.33, -0.745, 0.008, 0.02)], m['black'], sides=18, exp=3),
        tube([(0.115, 0.36, 0.08), (0.17, 0.35, 0.13), (0.215, 0.35, 0.13)], 0.007, m['steel'], sides=8),
        tube([(-0.115, 0.30, -0.02), (-0.165, 0.29, 0.11), (-0.215, 0.305, 0.12)], 0.007, m['steel'], sides=8),
        # Rack with a rolled blanket
        loft([(-0.20, 0.985, -0.63, 0.055, 0.055), (-0.17, 0.985, -0.63, 0.072, 0.07), (0, 0.985, -0.63, 0.075, 0.072), (0.17, 0.985, -0.63, 0.072, 0.07), (0.20, 0.985, -0.63, 0.055, 0.055)],
             m['canvas'], side_hint=(0, 0, 1), wrinkle=0.008, wrinkle_scale=14, sides=26, exp=2.1),
    ]
    b += mirror_x(lambda s: loft([(s * 0.095, 0.985, -0.63, 0.079, 0.076), (s * 0.115, 0.985, -0.63, 0.079, 0.076)], m['leather'], side_hint=(0, 0, 1), sides=26, exp=2.1, per=1))
    b += mirror_x(lambda s: tube([(s * 0.11, 0.86, -0.42), (s * 0.12, 0.915, -0.52), (s * 0.11, 0.915, -0.76), (0, 0.915, -0.80)], 0.009, m['steel'], sides=8))
    b += indicators(m, 0.13, 0.80, -0.80, 0.06)
    join(b, 'ChassisMesh', chassis)

    rider(m, root, steer, hip=(0, 0.985, -0.19), neck=(0, 1.455, -0.075), knee=(0.185, 0.845, 0.205), ankle=(0.185, 0.44, -0.055), grip=(0.318, 1.066, 0.222))
    c.export([root], f'{REPO}/data/build/motorbike.glb', f'{REPO}/art/motorbike.blend')


def scooter():
    c.reset()
    m = materials((0.045, 0.16, 0.19))
    root = empty('Scooter')
    chassis = empty('Chassis', parent=root)
    R, half, rake = 0.225, 0.60, math.radians(24)
    steer = empty('Steering', (0, 0.85, 0.345), tilt=-rake, parent=root)
    axis = lambda t, x=0.0: (x, R + math.cos(rake) * t, half - math.sin(rake) * t)
    wheel(m, 'WheelFront', (0, R, half), R, 0.088, 0.135, 5, 0.085, steer)
    wheel(m, 'WheelRear', (0, R, -half), R, 0.095, 0.132, 5, 0, root)

    f = mirror_x(lambda s: [tube([axis(-0.02, s * 0.07), axis(0.30, s * 0.07)], [0.018, 0.022], m['dark'], sides=12)])
    f += [box(axis(0.31), (0.19, 0.04, 0.06), m['dark'], rot=(-rake, 0, 0)), tube([axis(0.3), axis(0.8)], 0.022, m['dark'], sides=12),
          c.arc_strip((0, R, half), R + 0.034, 12, 172, 0.066, m['paint'], crown=0.045),
          # Handlebar cowl with the headlight
          loft([(0, 0.955, 0.455, 0.05, 0.035), (0, 0.965, 0.43, 0.115, 0.062), (0, 0.985, 0.36, 0.15, 0.068), (0, 0.995, 0.27, 0.12, 0.05), (0, 0.995, 0.225, 0.075, 0.025)], m['paint'], sides=30, exp=2.6),
          loft([(0, 0.958, 0.432, 0.098, 0.046), (0, 0.955, 0.456, 0.088, 0.041), (0, 0.953, 0.468, 0.055, 0.025)], m['lens'], sides=26, exp=2.5),
          loft([(0, 1.044, 0.325, 0.07, 0.012), (0, 1.047, 0.28, 0.078, 0.014), (0, 1.036, 0.245, 0.06, 0.008)], m['dial'], sides=22, exp=3)]
    grip, inner = (0.335, 1.0, 0.235), (0.205, 1.005, 0.275)
    f += mirror_x(lambda s: tube([(s * 0.1, 1.0, 0.3), (s * 0.215, 1.005, 0.272)], [0.03, 0.022], m['black'], sides=12))
    f += controls(m, grip, inner) + mirrors(m, (0.19, 1.015, 0.285), (0.29, 1.19, 0.30))
    join(f, 'SteeringMesh', steer)

    b = [
        # Front apron and leg shield
        loft([(0, 0.33, 0.35, 0.13, 0.03), (0, 0.42, 0.375, 0.185, 0.045), (0, 0.60, 0.385, 0.205, 0.055), (0, 0.76, 0.375, 0.185, 0.06), (0, 0.88, 0.36, 0.125, 0.055), (0, 0.925, 0.35, 0.075, 0.035)], m['paint'], sides=32, exp=2.8, per=7),
        loft([(0, 0.36, 0.318, 0.12, 0.02), (0, 0.45, 0.325, 0.165, 0.028), (0, 0.65, 0.327, 0.175, 0.03), (0, 0.82, 0.318, 0.135, 0.03), (0, 0.885, 0.315, 0.08, 0.02)], m['black'], sides=28, exp=3, per=6),
        loft([(0, 0.50, 0.432, 0.02, 0.008), (0, 0.60, 0.444, 0.05, 0.01), (0, 0.72, 0.438, 0.055, 0.01), (0, 0.79, 0.422, 0.02, 0.006)], m['trim'], sides=20),
        # Floorboard
        loft([(0, 0.315, 0.36, 0.14, 0.03), (0, 0.305, 0.25, 0.175, 0.032), (0, 0.302, 0.0, 0.175, 0.034), (0, 0.32, -0.12, 0.15, 0.04)], m['paint'], sides=26, exp=5),
        box((0, 0.339, 0.1), (0.29, 0.01, 0.36), m['rubber'], bevel=0.004),
        # Rear body and seat
        loft([(0, 0.555, -0.045, 0.12, 0.15), (0, 0.55, -0.12, 0.158, 0.185), (0, 0.565, -0.26, 0.182, 0.165), (0, 0.60, -0.45, 0.184, 0.135), (0, 0.65, -0.64, 0.152, 0.098), (0, 0.69, -0.80, 0.09, 0.052), (0, 0.70, -0.845, 0.05, 0.028)],
             m['paint'], sides=36, exp=2.7, per=8),
        loft([(0, 0.742, -0.03, 0.075, 0.025), (0, 0.752, -0.09, 0.125, 0.042), (0, 0.752, -0.25, 0.158, 0.048), (0, 0.765, -0.42, 0.155, 0.05), (0, 0.775, -0.60, 0.13, 0.044), (0, 0.772, -0.70, 0.085, 0.024)],
             m['seat'], sides=32, exp=3.2, per=7),
        loft([(0, 0.665, -0.80, 0.092, 0.036), (0, 0.668, -0.845, 0.082, 0.03), (0, 0.67, -0.862, 0.055, 0.018)], m['tail'], sides=24, exp=3),
        tube([(0.1, 0.79, -0.58), (0.105, 0.815, -0.72), (0.06, 0.82, -0.84), (-0.06, 0.82, -0.84), (-0.105, 0.815, -0.72), (-0.1, 0.79, -0.58)], 0.013, m['steel'], sides=10),
        # Engine and belt case on the left, silencer on the right
        loft([(0.115, 0.30, -0.16, 0.03, 0.06), (0.125, 0.285, -0.26, 0.042, 0.082), (0.13, 0.26, -0.45, 0.04, 0.062), (0.13, 0.24, -0.60, 0.042, 0.078), (0.128, 0.235, -0.69, 0.025, 0.035)], m['alloy'], sides=24, exp=2.8),
        lathe((0.17, 0.285, -0.27), [(0, 0.012), (0.045, 0.01), (0.055, 0)], m['dark'], steps=24),
        box((0, 0.29, -0.28), (0.2, 0.15, 0.24), m['dark'], bevel=0.03),
        tube([(-0.05, 0.25, -0.2), (-0.10, 0.18, -0.28), (-0.13, 0.19, -0.42)], 0.014, m['steel'], sides=10),
        loft([(-0.13, 0.195, -0.38, 0.02, 0.022), (-0.14, 0.225, -0.45, 0.045, 0.055), (-0.15, 0.27, -0.70, 0.045, 0.055), (-0.152, 0.285, -0.80, 0.036, 0.042), (-0.152, 0.287, -0.815, 0.02, 0.022)], m['dark'], sides=22, exp=2.3),
        loft([(-0.18, 0.245, -0.50, 0.01, 0.038), (-0.19, 0.265, -0.64, 0.01, 0.04), (-0.19, 0.275, -0.72, 0.008, 0.028)], m['steel'], sides=16, exp=3),
        c.arc_strip((0, R, -half), R + 0.035, 60, 205, 0.062, m['black'], crown=0.02),
        spring(m, (0.13, 0.50, -0.56), (0.13, 0.34, -0.60), 0.022, 6, 0.005),
        tube([(0.13, 0.54, -0.55), (0.13, 0.27, -0.615)], 0.01, m['dark'], sides=8),
        box((0, 0.455, -0.90), (0.15, 0.11, 0.006), m['plate'], bevel=0.002, rot=(0.35, 0, 0)),
        loft([(0, 0.62, -0.79, 0.055, 0.018), (0, 0.55, -0.855, 0.05, 0.012), (0, 0.42, -0.905, 0.042, 0.008)], m['black'], sides=16, exp=3),
    ]
    b += mirror_x(lambda s: [
        loft([(s * 0.105, 0.70, 0.436, 0.012, 0.01), (s * 0.14, 0.715, 0.422, 0.022, 0.026), (s * 0.166, 0.73, 0.40, 0.012, 0.012)], m['amber'], sides=16),
        loft([(s * 0.105, 0.665, -0.80, 0.014, 0.026), (s * 0.115, 0.668, -0.82, 0.016, 0.026), (s * 0.112, 0.668, -0.83, 0.01, 0.018)], m['amber'], sides=14),
        loft([(s * 0.176, 0.525, -0.20, 0.008, 0.01), (s * 0.1865, 0.55, -0.32, 0.008, 0.016), (s * 0.187, 0.60, -0.48, 0.007, 0.014), (s * 0.165, 0.655, -0.62, 0.006, 0.006)], m['trim'], sides=14)])
    join(b, 'ChassisMesh', chassis)

    rider(m, root, steer, hip=(0, 0.895, -0.21), neck=(0, 1.375, -0.135), knee=(0.165, 0.80, 0.185), ankle=(0.12, 0.405, 0.09), grip=(0.285, 1.002, 0.25))
    c.export([root], f'{REPO}/data/build/scooter.glb', f'{REPO}/art/scooter.blend')


os.makedirs(f'{REPO}/data/build', exist_ok=True)
motorbike()
scooter()
