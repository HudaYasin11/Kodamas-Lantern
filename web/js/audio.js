/* Frequencies in Hz, envelope times in seconds. All cues share the game mixer. */
export const sounds = {
    terrain:"Clearing awakens",search:"A* search", place:"Place lantern", undo:"Undo", invalid:"Invalid placement",
    glow:"Glow-Lantern shot", frost:"Frost-Bell shot", ember:"Ember Brazier shot",
    hit:"Enemy hit", soot:"Soot-Skitterer death", wisp:"Wisp Phantom death",
    golem:"Blight Golem death", wave:"Wave start", clear:"Wave cleared",
    skill:"Skill unlock", shrine:"Shrine damaged", click:"UI click", hover:"UI hover",
    victory:"Victory fanfare", defeat:"Defeat sting", spawn:"Enemy arrival",
    introBeat:"Shrine heartbeat", introType:"Story lettering", owl:"Forest owl", chime:"Wind chime",
};

const scores = {
    introBeat(v) { v.tone(83,54,.22,.14); v.tone(74,49,.25,.085,.22); },
    introType(v) { v.tone(580,620,.045,.028); },
    terrain(v) { v.noise(260,1150,.8,.16,0,.46); v.bell(392,.8,.32,.08); },
    search(v) { v.notes([659,784,988],.065,.24,.048); },
    place(v) { v.bell(523,.65); v.tone(136,68,.12,.22); },
    undo(v) { v.noise(410,1850,.35,.16,0,.28); v.tone(280,460,.3,.06,0,.22); },
    invalid(v) { v.tone(100,76,.19,.17,0,.02,"triangle"); },
    glow(v) { v.bell(940,.19); },
    frost(v) { v.bell(1245,.34); v.bell(1661,.25,.045,.09); },
    ember(v) { v.noise(2100,500,.18,.22); v.tone(130,46,.28,.31); },
    hit(v) { v.noise(1150,340,.09,.17); v.tone(170,85,.07,.12); },
    soot(v) { v.noise(1450,180,.26,.24); },
    wisp(v) { v.tone(660,245,.68,.18,0,.09); v.noise(2400,700,.62,.09); },
    golem(v) { v.tone(83,35,.98,.29); for(let i=0;i<5;i++) v.noise(590-i*70,100,.28,.22,i*.084); },
    wave(v) { v.tone(154,48,.49,.36); v.noise(800,180,.15,.14);
        v.tone(174,196,.83,.18,.18,.13,"triangle"); v.tone(261,294,.75,.09,.22,.14); },
    clear(v) { v.notes([392,494,587,784],.115,.72); },
    skill(v) { v.notes([784,988,1175,1568],.065,.46); },
    shrine(v) { v.tone(80,46,.23,.38); v.tone(72,42,.3,.27,.28); },
    click(v) { v.tone(670,495,.055,.105); },
    hover(v) { v.tone(655,755,.065,.052,0,.013); },
    victory(v) { v.notes([392,494,587,784,988],.14,.85); v.tone(196,196,1.4,.14,.25,.18); },
    defeat(v) { v.tone(233,196,1,.16,0,.09,"triangle"); v.tone(175,131,1.45,.19,.24,.15); },
    spawn(v) { v.noise(610,320,.14,.07); },
    owl(v) { v.tone(395,330,.42,.095,0,.11); v.tone(345,285,.55,.075,.53,.13); },
    chime(v) { v.notes([988,1319,1109],.2,1.1,.063); },
};

const defaults={master:.78,music:.48,sfx:.72,muted:false};
const storageKey="kodama.audio.v1";
const modes={planning:[146.83,220,293.66],combat:[146.83,174.61,220],boss:[110,130.81,164.81]};
const shot={glow_lantern:"glow",frost_bell:"frost",ember_brazier:"ember"};
const deaths={soot_skitterer:"soot",wisp_phantom:"wisp",blight_golem:"golem"};
const simple={boss_warning:"wave",boss_enraged:"golem",tower_undone:"undo",tower_placed:"place",invalid_placement:"invalid",enemy_spawned:"spawn",
    enemy_hit:"hit",enemy_leaked:"shrine",wave_started:"wave",wave_cleared:"clear",skill_unlocked:"skill"};
const clamp=n=>Math.min(1,Math.max(0,n));

