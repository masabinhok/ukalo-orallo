"""Quick pictures of a model from four sides, to look at while modelling."""
import math

import bpy
from mathutils import Vector

import common as c


def shots(path, views=((3.6, 1.5, 4.4), (-3.9, 1.7, -4.2), (5.4, 0.9, 0.1), (0.6, 1.3, 5.6)), target=(0, 0.55, 0), size=(900, 520), lens=55, samples=24):
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.cycles.samples, s.cycles.use_denoising = samples, True
    s.render.resolution_x, s.render.resolution_y = size
    s.view_settings.view_transform = 'AgX'
    w = bpy.data.worlds.new('w')
    w.use_nodes = True
    sky = w.node_tree.nodes.new('ShaderNodeTexGradient')
    ramp = w.node_tree.nodes.new('ShaderNodeValToRGB')
    at = w.node_tree.nodes.new('ShaderNodeTexCoord')
    sep = w.node_tree.nodes.new('ShaderNodeSeparateXYZ')
    e = ramp.color_ramp
    e.elements[0].position, e.elements[0].color = 0.0, (0.05, 0.05, 0.05, 1)
    e.elements[1].position, e.elements[1].color = 1.0, (0.25, 0.42, 0.8, 1)
    k = e.elements.new(0.02)
    k.color = (0.9, 0.85, 0.75, 1)
    w.node_tree.links.new(at.outputs['Generated'], sep.inputs[0])
    w.node_tree.links.new(sep.outputs['Z'], ramp.inputs[0])
    w.node_tree.links.new(ramp.outputs[0], next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND').inputs['Color'])
    w.node_tree.nodes.remove(sky)
    s.world = w
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy, sun.data.angle = 3.5, 0.02
    sun.rotation_euler = (math.radians(48), 0, math.radians(35))
    s.collection.objects.link(sun)
    c.box((0, -0.05, 0), (60, 0.1, 60), c.material('Floor', (0.12, 0.12, 0.12), 0.7), 0)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    cam.data.lens = lens
    s.collection.objects.link(cam)
    s.camera = cam
    for i, v in enumerate(views):
        cam.location = c.P(v)
        cam.rotation_euler = (c.P(target) - Vector(cam.location)).to_track_quat('-Z', 'Y').to_euler()
        s.render.filepath = f'{path}-{i}.png'
        bpy.ops.render.render(write_still=True)
