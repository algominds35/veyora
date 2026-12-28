"""Renders the 360-degree view from a fictional penthouse terrace, by the harbour or in the Alps.

    python get_poly_haven.py <assets>
    python terrace_panorama.py <assets> <out.png> [width] [samples] [harbour|alpine]

Needs the `bpy` package. The result is an equirectangular render of a modelled scene, so a
buyer can turn all the way round. Textures, plants and sky are CC0 from polyhaven.com.
"""
import math
import random
import sys

import bpy

ASSETS, OUT = sys.argv[1], sys.argv[2]
WIDTH = int(sys.argv[3]) if len(sys.argv) > 3 else 1024
SAMPLES = int(sys.argv[4]) if len(sys.argv) > 4 else 32
ALPINE = len(sys.argv) > 5 and sys.argv[5] == "alpine"
random.seed(4)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
collection = scene.collection


def material(name, color=(0.8, 0.8, 0.8), rough=0.5, metal=0.0, texture=None, size=1.0, tint=None, bump=0.6, **inputs):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    shader = nodes["Principled BSDF"]
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Roughness"].default_value = rough
    shader.inputs["Metallic"].default_value = metal
    for key, value in inputs.items():
        shader.inputs[key.replace("_", " ")].default_value = value
    if texture:
        coords = nodes.new("ShaderNodeTexCoord")
        mapping = nodes.new("ShaderNodeMapping")
        mapping.inputs["Scale"].default_value = (1 / size,) * 3
        links.new(coords.outputs["Object"], mapping.inputs["Vector"])

        def image(kind, data):
            node = nodes.new("ShaderNodeTexImage")
            node.image = bpy.data.images.load(f"{ASSETS}/{texture}/{kind}.jpg")
            node.projection = "BOX"
            node.projection_blend = 0.1
            if data:
                node.image.colorspace_settings.name = "Non-Color"
            links.new(mapping.outputs["Vector"], node.inputs["Vector"])
            return node

        diffuse = image("Diffuse", False).outputs["Color"]
        if tint:
            mix = nodes.new("ShaderNodeMix")
            mix.data_type = "RGBA"
            mix.inputs["Factor"].default_value = tint[3]
            mix.inputs["B"].default_value = (*tint[:3], 1)
            links.new(diffuse, mix.inputs["A"])
            diffuse = mix.outputs["Result"]
        links.new(diffuse, shader.inputs["Base Color"])
        links.new(image("Rough", True).outputs["Color"], shader.inputs["Roughness"])
        height = nodes.new("ShaderNodeBump")
        height.inputs["Strength"].default_value = bump * 0.4
        height.inputs["Distance"].default_value = 0.01
        links.new(diffuse, height.inputs["Height"])
        links.new(height.outputs["Normal"], shader.inputs["Normal"])
    return mat


LARCH = (0.2, 0.1, 0.05, 0.72)
STONE = material("Stone paving", texture="marble_01", size=2.4, tint=(0.6, 0.51, 0.4, 0.4))
WALL = material("Travertine wall", texture="marble_01", size=1.5, tint=(0.62, 0.52, 0.4, 0.35), bump=1)
if ALPINE:
    WALL = material("Larch wall", texture="oak_veneer_01", size=1.3, tint=LARCH, bump=1)
WHITE = material("White slab", (0.82, 0.79, 0.74), 0.6)
if ALPINE:
    WHITE = material("Larch slab", texture="oak_veneer_01", size=1.8, tint=(0.13, 0.07, 0.04, 0.72))
BRONZE = material("Bronze", (0.16, 0.115, 0.075), 0.35, 0.85)
TEAK = material("Teak", texture="oak_veneer_01", size=1.1, tint=(0.36, 0.21, 0.11, 0.45))
OAK = material("Oak floor", texture="oak_veneer_01", size=1.6)
LINEN = material("Linen", texture="poly_wool_herringbone", size=0.5, tint=(0.83, 0.77, 0.67, 0.86), bump=0.7)
SAGE = material("Sage linen", texture="poly_wool_herringbone", size=0.5, tint=(0.29, 0.33, 0.25, 0.8), bump=0.7)
SOIL = material("Soil", (0.06, 0.045, 0.03), 0.95)
CERAMIC = material("Ceramic", (0.12, 0.1, 0.085), 0.4)
CANDLE = material("Candle", (1, 0.7, 0.4), Emission_Color=(1, 0.55, 0.22, 1), Emission_Strength=14)
LIGHT = material("Downlight", Emission_Color=(1, 0.75, 0.48, 1), Emission_Strength=28)
CURTAIN = material("Curtain", (0.85, 0.8, 0.72), 0.9)


