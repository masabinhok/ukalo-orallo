"""Builds the vehicles of the street traffic: light versions of the two bikes, with and without
their rider, and a taxi, a microbus and a small truck. No brands.

Run after vehicles.py: blender --background --factory-startup --python scripts/blender/traffic.py -- <repo>
The game tints the material called Paint; see src/world/fleet.js.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402
import common as c  # noqa: E402
from common import box, empty, join, lathe, loft, material, mirror_x, tube  # noqa: E402

REPO = sys.argv[sys.argv.index('--') + 1]


def mats():
    c._materials.clear()
    return {'paint': material('Paint', (0.8, 0.8, 0.8), 0.35), 'glass': material('Glass', (0.02, 0.026, 0.03), 0.08), 'black': material('Black', (0.02, 0.02, 0.021), 0.7),
            'rubber': material('Rubber', (0.022, 0.021, 0.02), 0.92), 'steel': material('Steel', (0.42, 0.42, 0.42), 0.35, 0.6), 'lamp': material('HeadLamp', (0.8, 0.8, 0.74), 0.15),
            'tail': material('TailLamp', (0.45, 0.015, 0.012), 0.25), 'white': material('White', (0.62, 0.61, 0.57), 0.6), 'wood': material('Wood', (0.24, 0.13, 0.06), 0.85), 'yellow': material('Yellow', (0.75, 0.42, 0.02), 0.5)}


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


def wheels(m, half, front, rear, r, w):
    out = []
    for z in (front, rear):
        out += mirror_x(lambda s: [lathe((s * half, r, z), [(0, -w / 2), (r * 0.6, -w / 2), (r * 0.92, -w * 0.48), (r, -w * 0.3), (r, w * 0.3), (r * 0.92, w * 0.48), (r * 0.6, w / 2), (0, w / 2)], m['rubber'], steps=16),
                                   lathe((s * (half + w * 0.5), r, z), [(0, 0.012 * s), (r * 0.5, 0.008 * s), (r * 0.58, -0.01 * s)], m['steel'], steps=12)])
    return out


def lamps(m, x, y, front, rear, size):
    return mirror_x(lambda s: [box((s * x, y, front), (*size, 0.05), m['lamp'], 0.012, 1), box((s * x, y + 0.02, rear), (size[0] * 0.8, size[1] * 1.2, 0.05), m['tail'], 0.01, 1)])


def taxi(m):
    p = [loft([(0, 0.5, -1.66, 0.62, 0.2), (0, 0.55, -1.6, 0.71, 0.3), (0, 0.57, -0.9, 0.745, 0.34), (0, 0.57, 0.6, 0.745, 0.34), (0, 0.53, 1.2, 0.73, 0.3), (0, 0.48, 1.62, 0.69, 0.23), (0, 0.46, 1.7, 0.6, 0.16)], m['paint'], sides=20, exp=5, per=2),
         loft([(0, 0.86, -0.32, 0.7, 1.24), (0, 1.0, -0.36, 0.67, 1.12), (0, 1.32, -0.42, 0.59, 0.88)], m['glass'], sides=20, exp=5, per=1),
         loft([(0, 1.3, -0.42, 0.605, 0.9), (0, 1.38, -0.42, 0.585, 0.85), (0, 1.42, -0.42, 0.5, 0.72)], m['paint'], sides=20, exp=5, per=1),
         box((0, 0.36, 1.68), (1.36, 0.16, 0.12), m['black'], 0.03, 1), box((0, 0.36, -1.66), (1.36, 0.16, 0.12), m['black'], 0.03, 1), box((0, 1.47, -0.3), (0.42, 0.12, 0.16), m['yellow'], 0.02, 1),
         box((0, 0.55, 1.71), (0.5, 0.1, 0.03), m['black'], 0, 1), box((0, 0.56, -1.7), (0.4, 0.12, 0.02), m['white'], 0, 1)]
    p += mirror_x(lambda s: [tube([(s * 0.615, 0.86, 0.77), (s * 0.515, 1.34, 0.34)], 0.03, m['paint'], sides=6), tube([(s * 0.715, 0.86, -0.42), (s * 0.605, 1.34, -0.42)], 0.035, m['paint'], sides=6), tube([(s * 0.61, 0.86, -1.4), (s * 0.51, 1.34, -1.17)], 0.045, m['paint'], sides=6), box((s * 0.79, 0.93, 0.62), (0.13, 0.09, 0.05), m['black'], 0.015, 1)])
    return p + wheels(m, 0.66, 1.08, -1.05, 0.28, 0.16) + lamps(m, 0.52, 0.62, 1.68, -1.68, (0.22, 0.13))


def micro(m):
    p = [loft([(0, 0.72, -2.3, 0.72, 0.36), (0, 0.76, -2.24, 0.82, 0.44), (0, 0.76, 0.0, 0.84, 0.44), (0, 0.76, 1.95, 0.83, 0.43), (0, 0.7, 2.28, 0.78, 0.36), (0, 0.66, 2.36, 0.68, 0.28)], m['paint'], sides=20, exp=6, per=2),
         loft([(0, 1.16, -0.06, 0.825, 2.22), (0, 1.35, -0.1, 0.81, 2.14), (0, 1.72, -0.16, 0.76, 1.98)], m['glass'], sides=24, exp=7, per=1),
         loft([(0, 1.7, -0.16, 0.775, 2.0), (0, 1.84, -0.16, 0.75, 1.94), (0, 1.92, -0.16, 0.62, 1.78)], m['paint'], sides=24, exp=7, per=1),
         box((0, 0.42, 2.32), (1.6, 0.2, 0.14), m['black'], 0.03, 1), box((0, 0.42, -2.28), (1.6, 0.2, 0.12), m['black'], 0.03, 1), box((0, 1.99, -0.5), (1.1, 0.05, 2.4), m['steel'], 0.01, 1), box((0, 0.62, -2.33), (0.4, 0.13, 0.02), m['white'], 0, 1)]
    p += mirror_x(lambda s: [tube([(s * z[2], 1.16, z[0]), (s * z[3], 1.74, z[1])], 0.045, m['paint'], sides=6) for z in ((1.96, 1.64, 0.755, 0.69), (0.95, 0.88, 0.83, 0.77), (-0.35, -0.38, 0.83, 0.77), (-2.07, -1.95, 0.75, 0.69))] + [box((s * 0.95, 1.25, 1.75), (0.16, 0.22, 0.06), m['black'], 0.015, 1), box((s * 0.842, 0.86, -0.1), (0.012, 0.07, 3.6), m['white'], 0, 1)])
    return p + wheels(m, 0.74, 1.5, -1.45, 0.33, 0.2) + lamps(m, 0.62, 0.78, 2.32, -2.31, (0.22, 0.15))


def truck(m):
    p = [loft([(0, 1.05, 1.15, 0.92, 0.46), (0, 1.05, 1.9, 0.93, 0.47), (0, 0.98, 2.42, 0.9, 0.4), (0, 0.92, 2.5, 0.8, 0.3)], m['paint'], sides=20, exp=6, per=2),
         loft([(0, 1.46, 1.72, 0.9, 0.68), (0, 1.7, 1.68, 0.87, 0.62), (0, 2.02, 1.62, 0.81, 0.52)], m['glass'], sides=20, exp=7, per=1),
         loft([(0, 2.0, 1.62, 0.84, 0.56), (0, 2.14, 1.62, 0.8, 0.52), (0, 2.2, 1.62, 0.66, 0.42)], m['paint'], sides=20, exp=7, per=1),
         box((0, 0.72, -0.4), (0.8, 0.22, 5.0), m['black'], 0.02, 1), box((0, 0.98, -0.95), (2.0, 0.12, 3.9), m['wood'], 0.01, 1), box((0, 1.42, -2.88), (2.0, 0.8, 0.06), m['paint'], 0.01, 1), box((0, 1.6, 0.98), (2.0, 1.2, 0.06), m['paint'], 0.01, 1),
         box((0, 2.32, 1.72), (1.3, 0.26, 0.1), m['yellow'], 0.03, 1), box((0, 0.6, 2.46), (1.8, 0.24, 0.16), m['steel'], 0.03, 1)]
    p += mirror_x(lambda s: [box((s * 0.98, 1.42, -0.95), (0.05, 0.8, 3.9), m['paint'], 0.01, 1), box((s * 1.012, 1.42, -0.95), (0.012, 0.14, 3.7), m['yellow'], 0, 1), box((s * 1.06, 1.6, 2.1), (0.16, 0.3, 0.06), m['black'], 0.015, 1), tube([(s * 0.82, 1.46, 2.33), (s * 0.735, 2.04, 2.09)], 0.045, m['paint'], sides=6), tube([(s * 0.82, 1.46, 1.1), (s * 0.735, 2.04, 1.15)], 0.05, m['paint'], sides=6)])
    p += [loft([(x, 1.12, z, 0.24, 0.42), (x, 1.36, z, 0.3, 0.5), (x, 1.5, z, 0.2, 0.36)], m['white'], sides=10, per=1, exp=3) for x in (-0.55, 0.1, 0.62) for z in (-2.2, -1.1, 0.0)]
    return p + wheels(m, 0.82, 1.75, -1.7, 0.42, 0.26) + lamps(m, 0.7, 0.98, 2.47, -2.92, (0.22, 0.16))


if __name__ == '__main__':
    c.reset()
    roots = [bike(n, r) for n in ('motorbike', 'scooter') for r in (False, True)]
    m = mats()
    for name, make in (('taxi', taxi), ('micro', micro), ('truck', truck)):
        root = empty(name)
        join(make(m), name + '_mesh', root)
        roots.append(root)
    c.export(roots, f'{REPO}/data/build/traffic.glb', f'{REPO}/art/traffic.blend')
