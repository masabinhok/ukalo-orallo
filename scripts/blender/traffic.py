"""Builds the vehicles of the street traffic: light versions of the two bikes, with and without
their rider, and a taxi, a microbus and a small truck. No brands.

Run after vehicles.py: blender --background --factory-startup --python scripts/blender/traffic.py -- <repo>
The game tints the material called Paint; see src/world/fleet.js.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bmesh  # noqa: E402
import bpy  # noqa: E402
import common as c  # noqa: E402
from common import box, empty, join, lathe, loft, material, mirror_x, tube  # noqa: E402

REPO = sys.argv[sys.argv.index('--') + 1]


def mats():
    c._materials.clear()
    return {'paint': material('Paint', (0.8, 0.8, 0.8), 0.35), 'glass': material('Glass', (0.02, 0.026, 0.03), 0.08), 'black': material('Black', (0.02, 0.02, 0.021), 0.7),
            'rubber': material('Rubber', (0.022, 0.021, 0.02), 0.92), 'steel': material('Steel', (0.42, 0.42, 0.42), 0.35, 0.6), 'lamp': material('HeadLamp', (0.8, 0.8, 0.74), 0.15),
            'tail': material('TailLamp', (0.45, 0.015, 0.012), 0.25), 'white': material('White', (0.62, 0.61, 0.57), 0.6), 'wood': material('Wood', (0.24, 0.13, 0.06), 0.85), 'yellow': material('Yellow', (0.75, 0.42, 0.02), 0.5), 'seam': material('Seam', (0.012, 0.012, 0.013), 0.9), 'red': material('BeaconRed', (0.5, 0.02, 0.015), 0.2), 'blue': material('BeaconBlue', (0.02, 0.06, 0.5), 0.2)}


def bike(name, ridden):
    """The detailed vehicle joined into one mesh with few triangles."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=f'{REPO}/data/build/{name}.glb')
    new = [o for o in bpy.data.objects if o not in before]
    at = {o.name.split('.')[0]: o.matrix_world.translation.copy() for o in new}
    game = lambda v: (v.x, v.z, -v.y)
    parts = []
    for o in [o for o in new if o.type == 'MESH']:
        chain, p = [], o
        while p:
            chain.append(p.name.split('.')[0])
            p = p.parent
        person = 'Rider' in chain or any(n.startswith('Hands') for n in chain)
        if (person and not ridden) or any(n.startswith(('Arm', 'Forearm')) for n in chain):
            continue
        world = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = world
        parts.append(o)
    if ridden:  # the game poses the arms of the player; here they are fixed on the grips
        jacket = next(m for m in bpy.data.materials if m.name.startswith('Jacket') and 'Panel' not in m.name)
        for tag, s in (('L', 1), ('R', -1)):
            a, g = game(at['Arm' + tag]), game(at['Grip' + tag])
            elbow = ((a[0] + g[0]) / 2 + s * 0.07, (a[1] + g[1]) / 2 - 0.07, (a[2] + g[2]) / 2 - 0.03)
            parts.append(tube([a, elbow, g], [0.062, 0.05, 0.037], jacket, sides=8, per=3))
    full = join(parts, 'mesh')
    count = sum(len(p.vertices) - 2 for p in full.data.polygons)
    d = full.modifiers.new('fewer', 'DECIMATE')
    d.ratio = min(1, (4200 if ridden else 2600) / count)
    for o in new:
        try:
            if o.type == 'EMPTY' or (o.type == 'MESH' and o not in parts):
                bpy.data.objects.remove(o)
        except ReferenceError:
            pass
    kind = name + ('_rider' if ridden else '')
    root = empty(kind)
    full.name = kind + '_mesh'
    c.attach(full, root)
    return root


