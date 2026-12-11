import {CELL, LEFT, TOP, worldX as X, worldY as Y} from "./field.js";

// Durations in seconds. Ripple delay is per tile of distance from the gate.
export const MAZE = Object.freeze({
    ripple:.052, rise:.38, terrain:1.35, drawPath:.58, explore:.52, reroute:.48,
    drop:.48, ring:.75, lift:.66, refund:.88, stagger:.035, sealPulse:.48,
    gatePulse:.55, trailInterval:.14, trailLife:.9, roundPan:1.35,
    roundCard:1.6, roundFade:1.15, nextLevel:2.1, tutorialStart:2.15, lesson:2.1,
});
export const unit=n=>Math.min(1,Math.max(0,n));
export const sealed=p=>p && !p.valid && /seal|trap/.test(p.reason);

export function refundOrbs(canvas,x,y){
    const field=canvas.getBoundingClientRect(),hud=document.querySelector("#essence").getBoundingClientRect();
    const sx=field.left+X(x)*field.width/1600, sy=field.top+Y(y)*field.height/1000;
    const dx=hud.left+hud.width/2-sx,dy=hud.top+hud.height/2-sy;
    for(let i=0;i<7;i++){
        const orb=document.createElement("i");
        orb.className="essence-orb"; orb.setAttribute("aria-hidden","true");
        orb.style.left=sx+"px"; orb.style.top=sy+"px"; document.body.append(orb);
        const flight=orb.animate([
            {transform:"translate(0,0) scale(.5)",opacity:0},
            {transform:`translate(${(i-3)*9}px,-24px)`,opacity:1,offset:.2},
            {transform:`translate(${dx}px,${dy}px) scale(.45)`,opacity:0}
        ],{duration:MAZE.refund*1000,delay:i*MAZE.stagger*1000,easing:"ease-in"});
        flight.onfinish=flight.oncancel=()=>orb.remove();
    }
}

export function terrainTile(c,art,s,x,y,p,occupied){
    if(p<=0)return;
    const tile=s.tiles[y][x], swamp=tile==="swamp", k=unit(p);
    const size=CELL*(swamp?Math.sqrt(k):1-(1-k)**3);
    const left=X(x)-size/2,top=Y(y)-size/2;
    c.globalAlpha=k*(swamp?.67:.13);
    c.drawImage(art.get(swamp?"swamp":"grass"),left,top,size,size);
    c.globalAlpha=k;c.strokeStyle="#e0e5b931";c.strokeRect(left,top,size,size);
    if(tile==="blocked"&&!occupied){
        const img=art.get((x+y)%4?"tree":"rock");
        const scale=94/Math.max(img.width,img.height),w=img.width*scale,h=img.height*scale;
        c.drawImage(img,X(x)-w/2,Y(y)+35-h*k,w,h*k);
    }
    c.globalAlpha=1;
}

export function trace(c,path,fraction){
    if(!path.length||fraction<=0)return;
    const steps=unit(fraction)*(path.length-1),last=Math.floor(steps);
    c.beginPath();c.moveTo(X(path[0][0]),Y(path[0][1]));
    for(let i=1;i<=last;i++)c.lineTo(X(path[i][0]),Y(path[i][1]));
    if(last+1<path.length){
        const a=path[last],b=path[last+1],f=steps-last;
        c.lineTo(X(a[0]+(b[0]-a[0])*f),Y(a[1]+(b[1]-a[1])*f));
    }
    c.stroke();
}

export function roundCamera(canvas){
    canvas.animate([{transform:"scale(1.12) translateX(3%)"},
        {transform:"scale(1.08) translateX(-2%)",offset:.6},{transform:"none"}],
        {duration:MAZE.roundPan*1000,easing:"ease-in-out"});
}

export function roundCard(text){
    const card=document.querySelector("#round-card");
    card.textContent=text;
    card.getAnimations().forEach(a=>a.cancel());
    card.animate([{opacity:0},{opacity:1,offset:.18},{opacity:1,offset:.72},{opacity:0}],
        {duration:MAZE.roundCard*1000});
}

