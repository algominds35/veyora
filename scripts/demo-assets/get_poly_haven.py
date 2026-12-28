"""Downloads the CC0 textures, plants and sky used by the demo scenes from polyhaven.com.

    python get_poly_haven.py <assets>
"""
import concurrent.futures
import json
import os
import sys
import urllib.request

ROOT = sys.argv[1]
MODELS = ["ceramic_vase_01", "anthurium_botany_01", "calathea_orbifolia_01", "shrub_02", "pachira_aquatica_01", "island_tree_02"]
TEXTURES = ["marble_01", "oak_veneer_01", "poly_wool_herringbone"]
SKIES = ["small_harbour_sunset", "stierberg_sunrise"]


def fetch(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "veyora-demo-assets"})).read()


def files(name):
    return json.loads(fetch(f"https://api.polyhaven.com/files/{name}"))


def save(url, *path):
    target = os.path.join(ROOT, *path)
    os.makedirs(os.path.dirname(target), exist_ok=True)
    with open(target, "wb") as out:
        out.write(fetch(url))


def model(name):
    entry = files(name)["gltf"]["1k"]["gltf"]
    save(entry["url"], name, f"{name}.gltf")
    for path, include in entry["include"].items():
        save(include["url"], name, path)


def texture(name):
    entry = files(name)
    for kind in ("Diffuse", "Rough"):
        save(entry[kind]["2k"]["jpg"]["url"], name, f"{kind}.jpg")


def sky(name):
    save(files(name)["hdri"]["4k"]["hdr"]["url"], f"{name}.hdr")


with concurrent.futures.ThreadPoolExecutor(6) as pool:
    jobs = [pool.submit(model, name) for name in MODELS] + [pool.submit(texture, name) for name in TEXTURES]
    jobs += [pool.submit(sky, name) for name in SKIES]
    for job in jobs:
        job.result()