def glass():
    """Clear glass that lets light through, with an edge reflection."""
    mat = bpy.data.materials.new("Glass")
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    nodes.clear()
    out = nodes.new("ShaderNodeOutputMaterial")
    mix = nodes.new("ShaderNodeMixShader")
    clear = nodes.new("ShaderNodeBsdfTransparent")
    clear.inputs["Color"].default_value = (0.94, 0.97, 0.955, 1)
    shine = nodes.new("ShaderNodeBsdfGlossy")
    shine.inputs["Roughness"].default_value = 0.0
    facing = nodes.new("ShaderNodeLayerWeight")
    facing.inputs["Blend"].default_value = 0.12
    limit = nodes.new("ShaderNodeMath")
    limit.operation = "MULTIPLY_ADD"
    limit.inputs[1].default_value, limit.inputs[2].default_value = 0.5, 0.035
    links.new(facing.outputs["Facing"], limit.inputs[0])
    links.new(limit.outputs[0], mix.inputs[0])
    links.new(clear.outputs[0], mix.inputs[1])
    links.new(shine.outputs[0], mix.inputs[2])
    links.new(mix.outputs[0], out.inputs[0])
    return mat


GLASS = glass()


def water():
    mat = material("Water", (0.008, 0.028, 0.038), 0.07, IOR=1.33)
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    shader = nodes["Principled BSDF"]
    coords = nodes.new("ShaderNodeTexCoord")
    previous = None
    for scale, strength in ((0.09, 0.5), (0.55, 0.3)):
        noise = nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = scale
        noise.inputs["Detail"].default_value = 6
        bump = nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = strength
        bump.inputs["Distance"].default_value = 0.35
        links.new(coords.outputs["Object"], noise.inputs["Vector"])
        links.new(noise.outputs[0], bump.inputs["Height"])
        if previous:
            links.new(previous.outputs["Normal"], bump.inputs["Normal"])
        previous = bump
    links.new(previous.outputs["Normal"], shader.inputs["Normal"])
    return mat


def box(name, low, high, mat, bevel=0.004, soft=0):
    center = [(a + b) / 2 for a, b in zip(low, high)]
    half = [(b - a) / 2 for a, b in zip(low, high)]
    corners = [(x * half[0], y * half[1], z * half[2]) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]
    faces = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(corners, [], faces)
    mesh.materials.append(mat)
    item = bpy.data.objects.new(name, mesh)
    item.location = center
    collection.objects.link(item)
    if bevel:
        mod = item.modifiers.new("Bevel", "BEVEL")
        mod.width = min(bevel, min(half) * 0.95)
        mod.segments = 5 if soft else 2
    if soft:
        sub = item.modifiers.new("Soft", "SUBSURF")
        sub.levels = sub.render_levels = 2
        tex = bpy.data.textures.new(name, "CLOUDS")
        tex.noise_scale = 0.35
        lumps = item.modifiers.new("Lumps", "DISPLACE")
        lumps.texture, lumps.strength, lumps.mid_level = tex, soft, 0.5
        mesh.polygons.foreach_set("use_smooth", [True] * 6)
    return item


def pane(low, high):
    """A single sheet. A solid pane turns black where it is seen from a shallow angle."""
    (x0, y0, z0), (x1, y1, z1) = low, high
    mesh = bpy.data.meshes.new("Pane")
    mesh.from_pydata([(x0, y0, z0), (x1, y1, z0), (x1, y1, z1), (x0, y0, z1)], [], [(0, 1, 2, 3)])
    mesh.materials.append(GLASS)
    collection.objects.link(bpy.data.objects.new("Pane", mesh))


def group(items, at, turn=0.0):
    parent = bpy.data.objects.new("Group", None)
    collection.objects.link(parent)
    for item in items:
        item.parent = parent
    parent.location, parent.rotation_euler = at, (0, 0, math.radians(turn))
    return parent


