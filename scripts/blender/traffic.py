"""Builds the vehicles of the street traffic: light versions of the two bikes, with and without
their rider, and of the cars. No brands.

Run after vehicles.py; the cars come straight from their own scripts: blender --background --factory-startup --python scripts/blender/traffic.py -- <repo>
The game tints the material called Paint; see src/world/fleet.js.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402
import common as c  # noqa: E402
from common import empty, join, tube  # noqa: E402

REPO = sys.argv[sys.argv.index('--') + 1]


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


def light(name, fine, triangles):
    """One mesh with few triangles from a detailed car. The wheels are thinned less than the body, or they turn into polygons."""
    parts = [o for o in fine.children_recursive if o.type == 'MESH']
    for o in parts:
        world = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = world
    for o in [*fine.children_recursive, fine]:
        bpy.data.objects.remove(o)
    rolling = [o for o in parts if o.name.rsplit('_', 2)[-2] in ('FL', 'FR', 'RL', 'RR')]
    for o in parts:
        share = triangles * 0.34 / 4 if o in rolling else triangles * 0.66
        d = o.modifiers.new('fewer', 'DECIMATE')
        d.ratio = min(1, share / sum(len(p.vertices) - 2 for p in o.data.polygons))
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.modifier_apply(modifier=d.name)
        o.data.set_sharp_from_angle(angle=0.6)  # flat panels stay flat with few points
    root = empty(name)
    c.attach(join(parts, name + '_light'), root)
    return root


if __name__ == '__main__':
    c.reset()
    roots = [bike(n, r) for n in ('motorbike', 'scooter', 'superbike') for r in (False, True)]
    import city_cars
    import jeep
    import supercar
    roots += [light(name, make(), n) for name, make, n in (('supercar', supercar.build, 8000), ('taxi', lambda: city_cars.build('taxi'), 5200), ('micro', lambda: city_cars.build('micro'), 5600),
                                                           ('truck', lambda: city_cars.build('truck'), 10000), ('jeep', jeep.build, 6000), ('police', lambda: jeep.build(True), 6200))]
    def tris(o):
        return (sum(len(p.vertices) - 2 for p in o.data.polygons) if o.type == 'MESH' else 0) + sum(tris(k) for k in o.children)
    print({r.name: tris(r) for r in roots})
    c.export(roots, f'{REPO}/data/build/traffic.glb', f'{REPO}/art/traffic.blend')
