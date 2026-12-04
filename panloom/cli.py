"""panloom serve|build|reconcile|train|export|eval-m2|export-demo. Training stays gated."""

from __future__ import annotations

import argparse
import json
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
    sub.add_parser("train", help="train human M1 when m1_train is open; E. coli explore otherwise")

    export_p = sub.add_parser("export", help="copy results JSON plus HTML/BED/GFA/VCF/reproduce.sh")
    export_p.add_argument("--region", required=True)
    export_p.add_argument("--out", required=True)

    sub.add_parser("eval-m2", help="print published human M2 attention_v2 scores from results JSON")
    demo_p = sub.add_parser("export-demo", help="write web/public/api static JSON from results/ and public files")
    demo_p.add_argument("--out", default=None, help="destination directory (default web/public/api)")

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
    if args.cmd == "eval-m2":
        return _eval_m2()
    if args.cmd == "export-demo":
        return _export_demo(Path(args.out) if args.out else None)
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
        from human_m1 import main as train_human_m1

        print("Human m1_train is open. Training site-level M1 (wave vs HGSVC3 SNV/indel).")
        train_human_m1()
        return 0
    from ecoli_ml import main as train_ecoli

    print("Human M1 stays closed. Human M2 is pipeline/human_m2.py. Training M1/M2 on E. coli.")
    train_ecoli()
    return 0


def _export(region: str, out: Path) -> int:
    from export_bundle import export_region

    return export_region(region, out)


def _eval_m2() -> int:
    from panloom.static_api import eval_m2

    print(json.dumps(eval_m2(), ensure_ascii=False, indent=2))
    return 0


def _export_demo(out: Path | None) -> int:
    from panloom.static_api import export_demo

    dest = export_demo(out)
    print(f"wrote static API under {dest}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
