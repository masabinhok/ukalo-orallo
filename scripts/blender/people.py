"""Builds the people of Kathmandu and the weapons.

Run: blender --background --factory-startup --python scripts/blender/people.py -- <repo>
Every body is an empty with one mesh per bone, named <body>_<Bone>, standing upright with the arms
down. The game turns the bones (src/people/bodies.js), so the joints here must match JOINTS there.
Material names are colour slots that the game fills in for each person.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402
import common as c  # noqa: E402
from common import box, empty, join, loft, material, tube  # noqa: E402

REPO = sys.argv[sys.argv.index('--') + 1]
SHOULDER, ELBOW, WRIST, HIP, KNEE, ANKLE = 1.41, 1.14, 0.89, 0.90, 0.49, 0.09
ARM_X, LEG_X = 0.185, 0.092


def mats():
    c._materials.clear()
    tones = {'Skin': (0.42, 0.24, 0.15), 'Hair': (0.012, 0.01, 0.009), 'Shirt': (0.3, 0.3, 0.32), 'Trousers': (0.07, 0.08, 0.11), 'Shoes': (0.04, 0.03, 0.025),
             'Trim': (0.4, 0.1, 0.06), 'Steel': (0.05, 0.05, 0.055), 'Wood': (0.16, 0.075, 0.035)}
    return {n: material(n, t, 0.85) for n, t in tones.items()}


def head(m, hair, cap):
    y = 1.60
    parts = [
        loft([(0, y - 0.19, -0.012, 0.05, 0.052), (0, y - 0.12, -0.008, 0.05, 0.052), (0, y - 0.105, 0.012, 0.045, 0.058), (0, y - 0.075, 0.01, 0.062, 0.082),
              (0, y - 0.02, 0.0, 0.073, 0.094), (0, y + 0.04, -0.004, 0.077, 0.098), (0, y + 0.095, -0.012, 0.062, 0.08), (0, y + 0.122, -0.016, 0.025, 0.035)], m['Skin'], sides=14, per=2, exp=2.2),
        loft([(0, y + 0.012, 0.09, 0.009, 0.008), (0, y - 0.025, 0.105, 0.014, 0.014), (0, y - 0.034, 0.094, 0.015, 0.008)], m['Skin'], sides=6, per=1),
    ]
    for s in (1, -1):
        parts.append(box((s * 0.077, y - 0.005, -0.006), (0.014, 0.05, 0.03), m['Skin'], bevel=0.004, segments=1))
        parts.append(box((s * 0.03, y + 0.022, 0.0915), (0.026, 0.009, 0.008), m['Hair'], bevel=0, segments=1))
        parts.append(box((s * 0.03, y + 0.004, 0.0915), (0.018, 0.009, 0.006), m['Hair'], bevel=0, segments=1))
    parts.append(box((0, y - 0.062, 0.089), (0.036, 0.006, 0.006), m['Trim'], bevel=0, segments=1))
    # Hair: a shell from the forehead over the crown to the neck.
    parts.append(loft([(0, y - 0.05, -0.055, 0.066, 0.05), (0, y + 0.0, -0.036, 0.08, 0.074), (0, y + 0.055, -0.016, 0.0835, 0.096), (0, y + 0.1, -0.014, 0.07, 0.092), (0, y + 0.136, -0.016, 0.03, 0.045)], m['Hair'], sides=14, per=2, exp=2.2))
    if hair == 'long':
        parts.append(loft([(0, y + 0.06, -0.075, 0.07, 0.035), (0, y - 0.06, -0.095, 0.075, 0.034), (0, y - 0.2, -0.115, 0.062, 0.026), (0, y - 0.34, -0.125, 0.03, 0.016)], m['Hair'], sides=10, per=2))
    if cap == 'topi':
        parts.append(loft([(0, y + 0.058, -0.006, 0.09, 0.105), (0, y + 0.12, -0.012, 0.084, 0.1), (0, y + 0.165, -0.03, 0.066, 0.084), (0, y + 0.172, -0.035, 0.03, 0.05)], m['Trim'], sides=14, per=1, exp=2.3))
    if cap == 'police':
        parts.append(loft([(0, y + 0.06, -0.004, 0.088, 0.104), (0, y + 0.1, -0.004, 0.09, 0.106), (0, y + 0.128, 0.0, 0.118, 0.13), (0, y + 0.15, -0.012, 0.1, 0.11)], m['Shirt'], sides=16, per=1))
        parts.append(loft([(0, y + 0.074, 0.075, 0.08, 0.008), (0, y + 0.062, 0.135, 0.066, 0.006), (0, y + 0.055, 0.158, 0.03, 0.004)], m['Shoes'], sides=10, per=1))
    return parts


def torso(m, kind):
    w = 0.9 if kind == 'woman' else 1.0
    parts = [loft([(0, 0.97, 0, 0.138 * w, 0.098), (0, 1.06, 0.004, 0.142 * w, 0.1), (0, 1.2, 0.006, 0.158 * w, 0.112), (0, 1.33, 0, 0.18 * w, 0.112),
                   (0, 1.415, -0.006, 0.19 * w, 0.082), (0, 1.455, -0.012, 0.075, 0.06), (0, 1.475, -0.012, 0.056, 0.055)], m['Shirt'], sides=16, per=2, exp=2.6, wrinkle=0.006)]
    if kind == 'topi':  # waistcoat
        parts.append(loft([(0, 0.95, 0, 0.152, 0.114), (0, 1.1, 0.004, 0.156, 0.116), (0, 1.3, 0.002, 0.176, 0.122), (0, 1.4, -0.006, 0.142, 0.094)], m['Trousers'], sides=16, per=1, exp=2.7, cap=False))
    if kind == 'police':
        parts.append(loft([(0, 0.965, 0, 0.15, 0.11), (0, 1.0, 0, 0.151, 0.111)], m['Shoes'], sides=16, per=1, exp=2.6, cap=False))
        for s in (1, -1):
            parts.append(box((s * 0.13, 1.432, -0.01), (0.075, 0.012, 0.045), m['Trim'], bevel=0.003, segments=1, rot=(0, 0, -s * 0.28)))
        parts.append(box((0.075, 1.31, 0.112), (0.035, 0.035, 0.008), m['Trim'], bevel=0.002, segments=1))
    if kind == 'woman':  # shawl over one shoulder
        parts.append(tube([(0.13, 1.05, 0.105), (0.02, 1.22, 0.128), (-0.1, 1.39, 0.082), (-0.115, 1.455, -0.01), (-0.09, 1.33, -0.118), (0.0, 1.12, -0.112)], [0.03, 0.034, 0.036, 0.034, 0.034, 0.026], m['Trim'], sides=8, per=2))
    if kind == 'jacket':
        parts.append(loft([(0, 0.94, 0, 0.152, 0.114), (0, 1.1, 0.004, 0.158, 0.118), (0, 1.3, 0.002, 0.186, 0.126), (0, 1.415, -0.006, 0.2, 0.094), (0, 1.47, -0.03, 0.09, 0.07)], m['Trim'], sides=16, per=2, exp=2.7, wrinkle=0.007, cap=False))
    return parts


def limbs(m, kind):
    sleeve = 'Trim' if kind == 'jacket' else 'Shirt'
    out = {}
    for s, tag in ((1, 'L'), (-1, 'R')):
        x = s * ARM_X * (0.9 if kind == 'woman' else 1)
        out['Arm' + tag] = [loft([(x, SHOULDER + 0.045, 0, 0.03, 0.036), (x, SHOULDER + 0.015, 0, 0.058, 0.06), (x, SHOULDER - 0.1, 0, 0.052, 0.054), (x, ELBOW + 0.02, 0, 0.043, 0.045), (x, ELBOW - 0.03, 0, 0.034, 0.036)], m[sleeve], sides=10, per=2)]
        bare = kind in ('man', 'police')
        out['Fore' + tag] = [
            loft([(x, ELBOW + 0.03, 0, 0.032, 0.034), (x, ELBOW - 0.04, 0, 0.038, 0.04), (x, WRIST, 0, 0.026, 0.028)], m['Skin' if bare else sleeve], sides=10, per=2),
            loft([(x, WRIST + 0.01, 0.0, 0.02, 0.026), (x, WRIST - 0.05, 0.004, 0.018, 0.041), (x, WRIST - 0.1, 0.012, 0.016, 0.036), (x, WRIST - 0.165, 0.02, 0.01, 0.022)], m['Skin'], sides=8, per=2),
            tube([(x, WRIST - 0.03, 0.03), (x, WRIST - 0.075, 0.056), (x, WRIST - 0.11, 0.058)], 0.011, m['Skin'], sides=6, per=1)]
        lx = s * LEG_X
        out['Thigh' + tag] = [loft([(lx, HIP + 0.05, 0, 0.055, 0.07), (lx, HIP - 0.04, 0, 0.082, 0.092), (lx, 0.68, 0.002, 0.072, 0.08), (lx, KNEE, 0.004, 0.055, 0.06), (lx, KNEE - 0.045, 0.002, 0.045, 0.05)], m['Trousers'], sides=12, per=2, wrinkle=0.005)]
        out['Shin' + tag] = [
            loft([(lx, KNEE + 0.04, 0.002, 0.044, 0.05), (lx, KNEE - 0.06, -0.004, 0.055, 0.062), (lx, 0.25, -0.006, 0.05, 0.056), (lx, ANKLE, 0, 0.049, 0.056), (lx, ANKLE - 0.02, 0, 0.046, 0.053)], m['Trousers'], sides=12, per=2, wrinkle=0.006),
            loft([(lx, 0.045, -0.075, 0.03, 0.034), (lx, 0.052, -0.04, 0.041, 0.05), (lx, 0.045, 0.04, 0.043, 0.043), (lx, 0.03, 0.12, 0.045, 0.028), (lx, 0.024, 0.17, 0.026, 0.02)], m['Shoes'], sides=10, per=2)]
    return out


def hips(m, kind):
    if kind in ('woman', 'topi'):  # kurta or long daura
        low, wide = (0.5, 0.2) if kind == 'woman' else (0.66, 0.185)
        return [loft([(0, low, 0, wide, 0.15), (0, low + 0.14, 0, wide * 0.95, 0.138), (0, 0.86, 0, 0.163, 0.122), (0, 1.0, 0, 0.135, 0.098)], m['Shirt'], sides=16, per=2, exp=2.4, wrinkle=0.012)]
    return [loft([(0, 0.8, 0, 0.09, 0.075), (0, 0.85, 0, 0.158, 0.112), (0, 0.93, 0, 0.158, 0.112), (0, 1.0, 0, 0.142, 0.1)], m['Trousers'], sides=16, per=2, exp=2.6)]


BODIES = {'man': (None, None), 'topi': (None, 'topi'), 'woman': ('long', None), 'police': (None, 'police'), 'jacket': (None, None)}


def body(m, kind):
    root = empty(kind)
    hair, cap = BODIES[kind]
    for bone, parts in {'Hips': hips(m, kind), 'Chest': torso(m, kind), 'Head': head(m, hair, cap), **limbs(m, kind)}.items():
        full = join(parts, f'{kind}_{bone}', root)
        # The version for people further away.
        low = full.copy()
        low.data = full.data.copy()
        low.name = f'{kind}__low_{bone}'
        bpy.context.scene.collection.objects.link(low)
        d = low.modifiers.new('fewer', 'DECIMATE')
        d.ratio = 0.13
    return root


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
    roots = [body(m, k) for k in BODIES] + weapons(m)
    os.makedirs(f'{REPO}/data/build', exist_ok=True)
    c.export(roots, f'{REPO}/data/build/people.glb', f'{REPO}/art/people.blend')
