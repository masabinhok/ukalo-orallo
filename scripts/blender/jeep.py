"""Builds the player's off-roader in full detail. An invented design without a brand.

Run: blender --background --factory-startup --python scripts/blender/jeep.py -- <repo> [picture]
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as c  # noqa: E402
from common import box, empty, join, lathe, loft, material, mirror_x, tube  # noqa: E402
from shell import Shell, alloy_wheel, between, caliper, quad, words  # noqa: E402

R, FRONT, REAR, HALF = 0.37, 1.20, -1.15, 0.72


def mats():
    c._materials.clear()
    return {'paint': material('Paint', (0.1, 0.13, 0.07), 0.34, coat=1.0), 'glass': material('Glass', (0.010, 0.013, 0.015), 0.04), 'dark': material('Plastic', (0.022, 0.022, 0.023), 0.62),
            'black': material('Black', (0.006, 0.006, 0.007), 0.7), 'gap': material('Gap', (0.003, 0.003, 0.003), 0.9), 'rubber': material('Rubber', (0.018, 0.0175, 0.017), 0.92),
            'rim': material('Rim', (0.06, 0.06, 0.062), 0.42, 0.7), 'disc': material('Disc', (0.3, 0.3, 0.3), 0.4, 1.0), 'caliper': material('Caliper', (0.12, 0.12, 0.12), 0.5, 0.8),
            'lamp': material('HeadLamp', (0.88, 0.9, 0.92), 0.08), 'tail': material('TailLamp', (0.5, 0.01, 0.01), 0.2), 'amber': material('Amber', (0.75, 0.27, 0.01), 0.2),
            'steel': material('Steel', (0.5, 0.5, 0.5), 0.28, 1.0), 'plate': material('Plate', (0.62, 0.61, 0.57), 0.5), 'canvas': material('Canvas', (0.19, 0.15, 0.09), 0.95), 'white': material('Roof', (0.72, 0.71, 0.67), 0.35)}


# Tub and bonnet.
TUB = [
    ([(-1.86, 0), (1.78, 0)], [(-1.86, 0.52), (1.78, 0.50)]),
    ([(-1.86, 0.70), (-1.75, 0.74), (0.6, 0.74), (0.9, 0.70), (1.70, 0.66), (1.78, 0.62)], [(-1.86, 0.52), (1.78, 0.50)]),
    ([(-1.86, 0.74), (-1.78, 0.795), (0.55, 0.80), (0.85, 0.745), (1.70, 0.69), (1.78, 0.655)], [(-1.86, 0.57), (1.78, 0.55)]),
    ([(-1.86, 0.75), (-1.78, 0.81), (0.55, 0.815), (0.85, 0.755), (1.70, 0.70), (1.78, 0.665)], [(-1.86, 0.80), (1.78, 0.78)]),
    ([(-1.86, 0.74), (-1.78, 0.80), (0.55, 0.805), (0.85, 0.745), (1.70, 0.69), (1.78, 0.655)], [(-1.86, 1.03), (0.5, 1.03), (0.9, 1.01), (1.70, 0.95), (1.78, 0.92)]),
    ([(-1.86, 0.71), (-1.78, 0.765), (0.55, 0.77), (0.85, 0.70), (1.70, 0.64), (1.78, 0.61)], [(-1.86, 1.07), (0.5, 1.075), (0.9, 1.07), (1.70, 1.005), (1.78, 0.97)]),
    ([(-1.86, 0.40), (1.78, 0.34)], [(-1.86, 1.075), (0.5, 1.085), (0.9, 1.10), (1.70, 1.03), (1.78, 0.985)]),
    ([(-1.86, 0), (1.78, 0)], [(-1.86, 1.075), (0.5, 1.09), (0.9, 1.115), (1.70, 1.04), (1.78, 0.99)]),
]
# Cabin with an upright windscreen.
CAB = [
    ([(-1.84, 0), (0.66, 0)], [(-1.84, 1.02), (0.66, 1.02)]),
    ([(-1.84, 0.72), (-1.76, 0.765), (0.45, 0.765), (0.66, 0.70)], [(-1.84, 1.03), (0.66, 1.03)]),
    ([(-1.84, 0.715), (-1.76, 0.76), (0.45, 0.76), (0.66, 0.695)], [(-1.84, 1.10), (0.66, 1.08)]),
    ([(-1.84, 0.68), (-1.70, 0.715), (0.30, 0.715), (0.45, 0.70), (0.66, 0.66)], [(-1.84, 1.52), (-1.72, 1.58), (0.28, 1.58), (0.42, 1.44), (0.66, 1.09)]),
    ([(-1.84, 0.62), (-1.70, 0.665), (0.28, 0.665), (0.42, 0.66), (0.66, 0.64)], [(-1.84, 1.56), (-1.72, 1.655), (0.24, 1.66), (0.42, 1.455), (0.66, 1.10)]),
    ([(-1.84, 0.30), (0.66, 0.34)], [(-1.84, 1.58), (-1.72, 1.69), (0.22, 1.695), (0.42, 1.47), (0.66, 1.105)]),
    ([(-1.84, 0), (0.66, 0)], [(-1.84, 1.585), (-1.72, 1.70), (0.22, 1.705), (0.42, 1.475), (0.66, 1.108)]),
]


def flare(m, z, front):
    """Wide wheel arch with a square shoulder."""
    out = []
    for s in (1, -1):
        pts = []
        for i in range(17):
            a = math.radians(4 + 172 * i / 16)
            q = 6  # squared-off circle
            cs, sn = math.cos(a), math.sin(a)
            k = 0.475 / (abs(cs) ** q + abs(sn) ** q) ** (1 / q) * 0.985
            pts.append((s * 0.835, R + 0.015 + sn * k, z + cs * k, 0.085, 0.022))
        out.append(loft(pts, m['dark'], sides=12, exp=5, per=2))
    return out


def body(m, police=False):
    t, k = Shell(TUB, -1.86, 1.78, [(-1.86, 0), (1.4, 0), (1.78, 0.05)], [(-1.86, 0.03), (-1.5, 0)], sharp=(1, 2)), Shell(CAB, -1.84, 0.66, [(-1.84, 0), (0.2, 0.02), (0.66, 0.07)], [(-1.84, 0.03), (-1.5, 0)], sharp=(1,))
    T, K = (lambda r: r / 7), (lambda r: r / 6)
    p = [t.body(m['paint'], 80, 56, [(FRONT, R, 0.455, 0.50), (REAR, R, 0.455, 0.50)], m['black']), k.body(m['paint'], 70, 48)]
    # Glass: side panes with rounded corners, windscreen, rear window.
    for z0, z1 in ((-1.70, -1.02), (-0.92, -0.36), (-0.27, 0.36)):
        lo, hi = K(2.16), K(2.93)
        top = 0.20 if z1 > 0 else z1
        p += k.patch(lambda u, v, a=z0, b=z1, e=top: ((a + 0.03 * (1 - math.sin(math.pi * min(max(v, 0.02), 0.98)) ** 0.3)) * (1 - u) + (b + (e - b) * v - 0.03 * (1 - math.sin(math.pi * min(max(v, 0.02), 0.98)) ** 0.3)) * u, lo + (hi - lo) * v), m['glass'], 0.004, 14, 10)
    p += k.patch(between(0.30, 0.635, [(0.30, K(4.22)), (0.635, K(4.12))], [(0.30, 1), (0.635, 1)]), m['glass'], 0.004, 16, 10)
    p += [loft([(0, 1.335, -1.842, 0.55, 0.17), (0, 1.335, -1.856, 0.54, 0.16)], m['glass'], sides=32, exp=7, per=1)]
    # White roof skin and gutters.
    p += k.patch(between(-1.70, 0.20, [(-1.70, K(4.25)), (0.20, K(4.25))], [(-1.70, 1), (0.20, 1)]), m['white'], 0.006, 16, 8)
    # Gaps of doors, bonnet, tailgate; hinges and handles.
    for a, b in ((-0.31, 0.50), (-0.97, -0.33)):
        p += t.line([(a, T(5.0)), (a, T(3.6)), (a, T(2.5)), (a + 0.08, T(2.25)), (b - 0.08, T(2.25)), (b, T(2.5)), (b, T(3.6)), (b, T(5.0))], m['gap'], 0.007)
    p += t.line([(0.82, T(4.55)), (1.2, T(4.52)), (1.66, T(4.5))], m['gap'], 0.008) + t.line([(0.80, T(4.55)), (0.80, T(6)), (0.80, 1)], m['gap'], 0.008)
    p += mirror_x(lambda s: [loft([(s * 0.823, 0.955, z + 0.075, 0.008, 0.010), (s * 0.838, 0.958, z + 0.05, 0.012, 0.014), (s * 0.838, 0.958, z - 0.05, 0.012, 0.014), (s * 0.823, 0.955, z - 0.075, 0.008, 0.010)], m['dark'], sides=12, exp=4) for z in (-0.20, -0.86)]
                 + [box((s * 0.822, y, z), (0.016, 0.05, 0.075), m['paint'], 0.006, 2) for z in (0.47, -0.36) for y in (0.70, 0.92)]
                 + [box((s * 0.60, 1.075, 1.05), (0.03, 0.03, 0.06), m['dark'], 0.008, 2)])
    p += [box((s * 0.24, 1.108, 1.15), (0.20, 0.02, 0.30), m['dark'], 0.008, 2, rot=(0.09, 0, 0)) for s in (1, -1)] + [box((s * 0.24, 1.12, 1.03 + i * 0.05), (0.17, 0.006, 0.014), m['black'], 0, 1, rot=(0.09, 0, 0)) for s in (1, -1) for i in range(5)]
    # Face: dark panel with level bars, round lamps with light rings, indicators, bumper, winch.
    p += [loft([(0, 0.79, 1.765, 0.60, 0.155), (0, 0.79, 1.805, 0.60, 0.155), (0, 0.79, 1.815, 0.585, 0.14)], m['dark'], sides=36, exp=8, per=1)]
    p += [box((0, 0.70 + i * 0.045, 1.822), (0.66, 0.018, 0.018), m['black' if i % 2 else 'steel'], 0.005, 2) for i in range(5)]
    p += mirror_x(lambda s: [lathe((s * 0.465, 0.80, 1.812), [(0.108, -0.02), (0.112, 0.012), (0.104, 0.020), (0.096, 0.012)], m['steel'], axis='z', steps=40), lathe((s * 0.465, 0.80, 1.812), [(0.096, 0.010), (0.080, 0.018), (0.062, 0.022)], m['glass'], axis='z', steps=40),
                             lathe((s * 0.465, 0.80, 1.812), [(0.062, 0.022), (0.040, 0.030), (0, 0.034)], m['lamp'], axis='z', steps=32), loft([(s * 0.83, 0.905, 1.50, 0.050, 0.012), (s * 0.83, 0.912, 1.44, 0.055, 0.018), (s * 0.83, 0.905, 1.38, 0.050, 0.012)], m['amber'], sides=16, exp=4)])
    bar = lambda z, y, w, d: [loft([(x, y, z - (0.10 if d > 0 else -0.10) * (abs(x) / w) ** 4, 0.075, 0.075 - 0.02 * (abs(x) / w) ** 3) for x in [i / 8 * w for i in range(-8, 9)]], m['dark'], sides=16, side_hint=(0, 0, 1), exp=5, per=1)]
    p += bar(1.90, 0.56, 0.84, 1) + bar(-1.95, 0.56, 0.80, -1)
    p += [box((0, 0.635, 1.90), (0.44, 0.09, 0.12), m['black'], 0.02, 3), lathe((0, 0.655, 1.90), [(0, -0.14), (0.034, -0.14), (0.034, 0.14), (0, 0.14)], m['steel'], steps=20), box((0, 0.55, 1.985), (0.40, 0.095, 0.008), m['plate'], 0.002, 1), box((0, 0.42, 1.80), (0.9, 0.012, 0.26), m['steel'], 0.004, 1, rot=(-0.5, 0, 0))]
    p += mirror_x(lambda s: [tube([(s * 0.30, 0.60, 1.96), (s * 0.30, 0.56, 2.015), (s * 0.30, 0.515, 1.96)], 0.012, m['steel'], sides=10), lathe((s * 0.60, 0.565, 1.945), [(0.045, -0.01), (0.048, 0.008), (0.040, 0.012), (0, 0.014)], m['lamp'], axis='z', steps=24)])
    p += flare(m, FRONT, True) + flare(m, REAR, False)
    # Steps, snorkel, mirrors, wipers, aerial.
    p += mirror_x(lambda s: [tube([(s * 0.70, 0.46, 0.62), (s * 0.90, 0.40, 0.54), (s * 0.90, 0.40, -0.50), (s * 0.70, 0.46, -0.58)], 0.026, m['dark'], sides=12), box((s * 0.905, 0.428, 0.02), (0.07, 0.012, 0.86), m['rubber'], 0.004, 1),
                             tube([(s * 0.76, 1.10, 0.50), (s * 0.86, 1.13, 0.52), (s * 0.90, 1.16, 0.52)], 0.012, m['dark'], sides=10), loft([(s * 0.95, 1.21, 0.555, 0.055, 0.075), (s * 0.95, 1.21, 0.53, 0.083, 0.108), (s * 0.95, 1.21, 0.495, 0.085, 0.110)], m['dark'], sides=22, exp=4),
                             loft([(s * 0.95, 1.21, 0.4945, 0.076, 0.100), (s * 0.95, 1.21, 0.492, 0.076, 0.100)], m['steel'], sides=22, exp=4, per=1)])
    p += [tube([(-0.80, 0.98, 1.02), (-0.835, 1.03, 0.92), (-0.835, 1.10, 0.66), (-0.80, 1.35, 0.52), (-0.765, 1.68, 0.40), (-0.765, 1.76, 0.38)], 0.030, m['dark'], sides=14), loft([(-0.765, 1.75, 0.36, 0.038, 0.038), (-0.765, 1.79, 0.42, 0.042, 0.045), (-0.765, 1.79, 0.49, 0.036, 0.040)], m['dark'], sides=16, exp=4)]
    p += [tube([(x, 1.125, 0.66), (x + 0.30, 1.30, 0.575)], 0.007, m['black'], sides=6) for x in (-0.42, 0.10)] + [tube([(0.74, 1.10, 0.62), (0.75, 1.95, 0.52)], [0.005, 0.002], m['black'], sides=5)]
    if police:
        p += beacons(m)
    else:  # Roof rack: rails, slats, a rolled tarpaulin, two boxes, a jerrycan, a light bar.
        p += mirror_x(lambda s: [tube([(s * 0.62, 1.80, 0.12), (s * 0.62, 1.80, -1.60)], 0.014, m['dark'], sides=10), tube([(s * 0.62, 1.88, 0.10), (s * 0.62, 1.88, -1.58)], 0.011, m['dark'], sides=10)] + [tube([(s * 0.62, 1.70, z), (s * 0.62, 1.88, z)], 0.010, m['dark'], sides=8) for z in (0.08, -0.45, -1.0, -1.55)])
        p += [box((0, 1.80, 0.08 - i * 0.18), (1.24, 0.012, 0.05), m['dark'], 0.004, 1) for i in range(10)] + [tube([(-0.62, y, z), (0.62, y, z)], 0.011, m['dark'], sides=10) for y in (1.88,) for z in (0.10, -1.58)]
        p += [loft([(-0.46, 1.895, -0.18, 0.06, 0.06), (-0.42, 1.90, -0.18, 0.085, 0.085), (0.42, 1.90, -0.18, 0.085, 0.085), (0.46, 1.895, -0.18, 0.06, 0.06)], m['canvas'], sides=20, side_hint=(0, 0, 1), exp=2.2, wrinkle=0.010), box((0.20, 1.93, -0.70), (0.62, 0.24, 0.42), m['dark'], 0.03, 3), box((0.20, 2.055, -0.70), (0.64, 0.03, 0.44), m['black'], 0.012, 2),
              loft([(-0.36, 1.82, -0.70, 0.085, 0.17), (-0.36, 2.02, -0.70, 0.085, 0.17), (-0.36, 2.07, -0.70, 0.05, 0.12)], m['paint'], sides=18, exp=5, per=2), box((0, 1.845, 0.155), (0.86, 0.05, 0.04), m['black'], 0.01, 2), box((0, 1.845, 0.177), (0.82, 0.03, 0.006), m['lamp'], 0.002, 1)]
    # Tail: upright lamps, spare wheel, ladder.
    p += mirror_x(lambda s: [box((s * 0.665, 0.86, -1.862), (0.10, 0.25, 0.03), m['dark'], 0.012, 2), box((s * 0.665, 0.92, -1.880), (0.078, 0.095, 0.012), m['tail'], 0.006, 2), box((s * 0.665, 0.81, -1.880), (0.078, 0.07, 0.012), m['amber'], 0.006, 2)])
    p += [box((-0.44, 0.70, -1.885), (0.34, 0.095, 0.008), m['plate'], 0.002, 1), box((0.10, 1.0, -1.90), (0.18, 0.18, 0.10), m['dark'], 0.02, 2)]
    p += [] if police else [tube([(x, 1.88, -1.60), (x, 1.78, -1.87), (x, 0.70, -1.93)], 0.011, m['dark'], sides=8) for x in (-0.66, -0.44)] + [tube([(-0.66, y, -1.925 + 0.02 * i), (-0.44, y, -1.925 + 0.02 * i)], 0.009, m['dark'], sides=8) for i, y in enumerate((0.85, 1.10, 1.35, 1.60))]
    # Frame, axles, springs.
    p += [box((0, 0.46, 0), (0.98, 0.14, 3.5), m['black'], 0.02, 1)] + [tube([(-0.62, R, z), (0.62, R, z)], 0.045, m['black'], sides=12) for z in (FRONT, REAR)] + [lathe((0.1, R, z), [(0, -0.10), (0.10, -0.07), (0.12, 0), (0.10, 0.07), (0, 0.10)], m['black'], steps=20) for z in (FRONT, REAR)]
    for z in (FRONT, REAR):
        for q in (1, -1):
            p += caliper(m, (q * (HALF - 0.03), R, z), 0.16, q)
    return p


def beacons(m):
    """Blue light bar, white doors with letters, search lamp."""
    red, blue = material('BeaconRed', (0.5, 0.02, 0.015), 0.12), material('BeaconBlue', (0.02, 0.06, 0.5), 0.12)
    p = [box((0, 1.735, -0.20), (1.06, 0.035, 0.22), m['black'], 0.01, 2), box((0, 1.785, -0.20), (0.16, 0.075, 0.18), m['white'], 0.02, 3), box((0.31, 1.790, -0.20), (0.44, 0.09, 0.20), red, 0.035, 4), box((-0.31, 1.790, -0.20), (0.44, 0.09, 0.20), blue, 0.035, 4)]
    p += mirror_x(lambda s: [box((s * 0.822, 0.84, 0.01), (0.012, 0.20, 1.28), m['white'], 0.004, 1), words('POLICE', (s * 0.830, 0.84, 0.01), 0.20, blue_paint(), 1, 0.002, turn=s * 90)])
    return p


def blue_paint():
    return material('Lettering', (0.02, 0.05, 0.22), 0.4)


def tread(m, at, radius, w):
    """Blocks of an all-terrain tyre."""
    out = []
    n = 34
    for i in range(n):
        for x, d in ((-0.40, 0), (-0.14, 0.5), (0.14, 0), (0.40, 0.5)):
            a = 2 * math.pi * (i + d) / n
            edge = abs(x) > 0.3
            r = radius - (0.010 if edge else 0.001)
            out.append(box((at[0] + x * w, at[1] + math.cos(a) * r, at[2] + math.sin(a) * r), (w * (0.20 if edge else 0.22), 0.022, 0.044), m['rubber'], 0, 1, rot=(a, 0, 0)))
    return out


def build(police=False):
    m = mats()
    root = empty('jeep')
    spare = alloy_wheel(m, 'spare', root, (0, 0, 0), 0.345, 0.21, -1, spokes=6, rim=0.225, disc=0.1)
    import bpy
    w = spare.children[0]
    from mathutils import Matrix
    w.parent = None
    w.matrix_world = Matrix.Translation(c.P((0.10, 1.03, -2.03))) @ Matrix.Rotation(math.radians(-90), 4, 'Z')
    bpy.data.objects.remove(spare)
    join(body(m, police) + [w], 'jeep_mesh', root)
    for z, end in ((FRONT, 'F'), (REAR, 'R')):
        for q, side in ((1, 'L'), (-1, 'R')):
            at = (q * HALF, R, z)
            node = alloy_wheel(m, f'jeep_{end}{side}', root, at, R - 0.008, 0.235, q, spokes=6, rim=0.235, disc=0.16)
            mesh = node.children[0]
            mesh.parent = None
            mesh.matrix_world = Matrix.Translation(c.P(at)) if mesh.matrix_world.translation.length > 0.01 else mesh.matrix_world
            join([mesh] + tread(m, at, R, 0.235), f'jeep_{end}{side}_mesh', node)
    return root


if __name__ == '__main__':
    ARGS = sys.argv[sys.argv.index('--') + 1:]
    REPO = ARGS[0]
    c.reset()
    root = build(len(ARGS) > 2)
    if len(ARGS) < 3:  # a third argument only shows the police version
        c.export([root], f'{REPO}/data/build/jeep.glb', f'{REPO}/art/jeep.blend')
    if len(ARGS) > 1:
        import preview
        preview.shots(ARGS[1], views=((3.4, 1.9, 4.6), (-3.4, 2.0, -4.6), (5.6, 1.2, 0.0), (0.4, 1.4, 5.8)), target=(0, 0.95, 0), size=(760, 480), samples=10)
