"""panloom serve|build|reconcile|train|export. Training stays gated."""

from __future__ import annotations

import argparse
import json
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PIPELINE = ROOT / "pipeline"
if str(PIPELINE) not in sys.path:
    sys.path.insert(0, str(PIPELINE))


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="panloom", description="Figure-page pangenome cuts, reconcile, and a local API.")
    sub = parser.add_subparsers(dest="cmd", required=True)

    serve_p = sub.add_parser("serve", help="serve the REST API and, if built, web/dist")
    serve_p.add_argument("--host", default="127.0.0.1")
    serve_p.add_argument("--port", type=int, default=8088)
    serve_p.add_argument("--no-static", action="store_true")

    sub.add_parser("build", help="print how to rebuild cuts; does not download")
    sub.add_parser("reconcile", help="re-run E. coli graph vs minimap2 linear")
    sub.add_parser("train", help="refused while ml_feasibility gates are closed")

    export_p = sub.add_parser("export", help="copy results JSON for one region")
    export_p.add_argument("--region", required=True)
    export_p.add_argument("--out", required=True)

    args = parser.parse_args(argv)
    if args.cmd == "serve":
        return _serve(args.host, args.port, not args.no_static)
    if args.cmd == "build":
        return _build()
    if args.cmd == "reconcile":
        return _reconcile()
    if args.cmd == "train":
        return _train()
    if args.cmd == "export":
        return _export(args.region, Path(args.out))
    parser.error(f"unknown command {args.cmd}")
    return 2


def _serve(host: str, port: int, serve_static: bool) -> int:
    from panloom.server import serve

    httpd = serve(host, port, serve_static=serve_static)
    bound = httpd.server_address[1]
    print(f"PanLoom API http://{host}:{bound}/api/health")
    print(f"OpenAPI http://{host}:{bound}/openapi.yaml")
    if serve_static and (ROOT / "web" / "dist").is_dir():
        print(f"Figure page http://{host}:{bound}/")
    else:
        print("Static page not served. Build web/dist or use npm run dev on port 5191.")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        return 0
    finally:
        httpd.server_close()
    return 0


def _build() -> int:
    print("Cuts already live in results/. Human windows: pipeline/extract_window.py")
    print("E. coli graph: make data-ecoli-graph")
    print("E. coli linear: make data-ecoli-linear")
    print("This command does not download, and it does not train.")
    return 0


def _reconcile() -> int:
    from ecoli_reconcile import main as reconcile_main

    reconcile_main()
    return 0


def _train() -> int:
    path = ROOT / "results" / "ml_feasibility.json"
    if not path.is_file():
        print("results/ml_feasibility.json is missing; training is not allowed.")
        return 2
    doc = json.loads(path.read_text(encoding="utf-8"))
    gates = doc.get("gates") or {}
    print(json.dumps({"gates": gates, "path": str(path)}, ensure_ascii=False, indent=2))
    if gates.get("m1_train"):
        print("Human m1_train is open in the file, but this CLI still does not train human M1.")
        return 2
    from ecoli_ml import main as train_ecoli

    print("Human M1 stays closed. Human M2 is pipeline/human_m2.py. Training M1/M2 on E. coli.")
    train_ecoli()
    return 0


def _export(region: str, out: Path) -> int:
    src = ROOT / "results" / region
    if not src.is_dir():
        print(f"results/{region} is missing.")
        return 2
    out.mkdir(parents=True, exist_ok=True)
    count = 0
    for path in sorted(src.glob("*.json")):
        shutil.copy2(path, out / path.name)
        count += 1
    print(f"Copied {count} JSON files to {out}")
    return 0 if count else 2


if __name__ == "__main__":
    raise SystemExit(main())
