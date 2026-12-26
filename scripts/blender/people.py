"""Builds the people of Kathmandu and the weapons.

Run: blender --background --factory-startup --python scripts/blender/people.py -- <repo>
Every body, also a cow and a dog, is an empty with one mesh per bone, named <body>_<Bone>, standing upright with the arms
down. The game turns the bones (src/people/bodies.js), so the joints here must match JOINTS there.
Material names are colour slots that the game fills in for each person.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bmesh  # noqa: E402
import bpy  # noqa: E402
import common as c  # noqa: E402
from common import box, empty, join, lathe, loft, material, tube  # noqa: E402

REPO = sys.argv[sys.argv.index('--') + 1]
SHOULDER, ELBOW, WRIST, HIP, KNEE, ANKLE = 1.41, 1.14, 0.89, 0.90, 0.49, 0.09
ARM_X, LEG_X = 0.185, 0.092


def mats():
    c._materials.clear()
    tones = {'Skin': (0.42, 0.24, 0.15), 'Hair': (0.012, 0.01, 0.009), 'Shirt': (0.3, 0.3, 0.32), 'Trousers': (0.07, 0.08, 0.11), 'Shoes': (0.04, 0.03, 0.025),
             'Trim': (0.4, 0.1, 0.06), 'Eye': (0.6, 0.57, 0.52), 'Lip': (0.3, 0.12, 0.09), 'Steel': (0.05, 0.05, 0.055), 'Wood': (0.16, 0.075, 0.035)}
    return {n: material(n, t, 0.85) for n, t in tones.items()}


HEAD = 1.60
# Height over the middle of the head, half width, depth in front and behind.
SKULL = [(-0.118, 0.018, 0.058, -0.012), (-0.11, 0.034, 0.077, 0.012), (-0.088, 0.05, 0.086, 0.04), (-0.055, 0.061, 0.087, 0.064), (-0.02, 0.068, 0.087, 0.083), (0.02, 0.072, 0.088, 0.094),
         (0.06, 0.073, 0.09, 0.097), (0.09, 0.066, 0.08, 0.088), (0.112, 0.047, 0.056, 0.064), (0.124, 0.02, 0.022, 0.028)]
# Forms of the face: x (both sides), height, spread sideways, spread in height, how far it comes out.
FORMS = [(0, 0.022, 0.0075, 0.02, 0.009), (0, -0.006, 0.0085, 0.016, 0.013), (0, -0.025, 0.0105, 0.0115, 0.0215), (0.0125, -0.032, 0.006, 0.007, 0.009), (0.031, 0.013, 0.0145, 0.0105, -0.0115), (0.03, 0.035, 0.02, 0.008, 0.0045),
         (0.046, -0.02, 0.016, 0.014, 0.004), (0, -0.062, 0.018, 0.0085, 0.0065), (0, -0.079, 0.02, 0.006, -0.004), (0, -0.1, 0.017, 0.011, 0.006), (0.04, -0.055, 0.014, 0.018, -0.003)]


def skull_at(dy):
    for p, q in zip(SKULL, SKULL[1:]):
        if dy <= q[0]:
            k = max(0.0, (dy - p[0]) / (q[0] - p[0]))
            return [p[i] + (q[i] - p[i]) * k for i in (1, 2, 3)]
    return SKULL[-1][1:]


def skin_point(a, dy, grow=0.0, forms=True):
    """A point of the head; a = 0 is the left side, a quarter turn the front."""
    w, front, back = skull_at(dy)
    cs, sn = math.cos(a), math.sin(a)
    x, z = math.copysign(abs(cs) ** 0.88, cs) * (w + grow), math.copysign(abs(sn) ** 0.88, sn) * ((front if sn > 0 else back) + grow)
    if forms and sn > 0.05:
        for fx, fy, sx, sy, out in FORMS:
            for side in ((1, -1) if fx else (1,)):
                z += out * math.exp(-((x - side * fx) / sx) ** 2 - ((dy - fy) / sy) ** 2)
    return (x, HEAD + dy, z)


def shell(mat, angles, levels, grow, keep=None, forms=True):
    """The head, or a layer over it such as hair. keep(a, dy) says where the layer is."""
    bm = bmesh.new()
    rows = [[bm.verts.new(c.P(skin_point(a, dy, grow(a, dy) if callable(grow) else grow, forms))) for a in angles] for dy in levels]
    n = len(angles)
    for i in range(len(rows) - 1):
        for k in range(n):
            j = (k + 1) % n
            mid = (levels[i] + levels[i + 1]) / 2
            if keep is None or keep((angles[k] + angles[j] + (2 * math.pi if j == 0 else 0)) / 2, mid):
                bm.faces.new((rows[i][k], rows[i][j], rows[i + 1][j], rows[i + 1][k]))
    if keep is None:
        bm.faces.new(list(reversed(rows[0])))
    bm.faces.new(rows[-1])
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    return c.finish(bm, 'shell', mat, 60)


def scalp(mat, line, thick):
    """Hair: a layer that begins exactly at the hairline."""
    bm = bmesh.new()
    n, steps = 32, [0, 0.06, 0.16, 0.3, 0.45, 0.6, 0.74, 0.86, 0.94, 1.0]
    rows = []
    for t in steps:
        row = []
        for k in range(n):
            a = 2 * math.pi * k / n
            dy = line(a) + (0.124 - line(a)) * t
            row.append(bm.verts.new(c.P(skin_point(a, dy, -0.001 if t == 0 else thick * min(1.0, 0.55 + t * 2) + 0.0012 * math.sin(a * 11 + dy * 60), False))))
        rows.append(row)
    for p, q in zip(rows, rows[1:]):
        for k in range(n):
            bm.faces.new((p[k], p[(k + 1) % n], q[(k + 1) % n], q[k]))
    bm.faces.new(rows[-1])
    for t, row in zip(steps, rows):  # the crown is round
        for v in row:
            v.co.z += thick * 0.9 * t ** 3
    return c.finish(bm, 'scalp', mat, 60)


def head(m, hair, cap):
    y = HEAD
    # More points where the face is.
    front = [math.pi * (0.5 + 0.5 * math.copysign(abs(t) ** 1.35, t)) for t in [i / 13 for i in range(-13, 14)]]
    back = [math.pi + math.pi * i / 9 for i in range(1, 9)]
    angles = front + back
    levels = [-0.118, -0.112, -0.104, -0.096, -0.088, -0.08, -0.073, -0.067, -0.061, -0.055, -0.047, -0.04, -0.034, -0.028, -0.022, -0.015, -0.006, 0.003, 0.012, 0.021, 0.03, 0.038, 0.05, 0.065, 0.08, 0.093, 0.104, 0.114, 0.121, 0.124]
    parts = [shell(m['Skin'], angles, levels, 0.0),
             loft([(0, 1.4, -0.016, 0.062, 0.058), (0, 1.45, -0.014, 0.053, 0.053), (0, 1.5, -0.006, 0.05, 0.053), (0, 1.545, 0.0, 0.049, 0.05)], m['Skin'], sides=14, per=2, cap=False)]
    for s in (1, -1):
        x, ey, ez = s * 0.031, y + 0.0115, 0.0672
        parts.append(loft([(x, ey - 0.0115, ez, 0.002, 0.002), (x, ey - 0.008, ez, 0.0098, 0.0092), (x, ey, ez, 0.0135, 0.0122), (x, ey + 0.008, ez, 0.0098, 0.0092), (x, ey + 0.0115, ez, 0.002, 0.002)], m['Eye'], sides=10, per=1))
        parts.append(lathe((x, ey - 0.0005, ez + 0.0116), [(0, 0.0012), (0.0042, 0.0008), (0.0056, -0.0012)], m['Hair'], axis='z', steps=10))
        parts.append(tube([(x - s * 0.0145, ey - 0.001, ez + 0.0065), (x - s * 0.007, ey + 0.0066, ez + 0.0115), (x + s * 0.004, ey + 0.0072, ez + 0.011), (x + s * 0.0145, ey - 0.0005, ez + 0.0035)], [0.0022, 0.0034, 0.0034, 0.002], m['Skin'], sides=6, per=2))
        parts.append(tube([(x - s * 0.013, ey - 0.0005, ez + 0.0085), (x - s * 0.006, ey + 0.0044, ez + 0.0135), (x + s * 0.004, ey + 0.0048, ez + 0.013), (x + s * 0.0145, ey + 0.0002, ez + 0.0055)], 0.0011, m['Hair'], sides=4, per=2))
        parts.append(tube([(s * 0.0145, y + 0.029, 0.0905), (s * 0.028, y + 0.0355, 0.0895), (s * 0.045, y + 0.031, 0.0765)], [0.0028, 0.0034, 0.0016], m['Hair'], sides=5, per=2))
        parts.append(loft([(s * 0.0715, y - 0.03, -0.004, 0.005, 0.007), (s * 0.077, y - 0.012, -0.007, 0.0065, 0.012), (s * 0.0815, y + 0.01, -0.011, 0.0065, 0.017), (s * 0.08, y + 0.026, -0.011, 0.005, 0.013), (s * 0.0755, y + 0.032, -0.008, 0.003, 0.005)], m['Skin'], sides=8, per=2))
    parts.append(tube([(-0.0215, y - 0.0605, 0.0812), (-0.008, y - 0.0565, 0.0905), (0, y - 0.058, 0.0912), (0.008, y - 0.0565, 0.0905), (0.0215, y - 0.0605, 0.0812)], [0.0012, 0.0032, 0.003, 0.0032, 0.0012], m['Lip'], sides=6, per=2))
    parts.append(tube([(-0.02, y - 0.0615, 0.0812), (0, y - 0.0665, 0.0902), (0.02, y - 0.0615, 0.0812)], [0.0012, 0.004, 0.0012], m['Lip'], sides=6, per=3))

    def line(a):  # the hairline: high over the forehead, in front of the ears, down to the neck
        f = math.sin(a)
        ease = lambda lo, hi: (lambda t: t * t * (3 - 2 * t))(min(1.0, max(0.0, (f - lo) / (hi - lo))))
        return -0.07 + 0.045 * ease(-0.45, -0.2) + 0.034 * ease(-0.1, 0.16) + 0.06 * ease(0.2, 0.75)

    thick = 0.013 if hair else 0.0095
    if cap != 'beanie':
        parts.append(scalp(m['Hair'], line, thick))
    if hair == 'long':
        parts.append(loft([(0, y + 0.04, -0.082, 0.068, 0.026), (0, y - 0.06, -0.095, 0.074, 0.03), (0, y - 0.2, -0.118, 0.062, 0.025), (0, y - 0.34, -0.13, 0.03, 0.015)], m['Hair'], sides=12, per=2))
    if hair == 'bun':
        parts.append(loft([(0, y - 0.055, -0.098, 0.02, 0.018), (0, y - 0.035, -0.112, 0.043, 0.032), (0, y - 0.005, -0.118, 0.047, 0.036), (0, y + 0.025, -0.11, 0.03, 0.024), (0, y + 0.034, -0.1, 0.008, 0.008)], m['Hair'], sides=12, per=2))
    if cap == 'topi':
        parts.append(loft([(0, y + 0.062, -0.004, 0.0875, 0.104), (0, y + 0.115, -0.006, 0.084, 0.1), (0, y + 0.15, -0.012, 0.068, 0.086), (0, y + 0.158, -0.014, 0.03, 0.05)], m['Trim'], sides=18, per=2, exp=2.3))
    if cap == 'police':
        parts.append(loft([(0, y + 0.06, -0.004, 0.088, 0.104), (0, y + 0.1, -0.004, 0.09, 0.106), (0, y + 0.128, 0.0, 0.118, 0.13), (0, y + 0.15, -0.012, 0.1, 0.11)], m['Shirt'], sides=20, per=1))
        parts.append(loft([(0, y + 0.074, 0.075, 0.08, 0.008), (0, y + 0.062, 0.135, 0.066, 0.006), (0, y + 0.055, 0.158, 0.03, 0.004)], m['Shoes'], sides=10, per=1))
    if cap == 'beanie':
        parts.append(loft([(0, y + 0.03, -0.006, 0.086, 0.103), (0, y + 0.06, -0.006, 0.088, 0.105), (0, y + 0.062, -0.006, 0.083, 0.1), (0, y + 0.115, -0.014, 0.072, 0.086), (0, y + 0.15, -0.024, 0.035, 0.045), (0, y + 0.155, -0.026, 0.01, 0.012)], m['Trim'], sides=20, per=2))
    return parts


def torso(m, kind):
    lady = kind in ('woman', 'sari')
    w = 0.88 if lady else 1.0
    parts = [loft([(0, 0.95, 0, 0.14 * w, 0.1), (0, 1.03, 0.004, 0.134 * w, 0.097), (0, 1.14, 0.007, 0.147 * w, 0.106), (0, 1.25, 0.01, 0.166 * w, 0.119 if lady else 0.115), (0, 1.33, 0.004, 0.176 * w, 0.111),
                   (0, 1.395, -0.004, 0.168 * w, 0.092), (0, 1.435, -0.01, 0.118 * w, 0.074), (0, 1.462, -0.014, 0.066, 0.06), (0, 1.472, -0.014, 0.05, 0.05)], m['Shirt'], sides=20, per=2, exp=2.5, wrinkle=0.005)]
    if kind == 'man':  # collar, buttons, and a shirt worn over the trousers
        parts.append(loft([(0, 1.447, -0.012, 0.07, 0.066), (0, 1.476, -0.018, 0.061, 0.06), (0, 1.486, -0.02, 0.058, 0.057)], m['Shirt'], sides=16, per=1, cap=False))
        parts.append(loft([(0, 0.855, 0, 0.184, 0.134), (0, 0.93, 0, 0.17, 0.121), (0, 1.0, 0.002, 0.148, 0.106), (0, 1.07, 0.005, 0.134, 0.096)], m['Shirt'], sides=20, per=2, exp=2.6, cap=False, wrinkle=0.008))
        parts += [box((0.004, yy, zz), (0.011, 0.011, 0.005), m['Trim'], bevel=0.002, segments=1) for yy, zz in ((1.4, 0.094), (1.32, 0.119), (1.23, 0.129), (1.14, 0.12), (1.05, 0.112))]
        parts.append(box((0.085, 1.3, 0.106), (0.062, 0.066, 0.006), m['Shirt'], bevel=0.002, segments=1, rot=(-0.05, 0.3, 0)))
    if kind == 'topi':  # waistcoat
        parts.append(loft([(0, 0.915, 0, 0.174, 0.129), (0, 1.1, 0.005, 0.161, 0.12), (0, 1.27, 0.008, 0.183, 0.13), (0, 1.38, -0.004, 0.182, 0.108), (0, 1.43, -0.01, 0.136, 0.09)], m['Trousers'], sides=20, per=2, exp=2.6, cap=False))
        parts.append(box((0, 1.15, 0.124), (0.012, 0.36, 0.006), m['Shoes'], bevel=0, segments=1, rot=(-0.02, 0, 0)))
    if kind == 'police':
        parts.append(loft([(0, 0.965, 0, 0.152, 0.112), (0, 1.0, 0, 0.15, 0.11)], m['Shoes'], sides=20, per=1, exp=2.6, cap=False))
        parts.append(box((0, 0.983, 0.114), (0.045, 0.034, 0.008), m['Trim'], bevel=0.003, segments=1))
        parts.append(loft([(0, 1.447, -0.012, 0.07, 0.066), (0, 1.476, -0.018, 0.061, 0.06)], m['Shirt'], sides=16, per=1, cap=False))
        for s in (1, -1):
            parts.append(box((s * 0.122, 1.421, -0.008), (0.075, 0.011, 0.045), m['Trim'], bevel=0.003, segments=1, rot=(0, 0, -s * 0.42)))
            parts.append(box((s * 0.082, 1.29, 0.11), (0.065, 0.075, 0.01), m['Shirt'], bevel=0.003, segments=1, rot=(-0.05, s * 0.3, 0)))
        parts.append(box((0.08, 1.35, 0.108), (0.035, 0.035, 0.008), m['Trim'], bevel=0.002, segments=1))
    if kind == 'woman':  # shawl over one shoulder
        parts.append(tube([(0.13, 1.02, 0.112), (0.02, 1.2, 0.136), (-0.1, 1.38, 0.096), (-0.118, 1.452, -0.01), (-0.09, 1.33, -0.122), (0.0, 1.12, -0.118)], [0.03, 0.035, 0.037, 0.034, 0.034, 0.026], m['Trim'], sides=10, per=2))
    if kind == 'sari':  # the end of the cloth goes across the front and hangs down the back
        parts.append(loft([(-0.1, 0.94, 0.085, 0.07, 0.02), (-0.02, 1.12, 0.118, 0.085, 0.022), (0.05, 1.28, 0.125, 0.078, 0.022), (0.098, 1.4, 0.082, 0.06, 0.02), (0.104, 1.458, -0.012, 0.055, 0.018), (0.095, 1.38, -0.105, 0.07, 0.018), (0.085, 1.1, -0.135, 0.085, 0.014), (0.08, 0.82, -0.16, 0.08, 0.01)], m['Trim'], sides=12, per=3))
    if kind in ('jacket', 'puffer'):
        fat = 1.0 if kind == 'jacket' else 1.09
        rows = [(0, 0.885, 0, 0.181, 0.13), (0, 0.94, 0, 0.174, 0.123), (0, 1.1, 0.005, 0.16, 0.12), (0, 1.27, 0.008, 0.184, 0.13), (0, 1.38, -0.004, 0.176, 0.108), (0, 1.435, -0.012, 0.13, 0.09), (0, 1.475, -0.02, 0.083, 0.076), (0, 1.5, -0.024, 0.08, 0.074)]
        if kind == 'puffer':  # quilted: narrow at every seam
            rows = [(0, yy, 0.005, (0.166 + 0.018 * min(1, max(0, (yy - 1.0) / 0.25)) - 0.06 * max(0, (yy - 1.38) / 0.1) + 0.05 * max(0, 0.98 - yy)) * fat * k, (0.122 + 0.008 * min(1, max(0, (yy - 1.0) / 0.25)) - 0.03 * max(0, (yy - 1.38) / 0.1)) * fat * k)
                    for i in range(8) for yy, k in ((0.9 + i * 0.073, 0.93), (0.9 + i * 0.073 + 0.036, 1.03))] + [(0, 1.49, -0.018, 0.086, 0.08), (0, 1.515, -0.022, 0.082, 0.076)]
        parts.append(loft(rows, m['Trim'], sides=20, per=1 if kind == 'puffer' else 2, exp=2.6, wrinkle=0 if kind == 'puffer' else 0.006, cap=False))
        parts.append(tube([(0, 0.91, 0.124 * fat), (0, 1.1, 0.127 * fat), (0, 1.27, 0.14 * fat), (0, 1.38, 0.106 * fat), (0, 1.44, 0.082 * fat)], 0.004 if kind == 'jacket' else 0.009, m['Shoes'], sides=5, per=2))
        if kind == 'jacket':  # the hood lies on the back
            parts.append(loft([(0, 1.36, -0.115, 0.05, 0.016), (0, 1.41, -0.125, 0.1, 0.032), (0, 1.46, -0.105, 0.108, 0.036), (0, 1.5, -0.075, 0.09, 0.025)], m['Trim'], sides=14, per=2))
    return parts


def hand(m, x, s):
    """Palm, four bent fingers and a thumb. The palm looks at the body."""
    w = WRIST
    out = [loft([(x, w + 0.015, 0.0, 0.0195, 0.0255), (x, w - 0.025, 0.002, 0.0165, 0.032), (x, w - 0.06, 0.004, 0.0165, 0.0405), (x - s * 0.002, w - 0.088, 0.005, 0.0135, 0.039), (x - s * 0.002, w - 0.094, 0.005, 0.008, 0.03)], m['Skin'], sides=10, per=2)]
    for i, (z, long) in enumerate(((0.034, 0.066), (0.0145, 0.074), (-0.005, 0.069), (-0.0235, 0.055))):
        out.append(tube([(x - s * 0.001, w - 0.082, z), (x - s * 0.003, w - 0.082 - long * 0.42, z + 0.001), (x - s * 0.011, w - 0.082 - long * 0.76, z + 0.001), (x - s * 0.022, w - 0.082 - long * 0.98, z)], [0.0092, 0.0088, 0.008, 0.0058], m['Skin'], sides=6, per=1))
    out.append(tube([(x - s * 0.004, w - 0.022, 0.024), (x - s * 0.009, w - 0.05, 0.05), (x - s * 0.013, w - 0.078, 0.058), (x - s * 0.017, w - 0.098, 0.057)], [0.0125, 0.0115, 0.0095, 0.0068], m['Skin'], sides=7, per=1))
    return out


def limbs(m, kind):
    lady = kind in ('woman', 'sari')
    sleeve = 'Trim' if kind in ('jacket', 'puffer') else 'Shirt'
    k = 1.16 if kind == 'puffer' else 1.07 if kind == 'jacket' else 0.88 if lady else 1.0
    out = {}
    for s, tag in ((1, 'L'), (-1, 'R')):
        x = s * ARM_X * (0.9 if lady else 1)
        # The sleeve starts inside the chest and turns down over the shoulder.
        shoulder = [(x - s * 0.105, SHOULDER - 0.020, -0.006, 0.036 * k, 0.050), (x - s * 0.062, SHOULDER - 0.026, -0.003, 0.043 * k, 0.054 * k), (x - s * 0.028, SHOULDER - 0.050, 0, 0.047 * k, 0.055 * k), (x - s * 0.010, SHOULDER - 0.090, 0, 0.0475 * k, 0.054 * k)]
        short = kind in ('man', 'police', 'sari')
        if short:
            out['Arm' + tag] = [loft(shoulder + [(x - s * 0.002, SHOULDER - 0.135, 0, 0.050 * k, 0.0545 * k), (x, SHOULDER - 0.19, 0, 0.0525 * k, 0.0565 * k)], m[sleeve], sides=12, per=2, wrinkle=0.003),
                                loft([(x, SHOULDER - 0.12, 0, 0.038 * k, 0.042 * k), (x, SHOULDER - 0.18, 0, 0.043 * k, 0.046 * k), (x, ELBOW + 0.03, 0, 0.038 * k, 0.04 * k), (x, ELBOW - 0.05, 0, 0.0385 * k, 0.041 * k)], m['Skin'], sides=12, per=2)]
        else:
            out['Arm' + tag] = [loft(shoulder + [(x - s * 0.002, SHOULDER - 0.14, 0, 0.0475 * k, 0.0525 * k), (x, ELBOW + 0.03, 0, 0.046 * k, 0.048 * k), (x, ELBOW - 0.05, 0, 0.045 * k, 0.047 * k)], m[sleeve], sides=12, per=2, wrinkle=0.004)]
        fore = [(x, ELBOW + 0.05, 0, 0.038 * k, 0.04 * k), (x, ELBOW - 0.05, 0, 0.0385 * k, 0.041 * k), (x, ELBOW - 0.12, 0, 0.034 * k, 0.036 * k), (x, WRIST + 0.005, 0, 0.0215 * k, 0.0275 * k)] if short else \
               [(x, ELBOW + 0.05, 0, 0.046 * k, 0.048 * k), (x, ELBOW - 0.05, 0, 0.045 * k, 0.047 * k), (x, WRIST + 0.03, 0, 0.035 * k, 0.037 * k), (x, WRIST - 0.002, 0, 0.033 * k, 0.035 * k)]
        out['Fore' + tag] = [loft(fore, m['Skin' if short else sleeve], sides=12, per=2, wrinkle=0 if short else 0.004)] + hand(m, x, s)
        lx, slim = s * LEG_X, 0.88 if lady else 1.0
        out['Thigh' + tag] = [loft([(lx, HIP + 0.05, 0, 0.066, 0.08), (lx, HIP - 0.05, 0, 0.083 * slim, 0.095 * slim), (lx, 0.68, 0.002, 0.073 * slim, 0.082 * slim), (lx, KNEE + 0.06, 0.004, 0.06 * slim, 0.066 * slim), (lx, KNEE - 0.06, 0.0, 0.057 * slim, 0.063 * slim)], m['Trousers'], sides=14, per=2, wrinkle=0.004)]
        out['Shin' + tag] = [loft([(lx, KNEE + 0.06, 0.004, 0.06 * slim, 0.066 * slim), (lx, KNEE - 0.06, 0.0, 0.057 * slim, 0.063 * slim), (lx, 0.25, -0.004, 0.053 * slim, 0.06 * slim), (lx, ANKLE, 0, 0.051, 0.062), (lx, ANKLE - 0.035, 0.006, 0.05, 0.066)], m['Trousers'], sides=14, per=2, wrinkle=0.005)]
        shoe = [loft([(lx, 0.052, -0.083, 0.022, 0.026), (lx, 0.058, -0.055, 0.037, 0.047), (lx, 0.058, 0.0, 0.04, 0.052), (lx, 0.05, 0.06, 0.043, 0.04), (lx, 0.038, 0.125, 0.045, 0.028), (lx, 0.03, 0.168, 0.036, 0.021), (lx, 0.027, 0.186, 0.016, 0.012)], m['Shoes'], sides=12, per=2, exp=2.4),
                loft([(lx, 0.01, -0.086, 0.022, 0.012), (lx, 0.01, -0.055, 0.041, 0.0125), (lx, 0.01, 0.06, 0.047, 0.0125), (lx, 0.01, 0.13, 0.049, 0.0125), (lx, 0.012, 0.178, 0.032, 0.011), (lx, 0.013, 0.192, 0.012, 0.008)], m['Eye' if kind in ('man', 'puffer') else 'Shoes'], sides=10, per=2, exp=4)]
        out['Foot' + tag] = shoe
    return out


def hips(m, kind):
    if kind == 'sari':  # wrapped to the ankles, with pleats in front
        parts = [loft([(0, 0.13, 0.01, 0.178, 0.158), (0, 0.4, 0.006, 0.17, 0.15), (0, 0.7, 0.002, 0.172, 0.14), (0, 0.88, 0, 0.162, 0.122), (0, 1.0, 0, 0.128, 0.099)], m['Trousers'], sides=24, per=3, exp=2.3, wrinkle=0.012)]
        parts += [loft([(xx, 0.14, 0.166, 0.012, 0.016), (xx * 0.8, 0.5, 0.153, 0.011, 0.015), (xx * 0.5, 0.93, 0.113, 0.008, 0.012)], m['Trousers'], sides=6, per=2) for xx in (-0.05, -0.02, 0.01, 0.04)]
        parts.append(loft([(0, 0.128, 0.01, 0.181, 0.161), (0, 0.17, 0.01, 0.1805, 0.1605)], m['Trim'], sides=24, per=1, exp=2.3, cap=False))
        return parts
    if kind in ('woman', 'topi'):  # kurta or long daura
        low, wide = (0.5, 0.2) if kind == 'woman' else (0.66, 0.185)
        return [loft([(0, low, 0, wide, 0.155), (0, low + 0.14, 0, wide * 0.95, 0.142), (0, 0.86, 0, 0.165, 0.125), (0, 1.0, 0, 0.137, 0.1)], m['Shirt'], sides=20, per=3, exp=2.4, wrinkle=0.012)]
    return [loft([(0, 0.79, 0, 0.09, 0.078), (0, 0.84, 0, 0.155, 0.112), (0, 0.92, 0, 0.158, 0.114), (0, 1.0, 0, 0.142, 0.1), (0, 1.04, 0, 0.13, 0.092)], m['Trousers'], sides=20, per=2, exp=2.5)]


BODIES = {'man': (None, None), 'topi': (None, 'topi'), 'woman': ('long', None), 'police': (None, 'police'), 'jacket': (None, None), 'sari': ('bun', None), 'puffer': (None, 'beanie')}


def save(kind, bones, m, ratio, near=None):
    """One mesh per bone, and a version with few triangles for further away."""
    root = empty(kind)
    for bone, parts in bones.items():
        full = join(parts, f'{kind}_{bone}', root)
        low = full.copy()
        low.data = full.data.copy()
        low.name = f'{kind}__low_{bone}'
        bpy.context.scene.collection.objects.link(low)
        low.modifiers.new('fewer', 'DECIMATE').ratio = ratio * (0.6 if bone in ('Head', 'ForeL', 'ForeR') else 1)
        if near and bone[:4] not in ('Head', 'Thig', 'Shin'):
            full.modifiers.new('fewer', 'DECIMATE').ratio = near
    return root


def body(m, kind):
    hair, cap = BODIES[kind]
    return save(kind, {'Hips': hips(m, kind), 'Chest': torso(m, kind), 'Head': head(m, hair, cap), **limbs(m, kind)}, m, 0.1, near=0.55)


def cow(m):
    """A street cow with a hump and a dewlap. Bones: Hips is the trunk, Chest the neck, Arm and Thigh the legs, FootL the tail."""
    sk, dark, horn = m['Skin'], m['Hair'], m['Shoes']
    trunk = [loft([(0, 1.08, -0.86, 0.07, 0.1), (0, 1.06, -0.8, 0.18, 0.21), (0, 1.02, -0.6, 0.245, 0.285), (0, 0.98, -0.2, 0.285, 0.335), (0, 0.99, 0.2, 0.275, 0.335), (0, 1.03, 0.5, 0.22, 0.3), (0, 1.08, 0.7, 0.15, 0.23), (0, 1.1, 0.8, 0.08, 0.14)], sk, sides=20, per=3, exp=2.3),
             loft([(0, 1.28, 0.24, 0.05, 0.05), (0, 1.36, 0.36, 0.1, 0.1), (0, 1.37, 0.46, 0.1, 0.1), (0, 1.28, 0.6, 0.06, 0.07)], sk, sides=12, per=3),
             loft([(0, 0.7, -0.5, 0.05, 0.05), (0, 0.66, -0.42, 0.1, 0.07), (0, 0.69, -0.3, 0.07, 0.05)], m['Lip'], sides=10, per=2)]
    neck = [loft([(0, 1.12, 0.58, 0.15, 0.24), (0, 1.17, 0.8, 0.12, 0.19), (0, 1.24, 1.0, 0.095, 0.14), (0, 1.28, 1.1, 0.085, 0.11)], sk, sides=16, per=3), loft([(0, 0.9, 0.62, 0.03, 0.12), (0, 0.93, 0.8, 0.025, 0.12), (0, 1.05, 0.98, 0.02, 0.08)], sk, sides=8, per=2)]
    face = [loft([(0, 1.33, 1.05, 0.075, 0.09), (0, 1.3, 1.14, 0.1, 0.11), (0, 1.2, 1.28, 0.082, 0.09), (0, 1.1, 1.41, 0.062, 0.068), (0, 1.06, 1.47, 0.066, 0.062), (0, 1.045, 1.5, 0.045, 0.042)], sk, sides=16, per=3, exp=2.4),
            loft([(0, 1.075, 1.45, 0.068, 0.064), (0, 1.05, 1.495, 0.058, 0.052), (0, 1.042, 1.51, 0.03, 0.028)], m['Lip'], sides=12, per=2)]
    for s in (1, -1):
        face.append(tube([(s * 0.065, 1.385, 1.08), (s * 0.13, 1.42, 1.07), (s * 0.165, 1.5, 1.09), (s * 0.145, 1.58, 1.12)], [0.026, 0.022, 0.014, 0.004], horn, sides=8, per=3))
        face.append(loft([(s * 0.085, 1.345, 1.06, 0.012, 0.022), (s * 0.15, 1.325, 1.045, 0.012, 0.045), (s * 0.215, 1.285, 1.035, 0.008, 0.035), (s * 0.24, 1.27, 1.03, 0.003, 0.008)], sk, sides=8, per=2, side_hint=(0, 0, 1)))
        face.append(loft([(s * 0.088, 1.262, 1.2, 0.006, 0.006), (s * 0.09, 1.275, 1.2, 0.016, 0.02), (s * 0.088, 1.29, 1.2, 0.006, 0.006)], dark, sides=8, per=2))
        face.append(box((s * 0.03, 1.068, 1.505), (0.018, 0.014, 0.012), dark, bevel=0.004, segments=1))
    bones = {'Hips': trunk, 'Chest': neck, 'Head': face,
             'FootL': [tube([(0, 1.19, -0.85), (0, 1.05, -0.93), (0, 0.75, -0.95), (0, 0.5, -0.94)], [0.03, 0.022, 0.014, 0.012], sk, sides=8, per=3), loft([(0, 0.55, -0.94, 0.014, 0.014), (0, 0.42, -0.945, 0.035, 0.035), (0, 0.3, -0.94, 0.008, 0.008)], dark, sides=8, per=2)]}
    for s, tag in ((1, 'L'), (-1, 'R')):
        x, z = s * 0.15, 0.5
        bones['Arm' + tag] = [loft([(x * 0.9, 1.02, z, 0.07, 0.13), (x, 0.85, z, 0.075, 0.12), (x, 0.62, z, 0.055, 0.07), (x, 0.4, z + 0.01, 0.048, 0.054)], sk, sides=12, per=2)]
        bones['Fore' + tag] = [loft([(x, 0.5, z, 0.049, 0.056), (x, 0.4, z + 0.01, 0.048, 0.054), (x, 0.2, z, 0.031, 0.037), (x, 0.1, z, 0.04, 0.046), (x, 0.07, z + 0.01, 0.04, 0.05)], sk, sides=12, per=2), loft([(x, 0.085, z + 0.01, 0.042, 0.052), (x, 0.0, z + 0.025, 0.052, 0.066)], horn, sides=12, per=1)]
        z = -0.62
        bones['Thigh' + tag] = [loft([(x * 0.9, 1.06, z, 0.09, 0.19), (x, 0.88, z + 0.02, 0.09, 0.17), (x, 0.68, z - 0.01, 0.062, 0.095), (x, 0.42, z - 0.06, 0.042, 0.058)], sk, sides=12, per=2)]
        bones['Shin' + tag] = [loft([(x, 0.53, z - 0.035, 0.05, 0.074), (x, 0.42, z - 0.06, 0.042, 0.058), (x, 0.2, z - 0.045, 0.032, 0.038), (x, 0.1, z - 0.03, 0.041, 0.047), (x, 0.07, z - 0.02, 0.041, 0.051)], sk, sides=12, per=2), loft([(x, 0.085, z - 0.02, 0.043, 0.053), (x, 0.0, z - 0.005, 0.053, 0.067)], horn, sides=12, per=1)]
    return save('cow', bones, m, 0.16)


def dog(m):
    """A street dog: lean, pricked ears, curled tail."""
    sk, dark, pale = m['Skin'], m['Hair'], m['Shirt']
    trunk = [loft([(0, 0.44, -0.3, 0.035, 0.05), (0, 0.44, -0.25, 0.065, 0.08), (0, 0.44, -0.1, 0.068, 0.078), (0, 0.42, 0.06, 0.08, 0.1), (0, 0.42, 0.18, 0.078, 0.108), (0, 0.45, 0.26, 0.055, 0.08), (0, 0.47, 0.3, 0.025, 0.04)], sk, sides=16, per=3)]
    neck = [loft([(0, 0.45, 0.2, 0.06, 0.085), (0, 0.52, 0.28, 0.05, 0.062), (0, 0.59, 0.34, 0.046, 0.05)], sk, sides=12, per=2)]
    face = [loft([(0, 0.62, 0.3, 0.03, 0.035), (0, 0.63, 0.34, 0.055, 0.052), (0, 0.625, 0.39, 0.05, 0.047), (0, 0.6, 0.44, 0.029, 0.03), (0, 0.59, 0.5, 0.022, 0.022), (0, 0.588, 0.515, 0.012, 0.012)], sk, sides=14, per=3), loft([(0, 0.597, 0.503, 0.011, 0.008), (0, 0.597, 0.52, 0.012, 0.01), (0, 0.595, 0.526, 0.004, 0.004)], dark, sides=8, per=1),
            loft([(0, 0.573, 0.42, 0.024, 0.01), (0, 0.572, 0.47, 0.018, 0.009), (0, 0.574, 0.5, 0.009, 0.006)], pale, sides=8, per=2)]
    for s in (1, -1):
        face.append(loft([(s * 0.035, 0.665, 0.345, 0.02, 0.008), (s * 0.045, 0.7, 0.34, 0.016, 0.006), (s * 0.05, 0.735, 0.345, 0.003, 0.002)], sk, sides=8, per=2))
        face.append(loft([(s * 0.032, 0.63, 0.416, 0.002, 0.002), (s * 0.033, 0.637, 0.416, 0.007, 0.007), (s * 0.032, 0.644, 0.415, 0.002, 0.002)], dark, sides=6, per=2))
    bones = {'Hips': trunk, 'Chest': neck, 'Head': face, 'FootL': [tube([(0, 0.48, -0.28), (0, 0.56, -0.36), (0, 0.66, -0.36), (0, 0.69, -0.29), (0, 0.65, -0.25)], [0.02, 0.022, 0.022, 0.017, 0.006], sk, sides=8, per=3)]}
    for s, tag in ((1, 'L'), (-1, 'R')):
        x, z = s * 0.052, 0.17
        bones['Arm' + tag] = [loft([(x, 0.43, z, 0.032, 0.05), (x, 0.35, z - 0.005, 0.03, 0.04), (x, 0.2, z - 0.01, 0.019, 0.022)], sk, sides=9, per=2)]
        bones['Fore' + tag] = [loft([(x, 0.24, z - 0.01, 0.02, 0.024), (x, 0.17, z - 0.01, 0.017, 0.019), (x, 0.05, z, 0.014, 0.015), (x, 0.03, z + 0.004, 0.017, 0.02)], sk, sides=9, per=2), loft([(x, 0.018, z - 0.015, 0.014, 0.014), (x, 0.018, z + 0.012, 0.02, 0.018), (x, 0.013, z + 0.036, 0.013, 0.011)], pale, sides=8, per=2)]
        z = -0.21
        bones['Thigh' + tag] = [loft([(x, 0.45, z, 0.036, 0.066), (x, 0.36, z + 0.01, 0.035, 0.058), (x, 0.26, z + 0.005, 0.024, 0.034), (x, 0.2, z - 0.02, 0.018, 0.024)], sk, sides=9, per=2)]
        bones['Shin' + tag] = [loft([(x, 0.25, z - 0.002, 0.023, 0.031), (x, 0.17, z - 0.045, 0.017, 0.022), (x, 0.06, z - 0.04, 0.014, 0.016), (x, 0.03, z - 0.035, 0.017, 0.02)], sk, sides=9, per=2), loft([(x, 0.018, z - 0.055, 0.014, 0.014), (x, 0.018, z - 0.028, 0.02, 0.018), (x, 0.013, z - 0.004, 0.013, 0.011)], pale, sides=8, per=2)]
    return save('dog', bones, m, 0.2)


def weapons(m):
    """The origin is the middle of the grip; the barrel points forward."""
    st, wo = m['Steel'], m['Wood']
    pistol = [box((0, 0.062, 0.05), (0.026, 0.034, 0.18), st, 0.004), box((0, 0.0, -0.012), (0.026, 0.1, 0.042), wo, 0.006, rot=(0.22, 0, 0)), box((0, 0.024, 0.045), (0.008, 0.006, 0.05), st, 0), box((0, 0.083, -0.03), (0.006, 0.01, 0.008), st, 0)]
    shotgun = [tube([(0, 0.075, 0.12), (0, 0.075, 0.72)], 0.012, st, sides=10, per=1), tube([(0, 0.046, 0.12), (0, 0.046, 0.6)], 0.012, st, sides=8, per=1), box((0, 0.055, 0.04), (0.036, 0.062, 0.2), st, 0.006),
               box((0, 0.045, 0.4), (0.042, 0.042, 0.17), wo, 0.012), loft([(0, 0.05, -0.05, 0.016, 0.026), (0, 0.01, -0.12, 0.017, 0.028), (0, -0.005, -0.34, 0.02, 0.06)], wo, sides=10, per=2)]
    rifle = [tube([(0, 0.075, 0.3), (0, 0.075, 0.62)], 0.009, st, sides=8, per=1), box((0, 0.065, 0.06), (0.038, 0.07, 0.28), st, 0.006), box((0, 0.072, 0.29), (0.044, 0.05, 0.2), wo, 0.01), box((0, 0.0, -0.02), (0.028, 0.1, 0.04), wo, 0.006, rot=(0.25, 0, 0)),
             box((0, -0.035, 0.12), (0.026, 0.18, 0.055), st, 0.006, rot=(-0.28, 0, 0)), box((0, 0.045, -0.2), (0.032, 0.085, 0.24), wo, 0.012), box((0, 0.115, 0.58), (0.006, 0.03, 0.01), st, 0), box((0, 0.112, 0.02), (0.014, 0.018, 0.05), st, 0.002)]
    out = []
    for name, parts in (('pistol', pistol), ('shotgun', shotgun), ('rifle', rifle)):
        root = empty(name)
        join(parts, name + '_mesh', root)
        out.append(root)
    return out


if __name__ == '__main__':
    c.reset()
    m = mats()
    roots = [body(m, k) for k in BODIES] + [cow(m), dog(m)] + weapons(m)
    dg = bpy.context.evaluated_depsgraph_get()
    for r in roots:
        n = {True: 0, False: 0}
        for o in r.children:
            if o.type == 'MESH':
                n['__low_' in o.name] += sum(len(p.vertices) - 2 for p in o.evaluated_get(dg).data.polygons)
        print(r.name, 'near', n[False], 'far', n[True])
    os.makedirs(f'{REPO}/data/build', exist_ok=True)
    c.export(roots, f'{REPO}/data/build/people.glb', f'{REPO}/art/people.blend')
