"""Report axis-aligned bounding boxes of glTF/GLB models without loading three.js.

Reads the JSON chunk, takes POSITION accessor min/max per primitive and folds in
node transforms (translation/rotation/scale) so the printed box is in model space.

Usage:
  python glb_bbox.py <dir-or-file> [--filter <substring>] [--limit N] [--ext glb,gltf]
"""

import argparse
import json
import math
import struct
import sys
from pathlib import Path


def load_json(path: Path) -> dict:
    data = path.read_bytes()
    if data[:4] == b"glTF":
        chunk_len, chunk_type = struct.unpack("<II", data[12:20])
        if chunk_type != 0x4E4F534A:
            raise ValueError("first GLB chunk is not JSON")
        return json.loads(data[20:20 + chunk_len].decode("utf-8"))
    return json.loads(data.decode("utf-8"))


def mat4_from_node(node: dict) -> list[list[float]]:
    if "matrix" in node:
        m = node["matrix"]
        return [[m[r + 4 * c] for c in range(4)] for r in range(4)]
    tx, ty, tz = node.get("translation", [0.0, 0.0, 0.0])
    sx, sy, sz = node.get("scale", [1.0, 1.0, 1.0])
    x, y, z, w = node.get("rotation", [0.0, 0.0, 0.0, 1.0])
    xx, yy, zz = x * x, y * y, z * z
    xy, xz, yz = x * y, x * z, y * z
    wx, wy, wz = w * x, w * y, w * z
    r = [
        [1 - 2 * (yy + zz), 2 * (xy - wz), 2 * (xz + wy), 0.0],
        [2 * (xy + wz), 1 - 2 * (xx + zz), 2 * (yz - wx), 0.0],
        [2 * (xz - wy), 2 * (yz + wx), 1 - 2 * (xx + yy), 0.0],
        [tx, ty, tz, 1.0],
    ]
    for c in range(3):
        for row in range(4):
            r[row][c] *= (sx, sy, sz)[c]
    return r


def mul(a: list[list[float]], b: list[list[float]]) -> list[list[float]]:
    return [[sum(a[r][k] * b[k][c] for k in range(4)) for c in range(4)] for r in range(4)]


def apply(m: list[list[float]], p: tuple[float, float, float]) -> tuple[float, float, float]:
    x, y, z = p
    return (
        m[0][0] * x + m[1][0] * y + m[2][0] * z + m[3][0],
        m[0][1] * x + m[1][1] * y + m[2][1] * z + m[3][1],
        m[0][2] * x + m[1][2] * y + m[2][2] * z + m[3][2],
    )


class Box:
    def __init__(self) -> None:
        self.min = [math.inf, math.inf, math.inf]
        self.max = [-math.inf, -math.inf, -math.inf]
        self.empty = True

    def add_point(self, p: tuple[float, float, float]) -> None:
        self.empty = False
        for i in range(3):
            self.min[i] = min(self.min[i], p[i])
            self.max[i] = max(self.max[i], p[i])

    def add_box(self, other: "Box") -> None:
        if other.empty:
            return
        self.empty = False
        for i in range(3):
            self.min[i] = min(self.min[i], other.min[i])
            self.max[i] = max(self.max[i], other.max[i])

    def size(self) -> tuple[float, float, float]:
        return tuple(round(self.max[i] - self.min[i], 3) for i in range(3))  # type: ignore[return-value]

    def center(self) -> tuple[float, float, float]:
        return tuple(round((self.max[i] + self.min[i]) / 2, 3) for i in range(3))  # type: ignore[return-value]


def mesh_box(doc: dict, mesh_index: int) -> Box:
    box = Box()
    mesh = doc["meshes"][mesh_index]
    for prim in mesh.get("primitives", []):
        pos_index = prim.get("attributes", {}).get("POSITION")
        if pos_index is None:
            continue
        acc = doc["accessors"][pos_index]
        lo, hi = acc.get("min"), acc.get("max")
        if not lo or not hi:
            continue
        for corner in range(8):
            box.add_point((
                lo[0] if corner & 1 else hi[0],
                lo[1] if corner & 2 else hi[1],
                lo[2] if corner & 4 else hi[2],
            ))
    return box


def walk(doc: dict, node_index: int, parent: list[list[float]], out: Box) -> None:
    node = doc["nodes"][node_index]
    local = mat4_from_node(node)
    world = mul(parent, local)
    if "mesh" in node:
        mb = mesh_box(doc, node["mesh"])
        for corner in range(8):
            out.add_point(apply(world, (
                mb.min[0] if corner & 1 else mb.max[0],
                mb.min[1] if corner & 2 else mb.max[1],
                mb.min[2] if corner & 4 else mb.max[2],
            )))
    for child in node.get("children", []):
        walk(doc, child, world, out)


def model_box(path: Path) -> Box:
    doc = load_json(path)
    out = Box()
    identity = [[1.0 if r == c else 0.0 for c in range(4)] for r in range(4)]
    scenes = doc.get("scenes") or []
    roots = scenes[doc.get("scene", 0)]["nodes"] if scenes else range(len(doc.get("nodes", [])))
    for root in roots:
        walk(doc, root, identity, out)
    return out


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("target")
    parser.add_argument("--filter", default="")
    parser.add_argument("--limit", type=int, default=0)
    parser.add_argument("--ext", default="glb")
    args = parser.parse_args()

    target = Path(args.target)
    exts = tuple("." + e.strip().lstrip(".") for e in args.ext.split(","))
    files = [target] if target.is_file() else sorted(
        p for p in target.rglob("*") if p.suffix.lower() in exts
    )
    if args.filter:
        files = [f for f in files if args.filter.lower() in str(f).lower()]
    if args.limit:
        files = files[: args.limit]

    print(f"# {len(files)} model(s), size = width(x) height(y) depth(z), y is up")
    for f in files:
        try:
            box = model_box(f)
        except Exception as exc:  # noqa: BLE001
            print(f"{f.name}\tERROR {exc}")
            continue
        if box.empty:
            print(f"{f.name}\tno POSITION min/max")
            continue
        sx, sy, sz = box.size()
        cx, cy, cz = box.center()
        print(f"{f.name}\tsize={sx} x {sy} x {sz}\tcenter=({cx}, {cy}, {cz})\tminY={round(box.min[1], 3)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
