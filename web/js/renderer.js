import {MAZE,unit,sealed,terrainTile,trace,refundOrbs} from "./maze.js";
import {surface, halo} from "./assets.js";
import {CELL, LEFT, TOP, worldX as X, worldY as Y} from "./field.js";

const W=1600, H=1000, TAU=Math.PI*2;
const colors={glow_lantern:"#ffe59a",frost_bell:"#acf1fa",ember_brazier:"#ff995d"};
const skills={blizzard_spire:"frost_bell",frost_bell_chime:"frost_bell",ember_brazier:"ember_brazier",astral_mirror:"ember_brazier"};
function scaled(img,w,h) {
    const out=surface(w,h);
    out.getContext("2d").drawImage(img,0,0,w,h);
    return out;
}
function sprite(c,img,x,y,height,width=height) {
    const scale=Math.min(width/img.width,height/img.height);
    const w=img.width*scale,h=img.height*scale;
    c.drawImage(img,x-w/2,y-h,w,h);
}
function shadow(c,x,y,r) {
    c.fillStyle="#15252266"; c.beginPath(); c.ellipse(x,y,r,r*.28,0,0,TAU); c.fill();
}
function line(path) {
    const out=new Path2D();
    for(let i=0;i<path.length;i++) {
        const p=path[i];
        if(i) out.lineTo(X(p[0]),Y(p[1])); else out.moveTo(X(p[0]),Y(p[1]));
    }
    return out;
}
function waterMotion(c, state, clock) {
    if (state.level.id !== 2) return;
    c.save();
    c.strokeStyle = "#a6e9d055";
    c.lineWidth = 2;
    for (let y = 0; y < state.tiles.length; y++) for (let x = 0; x < state.tiles[y].length; x++) {
        if (state.tiles[y][x] !== "swamp") continue;
        const cx = LEFT + x * CELL + CELL / 2;
        const cy = TOP + y * CELL + CELL / 2;
        const pulse = 8 + 3 * Math.sin(clock * 1.7 + x * .9 + y * .6);
        c.globalAlpha = .22 + .08 * Math.sin(clock * 1.1 + x + y);
        c.beginPath();
        c.ellipse(cx, cy, pulse * 1.7, pulse * .55, 0, 0, TAU);
        c.stroke();
    }
    c.restore();
}
const dash=[14,19], previewDash=[9,8], solid=[];

