/* Both transports expose the same asynchronous Python command contract. */
const apiMode = new URLSearchParams(location.search).get("backend") === "api";
let request;
let initialization;

function workerTransport() {
    const worker = new Worker(new URL("./worker.js", import.meta.url));
    const pending = new Map();
    let nextId = 0;
    let failure;
    worker.onmessage = ({ data: { id, value, error } }) => {
        const call = pending.get(id);
        if (!call) return;
        pending.delete(id);
        if (error !== undefined) call.reject(new Error(error));
        else call.resolve(value);
    };
    worker.onerror = event => {
        failure = new Error(event.message || "Python worker stopped.");
        for (const call of pending.values()) call.reject(failure);
        pending.clear();
        worker.terminate();
    };
    return (command, args = []) => {
        if (failure) return Promise.reject(failure);
        return new Promise((resolve, reject) => {
            const id = ++nextId;
            pending.set(id, { resolve, reject });
            worker.postMessage({ id, command, args });
        });
    };
}

async function post(url, data) {
    const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: data === undefined ? undefined : JSON.stringify(data),
    });
    const reply = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw new Error(typeof reply.detail === "string" ? reply.detail : `HTTP ${response.status}`);
    }
    return reply;
}

export function init() {
    initialization ??= (async () => {
        if (apiMode) {
            const { id } = await post("/api/session");
            request = async (command, args) =>
                (await post(`/api/session/${id}`, { command, args })).value;
        } else {
            request = workerTransport();
            await request("init");
        }
    })();
    return initialization;
}

async function call(command, ...args) {
    await init();
    return request(command, args);
}

export const newGame = (levelId, lives = null) =>
    lives === null ? call("newGame", levelId) : call("newGame", levelId, lives);
export const setDuelFinale = enabled => call("setDuelFinale", enabled);
export const startDuel = () => call("startDuel");
export const duelInput = (mx, my, ax, ay, shoot) => call("duelInput", mx, my, ax, ay, shoot);
export const placeTower = (x, y, type) => call("placeTower", x, y, type);
export const undo = () => call("undo");
export const startWave = () => call("startWave");
export const buySkill = id => call("buySkill", id);
export const previewPlace = (x, y) => call("previewPlace", x, y);
export const tick = dtMs => call("tick", dtMs);
export const getSnapshot = () => call("getSnapshot");
export const getEvents = () => call("getEvents");


export const xraySnapshot = (tile, cursor, revision) => call("xraySnapshot", tile, cursor, revision);

export const combatFrame = (dt, revision) => call("combatFrame", dt, revision);
export const nextOperation = () => call("nextOperation");
