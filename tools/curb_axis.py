"""Report where the raised (curb) vertices of a road tile sit, to infer traffic direction.

Reads the POSITION accessor of a GLB and buckets vertices by height, printing the X and Z
extents of the high band. Curbs run along the traffic direction, so the axis whose extent
stays full while the other collapses to two thin strips is the driving axis.

Usage: python curb_axis.py <glb>
"""

import json
import struct
import sys
from pathlib import Path

path = Path(sys.argv[1])
data = path.read_bytes()
chunk_len, _ = struct.unpack("<II", data[12:20])
doc = json.loads(data[20:20 + chunk_len].decode("utf-8"))

buffer_views = doc["bufferViews"]
accessors = doc["accessors"]
bin_start = 20 + chunk_len
# Skip any non-BIN chunk that might follow the JSON chunk.
offset = bin_start
while offset < len(data):
    length, ctype = struct.unpack("<II", data[offset:offset + 8])
    if ctype == 0x004E4942:  # 'BIN\0'
        bin_start = offset + 8
        bin_len = length
        break
    offset += 8 + length + (length % 4)
else:
    raise SystemExit("no BIN chunk")

for mesh in doc.get("meshes", []):
    for prim in mesh.get("primitives", []):
        pos_index = prim["attributes"].get("POSITION")
        if pos_index is None:
            continue
        acc = accessors[pos_index]
        view = buffer_views[acc["bufferView"]]
        start = bin_start + view.get("byteOffset", 0) + acc.get("byteOffset", 0)
        stride = view.get("byteStride", 12)
        count = acc["count"]
        raw = data[start:start + stride * count]

        xs, ys, zs = [], [], []
        for i in range(count):
            x, y, z = struct.unpack_from("<fff", raw, i * stride)
            xs.append(x)
            ys.append(y)
            zs.append(z)

        ymax = max(ys)
        ymin = min(ys)
        print(f"{path.name}: {count} verts, y {ymin:.3f}..{ymax:.3f}, "
              f"x {min(xs):.2f}..{max(xs):.2f}, z {min(zs):.2f}..{max(zs):.2f}")

        high = [(x, y, z) for x, y, z in zip(xs, ys, zs) if y > ymax - 0.02]
        if not high:
            continue
        hx = [p[0] for p in high]
        hz = [p[2] for p in high]
        print(f"  raised band ({len(high)} verts): x {min(hx):.2f}..{max(hx):.2f}, "
              f"z {min(hz):.2f}..{max(hz):.2f}")

        # Histogram of raised vertices per axis to spot two thin strips.
        for name, values in (("x", hx), ("z", hz)):
            buckets = {}
            for v in values:
                key = round(v)
                buckets[key] = buckets.get(key, 0) + 1
            top = sorted(buckets.items(), key=lambda kv: -kv[1])[:6]
            print(f"  raised {name} histogram (rounded): {top}")
