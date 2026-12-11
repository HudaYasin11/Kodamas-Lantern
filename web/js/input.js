import {CELL, LEFT, TOP} from "./field.js";

export const TOWERS = ["glow_lantern", "frost_bell", "ember_brazier"];
const COLUMNS = 16;
const ROWS = 10;

export function bindInput(canvas, controls) {
    function tileAt(event) {
        const bounds = canvas.getBoundingClientRect();
        const x = Math.floor(((event.clientX - bounds.left) * 1600 / bounds.width - LEFT) / CELL);
        const y = Math.floor(((event.clientY - bounds.top) * 1000 / bounds.height - TOP) / CELL);
        return x >= 0 && x < COLUMNS && y >= 0 && y < ROWS ? { x, y } : null;
    }

    canvas.addEventListener("pointermove", event => controls.hover(tileAt(event)));
    canvas.addEventListener("pointerleave", () => controls.hover(null));
    canvas.addEventListener("click", event => {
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
        if (!controls.active() || event.repeat) return;
        const key = event.key.toLowerCase();
        if ((event.ctrlKey || event.metaKey) && key === "z" && !event.shiftKey) {
            event.preventDefault();
            controls.undo();
        } else if (!event.ctrlKey && !event.metaKey && !event.altKey) {
            if (key === "p") controls.pause();
            if (["1", "2", "3"].includes(key)) controls.select(TOWERS[Number(key) - 1]);
        }
    });
}

