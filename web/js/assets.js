import {
    BOARD_TOP_CORNER, CELL_CENTER_Y_BASE, COLS, LOGICAL_H, LOGICAL_W, ROWS,
    TILE_H, TILE_W, WALL_ANCHOR_X, WALL_ANCHOR_Y, WALL_SPRITE_H, WALL_SPRITE_W,
} from "./field.js?v=3d7";

const base = new URL("../assets/", import.meta.url);
const WALL_TYPES = ["a", "b", "c", "lantern"];

export function surface(w, h) {
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    return canvas;
}

export function halo(color) {
    const canvas = surface(128, 128), ctx = canvas.getContext("2d");
    const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, color);
    gradient.addColorStop(1, "transparent");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 128, 128);
    return canvas;
}

function substituteWall(spriteName) {
    const canvas = surface(WALL_SPRITE_W, WALL_SPRITE_H);
    const c = canvas.getContext("2d");
    const ax = WALL_ANCHOR_X, ay = WALL_ANCHOR_Y;
    const hw = TILE_W / 2, hh = TILE_H / 2;
    const wallH = 22;
    const variant = spriteName.includes("_b") ? 1 : spriteName.includes("_c") ? 2 : 0;
    const hasLantern = spriteName.includes("lantern");
    const darkTheme = spriteName.startsWith("level3");

    // Subtle ground contact shadow
    c.fillStyle = "rgba(9, 17, 14, 0.42)";
    c.beginPath();
    c.ellipse(ax, ay + 4, hw * 0.92, hh * 0.95, 0, 0, Math.PI * 2);
    c.fill();

    // Left vertical stone face
    c.fillStyle = darkTheme ? "#47435c" : "#445448";
    c.beginPath();
    c.moveTo(ax - hw, ay - wallH);
    c.lineTo(ax, ay + hh - wallH);
    c.lineTo(ax, ay + hh);
    c.lineTo(ax - hw, ay);
    c.closePath();
    c.fill();

    // Right vertical stone face
    c.fillStyle = darkTheme ? "#353147" : "#303d34";
    c.beginPath();
    c.moveTo(ax, ay + hh - wallH);
    c.lineTo(ax + hw, ay - wallH);
    c.lineTo(ax + hw, ay);
    c.lineTo(ax, ay + hh);
    c.closePath();
    c.fill();

    // Mossy grass top face
    c.fillStyle = darkTheme ? "#58764a" : variant === 1 ? "#779f59" : "#6c9351";
    c.beginPath();
    c.moveTo(ax, ay - hh - wallH);
    c.lineTo(ax + hw, ay - wallH);
    c.lineTo(ax, ay + hh - wallH);
    c.lineTo(ax - hw, ay - wallH);
    c.closePath();
    c.fill();

    // Crisp hand-drawn outline and stone bevel highlights
    c.strokeStyle = "#16201b";
    c.lineWidth = 1.6;
    c.lineJoin = "round";
    c.beginPath();
    c.moveTo(ax, ay - hh - wallH);
    c.lineTo(ax + hw, ay - wallH);
    c.lineTo(ax + hw, ay);
    c.lineTo(ax, ay + hh);
    c.lineTo(ax - hw, ay);
    c.lineTo(ax - hw, ay - wallH);
    c.closePath();
    c.stroke();

    c.beginPath();
    c.moveTo(ax - hw, ay - wallH);
    c.lineTo(ax, ay + hh - wallH);
    c.lineTo(ax + hw, ay - wallH);
    c.moveTo(ax, ay + hh - wallH);
    c.lineTo(ax, ay + hh);
    c.stroke();

    // Small Kodama glyph / tuft detail
    c.strokeStyle = darkTheme ? "#b8b0d8aa" : "#c7dab9aa";
    c.lineWidth = 1.3;
    const gx = ax - hw * 0.48, gy = ay - wallH * 0.25 + hh * 0.35;
    c.beginPath();
    c.moveTo(gx - 3, gy + 3);
    c.lineTo(gx, gy - 2);
    c.lineTo(gx + 3, gy + 3);
    c.stroke();

    if (variant !== 0) {
        c.fillStyle = darkTheme ? "#6f925b" : "#89b366";
        c.beginPath();
        c.ellipse(ax + (variant === 1 ? 8 : -10), ay - wallH - 2, 7, 3.2, 0.2, 0, Math.PI * 2);
        c.fill();
    }

    if (hasLantern) {
        // Wooden lantern post rising from the top of the block
        c.strokeStyle = "#261d15";
        c.fillStyle = "#5c432d";
        c.lineWidth = 1.4;
        c.fillRect(ax - 2, ay - wallH - 28, 4, 26);
        c.strokeRect(ax - 2, ay - wallH - 28, 4, 26);
        c.fillRect(ax - 2, ay - wallH - 28, 12, 3.5);
        // Warm lantern glow
        const glow = c.createRadialGradient(ax + 8, ay - wallH - 18, 1, ax + 8, ay - wallH - 18, 18);
        glow.addColorStop(0, "rgba(255, 234, 155, 0.95)");
        glow.addColorStop(1, "rgba(255, 196, 86, 0)");
        c.fillStyle = glow;
        c.beginPath();
        c.arc(ax + 8, ay - wallH - 18, 18, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = "#ffe694";
        c.fillRect(ax + 5, ay - wallH - 23, 6, 8);
        c.strokeRect(ax + 5, ay - wallH - 23, 6, 8);
    }

    return canvas;
}

function substituteFloor(key) {
    const canvas = surface(LOGICAL_W, LOGICAL_H);
    const c = canvas.getContext("2d");
    const dark = key === "level3";
    const bg = c.createLinearGradient(0, 0, 0, LOGICAL_H);
    bg.addColorStop(0, dark ? "#161428" : "#122629");
    bg.addColorStop(0.55, dark ? "#2a2040" : "#1e3a34");
    bg.addColorStop(1, dark ? "#141122" : "#13231f");
    c.fillStyle = bg;
    c.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    // Sunken isometric floor fallback when level2/level3 floor PNGs are not added yet
    const hw = TILE_W / 2, hh = TILE_H / 2;
    const topX = BOARD_TOP_CORNER.x, topY = BOARD_TOP_CORNER.y;
    const rightX = topX + COLS * hw, rightY = topY + COLS * hh;
    const bottomX = topX + (COLS - ROWS) * hw, bottomY = topY + (COLS + ROWS) * hh;
    const leftX = topX - ROWS * hw, leftY = topY + ROWS * hh;

    c.fillStyle = dark ? "#2c343d" : "#4f684b";
    c.beginPath();
    c.moveTo(topX, topY);
    c.lineTo(rightX, rightY);
    c.lineTo(bottomX, bottomY);
    c.lineTo(leftX, leftY);
    c.closePath();
    c.fill();

    c.strokeStyle = "rgba(235, 224, 175, 0.25)";
    c.lineWidth = 1;
    for (let r = 0; r < ROWS; r++) {
        for (let col = 0; col < COLS; col++) {
            const cx = BOARD_TOP_CORNER.x + (col - r) * hw;
            const cy = CELL_CENTER_Y_BASE + (col + r) * hh;
            c.beginPath();
            c.moveTo(cx, cy - hh);
            c.lineTo(cx + hw, cy);
            c.lineTo(cx, cy + hh);
            c.lineTo(cx - hw, cy);
            c.closePath();
            c.stroke();
        }
    }
    return canvas;
}

function substitute(key) {
    if (key.startsWith("wall:")) return substituteWall(key.slice(5));
    if (key.startsWith("front_rim")) return surface(1, 1);
    if (key.startsWith("level")) return substituteFloor(key);

    const canvas = surface(100, 100), c = canvas.getContext("2d");
    const oval = (x, y, rx, ry, color) => {
        c.fillStyle = color;
        c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, 2 * Math.PI); c.fill();
    };
    if (key === "grass" || key === "swamp") {
        c.fillStyle = key === "grass" ? "#63825c" : "#356269"; c.fillRect(0, 0, 100, 100);
        for (let i = 0; i < 15; i++) oval(i * 37 % 100, i * 23 % 100, 5, 1, "#a8c8a3");
    } else if (key === "tree" || key === "shrine") {
        c.fillStyle = "#634e3d"; c.fillRect(41, 44, 17, 52);
        oval(50, 34, 38, 31, key === "tree" ? "#355a4b" : "#94b577");
        if (key === "shrine") oval(50, 63, 6, 10, "#ffe5a4");
    } else if (key === "gate") {
        c.fillStyle = "#a25641"; c.fillRect(22, 25, 8, 70); c.fillRect(70, 25, 8, 70);
        c.fillRect(12, 19, 76, 8); c.fillRect(20, 39, 60, 6);
    } else if (key === "rock") {
        oval(50, 68, 37, 24, "#64746a"); oval(43, 56, 25, 10, "#819569");
    } else if (key === "spark" || key === "shard" || key === "ember") {
        c.fillStyle = key === "shard" ? "#bcfcff" : key === "spark" ? "#ffe7a4" : "#ffa76a";
        c.beginPath(); c.moveTo(50, 2); c.lineTo(72, 55); c.lineTo(50, 98); c.lineTo(28, 55); c.fill();
    } else if (key === "smoke" || key === "glow") {
        return halo(key === "glow" ? "#ffd998" : "#a6b2ad");
    } else if (/lantern|bell|brazier/.test(key)) {
        c.fillStyle = "#584739"; c.fillRect(42, 40, 16, 56);
        oval(50, 36, 23, 27, key.endsWith("unlit") ? "#797b65" : "#edc575");
    } else {
        oval(50, 56, 29, 35, key === "pip" ? "#f0edcf" : "#847696");
        oval(61, 50, 4, 5, "#26322e");
    }
    return canvas;
}