def seat(width, at, turn, pillows=0):
    """A low outdoor seat on a teak frame, facing -y before it is turned."""
    w = width / 2
    items = [
        box("Frame", (-w, -0.44, 0.17), (w, 0.44, 0.24), TEAK, 0.012),
        box("Back rail", (-w, 0.38, 0.24), (w, 0.43, 0.62), TEAK, 0.012),
    ]
    for x in (-w + 0.05, w - 0.05):
        for y in (-0.38, 0.38):
            items.append(box("Leg", (x - 0.03, y - 0.03, 0), (x + 0.03, y + 0.03, 0.18), TEAK))
    count = max(1, round(width / 0.85))
    step = width / count
    for i in range(count):
        left = -w + i * step
        items.append(box("Cushion", (left + 0.005, -0.45, 0.24), (left + step - 0.005, 0.36, 0.44), LINEN, 0.07, 0.03))
        back = box("Back cushion", (left + 0.015, -0.1, -0.24), (left + step - 0.015, 0.1, 0.24), LINEN, 0.09, 0.035)
        back.location, back.rotation_euler = (left + step / 2, 0.27, 0.65), (math.radians(-12), 0, 0)
        items.append(back)
    for i in range(pillows):
        pillow = box("Pillow", (-0.22, -0.07, -0.21), (0.22, 0.07, 0.21), SAGE if i % 2 == 0 else LINEN, 0.07, 0.04)
        side = -1 if i % 2 == 0 else 1
        pillow.location = (side * (w - 0.3), 0.1, 0.62)
        pillow.rotation_euler = (math.radians(-24), math.radians(side * 6), math.radians(side * -14))
        items.append(pillow)
    return group(items, at, turn)


def imported(name, at, scale=1.0, turn=0.0, only=None):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=f"{ASSETS}/{name}/{name}.gltf")
    added = [item for item in bpy.data.objects if item not in before]
    meshes = [item for item in added if item.type == "MESH"]
    if only is not None:
        for item in meshes:
            if item is not meshes[only % len(meshes)]:
                bpy.data.objects.remove(item)
        meshes = [meshes[only % len(meshes)]]
        meshes[0].location = (0, 0, 0)
    parent = bpy.data.objects.new(name, None)
    collection.objects.link(parent)
    for item in meshes:
        if item.parent is None:
            item.parent = parent
    for item in added:
        try:
            if item.type == "EMPTY" and item.parent is None:
                item.parent = parent
        except ReferenceError:
            pass
    parent.location, parent.scale = at, (scale,) * 3
    parent.rotation_euler = (0, 0, math.radians(turn))
    return parent


# Terrace: open to the harbour on -y and +x, the penthouse on +y, a stone wall on -x.
LEFT, RIGHT, FRONT, BACK = -7.0, 6.4, -3.4, 2.9
box("Floor", (LEFT, FRONT, -0.3), (RIGHT, BACK, 0), STONE, 0)
box("Slab edge", (LEFT, FRONT - 0.12, -0.42), (RIGHT + 0.12, FRONT, 0.03), WHITE)
box("Slab edge", (RIGHT, FRONT, -0.42), (RIGHT + 0.12, BACK + 4, 0.03), WHITE)
box("Wall", (LEFT - 0.4, FRONT + 0.7, 0), (LEFT, BACK + 0.3, 3.1), WALL, 0.01)

panels = 9
step = (RIGHT - LEFT) / panels
for i in range(panels):
    pane((LEFT + i * step + 0.012, FRONT + 0.058, 0.03), (LEFT + (i + 1) * step - 0.012, FRONT + 0.058, 1.06))
box("Rail", (LEFT, FRONT + 0.03, 1.06), (RIGHT - 0.03, FRONT + 0.085, 1.095), BRONZE)
box("Channel", (LEFT, FRONT + 0.02, 0), (RIGHT, FRONT + 0.095, 0.07), BRONZE)
for i in range(5):
    y = FRONT + 0.06 + i * 1.27
    pane((RIGHT - 0.058, y + 0.012, 0.03), (RIGHT - 0.058, y + 1.258, 1.06))
box("Rail", (RIGHT - 0.085, FRONT + 0.03, 1.06), (RIGHT - 0.03, BACK, 1.095), BRONZE)
box("Channel", (RIGHT - 0.095, FRONT + 0.02, 0), (RIGHT - 0.02, BACK, 0.07), BRONZE)

# Penthouse front.
box("Canopy", (LEFT - 0.4, BACK - 1.5, 3.1), (RIGHT - 0.7, BACK + 6, 3.42), WHITE, 0.01)
for i in range(5):
    x = LEFT + 1.3 + i * 2.5
    bpy.ops.mesh.primitive_cylinder_add(radius=0.055, depth=0.012, location=(x, BACK - 0.75, 3.097))
    bpy.context.object.data.materials.append(LIGHT)
bays = 7
span = (RIGHT - 1.0 - LEFT) / bays
for i in range(bays + 1):
    x = LEFT + i * span
    box("Mullion", (x - 0.035, BACK - 0.02, 0), (x + 0.035, BACK + 0.12, 3.1), BRONZE)
    if i < bays:
        pane((x + 0.035, BACK + 0.05, 0.06), (x + span - 0.035, BACK + 0.05, 3.02))
