function setFreeExpressions(first = '0', second = '0') {
    document.getElementById('fExpression').value = first;
    document.getElementById('gExpression').value = second;
}
function updateFunctionPanels() {
    // Beide Funktionen bleiben in jedem Level und in der Sandbox verfügbar; nur der Eingabemodus wechselt.
    document.getElementById('firstFormulaArea').hidden = false;
    document.getElementById('secondFunctionArea').hidden = false;
    document.getElementById('function1FreeFields').classList.toggle('active', isFreeInputMode());
    document.getElementById('function2FreeFields').classList.toggle('active', isFreeInputMode());
    document.getElementById('function1ParameterFields').classList.toggle('active', !isFreeInputMode());
    document.getElementById('function2ParameterFields').classList.toggle('active', !isFreeInputMode());
    document.getElementById('parameterHint').style.display = functionMode === 'parameters' ? 'block' : 'none';
}
function updateLevelLocks() {
    document.querySelectorAll('.level').forEach(b => {
        const n=+b.dataset.n, solved=solvedLevels.has(n);
        b.disabled = !allLevelsUnlocked && n > unlockedLevel;
        b.classList.toggle('unsolved',allLevelsUnlocked&&!solved);
        b.title=solved?'Level '+n+' – gelöst':b.disabled?'Level '+n+' – gesperrt':'Level '+n+' – noch nicht gelöst';
        b.setAttribute('aria-label',b.title);
    });
    document.getElementById('sandbox').disabled = !sandboxAvailable();
}

document.addEventListener('keydown', event => {
    if (!sandboxEditing || level !== 0 || !sandboxAvailable())
        return;
    const target=event.target;
    const editing=target?.matches?.('input,textarea,select') || target?.isContentEditable;
    if (editing || document.querySelector('dialog[open]')) return;
    const mod=event.ctrlKey||event.metaKey;
    if(mod && !event.altKey && ['z','y'].includes(event.key.toLowerCase())){
        event.preventDefault();
        if(dragInfo)return;
        if(event.key.toLowerCase()==='y'||event.shiftKey)redoSandboxAction();else undoSandboxAction();
        return;
    }
    if (event.key === 'Escape') {
        placementType = null;
        dragInfo = null;
        chooseSandboxObject(null, null);
        scene();
        status.textContent = 'Platziermodus und Objektauswahl beendet.';
        return;
    }
    if (event.key === 'Delete' || event.key === 'Del') {
        const target = event.target;
        const tag = target && target.tagName ? target.tagName.toLowerCase() : '';
        if (['input', 'textarea', 'select'].includes(tag) || (target && target.isContentEditable))
            return;
        if (selectedSandboxObject) {
            event.preventDefault();
            deleteSelectedSandboxObject();
            status.textContent = 'Ausgewähltes Objekt gelöscht.';
        }
    }
});
// Spiel-Tastaturkürzel. Texteingabe und modale Dialoge bleiben geschützt.
document.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey || document.querySelector('dialog[open]')) return;
    const key = event.key.toLowerCase();
    const target = event.target;
    const editing = target?.matches?.('input,textarea,select') || target?.isContentEditable;
    if (!['enter','r','p'].includes(key) || (editing && key !== 'enter')) return;
    // Enter in a text input submits the functions, not a settings/select control.
    if (key === 'enter' && (editing && !target?.matches?.('.functionInput,.parambox') || sandboxEditing&&sandboxTab!=='task')) return;
    event.preventDefault();
    if (event.repeat) return;
    if (key === 'enter') {
        const next = level > 0 && level < MAX_LEVEL && attemptEnded && celebrationMode === 'dance'
            ? document.querySelector(`.level[data-n="${level+1}"]`) : null;
        if (next && !next.disabled) {
            next.click();
            if (editing) target.blur();
        } else {
(simulationPrepared?document.getElementById('start'):document.getElementById('simulate')).click();
            if (editing && (running || simulationPrepared)) target.blur();
        }
    } else if (key === 'r') {
        document.getElementById('reset').click();
    } else {
        document.getElementById('stop').click();
    }
});
// -----------------------------------------------------------------------------
// Dialogs and UI event wiring
// -----------------------------------------------------------------------------
let pendingFunctionMode = functionMode;
let pendingUnlockAll = allLevelsUnlocked;
const unlockAllButton = document.getElementById('unlockAllLevels');
function syncUnlockCard(){
    unlockAllButton.classList.toggle('selected',pendingUnlockAll);
    unlockAllButton.setAttribute('aria-pressed',String(pendingUnlockAll));
}
unlockAllButton.addEventListener('click',()=>{allLevelsUnlocked=pendingUnlockAll=!allLevelsUnlocked;syncUnlockCard();updateLevelLocks();persistSavedContexts();});
function syncModeOptionCards(selectedMode = functionMode) {
    document.querySelectorAll('.modeOption').forEach(card => {
        const selected = card.dataset.modeChoice === selectedMode;
        card.classList.toggle('selected', selected);
        card.setAttribute('aria-checked', String(selected));
    });
}