function gain(ctx,level,target) {
    const node=ctx.createGain(); node.gain.value=level; node.connect(target); return node;
}
function oscillator(ctx,hz,type,target) {
    const o=ctx.createOscillator(); o.type=type; o.frequency.value=hz; o.connect(target); return o;
}
function lowpass(ctx,hz,target) {
    const f=ctx.createBiquadFilter(); f.type="lowpass"; f.frequency.value=hz; f.Q.value=.55; f.connect(target); return f;
}
function smooth(param,value,now,time=.025) {
    param.setTargetAtTime(value,now,time);
}
function modulation(ctx,param,rate,depth) {
    const amount=gain(ctx,depth,param);
    const lfo=oscillator(ctx,rate,"sine",amount); lfo.start();
}

export class AudioManager {
    constructor() {
        this.settings={...defaults};
        try {
            const saved=JSON.parse(localStorage.getItem(storageKey))||{};
            for(const key of ["master","music","sfx"]) if(Number.isFinite(saved[key])) this.settings[key]=clamp(saved[key]);
            this.settings.muted=saved.muted===true;
        } catch { /* Private browsing can disable storage. */ }
        this.voices=new Map();
        this.tracks=new Map();
        this.mode="planning";
        this.phase=null;
    }

    async unlock() {
        const Audio=window.AudioContext||window.webkitAudioContext;
        if(!Audio) return false;
        if(!this.ctx) {
            this.ctx=new Audio();
            this.buildMixer();
            this.startForest();
            this.startPressureLayer();
            this.setMusic(this.mode);
        }
        if(this.ctx.state!=="running") await this.ctx.resume();
        return this.ctx.state==="running";
    }

    buildMixer() {
        const c=this.ctx;
        const ceiling=c.createWaveShaper(), curve=new Float32Array(4097);
        for(let i=0;i<curve.length;i++) curve[i]=.91*Math.tanh((2*i/(curve.length-1)-1)/.91);
        ceiling.curve=curve; ceiling.connect(c.destination);
        const compressor=c.createDynamicsCompressor();
        compressor.threshold.value=-15; compressor.knee.value=12; compressor.ratio.value=5;
        compressor.attack.value=.004; compressor.release.value=.19; compressor.connect(ceiling);
        this.master=gain(c,this.settings.muted?0:this.settings.master,compressor);
        this.music=gain(c,this.settings.music,this.master);
        this.sfx=gain(c,this.settings.sfx,this.master);
        this.scoreBus=gain(c,this.sceneMusic??1,this.music);
        this.duck=gain(c,1,this.scoreBus);
        this.noiseBuffer=c.createBuffer(1,c.sampleRate*3,c.sampleRate);
        const data=this.noiseBuffer.getChannelData(0);
        for(let i=0;i<data.length;i++) data[i]=Math.random()*2-1;
    }

    set(key,value) {
        if(key==="muted") this.settings.muted=Boolean(value);
        else if(key in defaults && Number.isFinite(value)) this.settings[key]=clamp(value);
        if(this.ctx) for(const bus of ["master","music","sfx"])
            smooth(this[bus].gain,bus==="master"&&this.settings.muted?0:this.settings[bus],this.ctx.currentTime);
        try { localStorage.setItem(storageKey,JSON.stringify(this.settings)); } catch { /* Mixer still works. */ }
    }

