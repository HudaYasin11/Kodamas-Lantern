import {xraySnapshot} from "./bridge.js";
import {CAMERA,COLS,LOGICAL_H,LOGICAL_W,applyCameraTransform,cellCenter,logicalToClient,traceDiamond,viewportFit} from "./field.js?v=3d22";

const escape=value=>String(value).replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
const fmt=n=>Number.isInteger(n)?String(n):Number(n).toFixed(2);
const key=(x,y)=>y*COLS+x;


function heapTree(values){
    if(!values.length)return "<em>Empty heap</em>";
    const levels=Math.floor(Math.log2(values.length))+1;
    const w=Math.max(205,2**(levels-1)*40),h=levels*36;
    const pos=i=>{
        const depth=Math.floor(Math.log2(i+1)),width=2**depth;
        return [w*(i+1-width+.5)/width,depth*36+14];
    };
    let edges="",nodes="";
    values.forEach((v,i)=>{
        const [x,y]=pos(i);
        if(i){const [px,py]=pos(Math.floor((i-1)/2));edges+=`<line x1="${px}" y1="${py}" x2="${x}" y2="${y}"/>`;}
        nodes+=`<g ${i===0?'id="xr-root"':''}><rect x="${x-18}" y="${y-10}" width="36" height="20" rx="6"/><text x="${x}" y="${y+4}">${fmt(v)}</text></g>`;
    });
    return `<svg class="xr-tree" width="${w}" height="${h}" aria-label="Heap in array order">${edges}${nodes}</svg>`;
}

function skillTree(node){
    return `<li class="${node[3]?"learned":""}"><span>${escape(node[1])}</span>${node[8].length?
        "<ul>"+node[8].map(skillTree).join("")+"</ul>":""}</li>`;
}