function applyFunctionMode(nextMode){
    const desired=VALID_FUNCTION_MODES.includes(nextMode)?nextMode:'free';
    if(desired===functionMode){syncModeOptionCards(functionMode);return true;}
    convertFunctionMode(desired);document.getElementById('modeError').textContent='';
    functionMode=desired;pendingFunctionMode=desired;updateFunctionPanels();syncModeOptionCards(functionMode);tryLiveUpdate();persistActiveContext();return true;
}
const helpDialog = document.getElementById('helpDialog');
const settingsDialog = document.getElementById('settingsDialog');
// Schrift nur bei zu geringer Breite verkleinern; die Kartenkanten bleiben unverändert.
const factoryResetButton=document.getElementById('factoryReset');
function fitFactoryResetLabel(){
    if(!settingsDialog.open||!factoryResetButton.clientWidth)return;
    const style=getComputedStyle(factoryResetButton),available=factoryResetButton.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight);
    const range=document.createRange();range.selectNodeContents(factoryResetButton);
    factoryResetButton.style.fontSize='12px';
    const width=range.getBoundingClientRect().width;
    if(width>available-.5)factoryResetButton.style.fontSize=`${Math.floor(1200*(available-.5)/width)/100}px`;
}
if(typeof ResizeObserver==='function')new ResizeObserver(fitFactoryResetLabel).observe(settingsDialog);
else window.addEventListener('resize',fitFactoryResetLabel);

const introToggle = document.getElementById('introToggle');
const introBody = document.getElementById('introBody');
function setIntroCollapsed(collapsed, persist=true) {
    introBody.classList.toggle('is-collapsed', collapsed);
    introBody.setAttribute('aria-hidden', String(collapsed));
    introBody.toggleAttribute('inert', collapsed);
    introToggle.setAttribute('aria-expanded', String(!collapsed));
    introToggle.title = collapsed ? 'Erklärung ausklappen' : 'Erklärung einklappen';
    if(persist) try { localStorage.setItem(CONTEXT_STORAGE_KEY + ':introCollapsed', String(collapsed)); } catch (_) {}
}
introToggle.addEventListener('click', () => setIntroCollapsed(introToggle.getAttribute('aria-expanded')==='true'));
let introInitiallyCollapsed=true;
try {
    for(let version=GAME_VERSION;version>=3;version--){
        const value=localStorage.getItem(STORAGE_PREFIX+version+':introCollapsed');
        if(value==='true'||value==='false'){introInitiallyCollapsed=value==='true';break;}
    }
} catch (_) {}
setIntroCollapsed(introInitiallyCollapsed,false);

