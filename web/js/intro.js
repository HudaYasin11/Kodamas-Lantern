import {halo} from "./assets.js?v=3d22";

const W = 1600;
const H = 900;

export const TIMING = Object.freeze({
    duration: 18.5,
    scene0End: 5.0,
    scene1End: 8.0,
    scene2End: 11.0,
    scene3End: 16.5,
    crossfade: 0.7,
    blackFadeIn: 2.0,
    gridPushStart: 14.5,
    flashStart: 16.5,
    titleFadeOutStart: 18.0,
    pullback: 1.8,
    menuFade: 0.65,
});

const SCENES = [
    {id: "valley-mist", key: "intro_scene_0", fallback: "intro_layer_0", altFallback: "intro_layer_1", gifDefault: "backgrounds/intro/valley-mist.gif", start: 0.0, end: 5.0},
    {id: "heart-tree", key: "intro_scene_1", fallback: "intro_layer_4", altFallback: "intro_layer_2", gifDefault: "backgrounds/intro/heart-tree.gif", start: 5.0, end: 8.0},
    {id: "torii-spirits", key: "intro_scene_2", fallback: "intro_layer_5", altFallback: "intro_layer_3", gifDefault: "backgrounds/intro/torii-spirits.gif", start: 8.0, end: 11.0},
    {id: "kael-pip", key: "intro_scene_3", fallback: "golden_spark_scene", altFallback: "intro_layer_6", gifDefault: "backgrounds/intro/kael-pip.gif", start: 11.0, end: 16.5},
];

const CAPTIONS = [
    {start: 0.45, end: 4.8, text: "Beyond the valley mist, an ancient forest breathes in silence."},
    {start: 5.05, end: 7.85, text: "Only the Heart-Tree Shrine keeps its last golden light alive."},
    {start: 8.05, end: 10.85, text: "From the Cursed Torii Gate, dark spirits surge into the night."},
    {start: 11.15, end: 16.1, text: "Kael and Pip bear the flame. Carve the maze — never seal the path."},
];

const PENTATONIC_BELLS = [
    {t: 11.3, hz: 523.25, gain: 0.065},
    {t: 12.1, hz: 587.33, gain: 0.07},
    {t: 12.9, hz: 659.25, gain: 0.075},
    {t: 13.7, hz: 783.99, gain: 0.085},
    {t: 14.5, hz: 880.00, gain: 0.095},
    {t: 15.2, hz: 1046.50, gain: 0.11},
    {t: 15.9, hz: 1174.66, gain: 0.12},
    {t: 16.5, hz: 1567.98, gain: 0.14},
];

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smoothstep = (a, b, x) => {
    const t = clamp01((x - a) / (b - a));
    return t * t * (3 - 2 * t);
};

async function resolveSceneUrls(signal) {
    let manifest = {};
    try {
        const resp = await fetch(new URL("../assets/manifest.json", import.meta.url), {
            signal,
            cache: "no-store",
        });
        if (resp.ok) manifest = await resp.json();
    } catch { /* Fall back to default scene GIF paths. */ }
    return SCENES.map((s) => {
        const rel = manifest[s.key] || s.gifDefault;
        return new URL("../assets/" + rel, import.meta.url).href;
    });
}

