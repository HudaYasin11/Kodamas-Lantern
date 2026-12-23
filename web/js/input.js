import {
    CAMERA, CAMERA_VIEWS, LOGICAL_H, LOGICAL_W,
    clientToLogical, resetCamera, screenToCell, screenToTileFloat, setCameraTarget, viewportFit,
} from "./field.js?v=3d22";

export const TOWERS = ["glow_lantern", "frost_bell", "ember_brazier"];

export function bindInput(canvas, controls) {
    const keys = new Set();
    const camZoomEl = document.getElementById("cam-zoom");
    const camButtons = [...document.querySelectorAll("[data-cam]")];
    let pointerDown = false;
    let draggingCam = false;
    let dragLastX = 0;
    let dragLastY = 0;
    let presetLocked = false;
    let aimTile = { x: 12, y: 5 };

    function syncCameraUi(activeView = "") {
        if (camZoomEl) camZoomEl.textContent = `${CAMERA.targetZoom.toFixed(1)}×`;
        for (const btn of camButtons) {
            const pressed = activeView ? btn.dataset.cam === activeView : (btn.dataset.cam === "overview" && CAMERA.targetZoom <= 1.02);
            btn.setAttribute("aria-pressed", String(pressed));
        }
    }

    function applyZoom(nextZoom, anchorClientX, anchorClientY) {
        presetLocked = false;
        const clampedZoom = Math.max(1, Math.min(2.6, nextZoom));
        if (clampedZoom <= 1.01) {
            setCameraTarget(1, LOGICAL_W * 0.5, LOGICAL_H * 0.5);
            syncCameraUi("overview");
            return;
        }
        const rect = canvas.getBoundingClientRect();
        const { scale, offsetX, offsetY } = viewportFit(rect.width, rect.height);
        if (scale > 0 && Number.isFinite(anchorClientX) && Number.isFinite(anchorClientY)) {
            const lx0 = (anchorClientX - rect.left - offsetX) / scale;
            const ly0 = (anchorClientY - rect.top - offsetY) / scale;
            const focusX = CAMERA.targetCx + (lx0 - LOGICAL_W * 0.5) / CAMERA.targetZoom;
            const focusY = CAMERA.targetCy + (ly0 - LOGICAL_H * 0.5) / CAMERA.targetZoom;
            const nextCx = focusX - (lx0 - LOGICAL_W * 0.5) / clampedZoom;
            const nextCy = focusY - (ly0 - LOGICAL_H * 0.5) / clampedZoom;
            setCameraTarget(clampedZoom, nextCx, nextCy);
        } else {
            setCameraTarget(clampedZoom, CAMERA.targetCx, CAMERA.targetCy);
        }
        syncCameraUi();
    }

    for (const btn of camButtons) {
        btn.addEventListener("pointerdown", e => e.stopPropagation());
        btn.addEventListener("click", e => {
            e.stopPropagation();
            const isAlreadyActive = btn.getAttribute("aria-pressed") === "true" && btn.dataset.cam !== "overview";
            const targetKey = isAlreadyActive ? "overview" : btn.dataset.cam;
            const view = CAMERA_VIEWS[targetKey];
            if (!view) return;
            presetLocked = targetKey !== "overview";
            setCameraTarget(view.zoom, view.cx, view.cy);
            syncCameraUi(targetKey);
        });
    }
    const camIn = document.getElementById("cam-in");
    const camOut = document.getElementById("cam-out");
    camIn?.addEventListener("pointerdown", e => e.stopPropagation());
    camOut?.addEventListener("pointerdown", e => e.stopPropagation());
    camIn?.addEventListener("click", e => { e.stopPropagation(); applyZoom(CAMERA.targetZoom * 1.25); });
    camOut?.addEventListener("click", e => { e.stopPropagation(); applyZoom(CAMERA.targetZoom / 1.25); });

    function emitDuel() {
        if (!controls.duel) return;
        const up = keys.has("w") || keys.has("arrowup") ? 1 : 0;
        const down = keys.has("s") || keys.has("arrowdown") ? 1 : 0;
        const left = keys.has("a") || keys.has("arrowleft") ? 1 : 0;
        const right = keys.has("d") || keys.has("arrowright") ? 1 : 0;
        const sr = right - left;
        const sd = down - up;
        const mx = sr + sd;
        const my = sd - sr;
        const shoot = pointerDown || keys.has(" ");
        controls.duel({ mx, my, ax: aimTile.x, ay: aimTile.y, shoot });
    }

    function tileAt(event) {
        const pt = clientToLogical(canvas, event.clientX, event.clientY);
        return screenToCell(pt.x, pt.y);
    }

    canvas.addEventListener("contextmenu", e => e.preventDefault());
    canvas.addEventListener("wheel", event => {
        if (!controls.active()) return;
        event.preventDefault();
        const factor = event.deltaY < 0 ? 1.18 : 1 / 1.18;
        applyZoom(CAMERA.targetZoom * factor, event.clientX, event.clientY);
    }, { passive: false });

    function updateAim(event) {
        const pt = clientToLogical(canvas, event.clientX, event.clientY);
        const fallback = screenToTileFloat(pt.x, pt.y);
        aimTile = controls.isDuel?.() && controls.resolveDuelAim
            ? controls.resolveDuelAim(pt, fallback)
            : fallback;
        return pt;
    }

    canvas.addEventListener("pointermove", event => {
        if (draggingCam) {
            const rect = canvas.getBoundingClientRect();
            const { scale } = viewportFit(rect.width, rect.height);
            if (scale > 0) {
                const dx = (event.clientX - dragLastX) / (scale * CAMERA.zoom);
                const dy = (event.clientY - dragLastY) / (scale * CAMERA.zoom);
                setCameraTarget(CAMERA.targetZoom, CAMERA.targetCx - dx, CAMERA.targetCy - dy);
            }
            dragLastX = event.clientX;
            dragLastY = event.clientY;
            return;
        }
        if (CAMERA.targetZoom > 1.02 && !presetLocked) {
            const rect = canvas.getBoundingClientRect();
            const nx = Math.max(-1, Math.min(1, ((event.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1));
            const ny = Math.max(-1, Math.min(1, ((event.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1));
            const hw = (LOGICAL_W * 0.5) / CAMERA.targetZoom;
            const hh = (LOGICAL_H * 0.5) / CAMERA.targetZoom;
            setCameraTarget(
                CAMERA.targetZoom,
                LOGICAL_W * 0.5 + nx * (LOGICAL_W * 0.5 - hw),
                LOGICAL_H * 0.5 + ny * (LOGICAL_H * 0.5 - hh),
            );
        }
        const pt = updateAim(event);
        if (controls.isDuel?.()) {
            controls.hover(null);
            emitDuel();
        } else {
            controls.hover(screenToCell(pt.x, pt.y));
        }
    });
    canvas.addEventListener("pointerleave", () => {
        pointerDown = false;
        draggingCam = false;
        controls.hover(null);
        if (controls.isDuel?.()) emitDuel();
    });
    canvas.addEventListener("pointerdown", event => {
        if (event.button === 2 || event.button === 1 || (event.button === 0 && event.shiftKey)) {
            draggingCam = true;
            presetLocked = true;
            dragLastX = event.clientX;
            dragLastY = event.clientY;
            return;
        }
        if (!controls.isDuel?.() || event.button !== 0) return;
        updateAim(event);
        pointerDown = true;
        emitDuel();
    });
    window.addEventListener("pointerup", () => {
        draggingCam = false;
        if (!pointerDown) return;
        pointerDown = false;
        if (controls.isDuel?.()) emitDuel();
    });
    canvas.addEventListener("click", event => {
        if (controls.isDuel?.() || event.shiftKey) return;
        const tile = tileAt(event);
        if (tile) controls.place(tile);
    });
    document.getElementById("undo").onclick = controls.undo;
    document.getElementById("start-wave").onclick = controls.start;
    document.getElementById("pause").onclick = controls.pause;
    for (const button of document.querySelectorAll("[data-tower]")) {
        button.onclick = () => controls.select(button.dataset.tower);
    }
    window.addEventListener("keydown", event => {
        if (!controls.active()) return;
        const key = event.key.toLowerCase();
        if (event.ctrlKey || event.metaKey) {
            if (key === "=" || key === "+" || key === "add") {
                event.preventDefault();
                applyZoom(CAMERA.targetZoom * 1.25);
                return;
            }
            if (key === "-" || key === "subtract") {
                event.preventDefault();
                applyZoom(CAMERA.targetZoom / 1.25);
                return;
            }
            if (key === "0") {
                event.preventDefault();
                presetLocked = false;
                resetCamera();
                syncCameraUi("overview");
                return;
            }
        }
        if (controls.isDuel?.() && ["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key)) {
            event.preventDefault();
            keys.add(key);
            emitDuel();
            return;
        }
        if (event.repeat) return;
        if ((event.ctrlKey || event.metaKey) && key === "z" && !event.shiftKey) {
            event.preventDefault();
            controls.undo();
        } else if (!event.ctrlKey && !event.metaKey && !event.altKey) {
            if (key === "p") controls.pause();
            if (key === "d" && !controls.isDuel?.()) controls.debugGrid?.();
            if (["1", "2", "3"].includes(key) && !controls.isDuel?.()) controls.select(TOWERS[Number(key) - 1]);
            if (key === "=" || key === "+") applyZoom(CAMERA.targetZoom * 1.25);
            if (key === "-") applyZoom(CAMERA.targetZoom / 1.25);
            if (key === "0") { presetLocked = false; resetCamera(); syncCameraUi("overview"); }
        }
    });
    window.addEventListener("keyup", event => {
        const key = event.key.toLowerCase();
        if (keys.delete(key) && controls.isDuel?.()) emitDuel();
    });
    window.addEventListener("blur", () => {
        keys.clear();
        pointerDown = false;
        draggingCam = false;
        if (controls.isDuel?.()) emitDuel();
    });

    return { syncCameraUi };
}
