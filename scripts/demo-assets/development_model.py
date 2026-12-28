"""Builds the 3D model of the fictional Aurelis development as a GLB file.

    python development_model.py <assets> <out.glb>

Needs the `bpy` package. Every floor and residence is its own named node, which is what lets
the showroom select them in 3D. Metres, harbour side on -y.
"""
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


STONE = material("Travertine", (0.75, 0.66, 0.53), 0.8, texture=f"{ASSETS}/marble_01/Diffuse.jpg")
WHITE = material("White concrete", (0.86, 0.84, 0.8), 0.65)
WINDOW = material("Glazing", (0.09, 0.075, 0.06), 0.12, 0.1, glow=((1.0, 0.62, 0.3), 0.32))
RAIL = material("Balustrade", (0.72, 0.84, 0.84), 0.05, alpha=0.24)
BRONZE = material("Bronze", (0.13, 0.095, 0.065), 0.45, 0.6)
LAWN = material("Lawn", (0.115, 0.17, 0.055), 0.95)
PATH = material("Paving", (0.6, 0.53, 0.43), 0.85)
QUAY = material("Quay wall", (0.33, 0.28, 0.22), 0.95)
POOL = material("Pool water", (0.03, 0.33, 0.38), 0.06, glow=((0.05, 0.5, 0.55), 0.18))
SEA = material("Harbour water", (0.022, 0.07, 0.095), 0.16, 0.2)
TEAK = material("Teak", (0.27, 0.16, 0.085), 0.7)
LINEN = material("Linen", (0.8, 0.76, 0.68), 0.9)
LEAF = material("Pine", (0.05, 0.095, 0.03), 0.95)
OLIVE = material("Olive", (0.145, 0.175, 0.085), 0.95)
SHRUB = material("Planting", (0.075, 0.12, 0.04), 0.95)
BARK = material("Bark", (0.16, 0.105, 0.07), 0.95)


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


def home(x0, x1, depth, height, bays, out=2.4):
    """One apartment: glazed front, balcony, solid back. Its floor is at z = 0."""
    shape = Shape()
    shape.box((x0, -out, -0.32), (x1, depth, 0), WHITE)
    shape.box((x0 + 0.05, 0.05, 0), (x1 - 0.05, depth - 0.05, height - 0.32), STONE)
    step = (x1 - x0) / bays
    for bay in range(bays):
        left = x0 + bay * step
        shape.box((left + 0.45, -0.02, 0.02), (left + step - 0.45, 0.4, height - 0.45), WINDOW)
        for share in (0, 1 / 3, 2 / 3, 1):
            x = left + 0.45 + share * (step - 0.9)
            shape.box((x - 0.05, -0.08, 0), (x + 0.05, 0.02, height - 0.4), BRONZE)
    shape.box((x0 + 0.1, -out + 0.12, 0), (x1 - 0.1, -out + 0.17, 1.05), RAIL)
    shape.box((x0 + 0.1, -out + 0.1, 1.05), (x1 - 0.1, -out + 0.19, 1.1), BRONZE)
    for bay in range(bays):
        x = x0 + (bay + 0.5) * step + random.uniform(-1, 1)
        shape.box((x - 0.35, -out + 0.3, 0), (x + 0.35, -out + 0.85, 0.5), WHITE)
        shape.blob((x, -out + 0.58, 0.85), (0.6, 0.42, 0.5), SHRUB, 4, 7)
    return shape


# Aurelis House
house = place("Aurelis House", at=(4, 0, 0))
base = Shape()
base.box((0.6, 0.6, 0), (33.4, 17.6, 4.88), STONE)
for bay in range(8):
    if bay in (3, 4):
        continue
    left = 0.9 + bay * 4.05
    base.box((left + 0.35, 0.45, 0.05), (left + 3.7, 0.7, 4.5), WINDOW)
    for share in (0, 1 / 3, 2 / 3, 1):
        base.box((left + 0.35 + share * 3.35 - 0.05, 0.38, 0), (left + 0.35 + share * 3.35 + 0.05, 0.5, 4.6), BRONZE)
base.box((14.6, -0.7, 0), (18.4, 18.2, 27), STONE)
base.box((33, -0.2, 0), (34.2, 18.2, 26.4), STONE)
for level in range(6):
    for y in (4, 9, 14):
        base.box((34.1, y, 5.6 + level * 3.45), (34.26, y + 1.1, 7.9 + level * 3.45), WINDOW)
