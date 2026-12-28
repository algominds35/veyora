"""Shapes and materials shared by the 3D models of the demo developments."""
import math
import random
import sys

import bpy

ASSETS, OUT = sys.argv[1], sys.argv[2]
random.seed(7)
bpy.ops.wm.read_factory_settings(use_empty=True)
collection = bpy.context.scene.collection


def material(name, color, rough=0.7, metal=0.0, alpha=1.0, glow=None, texture=None):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = mat.node_tree.nodes["Principled BSDF"]
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Roughness"].default_value = rough
    shader.inputs["Metallic"].default_value = metal
    shader.inputs["Alpha"].default_value = alpha
    if alpha < 1:
        mat.surface_render_method = "BLENDED"
    if glow:
        shader.inputs["Emission Color"].default_value = (*glow[0], 1)
        shader.inputs["Emission Strength"].default_value = glow[1]
    if texture:
        node = mat.node_tree.nodes.new("ShaderNodeTexImage")
        node.image = bpy.data.images.load(texture)
        node.image.scale(512, 512)
        mat.node_tree.links.new(node.outputs["Color"], shader.inputs["Base Color"])
    return mat


class Shape:
    """Collects boxes and blobs into one mesh with a slot for each material."""

    def __init__(self):
        self.points, self.faces, self.uvs, self.slots, self.materials, self.smooth = [], [], [], [], [], []

    def slot(self, mat):
        if mat not in self.materials:
            self.materials.append(mat)
        return self.materials.index(mat)

    def box(self, low, high, mat):
        start = len(self.points)
        (x0, y0, z0), (x1, y1, z1) = low, high
        self.points += [(x, y, z) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]
        for face in ((0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)):
            corners = [start + i for i in face]
            flat = min(range(3), key=lambda axis: max(self.points[i][axis] for i in corners) - min(self.points[i][axis] for i in corners))
            u, v = [axis for axis in (0, 1, 2) if axis != flat]
            self.faces.append(corners)
            self.uvs += [(self.points[i][u] / 4, self.points[i][v] / 4) for i in corners]
            self.slots.append(self.slot(mat))
            self.smooth.append(False)
        return self

    def blob(self, center, radius, mat, rings=6, around=9, rough=0.16):
        start = len(self.points)
        for ring in range(rings + 1):
            tilt = math.pi * ring / rings
            for turn in range(around):
                angle = 2 * math.pi * turn / around
                reach = 1 + random.uniform(-rough, rough)
                self.points.append((
                    center[0] + radius[0] * reach * math.sin(tilt) * math.cos(angle),
                    center[1] + radius[1] * reach * math.sin(tilt) * math.sin(angle),
                    center[2] + radius[2] * reach * math.cos(tilt),
                ))
        for ring in range(rings):
            for turn in range(around):
                a, b = start + ring * around + turn, start + ring * around + (turn + 1) % around
                self.faces.append([a, a + around, b + around, b])
                self.uvs += [(0, 0)] * 4
                self.slots.append(self.slot(mat))
                self.smooth.append(True)
        return self

    def mesh(self, name):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.points, [], self.faces)
        layer = mesh.uv_layers.new()
        for loop, uv in zip(layer.data, self.uvs):
            loop.uv = uv
        for mat in self.materials:
            mesh.materials.append(mat)
        for polygon, slot, smooth in zip(mesh.polygons, self.slots, self.smooth):
            polygon.material_index, polygon.use_smooth = slot, smooth
        return mesh


def place(name, mesh=None, at=(0, 0, 0), parent=None, turn=0.0, scale=1.0):
    item = bpy.data.objects.new(name, mesh)
    item.location, item.rotation_euler, item.scale = at, (0, 0, turn), (scale,) * 3
    item.parent = parent
    collection.objects.link(item)
    return item


def export():
    bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_yup=True, export_image_format="JPEG", export_image_quality=80)
