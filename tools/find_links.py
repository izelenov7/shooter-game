"""Grep a saved HTML file for download-ish links. Usage: python find_links.py <html> [needle]"""

import os
import re
import sys
from pathlib import Path

raw = sys.argv[1]
path = Path(os.path.expandvars(raw))
needle = sys.argv[2] if len(sys.argv) > 2 else r"zip|download|media/pages"
html = path.read_text("utf-8", "replace")
print(f"# {path} size={len(html)}")
hits = []
for m in re.finditer(needle, html, re.I):
    start = max(0, m.start() - 120)
    end = min(len(html), m.end() + 120)
    hits.append(html[start:end].replace("\n", " "))
seen = set()
for h in hits:
    key = h[100:160]
    if key in seen:
        continue
    seen.add(key)
    print("---", h)
    if len(seen) > 12:
        break
if not hits:
    print("(no matches)")