export function createRenderer(canvas,art,debug) {
    const c=canvas.getContext("2d",{alpha:false});
    const landscape=surface(W,H), base=landscape.getContext("2d");
    const canopy=surface(W,130), leaves=canopy.getContext("2d");
    const darkness=surface(W/4,H/4), night=darkness.getContext("2d");
    const mist=halo("#bcd9cc"), light=halo("white"), bloom=art.get("glow");
    const mote=scaled(bloom,10,10);
    const shade=surface(W/2,H/2), v=shade.getContext("2d");
    const vignette=v.createRadialGradient(400,245,140,400,245,460);
    vignette.addColorStop(0,"transparent"); vignette.addColorStop(1,"#081d279c");
    v.fillStyle=vignette; v.fillRect(0,0,800,500);
    const walkers={}, towerImages={};
    for(const kind of ["soot_skitterer","wisp_phantom","blight_golem"]) {
        const frames=[];
        for(let i=1;i<=4;i++) if(art.supplied.has(kind+"_"+i)) frames.push(art.get(kind+"_"+i));
        if(frames.length!==4) frames.splice(1);
        if(!frames.length) frames.push(art.get(kind+"_1"));
        const h=kind==="blight_golem"?84:58;
        walkers[kind]=frames.map(img=>scaled(img,Math.max(1,Math.round(img.width*h/img.height)),h));
    }
    for(const k of Object.keys(colors)) towerImages[k]=[art.supplied.has(k+"_unlit")?art.get(k+"_unlit"):art.get(k+"_lit"),art.get(k+"_lit")];
    const flies=Array.from({length:150},()=>({x:Math.random()*W,y:Math.random()*H,seed:Math.random()*TAU}));
    // Batch fireflies into translucent swarms; each group has its own drift and pulse.
    const swarms=Array.from({length:3},(_,group)=>{
        const stamp=surface(W/2,H/2), b=stamp.getContext("2d");
        for(let i=group;i<flies.length;i+=3){
            const f=flies[i]; b.globalAlpha=.45+.48*Math.abs(Math.sin(f.seed));
            b.drawImage(mote,f.x/2,f.y/2,5,5);
        }
        return stamp;
    });
    const shadowStamp=surface(68,26), sc=shadowStamp.getContext("2d");
    shadow(sc,34,13,31);
    const pool=Array.from({length:320},()=>({ttl:0}));
    const oldById=new Map(), recoil=new Map(), tiers=new Set();
    let head=0, staticState, lastState, route, preview, previewLine, clock=0, last=0;
    let happy=0,worry=0,shake=0,stopUntil=0,px=56,py=470,frames=0,fpsAt=0;
    let dpr=0,styleW=0,styleH=0,quality=1,slowWindows=0;
    let nextLight=0, lastLit, lastLightTowers;
    let backdrop, growth=-Infinity, edit=null, gate=-Infinity, clear=-Infinity, nextTrail=0;
    const drops=new Map();
    const trail=Array.from({length:400},()=>({x:0,y:0,time:-Infinity}));
    let trailHead=0, trailUntil=-Infinity, nextTrailPaint=0;
    const tracks=surface(W/4,H/4), ink=tracks.getContext("2d");
    const ghosts={};
    for(const kind of Object.keys(colors)){
        const source=towerImages[kind][1], pair=[];
        for(const tint of ["#b7ffc6","#ff6269"]){
            const img=scaled(source,source.width,source.height), brush=img.getContext("2d");
            brush.globalCompositeOperation="source-atop";brush.globalAlpha=.7;
            brush.fillStyle=tint;brush.fillRect(0,0,img.width,img.height);pair.push(img);
        }
        ghosts[kind]=pair;
    }
    const observer=new ResizeObserver(entries=>{
        const box=entries[0].contentRect; styleW=box.width; styleH=box.height;
        dpr=0;
    });
    observer.observe(canvas);
    function rebuild(s) {
        base.drawImage(art.get("level"+s.level.id),0,0,W,H);
        leaves.globalCompositeOperation="source-over";
        leaves.clearRect(0,0,W,130);
        leaves.drawImage(landscape,0,0,W,130,0,0,W,130);
        const fade=leaves.createLinearGradient(0,0,0,130);
        fade.addColorStop(0,"white"); fade.addColorStop(1,"transparent");
        leaves.globalCompositeOperation="destination-in";
        leaves.fillStyle=fade; leaves.fillRect(0,0,W,130);
        for(let y=0;y<10;y++) for(let x=0;x<16;x++) {
            terrainTile(base,art,s,x,y,1,s.towers.some(a=>a.x===x&&a.y===y));
        }
        staticState=s; route=line(s.path); backdrop=null;
    }
    function changed(s) {
        if(!staticState || s.level.id!==staticState.level.id || s.towers.length!==staticState.towers.length) return true;
        for(let i=0;i<s.towers.length;i++){
            const a=s.towers[i],b=staticState.towers[i];
            if(a.x!==b.x||a.y!==b.y) return true;
        }
        return false;
    }
    function emit(kind,x,y,amount,label="",dx=0,dy=0) {
        for(let i=0;i<amount;i++){
            const p=pool[head]; head=(head+1)%pool.length;
            p.kind=kind; p.x=x; p.y=y; p.dx=dx; p.dy=dy; p.label=label;
            p.vx=(Math.random()-.5)*140; p.vy=-25-Math.random()*85;
            p.life=p.ttl=kind==="shot"?.15:kind==="number"?.68:.3+Math.random()*.42;
            p.size=kind==="smoke"?30:kind==="rock"?20:10;
        }
    }
    function events(items) {
        for(const e of items){
            const x=e.position?X(e.position[0]):0,y=e.position?Y(e.position[1]):0;
            if(e.type==="tower_placed" || e.type==="tower_undone"){
                edit={event:e,start:clock,old:lastState?.path||[]};
                if(e.type==="tower_placed"){
                    drops.set(e.y*16+e.x,clock);
                    emit("spark",X(e.x),Y(e.y),12);
                }else{
                    drops.delete(e.y*16+e.x);
                    refundOrbs(canvas,e.x,e.y);
                }
            }else if(e.type==="enemy_spawned") gate=clock;
            else if(e.type==="wave_cleared") clear=clock;
            else if(e.type==="tower_fired"){
                recoil.set(e.tile[1]*16+e.tile[0],clock+.16);
                emit("shot",X(e.tile[0]),Y(e.tile[1])-28,1,e.tower_type,x,y);
            } else if(e.type==="enemy_hit"){
                emit("spark",x,y,5); emit("number",x,y-25,1,String(Math.round(e.damage)));
                if(e.enemy_type==="blight_golem"){shake=.2; stopUntil=performance.now()+55;}
            } else if(e.type==="enemy_died"){
                happy=.7; emit("smoke",x,y,8);
                if(e.enemy_type==="blight_golem") emit("rock",x,y,14);
            } else if(e.type==="enemy_leaked") worry=.8;
            else if(e.type==="skill_unlocked" && skills[e.skill_id]) tiers.add(skills[e.skill_id]);
        }
    }
    function lighting(x,y,r,alpha){
        night.globalAlpha=alpha; night.drawImage(light,(x-r)/4,(y-r)/4,r/2,r/2);
    }
    function draw(s,prev,mix,cursor,paused,selection="glow_lantern",reduced=false,refreshRate=60){
        const now=performance.now(),dt=paused||now<stopUntil?0:Math.min(.05,(now-last)/1000);
        last=now; clock+=dt; frames++;
        const ratio=Math.min(devicePixelRatio||1,reduced?1:2)*quality;
        if(dpr!==ratio && styleW>0 && styleH>0){
            canvas.width=Math.max(1,Math.round(styleW*ratio)); canvas.height=Math.max(1,Math.round(styleH*ratio)); dpr=ratio;
        }
        c.setTransform(canvas.width/W,0,0,canvas.height/H,0,0);
        if(s!==lastState){
            if(changed(s)) rebuild(s);
            oldById.clear(); for(const e of prev.enemies) oldById.set(e.id,e);
            lastState=s;
        }
        c.save();
        if(shake>0){shake=Math.max(0,shake-dt); c.translate(Math.sin(clock*76)*shake*15,Math.cos(clock*61)*shake*10);}
        if(!backdrop || backdrop.width!==canvas.width || backdrop.height!==canvas.height)
            backdrop=scaled(landscape,canvas.width,canvas.height);
        const age=clock-growth;
        if(age<MAZE.terrain){
            c.drawImage(art.get("level"+s.level.id),0,0,W,H);
            for(let y=0;y<s.tiles.length;y++)for(let x=0;x<s.tiles[y].length;x++){
                const delay=Math.hypot(x-s.level.start[0],y-s.level.start[1])*MAZE.ripple;
                terrainTile(c,art,s,x,y,(age-delay)/MAZE.rise,
                    s.tiles[y][x]==="blocked" && s.towers.some(a=>a.x===x&&a.y===y));
            }
        }else c.drawImage(backdrop,0,0,W,H);
        waterMotion(c, s, clock);
        // Sway a narrow canopy strip while the central playfield stays still.
        c.drawImage(canopy,Math.sin(clock*.6)*3,-2,W,132);
        const sy=Y(s.level.start[1]), gx=X(s.level.goal[0]), gy=Y(s.level.goal[1]);
        const gatePhase=unit((clock-gate)/MAZE.gatePulse);
        if(gatePhase<1){
            const r=50+gatePhase*55;c.globalAlpha=1-gatePhase;
            c.drawImage(bloom,X(s.level.start[0])-r,sy-r,r*2,r*2);c.globalAlpha=1;
        }
        sprite(c,art.get("gate"),X(s.level.start[0]),sy+24,85);
        sprite(c,art.get("shrine"),gx,gy+31,110);
        for(const a of s.towers) shadow(c,X(a.x),Y(a.y)+25,30);
        for(const e of s.enemies) c.drawImage(shadowStamp,X(e.x)-23,Y(e.y)+6,46,18);
        const path=s.path,elapsed=edit?clock-edit.start:Infinity;
        let reveal=unit((age-MAZE.terrain)/MAZE.drawPath);
        c.lineJoin="round";c.lineCap="round";
        if(edit && elapsed<MAZE.explore+MAZE.reroute){
            reveal=unit((elapsed-MAZE.explore)/MAZE.reroute);
            const nodes=edit.event.explored_order,n=Math.floor(unit(elapsed/MAZE.explore)*nodes.length);
            c.fillStyle="#80c8ff";c.globalAlpha=.28*(1-reveal);
            for(let i=0;i<n;i++){
                const [x,y]=nodes[i];c.fillRect(LEFT+x*CELL+3,TOP+y*CELL+3,CELL-6,CELL-6);
            }
            c.globalAlpha=(1-reveal)*.75;c.lineWidth=4;c.strokeStyle="#ffd37e";trace(c,edit.old,1);
        }
        c.globalAlpha=1;c.lineWidth=8;c.strokeStyle="#473919a8";
        if(reveal===1)c.stroke(route);else trace(c,path,reveal);
        c.lineWidth=4;c.strokeStyle="#ffe1a0";c.setLineDash(dash);c.lineDashOffset=-clock*40;
        if(reveal===1)c.stroke(route);else trace(c,path,reveal);
        c.setLineDash(solid);
        if(s.enemies.length && clock>=nextTrail){
            nextTrail=clock+MAZE.trailInterval;trailUntil=clock+MAZE.trailLife;
            for(const enemy of s.enemies){
                const mark=trail[trailHead];trailHead=(trailHead+1)%trail.length;
                mark.x=X(enemy.x);mark.y=Y(enemy.y)+14;mark.time=clock;
            }
        }
        if(clock<trailUntil){
            if(clock>=nextTrailPaint){
                ink.clearRect(0,0,tracks.width,tracks.height);
                for(const mark of trail){
                    const f=1-(clock-mark.time)/MAZE.trailLife;
                    if(f>0){ink.globalAlpha=f*.46;ink.drawImage(shadowStamp,(mark.x-16)/4,(mark.y-5)/4,8,3);}
                }
                nextTrailPaint=clock+MAZE.trailInterval;
            }
            c.drawImage(tracks,0,0,W,H);
        }
        c.globalAlpha=1;
        for(let i=0;reveal===1 && path.length>1 && i<8;i++){
            const t=(clock*1.4+i*(path.length-1)/8)%(path.length-1),a=path[Math.floor(t)],b=path[Math.floor(t)+1],f=t%1;
            c.drawImage(bloom,X(a[0]+(b[0]-a[0])*f)-6,Y(a[1]+(b[1]-a[1])*f)-6,12,12);
        }
        const lit=s.wave.current>0;
        for(const a of s.towers){
            const x=X(a.x),y=Y(a.y),kick=Math.max(0,(recoil.get(a.y*16+a.x)||0)-clock);
            const images=towerImages[a.type];
            if(tiers.has(a.type)||a.level>1) c.drawImage(bloom,x-45,y-40,90,80);
            // The supplied lit painting also represents dormant towers if no alternate exists.
            const drop=clock-(drops.get(a.y*16+a.x)??-Infinity);
            const f=unit(drop/MAZE.drop);
            const offset=-95*(1-f)**3+Math.sin(f*Math.PI*3)*12*(1-f);
            if(drop<MAZE.ring){
                const ring=drop/MAZE.ring;c.globalAlpha=1-ring;c.strokeStyle="#ffdc8d";
                c.lineWidth=3;c.beginPath();c.ellipse(x,y+24,12+ring*55,5+ring*21,0,0,TAU);c.stroke();c.globalAlpha=1;
            }
            sprite(c,images[Number(lit)],x,y+32+offset,107-kick*75,80);
        }
        if(edit?.event.type==="tower_undone" && elapsed<MAZE.lift){
            const e=edit.event,f=elapsed/MAZE.lift;c.globalAlpha=1-f;
            sprite(c,towerImages[e.tower_type][1],X(e.x),Y(e.y)+32-f*75,107,80);
            c.globalAlpha=1;
        }
        for(const e of s.enemies){
            const old=oldById.get(e.id)||e,x=X(old.x+(e.x-old.x)*mix),y=Y(old.y+(e.y-old.y)*mix);
            const cycle=walkers[e.type],phase=clock*9+e.id,h=e.type==="blight_golem"?84:58;
            const bob=cycle.length===1?Math.sin(phase)*3:0;
            const img=cycle[Math.floor(phase)%cycle.length];
            const scale=e.role==="mini"?.70:e.role==="boss"?1.4:1;
            const width=img.width*scale*(1-bob*.009),height=img.height*scale*(1+bob*.009);
            if(e.enraged){c.globalAlpha=.5;c.drawImage(bloom,x-45,y-60,90,90);c.globalAlpha=1;}
            if(old.x>e.x){
                c.save(); c.translate(x,y+19+bob); c.scale(-1,1);
                c.drawImage(img,-width/2,-height,width,height); c.restore();
            }else c.drawImage(img,x-width/2,y+19+bob-height,width,height);
            if(e.hp<e.max_hp){c.fillStyle="#192722";c.fillRect(x-21,y-height+10,42,5);c.fillStyle="#bce791";c.fillRect(x-20,y-height+11,40*e.hp/e.max_hp,3);}
        }
        happy=Math.max(0,happy-dt); worry=Math.max(0,worry-dt);
        px+=(52+(cursor?(cursor.x/15)*27:0)-px)*dt*3;
        py+=(sy-70+(cursor?(cursor.y-4)*6:0)-py)*dt*3;
        if(sealed(cursor?.preview)) worry=1;
        const pipX=px+Math.sin(clock*28)*worry*9,pipY=py+Math.sin(clock*3)*5-Math.abs(Math.sin(clock*12))*happy*18;
        sprite(c,art.get("kael"),46,sy+55,100); sprite(c,art.get("pip"),pipX,pipY,40);
        let count=0;
        // Projectiles and impact particles use the same bounded arena, in separate passes.
        for(let pass=0;pass<2;pass++) for(const p of pool){
            if(p.ttl<=0 || (p.kind==="shot") !== (pass===0)) continue;
            count++; p.ttl=Math.max(0,p.ttl-dt); const f=1-p.ttl/p.life;
            c.globalAlpha=1-f;
            if(pass===0){
                const x=p.x+(p.dx-p.x)*f,y=p.y+(p.dy-p.y)*f;
                c.strokeStyle=colors[p.label]; c.lineWidth=4; c.beginPath();
                c.moveTo(x-(p.dx-p.x)*.22,y-(p.dy-p.y)*.22); c.lineTo(x,y); c.stroke();
                const fx=p.label==="ember_brazier"?"ember":p.label==="frost_bell"?"shard":"spark";
                c.drawImage(art.get(fx),x-8,y-8,16,16);
                if(dt && p.label==="ember_brazier") emit("smoke",x,y,1);
            }else{
                p.x+=p.vx*dt; p.y+=p.vy*dt;
                if(p.kind==="number"){c.font="bold 21px Georgia";c.fillStyle="#fff2cb";c.fillText(p.label,p.x,p.y);}
                else c.drawImage(art.get(p.kind),p.x-p.size/2,p.y-p.size/2,p.size,p.size);
            }
        }
        c.globalAlpha=1;
        for(let i=0;i<(reduced?0:swarms.length);i++){
            c.globalAlpha=.62+.28*Math.sin(clock*1.3+i*2);
            c.drawImage(swarms[i],Math.sin(clock*.42+i)*12,Math.cos(clock*.35+i)*9,W,H);
        }
        c.fillStyle="#fae9ba"; c.globalAlpha=.55;
        for(let i=0;i<(reduced?0:24);i++){
            const a=flies[i];
            c.fillRect((a.x+clock*7)%W,a.y+Math.sin(clock*.52+a.seed)*9,2,3);
        }
        c.globalAlpha=1;
        // The soft mask can move at 12 Hz while sprites and bloom interpolate each frame.
        if (now >= nextLight || lit !== lastLit || s.towers !== lastLightTowers) {
            nextLight = now + 1000 / 12;
            lastLit = lit;
            lastLightTowers = s.towers;
            night.globalAlpha=1;night.globalCompositeOperation="source-over";
            night.clearRect(0,0,W/4,H/4);night.fillStyle="#13203965";night.fillRect(0,0,W/4,H/4);
            night.globalCompositeOperation="destination-out";
            lighting(gx,gy,155,.98);lighting(pipX,pipY,78,.95);
            if(lit) for(const a of s.towers) lighting(X(a.x),Y(a.y)-12,125+4*Math.sin(clock*6+a.x),.95);
        }
        c.drawImage(darkness,0,0,W,H); c.globalCompositeOperation="lighter";
        c.globalAlpha=.36;c.drawImage(bloom,gx-65,gy-75,130,130);c.drawImage(bloom,pipX-26,pipY-42,52,52);
        if(lit) for(const a of s.towers){c.globalAlpha=.27+.05*Math.sin(clock*5+a.x);c.drawImage(bloom,X(a.x)-40,Y(a.y)-70,80,80);}
        c.globalCompositeOperation="source-over";c.globalAlpha=.12;
        for(let i=0;i<(reduced?0:4);i++) c.drawImage(mist,((clock*(8+i)+i*490)%2200)-450,160+i*170,660,110);
        c.globalAlpha=1;c.drawImage(shade,0,0,W,H);
        const clearPhase=(clock-clear)/MAZE.roundFade;
        if(clearPhase<1){
            c.fillStyle="#ffcf71";c.globalAlpha=.32*Math.sin(clearPhase*Math.PI);
            c.fillRect(0,0,W,H);c.globalAlpha=1;
        }
        if(cursor && cursor.preview){
            const bad=!cursor.preview.valid;
            c.globalAlpha=bad?.48+.35*Math.sin(clock*TAU/MAZE.sealPulse):.62;
            sprite(c,ghosts[selection][Number(bad)],X(cursor.x),Y(cursor.y)+32,107,80);
            c.globalAlpha=1;
            c.fillStyle=cursor.preview?(cursor.preview.valid?"#79f3ae66":"#fa665f88"):"#ffffff30";
            c.fillRect(LEFT+cursor.x*CELL,TOP+cursor.y*CELL,CELL,CELL);
            if(cursor.preview?.valid){
                if(preview!==cursor.preview){preview=cursor.preview;previewLine=line(preview.path);}
                c.strokeStyle="#88ffc4";c.lineWidth=5;c.setLineDash(previewDash);c.stroke(previewLine);c.setLineDash(solid);
            }
        }
        c.restore();
        if(now-fpsAt>=500){
            const measured=frames*1000/(now-fpsAt);
            if(fpsAt && measured<refreshRate*.88) slowWindows++;
            else slowWindows=0;
            if(slowWindows>=2 && quality>.55){
                quality=Math.max(.55,quality*.8);
                slowWindows=0;
            }
            debug.textContent=Math.round(measured)+" FPS · "+(count+(reduced?0:flies.length+24))+" particles";
            fpsAt=now;frames=0;
        }
    }
    draw.events=events;
    draw.stopped=()=>performance.now()<stopUntil;
    draw.reset=()=>{growth=clock;edit=null;drops.clear();gate=clear=trailUntil=-Infinity;for(const mark of trail)mark.time=-Infinity;staticState=lastState=null; tiers.clear();recoil.clear();happy=worry=shake=stopUntil=0;for(const p of pool)p.ttl=0;};
    return draw;
}