const parameterHintToggle = document.getElementById('parameterHintToggle');
const parameterHintBody = document.getElementById('parameterHintBody');
function setParameterHintCollapsed(collapsed, persist=true) {
    parameterHintBody.classList.toggle('is-collapsed', collapsed);
    parameterHintBody.setAttribute('aria-hidden', String(collapsed));
    parameterHintBody.toggleAttribute('inert', collapsed);
    parameterHintToggle.setAttribute('aria-expanded', String(!collapsed));
    parameterHintToggle.title = collapsed ? 'Hinweise ausklappen' : 'Hinweise einklappen';
    if(persist) try {localStorage.setItem(CONTEXT_STORAGE_KEY+':parameterHintCollapsed',String(collapsed));}catch(_){}
}
parameterHintToggle.addEventListener('click',()=>setParameterHintCollapsed(parameterHintToggle.getAttribute('aria-expanded')==='true'));
let parameterHintInitiallyCollapsed=true;
try {
    for(let version=GAME_VERSION;version>=(IS_JUMP?47:93);version--){
        const value=localStorage.getItem(STORAGE_PREFIX+version+':parameterHintCollapsed');
        if(value==='true'||value==='false'){parameterHintInitiallyCollapsed=value==='true';break;}
    }
}catch(_){}
setParameterHintCollapsed(parameterHintInitiallyCollapsed,false);


document.querySelectorAll('.modeOption').forEach(card => card.addEventListener('click', () => {
    document.getElementById('modeError').textContent='';
    if(applyFunctionMode(card.dataset.modeChoice))persistSavedContexts();
    else syncModeOptionCards(functionMode);
}));
document.getElementById('showHelp').onclick = () => {
    if (!helpDialog.open)
        helpDialog.showModal();
};
document.getElementById('confirmHelp').onclick = () => helpDialog.close();
helpDialog.addEventListener('close',()=>{if(initialBuildWaiting){initialBuildWaiting=false;beginObjectAppearance();}});
document.getElementById('showSettings').onclick = () => {
    pendingUnlockAll = allLevelsUnlocked; syncUnlockCard();
    pendingFunctionMode = functionMode;
    recentlyPurchasedSkin=null;pendingSkin=playerSkin;syncSkinPicker();
    document.getElementById('modeError').textContent='';document.getElementById('modeError').style.color='#b91c1c';
    syncModeOptionCards(functionMode);
    if (!settingsDialog.open) {
        settingsDialog.showModal();
        fitFactoryResetLabel();
        document.getElementById('settingsTitle').focus({preventScroll:true});
        settingsDialog.scrollTop=0;
    }
};
function closeSettings(){
    recentlyPurchasedSkin=null;
    syncSkinPicker();
    document.getElementById('modeError').textContent='';
    settingsDialog.close();
}
document.getElementById('closeSettings').onclick=closeSettings;
settingsDialog.addEventListener('cancel',event=>{event.preventDefault();closeSettings();});
// Nur echte Klicks auf die Dialogkulisse schließen das Fenster. Ziehen
// aus dem Dialog heraus, Scrollen und Klicks auf Innenabstände bleiben erlaubt.
function dismissOnBackdrop(dialog,dismiss){
    let outsidePress=null;
    const outside=e=>{const r=dialog.getBoundingClientRect();return e.target===dialog&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom);};
    dialog.addEventListener('pointerdown',e=>{outsidePress=e.isPrimary&&e.button===0&&outside(e)?{id:e.pointerId,x:e.clientX,y:e.clientY}:null;});
    dialog.addEventListener('pointercancel',()=>{outsidePress=null;});
    dialog.addEventListener('click',e=>{const press=outsidePress;outsidePress=null;if(press&&outside(e)&&Math.hypot(e.clientX-press.x,e.clientY-press.y)<12)dismiss();});
    dialog.addEventListener('close',()=>{outsidePress=null;});
}
dismissOnBackdrop(helpDialog,()=>helpDialog.close());
dismissOnBackdrop(settingsDialog,closeSettings);
const factoryResetDialog=document.getElementById('factoryResetDialog');
document.getElementById('factoryReset').onclick=()=>factoryResetDialog.showModal();
document.getElementById('cancelFactoryReset').onclick=()=>factoryResetDialog.close();
dismissOnBackdrop(factoryResetDialog,()=>factoryResetDialog.close());
document.getElementById('confirmFactoryReset').onclick=()=>{
    if(activeContextKey&&isSandboxKey(activeContextKey))persistActiveContext();
    stop();activeContextKey=null;initialUiEdited=false;
    for(const key of Object.keys(savedContexts))if(!isSandboxKey(key)&&key!=='__schemaVersion')delete savedContexts[key];
    solvedLevels.clear();earnedStars=0;eggBonusClaimed=false;eggBonus10Claimed=false;hintFailures.clear();skinSpent=0;ownedSkins.clear();ownedSkins.add('mario');
    unlockedLevel=1;sandboxUnlocked=false;allLevelsUnlocked=false;pendingUnlockAll=false;sandboxSlot=1;
    functionMode=pendingFunctionMode='free';playerSkin=pendingSkin='mario';recentlyPurchasedSkin=null;
    setIntroCollapsed(true);setParameterHintCollapsed(true);syncModeOptionCards(functionMode);syncSkinPicker();syncUnlockCard();
    factoryResetDialog.close();settingsDialog.close();updateLevelLocks();load(1);persistSavedContexts();
    status.textContent='Spielfortschritt zurückgesetzt. Deine Sandboxlevel bleiben erhalten.';
};
// Die Hilfe wird beim ersten Öffnen der Lernumgebung automatisch eingeblendet.
if (!helpDialog.open)
    helpDialog.showModal();
