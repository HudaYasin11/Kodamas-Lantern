/* The dialog owns presentation. Engine snapshots own prices, skill state and scores. */
const progressKey="kodama.campaign.highestRound.v1";
const names=["Twilight Clearing","The Mossy Marsh","Heart-Tree Siege"];
// Always begin locked to Round 1 on a fresh launch; clear any stale saved unlocks.
try{localStorage.removeItem(progressKey);}catch{/* Ignore storage restrictions. */}
function element(tag,text,cls){
    const el=document.createElement(tag);
    if(text!==undefined)el.textContent=text;
    if(cls)el.className=cls;
    return el;
}

export function createCampaign(actions){
    const modal=document.querySelector("#campaign-screen"),body=modal.querySelector(".campaign-body");
    const heading=modal.querySelector("h2");
    let unlocked=1,screen="";
    const cleared=new Set();
    const isUnlocked=id=>id===1||(Number.isInteger(id)&&id>1&&id<=names.length&&cleared.has(id-1)&&id<=unlocked);
    function clearSavedProgress(){
        try{localStorage.removeItem(progressKey);}catch{/* Ignore storage restrictions. */}
    }
    clearSavedProgress();
    function resetProgress(){
        unlocked=1;
        cleared.clear();
        clearSavedProgress();
    }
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
            const locked=!isUnlocked(id);
            const label=locked
                ? `🔒 Round ${id} · ${name} · Win Round ${index} to unlock`
                : `Round ${id} · ${name}`;
            const b=button(body,label,()=>{if(!isUnlocked(id))return;close();actions.start(id);},locked);
            b.setAttribute("aria-disabled",String(locked));
            if(locked)b.className="round-locked";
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
    function formatTime(totalSeconds){
        const mins=Math.floor(totalSeconds/60),secs=String(totalSeconds%60).padStart(2,"0");
        return `${mins}:${secs}`;
    }
    function result(state,run){
        const won=state.phase==="VICTORY",id=state.level.id,stats=state.result;
        const maxLives=state.max_lives||10;
        const finalVictory=won&&id===names.length;
        const nextRound=won&&id<names.length?id+1:null;
        if(won){
            cleared.add(id);
            unlocked=Math.max(unlocked,Math.min(names.length,id+1));
        }
        const totalScore=run?run.totalScore:state.score;
        const totalSeconds=run?run.totalSeconds:stats.seconds;
        const totalKills=run?run.totalKills:(state.kills||0);
        const roundsCleared=run?run.roundsCleared:(won?1:0);
        const stars=finalVictory
            ? 1+(state.lives/maxLives>=0.4?1:0)+(state.lives/maxLives>=0.8?1:0)
            : stats.stars;
        const title=finalVictory
            ? "Campaign Victory!"
            : won
                ? `Round ${id} Clear!`
                : "Game Over";
        open("result",title);

        const subtitle=finalVictory
            ? "The Heart-Tree Shrine Is Saved!"
            : won
                ? `${state.level.name} defended — prepare for the next wave.`
                : `The Shrine has fallen at Round ${id} of ${names.length} (Wave ${state.wave.current} / ${state.wave.total}).`;
        body.append(element("p",subtitle,"result-subtitle"));
        body.append(element("p","★".repeat(stars)+"☆".repeat(3-stars),"result-stars"));

        const badgeText=finalVictory
            ? `Shrine Lives Remaining · ${state.lives} / ${maxLives}`
            : won
                ? `Shrine Lives Carried to Round ${nextRound} · ${state.lives} / ${maxLives}`
                : `Shrine Lives Remaining · 0 / ${maxLives}`;
        const badgeCls=finalVictory
            ? "result-badge victory"
            : won
                ? "result-badge"
                : "result-badge danger";
        body.append(element("p",badgeText,badgeCls));

        const summary=element("div",undefined,"result-summary");
        summary.append(
            element("p",`Rounds cleared: ${roundsCleared} / ${names.length}`),
            element("p",`Round score: ${state.score} · Total score: ${totalScore}`),
            element("p",`Combat time: ${formatTime(totalSeconds)} · Enemies defeated: ${totalKills}`),
            element("p",`Lanterns on field: ${stats.lanterns}`),
        );
        body.append(summary);

        body.append(element("h3","Top five this session"));
        const list=element("ol");for(const [name,score] of stats.top_five)list.append(element("li",name+" · "+score));
        body.append(list);

        const actionsBox=element("div",undefined,"result-actions");
        if(nextRound){
            const nextLabel=nextRound===names.length
                ? `Continue to Final Round · ${names[nextRound-1]}`
                : `Continue to Round ${nextRound} · ${names[nextRound-1]}`;
            button(actionsBox,nextLabel,()=>{close();actions.continueRound(nextRound,state.lives);}).className="parchment-close";
        }else{
            button(actionsBox,"Play Again (Round 1)",()=>{close();actions.restartCampaign();}).className="parchment-close";
        }
        button(actionsBox,"Main menu",()=>{close();actions.menu();});
        body.append(actionsBox);
    }
    modal.oncancel=e=>{
        e.preventDefault();
        if(screen==="pause")actions.pause();
        else if(screen!=="result")close();
    };
    return {rounds,skills,pause,result,close,resetProgress,canStart:isUnlocked,
        get screen(){return screen;},get open(){return modal.open;}};
}

