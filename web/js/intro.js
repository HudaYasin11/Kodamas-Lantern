import {surface, halo} from "./assets.js";

// Timeline positions and durations in seconds; periodic rates are cycles per second.
export const TIMING = Object.freeze({
    duration:42, forestIn:1.8, forestFade:5, approach:3, approachEnd:22,
    windFade:5, musicIn:8, musicFade:7, glowIn:9, glowFade:7,
    focusIn:11, focusDuration:6, heartbeatIn:13, beatPeriod:1.35,
    story:[17,21.6,26.2,30.8], typeDuration:2.35, textFade:.45,
    flash:35.65, flashDuration:.85, titleIn:36, titleFade:1.1,
    endFade:1.05, menuFade:.65, pullback:1.8, hold:.75,
    whooshes:[5.4,8.8,12.1], typeSoundInterval:.17, soundMixInterval:.1,
    drift:.14, shake:2.2, fogSpeed:.035, flightSpeed:.09,
});
const lines=[
    "At dusk, the Blight Spirits pour out of the Cursed Torii Gate.",
    "Only the Heart-Tree Shrine keeps the forest alive.",
    "Kael the Lantern-Keeper and Pip the Kodama must defend it.",
    "Build your lanterns. Carve the maze. Never seal the path.",
];
const W=960,H=540,TAU=Math.PI*2;
const clamp=x=>Math.max(0,Math.min(1,x));
function ease(x){x=clamp(x);return x*x*(3-2*x);}
function ramp(t,start,duration){return ease((t-start)/duration);}
function random(seed){return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);}

function woodland(layer){
    const sheet=surface(W,H),c=sheet.getContext("2d"),rng=random(349+layer);
    const depth=layer/6;
    const ink=c.createLinearGradient(0,0,0,H);
    ink.addColorStop(0,`hsl(176 29% ${23-depth*18}%)`);
    ink.addColorStop(1,`hsl(168 27% ${30-depth*23}%)`);
    c.fillStyle=c.strokeStyle=ink;
    for(let side=0;side<2;side++){
        c.save(); if(side){c.translate(W,0);c.scale(-1,1);}
        for(let i=0;i<5;i++){
            const x=rng()*(320-layer*32), top=x+(rng()-.48)*110, width=6+depth*25+rng()*10;
            c.beginPath();c.moveTo(x-width,H);c.quadraticCurveTo(x+18,H*.43,top-width*.4,-20);
            c.lineTo(top+width*.55,-20);c.quadraticCurveTo(x+width*.4,H*.56,x+width*1.5,H);c.fill();
            const y=rng()*H*.55,tip=top+45+rng()*125;
            c.lineWidth=width*.34;c.beginPath();c.moveTo(top,y+90);c.quadraticCurveTo(tip-60,y+36,tip,y);c.stroke();
            for(let j=0;j<13;j++){
                const lx=tip-rng()*110,ly=y+rng()*29;
                c.beginPath();c.ellipse(lx,ly,7+rng()*13,3+rng()*6,-.6,0,TAU);c.fill();
            }
            if(layer>=4){
                c.lineWidth=2;c.beginPath();c.moveTo(tip,y);c.bezierCurveTo(tip-18,y+36,tip+18,y+55,tip-4,y+80);c.stroke();
            }
        } c.restore();
    }
    return sheet;
}

