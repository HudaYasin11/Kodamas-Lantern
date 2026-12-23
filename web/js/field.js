export const LOGICAL_W = 1600;
export const LOGICAL_H = 1000;
export const TILE_W = 80;
export const TILE_H = 36;
export const BOARD_TOP_CORNER = Object.freeze({ x: 670, y: 416 });
export const CELL_CENTER_Y_BASE = 434;
export const COLS = 16;
export const ROWS = 10;

export const WALL_SPRITE_W = 160;
export const WALL_SPRITE_H = 150;
export const WALL_ANCHOR_X = 80;
export const WALL_ANCHOR_Y = 104;

export const GATE_PLACEMENT = Object.freeze({ x: 42, y: 218, w: 382 });
export const SHRINE_PLACEMENT = Object.freeze({ offsetX: 36, footRatio: 0.72, height: 240 });
export const SHRINE2_PLACEMENT = Object.freeze({
    offsetX: 65, offsetY: -4, height: 260, ballNormX: 0.6098, ballNormY: 0.5244,
});
export const SHRINE3_PLACEMENT = Object.freeze({
    heartNormX: 0.5288, heartNormY: 0.6812,
});

export const LEVEL_LANDMARKS = Object.freeze({
    1: {
        gate: { enabled: true, x: -35, y: 195, size: 414, flip: false, behindRim: true },
        shrine: { sprite: "none", x: 1120, y: 420, size: 280, flip: false, behindRim: false },
    },
    2: {
        gate: { enabled: true, x: -9, y: 192, size: 414, flip: false, behindRim: true },
        shrine: { sprite: "shrine2", x: 1222, y: 508, size: 260, flip: false, behindRim: false },
    },
    3: {
        gate: { enabled: true, x: -7, y: 243, size: 420, flip: false, behindRim: true },
        shrine: { sprite: "shrine3", x: 1035, y: 76, size: 640, flip: false, behindRim: false },
    },
});

const HALF_W = TILE_W / 2;
const HALF_H = TILE_H / 2;

export function cellCenter(col, row) {
    return {
        x: BOARD_TOP_CORNER.x + (col - row) * HALF_W,
        y: CELL_CENTER_Y_BASE + (col + row) * HALF_H,
    };
}

export const worldX = (col, row) => BOARD_TOP_CORNER.x + (col - row) * HALF_W;
export const worldY = (col, row) => CELL_CENTER_Y_BASE + (col + row) * HALF_H;

export function cellVertices(col, row) {
    const cx = worldX(col, row);
    const cy = worldY(col, row);
    return [
        [cx, cy - HALF_H],
        [cx + HALF_W, cy],
        [cx, cy + HALF_H],
        [cx - HALF_W, cy],
    ];
}

export function traceDiamond(ctx, col, row) {
    const cx = worldX(col, row);
    const cy = worldY(col, row);
    ctx.beginPath();
    ctx.moveTo(cx, cy - HALF_H);
    ctx.lineTo(cx + HALF_W, cy);
    ctx.lineTo(cx, cy + HALF_H);
    ctx.lineTo(cx - HALF_W, cy);
    ctx.closePath();
}

export function screenToCell(x, y) {
    const u = (x - BOARD_TOP_CORNER.x) / HALF_W;
    const v = (y - BOARD_TOP_CORNER.y) / HALF_H;
    const col = Math.floor((u + v) / 2);
    const row = Math.floor((v - u) / 2);
    return col >= 0 && col < COLS && row >= 0 && row < ROWS ? { x: col, y: row } : null;
}

export function screenToTileFloat(x, y) {
    const u = (x - BOARD_TOP_CORNER.x) / HALF_W;
    const v = (y - BOARD_TOP_CORNER.y) / HALF_H;
    return {
        x: Math.max(-0.5, Math.min(COLS - 0.5, (u + v) / 2 - 0.5)),
        y: Math.max(-0.5, Math.min(ROWS - 0.5, (v - u) / 2 - 0.5)),
    };
}

export function viewportFit(width, height) {
    const scale = Math.min(width / LOGICAL_W, height / LOGICAL_H);
    const offsetX = (width - LOGICAL_W * scale) / 2;
    const offsetY = (height - LOGICAL_H * scale) / 2;
    return { scale, offsetX, offsetY };
}

