"""Splice a replacement section into PROJECT.md between two heading markers.

Usage: python splice_section.py <doc> <replacement-file> <start-marker> <end-marker>
"""

import sys
from pathlib import Path

doc_path = Path(sys.argv[1])
repl_path = Path(sys.argv[2])
start_marker = sys.argv[3]
end_marker = sys.argv[4]

text = doc_path.read_text("utf-8")
replacement = repl_path.read_text("utf-8")

start = text.index(start_marker)
end = text.index(end_marker, start)
out = text[:start] + replacement + text[end:]
doc_path.write_text(out, "utf-8")
print(f"spliced {len(replacement)} chars between {start_marker!r} and {end_marker!r}")
print(f"doc now {len(out)} chars")