class GifFramePlayer {
    constructor(url, fallbackImg, signal) {
        this.staticImg = fallbackImg || null;
        this.frames = [];
        this.ready = false;
        this.totalDuration = 0;
        this.decoder = null;
        this.liveImg = null;
        this.disposed = false;
        this.readyPromise = Promise.resolve();
        if (url && /\.gif(\?|#|$)/i.test(url)) {
            if (typeof ImageDecoder !== "undefined") {
                this.readyPromise = this.loadGif(url, signal);
            } else {
                this.mountLiveGif(url);
            }
        }
    }

    mountLiveGif(url) {
        const img = new Image();
        img.decoding = "async";
        img.src = url;
        img.alt = "";
        img.setAttribute("aria-hidden", "true");
        Object.assign(img.style, {
            position: "fixed",
            left: "0",
            top: "0",
            width: "2px",
            height: "2px",
            opacity: "0.001",
            pointerEvents: "none",
            zIndex: "-1",
        });
        document.body.appendChild(img);
        this.liveImg = img;
    }

    async loadGif(url, signal) {
        try {
            const resp = await fetch(url, {signal, cache: "no-store"});
            if (!resp.ok || this.disposed) return;
            const buffer = await resp.arrayBuffer();
            if (this.disposed) return;
            const decoder = new ImageDecoder({data: buffer, type: "image/gif"});
            this.decoder = decoder;
            await decoder.tracks.ready;
            const track = decoder.tracks.selectedTrack;
            const count = Math.min(track?.frameCount || 1, 240);
            if (count <= 1) {
                decoder.close();
                this.decoder = null;
                return;
            }
            let total = 0;
            for (let i = 0; i < count && !this.disposed; i++) {
                const res = await decoder.decode({frameIndex: i});
                const durUs = res.image.duration ?? 100000;
                const durSec = durUs < 20000 ? 0.1 : durUs / 1e6;
                const bitmap = await createImageBitmap(res.image);
                res.image.close();
                if (this.disposed) {
                    bitmap.close();
                    break;
                }
                total += durSec;
                this.frames.push({bitmap, until: total});
                this.totalDuration = total;
            }
            this.ready = !this.disposed && this.frames.length > 0;
            decoder.close();
            this.decoder = null;
        } catch {
            // Static image fallback stays active if GIF fetch/decode is aborted or unsupported.
        }
    }

    frameAt(localElapsedSec) {
        if (this.frames.length) {
            if (!this.ready) return this.frames[this.frames.length - 1].bitmap;
            const loopT = this.totalDuration > 0 ? (Math.max(0, localElapsedSec) % this.totalDuration) : 0;
            for (let i = 0; i < this.frames.length; i++) {
                if (loopT <= this.frames[i].until) return this.frames[i].bitmap;
            }
            return this.frames[this.frames.length - 1].bitmap;
        }
        if (this.liveImg?.complete && this.liveImg.naturalWidth > 0) return this.liveImg;
        return this.staticImg;
    }

    dispose() {
        this.disposed = true;
        try {
            this.decoder?.close();
        } catch { /* ignore already-closed decoder */ }
        this.decoder = null;
        for (const f of this.frames) {
            try { f.bitmap.close(); } catch { /* ignore */ }
        }
        this.frames = [];
        if (this.liveImg) {
            this.liveImg.remove();
            this.liveImg.src = "";
            this.liveImg = null;
        }
    }
}

function drawCover(ctx, source, zoom = 1, panX = 0, panY = 0, alpha = 1) {
    if (!source || alpha <= 0.002) return;
    const sw = source.naturalWidth || source.videoWidth || source.width || W;
    const sh = source.naturalHeight || source.videoHeight || source.height || H;
    if (!sw || !sh) return;
    const coverScale = Math.max(W / sw, H / sh) * zoom;
    const dw = sw * coverScale;
    const dh = sh * coverScale;
    const dx = (W - dw) * 0.5 + panX;
    const dy = (H - dh) * 0.5 + panY;
    ctx.save();
    ctx.globalAlpha = clamp01(alpha);
    ctx.drawImage(source, dx, dy, dw, dh);
    ctx.restore();
}

function drawAccentSprite(ctx, img, x, y, w, h, alpha, flip = false) {
    if (!img || alpha <= 0.005) return;
    ctx.save();
    ctx.globalAlpha = clamp01(alpha);
    ctx.translate(x, y);
    if (flip) ctx.scale(-1, 1);
    ctx.drawImage(img, -w * 0.5, -h * 0.5, w, h);
    ctx.restore();
}

function createFireflies(count) {
    return Array.from({length: count}, (_, i) => ({
        x: ((i * 227) % (W - 120)) + 60,
        y: ((i * 151) % (H - 180)) + 80,
        vx: ((i % 7) - 3) * 7.5,
        vy: -14 - (i % 5) * 6,
        phase: i * 0.73,
        size: 16 + (i % 4) * 7,
    }));
}

function drawBottomFog(ctx, t, alpha) {
    if (alpha <= 0.01) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    const grad = ctx.createLinearGradient(0, H * 0.58, 0, H);
    grad.addColorStop(0, "rgba(18, 30, 38, 0)");
    grad.addColorStop(0.55, "rgba(155, 190, 200, 0.16)");
    grad.addColorStop(1, "rgba(18, 28, 34, 0.72)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, H * 0.58, W, H * 0.42);
    for (let i = 0; i < 6; i++) {
        const cx = ((i * 340 + t * (26 + i * 5)) % (W + 420)) - 210;
        const cy = H - 70 - (i % 3) * 42 + Math.sin(t * 0.9 + i) * 8;
        ctx.fillStyle = "rgba(196, 224, 232, 0.10)";
        ctx.beginPath();
        ctx.ellipse(cx, cy, 260, 56, 0, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.restore();
}

function drawPushingGrid(ctx, progress, goldHalo) {
    if (progress <= 0.005) return;
    ctx.save();
    const alpha = Math.sin(progress * Math.PI * 0.85) * 0.85 + progress * 0.15;
    ctx.globalAlpha = clamp01(alpha * 0.72);
    const originX = W * 0.5;
    const originY = H * 0.56 - progress * 24;
    const scale = 0.78 + progress * 0.45;
    const tw = 74 * scale;
    const th = 34 * scale;
    ctx.strokeStyle = "rgba(246, 212, 126, 0.72)";
    ctx.lineWidth = 1.6;
    ctx.shadowColor = "rgba(246, 205, 110, 0.8)";
    ctx.shadowBlur = 12;
    const cols = 8;
    const rows = 5;
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            const cx = originX + ((c - cols * 0.5) - (r - rows * 0.5)) * (tw * 0.5);
            const cy = originY + ((c - cols * 0.5) + (r - rows * 0.5)) * (th * 0.5);
            ctx.beginPath();
            ctx.moveTo(cx, cy - th * 0.5);
            ctx.lineTo(cx + tw * 0.5, cy);
            ctx.lineTo(cx, cy + th * 0.5);
            ctx.lineTo(cx - tw * 0.5, cy);
            ctx.closePath();
            ctx.stroke();
        }
    }
    ctx.globalAlpha = clamp01(progress * 0.55);
    ctx.drawImage(goldHalo, originX - 240, originY - 240, 480, 480);
    ctx.restore();
}

function drawCaption(ctx, captionState, t) {
    if (!captionState.text) return;
    ctx.save();
    const bg = ctx.createLinearGradient(0, H - 150, 0, H);
    bg.addColorStop(0, "rgba(7, 13, 11, 0)");
    bg.addColorStop(0.55, "rgba(7, 13, 11, 0.62)");
    bg.addColorStop(1, "rgba(7, 13, 11, 0.86)");
    ctx.fillStyle = bg;
    ctx.fillRect(0, H - 150, W, 150);

    const pulse = 0.85 + 0.15 * Math.sin(t * 4);
    ctx.font = '500 30px "Georgia", "Times New Roman", serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.shadowColor = `rgba(246, 206, 118, ${0.42 * pulse})`;
    ctx.shadowBlur = 18;
    ctx.fillStyle = "#f4efe0";
    ctx.fillText(captionState.visibleText, W * 0.5, H - 62);
    ctx.restore();
}

function drawTitleCard(ctx, t) {
    const fadeIn = smoothstep(TIMING.flashStart + 0.18, TIMING.flashStart + 0.65, t);
    const fadeOut = 1 - smoothstep(TIMING.titleFadeOutStart, TIMING.duration, t);
    const alpha = clamp01(fadeIn * fadeOut);
    if (alpha <= 0.005) return;

    ctx.save();
    ctx.globalAlpha = alpha;
    const rad = ctx.createRadialGradient(W * 0.5, H * 0.48, 20, W * 0.5, H * 0.48, 520);
    rad.addColorStop(0, "rgba(244, 198, 102, 0.22)");
    rad.addColorStop(1, "rgba(8, 14, 12, 0)");
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, W, H);

    const scale = 0.96 + smoothstep(TIMING.flashStart + 0.18, TIMING.titleFadeOutStart, t) * 0.04;
    ctx.translate(W * 0.5, H * 0.48);
    ctx.scale(scale, scale);

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.shadowColor = "rgba(245, 200, 104, 0.72)";
    ctx.shadowBlur = 28;
    ctx.fillStyle = "#f6eed8";
    ctx.font = '600 62px "Cinzel", "Georgia", serif';
    ctx.fillText("KODAMA'S LANTERN", 0, -24);

    ctx.shadowBlur = 14;
    ctx.fillStyle = "#e6c373";
    ctx.font = '500 28px "Cinzel", "Georgia", serif';
    ctx.fillText("SHRINE DEFENSE", 0, 34);
    ctx.restore();
}

function resolveScenePair(t) {
    const halfFade = TIMING.crossfade * 0.5;
    for (let i = 0; i < SCENES.length; i++) {
        const cur = SCENES[i];
        if (i < SCENES.length - 1 && t >= cur.end - halfFade && t <= cur.end + halfFade) {
            return {primary: i, secondary: i + 1, mix: smoothstep(cur.end - halfFade, cur.end + halfFade, t)};
        }
        if (t >= cur.start && t < cur.end) {
            return {primary: i, secondary: -1, mix: 0};
        }
    }
    return {primary: SCENES.length - 1, secondary: -1, mix: 0};
}

export function createIntro(canvas, art, audio, onFinish) {
    const soundBtn = document.getElementById("intro-audio");
    const skipBtn = document.getElementById("skip-intro");

    const pickSceneImage = (scene) =>
        art.get(scene.key) || art.get(scene.fallback) || art.get(scene.altFallback);

    const play = () => {
        const ctx = canvas.getContext("2d");
        const goldHalo = halo("rgba(246, 202, 104, 0.44)");
        const coolHalo = halo("rgba(116, 134, 232, 0.36)");
        const ac = new AbortController();
        const players = SCENES.map((s) => new GifFramePlayer(
            new URL("../assets/" + s.gifDefault, import.meta.url).href,
            pickSceneImage(s),
            ac.signal,
        ));
        resolveSceneUrls(ac.signal).then((urls) => {
            if (done) return;
            urls.forEach((url, i) => {
                if (url !== new URL("../assets/" + SCENES[i].gifDefault, import.meta.url).href) {
                    players[i].dispose();
                    players[i] = new GifFramePlayer(url, pickSceneImage(SCENES[i]), ac.signal);
                }
            });
        }).catch(() => {});
        const fireflies = createFireflies(34);

        const sprites = {
            shrine: art.get("shrine"),
            gate: art.get("gate"),
            soot: art.get("soot_skitterer_1"),
            wisp: art.get("wisp_phantom_1"),
            kael: art.get("kael"),
            pip: art.get("pip"),
        };

        let dpr = Math.max(1, window.devicePixelRatio || 1);
        const resizeCanvas = () => {
            dpr = Math.max(1, window.devicePixelRatio || 1);
            const targetW = Math.round(W * dpr);
            const targetH = Math.round(H * dpr);
            if (canvas.width !== targetW || canvas.height !== targetH) {
                canvas.width = targetW;
                canvas.height = targetH;
            }
        };
        resizeCanvas();
        window.addEventListener("resize", resizeCanvas, {signal: ac.signal});

        let rafId = 0;
        let done = false;
        let lastTs = 0;
        let t = 0;
        let activeMixState = "";
        let beatsFired = 0;
        let bellIdx = 0;
        let lastChars = 0;
        let activeCaptionIdx = -1;
        let droneNodes = null;
        const captionState = {text: "", visibleText: ""};

        const syncSoundButton = () => {
            if (!soundBtn) return;
            const live = audio?.ctx?.state === "running" && !audio?.settings?.muted;
            soundBtn.textContent = live ? "Sound on" : "Enable sound";
        };

        const stopIntroAudioNodes = () => {
            if (!droneNodes) return;
            try {
                droneNodes.osc.stop();
                droneNodes.osc.disconnect();
                droneNodes.filter.disconnect();
                droneNodes.gain.disconnect();
            } catch { /* already stopped */ }
            droneNodes = null;
        };

        const startDrone = () => {
            if (droneNodes || !audio?.ctx || audio.ctx.state !== "running" || audio.settings?.muted) return;
            const c = audio.ctx;
            const osc = c.createOscillator();
            const filter = c.createBiquadFilter();
            const gain = c.createGain();
            osc.type = "sawtooth";
            osc.frequency.setValueAtTime(56, c.currentTime);
            osc.frequency.linearRampToValueAtTime(43, c.currentTime + 2.8);
            filter.type = "lowpass";
            filter.frequency.value = 165;
            gain.gain.setValueAtTime(0.0001, c.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.085, c.currentTime + 0.5);
            gain.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 2.95);
            osc.connect(filter);
            filter.connect(gain);
            gain.connect(audio.sfx || c.destination);
            osc.start(c.currentTime);
            droneNodes = {osc, filter, gain};
        };

        const ringMusicBoxNote = (hz, level) => {
            if (!audio?.ctx || audio.ctx.state !== "running" || audio.settings?.muted) return;
            const c = audio.ctx;
            const now = c.currentTime;
            const osc = c.createOscillator();
            const overtone = c.createOscillator();
            const env = c.createGain();
            osc.type = "sine";
            overtone.type = "triangle";
            osc.frequency.value = hz;
            overtone.frequency.value = hz * 2;
            env.gain.setValueAtTime(0.0001, now);
            env.gain.exponentialRampToValueAtTime(level, now + 0.015);
            env.gain.exponentialRampToValueAtTime(0.0001, now + 0.95);
            osc.connect(env);
            overtone.connect(env);
            env.connect(audio.music || c.destination);
            osc.start(now);
            overtone.start(now);
            osc.stop(now + 0.98);
            overtone.stop(now + 0.98);
            osc.onended = () => {
                osc.disconnect();
                overtone.disconnect();
                env.disconnect();
            };
        };

        const updateAudio = (elapsed) => {
            syncSoundButton();
            if (!audio?.ctx || audio.ctx.state !== "running" || audio.settings?.muted) return;

            if (elapsed < 8.0) {
                if (activeMixState !== "forest") {
                    activeMixState = "forest";
                    audio.setSceneMix?.(0.88, 0.08);
                    audio.setPressure?.("clearing", 0);
                }
                if (beatsFired === 0 && elapsed >= 0.3) {
                    beatsFired = 1;
                    audio.play?.("introBeat");
                } else if (beatsFired === 1 && elapsed >= 1.2) {
                    beatsFired = 2;
                    audio.play?.("introBeat");
                }
            } else if (elapsed < 11.0) {
                if (activeMixState !== "drone") {
                    activeMixState = "drone";
                    audio.setSceneMix?.(0.35, 0.55);
                    audio.setPressure?.("siege", 0.9);
                    audio.setMusic?.("boss");
                    startDrone();
                }
            } else {
                if (activeMixState !== "swell") {
                    activeMixState = "swell";
                    stopIntroAudioNodes();
                    audio.setSceneMix?.(0.28, 0.95);
                    audio.setPressure?.("clearing", 0);
                    audio.setMusic?.("planning");
                }
                while (bellIdx < PENTATONIC_BELLS.length && elapsed >= PENTATONIC_BELLS[bellIdx].t) {
                    const note = PENTATONIC_BELLS[bellIdx++];
                    ringMusicBoxNote(note.hz, note.gain);
                }
            }
        };

        const cleanup = () => {
            done = true;
            cancelAnimationFrame(rafId);
            ac.abort();
            stopIntroAudioNodes();
            for (const p of players) p.dispose();
            audio?.setSceneMix?.(1, 1);
            audio?.setPressure?.("clearing", 0);
        };

        const finish = () => {
            if (done) return;
            cleanup();
            onFinish?.();
        };

        const unlockSound = (e) => {
            e?.stopPropagation?.();
            audio?.unlock?.().then(syncSoundButton).catch(() => {});
        };

        soundBtn?.addEventListener("click", unlockSound, {signal: ac.signal});
        skipBtn?.addEventListener("click", (e) => {
            e.stopPropagation();
            finish();
        }, {signal: ac.signal});

        canvas.addEventListener("click", () => {
            audio?.unlock?.().catch(() => {});
            finish();
        }, {signal: ac.signal});

        window.addEventListener("keydown", (e) => {
            if (e.repeat) return;
            if (e.code === "Space" || e.code === "Escape") {
                e.preventDefault();
                finish();
            } else {
                unlockSound();
            }
        }, {signal: ac.signal});

        const drawSingleScene = (index, elapsed, alpha) => {
            if (index < 0 || alpha <= 0.002) return;
            const sceneStart = Math.max(0, SCENES[index].start - TIMING.crossfade * 0.5);
            const src = players[index].frameAt(elapsed - sceneStart);

            if (index === 0) {
                const p = clamp01(elapsed / 5.0);
                drawCover(ctx, src, 1.0 + p * 0.075, -18 + p * 34, 4 - p * 8, alpha);
                drawBottomFog(ctx, elapsed, alpha * 0.9);
                return;
            }

            if (index === 1) {
                const p = clamp01((elapsed - 5.0) / 3.0);
                drawCover(ctx, src, 1.01 + p * 0.065, 10 - p * 16, 0, alpha);
                ctx.save();
                ctx.globalAlpha = alpha * (0.55 + 0.15 * Math.sin(elapsed * 3.1));
                ctx.drawImage(goldHalo, W * 0.5 - 320, H * 0.44 - 320, 640, 640);
                ctx.restore();
                drawAccentSprite(ctx, sprites.shrine, W * 0.85, H * 0.72, 160, 160, alpha * 0.16);
                return;
            }

            if (index === 2) {
                const p = clamp01((elapsed - 8.0) / 3.0);
                const shakeAmp = Math.sin(p * Math.PI) * 4.5;
                const sx = Math.sin(elapsed * 38) * shakeAmp;
                const sy = Math.cos(elapsed * 31) * shakeAmp * 0.7;
                drawCover(ctx, src, 1.04 + p * 0.05, sx, sy, alpha);
                ctx.save();
                ctx.globalAlpha = alpha;
                ctx.fillStyle = "rgba(44, 58, 128, 0.28)";
                ctx.fillRect(0, 0, W, H);
                ctx.drawImage(coolHalo, W * 0.5 - 380 + sx, H * 0.46 - 300 + sy, 760, 600);
                ctx.restore();
                drawAccentSprite(ctx, sprites.gate, W * 0.13 + sx, H * 0.67 + sy, 210, 180, alpha * 0.14);
                drawAccentSprite(ctx, sprites.soot, W * 0.21 + Math.sin(elapsed * 3.2) * 18, H * 0.78, 72, 72, alpha * 0.24);
                drawAccentSprite(ctx, sprites.wisp, W * 0.81 - Math.cos(elapsed * 2.7) * 16, H * 0.34, 78, 78, alpha * 0.26);
                return;
            }

            if (index === 3) {
                const p = clamp01((elapsed - 11.0) / 5.5);
                const gridP = smoothstep(TIMING.gridPushStart, TIMING.scene3End, elapsed);
                const zoom = 1.0 + p * 0.06 + gridP * 0.11;
                drawCover(ctx, src, zoom, 0, -gridP * 18, alpha);
                ctx.save();
                ctx.globalAlpha = alpha * (0.48 + 0.14 * Math.sin(elapsed * 4.2));
                ctx.drawImage(goldHalo, W * 0.53 - 310, H * 0.58 - 310, 620, 620);
                ctx.restore();
                drawAccentSprite(ctx, sprites.kael, W * 0.11, H * 0.76, 136, 136, alpha * 0.18);
                drawAccentSprite(ctx, sprites.pip, W * 0.89, H * 0.74 + Math.sin(elapsed * 3.5) * 6, 98, 98, alpha * 0.22);
                for (let i = 0; i < fireflies.length; i++) {
                    const f = fireflies[i];
                    const glow = 0.35 + 0.65 * Math.abs(Math.sin(elapsed * 2.4 + f.phase));
                    ctx.save();
                    ctx.globalAlpha = alpha * glow * 0.78;
                    ctx.drawImage(goldHalo, f.x - f.size * 0.5, f.y - f.size * 0.5, f.size, f.size);
                    ctx.restore();
                }
                if (gridP > 0) drawPushingGrid(ctx, gridP, goldHalo);
            }
        };

        const updateCaptions = (elapsed) => {
            let found = -1;
            for (let i = 0; i < CAPTIONS.length; i++) {
                if (elapsed >= CAPTIONS[i].start && elapsed <= CAPTIONS[i].end) {
                    found = i;
                    break;
                }
            }
            if (found !== activeCaptionIdx) {
                activeCaptionIdx = found;
                lastChars = 0;
            }
            if (found < 0) {
                captionState.text = "";
                captionState.visibleText = "";
                return;
            }
            const item = CAPTIONS[found];
            captionState.text = item.text;
            const chars = Math.min(item.text.length, Math.floor((elapsed - item.start) * 44));
            captionState.visibleText = item.text.slice(0, chars);
            if (chars > lastChars && chars % 4 === 1) audio?.play?.("introType");
            lastChars = chars;
        };

        const updateEntities = (dt) => {
            for (let i = 0; i < fireflies.length; i++) {
                const f = fireflies[i];
                f.x += (f.vx + Math.sin(t * 1.4 + f.phase) * 14) * dt;
                f.y += f.vy * dt;
                if (f.y < -40) f.y = H + 20;
                if (f.x < -40) f.x = W + 20;
                if (f.x > W + 40) f.x = -20;
            }
        };

        const paint = (ts) => {
            if (done) return;
            if (!lastTs) lastTs = ts;
            const dt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
            lastTs = ts;
            t = Math.min(TIMING.duration, t + dt);

            updateEntities(dt);
            updateAudio(t);
            updateCaptions(t);

            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.fillStyle = "#060b09";
            ctx.fillRect(0, 0, W, H);

            if (t < TIMING.flashStart) {
                const pair = resolveScenePair(t);
                if (pair.secondary >= 0 && pair.mix > 0) {
                    drawSingleScene(pair.primary, t, 1 - pair.mix);
                    drawSingleScene(pair.secondary, t, pair.mix);
                } else {
                    drawSingleScene(pair.primary, t, 1);
                }

                if (t < TIMING.blackFadeIn) {
                    const blackAlpha = 1 - smoothstep(0, TIMING.blackFadeIn, t);
                    ctx.fillStyle = `rgba(4, 8, 7, ${blackAlpha.toFixed(3)})`;
                    ctx.fillRect(0, 0, W, H);
                }
                drawCaption(ctx, captionState, t);
            } else {
                const flashFade = 1 - smoothstep(TIMING.flashStart, TIMING.flashStart + 0.52, t);
                drawSingleScene(3, t, Math.max(0, 1 - (t - TIMING.flashStart) * 2.2));
                drawTitleCard(ctx, t);
                if (flashFade > 0.005) {
                    ctx.fillStyle = `rgba(255, 248, 224, ${flashFade.toFixed(3)})`;
                    ctx.fillRect(0, 0, W, H);
                }
                if (t >= TIMING.titleFadeOutStart) {
                    const outBlack = smoothstep(TIMING.titleFadeOutStart, TIMING.duration, t);
                    ctx.fillStyle = `rgba(5, 9, 8, ${outBlack.toFixed(3)})`;
                    ctx.fillRect(0, 0, W, H);
                }
            }

            if (t >= TIMING.duration) {
                finish();
                return;
            }
            rafId = requestAnimationFrame(paint);
        };

        syncSoundButton();
        rafId = requestAnimationFrame(paint);
    };

    return {play};
}
