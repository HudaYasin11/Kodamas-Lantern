/* The dialog owns presentation. Engine snapshots own prices, skill state and scores. */
const progressKey="kodama.campaign.highestRound.v1";
const names=["Twilight Clearing","The Mossy Marsh","Heart-Tree Siege"];
function readProgress(){
    try{
        const n=Number(localStorage.getItem(progressKey));
        return Number.isInteger(n)&&n>=1&&n<=names.length?n:1;
    }catch{return 1;}
}
function element(tag,text,cls){
    const el=document.createElement(tag);
    if(text!==undefined)el.textContent=text;
    if(cls)el.className=cls;
    return el;
}

export function createCampaign(actions){
    const modal=document.querySelector("#campaign-screen"),body=modal.querySelector(".campaign-body");
    const heading=modal.querySelector("h2");
    let unlocked=readProgress(),screen="";
    function close(){if(modal.open)modal.close();screen="";}
    function open(which,title){
        screen=which;heading.textContent=title;body.replaceChildren();
        if(!modal.open)modal.showModal();
    }
    function button(parent,label,action,disabled=false){
        const b=element("button",label);b.type="button";b.disabled=disabled;b.onclick=action;parent.append(b);return b;
    }
    function rounds(){
        open("rounds","Round select");
        for(const [index,name] of names.entries()){
            const id=index+1;
            button(body,`Round ${id} · ${name}`+(id>unlocked?` · Win Round ${index} to unlock`:""),
                ()=>{close();actions.start(id);},id>unlocked);
        }
        button(body,"Back",close);
    }
    function skills(){
        const state=actions.snapshot();
        if(!state.skills)return;
        open("skills","Lantern skill tree");
        const essence=element("p",`Spirit Essence · ${state.essence}`,"essence-pill");
        body.append(essence);
        const status=element("p");status.setAttribute("role","status");
        const branchTheme={glow_lantern:"root",frost_bell_chime:"frost",blizzard_spire:"frost",ember_brazier:"ember",astral_mirror:"ember"};
        function branch(node,parentReady){
            const [id,name,cost,owned]=node;
            const li=element("li"),available=parentReady&&cost<=state.essence;
            const label=owned?"Unlocked":!parentReady?"Parent required":!available?"Need more essence":"Unlock";
            const b=button(li,`${name}\n${cost} essence · ${label}`,async()=>{
                for(const option of body.querySelectorAll("button"))option.disabled=true;
                try{await actions.buy(id);skills();}
                catch(error){skills();body.querySelector('[role="status"]').textContent=error.message;}
            },owned||!available);
            b.className=owned?"skill-owned":available?"skill-ready":"";
            b.dataset.skillId=id;
            b.dataset.branch=branchTheme[id]||"root";
            b.dataset.state=owned?"owned":available?"ready":"locked";
            const children=node[8];
            if(children.length){
                const list=element("ul");for(const child of children)list.append(branch(child,owned));
                li.append(list);
            }
            return li;
        }
        const tree=element("ul",undefined,"skill-branches");
        tree.append(branch(state.skills,true));body.append(tree,status);
        button(body,"Back to building",close).className="parchment-close";
    }
    function pause(){
        open("pause","Paused");
        button(body,"Resume",actions.pause);
        button(body,"Main menu",()=>{close();actions.menu();});
    }
    function result(state){
        const won=state.phase==="VICTORY",id=state.level.id,stats=state.result;
        if(won){
            unlocked=Math.max(unlocked,Math.min(names.length,id+1));
            try{localStorage.setItem(progressKey,String(unlocked));}catch{/* Session progress still works. */}
        }
        open("result",won?"Shrine defended":"Shrine overrun");
        body.append(element("p",state.level.name),element("p","★".repeat(stats.stars)+"☆".repeat(3-stats.stars),"result-stars"));
        const mins=Math.floor(stats.seconds/60),secs=String(stats.seconds%60).padStart(2,"0");
        body.append(element("p",`Score ${state.score} · Combat time ${mins}:${secs} · Lanterns used ${stats.lanterns}`));
        body.append(element("h3","Top five this session"));
        const list=element("ol");for(const [name,score] of stats.top_five)list.append(element("li",name+" · "+score));
        body.append(list);
        if(won&&id<names.length)button(body,"Continue to "+names[id],()=>{close();actions.start(id+1);});
        button(body,"Retry round",()=>{close();actions.start(id);});
        button(body,"Main menu",()=>{close();actions.menu();});
    }
    modal.oncancel=e=>{
        e.preventDefault();
        if(screen==="pause")actions.pause();
        else if(screen!=="result")close();
    };
    return {rounds,skills,pause,result,close,canStart:id=>id>=1&&id<=unlocked,
        get screen(){return screen;},get open(){return modal.open;}};
}

