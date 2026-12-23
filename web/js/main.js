import {installSettings} from "./settings.js";
import {createInspector} from "./xray.js?v=3d22";
import {createCampaign} from "./campaign.js?v=3d23";
import {MAZE, sealed, roundCamera, roundCard} from "./maze.js?v=3d22";
import {createIntro, TIMING} from "./intro.js?v=3d22";
import { AudioManager, installAudioControls } from "./audio.js";
import { loadAssets } from "./assets.js?v=3d22";
import * as bridge from "./bridge.js";
import { createRenderer } from "./renderer.js?v=3d22";
import { bindInput, TOWERS } from "./input.js?v=3d22";
import { selectTower, showEvents, showStatus, updateHud } from "./hud.js?v=3d22";
import { cellCenter } from "./field.js?v=3d22";
import { Scene, SceneManager } from "./scenes.js";

const STEP_MS = 1000 / 30;
const MAX_STEPS = 5;
const PREVIEW_MS = 120;
const byId = id => document.getElementById(id);
const settings = installSettings();
const audio = new AudioManager();
installAudioControls(audio, byId("audio-settings"));
const scenes = new SceneManager(byId("app"));
const canvas = byId("field");
let draw;
const active = () => scenes.current === Scene.GAME;
let current;
let previous;
let snapshotAt = 0;
let interpolationMs = STEP_MS;
let lastFrame;
let idleSamples = 0, idleMillis = 0;
let accumulated = 0;
let paused = false;
let inFlight = false;
let mutating = false;
let selected = TOWERS[0];
let hover;
let previewAt = -Infinity;
let debugGrid = false;
let duelCtrl = { mx: 0, my: 0, ax: 9, ay: 4, shoot: false };
let campaignRun = { totalScore: 0, totalSeconds: 0, totalKills: 0, roundsCleared: 0, recorded: false };
function resetCampaignRun(){
    campaignRun = { totalScore: 0, totalSeconds: 0, totalKills: 0, roundsCleared: 0, recorded: false };
}
let tutorial=false, generation=0, lessonTimer, sealTile="";
const lessonUI=byId("maze-tutorial");
function stopLesson(){
    tutorial=false;
    clearTimeout(lessonTimer);
    lessonUI.hidden=true;
    document.querySelector(".toolbar").inert=false;
    byId("app").classList.remove("tutorial-active");
    if(active())updateHud(current,paused,false);
}
function startLesson(){
    const run=generation;
    const steps=[
        [4,5,"Kael: Walls make enemies walk further."],
        [4,4,"Kael: Pip finds the shortest road. Watch the blue tiles A* explores."],
        [4,6,"Pip: Leave a road to the Shrine. You can undo any lantern."],
    ];
    let index=0;
    tutorial=true;lessonUI.hidden=false;document.querySelector(".toolbar").inert=true;
    byId("app").classList.add("tutorial-active");
    byId("lesson-caption").textContent="Kael and Pip will build three lanterns.";
    function next(){
        if(!tutorial || run!==generation)return;
        if(index===steps.length){stopLesson();showStatus("Your turn. Build, undo, or start the wave.");return;}
        queue(async()=>{
            if(!tutorial || run!==generation)return;
            const [x,y,caption]=steps[index++];
            byId("lesson-caption").textContent=caption;
            if(!await bridge.placeTower(x,y,"glow_lantern"))throw Error("Tutorial placement unavailable.");
            await refresh();
            if(tutorial && run===generation)lessonTimer=setTimeout(next,MAZE.lesson*1000);
        }).catch(error=>{if(run===generation){stopLesson();showStatus(error.message);}});
    }
    lessonTimer=setTimeout(next,MAZE.tutorialStart*1000);
}
byId("skip-lesson").onclick=()=>{stopLesson();showStatus("Your turn. Placed lanterns can be undone.");};
function announceRound(){
    const name=current.level.name.toUpperCase();
    roundCard("ROUND "+current.level.id+": "+(name==="TWILIGHT CLEARING"?"THE ":"")+name);
}
let commandQueue = Promise.resolve();

function setSnapshot(snapshot, steps = 0) {
    previous = steps && current ? current : snapshot;
    current = snapshot;
    settings.update(snapshot);
    snapshotAt = performance.now();
    interpolationMs = STEP_MS * Math.max(1, steps);
    if (active()) updateHud(current, paused, mutating);
}