place("Aurelis House entrance", base.mesh("Base"), parent=house)

west, east = home(0, 14.6, 17.8, 3.45, 3).mesh("Home A"), home(18.4, 33, 17.8, 3.45, 3).mesh("Home B")
for level in range(1, 7):
    z = 5.2 + (level - 1) * 3.45
    floor = place(f"Level {level}", at=(0, 0, z), parent=house)
    place(f"Residence {level}A", west, parent=floor)
    place(f"Residence {level}B", east, parent=floor)

roof = Shape()
roof.box((-0.3, -2.4, -0.32), (34.2, 18.2, 0), WHITE)
roof.box((3.5, 3.2, 0), (30.5, 15.5, 3.3), STONE)
for bay in range(6):
    left = 3.8 + bay * 4.42
    roof.box((left + 0.2, 3.05, 0.05), (left + 4.1, 3.4, 3.0), WINDOW)
    for share in (0, 0.5, 1):
        roof.box((left + 0.2 + share * 3.9 - 0.05, 2.98, 0), (left + 0.2 + share * 3.9 + 0.05, 3.1, 3.1), BRONZE)
roof.box((1.8, 1.2, 3.3), (31.8, 16.6, 3.68), WHITE)
for low, high in (((-0.1, -2.25, 0), (34, -2.2, 1.05)), ((-0.1, -2.25, 0), (-0.05, 18, 1.05)), ((33.95, -2.25, 0), (34, 18, 1.05))):
    roof.box(low, high, RAIL)
for i in range(15):
    x = 1 + i * 2.3
    roof.box((x - 0.9, -1.9, 0), (x + 0.9, -1.1, 0.5), WHITE)
    roof.blob((x, -1.5, 0.95), (1.0, 0.5, random.uniform(0.45, 0.95)), SHRUB, 4, 8)
top = place("Level 7", at=(0, 0, 5.2 + 6 * 3.45), parent=house)
place("Duplex Penthouse", roof.mesh("Penthouse"), parent=top)

# Quay House
quay = place("Quay House", at=(-40, 1, 0))
garden = Shape()
garden.box((0.4, 0.4, 0), (17.8, 15.5, 4.3), STONE)
garden.box((-2, -5, 0), (18.4, 0.6, 0.12), PATH)
for bay in range(3):
    left = 0.8 + bay * 5.6
    garden.box((left + 0.5, 0.25, 0.1), (left + 5.1, 0.6, 4.0), WINDOW)
    for share in (0, 1 / 3, 2 / 3, 1):
        garden.box((left + 0.5 + share * 4.6 - 0.05, 0.18, 0.1), (left + 0.5 + share * 4.6 + 0.05, 0.3, 4.05), BRONZE)
garden.box((17.6, -0.3, 0), (18.8, 15.8, 12), STONE)
place("Garden Residence", garden.mesh("Garden home"), parent=place("Garden level", parent=quay))
flat = home(0, 17.6, 15.5, 3.6, 3).mesh("Quay home")
place("First Residence", flat, parent=place("First floor", at=(0, 0, 4.6), parent=quay))
place("Second Residence", flat, parent=place("Second floor", at=(0, 0, 8.2), parent=quay))
cap = Shape()
cap.box((-0.3, -2.4, -0.32), (18.8, 15.8, 0), WHITE)
cap.box((5, 4, 0), (14, 11, 2.6), STONE)
cap.box((4, 3, 2.6), (15, 12, 2.9), WHITE)
for i in range(8):
    cap.blob((1 + i * 2.3, -1.4, 0.45), (1.1, 0.6, 0.6), SHRUB, 4, 8)
place("Quay House roof", cap.mesh("Roof"), at=(0, 0, 12.1), parent=quay)

# Grounds
land = Shape()
land.box((-78, -13, -2.4), (78, 60, -0.05), QUAY)
land.box((-77.4, -7.5, -0.05), (77.4, 60, 0), LAWN)
land.box((-78, -13, -0.05), (78, -8.4, 0.03), PATH)
land.box((-78, -8.4, -0.05), (78, -7.7, 0.75), QUAY)
land.box((2, -7.7, 0), (38, 0.6, 0.06), LAWN)
land.box((19.5, -8.6, 0), (23.5, 0.6, 0.12), PATH)
land.box((-41, -8.6, 0), (-38, -3, 0.12), PATH)
place("Grounds", land.mesh("Grounds"))

