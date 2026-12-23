import { MAZE, unit, sealed, trace, refundOrbs } from "./maze.js?v=3d22";
import { surface, halo } from "./assets.js?v=3d22";
import {
    BOARD_TOP_CORNER, CAMERA, CELL_CENTER_Y_BASE, COLS, LEVEL_LANDMARKS, LOGICAL_H,
    LOGICAL_W, ROWS, SHRINE2_PLACEMENT, SHRINE3_PLACEMENT, TILE_H, TILE_W,
    WALL_ANCHOR_X, WALL_ANCHOR_Y, WALL_SPRITE_H, WALL_SPRITE_W,
    applyCameraTransform, clientToLogical, logicalToClient, resetCamera, screenToCell, stepCamera, viewportFit,
    worldX as X, worldY as Y,
} from "./field.js?v=3d22";

const TAU = Math.PI * 2;
const HALF_W = TILE_W / 2;
const HALF_H = TILE_H / 2;
const MAX_ANIMS = 32;
const MAX_RENDER_SLOTS = 320;
const POP_RISE_S = 0.35;
const POP_GLOW_S = 0.50;
const POP_RING_S = 0.40;
const PATH_DELAY_S = 0.15;
const UNDO_S = 0.25;
const INVALID_S = 0.35;

const colors = { glow_lantern: "#ffe59a", frost_bell: "#acf1fa", ember_brazier: "#ff995d" };
const skills = {
    blizzard_spire: "frost_bell",
    frost_bell_chime: "frost_bell",
    ember_brazier: "ember_brazier",
    astral_mirror: "ember_brazier",
};
const previewDash = [9, 8];
const solid = [];

function easeOutBack(t) {
    const s = 1.70158;
    const t1 = t - 1;
    return 1 + (s + 1) * t1 * t1 * t1 + s * t1 * t1;
}

function easeOutCubic(t) {
    const t1 = t - 1;
    return 1 - t1 * t1 * t1;
}

function scaled(img, w, h) {
    const out = surface(w, h);
    out.getContext("2d").drawImage(img, 0, 0, w, h);
    return out;
}

function sprite(c, img, x, y, height, width = height) {
    const scale = Math.min(width / img.width, height / img.height);
    const w = img.width * scale, h = img.height * scale;
    c.drawImage(img, x - w / 2, y - h, w, h);
}

function shadow(c, x, y, r) {
    c.fillStyle = "#15252266";
    c.beginPath();
    c.ellipse(x, y, r, r * .28, 0, 0, TAU);
    c.fill();
}

function drawDiamondAt(c, cx, cy, scale = 1) {
    const hw = HALF_W * scale;
    const hh = HALF_H * scale;
    c.beginPath();
    c.moveTo(cx, cy - hh);
    c.lineTo(cx + hw, cy);
    c.lineTo(cx, cy + hh);
    c.lineTo(cx - hw, cy);
    c.closePath();
}

function line(path) {
    const out = new Path2D();
    for (let i = 0; i < path.length; i++) {
        const px = X(path[i][0], path[i][1]);
        const py = Y(path[i][0], path[i][1]);
        if (i) out.lineTo(px, py);
        else out.moveTo(px, py);
    }
    return out;
}

function isTileOpenForHover(s, col, row) {
    if (s.tiles[row]?.[col] !== "grass") return false;
    if (col === s.level.start[0] && row === s.level.start[1]) return false;
    if (col === s.level.goal[0] && row === s.level.goal[1]) return false;
    for (let i = 0; i < s.towers.length; i++) {
        if (s.towers[i].x === col && s.towers[i].y === row) return false;
    }
    return true;
}