box("Sill", (LEFT, BACK - 0.02, 0), (RIGHT - 1.0, BACK + 0.12, 0.06), BRONZE)
box("Head", (LEFT, BACK - 0.02, 3.02), (RIGHT - 1.0, BACK + 0.12, 3.1), BRONZE)
box("Corner wall", (RIGHT - 1.0, BACK - 0.05, 0), (RIGHT - 0.7, BACK + 6, 3.1), WALL, 0.01)

# Living room behind the glass.
box("Room floor", (LEFT, BACK + 0.12, -0.2), (RIGHT - 1.0, BACK + 5.6, 0.005), OAK, 0)
box("Room back", (LEFT, BACK + 5.5, 0), (RIGHT - 1.0, BACK + 5.7, 3.1), WALL, 0)
box("Room side", (LEFT - 0.2, BACK + 0.3, 0), (LEFT, BACK + 5.7, 3.1), WHITE, 0)
box("Cabinet", (-3.5, BACK + 5.0, 0.25), (1.5, BACK + 5.5, 0.7), TEAK)
box("Shelf glow", (-3.5, BACK + 5.46, 0.74), (1.5, BACK + 5.49, 0.77), LIGHT, 0)
box("Picture", (-1.9, BACK + 5.44, 1.2), (0.3, BACK + 5.5, 2.3), SAGE)
seat(2.8, (-1.0, BACK + 2.9, 0), 180, 2)
seat(1.0, (2.0, BACK + 3.3, 0), 230)
box("Low table", (-1.7, BACK + 3.8, 0.25), (-0.3, BACK + 4.5, 0.34), TEAK)
for x0, x1 in ((LEFT + 0.05, LEFT + 0.75), (RIGHT - 1.75, RIGHT - 1.1)):
    folds = 9
    for i in range(folds):
        a = x0 + (x1 - x0) * i / folds
        box("Curtain", (a, BACK + 0.22 + 0.05 * (i % 2), 0.02), (a + (x1 - x0) / folds + 0.02, BACK + 0.3 + 0.05 * (i % 2), 3.05), CURTAIN, 0.035)
for x in (-4.5, -1.0, 2.6):
    lamp = bpy.data.lights.new("Room", "AREA")
    lamp.energy, lamp.size, lamp.color = 95, 1.4, (1, 0.76, 0.5)
    item = bpy.data.objects.new("Room", lamp)
    item.location = (x, BACK + 2.8, 3.05)
    collection.objects.link(item)

# Seating.
seat(2.55, (3.55, 0.55, 0), -90, 2)
seat(0.95, (1.35, -1.75, 0), 160)
seat(0.95, (2.65, -2.2, 0), 188)
table = [
    box("Top", (-0.42, -0.72, 0.3), (0.42, 0.72, 0.36), TEAK, 0.012),
    *[box("Leg", (x - 0.03, y - 0.03, 0), (x + 0.03, y + 0.03, 0.3), TEAK) for x in (-0.34, 0.34) for y in (-0.62, 0.62)],
]
group(table, (2.0, 0.1, 0), 6)
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.19, location=(2.0, 0.15, 0.49), segments=48, ring_count=24)
bowl = bpy.context.object
bowl.scale.z = 0.62
bowl.data.materials.append(CERAMIC)
bpy.ops.object.shade_smooth()
cut = bowl.modifiers.new("Cut", "BOOLEAN")
cutter = box("Cutter", (1, -1, 0.5), (3, 1.4, 1.2), CERAMIC, 0)
cutter.hide_render = True
cut.object = cutter
bowl.modifiers.new("Wall", "SOLIDIFY").thickness = 0.012

# Dining at the other end.
box("Dining top", (-5.3, -1.25, 0.7), (-3.1, -0.3, 0.75), TEAK, 0.012)
for x in (-5.1, -3.3):
    box("Dining leg", (x - 0.04, -1.1, 0), (x + 0.04, -0.45, 0.7), TEAK)
for x in (-4.85, -4.2, -3.55):
    for y, turn in ((-1.62, 180), (0.07, 0)):
        chair = [
            box("Seat", (-0.23, -0.23, 0.4), (0.23, 0.23, 0.47), LINEN, 0.025, 0.004),
            box("Back", (-0.23, 0.2, 0.47), (0.23, 0.25, 0.84), LINEN, 0.022, 0.004),
            *[box("Leg", (a - 0.018, b - 0.018, 0), (a + 0.018, b + 0.018, 0.41), TEAK) for a in (-0.2, 0.2) for b in (-0.2, 0.2)],
        ]
        group(chair, (x, y, 0), turn)
