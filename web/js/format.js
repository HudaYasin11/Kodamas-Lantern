import { loadAssets, halo } from "./assets.js?v=3d22";
import {
    COLS, LEVEL_LANDMARKS, LOGICAL_H, LOGICAL_W, ROWS, SHRINE2_PLACEMENT,
    TILE_H, TILE_W, WALL_ANCHOR_X, WALL_ANCHOR_Y,
    WALL_SPRITE_H, WALL_SPRITE_W, clientToLogical, viewportFit,
    worldX as X, worldY as Y,
} from "./field.js?v=3d22";

const STORAGE_KEY = "kodama.format.layout.v4";
const byId = id => document.getElementById(id);
const canvas = byId("stage");
const ctx = canvas.getContext("2d");

function defaultConfig() {
    return structuredClone(LEVEL_LANDMARKS);
}

let config = (() => {
    try {
        const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
        if (saved && saved[1] && saved[2] && saved[3]) return saved;
    } catch { /* ignore */ }
    return defaultConfig();
})();

let currentRound = 1;
let activeTarget = "gate";
let showGrid = false;
let showRim = true;
let drag = null;

function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(config)); } catch { /* ignore */ }
    byId("json-out").value = JSON.stringify(config, null, 2);
}

function spriteDimensions(art, item, isGate) {
    if (isGate) {
        const img = art.get("gate");
        const w = item.size;
        const h = Math.round(w * img.height / Math.max(1, img.width));
        return { img, w, h };
    }
    if (item.sprite === "none") return { img: null, w: 0, h: 0 };
    const img = art.get(item.sprite);
    const h = item.size;
    const w = Math.round(h * img.width / Math.max(1, img.height));
    return { img, w, h };
}

function syncControls() {
    const item = config[currentRound][activeTarget];
    const isGate = activeTarget === "gate";
    byId("gate-opts").hidden = !isGate;
    byId("shrine-opts").hidden = isGate;
    byId("item-flip").checked = Boolean(item.flip);
    byId("item-behind").checked = Boolean(item.behindRim);
    if (isGate) {
        byId("item-enabled").checked = item.enabled;
    } else {
        byId("shrine-sprite").value = item.sprite;
    }
    byId("ctrl-x").value = item.x;
    byId("out-x").textContent = item.x;
    byId("ctrl-y").value = item.y;
    byId("out-y").textContent = item.y;
    byId("ctrl-scale").value = item.size;
    byId("out-scale").textContent = item.size + "px";
    save();
}