def wheels(m, name, root, half, front, rear, r, w):
    """Four wheels, each on its own pivot, so that the game can steer and spin them."""
    for z, end in ((front, 'F'), (rear, 'R')):
        for s, side in ((1, 'L'), (-1, 'R')):
            parts = [lathe((s * half, r, z), [(r * 0.55, -w / 2), (r * 0.62, -w / 2), (r * 0.92, -w * 0.48), (r, -w * 0.3), (r, w * 0.3), (r * 0.92, w * 0.48), (r * 0.62, w / 2), (r * 0.55, w / 2)], m['rubber'], steps=18),
                     lathe((s * (half + w * 0.34), r, z), [(0, 0.05 * s), (r * 0.16, 0.045 * s), (r * 0.2, 0), (r * 0.46, 0.012 * s), (r * 0.5, 0.05 * s), (r * 0.62, 0.055 * s)], m['steel'], steps=14)]
            for k in range(5):  # dark openings between the spokes make the turning visible
                a = 2 * math.pi * k / 5
                parts.append(box((s * (half + w * 0.34 + 0.012), r + math.cos(a) * r * 0.34, z + math.sin(a) * r * 0.34), (0.016, r * 0.17, r * 0.15), m['seam'], 0, 1, rot=(-a, 0, 0)))
            pivot = empty(f'{name}_{end}{side}', (s * half, r, z), parent=root)
            join(parts, f'{name}_{end}{side}_mesh', pivot)


def cabin(rows, mat, sides=24, exp=6, cap=True):
    """Level rounded outlines on top of each other: (y, back, front, half width)."""
    bm = bmesh.new()
    rings = []
    for y, z0, z1, w in rows:
        ring = []
        for k in range(sides):
            a = 2 * math.pi * (k + 0.5) / sides
            cs, sn = math.cos(a), math.sin(a)
            ring.append(bm.verts.new(c.P((math.copysign(abs(cs) ** (2 / exp), cs) * w, y, (z0 + z1) / 2 + math.copysign(abs(sn) ** (2 / exp), sn) * (z1 - z0) / 2))))
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        for k in range(sides):
            bm.faces.new((a[k], a[(k + 1) % sides], b[(k + 1) % sides], b[k]))
    if cap:
        bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return c.finish(bm, 'cabin', mat, 40)


def seams(m, x, lines):
    """Gaps of doors and lids on both sides: (y0, y1, z) upright or (y, z0, z1, True) level."""
    out = []
    for q in lines:
        c_, size = (((q[0] + q[1]) / 2, q[2]), (0.012, q[1] - q[0], 0.012)) if len(q) == 3 else ((q[0], (q[1] + q[2]) / 2), (0.012, 0.012, q[2] - q[1]))
        out += mirror_x(lambda s: [box((s * x, c_[0], c_[1]), size, m['seam'], 0, 1)])
    return out


def handles(m, x, y, zs):
    return [p for z in zs for p in mirror_x(lambda s: [box((s * x, y, z), (0.03, 0.028, 0.13), m['black'], 0.008, 1)])]


def arches(m, x, zs, r, w=0.07):
    """Dark rims around the wheel openings."""
    out = []
    for z in zs:
        out += mirror_x(lambda s: [tube([(s * x, r + math.sin(a) * r * 1.24, z + math.cos(a) * r * 1.24) for a in (0.0, 0.52, 1.05, 1.57, 2.09, 2.62, 3.14)], w * 0.5, m['black'], sides=6, per=1)])
    return out


def wipers(m, y, z, top, half):
    return [tube([(s * half, y, z), (s * half + 0.3, y + 0.17, z - top)], 0.009, m['black'], sides=4, per=1) for s in (-1, 0.15)]


def lamps(m, x, y, front, rear, size):
    return mirror_x(lambda s: [box((s * x, y, front), (*size, 0.05), m['lamp'], 0.012, 1), box((s * x, y + 0.02, rear), (size[0] * 0.8, size[1] * 1.2, 0.05), m['tail'], 0.01, 1)])


