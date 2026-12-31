"""Inspect glTF/GLB files: list scenes, meshes, materials, animations, skins, textures.

Usage: python glb_inspect.py <path-to-file-or-dir> [--ext glb] [--limit N]
"""

import json
import struct
import sys
from pathlib import Path


def load_gltf_json(path: Path) -> dict:
    with path.open("rb") as fh:
        head = fh.read(12)
        if head[:4] == b"glTF":
            _magic, _version, _length = struct.unpack("<III", head)
            chunk_len, chunk_type = struct.unpack("<II", fh.read(8))
            if chunk_type != 0x4E4F534A:  # 'JSON'
                raise ValueError(f"{path}: first chunk is not JSON")
            return json.loads(fh.read(chunk_len).decode("utf-8"))
        fh.seek(0)
        return json.loads(fh.read().decode("utf-8"))


def summarize(path: Path) -> str:
    data = load_gltf_json(path)
    meshes = data.get("meshes", [])
    prims = sum(len(m.get("primitives", [])) for m in meshes)
    anims = [a.get("name", "?") for a in data.get("animations", [])]
    skins = len(data.get("skins", []))
    mats = len(data.get("materials", []))
    imgs = len(data.get("images", []))
    nodes = len(data.get("nodes", []))
    joints = sum(len(s.get("joints", [])) for s in data.get("skins", []))
    lines = [
        f"{path.name}",
        f"  nodes={nodes} meshes={len(meshes)} prims={prims} materials={mats} images={imgs}",
        f"  skins={skins} joints={joints} animations={len(anims)}",
    ]
    if anims:
        shown = ", ".join(anims[:24])
        more = f" (+{len(anims) - 24})" if len(anims) > 24 else ""
        lines.append(f"  anim names: {shown}{more}")
    return "\n".join(lines)


def main() -> int:
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    if not args:
        print(__doc__)
        return 1
    target = Path(args[0])
    files = [target] if target.is_file() else sorted(target.rglob("*.glb"))
    limit = None
    for a in sys.argv[1:]:
        if a.startswith("--limit"):
            limit = int(a.split("=", 1)[1]) if "=" in a else None
    if limit:
        files = files[:limit]
    print(f"# {len(files)} file(s) under {target}")
    for f in files:
        try:
            print(summarize(f))
        except Exception as exc:  # noqa: BLE001
            print(f"{f.name}\n  ERROR: {exc}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