async function boot() {
    const [art, maps] = await Promise.all([
        loadAssets(() => {}),
        fetch("./assets/maps/maps.json?v=3d8", { cache: "no-cache" }).then(r => r.json()),
    ]);
    const popGlow = halo("#ffd97a");
    const bloom = art.get("glow");

    function drawItem(item, isGate, selected, clock) {
        const { img, w, h } = spriteDimensions(art, item, isGate);
        if (!img || (isGate && !item.enabled)) return;
        ctx.save();
        if (item.flip) {
            ctx.translate(item.x + w / 2, item.y);
            ctx.scale(-1, 1);
            ctx.drawImage(img, -w / 2, 0, w, h);
        } else {
            ctx.drawImage(img, item.x, item.y, w, h);
        }
        if (!isGate && item.sprite === "shrine2") {
            const bx = item.x + w * (item.flip ? 1 - SHRINE2_PLACEMENT.ballNormX : SHRINE2_PLACEMENT.ballNormX);
            const by = item.y + h * SHRINE2_PLACEMENT.ballNormY;
            const pulse = Math.sin(clock * 3.1);
            const outerR = (54 + pulse * 12) * (h / 260);
            const innerR = (18 + Math.sin(clock * 4.7) * 4) * (h / 260);
            ctx.globalCompositeOperation = "lighter";
            ctx.globalAlpha = 0.58 + pulse * 0.22;
            ctx.drawImage(popGlow, bx - outerR, by - outerR, outerR * 2, outerR * 2);
            ctx.globalAlpha = 0.9;
            ctx.drawImage(bloom, bx - innerR, by - innerR, innerR * 2, innerR * 2);
        }
        ctx.restore();
        if (selected) {
            ctx.save();
            ctx.strokeStyle = "#ffe27a";
            ctx.lineWidth = 2.5;
            ctx.setLineDash([8, 6]);
            ctx.strokeRect(item.x, item.y, w, h);
            ctx.restore();
        }
    }

    function render(now) {
        const clock = now / 1000;
        const roundData = maps["round" + currentRound];
        const cfg = config[currentRound];
        const { scale, offsetX, offsetY } = viewportFit(canvas.width, canvas.height);

        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = "#0a1512";
        ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
        ctx.save();
        ctx.setTransform(scale, 0, 0, scale, offsetX, offsetY);

        ctx.drawImage(art.get("level" + currentRound), 0, 0, LOGICAL_W, LOGICAL_H);

        // Draw golden A* path
        ctx.save();
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.shadowColor = "#ffd468";
        ctx.shadowBlur = 14;
        ctx.strokeStyle = "rgba(255, 224, 140, 0.7)";
        ctx.lineWidth = 4;
        ctx.beginPath();
        roundData.a_star_path.forEach(([c, r], idx) => {
            if (idx) ctx.lineTo(X(c, r), Y(c, r));
            else ctx.moveTo(X(c, r), Y(c, r));
        });
        ctx.stroke();
        ctx.restore();

        // Draw gate behind rim if behindRim
        if (cfg.gate.behindRim !== false) drawItem(cfg.gate, true, activeTarget === "gate", clock);

        // Draw walls depth-sorted
        const walls = [...roundData.walls].sort((a, b) => (a.col + a.row) - (b.col + b.row));
        for (const w of walls) {
            ctx.drawImage(
                art.get("wall:" + w.sprite),
                X(w.col, w.row) - WALL_ANCHOR_X,
                Y(w.col, w.row) - WALL_ANCHOR_Y,
                WALL_SPRITE_W,
                WALL_SPRITE_H,
            );
        }

        if (cfg.shrine.behindRim) drawItem(cfg.shrine, false, activeTarget === "shrine", clock);
        if (showRim) ctx.drawImage(art.get("front_rim" + currentRound), 0, 0, LOGICAL_W, LOGICAL_H);
        if (cfg.gate.behindRim === false) drawItem(cfg.gate, true, activeTarget === "gate", clock);
        if (!cfg.shrine.behindRim) drawItem(cfg.shrine, false, activeTarget === "shrine", clock);

        if (showGrid) {
            ctx.save();
            ctx.font = "600 10px monospace";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
                const cx = X(c, r), cy = Y(c, r);
                ctx.beginPath();
                ctx.moveTo(cx, cy - TILE_H / 2);
                ctx.lineTo(cx + TILE_W / 2, cy);
                ctx.lineTo(cx, cy + TILE_H / 2);
                ctx.lineTo(cx - TILE_W / 2, cy);
                ctx.closePath();
                ctx.strokeStyle = "#ffffff88";
                ctx.stroke();
                ctx.fillStyle = "#ffe58c";
                ctx.fillText(`${c},${r}`, cx, cy);
            }
            ctx.restore();
        }

        ctx.restore();
        requestAnimationFrame(render);
    }

    function hitTest(lx, ly, target) {
        const item = config[currentRound][target];
        const isGate = target === "gate";
        const { img, w, h } = spriteDimensions(art, item, isGate);
        if (!img || (isGate && !item.enabled)) return false;
        return lx >= item.x && lx <= item.x + w && ly >= item.y && ly <= item.y + h;
    }

    canvas.addEventListener("pointerdown", e => {
        const pt = clientToLogical(canvas, e.clientX, e.clientY);
        const order = activeTarget === "gate" ? ["gate", "shrine"] : ["shrine", "gate"];
        for (const t of order) {
            if (hitTest(pt.x, pt.y, t)) {
                activeTarget = t;
                for (const b of document.querySelectorAll("[data-target]")) {
                    b.classList.toggle("active", b.dataset.target === t);
                }
                syncControls();
                const item = config[currentRound][t];
                drag = { target: t, startX: pt.x, startY: pt.y, origX: item.x, origY: item.y };
                canvas.classList.add("dragging");
                canvas.setPointerCapture(e.pointerId);
                return;
            }
        }
    });

    canvas.addEventListener("pointermove", e => {
        if (!drag) return;
        const pt = clientToLogical(canvas, e.clientX, e.clientY);
        const item = config[currentRound][drag.target];
        item.x = Math.round(drag.origX + (pt.x - drag.startX));
        item.y = Math.round(drag.origY + (pt.y - drag.startY));
        syncControls();
    });

    const endDrag = () => { drag = null; canvas.classList.remove("dragging"); };
    canvas.addEventListener("pointerup", endDrag);
    canvas.addEventListener("pointercancel", endDrag);

    canvas.addEventListener("wheel", e => {
        e.preventDefault();
        const item = config[currentRound][activeTarget];
        const isGate = activeTarget === "gate";
        const old = spriteDimensions(art, item, isGate);
        const delta = e.deltaY < 0 ? 12 : -12;
        const nextSize = Math.max(40, Math.min(700, item.size + delta));
        const ratio = nextSize / Math.max(1, item.size);
        // Zoom around sprite center
        item.x = Math.round(item.x + old.w * (1 - ratio) / 2);
        item.y = Math.round(item.y + old.h * (1 - ratio) / 2);
        item.size = nextSize;
        syncControls();
    }, { passive: false });

    for (const btn of document.querySelectorAll("[data-round]")) {
        btn.onclick = () => {
            currentRound = Number(btn.dataset.round);
            for (const b of document.querySelectorAll("[data-round]")) b.classList.toggle("active", b === btn);
            syncControls();
        };
    }

    for (const btn of document.querySelectorAll("[data-target]")) {
        btn.onclick = () => {
            activeTarget = btn.dataset.target;
            for (const b of document.querySelectorAll("[data-target]")) b.classList.toggle("active", b === btn);
            syncControls();
        };
    }

    byId("show-grid").onchange = e => { showGrid = e.target.checked; };
    byId("show-rim").onchange = e => { showRim = e.target.checked; };
    byId("item-enabled").onchange = e => { config[currentRound].gate.enabled = e.target.checked; syncControls(); };
    byId("item-flip").onchange = e => { config[currentRound][activeTarget].flip = e.target.checked; syncControls(); };
    byId("item-behind").onchange = e => { config[currentRound][activeTarget].behindRim = e.target.checked; syncControls(); };
    byId("shrine-sprite").onchange = e => { config[currentRound].shrine.sprite = e.target.value; syncControls(); };

    byId("ctrl-x").oninput = e => { config[currentRound][activeTarget].x = Number(e.target.value); syncControls(); };
    byId("ctrl-y").oninput = e => { config[currentRound][activeTarget].y = Number(e.target.value); syncControls(); };
    byId("ctrl-scale").oninput = e => { config[currentRound][activeTarget].size = Number(e.target.value); syncControls(); };

    byId("reset-round").onclick = () => {
        config[currentRound] = defaultConfig()[currentRound];
        syncControls();
    };

    byId("copy-json").onclick = async () => {
        const text = byId("json-out").value;
        try {
            await navigator.clipboard.writeText(text);
            byId("copy-status").textContent = "Copied! Paste it here in chat and I'll apply it.";
        } catch {
            byId("json-out").select();
            document.execCommand("copy");
            byId("copy-status").textContent = "Selected JSON — press Ctrl+C and paste it here.";
        }
    };

    window.addEventListener("keydown", e => {
        if (e.target.tagName === "TEXTAREA" || e.target.tagName === "SELECT") return;
        const k = e.key.toLowerCase();
        if (k === "d") { showGrid = !showGrid; byId("show-grid").checked = showGrid; return; }
        const step = e.shiftKey ? 10 : 1;
        const item = config[currentRound][activeTarget];
        if (e.key === "ArrowLeft") { e.preventDefault(); item.x -= step; syncControls(); }
        else if (e.key === "ArrowRight") { e.preventDefault(); item.x += step; syncControls(); }
        else if (e.key === "ArrowUp") { e.preventDefault(); item.y -= step; syncControls(); }
        else if (e.key === "ArrowDown") { e.preventDefault(); item.y += step; syncControls(); }
    });

    syncControls();
    requestAnimationFrame(render);
}

boot();