def taxi(m):
    p = [loft([(0, 0.57, -1.67, 0.64, 0.25), (0, 0.57, -1.63, 0.7, 0.31), (0, 0.57, -1.45, 0.735, 0.335), (0, 0.57, -0.9, 0.745, 0.34), (0, 0.57, 0.6, 0.745, 0.34), (0, 0.55, 0.95, 0.74, 0.32), (0, 0.52, 1.5, 0.72, 0.26), (0, 0.515, 1.65, 0.69, 0.23), (0, 0.515, 1.7, 0.63, 0.17)], m['paint'], sides=20, exp=5, per=2),
         cabin([(0.8, -1.5, 0.86, 0.71), (0.92, -1.44, 0.76, 0.695), (1.32, -1.2, 0.36, 0.6)], m['glass']),
         cabin([(1.3, -1.23, 0.4, 0.615), (1.37, -1.19, 0.34, 0.6), (1.415, -1.05, 0.2, 0.5)], m['paint']),
         box((0, 0.36, 1.68), (1.36, 0.16, 0.12), m['black'], 0.03, 1), box((0, 0.36, -1.66), (1.36, 0.16, 0.12), m['black'], 0.03, 1), box((0, 1.47, -0.3), (0.42, 0.12, 0.16), m['yellow'], 0.02, 1),
         box((0, 0.55, 1.71), (0.5, 0.1, 0.03), m['black'], 0, 1), box((0, 0.56, -1.7), (0.4, 0.12, 0.02), m['white'], 0, 1)]
    p += mirror_x(lambda s: [tube([(s * 0.655, 0.84, 0.76), (s * 0.565, 1.34, 0.3)], 0.034, m['paint'], sides=6, per=1), tube([(s * 0.705, 0.84, -0.36), (s * 0.6, 1.34, -0.36)], 0.032, m['paint'], sides=6, per=1), tube([(s * 0.66, 0.84, -1.38), (s * 0.565, 1.34, -1.12)], 0.05, m['paint'], sides=6, per=1), box((s * 0.79, 0.93, 0.62), (0.13, 0.09, 0.05), m['black'], 0.015, 1)])
    p += seams(m, 0.744, [(0.36, 0.86, 0.62), (0.36, 0.86, -0.36), (0.36, 0.86, -1.0)]) + handles(m, 0.75, 0.76, [-0.2, -0.85]) + arches(m, 0.735, (1.08, -1.05), 0.28) + wipers(m, 0.9, 0.82, 0.13, 0.3)
    return p + lamps(m, 0.52, 0.6, 1.7, -1.675, (0.24, 0.13))


def micro(m):
    p = [loft([(0, 0.76, -2.31, 0.74, 0.37), (0, 0.76, -2.27, 0.8, 0.42), (0, 0.76, -2.1, 0.835, 0.44), (0, 0.76, 0.0, 0.84, 0.44), (0, 0.76, 2.1, 0.835, 0.43), (0, 0.76, 2.27, 0.8, 0.4), (0, 0.76, 2.33, 0.74, 0.34)], m['paint'], sides=20, exp=6, per=2),
         cabin([(1.08, -2.26, 2.12, 0.825), (1.72, -2.16, 1.72, 0.765)], m['glass'], exp=9),
         cabin([(1.7, -2.18, 1.76, 0.78), (1.84, -2.14, 1.68, 0.76), (1.92, -2.0, 1.5, 0.64)], m['paint'], exp=9),
         box((0, 0.42, 2.32), (1.6, 0.2, 0.14), m['black'], 0.03, 1), box((0, 0.42, -2.28), (1.6, 0.2, 0.12), m['black'], 0.03, 1), box((0, 1.99, -0.5), (1.1, 0.05, 2.4), m['steel'], 0.01, 1), box((0, 0.62, -2.33), (0.4, 0.13, 0.02), m['white'], 0, 1)]
    p += mirror_x(lambda s: [tube([(s * z[2], 1.16, z[0]), (s * z[3], 1.74, z[1])], 0.045, m['paint'], sides=6) for z in ((2.02, 1.68, 0.775, 0.72), (0.95, 0.9, 0.825, 0.775), (-0.42, -0.42, 0.825, 0.775), (-2.18, -2.1, 0.775, 0.72))] + [box((s * 0.95, 1.25, 1.75), (0.16, 0.22, 0.06), m['black'], 0.015, 1), box((s * 0.842, 0.86, -0.1), (0.012, 0.07, 3.6), m['white'], 0, 1)])
    p += seams(m, 0.842, [(0.44, 1.16, 1.62), (0.44, 1.16, 0.86), (0.44, 1.16, -0.42), (1.08, -1.9, -0.42, True)]) + handles(m, 0.846, 0.98, [0.98, -0.3]) + arches(m, 0.83, (1.5, -1.45), 0.33) + wipers(m, 1.2, 2.08, 0.08, 0.34)
    return p + [box((0, 0.86, 2.335), (0.8, 0.1, 0.03), m['black'], 0.01, 1)] + lamps(m, 0.6, 0.84, 2.335, -2.31, (0.24, 0.16))