document.getElementById('simulate').onclick = simulateRun;
document.getElementById('start').onclick = startRun;
document.getElementById('stop').onclick = () => {
    if(paused){
        const elapsed=performance.now()-pausedAt;
        appearanceStartedAt+=elapsed;
        for(const item of [...objectAppearances,...despawnAnimations])item.startedAt+=elapsed;
        paused=false;running=pausedRunning;pausedRunning=false;pausedAt=0;last=0;
        if(flagLowering)startFlagSound();
        playSound('resume');status.textContent='Lauf fortgesetzt.';
        scene();if(!raf)raf=requestAnimationFrame(animate);
    }else if(running||flagLowering||celebrationMode||storkFlight){
        pausedAt=performance.now();pausedRunning=running;paused=true;running=false;
        stopFlagSound();
        if(cameraFollowRaf)cancelAnimationFrame(cameraFollowRaf);cameraFollowRaf=0;cameraFollowLast=0;
        if(raf)cancelAnimationFrame(raf);raf=0;last=0;
        playSound('pause');status.textContent='Lauf pausiert.';updateMainControlState();
    }
};
document.getElementById('reset').onclick = () => {
    if(!simulationPrepared)playSound('reset');
    const onlySimulation=simulationPrepared&&!attemptStarted;
    resetRunState();
    status.textContent = onlySimulation?MESSAGE.reset:'Lauf zurückgesetzt.';
    scene();
    updateMainControlState();
    persistActiveContext();
};
document.querySelectorAll('.level').forEach(b => b.onclick = () => load(+b.dataset.n));
document.getElementById('sandbox').onclick = () => loadSandbox();
document.querySelectorAll('.stepBtn').forEach(btn=>btn.onclick=()=>{
    const input=document.getElementById(btn.dataset.target);
    try{const old=input.value.trim()?readConstant(input.value,'Parameter'):rat(0n);const delta=rmul(rdecimal(btn.dataset.step),rat(BigInt(btn.dataset.dir)));input.value=rtext(radd(old,delta));
        for(const other of input.closest('.formulaPanel').querySelectorAll('.parambox'))if(!other.value.trim())other.value='0';
        tryLiveUpdate();}catch(e){status.textContent=e.message;}
});
parameterIds.forEach(id=>document.getElementById(id).oninput=tryLiveUpdate);
['fExpression','gExpression'].forEach(id=>document.getElementById(id).addEventListener('input',tryLiveUpdate));
document.querySelectorAll('.clearFunctionInput').forEach(button => button.addEventListener('click', () => {
    if(storkFlight)return;
    const inputs=button.dataset.clearTarget.split(',').map(id=>document.getElementById(id)).filter(Boolean);
    if(!inputs.length)return;
    inputs.forEach(input=>input.value='');
    inputs[0].dispatchEvent(new Event('input',{bubbles:true}));
    inputs[0].focus();
}));

