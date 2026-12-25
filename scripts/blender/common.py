"""Small modelling toolkit for the game's Blender scripts.

Coordinates are the game's: x = left, y = up, z = forward, in metres.
P() converts them to Blender, so the glTF export (Y up) gives them back unchanged.
Only bpy, bmesh, mathutils and the standard library are used.
"""
import math
import bpy
import bmesh
from mathutils import Matrix, Vector, noise


def P(p):
    return Vector((p[0], -p[2], p[1]))


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


_materials = {}


def material(name, color, rough=0.5, metal=0.0, coat=0.0, emit=None, alpha=1.0, double=False):
    """color is linear RGB."""
    if name in _materials:
        return _materials[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if coat:
        b.inputs['Coat Weight'].default_value = coat
        b.inputs['Coat Roughness'].default_value = 0.08
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1)
        b.inputs['Emission Strength'].default_value = 1.0
    if alpha < 1:
        b.inputs['Alpha'].default_value = alpha
    m.use_backface_culling = not double
    _materials[name] = m
    return m


def finish(bm, name, mat, smooth=40, recalc=True):
    if recalc:
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    if smooth:
        limit = math.radians(smooth)
        for f in bm.faces:
            f.smooth = True
        for e in bm.edges:
            if len(e.link_faces) == 2 and e.calc_face_angle(0) > limit:
                e.smooth = False
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    if mat:
        me.materials.append(mat)
    return ob


def empty(name, at=(0, 0, 0), tilt=0.0, parent=None):
    """tilt rotates around the x axis (radians)."""
    e = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(e)
    e.matrix_world = Matrix.Translation(P(at)) @ Matrix.Rotation(tilt, 4, 'X')
    bpy.context.view_layer.update()
    if parent:
        attach(e, parent)
    return e


def attach(ob, parent):
    world = ob.matrix_world.copy()
    ob.parent = parent
    ob.matrix_parent_inverse = parent.matrix_world.inverted()
    ob.matrix_world = world
    bpy.context.view_layer.update()


def join(objects, name, parent=None):
    """Joins meshes into one object: one draw call per material."""
    objects = [o for o in objects if o]
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    if len(objects) > 1:
        bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if parent:
        attach(ob, parent)
    return ob


