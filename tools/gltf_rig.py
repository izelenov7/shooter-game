"""Print rig and animation details of a glTF character: node tree, skin joints,
animation names with durations and the joints each animation touches.

Usage: python gltf_rig.py <file.gltf|file.glb>
"""

import json
import struct
import sys
from pathlib import Path


def load_doc(path: Path) -> dict:
    data = path.read_bytes()
    if data[:4] == b"glTF":
        chunk_len, _ = struct.unpack("<II", data[12:20])
        return json.loads(data[20:20 + chunk_len].decode("utf-8"))
    return json.loads(data.decode("utf-8"))


def main() -> int:
    doc = load_doc(Path(sys.argv[1]))

    print("nodes:")
    for i, node in enumerate(doc.get("nodes", [])):
        kind = []
        if "mesh" in node:
            kind.append("mesh")
        if "skin" in node:
            kind.append("skin")
        print(f"  [{i}] {node.get('name', '?')} {','.join(kind)} children={node.get('children', [])}")

    skins = doc.get("skins", [])
    if skins:
        joints = [doc["nodes"][j].get("name", "?") for j in skins[0].get("joints", [])]
        print(f"\nskin joints ({len(joints)}): {joints}")

    print("\nanimations:")
    for anim in doc.get("animations", []):
        channels = anim.get("channels", [])
        targets = set()
        for ch in channels:
            node = ch.get("target", {}).get("node")
            if node is not None:
                targets.add(doc["nodes"][node].get("name", "?"))
        # Duration: max over samplers of (count-1)/... needs input accessor times.
        duration = 0.0
        for sampler in anim.get("samplers", []):
            acc = doc["accessors"][sampler["input"]]
            if acc.get("max"):
                duration = max(duration, acc["max"][0])
        print(f"  {anim.get('name', '?')}: {duration:.2f}s, {len(channels)} channels, joints={sorted(targets)[:8]}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
