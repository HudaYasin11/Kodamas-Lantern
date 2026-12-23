import {
    BOARD_TOP_CORNER, CELL_CENTER_Y_BASE, COLS, LOGICAL_H, LOGICAL_W, ROWS,
    TILE_H, TILE_W, WALL_ANCHOR_X, WALL_ANCHOR_Y, WALL_SPRITE_H, WALL_SPRITE_W,
} from "./field.js?v=3d22";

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
    const wallH = 18;
    const variant = spriteName.includes("_b") ? 1 : spriteName.includes("_c") ? 2 : 0;
    const hasLantern = spriteName.includes("lantern");
    const marshTheme = spriteName.startsWith("level2");
    const darkTheme = spriteName.startsWith("level3");

    // Soft ambient contact shadow
    c.fillStyle = "rgba(6, 13, 12, 0.5)";
    c.beginPath();
    c.ellipse(ax, ay + 5, hw * 0.98, hh * 0.98, 0, 0, Math.PI * 2);
    c.fill();

    // Base plinth bevel for grounded stone look
    c.fillStyle = darkTheme ? "#252137" : marshTheme ? "#1f302c" : "#253028";
    c.beginPath();
    c.moveTo(ax - hw - 1, ay + 1);
    c.lineTo(ax, ay + hh + 2);
    c.lineTo(ax + hw + 1, ay + 1);
    c.lineTo(ax, ay - hh + 1);
    c.closePath();
    c.fill();

    // Left vertical stone face
    c.fillStyle = darkTheme ? "#4f476a" : marshTheme ? "#405c56" : "#4b5d4f";
    c.beginPath();
    c.moveTo(ax - hw, ay - wallH);
    c.lineTo(ax, ay + hh - wallH);
    c.lineTo(ax, ay + hh);
    c.lineTo(ax - hw, ay);
    c.closePath();
    c.fill();

    // Right vertical stone face (deeper shadow)
    c.fillStyle = darkTheme ? "#38314d" : marshTheme ? "#2d433e" : "#354439";
    c.beginPath();
    c.moveTo(ax, ay + hh - wallH);
    c.lineTo(ax + hw, ay - wallH);
    c.lineTo(ax + hw, ay);
    c.lineTo(ax, ay + hh);
    c.closePath();
    c.fill();

    // Stone block mortar seam
    c.strokeStyle = "rgba(18, 22, 24, 0.42)";
    c.lineWidth = 1.2;
    c.beginPath();
    c.moveTo(ax - hw, ay - wallH * 0.48);
    c.lineTo(ax, ay + hh - wallH * 0.48);
    c.lineTo(ax + hw, ay - wallH * 0.48);
    c.stroke();

    // Mossy / rune-carved top face
    const topColor = darkTheme
        ? (variant === 1 ? "#67578a" : "#5e7558")
        : marshTheme
            ? (variant === 1 ? "#5c8c78" : "#6b9968")
            : (variant === 1 ? "#7ea55d" : "#709753");
    c.fillStyle = topColor;
    c.beginPath();
    c.moveTo(ax, ay - hh - wallH);
    c.lineTo(ax + hw, ay - wallH);
    c.lineTo(ax, ay + hh - wallH);
    c.lineTo(ax - hw, ay - wallH);
    c.closePath();
    c.fill();

    // Inner stone rim highlight on top face
    c.strokeStyle = darkTheme ? "rgba(214, 198, 255, 0.36)" : "rgba(232, 244, 210, 0.34)";
    c.lineWidth = 1.2;
    c.beginPath();
    c.moveTo(ax, ay - hh - wallH + 3);
    c.lineTo(ax + hw - 5, ay - wallH);
    c.lineTo(ax, ay + hh - wallH - 3);
    c.lineTo(ax - hw + 5, ay - wallH);
    c.closePath();
    c.stroke();

    // Crisp hand-drawn outline and edge highlights
    c.strokeStyle = "#121a17";
    c.lineWidth = 1.65;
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

    // Carved glowing rune on Round 3, vine motif on Round 2, Kodama chevron on Round 1
    c.strokeStyle = darkTheme ? "#e2c8ff" : marshTheme ? "#b8f0d8" : "#d6e6c4aa";
    c.lineWidth = 1.45;
    const gx = ax - hw * 0.48, gy = ay - wallH * 0.3 + hh * 0.34;
    c.beginPath();
    c.moveTo(gx - 3.5, gy + 3);
    c.lineTo(gx, gy - 2.5);
    c.lineTo(gx + 3.5, gy + 3);
    c.stroke();
    if (darkTheme) {
        c.fillStyle = "rgba(216, 178, 255, 0.38)";
        c.beginPath();
        c.arc(gx, gy + 0.5, 5.5, 0, Math.PI * 2);
        c.fill();
    }

    // Lush moss / overhanging vine tuft on top edge
    c.fillStyle = darkTheme ? "#719468" : marshTheme ? "#78b88a" : "#8eb868";
    c.beginPath();
    c.ellipse(ax + (variant === 1 ? 8 : -9), ay - wallH - 2, 7.5, 3.3, variant === 1 ? 0.2 : -0.15, 0, Math.PI * 2);
    c.fill();
    if (variant !== 0 || marshTheme) {
        c.fillStyle = marshTheme ? "#4d8a72" : darkTheme ? "#587250" : "#6c934c";
        c.beginPath();
        c.ellipse(ax + (variant === 1 ? -11 : 11), ay - wallH + 3, 5, 2.5, 0.1, 0, Math.PI * 2);
        c.fill();
    }

    if (hasLantern) {
        // Wooden lantern post rising cleanly from the shrine block
        c.strokeStyle = "#21170f";
        c.fillStyle = "#5f432c";
        c.lineWidth = 1.4;
        c.fillRect(ax - 2, ay - wallH - 22, 4, 20);
        c.strokeRect(ax - 2, ay - wallH - 22, 4, 20);
        c.fillRect(ax - 2, ay - wallH - 22, 12, 3.2);
        // Warm glowing lantern halo
        const glowColor = darkTheme ? "rgba(255, 208, 128, 0.95)" : "rgba(255, 236, 158, 0.95)";
        const glow = c.createRadialGradient(ax + 8, ay - wallH - 13, 1, ax + 8, ay - wallH - 13, 18);
        glow.addColorStop(0, glowColor);
        glow.addColorStop(1, "rgba(255, 196, 86, 0)");
        c.fillStyle = glow;
        c.beginPath();
        c.arc(ax + 8, ay - wallH - 13, 18, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = "#fff0aa";
        c.fillRect(ax + 5, ay - wallH - 17, 6, 7.5);
        c.strokeRect(ax + 5, ay - wallH - 17, 6, 7.5);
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
