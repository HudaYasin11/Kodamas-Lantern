"""Bind the game server before opening its URL in the default browser."""

from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import webbrowser


class NoStaleCodeHandler(SimpleHTTPRequestHandler):
    """Force browser revalidation on code/manifest assets so edits load immediately."""

    def end_headers(self) -> None:
        if self.path.split("?", 1)[0].endswith((".js", ".css", ".html", ".json", "/")):
            self.send_header("Cache-Control", "no-store, no-cache, must-revalidate")
        super().end_headers()


def main() -> None:
    root = Path(__file__).resolve().parents[1]
    handler = partial(NoStaleCodeHandler, directory=str(root))
    try:
        server = ThreadingHTTPServer(("127.0.0.1", 8000), handler)
    except OSError:
        server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    with server:
        url = f"http://127.0.0.1:{server.server_port}/web/?v=3d22"
        print(f"Open {url}  (Ctrl+C to stop)", flush=True)
        webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
