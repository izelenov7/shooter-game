"""List a public Google Drive folder via embeddedfolderview (no auth needed).

Usage: python gdrive_list.py <folder-id>
Prints entries as: <kind>  <id>  <title>
"""

import re
import subprocess
import sys
import tempfile
from pathlib import Path

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"


def fetch(folder_id: str) -> str:
    url = f"https://drive.google.com/embeddedfolderview?id={folder_id}#list"
    out = Path(tempfile.gettempdir()) / f"gdf_{folder_id[:12]}.html"
    subprocess.run(
        ["curl", "-s", "-A", UA, "-L", "--max-time", "60", url, "-o", str(out)],
        check=True,
    )
    return out.read_text("utf-8", "replace")


def parse(html: str) -> list[tuple[str, str, str]]:
    entries = []
    for block in re.split(r'class="flip-entry"', html)[1:]:
        is_folder = 'aria-label="Folder"' in block
        id_match = re.search(r'id="entry-([0-9A-Za-z_-]{20,60})"', block)
        title = re.search(r'class="flip-entry-title">([^<]+)</div>', block)
        entries.append((
            "dir" if is_folder else "file",
            id_match.group(1) if id_match else "?",
            title.group(1).strip() if title else "?",
        ))
    return entries


def main() -> int:
    folder_id = sys.argv[1]
    entries = parse(fetch(folder_id))
    print(f"# {len(entries)} entries in {folder_id}")
    for kind, eid, title in entries:
        print(f"{kind}\t{eid}\t{title}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
