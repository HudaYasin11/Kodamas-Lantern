const elements = Object.fromEntries(
    ["level-name", "essence", "lives", "wave", "phase", "undo",
        "pause", "start-wave", "game-overlay", "game-status"]
        .map(id => [id, document.getElementById(id)]),
);
const towerButtons = [...document.querySelectorAll("[data-tower]")];

export function selectTower(type) {
    for (const button of towerButtons) {
        button.setAttribute("aria-pressed", String(button.dataset.tower === type));
    }
}

export function showStatus(message) {
    elements["game-status"].textContent = message;
}

export function showEvents(events) {
    for (const event of events) {
        if (event.type === "invalid_placement") showStatus(event.reason);
        if (event.type === "tower_placed") showStatus("");
        if (event.type === "wave_started") showStatus(`Wave ${event.wave} started.`);
        if (event.type === "wave_cleared") showStatus(`Wave ${event.wave} cleared.`);
        if (event.type === "enemy_leaked") showStatus("A blight spirit reached the shrine.");
    }
}

let lastHudKey="";
export function updateHud(snapshot, paused, busy) {
    const { essence, lives, wave, phase, level, undo_depth: undoDepth } = snapshot;
    const key=[level.id,essence,lives,wave.current,phase,undoDepth,paused,busy,snapshot.score].join("|");
    if(key===lastHudKey)return;
    lastHudKey=key;
    const ended = phase === "VICTORY" || phase === "DEFEAT";
    elements["level-name"].textContent = level.name;
    elements.essence.textContent = essence;
    elements.lives.textContent = lives;
    elements.wave.textContent = `${wave.current} / ${wave.total}`;
    elements.phase.textContent = paused ? "Paused" : phase.replaceAll("_", " ").toLowerCase()
        .replace(/\b\w/g, letter => letter.toUpperCase());
    elements.undo.disabled = busy || paused || !undoDepth || ended;
    elements.pause.disabled = ended;
    elements.pause.textContent = paused ? "Resume" : "Pause";
    elements.pause.setAttribute("aria-pressed", String(paused));
    elements["start-wave"].disabled = busy || paused ||
        !["PLANNING", "WAVE_CLEAR"].includes(phase);
    elements["game-overlay"].hidden = !ended && !paused;
    elements["game-overlay"].textContent = ended
        ? `${phase === "VICTORY" ? "Victory" : "Defeat"} · ${snapshot.score}`
        : "Paused";
}