let frameRevision=-1;
async function refresh(steps = 0) {
    frameRevision=-1;
    const snapshot = await bridge.getSnapshot();
    const events = await bridge.getEvents();
    present(snapshot,events,steps);
}

function present(snapshot,events,steps){
    setSnapshot(snapshot, steps);
    draw.events(events);
    audio.update(events, current);
    showEvents(events);
    for(const event of events){
        if(event.type==="wave_started"){
            roundCamera(canvas);roundCard("WAVE "+event.wave+" · "+current.level.name.toUpperCase());
        }
        if(event.type==="boss_warning"){
            if(current.duel?.active){
                campaign.close();
                frameRevision=-1;
                duelCtrl={mx:0,my:0,ax:9,ay:4,shoot:false};
                roundCard("BOSS DUEL · KAEL VS BLIGHT GOLEM");
                showStatus("1-on-1 Boss Duel: Move Kael (WASD/Arrows), aim & Click (or Space) to fire Spirit Bolts!");
            }else{
                roundCard("WARNING · BLIGHT GOLEM");
                showStatus("The boss approaches. Protect the Shrine from a fatal breach.");
            }
        }
        if(event.type==="boss_enraged"){
            roundCard("BLIGHT GOLEM · PHASE II");
            showStatus(current.duel?.active
                ? "The Boss is ENRAGED! Dodge Blight Orbs behind walls and keep firing!"
                : "The Golem accelerates and sheds Soot-Skitterers.");
        }
        if(event.type==="wave_cleared" && current.phase==="WAVE_CLEAR")campaign.skills();
    }
    if(current.result && campaign.screen!=="result"){
        if(!campaignRun.recorded){
            campaignRun.recorded = true;
            campaignRun.totalScore += current.score || 0;
            campaignRun.totalSeconds += current.result.seconds || 0;
            campaignRun.totalKills += current.kills || 0;
            if(current.phase === "VICTORY") campaignRun.roundsCleared += 1;
        }
        campaign.result(current, campaignRun);
    }
    const canSkill = ["PLANNING","WAVE_CLEAR"].includes(current.phase) || Boolean(current.duel?.active);
    byId("skill-tree").disabled=tutorial||paused||!canSkill||Boolean(current.result);
}

// Serialize player commands and simulation changes so a snapshot always
// reflects one completed engine operation, even when each call is HTTP.
function queue(operation) {
    const task = commandQueue.then(operation);
    commandQueue = task.catch(() => {});
    return task;
}

function mutate(operation) {
    if (!active() || paused || mutating || tutorial) return;
    mutating = true;
    updateHud(current, paused, true);
    queue(async () => {
        try {
            await operation();
            await refresh();
            if (hover) delete hover.preview;
            previewAt = -Infinity;
        } catch (error) {
            showStatus(error.message);
        } finally {
            mutating = false;
            if (active()) updateHud(current, paused, false);
        }
    });
}

function pause() {
    if (!active() || tutorial || (campaign.open && campaign.screen!=="pause") || ["VICTORY", "DEFEAT"].includes(current.phase)) return;
    paused = !paused;
    if(paused)campaign.pause();else campaign.close();
    accumulated = 0;
    updateHud(current, paused, mutating);
}

const inputControls = bindInput(canvas, {
    active:()=>active()&&(!campaign.open||campaign.screen==="pause"),
    isDuel:()=>Boolean(current?.duel?.active),
    resolveDuelAim(pt, fallback) {
        const boss = current?.enemies?.find(e => e.role === "boss");
        if (boss) {
            const center = cellCenter(boss.x, boss.y);
            // Match the 1.62x Elder Blight Golem visual sprite (feet to head) so
            // aiming anywhere on its body in isometric view fires straight at it.
            if (Math.abs(pt.x - center.x) <= 78 && pt.y >= center.y - 165 && pt.y <= center.y + 24) {
                return { x: boss.x, y: boss.y };
            }
        }
        return fallback;
    },
    duel(next) { duelCtrl = next; },
    hover(tile) {
        if (tile?.x === hover?.x && tile?.y === hover?.y) return;
        if(tutorial)return;
        if(sealTile){showStatus("");sealTile="";}
        hover = tile;
        previewAt = -Infinity;
    },
    place: ({ x, y }) => {
        const type = selected;
        mutate(() => bridge.placeTower(x, y, type));
    },
    undo: () => {
        if (current?.undo_depth) mutate(async () => {
            await bridge.undo();
        });
    },
    start: () => {
        accumulated = 0;
        mutate(bridge.startWave);
    },
    pause,
    debugGrid: () => {
        debugGrid = !debugGrid;
        showStatus(debugGrid ? "Debug grid ON (press D to hide)." : "");
    },
    select(type) {
        selected = type;
        selectTower(type);
    },
});

