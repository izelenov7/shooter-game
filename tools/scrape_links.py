"""Scrape download links out of saved HTML pages (Kenney / Google Drive folder).

Usage: python scrape_links.py <html-file> [kind]
  kind = kenney | drive | any
"""

import re
import sys
from pathlib import Path


def kenney(html: str) -> list[str]:
    found = re.findall(r"https://[^\"'\s<>]+?\.zip", html)
    return sorted(set(found))


def drive(html: str) -> list[str]:
    pairs = re.findall(r'\["([0-9A-Za-z_-]{20,60})",\["([^"]{1,120}?\.(?:zip|glb|fbx|png|blend))"', html)
    if pairs:
        return sorted({f"{name}  ->  {fid}" for fid, name in pairs})
    names = re.findall(r'"([^"]{1,120}?\.(?:zip|glb|fbx|blend))"', html)
    ids = re.findall(r'"([0-9A-Za-z_-]{28,44})"', html)
    return [f"names={sorted(set(names))[:20]}", f"id_candidates={len(set(ids))}"]


def main() -> int:
    path = Path(sys.argv[1])
    kind = sys.argv[2] if len(sys.argv) > 2 else "any"
    html = path.read_text("utf-8", "replace")
    print(f"# {path.name}  size={len(html)}")
    results = []
    if kind in ("kenney", "any"):
        results += kenney(html)
    if kind in ("drive", "any"):
        results += drive(html)
    for line in results[:40]:
        print(line)
    if not results:
        print("(nothing found)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