export const CAMERA = {
    zoom: 1,
    cx: LOGICAL_W * 0.5,
    cy: LOGICAL_H * 0.5,
    targetZoom: 1,
    targetCx: LOGICAL_W * 0.5,
    targetCy: LOGICAL_H * 0.5,
};

export const CAMERA_VIEWS = Object.freeze({
    overview: { zoom: 1.0, cx: 800, cy: 500 },
    front: { zoom: 1.85, cx: 820, cy: 655 },
    rear: { zoom: 1.85, cx: 660, cy: 380 },
    gate: { zoom: 1.9, cx: 430, cy: 495 },
    shrine: { zoom: 1.85, cx: 1170, cy: 485 },
});

export function clampCamera(zoom, cx, cy) {
    const z = Math.max(1, Math.min(2.6, zoom));
    const hw = (LOGICAL_W * 0.5) / z;
    const hh = (LOGICAL_H * 0.5) / z;
    return {
        zoom: z,
        cx: Math.max(hw, Math.min(LOGICAL_W - hw, cx)),
        cy: Math.max(hh, Math.min(LOGICAL_H - hh, cy)),
    };
}

export function setCameraTarget(zoom, cx, cy) {
    const next = clampCamera(zoom, cx, cy);
    CAMERA.targetZoom = next.zoom;
    CAMERA.targetCx = next.cx;
    CAMERA.targetCy = next.cy;
    return next;
}

export function resetCamera() {
    CAMERA.zoom = CAMERA.targetZoom = 1;
    CAMERA.cx = CAMERA.targetCx = LOGICAL_W * 0.5;
    CAMERA.cy = CAMERA.targetCy = LOGICAL_H * 0.5;
}

export function stepCamera(dt) {
    const k = dt > 0 ? 1 - Math.exp(-13 * dt) : 1;
    CAMERA.zoom += (CAMERA.targetZoom - CAMERA.zoom) * k;
    CAMERA.cx += (CAMERA.targetCx - CAMERA.cx) * k;
    CAMERA.cy += (CAMERA.targetCy - CAMERA.cy) * k;
    if (Math.abs(CAMERA.targetZoom - CAMERA.zoom) < 0.001) CAMERA.zoom = CAMERA.targetZoom;
    if (Math.abs(CAMERA.targetCx - CAMERA.cx) < 0.1) CAMERA.cx = CAMERA.targetCx;
    if (Math.abs(CAMERA.targetCy - CAMERA.cy) < 0.1) CAMERA.cy = CAMERA.targetCy;
}

export function applyCameraTransform(ctx, width, height) {
    const { scale, offsetX, offsetY } = viewportFit(width, height);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.translate(offsetX + (LOGICAL_W * 0.5) * scale, offsetY + (LOGICAL_H * 0.5) * scale);
    ctx.scale(scale * CAMERA.zoom, scale * CAMERA.zoom);
    ctx.translate(-CAMERA.cx, -CAMERA.cy);
    return { scale, offsetX, offsetY };
}

export function clientToLogical(canvas, clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const { scale, offsetX, offsetY } = viewportFit(rect.width, rect.height);
    if (!scale) return { x: -1, y: -1 };
    const lx0 = (clientX - rect.left - offsetX) / scale;
    const ly0 = (clientY - rect.top - offsetY) / scale;
    return {
        x: CAMERA.cx + (lx0 - LOGICAL_W * 0.5) / CAMERA.zoom,
        y: CAMERA.cy + (ly0 - LOGICAL_H * 0.5) / CAMERA.zoom,
    };
}

export function logicalToClient(canvas, lx, ly) {
    const rect = canvas.getBoundingClientRect();
    const { scale, offsetX, offsetY } = viewportFit(rect.width, rect.height);
    const lx0 = LOGICAL_W * 0.5 + (lx - CAMERA.cx) * CAMERA.zoom;
    const ly0 = LOGICAL_H * 0.5 + (ly - CAMERA.cy) * CAMERA.zoom;
    return {
        x: rect.left + offsetX + lx0 * scale,
        y: rect.top + offsetY + ly0 * scale,
    };
}
