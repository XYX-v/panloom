"""Serve the figure page and a REST view of files already in results/."""

from __future__ import annotations

import json
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parents[1]

REGION_DOCS = {
    "": "manifest.json",
    "bubbles": "bubbles.json",
    "reconcile": "reconcile.json",
    "alleles": "alleles.json",
    "genes": "genes.json",
}

ECOLI_DOCS = {
    "": "graph_manifest.json",
    "reconcile": "reconcile.json",
    "pangenome": "pangenome.json",
    "graph": "graph.json",
}


def make_handler(root: Path, serve_static: bool) -> type[SimpleHTTPRequestHandler]:
    dist = root / "web" / "dist"
    results = root / "results"
    openapi = root / "docs" / "openapi.yaml"

    class Handler(SimpleHTTPRequestHandler):
        def __init__(self, *args, **kwargs) -> None:
            super().__init__(*args, directory=str(dist if serve_static and dist.is_dir() else root), **kwargs)

        def log_message(self, format: str, *args) -> None:  # noqa: A003
            return

        def do_GET(self) -> None:  # noqa: N802
            path = unquote(self.path.split("?", 1)[0])
            if path in ("/api/health", "/api/health/"):
                self._json(200, {"ok": True, "product": "panloom", "version": _version()})
                return
            if path in ("/openapi.yaml", "/api/openapi.yaml"):
                if not openapi.is_file():
                    self._json(404, {"error": "openapi.yaml is missing"})
                    return
                self._bytes(200, openapi.read_bytes(), "application/yaml")
                return
            if path in ("/api/feasibility", "/api/models/feasibility"):
                self._file(results / "ml_feasibility.json")
                return
            if path in ("/api/reproduce",):
                self._file(results / "reproduce.json")
                return
            if path in ("/api/regions", "/api/regions/"):
                self._json(200, _list_regions(results))
                return
            region_payload = _region_path(path)
            if region_payload is not None:
                ident, name = region_payload
                target = results / ident / name
                self._file(target)
                return
            if serve_static and dist.is_dir():
                super().do_GET()
                return
            self._json(404, {"error": "not found"})

        def end_headers(self) -> None:
            self.send_header("Access-Control-Allow-Origin", "*")
            super().end_headers()

        def _json(self, code: int, payload: object) -> None:
            body = json.dumps(payload, ensure_ascii=False, indent=2).encode("utf-8")
            self._bytes(code, body, "application/json; charset=utf-8")

        def _file(self, path: Path) -> None:
            if not _inside(results, path) or not path.is_file():
                self._json(404, {"error": f"{path.name} is not in results/"})
                return
            self._bytes(200, path.read_bytes(), "application/json; charset=utf-8")

        def _bytes(self, code: int, body: bytes, content_type: str) -> None:
            self.send_response(code)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

    return Handler


def serve(host: str, port: int, *, serve_static: bool = True, root: Path | None = None) -> ThreadingHTTPServer:
    base = root or ROOT
    handler = make_handler(base, serve_static)
    httpd = ThreadingHTTPServer((host, port), handler)
    return httpd


def _list_regions(results: Path) -> list[dict[str, str]]:
    rows: list[dict[str, str]] = []
    if not results.is_dir():
        return rows
    for path in sorted(results.iterdir()):
        if not path.is_dir():
            continue
        kind = "assembly" if path.name == "ecoli" else "window"
        rows.append({"id": path.name, "kind": kind})
    return rows


def _region_path(path: str) -> tuple[str, str] | None:
    parts = [item for item in path.strip("/").split("/") if item]
    if len(parts) < 2 or parts[0] != "api" or parts[1] != "regions":
        return None
    if len(parts) == 2:
        return None
    ident = parts[2]
    suffix = parts[3] if len(parts) > 3 else ""
    table = ECOLI_DOCS if ident == "ecoli" else REGION_DOCS
    if suffix not in table:
        return None
    return ident, table[suffix]


def _inside(root: Path, path: Path) -> bool:
    try:
        path.resolve().relative_to(root.resolve())
        return True
    except ValueError:
        return False


def _version() -> str:
    from panloom import __version__

    return __version__