async function fetchImage(file) {
    const response = await fetch(new URL(file, base), { cache: "no-cache" });
    if (!response.ok) throw Error("missing");
    const url = URL.createObjectURL(await response.blob());
    try {
        const img = new Image();
        img.src = url;
        await img.decode();
        return img;
    } finally {
        URL.revokeObjectURL(url);
    }
}

async function fetchHiDpiImage(file, hiDpi) {
    if (hiDpi && file.endsWith(".png")) {
        const hiFile = file.slice(0, -4) + "@2x.png";
        try {
            return await fetchImage(hiFile);
        } catch { /* Fall back to 1x when @2x is absent. */ }
    }
    return fetchImage(file);
}

export async function loadAssets(progress) {
    let files = {};
    try {
        const response = await fetch(new URL("manifest.json", base), { cache: "no-cache" });
        if (response.ok) files = await response.json();
    } catch { /* Every lookup also has a lazy fallback. */ }

    const images = new Map(), supplied = new Set();
    const hiDpi = (window.devicePixelRatio || 1) >= 1.5;

    const extras = [];
    for (const n of [1, 2, 3]) {
        extras.push([`front_rim${n}`, `board3d/level${n}_front_rim.png`]);
        for (const variant of WALL_TYPES) {
            const filename = `level${n}_wall_${variant}.png`;
            extras.push([`wall:${filename}`, `board3d/walls/${filename}`]);
        }
    }

    const entries = [...Object.entries(files), ...extras];
    let done = 0;

    await Promise.all(entries.map(async ([key, file]) => {
        try {
            const useHiDpi = hiDpi && file.startsWith("board3d/");
            images.set(key, await fetchHiDpiImage(file, useHiDpi));
            supplied.add(key);
        } catch {
            images.set(key, substitute(key));
        }
        progress(++done, entries.length);
    }));

    return {
        supplied,
        get(key) {
            if (!images.has(key)) images.set(key, substitute(key));
            return images.get(key);
        },
    };
}
