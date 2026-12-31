"""Print glTF asset metadata and FBX header strings to identify pack authorship.

Usage: python probe_meta.py <glb-or-fbx> [<glb-or-fbx> ...]
"""

import json
import re
import struct
import sys
from pathlib import Path


def probe_glb(path: Path) -> None:
    data = path.read_bytes()
    if data[:4] != b"glTF":
        print(f"{path.name}: not a binary glTF")
        return
    chunk_len, _chunk_type = struct.unpack("<II", data[12:20])
    doc = json.loads(data[20:20 + chunk_len].decode("utf-8"))
    print(f"{path.name}")
    print(f"  asset   : {doc.get('asset')}")
    if doc.get("extras"):
        print(f"  extras  : {doc['extras']}")
    print(f"  images  : {[i.get('uri', '<embedded>') for i in doc.get('images', [])]}")
    print(f"  materials: {[m.get('name') for m in doc.get('materials', [])][:6]}")
    print(f"  meshes  : {len(doc.get('meshes', []))} nodes={len(doc.get('nodes', []))}")


def probe_fbx(path: Path, window: int = 6000) -> None:
    data = path.read_bytes()[:window]
    printable = sorted({m.group().decode("ascii") for m in re.finditer(rb"[ -~]{6,48}", data)})
    interesting = [s for s in printable if any(
        k in s.lower() for k in ("blender", "creator", "author", "kaydara", "fbx", "version", "copyright")
    )]
    print(f"{path.name}")
    print(f"  header strings: {interesting[:12]}")


def main() -> int:
    for arg in sys.argv[1:]:
        path = Path(arg)
        if path.suffix.lower() in (".glb", ".gltf"):
            probe_glb(path)
        else:
            probe_fbx(path)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
