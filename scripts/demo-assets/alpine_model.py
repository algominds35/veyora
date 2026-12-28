"""Builds the 3D model of the fictional Solenne Alpine Residences as a GLB file.

    python alpine_model.py <assets> <out.glb>

Needs the `bpy` package. Buildings, floors and homes are named nodes, as in development_model.py.
Metres, the terrace side on -y.
"""
import math
import random

from model_kit import ASSETS, Shape, export, material, place

LARCH = material("Larch", (0.26, 0.14, 0.075), 0.75, texture=f"{ASSETS}/oak_veneer_01/Diffuse.jpg")
BEAM = material("Dark timber", (0.1, 0.06, 0.035), 0.8)
STONE = material("Limestone", (0.62, 0.57, 0.49), 0.9, texture=f"{ASSETS}/marble_01/Diffuse.jpg")
ROOF = material("Standing seam roof", (0.06, 0.07, 0.085), 0.45, 0.5)
WINDOW = material("Lit window", (0.2, 0.12, 0.06), 0.15, glow=((1.0, 0.58, 0.24), 0.75))
SNOW = material("Snow", (0.82, 0.86, 0.92), 0.85)
PATH = material("Stone path", (0.36, 0.33, 0.29), 0.95)
POOL = material("Thermal water", (0.04, 0.42, 0.5), 0.06, glow=((0.05, 0.6, 0.7), 0.45))
FIR = material("Fir", (0.025, 0.06, 0.035), 0.95)
BARK = material("Bark", (0.12, 0.08, 0.055), 0.95)

FLOOR = 3.3


def home(x0, x1, depth, wall):
    """One home: windows and a timber balcony in front, a solid back. Its floor is at z = 0."""
    shape = Shape()
    shape.box((x0, 0, -0.3), (x1, depth, 0), BEAM)
    shape.box((x0 + 0.03, 0.03, 0), (x1 - 0.03, depth - 0.03, FLOOR - 0.3), wall)
    bays = max(2, round((x1 - x0) / 4.6))
    step = (x1 - x0) / bays
    for bay in range(bays):
        left = x0 + bay * step + step * 0.2
        shape.box((left, -0.05, 0.05), (left + step * 0.6, 0.1, 2.65), WINDOW)
        for share in (0, 0.5, 1):
            x = left + share * step * 0.6
            shape.box((x - 0.05, -0.12, 0), (x + 0.05, 0.02, 2.75), BEAM)
    if wall is LARCH:
        shape.box((x0, -1.9, -0.3), (x1, 0, -0.05), BEAM)
        for i in range(5):
            shape.box((x0, -1.9, 0.12 + i * 0.2), (x1, -1.85, 0.2 + i * 0.2), LARCH)
        for i in range(bays + 1):
            x = x0 + 0.06 + (x1 - x0 - 0.12) * i / bays
            shape.box((x - 0.07, -1.95, -0.3), (x + 0.07, -1.8, FLOOR - 0.3), BEAM)
    return shape


def slope(shape, corners, thickness, mat):
    """A flat slab over four corners, for a pitched roof."""
    start = len(shape.points)
    shape.points += [*corners, *[(x, y, z + thickness) for x, y, z in corners]]
    for face in ((3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)):
        shape.faces.append([start + i for i in face])
        shape.uvs += [(0, 0)] * 4
        shape.slots.append(shape.slot(mat))
        shape.smooth.append(False)


def chalet(name, at, turn, width, depth, floors):
    """`floors` lists the homes on each floor, lowest first, by their unit numbers."""
    parent = place(name, at=at, turn=turn)
    for level, units in enumerate(floors, 1):
        floor = place(f"{name} Floor {level}", at=(0, 0, 0.3 + (level - 1) * FLOOR), parent=parent)
        share = width / len(units)
        for index, unit in enumerate(units):
            shape = home(index * share, (index + 1) * share, depth, STONE if level == 1 else LARCH)
            title = "Penthouse" if unit == "L41" else "Residence"
            place(f"{title} {unit}", shape.mesh(unit), parent=floor)
    eaves = 0.3 + len(floors) * FLOOR - 0.3
    ridge = eaves + width * 0.2
    roof = Shape()
    middle = width / 2
    for y0, y1 in ((0.02, 0.2), (depth - 0.2, depth - 0.02)):
        for i in range(12):
            half = middle * (1 - i / 12)
            z = eaves + (ridge - eaves) * i / 12
            roof.box((middle - half, y0, z), (middle + half, y1, z + (ridge - eaves) / 12), LARCH)
    for side in (-1, 1):
        edge = middle + side * (middle + 1.5)
        low = eaves - 1.5 * (ridge - eaves) / middle
        corners = [(edge, -2.6, low), (middle, -2.6, ridge), (middle, depth + 1, ridge), (edge, depth + 1, low)]
        slope(roof, corners if side < 0 else corners[::-1], 0.3, ROOF)
    for x in (middle - 5, middle + 4):
        roof.box((x, depth * 0.6, eaves), (x + 1.2, depth * 0.6 + 1, ridge + 0.9), STONE)
    place(f"{name} roof", roof.mesh("Roof"), parent=parent)


chalet("Larch House", (6, 0, 0), math.radians(-14), 24, 15, [["L11", "L12"], ["L21", "L22"], ["L31", "L32"], ["L41"]])
chalet("Cembra House", (-34, 12, 0), math.radians(16), 17, 13, [["C1"], ["C2"], ["C3"]])

ground = Shape()
ground.box((-80, -45, -3), (80, 62, 0), SNOW)
ground.box((-30, -3.6, 0), (31, -1.6, 0.06), PATH)
ground.box((-17, -16, 0), (-14.6, -2, 0.06), PATH)
place("Grounds", ground.mesh("Grounds"))

pool = Shape()
pool.blob((-14, -13, 0), (8.6, 6, 0.42), PATH, 6, 28, 0.03)
pool.blob((-14, -13, 0.12), (7.4, 4.9, 0.36), POOL, 6, 28, 0.03)
place("Outdoor thermal pool", pool.mesh("Pool"))

firs = []
for i in range(4):
    tree = Shape().box((-0.2, -0.2, 0), (0.2, 0.2, 2), BARK)
    for tier in range(7):
        size = 2.5 * (1 - tier / 7.6)
        tree.blob((0, 0, 1.7 + tier * 1.35), (size, size, 1.25), FIR, 4, 9, 0.2)
    firs.append(tree.mesh(f"Fir {i}"))

standing = 0
while standing < 150:
    x, y = random.uniform(-77, 77), random.uniform(-42, 60)
    open_ground = (-44 < x < 40 and -24 < y < 34) or (-50 < x < 50 and y < -20)
    if not open_ground:
        place("Planting", random.choice(firs), at=(x, y, 0), turn=random.uniform(0, 6.3), scale=random.uniform(0.7, 1.5))
        standing += 1
for x, y in ((-3, -9), (-24, -8), (-26, -16), (-5, -18), (35, -7), (-38, 5), (2, 14), (-10, 24)):
    place("Planting", random.choice(firs), at=(x, y, 0), scale=random.uniform(0.4, 0.75))

export()
