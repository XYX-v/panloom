"""Serve the figure page and the same read-only JSON as GitHub Pages.

Product contract: files under web/public/api/ at /api/*.
Legacy aliases under /api/regions/{id}/... still read results/.
"""

from __future__ import annotations

import json
import mimetypes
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
    public_api = root / "web" / "public" / "api"
    results = root / "results"
    docs_openapi = root / "docs" / "openapi.yaml"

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
            if path in ("/openapi.yaml",):
                openapi = public_api / "openapi.yaml"
                target = openapi if openapi.is_file() else docs_openapi
                if not target.is_file():
                    self._json(404, {"error": "openapi.yaml is missing"})
                    return
                self._bytes(200, target.read_bytes(), "application/yaml")
                return
            static = _public_api_file(public_api, path)
            if static is not None:
                self._bytes(200, static.read_bytes(), _mime(static))
                return
            if path in ("/api/feasibility", "/api/models/feasibility"):
                self._results_file(results, results / "ml_feasibility.json")
                return
            if path in ("/api/reproduce",):
                self._results_file(results, results / "reproduce.json")
                return
            if path in ("/api/regions", "/api/regions/"):
                self._json(200, _list_regions(results))
                return
            region_payload = _region_path(path)
            if region_payload is not None:
                ident, name = region_payload
                self._results_file(results, results / ident / name)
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

        def _results_file(self, results_root: Path, path: Path) -> None:
            if not _inside(results_root, path) or not path.is_file():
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


def _public_api_file(api_root: Path, path: str) -> Path | None:
    if not path.startswith("/api/"):
        return None
    rel = path[len("/api/") :]
    if not rel or rel.endswith("/"):
        return None
    candidate = (api_root / rel).resolve()
    if not api_root.is_dir() or not _inside(api_root, candidate) or not candidate.is_file():
        return None
    return candidate


def _mime(path: Path) -> str:
    if path.suffix == ".json":
        return "application/json; charset=utf-8"
    if path.suffix in {".yaml", ".yml"}:
        return "application/yaml"
    guessed, _ = mimetypes.guess_type(path.name)
    return guessed or "application/octet-stream"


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