    play(id,x=7.5) {
        const c=this.ctx;
        if(!scores[id]||!c||c.state!=="running"||this.settings.muted) return;
        const now=c.currentTime, active=(this.voices.get(id)||[]).filter(end=>end>now);
        const limit=id==="hit"?4:["hover","wave","victory","defeat","shrine","golem"].includes(id)?1:3;
        if(active.length>=limit) return;
        const pan=c.createStereoPanner();
        pan.pan.value=(clamp(x/15)*2-1)*.82; pan.connect(this.sfx);
        const pitch=2**((Math.random()-.5)*.055);
        let pending=0,end=now;
        const shape=(source,output,duration,volume,delay,attack,filter=null)=>{
            const start=now+delay, stop=start+duration;
            const envelope=gain(c,.0001,pan); output.connect(envelope);
            envelope.gain.setValueAtTime(.0001,start);
            envelope.gain.exponentialRampToValueAtTime(volume,start+Math.min(attack,duration*.9));
            envelope.gain.exponentialRampToValueAtTime(.0001,stop);
            pending++; end=Math.max(end,stop);
            source.onended=()=>{
                source.disconnect(); filter?.disconnect(); envelope.disconnect();
                if(--pending===0) pan.disconnect();
            };
            source.start(start); source.stop(stop+.006);
        };
        const tone=(hz,to,duration,volume,delay=0,attack=.009,type="sine")=>{
            const o=c.createOscillator(); o.type=type;
            o.frequency.setValueAtTime(hz*pitch,now+delay);
            o.frequency.exponentialRampToValueAtTime(to*pitch,now+delay+duration);
            shape(o,o,duration,volume,delay,attack);
        };
        const noise=(hz,to,duration,volume,delay=0,attack=.008)=>{
            const src=c.createBufferSource(); src.buffer=this.noiseBuffer;
            const filter=c.createBiquadFilter(); filter.type="lowpass"; filter.Q.value=.55;
            filter.frequency.setValueAtTime(hz*pitch,now+delay);
            filter.frequency.exponentialRampToValueAtTime(to*pitch,now+delay+duration);
            src.connect(filter); shape(src,filter,duration,volume,delay,attack,filter);
        };
        const bell=(hz,duration,delay=0,volume=.14)=>{
            tone(hz,hz*.997,duration,volume,delay); tone(2.4*hz,2.38*hz,duration*.38,volume*.16,delay);
        };
        const notes=(frequencies,spacing,duration,volume=.13)=>frequencies.forEach((f,i)=>bell(f,duration,i*spacing,volume));
        scores[id]({tone,noise,bell,notes});
        active.push(end); this.voices.set(id,active);
        if(["ember","golem","shrine","wave","defeat"].includes(id)){
            const p=this.duck.gain;
            p.cancelScheduledValues(now); smooth(p,.67,now,.018); smooth(p,1,now+.21,.22);
        }
    }

    setSceneMix(forest,music) {
        this.sceneForest=forest; this.sceneMusic=music;
        if(this.forestBus) smooth(this.forestBus.gain,forest,this.ctx.currentTime);
        if(this.scoreBus) smooth(this.scoreBus.gain,music,this.ctx.currentTime);
    }

    startForest() {
        const c=this.ctx;
        this.forestBus=gain(c,this.sceneForest??1,this.sfx);
        const wind=gain(c,.063,this.forestBus), filter=lowpass(c,600,wind);
        modulation(c,filter.frequency,.055,220);
        const air=c.createBufferSource(); air.buffer=this.noiseBuffer; air.loop=true; air.connect(filter); air.start();
        for(const [hz,rate] of [[2810,3.8],[3340,4.7]]) {
            const season=gain(c,.0035,this.forestBus); modulation(c,season.gain,.12,.003);
            const chirp=gain(c,.5,season); modulation(c,chirp.gain,rate,.48);
            oscillator(c,hz,"sine",chirp).start();
        }
        const visit=()=>{
            this.play(Math.random()<.55?"owl":"chime",Math.random()*15);
            this.ambientTimer=setTimeout(visit,14000+Math.random()*18000);
        };
        this.ambientTimer=setTimeout(visit,11000);
    }

    startPressureLayer() {
        const c=this.ctx;
        this.pulseBus=gain(c,0,this.duck);
        const gate=gain(c,.5,this.pulseBus);
        this.pulseClock=oscillator(c,1,"sine",gain(c,.45,gate.gain));this.pulseClock.start();
        this.drone=oscillator(c,146.83,"triangle",gate);this.drone.start();
        this.setPressure(this.mood??"clearing",this.pressure??0);
    }

    setPressure(mood,intensity) {
        this.mood=mood;this.pressure=intensity;
        if(!this.pulseBus)return;
        const pitch={clearing:146.83,marsh:130.81,siege:110}[mood]??146.83;
        const pace={clearing:.6,marsh:.9,siege:1.25}[mood]??.6;
        const now=this.ctx.currentTime;
        smooth(this.drone.frequency,pitch,now,.3);
        smooth(this.pulseClock.frequency,pace+2.4*intensity,now,.3);
        smooth(this.pulseBus.gain,.025+.12*intensity,now,.22);
    }