def truck(m):
    p = [loft([(0, 1.05, 1.15, 0.92, 0.46), (0, 1.05, 2.3, 0.93, 0.47), (0, 1.05, 2.44, 0.9, 0.44), (0, 1.05, 2.49, 0.84, 0.38)], m['paint'], sides=20, exp=6, per=2),
         cabin([(1.4, 1.06, 2.42, 0.905), (2.02, 1.1, 2.2, 0.82)], m['glass'], exp=9),
         cabin([(2.0, 1.06, 2.25, 0.85), (2.13, 1.08, 2.2, 0.83), (2.2, 1.2, 2.05, 0.7)], m['paint'], exp=9),
         box((0, 0.72, -0.4), (0.8, 0.22, 5.0), m['black'], 0.02, 1), box((0, 0.98, -0.95), (2.0, 0.12, 3.9), m['wood'], 0.01, 1), box((0, 1.42, -2.88), (2.0, 0.8, 0.06), m['paint'], 0.01, 1), box((0, 1.6, 0.98), (2.0, 1.2, 0.06), m['paint'], 0.01, 1),
         box((0, 2.32, 1.72), (1.3, 0.26, 0.1), m['yellow'], 0.03, 1), box((0, 0.6, 2.46), (1.8, 0.24, 0.16), m['steel'], 0.03, 1)]
    p += mirror_x(lambda s: [box((s * 0.98, 1.42, -0.95), (0.05, 0.8, 3.9), m['paint'], 0.01, 1), box((s * 1.012, 1.42, -0.95), (0.012, 0.14, 3.7), m['yellow'], 0, 1), box((s * 1.06, 1.6, 2.1), (0.16, 0.3, 0.06), m['black'], 0.015, 1), tube([(s * 0.86, 1.44, 2.32), (s * 0.78, 2.04, 2.13)], 0.045, m['paint'], sides=6, per=1), tube([(s * 0.86, 1.44, 1.13), (s * 0.78, 2.04, 1.16)], 0.055, m['paint'], sides=6, per=1)])
    p += [loft([(x, 1.12, z, 0.24, 0.42), (x, 1.36, z, 0.3, 0.5), (x, 1.5, z, 0.2, 0.36)], m['white'], sides=10, per=1, exp=3) for x in (-0.55, 0.1, 0.62) for z in (-2.2, -1.1, 0.0)]
    p += seams(m, 0.925, [(0.76, 1.44, 2.02), (0.76, 1.44, 1.24)]) + handles(m, 0.93, 1.3, [1.36]) + wipers(m, 1.5, 2.42, 0.05, 0.4)
    p += [box((0, y, 2.5), (1.0, 0.03, 0.05), m['black'], 0, 1) for y in (0.84, 0.92, 1.0)] + mirror_x(lambda s: [box((s * 0.93, 0.93, 1.75), (0.2, 0.1, 1.05), m['black'], 0.02, 1), box((s * 0.95, 0.86, -1.7), (0.34, 0.03, 1.0), m['black'], 0.01, 1)])
    return p + lamps(m, 0.7, 0.94, 2.5, -2.92, (0.22, 0.16))


