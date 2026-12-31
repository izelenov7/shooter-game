"""Download a public Google Drive file by id (no auth, no API key).

Usage: python gdrive_get.py <file-id> <output-path>
"""

import subprocess
import sys
from pathlib import Path

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"


def download(file_id: str, dest: Path) -> Path:
    dest.parent.mkdir(parents=True, exist_ok=True)
    url = f"https://drive.google.com/uc?export=download&id={file_id}"
    cmd = ["curl", "-s", "-L", "--max-time", "300", "-A", UA, "-o", str(dest), url,
           "-w", "%{http_code} %{size_download}"]
    result = subprocess.run(cmd, capture_output=True, text=True, check=True)
    print(f"{dest.name}: {result.stdout.strip()}")
    return dest


def main() -> int:
    if len(sys.argv) < 3:
        print(__doc__)
        return 1
    download(sys.argv[1], Path(sys.argv[2]))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