    setMusic(mode) {
        if(!Object.hasOwn(modes,mode)) return;
        this.mode=mode;
        if(!this.ctx) return;
        if(!this.tracks.has(mode)) this.createTrack(mode);
        if(this.playingMode===mode) return;
        this.playingMode=mode;
        for(const [key,track] of this.tracks)
            smooth(track.bus.gain,key===mode?1:0,this.ctx.currentTime,.38);
    }

    createTrack(mode) {
        const c=this.ctx, bus=gain(c,0,this.duck), pad=gain(c,1,bus);
        const track={bus,pad}; this.tracks.set(mode,track);
        const timbre=lowpass(c,mode==="boss"?520:840,pad);
        modes[mode].forEach((hz,i)=>{
            const voice=gain(c,.043,timbre);
            modulation(c,voice.gain,.071+i*.018,.014);
            oscillator(c,hz,i===1?"triangle":"sine",voice).start();
        });
        if(mode!=="planning"){
            const pulse=gain(c,.048,timbre);
            modulation(c,pulse.gain,mode==="boss"?2.5:1.7,.044);
            oscillator(c,modes[mode][0]/2,"triangle",pulse).start();
        }
        this.loadLoop(mode,track);
    }

    async loadLoop(mode,track) {
        try {
            const url=new URL("../assets/audio/music/"+mode+".ogg",import.meta.url);
            const response=await fetch(url);
            if(!response.ok) return;
            const c=this.ctx, buffer=await c.decodeAudioData(await response.arrayBuffer());
            const src=c.createBufferSource(); src.buffer=buffer; src.loop=true;
            const file=gain(c,0,track.bus); src.connect(file); src.start();
            smooth(file.gain,.52,c.currentTime,.38); smooth(track.pad.gain,0,c.currentTime,.38);
        } catch { /* Missing or unsupported files leave the state-specific pad playing. */ }
    }

    update(events,state) {
        for(const e of events){
            const id=e.type==="tower_fired"?shot[e.tower_type]:
                e.type==="enemy_died"?deaths[e.enemy_type]:simple[e.type];
            const x=e.tile?.[0]??e.position?.[0]??e.x??(e.type==="enemy_leaked"?state.level.goal[0]:
                e.type==="enemy_spawned"?state.level.start[0]:7.5);
            if(id) this.play(id,x);
            if(e.type==="tower_placed" || e.type==="tower_undone")this.play("search",x);
        }
        if(this.phase!==state.phase){
            if(state.phase==="VICTORY") this.play("victory");
            if(state.phase==="DEFEAT") this.play("defeat");
            this.phase=state.phase;
        }
        const pressure=state.phase==="COMBAT"?state.intensity:0;
        if(this.pressure!==pressure || this.mood!==state.level.mood)this.setPressure(state.level.mood,pressure);
        this.setMusic(state.phase==="COMBAT"?
            (state.enemies.some(e=>e.role==="boss")?"boss":"combat"):"planning");
    }
}

export function installAudioControls(manager,panel) {
    const sync=()=>{
        for(const input of panel.querySelectorAll("input[data-volume]")){
            input.value=Math.round(100*manager.settings[input.dataset.volume]);
            input.nextElementSibling.value=input.value+"%";
        }
        panel.querySelector("[data-mute]").setAttribute("aria-pressed",String(manager.settings.muted));
        panel.querySelector("[data-mute]").textContent=manager.settings.muted?"Unmute (M)":"Mute (M)";
    };
    const toggle=()=>{manager.set("muted",!manager.settings.muted);sync();};
    panel.querySelector("[data-mute]").onclick=toggle;
    panel.oninput=e=>{
        if(e.target.dataset.volume){manager.set(e.target.dataset.volume,Number(e.target.value)/100);sync();}
    };
    window.addEventListener("keydown",e=>{
        if(!e.repeat&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&e.key.toLowerCase()==="m"){toggle();}
    });
    document.addEventListener("click",e=>{
        manager.unlock().then(()=>{
            if(e.target.closest("button,summary,a")&&!e.target.closest("[data-audition]")) manager.play("click");
        }).catch(()=>{});
    },true);
    document.addEventListener("pointerover",e=>{
        const button=e.target.closest("button,summary,a");
        if(button&&!button.contains(e.relatedTarget)) manager.play("hover");
    });
    sync();
}