imported("ceramic_vase_01", (-4.2, -0.78, 0.75), 0.9)


def planter(x0, y0, x1, y1, height=0.5):
    box("Planter", (x0, y0, 0), (x1, y1, height), WALL, 0.012)
    box("Soil", (x0 + 0.05, y0 + 0.05, height - 0.05), (x1 - 0.05, y1 - 0.05, height + 0.006), SOIL, 0)


planter(LEFT + 0.1, FRONT + 0.75, LEFT + 0.75, BACK - 1.0)
for i in range(6):
    imported(("anthurium_botany_01", "calathea_orbifolia_01", "shrub_02")[i % 3], (LEFT + 0.42, FRONT + 1.0 + i * 0.62, 0.48), 1.9, i * 67, i)
planter(RIGHT - 1.15, 1.75, RIGHT - 0.2, 2.7, 0.55)
imported("island_tree_02", (RIGHT - 0.68, 2.2, 0.55), 0.62, 30)
planter(RIGHT - 1.1, FRONT + 0.2, RIGHT - 0.2, FRONT + 1.1, 0.5)
imported("pachira_aquatica_01", (RIGHT - 0.65, FRONT + 0.65, 0.48), 1.5, 20, 3)
for i in range(3):
    imported("calathea_orbifolia_01", (RIGHT - 0.9 + i * 0.25, FRONT + 0.4 + (i % 2) * 0.45, 0.48), 1.6, i * 110, i)
for x, y in ((-1.9, 2.45), (-1.62, 2.5), (0.6, -3.0)):
    box("Lantern", (x - 0.09, y - 0.09, 0), (x + 0.09, y + 0.09, 0.02), BRONZE)
    box("Lantern", (x - 0.09, y - 0.09, 0.32), (x + 0.09, y + 0.09, 0.34), BRONZE)
    for a in (-0.08, 0.08):
        for b in (-0.08, 0.08):
            box("Lantern", (x + a - 0.008, y + b - 0.008, 0.02), (x + a + 0.008, y + b + 0.008, 0.32), BRONZE)
    bpy.ops.mesh.primitive_cylinder_add(radius=0.035, depth=0.13, location=(x, y, 0.085))
    bpy.context.object.data.materials.append(CANDLE)

if not ALPINE:
    # The harbour, 26 m below.
    bpy.ops.mesh.primitive_plane_add(size=9000, location=(0, 0, -26))
    bpy.context.object.data.materials.append(water())

world = bpy.data.worlds.new("Sky")
scene.world = world
world.use_nodes = True
nodes, links = world.node_tree.nodes, world.node_tree.links
sky = nodes.new("ShaderNodeTexEnvironment")
sky.image = bpy.data.images.load(f"{ASSETS}/{'stierberg_sunrise' if ALPINE else 'small_harbour_sunset'}.hdr")
mapping = nodes.new("ShaderNodeMapping")
mapping.inputs["Rotation"].default_value = (0, 0, math.radians(38))
coords = nodes.new("ShaderNodeTexCoord")
links.new(coords.outputs["Generated"], mapping.inputs["Vector"])
links.new(mapping.outputs["Vector"], sky.inputs["Vector"])
links.new(sky.outputs["Color"], nodes["Background"].inputs["Color"])
nodes["Background"].inputs["Strength"].default_value = 1.0

camera = bpy.data.cameras.new("Camera")
camera.type = "PANO"
camera.panorama_type = "EQUIRECTANGULAR"
eye = bpy.data.objects.new("Camera", camera)
eye.location = (-0.2, 0.1, 1.6)
eye.rotation_euler = (math.radians(90), 0, math.radians(-115))
collection.objects.link(eye)
scene.camera = eye

scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = SAMPLES
scene.cycles.use_denoising = True
scene.cycles.denoiser = "OPENIMAGEDENOISE"
scene.cycles.max_bounces = 8
scene.cycles.transparent_max_bounces = 16
scene.cycles.sample_clamp_indirect = 6
scene.cycles.caustics_reflective = scene.cycles.caustics_refractive = False
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
scene.view_settings.exposure = -0.35
scene.render.resolution_x, scene.render.resolution_y = WIDTH, WIDTH // 2
scene.render.image_settings.file_format = "PNG"
scene.render.filepath = OUT
bpy.ops.render.render(write_still=True)
