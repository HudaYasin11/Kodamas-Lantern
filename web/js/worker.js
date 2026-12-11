/* Classic worker so the local Pyodide loader can use importScripts. */
let python;

async function checkedFetch(url) {
    const response = await fetch(url, { cache: "no-cache" });
    if (!response.ok) throw new Error(`Could not load ${url} (HTTP ${response.status}).`);
    return response;
}

async function boot() {
    const folder = new URL("../vendor/pyodide/", self.location.href);
    await checkedFetch(new URL("pyodide.js", folder));
    importScripts(new URL("pyodide.js", folder).href);
    python = await loadPyodide({ indexURL: folder.href });
    const manifestURL = new URL("../python-manifest.json", self.location.href);
    const sources = await (await checkedFetch(manifestURL)).json();
    const contents = await Promise.all(sources.map(async path => {
        const url = new URL(`../${path}`, manifestURL);
        return [path, new Uint8Array(await (await checkedFetch(url)).arrayBuffer())];
    }));
    for (const [path, bytes] of contents) {
        const filename = `/game/${path}`;
        python.FS.mkdirTree(filename.slice(0, filename.lastIndexOf("/")));
        python.FS.writeFile(filename, bytes);
    }
    python.runPython(`
import json
import sys
sys.path.insert(0, "/game")
from engine.browser_api import BrowserRuntime
runtime = BrowserRuntime()

def dispatch(raw):
    command, args = json.loads(raw)
    try:
        return json.dumps({"value": runtime.call(command, args)}, allow_nan=False)
    except Exception as error:
        return json.dumps({"error": str(error)})
`);
}

self.onmessage = async ({ data: { id, command, args } }) => {
    try {
        if (command === "init") {
            await boot();
            self.postMessage({ id, value: null });
            return;
        }
        python.globals.set("bridge_request", JSON.stringify([command, args]));
        const reply = JSON.parse(python.runPython("dispatch(bridge_request)"));
        self.postMessage({ id, ...reply });
    } catch (error) {
        self.postMessage({ id, error: error.message });
    }
};