def box(center, size, mat, bevel=0.01, segments=2, rot=(0, 0, 0), name='box'):
    """size = (x, y, z). rot = game-axis Euler angles, applied x, then y, then z."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=(size[0], size[2], size[1]), verts=bm.verts)
    if bevel:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=min(bevel, min(size) * 0.45), segments=segments, profile=0.7, affect='EDGES')
    r = Matrix.Rotation(rot[2], 4, 'Y').inverted() @ Matrix.Rotation(rot[1], 4, 'Z') @ Matrix.Rotation(rot[0], 4, 'X')
    bmesh.ops.transform(bm, matrix=Matrix.Translation(P(center)) @ r, verts=bm.verts)
    return finish(bm, name, mat, 35)


def smooth_path(points, per=6):
    """Catmull-Rom through tuples of any length."""
    n = len(points)
    if n < 3:
        return [tuple(p) for p in points]
    out = []
    for i in range(n - 1):
        p0, p1, p2, p3 = points[max(i - 1, 0)], points[i], points[i + 1], points[min(i + 2, n - 1)]
        for s in range(per):
            t = s / per
            out.append(tuple(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)
                             for a, b, c, d in zip(p0, p1, p2, p3)))
    out.append(tuple(points[-1]))
    return out


def loft(sections, mat, sides=24, exp=2.4, per=5, side_hint=(1, 0, 0), wrinkle=0.0, wrinkle_scale=9.0, cap=True, smooth=40, name='loft'):
    """Skins cross-sections (x, y, z, half_width, half_height) along a smooth path.

    half_width runs along side_hint, half_height at right angles to it and the path.
    exp: 2 = ellipse, higher = boxier. wrinkle pushes the skin in and out, for cloth.
    """
    rows = smooth_path(sections, per)
    pts = [Vector(r[:3]) for r in rows]
    bm = bmesh.new()
    rings = []
    for i, r in enumerate(rows):
        t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        side = Vector(side_hint)
        side = (side - t * side.dot(t)).normalized()
        up = t.cross(side)
        ring = []
        for k in range(sides):
            a = 2 * math.pi * k / sides
            c, s = math.cos(a), math.sin(a)
            u = math.copysign(abs(c) ** (2 / exp), c) * max(r[3], 1e-4)
            v = math.copysign(abs(s) ** (2 / exp), s) * max(r[4], 1e-4)
            p = pts[i] + side * u + up * v
            if wrinkle:
                q = Vector((p.x * wrinkle_scale, p.y * wrinkle_scale * 2.2, p.z * wrinkle_scale))
                n = (side * u + up * v).normalized()
                p = p + n * (noise.noise(q) * wrinkle + noise.noise(q * 2.7) * wrinkle * 0.4)
            ring.append(bm.verts.new(P(p)))
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        for k in range(sides):
            bm.faces.new((a[k], a[(k + 1) % sides], b[(k + 1) % sides], b[k]))
    if cap:
        bm.faces.new(rings[0])
        bm.faces.new(rings[-1])
    return finish(bm, name, mat, smooth)


def tube(points, radius, mat, sides=10, per=6, name='tube'):
    r = radius if isinstance(radius, (list, tuple)) else [radius] * len(points)
    hint = (1, 0, 0)
    d = Vector(points[-1]) - Vector(points[0])
    if abs(d.normalized().x) > 0.75:
        hint = (0, 1, 0)
    return loft([(*p, q, q) for p, q in zip(points, r)], mat, sides=sides, exp=2, per=per, side_hint=hint, name=name)


def lathe(center, profile, mat, axis='x', steps=40, tilt=0.0, name='lathe', smooth=35):
    """Spins (radius, offset along axis) around the x or z axis (z = forward) or y (up)."""
    bm = bmesh.new()
    rings = []
    turn = Matrix.Rotation(tilt, 3, 'X')
    for i in range(steps):
        a = 2 * math.pi * i / steps
        ring = []
        for r, o in profile:
            c, s = r * math.cos(a), r * math.sin(a)
            p = {'x': (o, c, s), 'z': (c, s, o), 'y': (c, o, s)}[axis]
            ring.append(bm.verts.new(P(center) + turn @ P(p)))
        rings.append(ring)
    for i in range(steps):
        a, b = rings[i], rings[(i + 1) % steps]
        for k in range(len(profile) - 1):
            if profile[k][0] < 1e-6 and profile[k + 1][0] < 1e-6:
                continue
            bm.faces.new((a[k], a[k + 1], b[k + 1], b[k]))
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    return finish(bm, name, mat, smooth)


def arc_strip(center, radius, a0, a1, half_width, mat, crown=0.02, thick=0.006, steps=22, name='fender'):
    """Curved mudguard around a wheel. Angles in degrees; 0 = forward, 90 = up."""
    bm = bmesh.new()
    rows = []
    for i in range(steps + 1):
        t = i / steps
        a = math.radians(a0 + (a1 - a0) * t)
        w = half_width * (0.72 + 0.28 * math.sin(math.pi * min(1, max(0, t * 1.2 - 0.1))) ** 0.5)
        row = []
        for side in (1, -1):
            for k in range(9):
                u = (k / 8 * 2 - 1) * side
                r = radius - crown * abs(u) ** 2.4 - (thick if side < 0 else 0)
                row.append(bm.verts.new(P((u * w, center[1] + math.sin(a) * r, center[2] + math.cos(a) * r))))
        rows.append(row)
    n = len(rows[0])
    for a, b in zip(rows, rows[1:]):
        for k in range(n):
            bm.faces.new((a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]))
    bm.faces.new(rows[0])
    bm.faces.new(rows[-1])
    return finish(bm, name, mat, 40)


def mirror_x(make):
    """Calls make(+1) and make(-1) and returns both results in one list."""
    out = []
    for s in (1, -1):
        r = make(s)
        out += r if isinstance(r, list) else [r]
    return out


def export(root_objects, glb, blend=None):
    bpy.ops.object.select_all(action='DESELECT')

    def select(o):
        o.select_set(True)
        for c in o.children:
            select(c)
    for o in root_objects:
        select(o)
    if blend:
        bpy.ops.wm.save_as_mainfile(filepath=blend, compress=True)
    bpy.ops.export_scene.gltf(filepath=glb, export_format='GLB', use_selection=True, export_yup=True, export_apply=True,
                              export_animations=False, export_texcoords=False, export_materials='EXPORT')
    tris = sum(len(p.vertices) - 2 for o in bpy.context.selected_objects if o.type == 'MESH' for p in o.data.polygons)
    print(f'EXPORTED {glb}: {tris} triangles')