export function createIntro(canvas,art,audio,onFinish){
    const T=TIMING,c=canvas.getContext("2d",{alpha:false});
    const sky=surface(W,H),s=sky.getContext("2d");
    const wash=s.createLinearGradient(0,0,0,H);
    wash.addColorStop(0,"#111f35");wash.addColorStop(.52,"#527670");wash.addColorStop(1,"#111f26");
    s.fillStyle=wash;s.fillRect(0,0,W,H);
    if(art.supplied.has("level1")){s.globalAlpha=.35;s.drawImage(art.get("level1"),0,0,W,H);}
    const layers=Array.from({length:7},(_,i)=>art.supplied.has("intro_layer_"+i)?art.get("intro_layer_"+i):woodland(i));
    const tree=art.get("shrine"), gold=halo("#ffd68b"), fog=halo("#9bbcb6");
    const vignette=c.createRadialGradient(W/2,H/2,75,W/2,H/2,530);
    vignette.addColorStop(0,"transparent");vignette.addColorStop(1,"#010914f5");
    const rng=random(901), motes=Array.from({length:45},()=>({a:rng()*TAU,p:rng(),speed:.6+rng()}));
    const blurred=surface(240,135), b=blurred.getContext("2d");
    b.drawImage(sky,0,0,240,135); for(const layer of layers)b.drawImage(layer,0,0,240,135);
    const skip=document.querySelector("#skip-intro"),sound=document.querySelector("#intro-audio");
    const caption=document.querySelector("#intro-caption");
    let running=false, frame=0,start=0,held=null,lastBeat=-1,lastLine=-1,lastNote=-1,lastMix=-1,whoosh=0,titleSound=false;
    function finish(){
        if(!running)return;
        running=false;cancelAnimationFrame(frame);held=null;audio.setSceneMix(1,1);onFinish();
    }
    function paint(now){
        if(!running)return;
        const t=(now-start)/1000;
        if(t>=T.duration || (held!==null && (now-held)/1000>=T.hold)){finish();return;}
        skip.style.setProperty("--hold",held===null?"0%":100*clamp((now-held)/(1000*T.hold))+"%");
        const travel=ramp(t,T.approach,T.approachEnd-T.approach),focus=ramp(t,T.focusIn,T.focusDuration);
        const glow=ramp(t,T.glowIn,T.glowFade), beat=Math.max(0,(t-T.heartbeatIn)/T.beatPeriod);
        const pulse=t<T.heartbeatIn?0:Math.exp(-7*(beat%1));
        const drift=Math.sin(t*T.drift*TAU)*(1-focus)*12;
        const shake=Math.sin(t*T.shake*TAU)*Math.sin(travel*Math.PI)*.9;
        c.globalAlpha=1;c.drawImage(sky,0,0,W,H);
        for(let i=0;i<layers.length;i++){
            const depth=(i+1)/layers.length,zoom=1.045+travel*(.13+depth*1.35);
            c.drawImage(layers[i],(W-W*zoom)/2+(drift+shake)*depth,(H-H*zoom)/2+depth*travel*14,W*zoom,H*zoom);
        }
        if(focus<1){c.globalAlpha=.55*(1-focus);c.drawImage(blurred,-10,-6,W+20,H+12);}
        c.globalAlpha=.16;c.drawImage(fog,Math.sin(t*T.fogSpeed*TAU)*135,H*.38,W*.9,95);
        c.globalAlpha=.75;c.strokeStyle="#f6df9c";c.lineWidth=1.25;c.beginPath();
        for(const m of motes){
            const z=(m.p+t*T.flightSpeed*m.speed)%1,r=22+z*z*560;
            const dx=Math.cos(m.a),dy=Math.sin(m.a)*.7;
            c.moveTo(W/2+dx*r,H/2+dy*r);c.lineTo(W/2+dx*(r+2+z*z*15),H/2+dy*(r+2+z*z*15));
        }c.stroke();
        const size=18+glow*146;
        c.globalAlpha=glow*(.67+pulse*.3);c.drawImage(gold,W/2-size,H/2-size,size*2,size*2);
        c.globalAlpha=glow*focus;c.drawImage(tree,W/2-size*.38,H/2-size*.42,size*.76,size*.84);
        c.globalAlpha=1;c.fillStyle=vignette;c.fillRect(0,0,W,H);
        c.fillStyle="black";c.globalAlpha=1-ramp(t,T.forestIn,T.forestFade);c.fillRect(0,0,W,H);
        if(t-lastMix>=T.soundMixInterval || lastMix<0){
            audio.setSceneMix(ramp(t,0,T.windFade),ramp(t,T.musicIn,T.musicFade));lastMix=t;
        }
        if(whoosh<T.whooshes.length && t>=T.whooshes[whoosh])audio.play("undo",whoosh++%2?14:1);
        if(t>=T.heartbeatIn && t<T.flash && Math.floor(beat)!==lastBeat){lastBeat=Math.floor(beat);audio.play("introBeat");}
        let idx=-1;for(let i=0;i<T.story.length;i++)if(t>=T.story[i])idx=i;
        if(idx>=0 && t<T.flash){
            const age=t-T.story[idx],line=lines[idx],n=Math.min(line.length,Math.ceil(age/T.typeDuration*line.length));
            if(lastLine!==idx){caption.textContent=line;lastLine=idx;}
            if(n<line.length && t-lastNote>T.typeSoundInterval){audio.play("introType");lastNote=t;}
            c.globalAlpha=clamp(((T.story[idx+1]??T.flash)-t)/T.textFade);
            c.font="21px Georgia";c.fillStyle="#fff1ce";c.shadowColor="#081119";c.shadowBlur=9;c.textAlign="left";
            c.fillText(line.slice(0,n),(W-c.measureText(line).width)/2,H*.78);c.shadowBlur=0;
        }
        if(t>=T.flash){
            if(!titleSound){audio.play("skill");titleSound=true;caption.textContent="Kodama’s Lantern: Shrine Defense";}
            c.globalAlpha=1-ramp(t,T.flash,T.flashDuration);c.fillStyle="#ffefd0";c.fillRect(0,0,W,H);
            c.globalAlpha=ramp(t,T.titleIn,T.titleFade);c.textAlign="center";c.shadowBlur=18;c.shadowColor="#f3bb6f";
            c.fillStyle="#fff3cb";c.font="bold 57px Georgia";c.fillText("KODAMA'S LANTERN:",W/2,H*.46);
            c.font="27px Georgia";c.fillText("SHRINE DEFENSE",W/2,H*.56);c.shadowBlur=0;
        }
        c.globalAlpha=ramp(t,T.duration-T.endFade,T.endFade);c.fillStyle="black";c.fillRect(0,0,W,H);c.globalAlpha=1;
        sound.hidden=audio.ctx?.state==="running";
        frame=requestAnimationFrame(paint);
    }
    window.addEventListener("keydown",e=>{
        if(running && (e.code==="Space"||e.key==="Escape")){e.preventDefault();finish();}
    });
    skip.onpointerdown=e=>{if(e.button===0){skip.setPointerCapture(e.pointerId);held=performance.now();}};
    skip.onpointerup=skip.onpointercancel=skip.onlostpointercapture=()=>{held=null;};
    skip.onclick=e=>{if(e.detail===0)finish();};
    window.addEventListener("blur",()=>{held=null;});
    sound.onclick=()=>audio.unlock().catch(()=>{});
    return {play(){
        cancelAnimationFrame(frame);canvas.width=W;canvas.height=H;caption.textContent="";
        running=true;held=null;whoosh=0;lastBeat=lastNote=lastMix=lastLine=-1;titleSound=false;
        start=performance.now();audio.setSceneMix(0,0);paint(start);
    }};
}