let intro;
function playIntro(){
    byId("audio-settings").open=false;
    scenes.show(Scene.INTRO);
    intro.play();
}
byId("replay-intro").onclick=playIntro;
byId("menu-settings").onclick=()=>{
    const panel=byId("audio-settings");
    panel.open=true;
    panel.querySelector("input").focus();
};
byId("back").onclick = () => {
    inspector.close();
    generation++;stopLesson();
    hover = null;
    accumulated = 0;
    scenes.show(Scene.MENU);
    queue(() => {audio.setMusic("planning");audio.setPressure("clearing",0);});
};
byId("retry").onclick = () => location.reload();

const campaign=createCampaign({
    snapshot:()=>current,
    start:levelId=>startRound(levelId, { resetRun: true }),
    continueRound:(levelId, lives)=>startRound(levelId, { carryLives: lives }),
    restartCampaign:()=>{campaign.resetProgress();startRound(1, { resetRun: true });},
    pause,
    menu:()=>byId("back").click(),
    buy:id=>queue(async()=>{await bridge.buySkill(id);await refresh();}),
});
const inspector=createInspector({
    canvas, audio, active:()=>active()&&!campaign.open,
    advance:()=>queue(async()=>{
        if(!active() || paused || campaign.open || current.phase!=="COMBAT")return;
        await bridge.nextOperation();
        accumulated=0;
        await refresh();
    }),
});
byId("xray-toggle").onclick=inspector.toggle;
byId("round-select").onclick=campaign.rounds;
byId("skill-tree").onclick=()=>{if(!tutorial)campaign.skills();};
byId("app").querySelector("[data-level]").onclick=()=>startRound(1, { resetRun: true });
async function startRound(levelId, options = {}){
        const { carryLives = null, resetRun = false } = options;
        if(!campaign.canStart(levelId))return;
        if(resetRun) resetCampaignRun();
        else campaignRun.recorded = false;
        byId("menu-status").textContent = "";
        const buttons = [...document.querySelectorAll("[data-level]")];
        for (const option of buttons) option.disabled = true;
        try {
            await queue(async () => {
                generation++;stopLesson();
                if(active() && current?.result && current.level.id!==levelId){
                    await canvas.animate([{opacity:1},{opacity:.08}],
                        {duration:MAZE.roundFade*1000,fill:"forwards"}).finished;
                }
                canvas.getAnimations().forEach(a=>a.cancel());
                inspector.close();inspector.reset();
                await bridge.newGame(levelId, carryLives);
                if (levelId === 3) await bridge.setDuelFinale(true);
                duelCtrl = { mx: 0, my: 0, ax: 9, ay: 4, shoot: false };
                draw.reset();
                inputControls.syncCameraUi("overview");
                paused = false;
                accumulated = 0;
                hover = null;
                showStatus("");
                await refresh();
                scenes.show(Scene.GAME);
                canvas.animate([{transform:"scale(1.85)",transformOrigin:"88% 50%",opacity:.3},
                    {transform:"scale(1)",transformOrigin:"88% 50%",opacity:1}],
                    {duration:TIMING.pullback*1000,easing:"cubic-bezier(.2,.7,.2,1)"});
                updateHud(current, paused, false);
                announceRound();
                audio.play("terrain");
                if (current.level.id === 1) showStatus("Choose a lantern (1, 2, 3), hover to preview the route, then click to build.");
                if (current.level.id === 2) showStatus(`Round 2 · Carrying ${current.lives} / ${current.max_lives} Shrine lives forward.`);
                if (current.level.id === 3) showStatus(`Final Round · ${current.lives} / ${current.max_lives} Shrine lives left. Survive 7 waves for the Boss Duel!`);
            });
        } catch (error) {
            byId("menu-status").textContent = error.message;
        } finally {
            for (const option of buttons) option.disabled = false;
        }
}

