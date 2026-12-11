"""Open the offline game in a native Windows WebView2 window."""

from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import sys
from threading import Thread

import webview


def main() -> None:
    root = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parents[1]))
    handler = partial(SimpleHTTPRequestHandler, directory=str(root))
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            url = f"http://127.0.0.1:{server.server_port}/web/"
            webview.create_window("Kodama's Lantern", url, width=1280, height=820)
            webview.start(gui="edgechromium")
        finally:
            server.shutdown()
            thread.join()


if __name__ == "__main__":
    main()
