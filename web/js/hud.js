const elements = Object.fromEntries(
    ["level-name", "essence", "lives", "wave", "phase", "undo",
        "pause", "start-wave", "game-overlay", "game-status",
        "beast-hud", "beast-name", "beast-hp-text", "beast-hp-fill",
        "kael-duel-bar", "kael-hp-fill", "kael-hp-text"]
        .map(id => [id, document.getElementById(id)]),
);
const towerButtons = [...document.querySelectorAll("[data-tower]")];
const towersRow = document.querySelector(".towers");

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
        if (event.type === "boss_warning") showStatus("The Elder Blight Golem approaches!");
        if (event.type === "boss_enraged") showStatus("The Blight Golem is ENRAGED!");
        if (event.type === "enemy_leaked") showStatus("Hit! Guard Kael & the Shrine.");
    }
}

function updateBeastHud(snapshot) {
    const beasts = (snapshot.enemies || []).filter(
        e => e.type === "blight_golem" || e.role === "boss" || e.role === "mini",
    );
    const beast = beasts.find(e => e.role === "boss")
        || beasts.find(e => e.role === "mini")
        || beasts[0]
        || null;
    const duel = snapshot.duel;
    if (!beast && !duel?.active) {
        elements["beast-hud"].hidden = true;
        return;
    }
    elements["beast-hud"].hidden = false;
    if (beast) {
        const label = beast.role === "boss"
            ? (beast.enraged ? "Elder Blight Golem · ENRAGED!" : "Elder Blight Golem · BOSS")
            : beast.role === "mini"
                ? "Mini Blight Golem"
                : "Blight Golem";
        const curHp = Math.max(0, Math.ceil(beast.hp));
        const maxHp = Math.max(1, Math.round(beast.max_hp));
        const pct = Math.max(0, Math.min(100, (beast.hp / maxHp) * 100));
        elements["beast-name"].textContent = label;
        elements["beast-hp-text"].textContent = `${curHp.toLocaleString()} / ${maxHp.toLocaleString()} HP`;
        elements["beast-hp-fill"].style.width = pct.toFixed(1) + "%";
        elements["beast-hud"].classList.toggle("enraged", Boolean(beast.enraged));
    } else {
        elements["beast-name"].textContent = "Elder Blight Golem · Defeated";
        elements["beast-hp-text"].textContent = "0 HP";
        elements["beast-hp-fill"].style.width = "0%";
        elements["beast-hud"].classList.remove("enraged");
    }
    if (duel?.active && duel.kael) {
        elements["kael-duel-bar"].hidden = false;
        const khp = Math.max(0, Math.ceil(duel.kael.hp));
        const kmax = Math.max(1, Math.round(duel.kael.max_hp));
        elements["kael-hp-fill"].style.width = Math.max(0, Math.min(100, (duel.kael.hp / kmax) * 100)).toFixed(1) + "%";
        elements["kael-hp-text"].textContent = `${khp} / ${kmax} HP`;
    } else {
        elements["kael-duel-bar"].hidden = true;
    }
}

let lastHudKey="";
export function updateHud(snapshot, paused, busy) {
    updateBeastHud(snapshot);
    const { essence, lives, wave, phase, level, undo_depth: undoDepth, duel } = snapshot;
    const isDuel = Boolean(duel?.active);
    const beastSig = (snapshot.enemies || [])
        .filter(e => e.type === "blight_golem" || e.role === "boss" || e.role === "mini")
        .map(e => `${e.id}:${Math.ceil(e.hp)}:${e.enraged ? 1 : 0}`)
        .join(",");
    const kaelSig = isDuel ? `${Math.ceil(duel.kael.hp)}` : "";
    const key=[level.id,essence,lives,wave.current,phase,undoDepth,paused,busy,snapshot.score,beastSig,kaelSig,isDuel].join("|");
    if(key===lastHudKey)return;
    lastHudKey=key;
    const ended = phase === "VICTORY" || phase === "DEFEAT";
    elements["level-name"].textContent = isDuel ? `${level.name} · Boss Duel` : level.name;
    elements.essence.textContent = essence;
    elements.lives.textContent = lives;
    elements.wave.textContent = isDuel ? "BOSS 1v1" : `${wave.current} / ${wave.total}`;
    elements.phase.textContent = paused ? "Paused" : phase.replaceAll("_", " ").toLowerCase()
        .replace(/\b\w/g, letter => letter.toUpperCase());
    if (towersRow) towersRow.hidden = isDuel;
    elements.undo.hidden = isDuel;
    elements["start-wave"].hidden = isDuel;
    elements.undo.disabled = isDuel || busy || paused || !undoDepth || ended;
    elements.pause.disabled = ended;
    elements.pause.textContent = paused ? "Resume" : "Pause";
    elements.pause.setAttribute("aria-pressed", String(paused));
    elements["start-wave"].disabled = isDuel || busy || paused ||
        !["PLANNING", "WAVE_CLEAR"].includes(phase);
    elements["game-overlay"].hidden = !ended && !paused;
    elements["game-overlay"].textContent = ended
        ? `${phase === "VICTORY" ? "Victory" : "Defeat"} · ${snapshot.score}`
        : "Paused";
}

