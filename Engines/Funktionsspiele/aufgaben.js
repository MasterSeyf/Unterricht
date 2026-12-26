function createLevelBlocks(n) {
    const preset = ((LEVELS[n] && LEVELS[n].blocks) || []).map(([left, bottom], index) => ({
        id: `L${n}-block-${index + 1}`, x: left + .5, y: bottom + .5, sandbox: false, shadeOrder: createBlockShadeOrder()
    }));
    ensureBlockShadeOrders(preset);
    return preset;
}
let hintOpen=false,hintHideTimer=null,hintIndex=0,hintRecorded=false;
const hintFailures=new Map();

function availableHints(){const tip=LEVELS[level]?.tip;if(!tip)return [];const count=hintFailures.get(level)||0;return [tip,...(ADAPTIVE_HINTS[level]||[]).slice(0,Math.min(2,count))];}
function renderAdaptiveHint(){const hints=availableHints();hintIndex=clamp(hintIndex,0,Math.max(0,hints.length-1));document.getElementById('levelHintText').textContent=hints[hintIndex]||'';document.getElementById('adaptiveHintNav').hidden=hints.length<2;document.getElementById('hintNumber').textContent=`${hintIndex+1} / ${hints.length}`;document.getElementById('hintPrev').disabled=hintIndex===0;document.getElementById('hintNext').disabled=hintIndex>=hints.length-1;}
function recordHintFailure(){if(level>0&&attemptStarted&&!hintRecorded&&(deathLocked||(attemptEnded&&!allCoinsCollected()))){hintRecorded=true;hintFailures.set(level,(hintFailures.get(level)||0)+1);if(hintOpen)renderAdaptiveHint();}}
document.getElementById('hintPrev').onclick=()=>{hintIndex--;renderAdaptiveHint();};document.getElementById('hintNext').onclick=()=>{hintIndex++;renderAdaptiveHint();};
function setLevelHint(open){
    const button=document.getElementById('levelHintButton'),overlay=document.getElementById('levelHintOverlay');
    const tip=LEVELS[level]?.tip;
    hintOpen=!!(open&&tip);
    if(hintHideTimer){clearTimeout(hintHideTimer);hintHideTimer=null;}
    button.hidden=!tip;
    button.setAttribute('aria-expanded',String(hintOpen));
    if(hintOpen){
        renderAdaptiveHint();
        overlay.hidden=false;overlay.inert=false;overlay.setAttribute('aria-hidden','false');
        void overlay.offsetWidth;overlay.classList.add('is-visible');
    }else{
        if(overlay.contains(document.activeElement)&&!button.hidden)button.focus();
        overlay.classList.remove('is-visible');overlay.inert=true;overlay.setAttribute('aria-hidden','true');
        if(!overlay.hidden)hintHideTimer=setTimeout(()=>{if(!hintOpen)overlay.hidden=true;hintHideTimer=null;},230);
    }
}
document.getElementById('levelHintButton').onclick=()=>setLevelHint(!hintOpen);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&hintOpen){setLevelHint(false);e.preventDefault();}});
function updateLevelInfo() {
    hintIndex=0;setLevelHint(false);
    const box = document.getElementById('levelInfo');
    if (level > 0 && LEVELS[level]) {
        const def = LEVELS[level];
        box.innerHTML = `<strong>Level ${level}: ${def.title}</strong>${def.task}`;
    }
    else if (level === 0 && sandboxEditing) {
        box.textContent = ''; // Die hervorgehobene Levelbeschreibung ersetzt diesen Bereich.
    }
    else {
        box.innerHTML = '<strong>Willkommen!</strong>Wähle Level 1, um zu starten.';
    }
    document.querySelectorAll('.level').forEach(button => {const current=level>0&&+button.dataset.n===level;button.classList.toggle('current',current);if(current)button.setAttribute('aria-current','true');else button.removeAttribute('aria-current');});
}