export function createRenderer(canvas, art, debug) {
    const c = canvas.getContext("2d", { alpha: false });
    const darkness = surface(LOGICAL_W / 2, LOGICAL_H / 2), night = darkness.getContext("2d");
    const mist = halo("#bcd9cc"), light = halo("white"), bloom = art.get("glow");
    const popGlow = halo("#ffd97a"), scoutGood = halo("#88ffc4"), scoutBad = halo("#ff5c5c");
    const mote = scaled(bloom, 12, 12);
    const shade = surface(LOGICAL_W / 2, LOGICAL_H / 2), v = shade.getContext("2d");
    const vignette = v.createRadialGradient(400, 245, 220, 400, 245, 510);
    vignette.addColorStop(0, "transparent");
    vignette.addColorStop(1, "#081d272c");
    v.fillStyle = vignette;
    v.fillRect(0, 0, 800, 500);

    const walkers = {}, towerImages = {};
    for (const kind of ["soot_skitterer", "wisp_phantom", "blight_golem"]) {
        const frames = [];
        for (let i = 1; i <= 4; i++) if (art.supplied.has(kind + "_" + i)) frames.push(art.get(kind + "_" + i));
        if (frames.length !== 4) frames.splice(1);
        if (!frames.length) frames.push(art.get(kind + "_1"));
        walkers[kind] = frames;
    }
    for (const k of Object.keys(colors)) {
        towerImages[k] = [
            art.supplied.has(k + "_unlit") ? art.get(k + "_unlit") : art.get(k + "_lit"),
            art.get(k + "_lit"),
        ];
    }

    const flies = Array.from({ length: 120 }, () => ({
        x: Math.random() * LOGICAL_W, y: Math.random() * LOGICAL_H, seed: Math.random() * TAU,
    }));
    const swarms = Array.from({ length: 3 }, (_, group) => {
        const stamp = surface(LOGICAL_W / 2, LOGICAL_H / 2), b = stamp.getContext("2d");
        for (let i = group; i < flies.length; i += 3) {
            const f = flies[i];
            b.globalAlpha = .45 + .48 * Math.abs(Math.sin(f.seed));
            b.drawImage(mote, f.x / 2, f.y / 2, 5, 5);
        }
        return stamp;
    });

    const shadowStamp = surface(54, 22), sc = shadowStamp.getContext("2d");
    shadow(sc, 27, 11, 24);

    // Pre-allocated particle pool, animation list, and depth-sort slots (zero per-frame allocations).
    const pool = Array.from({ length: 320 }, () => ({
        ttl: 0, life: 0, kind: "", x: 0, y: 0, dx: 0, dy: 0, vx: 0, vy: 0, size: 10, label: "",
    }));
    const anims = Array.from({ length: MAX_ANIMS }, () => ({
        active: false, kind: "", col: 0, row: 0, towerType: "glow_lantern",
        elapsed: 0, duration: 0, cx: 0, cy: 0,
    }));
    // kind: 0 = tower, 1 = undo tower, 2 = enemy, 3 = Kael, 4 = static 3D wall, 5 = Pip
    const renderSlots = Array.from({ length: MAX_RENDER_SLOTS }, () => ({
        kind: 0, depth: 0, col: 0, row: 0, x: 0, y: 0, oldX: 0,
        ref: null, anim: null,
    }));

    const oldById = new Map(), recoil = new Map(), tiers = new Set();
    let head = 0, staticState, lastState, route, oldRoute, preview, previewLine, clock = 0, last = 0;
    let happy = 0, worry = 0, shake = 0, stopUntil = 0, kaelCast = 0, pipCol = -0.6, pipRow = 8.8, pipValid = true, frames = 0, fpsAt = 0;
    let dpr = 0, styleW = 0, styleH = 0, quality = 1, slowWindows = 0;
    let nextLight = 0, lastLit, lastLightTowers;
    let growth = -Infinity, edit = null, editElapsed = 0, gate = -Infinity, clear = -Infinity, nextTrail = 0;
    let lastDebugKey = "";
    const trail = Array.from({ length: 400 }, () => ({ x: 0, y: 0, time: -Infinity }));
    let trailHead = 0, trailUntil = -Infinity, nextTrailPaint = 0;
    const tracks = surface(LOGICAL_W / 4, LOGICAL_H / 4), ink = tracks.getContext("2d");

    const ghosts = {};
    for (const kind of Object.keys(colors)) {
        const source = towerImages[kind][1], pair = [];
        for (const tint of ["#b7ffc6", "#ff6269"]) {
            const img = scaled(source, source.width, source.height), brush = img.getContext("2d");
            brush.globalCompositeOperation = "source-atop";
            brush.globalAlpha = .7;
            brush.fillStyle = tint;
            brush.fillRect(0, 0, img.width, img.height);
            pair.push(img);
        }
        ghosts[kind] = pair;
    }

    const observer = new ResizeObserver(entries => {
        const box = entries[0].contentRect;
        styleW = box.width;
        styleH = box.height;
        dpr = 0;
        lastDebugKey = "";
    });
    observer.observe(canvas);

    function spawnAnim(kind, col, row, duration, towerType = "glow_lantern") {
        let slot = null;
        for (let i = 0; i < MAX_ANIMS; i++) {
            const a = anims[i];
            if (a.active && a.col === col && a.row === row && a.kind === kind) {
                slot = a;
                break;
            }
            if (!a.active && !slot) slot = a;
        }
        if (!slot) slot = anims[0];
        slot.active = true;
        slot.kind = kind;
        slot.col = col;
        slot.row = row;
        slot.towerType = towerType;
        slot.elapsed = 0;
        slot.duration = duration;
        slot.cx = X(col, row);
        slot.cy = Y(col, row);
    }

    function findActiveAnim(kind, col, row) {
        for (let i = 0; i < MAX_ANIMS; i++) {
            const a = anims[i];
            if (a.active && a.kind === kind && a.col === col && a.row === row) return a;
        }
        return null;
    }

    function changed(s) {
        if (!staticState || s.level.id !== staticState.level.id || s.towers.length !== staticState.towers.length) return true;
        if (Boolean(s.duel?.active) !== Boolean(staticState.duel?.active)) return true;
        if ((s.walls?.length || 0) !== (staticState.walls?.length || 0)) return true;
        if (s.path.length !== staticState.path.length) return true;
        for (let i = 0; i < s.towers.length; i++) {
            const a = s.towers[i], b = staticState.towers[i];
            if (a.x !== b.x || a.y !== b.y) return true;
        }
        return false;
    }

    function emit(kind, x, y, amount, label = "", dx = 0, dy = 0) {
        for (let i = 0; i < amount; i++) {
            const p = pool[head];
            head = (head + 1) % pool.length;
            p.kind = kind; p.x = x; p.y = y; p.dx = dx; p.dy = dy; p.label = label;
            if (kind === "firefly") {
                p.vx = (Math.random() - .5) * 28;
                p.vy = -34 - Math.random() * 28;
                p.dx = Math.random() * TAU;
                p.life = p.ttl = .45 + Math.random() * .25;
                p.size = 7 + Math.random() * 4;
            } else {
                p.vx = (Math.random() - .5) * 140;
                p.vy = -25 - Math.random() * 85;
                p.life = p.ttl = kind === "shot" ? .15 : kind === "number" ? .68 : .3 + Math.random() * .42;
                p.size = kind === "smoke" ? 26 : kind === "rock" ? 18 : 10;
            }
        }
    }

    function events(items) {
        for (let i = 0; i < items.length; i++) {
            const e = items[i];
            const px = e.position ? X(e.position[0], e.position[1]) : 0;
            const py = e.position ? Y(e.position[0], e.position[1]) : 0;
            if (e.type === "tower_placed" || e.type === "tower_undone") {
                const prevPath = lastState?.path || [];
                edit = { event: e, old: prevPath };
                editElapsed = 0;
                oldRoute = prevPath.length ? line(prevPath) : null;
                const cx = X(e.x, e.y), cy = Y(e.x, e.y);
                const kaelStart = lastState?.level?.start || [0, 9];
                const kx = X(kaelStart[0] - 1.05, kaelStart[1] + 0.25) + 18;
                const ky = Y(kaelStart[0] - 1.05, kaelStart[1] + 0.25) - 52;
                if (e.type === "tower_placed") {
                    spawnAnim("place", e.x, e.y, POP_GLOW_S, e.tower_type);
                    emit("firefly", cx, cy - 4, 7);
                    emit("shot", kx, ky, 1, e.tower_type || "glow_lantern", cx, cy - 10);
                    emit("firefly", kx, ky, 4);
                    kaelCast = .45;
                } else {
                    const existing = findActiveAnim("place", e.x, e.y);
                    if (existing) existing.active = false;
                    spawnAnim("undo", e.x, e.y, UNDO_S, e.tower_type);
                    emit("shot", cx, cy - 10, 1, "glow_lantern", kx, ky);
                    kaelCast = .35;
                    refundOrbs(canvas, e.x, e.y);
                }
            } else if (e.type === "tower_expired") {
                if (typeof e.x === "number" && typeof e.y === "number") {
                    spawnAnim("undo", e.x, e.y, UNDO_S, e.tower_type);
                    emit("smoke", X(e.x, e.y), Y(e.x, e.y) - 14, 6);
                }
            } else if (e.type === "wave_started") {
                kaelCast = .55;
                const kaelStart = lastState?.level?.start || [0, 9];
                emit("firefly", X(kaelStart[0] - 1.05, kaelStart[1] + 0.25) + 18, Y(kaelStart[0] - 1.05, kaelStart[1] + 0.25) - 52, 6);
            } else if (e.type === "invalid_placement") {
                if (typeof e.x === "number" && typeof e.y === "number") {
                    spawnAnim("invalid", e.x, e.y, INVALID_S);
                }
                worry = .6;
            } else if (e.type === "skill_unlocked" && skills[e.skill_id]) {
                kaelCast = .45;
                const kind = skills[e.skill_id];
                tiers.add(kind);
                if (lastState) {
                    for (let j = 0; j < lastState.towers.length; j++) {
                        const t = lastState.towers[j];
                        if (t.type === kind) {
                            spawnAnim("place", t.x, t.y, POP_GLOW_S, t.type);
                            emit("firefly", X(t.x, t.y), Y(t.x, t.y) - 4, 7);
                        }
                    }
                }
            } else if (e.type === "enemy_spawned") gate = clock;
            else if (e.type === "wave_cleared") clear = clock;
            else if (e.type === "tower_fired") {
                recoil.set(e.tile[1] * COLS + e.tile[0], clock + .16);
                emit("shot", X(e.tile[0], e.tile[1]), Y(e.tile[0], e.tile[1]) - 26, 1, e.tower_type, px, py);
            } else if (e.type === "enemy_hit") {
                emit("spark", px, py, 5);
                emit("number", px, py - 25, 1, String(Math.round(e.damage)));
                if (e.enemy_type === "blight_golem") { shake = .2; stopUntil = performance.now() + 55; }
            } else if (e.type === "enemy_died") {
                happy = .7;
                emit("smoke", px, py, 8);
                if (e.enemy_type === "blight_golem") emit("rock", px, py, 14);
            } else if (e.type === "enemy_leaked") worry = .8;
        }
    }

    function drawLandmarkGate(gateCfg) {
        if (!gateCfg?.enabled) return;
        const gateImg = art.get("gate");
        if (!gateImg || gateImg.width <= 1) return;
        const w = gateCfg.size;
        const h = Math.round(w * gateImg.height / gateImg.width);
        c.save();
        if (gateCfg.flip) {
            c.translate(gateCfg.x + w / 2, gateCfg.y);
            c.scale(-1, 1);
            c.drawImage(gateImg, -w / 2, 0, w, h);
        } else {
            c.drawImage(gateImg, gateCfg.x, gateCfg.y, w, h);
        }
        c.restore();
    }

    function drawLandmarkShrine(shrineCfg, gx, gy) {
        if (!shrineCfg || shrineCfg.sprite === "none") return { x: gx, y: gy };
        const img = art.get(shrineCfg.sprite);
        if (!img || img.width <= 1) return { x: gx, y: gy };
        const h = shrineCfg.size;
        const w = Math.round(h * img.width / img.height);
        c.save();
        if (shrineCfg.flip) {
            c.translate(shrineCfg.x + w / 2, shrineCfg.y);
            c.scale(-1, 1);
            c.drawImage(img, -w / 2, 0, w, h);
        } else {
            c.drawImage(img, shrineCfg.x, shrineCfg.y, w, h);
        }
        c.restore();
        if (shrineCfg.sprite === "shrine2" || shrineCfg.sprite === "shrine3") {
            const isRound3 = shrineCfg.sprite === "shrine3";
            const normX = isRound3 ? SHRINE3_PLACEMENT.heartNormX : SHRINE2_PLACEMENT.ballNormX;
            const normY = isRound3 ? SHRINE3_PLACEMENT.heartNormY : SHRINE2_PLACEMENT.ballNormY;
            const ballX = shrineCfg.x + w * (shrineCfg.flip ? 1 - normX : normX);
            const ballY = shrineCfg.y + h * normY;
            const scaleRatio = isRound3 ? h / 520 : h / 260;
            const pulse = Math.sin(clock * 3.1);
            const outerR = (54 + pulse * 12) * scaleRatio;
            const innerR = (18 + Math.sin(clock * 4.7) * 4) * scaleRatio;
            c.save();
            c.globalCompositeOperation = "lighter";
            c.globalAlpha = 0.58 + pulse * 0.22;
            c.drawImage(popGlow, ballX - outerR, ballY - outerR, outerR * 2, outerR * 2);
            c.globalAlpha = 0.85 + Math.sin(clock * 5.3) * 0.14;
            c.drawImage(bloom, ballX - innerR, ballY - innerR, innerR * 2, innerR * 2);
            c.fillStyle = "#fff8d6";
            c.beginPath();
            c.arc(ballX, ballY, (4.2 + Math.sin(clock * 5.3) * 1.1) * scaleRatio, 0, TAU);
            c.fill();
            for (let m = 0; m < 4; m++) {
                const mp = (clock * 0.45 + m * 0.25) % 1;
                const mx = ballX + Math.sin(clock * 2.5 + m * 2.1) * 12 * scaleRatio;
                const my = ballY - 6 - mp * 34 * scaleRatio;
                c.globalAlpha = Math.sin(mp * Math.PI) * 0.85;
                c.drawImage(bloom, mx - 6, my - 6, 12, 12);
            }
            c.restore();
            return { x: ballX, y: ballY };
        }
        return { x: shrineCfg.x + w / 2, y: shrineCfg.y + h * 0.72 };
    }

    function lighting(x, y, r, alpha) {
        night.globalAlpha = alpha;
        night.drawImage(light, (x - r) / 2, (y - r) / 2, r, r);
    }

    function verifyGridAlignment(s) {
        const key = `${s.level.id}:${canvas.width}x${canvas.height}`;
        if (lastDebugKey === key) return;
        lastDebugKey = key;
        let maxDrift = 0;
        let badCount = 0;
        for (let row = 0; row < ROWS; row++) {
            for (let col = 0; col < COLS; col++) {
                const cx = X(col, row);
                const cy = Y(col, row);
                const expectedX = BOARD_TOP_CORNER.x + (col - row) * HALF_W;
                const expectedY = CELL_CENTER_Y_BASE + (col + row) * HALF_H;
                const clientPt = logicalToClient(canvas, cx, cy);
                const roundTrip = clientToLogical(canvas, clientPt.x, clientPt.y);
                const picked = screenToCell(roundTrip.x, roundTrip.y);
                const drift = Math.hypot(roundTrip.x - expectedX, roundTrip.y - expectedY);
                if (drift > maxDrift) maxDrift = drift;
                if (drift > 3 || !picked || picked.x !== col || picked.y !== row) {
                    badCount++;
                    console.warn(`[debug-grid] Cell (${col},${row}) off by ${drift.toFixed(2)}px (picked=${picked ? `${picked.x},${picked.y}` : "null"})`);
                }
            }
        }
        if (badCount === 0) {
            console.info(`[debug-grid] Round ${s.level.id}: all ${COLS * ROWS} cells within 3px (max drift ${maxDrift.toFixed(3)}px).`);
        }
    }

    function drawDebugGrid(s) {
        verifyGridAlignment(s);
        c.save();
        c.font = "600 10px monospace";
        c.textAlign = "center";
        c.textBaseline = "middle";
        for (let row = 0; row < ROWS; row++) {
            for (let col = 0; col < COLS; col++) {
                const tile = s.tiles[row]?.[col];
                const cx = X(col, row), cy = Y(col, row);
                drawDiamondAt(c, cx, cy, 1);
                c.lineWidth = 1.4;
                c.strokeStyle = tile === "blocked" ? "#ff6e6ed0" : tile === "swamp" ? "#6cd4ffd0" : "#e8fff3c8";
                c.stroke();

                c.fillStyle = "#ffe58c";
                c.beginPath();
                c.arc(cx, cy, 2, 0, TAU);
                c.fill();

                const label = `${col},${row}`;
                c.lineWidth = 3;
                c.strokeStyle = "#081410e6";
                c.strokeText(label, cx, cy);
                c.fillStyle = tile === "blocked" ? "#ffd0d0" : "#f6fff9";
                c.fillText(label, cx, cy);
            }
        }
        c.restore();
    }

    function draw(s, prev, mix, cursor, paused, selection = "glow_lantern", reduced = false, refreshRate = 60, debugGrid = false, duelAim = null) {
        const now = performance.now();
        const rawDt = last ? Math.min(.05, (now - last) / 1000) : 0.016;
        const dt = paused || now < stopUntil ? 0 : rawDt;
        last = now; clock += dt; frames++;
        stepCamera(rawDt);
        if (styleW > 0 && styleH > 0) {
            const minScale = Math.max((LOGICAL_W * 1.5) / styleW, (LOGICAL_H * 1.5) / styleH);
            const baseDpr = Math.max(devicePixelRatio || 1, 2);
            const targetScale = Math.max(minScale, Math.min(baseDpr, reduced ? 1.5 : 2)) * quality;
            if (Math.abs(dpr - targetScale) > 0.01) {
                canvas.width = Math.min(LOGICAL_W * 2, Math.max(LOGICAL_W, Math.round(styleW * targetScale)));
                canvas.height = Math.min(LOGICAL_H * 2, Math.max(LOGICAL_H, Math.round(styleH * targetScale)));
                dpr = targetScale;
            }
        }

        // Update active animation timers in-place with delta-time.
        for (let i = 0; i < MAX_ANIMS; i++) {
            const a = anims[i];
            if (!a.active) continue;
            a.elapsed += dt;
            if (a.elapsed >= a.duration) a.active = false;
        }
        if (edit) editElapsed += dt;

        // Uniformly letterbox and apply camera zoom/pan inside the 1600x1000 logical canvas.
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.fillStyle = "#0a1512";
        c.fillRect(0, 0, canvas.width, canvas.height);

        c.save();
        applyCameraTransform(c, canvas.width, canvas.height);
        c.imageSmoothingEnabled = true;
        c.imageSmoothingQuality = "high";
        c.beginPath();
        c.rect(0, 0, LOGICAL_W, LOGICAL_H);
        c.clip();

        if (s !== lastState) {
            if (changed(s)) {
                staticState = s;
                route = line(s.path);
            }
            oldById.clear();
            for (let i = 0; i < prev.enemies.length; i++) oldById.set(prev.enemies[i].id, prev.enemies[i]);
            lastState = s;
        }

        if (shake > 0) {
            shake = Math.max(0, shake - dt);
            c.translate(Math.sin(clock * 76) * shake * 15, Math.cos(clock * 61) * shake * 10);
        }

        // 1. Background + sunken floor + back stone rim, plus Gate if behindRim.
        const landmarks = LEVEL_LANDMARKS[s.level.id];
        c.drawImage(art.get("level" + s.level.id), 0, 0, LOGICAL_W, LOGICAL_H);
        if (landmarks?.gate?.behindRim !== false) drawLandmarkGate(landmarks?.gate);

        const sx = X(s.level.start[0], s.level.start[1]), sy = Y(s.level.start[0], s.level.start[1]);
        const gx = X(s.level.goal[0], s.level.goal[1]), gy = Y(s.level.goal[0], s.level.goal[1]);
        const gatePhase = unit((clock - gate) / MAZE.gatePulse);
        if (gatePhase < 1) {
            const r = 42 + gatePhase * 45;
            c.globalAlpha = 1 - gatePhase;
            c.drawImage(bloom, sx - r, sy - r, r * 2, r * 2);
            c.globalAlpha = 1;
        }

        // 1b. Crisp tactical board overlay: readable grid lines + true engine swamp pools (cost 3).
        if (s.tiles) {
            const isR2 = s.level.id === 2;
            const isR3 = s.level.id === 3;
            c.save();
            c.lineWidth = 1;
            const gridStroke = isR3
                ? "rgba(210, 192, 255, 0.22)"
                : isR2
                    ? "rgba(196, 238, 206, 0.24)"
                    : "rgba(245, 236, 186, 0.14)";
            for (let row = 0; row < s.tiles.length; row++) {
                const lineTiles = s.tiles[row];
                for (let col = 0; col < lineTiles.length; col++) {
                    const t = lineTiles[col];
                    if (t === "blocked") continue;
                    const cx = X(col, row), cy = Y(col, row);
                    drawDiamondAt(c, cx, cy, 1);
                    if (t === "swamp") {
                        c.fillStyle = isR3
                            ? "rgba(86, 56, 138, 0.52)"
                            : isR2
                                ? "rgba(38, 128, 118, 0.46)"
                                : "rgba(44, 112, 108, 0.36)";
                        c.fill();
                        c.strokeStyle = isR3
                            ? "rgba(182, 146, 255, 0.55)"
                            : "rgba(128, 224, 206, 0.52)";
                        c.stroke();
                        // Tiny shimmering marsh ripple so cost-3 swamp reads instantly
                        const rShift = Math.sin(clock * 2.1 + col * 1.7 + row * 1.3) * 1.5;
                        c.strokeStyle = isR3 ? "rgba(215, 190, 255, 0.35)" : "rgba(190, 248, 236, 0.38)";
                        c.beginPath();
                        c.ellipse(cx, cy + rShift * 0.3, 14 + rShift, 6 + rShift * 0.3, 0, 0, TAU);
                        c.stroke();
                    } else if (isR2 || isR3) {
                        c.fillStyle = isR3
                            ? ((col + row) % 2 ? "rgba(38, 30, 62, 0.16)" : "rgba(84, 68, 122, 0.12)")
                            : ((col + row) % 2 ? "rgba(24, 52, 42, 0.14)" : "rgba(88, 138, 98, 0.10)");
                        c.fill();
                        c.strokeStyle = gridStroke;
                        c.stroke();
                    }
                }
            }
            c.restore();
        }

        // 2. Golden A* trail on the floor + hover highlight diamond (or Duel aim reticle).
        const isDuel = Boolean(s.duel?.active);
        const path = s.path;
        let reveal = unit((clock - growth) / MAZE.drawPath);
        const holdingOldPath = Boolean(!isDuel && edit && edit.event.type === "tower_placed" && editElapsed < PATH_DELAY_S && oldRoute);
        const rerouting = Boolean(!isDuel && edit && editElapsed >= PATH_DELAY_S && editElapsed < PATH_DELAY_S + MAZE.explore + MAZE.reroute);

        c.lineJoin = "round"; c.lineCap = "round";
        if (!isDuel && rerouting) {
            const afterDelay = editElapsed - PATH_DELAY_S;
            reveal = unit((afterDelay - MAZE.explore) / MAZE.reroute);
            const nodes = edit.event.explored_order;
            const n = Math.floor(unit(afterDelay / MAZE.explore) * nodes.length);
            c.fillStyle = "#80c8ff";
            c.globalAlpha = .26 * (1 - reveal);
            for (let i = 0; i < n; i++) {
                drawDiamondAt(c, X(nodes[i][0], nodes[i][1]), Y(nodes[i][0], nodes[i][1]), 1);
                c.fill();
            }
            if (oldRoute) {
                c.globalAlpha = (1 - reveal) * .7;
                c.lineWidth = 4;
                c.strokeStyle = "#ffd37e";
                c.stroke(oldRoute);
            }
        }

        const activeRoute = holdingOldPath ? oldRoute : route;
        const activeReveal = holdingOldPath ? 1 : reveal;
        if (!isDuel) {
            c.save();
            c.globalAlpha = 1;
            c.shadowColor = "#ffd468";
            c.shadowBlur = 16;
            c.lineWidth = 7.5;
            c.strokeStyle = "rgba(255, 206, 102, 0.45)";
            if (activeReveal === 1) c.stroke(activeRoute); else trace(c, path, activeReveal);
            c.shadowBlur = 6;
            c.lineWidth = 2.8;
            c.strokeStyle = "#fff1ba";
            if (activeReveal === 1) c.stroke(activeRoute); else trace(c, path, activeReveal);
            c.restore();

            // Soft endpoint rings at S and G.
            c.save();
            c.strokeStyle = "rgba(255, 232, 162, 0.68)";
            c.lineWidth = 2;
            c.beginPath(); c.ellipse(sx, sy, 18, 9, 0, 0, TAU); c.stroke();
            c.beginPath(); c.ellipse(gx, gy, 18, 9, 0, 0, TAU); c.stroke();
            c.restore();

            // Pulse a small spark along the A* trail every 3 seconds.
            const cycle = clock % 3;
            if (!holdingOldPath && reveal === 1 && path.length > 1 && cycle < 1.6) {
                const p = cycle / 1.6;
                const t = p * (path.length - 1);
                const idx = Math.min(path.length - 2, Math.floor(t));
                const a = path[idx], b = path[idx + 1], f = t - idx;
                const colF = a[0] + (b[0] - a[0]) * f, rowF = a[1] + (b[1] - a[1]) * f;
                const sparkX = X(colF, rowF), sparkY = Y(colF, rowF);
                c.save();
                c.globalCompositeOperation = "lighter";
                c.globalAlpha = Math.sin(p * Math.PI) * .95;
                c.drawImage(bloom, sparkX - 18, sparkY - 18, 36, 36);
                c.fillStyle = "#ffffff";
                c.beginPath();
                c.arc(sparkX, sparkY, 3.2, 0, TAU);
                c.fill();
                c.restore();
            }
        } else if (duelAim) {
            const boss = s.enemies.find(e => e.role === "boss");
            const lockedBoss = boss && Math.hypot(duelAim.ax - boss.x, duelAim.ay - boss.y) < 0.05;
            const ax = X(duelAim.ax, duelAim.ay);
            const ay = Y(duelAim.ax, duelAim.ay) - (lockedBoss ? 68 : 0);
            c.save();
            c.strokeStyle = lockedBoss ? "#ff8b78" : "#ffe68a";
            c.lineWidth = lockedBoss ? 2.8 : 2.2;
            c.beginPath();
            c.arc(ax, ay, lockedBoss ? 20 : 14, 0, TAU);
            c.moveTo(ax - 26, ay); c.lineTo(ax - 9, ay);
            c.moveTo(ax + 9, ay); c.lineTo(ax + 26, ay);
            c.moveTo(ax, ay - 26); c.lineTo(ax, ay - 9);
            c.moveTo(ax, ay + 9); c.lineTo(ax, ay + 26);
            c.stroke();
            c.restore();
        }

        // Footstep tracks behind enemies on the floor.
        if (s.enemies.length && clock >= nextTrail) {
            nextTrail = clock + MAZE.trailInterval;
            trailUntil = clock + MAZE.trailLife;
            for (let i = 0; i < s.enemies.length; i++) {
                const enemy = s.enemies[i];
                const mark = trail[trailHead];
                trailHead = (trailHead + 1) % trail.length;
                mark.x = X(enemy.x, enemy.y); mark.y = Y(enemy.x, enemy.y) + 4; mark.time = clock;
            }
        }
        if (clock < trailUntil) {
            if (clock >= nextTrailPaint) {
                ink.clearRect(0, 0, tracks.width, tracks.height);
                for (let i = 0; i < trail.length; i++) {
                    const mark = trail[i];
                    const f = 1 - (clock - mark.time) / MAZE.trailLife;
                    if (f > 0) {
                        ink.globalAlpha = f * .4;
                        ink.drawImage(shadowStamp, (mark.x - 13) / 4, (mark.y - 5) / 4, 6.5, 2.5);
                    }
                }
                nextTrailPaint = clock + MAZE.trailInterval;
            }
            c.drawImage(tracks, 0, 0, LOGICAL_W, LOGICAL_H);
        }
        c.globalAlpha = 1;

        // Ground placement glow & expanding diamond ripples + invalid placement flash/shake.
        for (let i = 0; i < MAX_ANIMS; i++) {
            const a = anims[i];
            if (!a.active) continue;
            if (a.kind === "place") {
                const glowT = a.elapsed / POP_GLOW_S;
                if (glowT < 1) {
                    const r = 60 * easeOutCubic(glowT);
                    c.save();
                    c.globalCompositeOperation = "lighter";
                    c.globalAlpha = (1 - glowT) * .78;
                    c.drawImage(popGlow, a.cx - r, a.cy - r, r * 2, r * 2);
                    c.restore();
                }
                const ringT = a.elapsed / POP_RING_S;
                if (ringT < 1) {
                    c.save();
                    drawDiamondAt(c, a.cx, a.cy, 1 + 0.55 * easeOutCubic(ringT));
                    c.strokeStyle = "#ffe89e";
                    c.lineWidth = 3 * (1 - ringT * .5);
                    c.globalAlpha = (1 - ringT) * .85;
                    c.stroke();
                    c.restore();
                }
            } else if (a.kind === "invalid") {
                const u = a.elapsed / a.duration;
                const shakeX = Math.sin(u * Math.PI * 6) * 7 * (1 - u);
                const flash = 0.45 + 0.45 * Math.abs(Math.sin(u * Math.PI * 4));
                c.save();
                drawDiamondAt(c, a.cx + shakeX, a.cy, 1.04);
                c.fillStyle = "rgba(255, 62, 62, 0.38)";
                c.globalAlpha = (1 - u) * flash;
                c.fill();
                c.lineWidth = 3.5;
                c.strokeStyle = "#ff4e4e";
                c.stroke();
                c.restore();
            }
        }

        // Hover diamond outline + valid placement preview.
        if (cursor) {
            const valid = cursor.preview ? cursor.preview.valid : isTileOpenForHover(s, cursor.x, cursor.y);
            const bad = !valid;
            const invalidAnim = findActiveAnim("invalid", cursor.x, cursor.y);
            const hoverShakeX = invalidAnim
                ? Math.sin((invalidAnim.elapsed / invalidAnim.duration) * Math.PI * 6) * 7 * (1 - invalidAnim.elapsed / invalidAnim.duration)
                : 0;
            const hcx = X(cursor.x, cursor.y) + hoverShakeX;
            const hcy = Y(cursor.x, cursor.y);
            c.save();
            drawDiamondAt(c, hcx, hcy, 1);
            c.fillStyle = bad ? "rgba(255, 88, 88, 0.24)" : "rgba(121, 243, 174, 0.22)";
            c.fill();
            c.lineWidth = 3;
            c.strokeStyle = bad ? "#ff5f5f" : "#79f3ae";
            c.stroke();
            if (valid && cursor.preview?.valid) {
                if (preview !== cursor.preview) {
                    preview = cursor.preview;
                    previewLine = line(preview.path);
                }
                c.strokeStyle = "#88ffc4";
                c.lineWidth = 4;
                c.setLineDash(previewDash);
                c.stroke(previewLine);
                c.setLineDash(solid);
            }
            if (valid) {
                c.globalAlpha = .62;
                sprite(c, ghosts[selection][0], hcx, hcy + 6, 76, 62);
            }
            c.restore();
        }

        // 3. One depth-sorted list: walls (maps.json), towers, undoing towers, enemies, Kael & Pip.
        const lit = s.wave.current > 0;
        let slotCount = 0;

        if (s.walls) {
            for (let i = 0; i < s.walls.length && slotCount < MAX_RENDER_SLOTS; i++) {
                const w = s.walls[i];
                const slot = renderSlots[slotCount++];
                slot.kind = 4;
                slot.depth = w.col + w.row;
                slot.col = w.col;
                slot.row = w.row;
                slot.x = X(w.col, w.row);
                slot.y = Y(w.col, w.row);
                slot.ref = w;
                slot.anim = null;
            }
        }

        for (let i = 0; i < s.towers.length && slotCount < MAX_RENDER_SLOTS; i++) {
            const a = s.towers[i];
            const slot = renderSlots[slotCount++];
            slot.kind = 0;
            slot.depth = a.x + a.y;
            slot.col = a.x;
            slot.row = a.y;
            slot.x = X(a.x, a.y);
            slot.y = Y(a.x, a.y);
            slot.ref = a;
            slot.anim = findActiveAnim("place", a.x, a.y);
        }

        for (let i = 0; i < MAX_ANIMS && slotCount < MAX_RENDER_SLOTS; i++) {
            const a = anims[i];
            if (!a.active || a.kind !== "undo") continue;
            const slot = renderSlots[slotCount++];
            slot.kind = 1;
            slot.depth = a.col + a.row;
            slot.col = a.col;
            slot.row = a.row;
            slot.x = a.cx;
            slot.y = a.cy;
            slot.ref = null;
            slot.anim = a;
        }

        for (let i = 0; i < s.enemies.length && slotCount < MAX_RENDER_SLOTS; i++) {
            const e = s.enemies[i];
            const old = oldById.get(e.id) || e;
            const egx = old.x + (e.x - old.x) * mix;
            const egy = old.y + (e.y - old.y) * mix;
            const slot = renderSlots[slotCount++];
            slot.kind = 2;
            slot.depth = egx + egy;
            slot.x = X(egx, egy);
            slot.y = Y(egx, egy);
            slot.oldX = X(old.x, old.y);
            slot.ref = e;
            slot.anim = null;
        }

        happy = Math.max(0, happy - dt);
        worry = Math.max(0, worry - dt);
        kaelCast = Math.max(0, kaelCast - dt);
        if (sealed(cursor?.preview)) worry = 1;
        const duel = s.duel?.active ? s.duel : null;
        const prevDuel = prev.duel?.active ? prev.duel : duel;
        const kaelCol = duel
            ? prevDuel.kael.x + (duel.kael.x - prevDuel.kael.x) * mix
            : s.level.start[0] - 1.05;
        const kaelRow = duel
            ? prevDuel.kael.y + (duel.kael.y - prevDuel.kael.y) * mix
            : s.level.start[1] + 0.25;
        const kaelX = X(kaelCol, kaelRow), kaelY = Y(kaelCol, kaelRow);

        // Pip flies smoothly onto the hovered tile as a live BFS/A* scout, or rests beside Kael.
        const targetPipCol = duel ? kaelCol - 0.55 * (duel.kael.facing || 1) : (cursor ? cursor.x : kaelCol + 0.55);
        const targetPipRow = duel ? kaelRow - 0.35 : (cursor ? cursor.y : kaelRow - 0.55);
        const pipLerp = dt ? 1 - Math.exp(-9 * dt) : 0;
        if (!staticState || pipCol < -5) {
            pipCol = targetPipCol;
            pipRow = targetPipRow;
        } else {
            pipCol += (targetPipCol - pipCol) * pipLerp;
            pipRow += (targetPipRow - pipRow) * pipLerp;
        }
        pipValid = cursor ? (cursor.preview ? cursor.preview.valid : isTileOpenForHover(s, cursor.x, cursor.y)) : true;
        const pipBad = Boolean(cursor && !pipValid);
        const pipShakeX = (pipBad || worry > 0) ? Math.sin(clock * 32) * (pipBad ? 5 : worry * 7) : 0;
        const pipX = X(pipCol, pipRow) + pipShakeX;
        const pipY = Y(pipCol, pipRow) - (cursor ? 26 : 54) + Math.sin(clock * 4.2) * 4 - Math.abs(Math.sin(clock * 12)) * happy * 14;

        if (slotCount < MAX_RENDER_SLOTS) {
            const slot = renderSlots[slotCount++];
            slot.kind = 3;
            slot.depth = kaelCol + kaelRow;
            slot.x = kaelX;
            slot.y = kaelY;
            slot.ref = null;
            slot.anim = null;
        }

        if (slotCount < MAX_RENDER_SLOTS) {
            const slot = renderSlots[slotCount++];
            slot.kind = 5;
            slot.depth = pipCol + pipRow + 0.08;
            slot.x = pipX;
            slot.y = pipY;
            slot.oldX = pipBad ? 1 : (cursor ? 2 : 0);
            slot.ref = null;
            slot.anim = null;
        }

        // In-place insertion sort by (col + row), walls tie-break slightly behind towers on same cell.
        for (let i = 1; i < slotCount; i++) {
            const cur = renderSlots[i];
            let j = i - 1;
            while (j >= 0 && renderSlots[j].depth > cur.depth) {
                renderSlots[j + 1] = renderSlots[j];
                j--;
            }
            renderSlots[j + 1] = cur;
        }

        for (let i = 0; i < slotCount; i++) {
            const slot = renderSlots[i];
            if (slot.kind === 4) {
                const wallImg = art.get("wall:" + slot.ref.sprite);
                c.drawImage(wallImg, slot.x - WALL_ANCHOR_X, slot.y - WALL_ANCHOR_Y, WALL_SPRITE_W, WALL_SPRITE_H);
            } else if (slot.kind === 0) {
                const a = slot.ref;
                const kick = Math.max(0, (recoil.get(a.y * COLS + a.x) || 0) - clock);
                const images = towerImages[a.type];
                let popY = 0, popScale = 1, popAlpha = 1;
                if (slot.anim && slot.anim.elapsed < POP_RISE_S) {
                    const u = slot.anim.elapsed / POP_RISE_S;
                    const eased = easeOutBack(u);
                    popY = 24 * (1 - eased);
                    popScale = 0.6 + 0.4 * eased;
                    popAlpha = Math.min(1, u * 2.2);
                }
                c.save();
                const hasTimer = typeof a.ttl === "number" && typeof a.max_ttl === "number" && a.max_ttl > 0 && a.ttl < a.max_ttl;
                const expiringFlicker = hasTimer && a.ttl <= 2.5 ? 0.62 + 0.38 * Math.abs(Math.sin(clock * 16)) : 1;
                c.globalAlpha = popAlpha * expiringFlicker;
                shadow(c, slot.x, slot.y + 4, 22 * popScale);
                if (tiers.has(a.type) || a.level > 1) c.drawImage(bloom, slot.x - 36, slot.y - 52, 72, 64);
                sprite(c, images[Number(lit)], slot.x, slot.y + 6 + popY, (76 - kick * 52) * popScale, 62 * popScale);
                if (hasTimer) {
                    const ratio = Math.max(0, Math.min(1, a.ttl / a.max_ttl));
                    const barW = 34, barH = 4;
                    const barX = slot.x - barW / 2, barY = slot.y + 10;
                    c.globalAlpha = 0.92;
                    c.fillStyle = "rgba(10, 18, 16, 0.85)";
                    c.fillRect(barX - 1, barY - 1, barW + 2, barH + 2);
                    c.fillStyle = a.ttl <= 3.5 ? "#ff6b57" : a.ttl <= 7 ? "#f4bd58" : "#ffe694";
                    c.fillRect(barX, barY, barW * ratio, barH);
                }
                c.restore();
            } else if (slot.kind === 1) {
                const anim = slot.anim;
                const u = anim.elapsed / anim.duration;
                const ease = u * u;
                const sinkY = 24 * ease;
                const shrink = 1 - 0.4 * ease;
                const alpha = 1 - u;
                c.save();
                c.globalAlpha = alpha;
                shadow(c, slot.x, slot.y + 4, 22 * shrink);
                sprite(c, towerImages[anim.towerType][Number(lit)], slot.x, slot.y + 6 + sinkY, 76 * shrink, 62 * shrink);
                c.restore();
            } else if (slot.kind === 2) {
                const e = slot.ref;
                const cycleFrames = walkers[e.type], phase = clock * 9 + e.id;
                const bob = cycleFrames.length === 1 ? Math.sin(phase) * 2.5 : 0;
                const img = cycleFrames[Math.floor(phase) % cycleFrames.length];
                const baseH = e.type === "blight_golem" ? 86 : 52;
                const scaleFactor = e.role === "mini" ? .75 : e.role === "boss" ? (duel ? 1.62 : 1.42) : 1;
                const height = baseH * scaleFactor * (1 + bob * .009);
                const width = height * (img.width / Math.max(1, img.height)) * (1 - bob * .018);
                if (duel && e.role === "boss") {
                    // Dramatic pulsing arena ring beneath the Elder Blight Golem so he stands out clearly
                    const ringPulse = 1 + 0.08 * Math.sin(clock * 4.2);
                    c.save();
                    c.strokeStyle = e.enraged ? "#ff6856" : "#d8a8ff";
                    c.lineWidth = 3;
                    c.globalAlpha = 0.78;
                    c.beginPath();
                    c.ellipse(slot.x, slot.y + 4, 48 * ringPulse, 22 * ringPulse, 0, 0, TAU);
                    c.stroke();
                    c.globalCompositeOperation = "lighter";
                    c.globalAlpha = 0.45;
                    c.drawImage(scoutBad, slot.x - 66, slot.y - 44, 132, 88);
                    c.restore();
                }
                c.drawImage(shadowStamp, slot.x - 20 * scaleFactor, slot.y - 4, 40 * scaleFactor, 15 * scaleFactor);
                if (e.enraged) {
                    c.save();
                    c.globalCompositeOperation = "lighter";
                    c.globalAlpha = .55;
                    c.drawImage(bloom, slot.x - 44 * scaleFactor, slot.y - 68 * scaleFactor, 88 * scaleFactor, 88 * scaleFactor);
                    c.restore();
                }
                if (slot.oldX > slot.x) {
                    c.save();
                    c.translate(slot.x, slot.y + 4 + bob);
                    c.scale(-1, 1);
                    c.drawImage(img, -width / 2, -height, width, height);
                    c.restore();
                } else {
                    c.drawImage(img, slot.x - width / 2, slot.y + 4 + bob - height, width, height);
                }
                const isBeast = e.type === "blight_golem" || e.role === "boss" || e.role === "mini";
                if (isBeast || e.hp < e.max_hp) {
                    const barW = isBeast ? 82 : 42;
                    const barH = isBeast ? 7 : 5;
                    const barY = slot.y - height - (isBeast ? 10 : 5);
                    const pct = Math.max(0, Math.min(1, e.hp / Math.max(1, e.max_hp)));
                    c.save();
                    c.fillStyle = "rgba(10, 18, 16, 0.9)";
                    c.fillRect(slot.x - barW / 2 - 1, barY - 1, barW + 2, barH + 2);
                    c.fillStyle = e.enraged ? "#ff6856" : pct > 0.5 ? "#9ae878" : "#f4bd58";
                    c.fillRect(slot.x - barW / 2, barY, barW * pct, barH);
                    if (isBeast) {
                        const hpLabel = `${Math.ceil(e.hp)} / ${Math.round(e.max_hp)}`;
                        c.font = "700 12px system-ui, sans-serif";
                        c.textAlign = "center";
                        c.lineWidth = 3;
                        c.strokeStyle = "#08120f";
                        c.strokeText(hpLabel, slot.x, barY - 4);
                        c.fillStyle = "#fff1c2";
                        c.fillText(hpLabel, slot.x, barY - 4);
                    }
                    c.restore();
                }
            } else if (slot.kind === 3) {
                const castBounce = kaelCast > 0 ? Math.sin((kaelCast / 0.55) * Math.PI) * 8 : 0;
                const idleBob = Math.sin(clock * 2.4) * 1.8;
                const facing = duel?.kael?.facing ?? 1;
                const invulnBlink = duel?.kael?.invuln && Math.floor(clock * 18) % 2 === 0;
                shadow(c, slot.x, slot.y + 6, 32);
                if (kaelCast > 0 || lit || duel) {
                    c.save();
                    c.globalCompositeOperation = "lighter";
                    c.globalAlpha = kaelCast > 0 ? .55 * (kaelCast / 0.55) : duel ? .34 : .22;
                    c.drawImage(bloom, slot.x - 24, slot.y - 118 - castBounce, 96, 96);
                    c.restore();
                }
                c.save();
                if (invulnBlink) c.globalAlpha = 0.45;
                c.translate(slot.x, 0);
                c.scale(-facing, 1);
                sprite(c, art.get("kael"), 0, slot.y + 8 - castBounce + idleBob, 138, 120);
                c.restore();
                if (duel) {
                    c.save();
                    c.strokeStyle = "#6bf0b4";
                    c.lineWidth = 2.4;
                    c.globalAlpha = 0.75;
                    c.beginPath();
                    c.ellipse(slot.x, slot.y + 6, 30, 14, 0, 0, TAU);
                    c.stroke();
                    c.restore();
                    const kw = 58;
                    const kpct = Math.max(0, Math.min(1, duel.kael.hp / Math.max(1, duel.kael.max_hp)));
                    const ky = slot.y - 134;
                    c.save();
                    c.fillStyle = "rgba(8, 18, 15, 0.9)";
                    c.fillRect(slot.x - kw / 2 - 1, ky - 1, kw + 2, 7);
                    c.fillStyle = "#6bf0b4";
                    c.fillRect(slot.x - kw / 2, ky, kw * kpct, 5);
                    c.restore();
                }
            } else {
                // Pip (kind === 5): active scout with valid/invalid aura
                const stateMode = slot.oldX;
                c.save();
                c.globalCompositeOperation = "lighter";
                if (stateMode === 1) {
                    c.globalAlpha = .62;
                    c.drawImage(scoutBad, slot.x - 28, slot.y - 42, 56, 56);
                } else if (stateMode === 2) {
                    c.globalAlpha = .58;
                    c.drawImage(scoutGood, slot.x - 28, slot.y - 42, 56, 56);
                } else {
                    c.globalAlpha = .42;
                    c.drawImage(bloom, slot.x - 24, slot.y - 40, 48, 48);
                }
                c.restore();
                sprite(c, art.get("pip"), slot.x, slot.y, 44, 44);
            }
        }

        // Projectiles and impact particles (tucked inside the front rim).
        let count = 0;
        for (let pass = 0; pass < 2; pass++) for (let i = 0; i < pool.length; i++) {
            const p = pool[i];
            if (p.ttl <= 0 || (p.kind === "shot") !== (pass === 0)) continue;
            count++;
            p.ttl = Math.max(0, p.ttl - dt);
            const f = 1 - p.ttl / p.life;
            c.globalAlpha = 1 - f;
            if (pass === 0) {
                const x = p.x + (p.dx - p.x) * f, y = p.y + (p.dy - p.y) * f;
                c.strokeStyle = colors[p.label];
                c.lineWidth = 3.5;
                c.beginPath();
                c.moveTo(x - (p.dx - p.x) * .22, y - (p.dy - p.y) * .22);
                c.lineTo(x, y);
                c.stroke();
                const fx = p.label === "ember_brazier" ? "ember" : p.label === "frost_bell" ? "shard" : "spark";
                c.drawImage(art.get(fx), x - 7, y - 7, 14, 14);
                if (dt && p.label === "ember_brazier") emit("smoke", x, y, 1);
            } else if (p.kind === "firefly") {
                p.x += (p.vx + Math.sin(clock * 11 + p.dx) * 18) * dt;
                p.y += p.vy * dt;
                c.save();
                c.globalCompositeOperation = "lighter";
                c.globalAlpha = (1 - f) * .95;
                c.drawImage(bloom, p.x - p.size, p.y - p.size, p.size * 2, p.size * 2);
                c.fillStyle = "#fff8cc";
                c.beginPath();
                c.arc(p.x, p.y, 1.8, 0, TAU);
                c.fill();
                c.restore();
            } else {
                p.x += p.vx * dt;
                p.y += p.vy * dt;
                if (p.kind === "number") {
                    c.font = "bold 19px Georgia";
                    c.fillStyle = "#fff2cb";
                    c.fillText(p.label, p.x, p.y);
                } else {
                    c.drawImage(art.get(p.kind), p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
                }
            }
        }
        c.globalAlpha = 1;

        // Duel Spirit Bolts & Boss Blight Orbs.
        if (duel) {
            c.save();
            c.globalCompositeOperation = "lighter";
            for (let i = 0; i < duel.bolts.length; i++) {
                const b = duel.bolts[i];
                const bx = X(b.x, b.y), by = Y(b.x, b.y) - 24;
                c.drawImage(popGlow, bx - 22, by - 22, 44, 44);
                c.fillStyle = "#fff7c8";
                c.beginPath();
                c.arc(bx, by, 5.5, 0, TAU);
                c.fill();
            }
            for (let i = 0; i < duel.boss_orbs.length; i++) {
                const o = duel.boss_orbs[i];
                const ox = X(o.x, o.y), oy = Y(o.x, o.y) - 20;
                c.drawImage(scoutBad, ox - 24, oy - 24, 48, 48);
                c.fillStyle = "#ff5c7c";
                c.beginPath();
                c.arc(ox, oy, 6.5, 0, TAU);
                c.fill();
            }
            c.restore();
        }

        // 4. Front stone rim overlay (with shrine behind or in front as configured).
        let shrineLightX = gx, shrineLightY = gy;
        if (landmarks?.shrine?.behindRim) {
            const pt = drawLandmarkShrine(landmarks.shrine, gx, gy);
            shrineLightX = pt.x; shrineLightY = pt.y;
        }
        c.drawImage(art.get("front_rim" + s.level.id), 0, 0, LOGICAL_W, LOGICAL_H);
        if (landmarks?.gate?.behindRim === false) drawLandmarkGate(landmarks.gate);
        if (landmarks?.shrine && !landmarks.shrine.behindRim) {
            const pt = drawLandmarkShrine(landmarks.shrine, gx, gy);
            shrineLightX = pt.x; shrineLightY = pt.y;
        }

        // 5. Fog, bloom/glow, fireflies, vignette, and debug overlay.
        for (let i = 0; i < (reduced ? 0 : swarms.length); i++) {
            c.globalAlpha = .58 + .26 * Math.sin(clock * 1.3 + i * 2);
            c.drawImage(swarms[i], Math.sin(clock * .42 + i) * 12, Math.cos(clock * .35 + i) * 9, LOGICAL_W, LOGICAL_H);
        }
        c.fillStyle = "#fae9ba"; c.globalAlpha = .5;
        for (let i = 0; i < (reduced ? 0 : 24); i++) {
            const a = flies[i];
            c.fillRect((a.x + clock * 7) % LOGICAL_W, a.y + Math.sin(clock * .52 + a.seed) * 9, 2, 3);
        }
        c.globalAlpha = 1;

        if (now >= nextLight || lit !== lastLit || s.towers !== lastLightTowers || duel) {
            nextLight = now + 1000 / 12;
            lastLit = lit;
            lastLightTowers = s.towers;
            night.globalAlpha = 1; night.globalCompositeOperation = "source-over";
            night.clearRect(0, 0, LOGICAL_W / 2, LOGICAL_H / 2);
            night.fillStyle = "#0c17241a";
            night.fillRect(0, 0, LOGICAL_W / 2, LOGICAL_H / 2);
            night.globalCompositeOperation = "destination-out";
            lighting(shrineLightX, shrineLightY, s.level.id === 2 ? 195 + 14 * Math.sin(clock * 3.1) : 175, .98);
            lighting(kaelX + 18, kaelY - 62, lit || kaelCast > 0 || duel ? 145 : 110, .92);
            lighting(pipX, pipY - 14, cursor ? 105 : 85, .95);
            if (duel) {
                for (let i = 0; i < s.enemies.length; i++) {
                    const be = s.enemies[i];
                    if (be.role === "boss") lighting(X(be.x, be.y), Y(be.x, be.y) - 48, 220, 1.0);
                }
            }
            if (lit) for (let i = 0; i < s.towers.length; i++) {
                const a = s.towers[i];
                lighting(X(a.x, a.y), Y(a.x, a.y) - 10, 125 + 4 * Math.sin(clock * 6 + a.x), .95);
            }
        }
        c.drawImage(darkness, 0, 0, LOGICAL_W, LOGICAL_H);
        c.globalCompositeOperation = "lighter";
        c.globalAlpha = .3;
        c.drawImage(bloom, shrineLightX - 65, shrineLightY - 65, 130, 130);
        c.drawImage(bloom, pipX - 28, pipY - 42, 56, 56);
        if (lit) for (let i = 0; i < s.towers.length; i++) {
            const a = s.towers[i];
            const tx = X(a.x, a.y), ty = Y(a.x, a.y);
            c.globalAlpha = .25 + .05 * Math.sin(clock * 5 + a.x);
            c.drawImage(bloom, tx - 36, ty - 60, 72, 72);
        }
        c.globalCompositeOperation = "source-over";
        c.globalAlpha = .035;
        for (let i = 0; i < (reduced ? 0 : 4); i++) {
            c.drawImage(mist, ((clock * (8 + i) + i * 490) % 2200) - 450, 160 + i * 170, 660, 110);
        }
        c.globalAlpha = 1;
        c.drawImage(shade, 0, 0, LOGICAL_W, LOGICAL_H);

        const clearPhase = (clock - clear) / MAZE.roundFade;
        if (clearPhase < 1) {
            c.fillStyle = "#ffcf71";
            c.globalAlpha = .32 * Math.sin(clearPhase * Math.PI);
            c.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
            c.globalAlpha = 1;
        }

        if (debugGrid) drawDebugGrid(s);
        else lastDebugKey = "";

        c.restore();

        if (now - fpsAt >= 500) {
            const measured = frames * 1000 / (now - fpsAt);
            if (fpsAt && measured < refreshRate * .88) slowWindows++;
            else slowWindows = 0;
            if (slowWindows >= 2 && quality > .55) {
                quality = Math.max(.55, quality * .8);
                slowWindows = 0;
            }
            debug.textContent = Math.round(measured) + " FPS · " + (count + (reduced ? 0 : flies.length + 24)) + " particles";
            fpsAt = now;
            frames = 0;
        }
    }

    draw.events = events;
    draw.stopped = () => performance.now() < stopUntil;
    draw.reset = () => {
        resetCamera();
        growth = clock;
        edit = null;
        editElapsed = 0;
        oldRoute = null;
        lastDebugKey = "";
        for (let i = 0; i < MAX_ANIMS; i++) anims[i].active = false;
        gate = clear = trailUntil = -Infinity;
        for (let i = 0; i < trail.length; i++) trail[i].time = -Infinity;
        staticState = lastState = null;
        tiers.clear();
        recoil.clear();
        happy = worry = shake = stopUntil = kaelCast = 0;
        pipCol = -10; pipRow = 8.8; pipValid = true;
        for (let i = 0; i < pool.length; i++) pool[i].ttl = 0;
    };
    return draw;
}