def jeep(m, police=False):
    """A square off-roader with a hard top."""
    p = [loft([(0, 0.82, -1.86, 0.74, 0.25), (0, 0.83, -1.8, 0.8, 0.29), (0, 0.83, 0.5, 0.8, 0.29), (0, 0.83, 0.62, 0.78, 0.285)], m['paint'], sides=20, exp=9, per=1),
         loft([(0, 0.85, 0.6, 0.7, 0.26), (0, 0.85, 1.2, 0.68, 0.25), (0, 0.83, 1.62, 0.65, 0.24), (0, 0.83, 1.68, 0.62, 0.22)], m['paint'], sides=20, exp=8, per=1),
         loft([(0, 1.08, -0.62, 0.755, 1.2), (0, 1.3, -0.65, 0.74, 1.16), (0, 1.58, -0.69, 0.71, 1.09)], m['glass'], sides=24, exp=12, per=1),
         loft([(0, 1.56, -0.69, 0.75, 1.14), (0, 1.66, -0.69, 0.74, 1.12), (0, 1.7, -0.69, 0.68, 1.05)], m['white' if police else 'black'], sides=24, exp=10, per=1),
         box((0, 0.56, 0), (1.1, 0.16, 3.5), m['seam'], 0.02, 1), box((0, 0.54, 1.84), (1.56, 0.17, 0.16), m['black'], 0.03, 2), box((0, 0.54, -1.96), (1.5, 0.15, 0.14), m['black'], 0.03, 2),
         box((0, 0.83, 1.69), (0.78, 0.34, 0.03), m['black'], 0.02, 1), box((0, 0.56, 1.935), (0.42, 0.11, 0.015), m['white'], 0, 1), box((-0.46, 0.7, -1.87), (0.36, 0.11, 0.015), m['white'], 0, 1),
         lathe((0.12, 1.0, -1.98), [(0, -0.09), (0.2, -0.09), (0.31, -0.08), (0.335, -0.04), (0.335, 0.05), (0.3, 0.09), (0.2, 0.09)], m['rubber'], axis='z', steps=24), lathe((0.12, 1.0, -2.05), [(0, -0.02), (0.15, -0.02), (0.18, 0.02)], m['steel'], axis='z', steps=16)]
    p += [box((x, 0.83, 1.705), (0.045, 0.27, 0.03), m['paint'], 0.008, 1) for x in (-0.3, -0.18, -0.06, 0.06, 0.18, 0.3)]
    p += mirror_x(lambda s: [lathe((s * 0.5, 0.87, 1.69), [(0, 0.035), (0.07, 0.028), (0.1, 0.0)], m['lamp'], axis='z', steps=18), box((s * 0.5, 0.67, 1.7), (0.13, 0.06, 0.03), m['yellow'], 0.01, 1), box((s * 0.68, 0.84, -1.87), (0.12, 0.26, 0.03), m['tail'], 0.01, 1),
                             tube([(s * 0.735, 1.08, 0.56), (s * 0.69, 1.6, 0.4)], 0.035, m['paint'], sides=6, per=1), tube([(s * 0.755, 1.08, -0.4), (s * 0.71, 1.6, -0.42)], 0.045, m['paint'], sides=6, per=1), tube([(s * 0.75, 1.08, -1.78), (s * 0.7, 1.6, -1.74)], 0.05, m['paint'], sides=6, per=1),
                             # Flat wings over the wheels, a step between them.
                             loft([(s * 0.79, 0.62, 1.78, 0.13, 0.03), (s * 0.79, 0.84, 1.6, 0.13, 0.025), (s * 0.79, 0.88, 1.2, 0.13, 0.025), (s * 0.79, 0.82, 0.86, 0.13, 0.025), (s * 0.8, 0.46, 0.66, 0.11, 0.025), (s * 0.8, 0.44, -0.6, 0.1, 0.025)], m['black'], sides=8, exp=6, per=2),
                             box((s * 0.9, 1.17, 0.5), (0.2, 0.16, 0.05), m['black'], 0.02, 1)])
    p += seams(m, 0.802, [(0.58, 1.08, 0.46), (0.58, 1.08, -0.38), (0.58, 1.08, -1.0)]) + handles(m, 0.806, 0.98, [-0.24, -0.86]) + arches(m, 0.79, (-1.15,), 0.37) + wipers(m, 1.1, 0.62, 0.05, 0.32)
    p += [tube([(-0.62, 1.0, 1.0), (-0.79, 1.08, 0.72), (-0.79, 1.3, 0.56), (-0.77, 1.76, 0.42), (-0.77, 1.8, 0.52)], 0.032, m['black'], sides=8, per=2)]
    if police:
        p += [box((0, 1.76, -0.25), (1.0, 0.05, 0.2), m['black'], 0.01, 1), box((0.27, 1.82, -0.25), (0.42, 0.1, 0.17), m['red'], 0.03, 2), box((-0.27, 1.82, -0.25), (0.42, 0.1, 0.17), m['blue'], 0.03, 2)]
        p += mirror_x(lambda s: [box((s * 0.803, 0.86, -0.4), (0.01, 0.2, 1.9), m['white'], 0, 1)])
    else:
        p += [box((x, 1.75, -0.7), (0.03, 0.03, 1.9), m['steel'], 0.008, 1) for x in (-0.6, 0.6)] + [box((0, 1.77, z), (1.24, 0.025, 0.04), m['steel'], 0.008, 1) for z in (-1.6, -1.15, -0.7, -0.25, 0.2)]
        p += [box((0.1, 1.86, -1.1), (0.8, 0.16, 0.6), m['wood'], 0.04, 1)]
    return p


