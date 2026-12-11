// Keep display preferences independent of engine state and audio volume.
export function installSettings() {
    const hints = document.getElementById("show-hints");
    const reduced = document.getElementById("reduce-effects");
    const hint = document.getElementById("context-hint");
    const fullscreen = document.getElementById("fullscreen");
    let lastState;
    function preference(key, fallback) {
        try { return JSON.parse(localStorage.getItem("kodama." + key)) ?? fallback; }
        catch { return fallback; }
    }
    hints.checked = preference("hints", true);
    reduced.checked = preference("reduced", matchMedia("(prefers-reduced-motion: reduce)").matches);
    function update(state) {
        lastState = state;
        const visible = hints.checked && state?.level.id === 1;
        const message = !visible ? "" : state.phase === "COMBAT" ? "Press X to see which spirit each lantern targets."
            : state.phase === "WAVE_CLEAR" ? "Spend essence on the skill tree before the next wave."
            : state.phase !== "PLANNING" ? "" : state.undo_depth ? "Try Ctrl+Z to refund the last lantern." : "Hover over the golden road to preview a detour.";
        if (hint.textContent !== message) hint.textContent = message;
        hint.hidden = !message;
    }
    for (const [key,input] of [["hints", hints], ["reduced", reduced]]) {
        input.addEventListener("change", () => {
            try { localStorage.setItem("kodama." + key, JSON.stringify(input.checked)); } catch {}
            update(lastState);
        });
    }
    fullscreen.hidden = !document.fullscreenEnabled;
    fullscreen.onclick = async () => {
        try {
            if (document.fullscreenElement) await document.exitFullscreen();
            else await document.documentElement.requestFullscreen();
        } catch { fullscreen.textContent = "Fullscreen unavailable"; }
    };
    document.addEventListener("fullscreenchange", () => {
        fullscreen.textContent = document.fullscreenElement ? "Exit fullscreen" : "Fullscreen";
    });
    return {update, get reduced() { return reduced.checked; }};
}
