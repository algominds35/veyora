"""Draws the site plan of the demonstration, to the measurements of development_model.py.

Usage: python3 site_map.py <out.svg>
"""
import random
import sys

WEST, NORTH, SCALE = -56, -46, 10
WIDTH, HEIGHT = 1120, 840
random.seed(4)

out = []
px = lambda x: round((x - WEST) * SCALE, 1)
py = lambda z: round((z - NORTH) * SCALE, 1)


def rect(x0, z0, x1, z1, fill, stroke=None, radius=0, weight=2):
    line = f' stroke="{stroke}" stroke-width="{weight}"' if stroke else ""
    out.append(
        f'<rect x="{px(x0)}" y="{py(z0)}" width="{round((x1 - x0) * SCALE, 1)}" '
        f'height="{round((z1 - z0) * SCALE, 1)}" rx="{radius}" fill="{fill}"{line}/>'
    )


def tree(x, z, r):
    out.append(f'<circle cx="{px(x)}" cy="{py(z)}" r="{r * SCALE:.1f}" fill="#a9b391" stroke="#8d9a77" stroke-width="1.5"/>')
    out.append(f'<circle cx="{px(x)}" cy="{py(z)}" r="{r * 2.2:.1f}" fill="#7f8c68"/>')


GROUND, LAWN, PAVING, WATER, STONE, INK = "#e6e2d0", "#cfd5b8", "#efe9dc", "#bccfd3", "#fffdf8", "#5b5348"
out.append(f'<rect width="{WIDTH}" height="{HEIGHT}" fill="{GROUND}"/>')
rect(-56, 13, 56, 38, WATER)
for z in (18, 23, 28, 33):
    out.append(f'<path d="M0 {py(z)}q70 -9 140 0t140 0t140 0t140 0t140 0t140 0t140 0t140 0" fill="none" stroke="#d3e0e2" stroke-width="2"/>')
rect(-56, 8.6, 56, 13, PAVING, "#cdc4b0")
rect(2, 3.4, 47, 8, LAWN)
rect(-54, -40, -18, -21, LAWN, radius=40)
rect(4, -42, 50, -24, LAWN, radius=40)
rect(-19.6, -30, -17.4, 9, PAVING)
rect(-1.6, -30, 0.6, 9, PAVING)
rect(-19.6, -31, 0.6, -28.6, PAVING)
rect(19, 2, 25, 9, PAVING)
rect(-34, 1, -28, 9, PAVING)
rect(-15.5, -27, -3, 4, PAVING, "#cdc4b0")
rect(-12.4, -22, -6.1, 2, "#8fc3cc", "#6fa5af", 3)
rect(-13.6, -27.4, -4.8, -22.8, STONE, INK)
for z in range(-20, 2, 4):
    for x in (-14.6, -4.9):
        rect(x, z, x + 1, z + 2, STONE, "#b9ad97", 2, 1)
rect(-28.5, 13, -25.5, 31, "#c3ab86", "#9b8560")

for x0, z0, x1, z1 in ((-40, -16.8, -21.2, 1.4), (4, -18.2, 38.2, 2.4)):
    out.append(f'<rect x="{px(x0) + 7}" y="{py(z0) + 8}" width="{(x1 - x0) * SCALE:.0f}" height="{(z1 - z0) * SCALE:.0f}" fill="#1d1914" opacity=".16"/>')
    rect(x0, z0, x1, z1, STONE, INK, weight=3)
    rect(x0 + 1.4, z0 + 1.4, x1 - 1.4, z1 - 3.4, "none", "#cbbfa9")
    rect(x0, z1 - 2.4, x1, z1, "#f1e9da", INK, weight=2)

placed = []
while len(placed) < 74:
    x, z, r = random.uniform(-55, 55), random.uniform(-45, 7), random.uniform(1.1, 2.4)
    taken = ((-42, -20, -20, 3), (2, -21, 41, 9), (-21, -33, 2.4, 9), (-36, 0, -27, 9), (18, 0, 26, 9))
    if any(a - r < x < c + r and b - r < z < d + r for a, b, c, d in taken):
        continue
    if any((x - a) ** 2 + (z - b) ** 2 < (r + c) ** 2 * 1.1 for a, b, c in placed):
        continue
    placed.append((x, z, r))
    tree(x, z, r)
for x in (6, 10.5, 15, 29, 33.5, 38, 43):
    tree(x, 6.6, 0.9)

out.append(f'<g transform="translate(1060 740)" fill="none" stroke="{INK}" stroke-width="2.5"><circle r="26"/><path d="M0 14V-14M-7 -5L0 -14L7 -5"/></g>')
with open(sys.argv[1], "w") as file:
    file.write(f'<svg xmlns="http://www.w3.org/2000/svg" width="{WIDTH}" height="{HEIGHT}" viewBox="0 0 {WIDTH} {HEIGHT}">\n' + "\n".join(out) + "\n</svg>\n")