if __name__ == '__main__':
    c.reset()
    roots = [bike(n, r) for n in ('motorbike', 'scooter', 'superbike') for r in (False, True)]
    import supercar
    fine = supercar.build()
    light = join([o for o in fine.children_recursive if o.type == 'MESH'], 'supercar_light')
    world = light.matrix_world.copy()
    light.parent = None
    light.matrix_world = world
    for o in [fine, *fine.children_recursive]:
        if o.type == 'EMPTY':
            bpy.data.objects.remove(o)
    d = light.modifiers.new('fewer', 'DECIMATE')
    d.ratio = 9000 / sum(len(p.vertices) - 2 for p in light.data.polygons)
    root = empty('supercar')
    c.attach(light, root)
    roots.append(root)
    m = mats()
    for name, make, axle in (('taxi', taxi, (0.66, 1.08, -1.05, 0.28, 0.16)), ('micro', micro, (0.74, 1.5, -1.45, 0.33, 0.2)), ('truck', truck, (0.82, 1.75, -1.7, 0.42, 0.26)),
                             ('jeep', jeep, (0.72, 1.2, -1.15, 0.37, 0.23)), ('police', lambda k: jeep(k, True), (0.72, 1.2, -1.15, 0.37, 0.23))):
        root = empty(name)
        join(make(m), name + '_mesh', root)
        wheels(m, name, root, *axle)
        roots.append(root)
    def tris(o):
        return (sum(len(p.vertices) - 2 for p in o.data.polygons) if o.type == 'MESH' else 0) + sum(tris(k) for k in o.children)
    print({r.name: tris(r) for r in roots})
    c.export(roots, f'{REPO}/data/build/traffic.glb', f'{REPO}/art/traffic.blend')