pool = Shape()
pool.box((-15.5, -4, 0), (-3, 27, 0.14), PATH)
pool.box((-12.4, -2, 0.14), (-6.1, 22, 0.2), POOL)
pool.box((-13, 23.2, 0.14), (-5.4, 23.6, 3), STONE)
pool.box((-13, 26.6, 0.14), (-5.4, 27, 3), STONE)
pool.box((-13.6, 22.8, 3), (-4.8, 27.4, 3.3), WHITE)
for side, x in ((-1, -14.4), (1, -4.9)):
    for i in range(6):
        y = 0 + i * 3.6
        pool.box((x - 0.95, y, 0.3), (x + 0.95, y + 0.7, 0.42), TEAK)
        pool.box((x - 0.95, y + 0.03, 0.42), (x + 0.95, y + 0.67, 0.55), LINEN)
        if i % 2 == 0:
            pool.box((x - 0.04, y + 1.4, 0.14), (x + 0.04, y + 1.48, 2.6), TEAK)
            pool.blob((x, y + 1.44, 2.5), (1.5, 1.5, 0.35), LINEN, 4, 8, 0)
place("Harbour pool", pool.mesh("Pool"))

jetty = Shape()
jetty.box((-28.5, -31, 0.05), (-25.5, -13, 0.25), TEAK)
for i in range(6):
    for x in (-28.5, -25.7):
        jetty.box((x, -30.6 + i * 3.4, -3), (x + 0.2, -30.4 + i * 3.4, 1), TEAK)
place("Jetty", jetty.mesh("Jetty"))

sea = Shape()
sea.box((-2880, -2880, -2.6), (2880, 1920, -1.4), SEA)
place("Harbour", sea.mesh("Sea"))

pines, olives, shrubs = [], [], []
for i in range(3):
    tree = Shape().box((-0.2, -0.2, 0), (0.2, 0.2, 6.2), BARK)
    for _ in range(6):
        angle, reach = random.uniform(0, 6.3), random.uniform(0.6, 2.7)
        tree.blob((math.cos(angle) * reach, math.sin(angle) * reach, 7.1 + random.uniform(-0.4, 0.7)), (2.4, 2.4, 1.1), LEAF, 5, 9)
    pines.append(tree.mesh(f"Pine {i}"))
    tree = Shape().box((-0.14, -0.14, 0), (0.14, 0.14, 1.7), BARK)
    for _ in range(4):
        angle, reach = random.uniform(0, 6.3), random.uniform(0.2, 0.9)
        tree.blob((math.cos(angle) * reach, math.sin(angle) * reach, 2.7 + random.uniform(-0.4, 0.5)), (1.2, 1.2, 1.0), OLIVE, 5, 8)
    olives.append(tree.mesh(f"Olive {i}"))
    shrub = Shape()
    for _ in range(4):
        shrub.blob((random.uniform(-1.6, 1.6), random.uniform(-0.5, 0.5), 0.4), (1.1, 0.8, random.uniform(0.5, 0.9)), SHRUB, 4, 8)
    shrubs.append(shrub.mesh(f"Shrub {i}"))


def plant(kinds, x, y, scale=1.0):
    place("Planting", random.choice(kinds), at=(x, y, 0), turn=random.uniform(0, 6.3), scale=scale * random.uniform(0.85, 1.15))


for i in range(70):
    x, y = random.uniform(-75, 75), random.uniform(24, 58)
    if not (-17 < x < -2 and y < 31):
        plant(pines, x, y, 1.1)
for x in (-73, -66, -58, -50, 48, 55, 63, 70):
    plant(pines, x, random.uniform(-3, 18), 1.15)
for x, y in ((-20, -5.5), (-17, 2), (-17.5, 9), (-1, 8), (-1, 15), (1, -4.5), (7, -5), (13, -4), (29, -4), (35, -5.5), (42, -4), (-46, -4), (-34, -5.6), (-24, -5.6)):
    plant(olives, x, y, 1.15)
for i in range(34):
    x = -74 + i * 4.4
    if not (19 < x < 24.5 or -42 < x < -37):
        place("Planting", random.choice(shrubs), at=(x, -6.7, 0), scale=random.uniform(0.8, 1.1))
for y in range(-2, 22, 4):
    for x in (-17.6, -1.6):
        place("Planting", random.choice(shrubs), at=(x, y, 0), turn=math.pi / 2, scale=0.8)

bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_yup=True, export_image_format="JPEG", export_image_quality=80)
