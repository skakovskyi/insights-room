"""Generate the mock dataset. Writes to ../mock-data/."""
import sys, shutil
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))

import config as C
import world as W
import writers


def main():
    root = Path(__file__).resolve().parent.parent / "mock-data"
    if root.exists():
        shutil.rmtree(root)
    root.mkdir(parents=True)

    w = W.World()
    out = w.run()
    out["techs"] = w.techs

    writers.servicetitan(out, root)
    writers.callrail(out, root)
    writers.google_ads(out, root)
    writers.google_lsa(out, root)
    writers.marketplace(out, root)
    writers.offline(out, root)
    writers.quickbooks(out, root, C.COMPANY)
    writers.inject_mess(root, {str(i["job_id"]) for i in out["invoices"]})

    print(f"{C.COMPANY} — {w.start} to {w.end}\n")
    for f in sorted(root.rglob("*")):
        if f.is_file():
            n = sum(1 for _ in f.open(encoding="utf-8", errors="replace")) - 1
            print(f"  {str(f.relative_to(root)):52} {n:>8,} rows  "
                  f"{f.stat().st_size/1024:>8.0f} KB")


if __name__ == "__main__":
    main()