function updateEngine(steps, target) {
    inFlight = true;
    queue(async () => {
        try {
            if (steps && active() && !paused && !campaign.open) {
                if (current?.duel?.active) {
                    await bridge.duelInput(duelCtrl.mx, duelCtrl.my, duelCtrl.ax, duelCtrl.ay, duelCtrl.shoot);
                }
                const packet=await bridge.combatFrame(steps * STEP_MS,frameRevision);
                frameRevision=packet.revision;
                if(!packet.snapshot.tiles){
                    for(const name of ["tiles","path","buildable","walls"])packet.snapshot[name]=current[name];
                }
                present(packet.snapshot,packet.events,steps);
            }
            if (target && target === hover && active() && !paused) {
                const preview = await bridge.previewPlace(target.x, target.y);
                if (target === hover){
                    target.preview=preview;
                    if(sealed(preview)){
                        const key=target.x+","+target.y;
                        if(sealTile!==key){audio.play("invalid",target.x);sealTile=key;}
                        showStatus("Pip: the path is sealed!");
                    }else if(sealTile){sealTile="";showStatus("");}
                }
            }
        } catch (error) {
            paused = true;
            accumulated = 0;
            if (active()) {
                showStatus(error.message);
                updateHud(current, paused, mutating);
            }
        } finally {
            inFlight = false;
        }
    });
}

document.addEventListener("visibilitychange", () => {
    accumulated = 0;
    lastFrame = undefined;
    if (document.hidden && active() && current?.phase === "COMBAT" && !paused) pause();
});

function frame(now) {
    const elapsed = lastFrame === undefined ? 0 : now - lastFrame;
    lastFrame = now;
    // Estimate the presentation display cadence before adapting canvas resolution.
    if (!active() && !document.hidden && elapsed > 0 && elapsed < 50 && idleSamples < 120) {
        idleSamples++;
        idleMillis += elapsed;
    }
    if (active() && current) {
        const combat = current.phase === "COMBAT";
        if (combat && !paused && !campaign.open && !draw.stopped()) {
            accumulated = Math.min(STEP_MS * MAX_STEPS, accumulated + elapsed*inspector.speed);
        } else {
            accumulated = 0;
        }

        if (!inFlight && !mutating && !paused && !campaign.open) {
            const steps = Math.floor((accumulated + 1e-7) / STEP_MS);
            const checkHover = !current.duel?.active && hover && (!hover.preview || combat) && now - previewAt >= PREVIEW_MS;
            if (steps || checkHover) {
                accumulated = Math.max(0, accumulated - steps * STEP_MS);
                if (checkHover) previewAt = now;
                updateEngine(steps, checkHover ? hover : null);
            }
        }
        const blend = Math.max(0, Math.min(1, (now - snapshotAt) / interpolationMs));
        draw(current, previous, (paused || campaign.open) ? 1 : blend, hover, paused, selected, settings.reduced, idleSamples >= 20 ? Math.min(60, idleSamples * 1000 / idleMillis) : 60, debugGrid, current.duel?.active ? duelCtrl : null);
        inspector.frame(now,current);
    }
    requestAnimationFrame(frame);
}

async function boot() {
    try {
        const [art] = await Promise.all([
            loadAssets((done,total) => {
                byId("boot-status").textContent = done === total ? "Artwork ready · starting Python…" : `Loading artwork ${done} / ${total}`;
            }),
            bridge.init(),
        ]);
        draw = createRenderer(canvas, art, byId("render-debug"));
        intro=createIntro(byId("intro-canvas"),art,audio,()=>{
            scenes.show(Scene.MENU);
            document.querySelector('[data-scene="MENU"]').animate(
                [{opacity:0},{opacity:1}],{duration:TIMING.menuFade*1000});
        });
        window.addEventListener("keydown", event => {
            if (event.key === "F3" && active()) {
                event.preventDefault();
                byId("render-debug").hidden = !byId("render-debug").hidden;
            }
        });
        playIntro();
        requestAnimationFrame(frame);
    } catch (error) {
        byId("boot-status").textContent = new URLSearchParams(location.search).get("backend") === "api"
            ? "The Python server could not be reached. Start the FastAPI server, or open the game without ?backend=api to play offline."
            : "The forest could not open. Relaunch with run.bat or run.sh. If runtime files are missing, reconnect once and run the launcher to restore them.";
        byId("boot-details").hidden = false;
        byId("boot-reason").textContent = error.message;
        byId("retry").hidden = false;
    } finally {
        byId("boot-status").closest("section").setAttribute("aria-busy", "false");
    }
}

boot();

