"""Report GitHub Actions status for a repo via the public REST API (no gh CLI needed).

Usage: python gh_actions.py <owner> <repo> [run-count]
Prints each run with its jobs, conclusions and any failure annotations.
"""

import json
import subprocess
import sys
import tempfile
from pathlib import Path

API = "https://api.github.com"
HEADERS = ["-H", "Accept: application/vnd.github+json", "-H", "User-Agent: shooter-game-check"]


def get(url: str) -> dict:
    out = Path(tempfile.gettempdir()) / "gh_resp.json"
    subprocess.run(
        ["curl", "-s", "--max-time", "60", *HEADERS, url, "-o", str(out)],
        check=True,
    )
    return json.loads(out.read_text("utf-8", "replace"))


def main() -> int:
    owner, repo = sys.argv[1], sys.argv[2]
    limit = sys.argv[3] if len(sys.argv) > 3 else "3"

    runs = get(f"{API}/repos/{owner}/{repo}/actions/runs?per_page={limit}").get("workflow_runs", [])
    if not runs:
        print("no workflow runs yet")
        return 0

    for run in runs:
        print(f"\nrun {run['id']}  {run['name']}  {run['head_branch']}  "
              f"{run['status']}/{run['conclusion']}")
        print(f"  {run['html_url']}")
        jobs = get(run["jobs_url"]).get("jobs", [])
        for job in jobs:
            print(f"  job {job['name']:<12} {job['status']}/{job['conclusion']}")
            for step in job.get("steps", []):
                mark = "x" if step["conclusion"] == "failure" else "-"
                print(f"    [{mark}] {step['name']}: {step['conclusion']}")
            if job["conclusion"] == "failure":
                annotations = get(
                    f"{API}/repos/{owner}/{repo}/check-runs/{job['id']}/annotations"
                )
                if isinstance(annotations, list):
                    for note in annotations:
                        print(f"    !! {note.get('annotation_level')}: {note.get('message')}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