export function createInspector({canvas,active,audio,advance}){
    const root=document.querySelector("#xray"),map=document.querySelector("#xr-map"),ctx=map.getContext("2d");
    const find=id=>root.querySelector("#xr-"+id);
    const slider=find("slider"),picker=find("tower"),wire=find("wire"),dot=find("dot");
    let open=false,viva=false,held=false,pending=false,epoch=0,revision=-1,graph=null,data=null;
    let lastPoll=-Infinity,cursor=0,history=[],read=0,selected=null,step=0,follow=true;
    let rateAt=0,rateBase=0,countsBase={},lastCaption=0,anchor=null,rect=null;
    const cache=new Map();
    function html(id,markup){
        if(cache.get(id)===markup)return;
        cache.set(id,markup);find(id).innerHTML=markup;
    }
    function overlay(){
        if(map.width!==canvas.width || map.height!==canvas.height){
            map.width=canvas.width||LOGICAL_W;
            map.height=canvas.height||LOGICAL_H;
        }
        ctx.setTransform(1,0,0,1,0,0);
        ctx.clearRect(0,0,map.width,map.height);
        if(!graph || !open)return;
        ctx.save();
        applyCameraTransform(ctx,map.width,map.height);
        const {order,start,path}=graph;
        const frontier=new Set([key(...start)]);
        for(let i=0;i<step;i++){
            const [x,y]=order[i],id=key(x,y);frontier.delete(id);
            ctx.fillStyle=`hsla(${215-150*i/Math.max(1,order.length-1)},85%,62%,.48)`;
            traceDiamond(ctx,x,y);ctx.fill();
            for(const [nx,ny] of graph.added[i])frontier.add(key(nx,ny));
        }
        ctx.strokeStyle="#81ffed";ctx.lineWidth=3.5;
        for(const id of frontier){traceDiamond(ctx,id%COLS,Math.floor(id/COLS));ctx.stroke();}
        if(step===order.length){
            ctx.strokeStyle="#ffd77e";ctx.lineWidth=5;ctx.beginPath();
            path.forEach(([x,y],i)=>{const pt=cellCenter(x,y);i?ctx.lineTo(pt.x,pt.y):ctx.moveTo(pt.x,pt.y);});ctx.stroke();
        }
        ctx.restore();
        find("graph-stats").textContent=`Step ${step}/${order.length} · Frontier ${frontier.size} · Final cost ${graph.cost}`;
    }
    for(const panel of root.querySelectorAll("[data-group]")){
        const indicator=document.createElement("i");
        indicator.className="xr-indicator";
        indicator.setAttribute("aria-hidden","true");
        panel.prepend(indicator);
    }
    function textValue(id,value){
        const node=find(id);
        if(node.textContent!==value)node.textContent=value;
    }
    function caption(op){
        if(!op)return;
        find("caption").textContent=(held?"Review #"+op[0]+" · ":"")+op[5]+"  "+op[4];
        const panel=root.querySelector('[data-group="'+op[2]+'"]');
        // Animate a small compositor layer; repainting a blurred shadow across
        // a whole glass panel for every heap operation is costly in combat.
        const indicator=panel?.querySelector(".xr-indicator");
        if(indicator){
            indicator.getAnimations().forEach(animation=>animation.cancel());
            indicator.animate([{opacity:1},{opacity:0}],{duration:280});
        }
        audio.play("introType");
    }
    function layout(){
        if(!open)return;
        rect=canvas.getBoundingClientRect();
        const r=find("root")?.getBoundingClientRect();
        anchor=r?{x:r.x+r.width/2,y:r.y+r.height/2}:null;
        overlay();
    }
    function render(d){
        if(d.graph){
            graph=d.graph;revision=d.revision;slider.max=graph.order.length;
            step=follow?graph.order.length:Math.min(step,graph.order.length);
            slider.value=step;overlay();
        }
        html("tower",d.towers.map(([x,y,k])=>`<option value="${x},${y}">${escape(k)} (${x},${y})</option>`).join("")||"<option>No towers</option>");
        if(d.heap){
            selected=d.heap.tile;picker.value=selected.join(",");
            textValue("policy",d.heap.max?"Max-Heap (HP)":"Min-Heap (distance to Shrine)");
            html("array",d.heap.array.map((n,i)=>`<b class="${i?"":"first"}">${fmt(n)}</b>`).join("")||"[]");
            html("heap-tree",heapTree(d.heap.array));
            textValue("target",d.heap.root?`Cached root · enemy #${d.heap.root[1]}`:"No targets in range");
        }else{
            selected=null;find("policy").textContent="Place a tower to inspect its heap.";
            html("array","[]");html("heap-tree","");find("target").textContent="";
        }
        html("stack",d.stack.map((a,i)=>`<li class="${i?"":"first"}">${escape(a[0])} · (${a[1]},${a[2]}) · ${a[4]} essence</li>`).join("")||"<li>Empty</li>");
        html("queue",d.queue.map((name,i)=>`<b class="${i?"":"first"}">${escape(name)}</b>`).join(" → ")||"Empty");
        html("hash",d.buckets.map((chain,i)=>`<li class="${i===d.bucket?"first":""}">${i} · ${chain.map(escape).join(" → ")||"∅"}</li>`).join(""));
        textValue("hash-stats",`Load ${d.load.toFixed(2)} · ${d.collisions} collisions · Last key ${d.key??"—"}`);
        html("skills",skillTree(d.skills));textValue("check",d.check??"No prerequisite checked yet.");
        if(d.ops.length){
            history.push(...d.ops);if(history.length>256)history=history.slice(-256);
            cursor=d.ops.at(-1)[0];
            const recent=d.ops.at(-1);
            if(!viva&&!held){read=cursor;caption(recent);}
            for(const group of ["stack","queue"]){
                const op=d.ops.findLast(row=>row[2]===group);
                if(op){
                    find(group+"-op").textContent=op[5];
                    find(group).animate([{transform:group==="stack"?"translateY(-6px)":"translateX(8px)",opacity:.55},{transform:"none",opacity:1}],{duration:280});
                }
            }
        }
        const now=performance.now();
        if(viva&&!held&&now-lastCaption>600){
            const op=history.find(row=>row[0]>read);
            if(op){read=op[0];caption(op);lastCaption=now;}
        }
        if(!rateAt){rateAt=now;rateBase=d.total;countsBase=d.counts;}
        if(now-rateAt>=1000){
            find("rate").textContent=Math.round((d.total-rateBase)*1000/(now-rateAt))+" ops/s";
            find("rates").textContent=Object.entries(d.counts).map(([name,n])=>
                name+" "+Math.round((n-(countsBase[name]??0))*1000/(now-rateAt))+"/s").join(" · ");
            rateAt=now;rateBase=d.total;countsBase=d.counts;
        }
        html("log",history.slice(-8).reverse().map(op=>`<li>#${op[0]} ${escape(op[2])}.${escape(op[3])} · ${escape(op[4])}</li>`).join(""));
        layout();
    }
    async function poll(now,force=false){
        if(!open || (!force && (pending || now-lastPoll<200)))return;
        if(pending)await pending.catch(()=>{});
        if(!open)return;
        lastPoll=now;const token=epoch;
        pending=xraySnapshot(selected,cursor,revision);
        try{
            const d=await pending;
            if(open && epoch===token){data=d;render(d);}
        }catch(error){if(open)find("caption").textContent=error.message;}
        finally{pending=false;}
    }
    let camSig = "";
    function frame(now,state){
        if(!open)return;
        const nextCam=`${CAMERA.zoom.toFixed(3)}:${CAMERA.cx.toFixed(1)}:${CAMERA.cy.toFixed(1)}`;
        if(nextCam!==camSig){camSig=nextCam;overlay();}
        poll(now);
        const id=data?.heap?.root?.[1],enemy=id==null?null:state.enemies.find(e=>e.id===id);
        const linked=Boolean(anchor&&rect&&enemy);
        wire.style.display=dot.style.display=linked?"":"none";
        if(linked){
            const pt=cellCenter(enemy.x,enemy.y);
            const {x,y}=logicalToClient(canvas,pt.x,pt.y);
            const dx=x-anchor.x,dy=y-anchor.y;
            wire.style.transform=`translate3d(${anchor.x}px,${anchor.y}px,0) rotate(${Math.atan2(dy,dx)}rad) scaleX(${Math.hypot(dx,dy)})`;
            dot.style.transform=`translate3d(${x-4}px,${y-4}px,0)`;
        }
    }
    function reset(){
        epoch++;revision=-1;cursor=read=rateBase=rateAt=0;history=[];data=graph=selected=null;
        follow=true;held=false;lastPoll=-Infinity;cache.clear();
        find("stack-op").textContent=find("queue-op").textContent=find("caption").textContent="";
        find("rate").textContent="0 ops/s";overlay();
    }
    function toggle(visible,slow=false){
        open=visible;viva=visible&&slow;held=false;epoch++;
        root.classList.toggle("xr-open",open);root.inert=!open;map.hidden=!open;
        root.setAttribute("aria-hidden",String(!open));
        find("viva").textContent=viva?"Viva · ¼ speed":"Viva mode (V)";
        find("next").hidden=find("resume").hidden=!viva;
        find("resume").disabled=true;
        if(viva && history.length)read=Math.max(0,cursor-1);
        if(open){lastPoll=-Infinity;overlay();poll(performance.now(),true);}
    }
    slider.oninput=()=>{step=Number(slider.value);follow=step===Number(slider.max);overlay();};
    picker.onchange=()=>{selected=picker.value.split(",").map(Number);epoch++;lastPoll=-Infinity;};
    find("close").onclick=()=>toggle(false);
    find("viva").onclick=()=>toggle(true,!viva);
    find("resume").onclick=()=>{held=false;read=cursor;find("resume").disabled=true;};
    find("next").onclick=async()=>{
        held=true;find("resume").disabled=false;find("next").disabled=true;
        try{
            let op=history.find(row=>row[0]>read);
            if(!op){
                await advance();await poll(performance.now(),true);
                op=history.find(row=>row[0]>read);
            }
            if(op){read=op[0];caption(op);}
            else find("caption").textContent="Waiting for a game operation. Place a lantern or start a wave.";
        }catch(error){find("caption").textContent=error.message;}
        finally{find("next").disabled=false;}
    };
    window.addEventListener("keydown",e=>{
        if(!active()||e.repeat||e.altKey||e.ctrlKey||e.metaKey)return;
        const k=e.key.toLowerCase();
        if(k==="x"||k==="v"){e.preventDefault();if(k==="x")toggle(!open);else toggle(true,!viva);}
    });
    window.addEventListener("resize",layout);
    document.addEventListener("scroll",layout,true);
    return {frame, reset, close:()=>toggle(false), toggle:()=>toggle(!open),get speed(){return held?0:viva?.25:1;}};
}

