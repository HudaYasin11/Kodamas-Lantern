import { cellCenter, logicalToClient } from "./field.js?v=3d22";

// Durations in seconds.
export const MAZE = Object.freeze({
    ripple: .052, rise: .38, terrain: 0, drawPath: .58, explore: .52, reroute: .48,
    drop: .48, ring: .75, lift: .66, refund: .88, stagger: .035, sealPulse: .48,
    gatePulse: .55, trailInterval: .14, trailLife: .9, roundPan: 1.35,
    roundCard: 1.6, roundFade: 1.15, nextLevel: 2.1, tutorialStart: 2.15, lesson: 2.1,
});
export const unit = n => Math.min(1, Math.max(0, n));
export const sealed = p => p && !p.valid && /seal|trap/.test(p.reason);

export function refundOrbs(canvas, x, y) {
    const field = canvas.getBoundingClientRect();
    const hud = document.querySelector("#essence").getBoundingClientRect();
    const center = cellCenter(x, y);
    const origin = logicalToClient(canvas, center.x, center.y);
    const sx = origin.x || field.left, sy = origin.y || field.top;
    const dx = hud.left + hud.width / 2 - sx, dy = hud.top + hud.height / 2 - sy;
    for (let i = 0; i < 7; i++) {
        const orb = document.createElement("i");
        orb.className = "essence-orb"; orb.setAttribute("aria-hidden", "true");
        orb.style.left = sx + "px"; orb.style.top = sy + "px"; document.body.append(orb);
        const flight = orb.animate([
            { transform: "translate(0,0) scale(.5)", opacity: 0 },
            { transform: `translate(${(i - 3) * 9}px,-24px)`, opacity: 1, offset: .2 },
            { transform: `translate(${dx}px,${dy}px) scale(.45)`, opacity: 0 },
        ], { duration: MAZE.refund * 1000, delay: i * MAZE.stagger * 1000, easing: "ease-in" });
        flight.onfinish = flight.oncancel = () => orb.remove();
    }
}

export function trace(c, path, fraction) {
    if (!path.length || fraction <= 0) return;
    const steps = unit(fraction) * (path.length - 1), last = Math.floor(steps);
    const p0 = cellCenter(path[0][0], path[0][1]);
    c.beginPath(); c.moveTo(p0.x, p0.y);
    for (let i = 1; i <= last; i++) {
        const pt = cellCenter(path[i][0], path[i][1]);
        c.lineTo(pt.x, pt.y);
    }
    if (last + 1 < path.length) {
        const a = path[last], b = path[last + 1], f = steps - last;
        const pt = cellCenter(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f);
        c.lineTo(pt.x, pt.y);
    }
    c.stroke();
}

export function roundCamera(canvas) {
    canvas.animate([
        { transform: "scale(1.06) translateX(2%)" },
        { transform: "scale(1.03) translateX(-1%)", offset: .6 },
        { transform: "none" },
    ], { duration: MAZE.roundPan * 1000, easing: "ease-in-out" });
}

export function roundCard(text) {
    const card = document.querySelector("#round-card");
    card.textContent = text;
    card.getAnimations().forEach(a => a.cancel());
    card.animate([
        { opacity: 0 },
        { opacity: 1, offset: .18 },
        { opacity: 1, offset: .72 },
        { opacity: 0 },
    ], { duration: MAZE.roundCard * 1000 });
}
