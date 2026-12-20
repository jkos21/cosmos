#!/usr/bin/env python3
"""Worktree-aware zero-dependency HTTP dev server for space-demo."""

from __future__ import annotations

import argparse
import errno
import functools
import http.server
import os
import signal
import subprocess
import sys

ROOT_START_PORT = 8123
WORKTREE_START_PORT = 8124
MAX_AUTO_PORT = 8199


class SpaceDemoHTTPServer(http.server.ThreadingHTTPServer):
    allow_reuse_address = False


class NoCacheRequestHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store, max-age=0")
        self.send_header("Pragma", "no-cache")
        super().end_headers()


def detect_git_branch(serve_dir: str) -> str:
    try:
        result = subprocess.run(
            ["git", "-C", serve_dir, "rev-parse", "--abbrev-ref", "HEAD"],
            capture_output=True,
            text=True,
        )
        if result.returncode == 0:
            branch = result.stdout.strip()
            if branch:
                return branch
    except OSError:
        pass
    return "unknown"


def create_server(
    bind_host: str,
    explicit_port: int | None,
    serve_dir: str,
    is_linked_worktree: bool,
) -> SpaceDemoHTTPServer:
    handler_class = functools.partial(NoCacheRequestHandler, directory=serve_dir)

    if explicit_port is not None:
        try:
            return SpaceDemoHTTPServer((bind_host, explicit_port), handler_class)
        except OSError as exc:
            print(
                f"[space-demo] Failed to bind {bind_host}:{explicit_port}: {exc}",
                file=sys.stderr,
            )
            sys.exit(1)

    start_port = WORKTREE_START_PORT if is_linked_worktree else ROOT_START_PORT
    for port in range(start_port, MAX_AUTO_PORT + 1):
        try:
            server = SpaceDemoHTTPServer((bind_host, port), handler_class)
            if not is_linked_worktree and port != ROOT_START_PORT:
                print(
                    f"[space-demo] Port {ROOT_START_PORT} busy; falling back to {port}",
                    file=sys.stderr,
                    flush=True,
                )
            return server
        except OSError as exc:
            if exc.errno == errno.EADDRINUSE:
                continue
            print(
                f"[space-demo] Failed to bind {bind_host}:{port}: {exc}",
                file=sys.stderr,
            )
            sys.exit(1)

    print(
        f"[space-demo] No free port found in range {start_port}-{MAX_AUTO_PORT} on {bind_host}",
        file=sys.stderr,
    )
    sys.exit(1)


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Worktree-aware zero-dependency HTTP dev server for space-demo."
    )
    parser.add_argument(
        "port",
        nargs="?",
        type=int,
        default=None,
        help="Explicit port to bind (overrides PORT env var and auto selection).",
    )
    parser.add_argument(
        "--bind",
        default=os.environ.get("HOST", "127.0.0.1"),
        help="Address to bind (default: HOST env var or 127.0.0.1).",
    )
    parser.add_argument(
        "--dir",
        "-d",
        dest="serve_dir",
        default=os.getcwd(),
        help="Directory to serve (default: current working directory).",
    )
    return parser.parse_args(argv)


def _handle_sigterm(signum, frame):
    raise KeyboardInterrupt


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)

    explicit_port = args.port
    if explicit_port is None:
        env_port = os.environ.get("PORT")
        if env_port is not None and env_port != "":
            try:
                explicit_port = int(env_port)
            except ValueError:
                print(
                    f"[space-demo] Invalid PORT environment variable: {env_port!r}",
                    file=sys.stderr,
                )
                return 1

    if explicit_port is not None and not (0 <= explicit_port <= 65535):
        print(
            f"[space-demo] Port out of range (0-65535): {explicit_port}",
            file=sys.stderr,
        )
        return 1

    serve_dir = os.path.abspath(args.serve_dir)
    if not os.path.isdir(serve_dir):
        print(
            f"[space-demo] Directory does not exist or is not a directory: {serve_dir}",
            file=sys.stderr,
        )
        return 1

    is_linked_worktree = os.path.isfile(os.path.join(serve_dir, ".git"))
    worktree_label = os.path.basename(serve_dir) if is_linked_worktree else "root"
    branch = detect_git_branch(serve_dir)

    server = create_server(args.bind, explicit_port, serve_dir, is_linked_worktree)
    bound_host, bound_port = server.server_address[:2]

    signal.signal(signal.SIGTERM, _handle_sigterm)

    print(
        f"[space-demo] branch={branch} worktree={worktree_label} dir={serve_dir}",
        flush=True,
    )
    print(
        f"[space-demo] Serving http://{bound_host}:{bound_port}/ (Cache-Control: no-store)",
        flush=True,
    )

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()

    return 0


if __name__ == "__main__":
    sys.exit(main())
