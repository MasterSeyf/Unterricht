// ── Sandbox-Historie und Persistenz ──
function cloneSandboxWorld() {
    return {
        pipes: (preRunFloodPipes||pipes).map(item => ({ ...item })),
        blocks: blocks.map(item => ({ ...item })),
        coins: coins.map(item => ({ ...item })),
        nextSandboxId, terrain: JSON.parse(JSON.stringify(sandboxTerrain)), water: sandboxWater.map(q=>({...q}))
    };
}
function captureSandboxHistoryState() {
    const state = cloneSandboxWorld();
    state.destroyedBlockIds = [...destroyedBlockIds];
    // Transiente Vorschauzustände gehören nicht in die Historie.
    state.pipes.forEach(item => delete item.dragInvalid);
    state.blocks.forEach(item => delete item.dragInvalid);
    state.coins.forEach(item => delete item.dragInvalid);
    return JSON.parse(JSON.stringify(state));
}
function sandboxHistoryStateKey(state) {
    return JSON.stringify(state);
}
function updateSandboxHistoryButtons() {
    const active = sandboxEditing && level === 0 && sandboxAvailable();
    const undo = document.getElementById('undoAction');
    const redo = document.getElementById('redoAction');
    if (undo) undo.disabled = !active || sandboxUndoStack.length === 0;
    if (redo) redo.disabled = !active || sandboxRedoStack.length === 0;
}
function recordSandboxAction(beforeState) {
    if (!beforeState || !sandboxEditing || level !== 0 || !sandboxAvailable()) return;
    commitFloodedCacti();
    const afterState = captureSandboxHistoryState();
    if (sandboxHistoryStateKey(beforeState) === sandboxHistoryStateKey(afterState)) return;
    sandboxUndoStack.push(beforeState);
    if (sandboxUndoStack.length > MAX_SANDBOX_HISTORY) sandboxUndoStack.shift();
    sandboxRedoStack = [];
    updateSandboxHistoryButtons();
}
function restoreSandboxHistoryState(state) {
    if (!state) return;
    const before = captureSandboxHistoryState();
    const nextState = JSON.parse(JSON.stringify(state));
    const getObjects = world => [
        ...(world.pipes || []).map(object => ({ type: 'pipe', object })),
        ...(world.blocks || []).filter(object => !(world.destroyedBlockIds || []).some(id => String(id) === String(object.id))).map(object => ({ type: 'block', object })),
        ...(world.coins || []).filter(object => !object.hit).map(object => ({ type: 'star', object }))
    ];
    const keyOf = item => `${item.type}:${item.object.id}`;
    const beforeObjects = getObjects(before);
    const nextObjects = getObjects(nextState);
    const beforeMap = new Map(beforeObjects.map(item => [keyOf(item), item.object]));
    const nextMap = new Map(nextObjects.map(item => [keyOf(item), item.object]));
    const restoredKeys = new Set(nextObjects.map(keyOf));
    // Alte Animationen der wiederhergestellten IDs ersetzen; neue Ausblendungen kommen danach hinzu.
    despawnAnimations = despawnAnimations.filter(item => !restoredKeys.has(`${item.type==='flooded-cactus'?'pipe':item.type}:${item.object.id}`));
    const changedKeys = new Set(), removedCactusCandidates=[];
    for (const [key, oldObject] of beforeMap) {
        const newObject = nextMap.get(key);
        if (!newObject || JSON.stringify(oldObject) !== JSON.stringify(newObject)) {
            changedKeys.add(key);
            // Rückgängig/Wiederherstellen entfernt oder versetzt das alte Objekt mit derselben
            // zentrierten Schrumpf-/Verblassanimation wie beim normalen Löschen.
            if(!newObject&&key.startsWith('pipe:')&&oldObject.kind==='cactus')removedCactusCandidates.push(oldObject);
            else startDespawn(key.split(':')[0], oldObject);
        }
    }
    stop();
    appearanceAnimating = false;
    preRunFloodPipes=null;
    pipes = (nextState.pipes || []).map(item => ({ ...item }));
    blocks = (nextState.blocks || []).map(item => ({ ...item }));
    coins = (nextState.coins || []).map(item => ({ ...item }));
    nextSandboxId = Number(nextState.nextSandboxId) || 1;
    restoreSandboxTerrain(nextState);
    destroyedBlockIds.clear();
    (nextState.destroyedBlockIds || []).forEach(id => destroyedBlockIds.add(String(id)));
    // Geänderte oder wiederhergestellte Zielobjekte erscheinen wie beim Level-Laden.
    objectAppearances = objectAppearances.filter(item => !changedKeys.has(`${item.type}:${item.id}`));
    let appearanceIndex = 0;
    for (const item of nextObjects) {
        const key = keyOf(item);
        const oldObject = beforeMap.get(key);
        if (!oldObject || JSON.stringify(oldObject) !== JSON.stringify(item.object)) {
            objectAppearances.push({ type: item.type, id: item.object.id, startedAt: performance.now(), index: appearanceIndex++ });
        }
    }
    blockDebris = [];
    placementType = null;
    selectedSandboxObject = null;
    dragInfo = null;
    resetRunState();
    const restoredWater=basinsForLevel();
    for(const cactus of removedCactusCandidates){const flooded=cactusFlooded(cactus,restoredWater);startDespawn(flooded?'flooded-cactus':'pipe',cactus);if(flooded)playSound('wilt');}
    commitFloodedCacti();
    updateCoinCount();
    updateSandboxTools();
    updateSandboxHistoryButtons();
    scene();
    if ((despawnAnimations.length || objectAppearances.length) && !raf) { last = 0; raf = requestAnimationFrame(animate); }
    persistActiveContext();
}
function updateCoinCount() {
    coinCount.textContent = `Sterne: ${coins.filter(c => c.hit).length} / ${coins.length}`;
    if(eggLevel()&&eggBonusRevealed>0){
        const bonus=document.createElement('span');bonus.className='coinsDone';bonus.style.fontSize='inherit';bonus.style.fontFamily='inherit';bonus.style.whiteSpace='nowrap';
        bonus.textContent=eggBonusAwardedThisRun?' · Bonussterne: +3':bonusClaimed()?' · Bonussterne: bereits erhalten':` · Bonussterne: +${eggBonusRevealed}`;
        bonus.title=eggBonusAwardedThisRun?'Bonussterne gutgeschrieben':bonusClaimed()?'Der Bonus wurde bereits einmal gutgeschrieben.':'Bonussterne werden erst nach erfolgreichem Levelabschluss gutgeschrieben.';
        coinCount.append(bonus);
    }
}
function undoSandboxAction() {
    if (!sandboxEditing || level !== 0 || !sandboxAvailable() || !sandboxUndoStack.length) return;
    sandboxRedoStack.push(captureSandboxHistoryState());
    const previous = sandboxUndoStack.pop();
    restoreSandboxHistoryState(previous);
    status.textContent = 'Letzte Sandbox-Aktion rückgängig gemacht.';
}
function redoSandboxAction() {
    if (!sandboxEditing || level !== 0 || !sandboxAvailable() || !sandboxRedoStack.length) return;
    sandboxUndoStack.push(captureSandboxHistoryState());
    if (sandboxUndoStack.length > MAX_SANDBOX_HISTORY) sandboxUndoStack.shift();
    const next = sandboxRedoStack.pop();
    restoreSandboxHistoryState(next);
    status.textContent = 'Sandbox-Aktion wiederhergestellt.';
}

function load(n) {
    if (!LEVELS[n] || (!allLevelsUnlocked && n > unlockedLevel))
        return;
    setCameraTop(0);
    traversedCurveSegments = [];
    activeCurveTrailSegment = null;
    despawnAnimations = [];
    objectAppearances = [];
    const context = switchFunctionContext(`level${n}`);
    preRunFloodPipes=null;
    stop();
    blockDebris = [];
    destroyedBlockIds.clear();
    level = n;
    disposeBirdFlock();
    playerSupportedBlockId = null;
    playerFallAltitude = null;
    playerFallVelocity = 0;
    playerArrivalAltitude = null;
    sandboxEditing = false;
    placementType = null;
    selectedSandboxObject = null;
    dragInfo = null;
    updateSandboxTools();
    const def = LEVELS[n];
    pathVisible = !!(p || p2);
    blocks = createLevelBlocks(n);
    pipes = def.pipes.map(pipe => ({ ...pipe }));
    coins = [];
    const addStar=(x,y,jump)=>{if(!coins.some(c=>Math.hypot(c.x-x,c.y-y)<1e-7))coins.push({x,y,hit:false,jump});};
    def.targets.forEach((target, index) => target.xs.forEach(x => addStar(x,evaluateFunction(target,x),index+1)));
    for(const [x,y] of def.extraStars||[])addStar(x,y,0);
    coinCount.textContent = `Sterne: 0 / ${coins.length}`;
    resetFlagState();
    status.textContent = context.restoreError || MESSAGE.task;
    playerX = START_X;
    playerCurveIndex = null;
    playerLastFunctionProbeX = playerX;
    updateCurveRideState(playerX, playerX);
    updateLevelInfo();
    beginObjectAppearance();
}
function loadSandbox(slot=sandboxSlot) {
    if (!sandboxAvailable())
        return;
    setCameraTop(0);
    traversedCurveSegments = [];
    activeCurveTrailSegment = null;
    despawnAnimations = [];
    objectAppearances = [];
    if(![1,2,3].includes(slot))slot=sandboxSlot;
    if(activeContextKey!==sandboxKey(slot)){sandboxUndoStack=[];sandboxRedoStack=[];}
    sandboxSlot=slot;
    const context = switchFunctionContext(sandboxKey(slot));
    preRunFloodPipes=null;
    stop();
    blockDebris = [];
    level = 0;
    playerSupportedBlockId = null;
    playerFallAltitude = null;
    playerFallVelocity = 0;
    playerArrivalAltitude = null;
    restoreSandboxWorld(context.world);
    sandboxDescription=typeof context.description==='string'?context.description.slice(0,2000):'';
    document.getElementById('sandboxDescription').value=sandboxDescription;
    clearTimeout(descriptionWarningTimer);descriptionWarningTimer=0;
    document.getElementById('sandboxDescriptionWrap').classList.remove('too-long');
    sandboxTab='task';
    sandboxEditing = true;
    resetFlagState();
    placementType = null;
    selectedSandboxObject = null;
    dragInfo = null;
    updateSandboxTools();
    status.textContent = context.restoreError || 'Sandbox bereit.';
    updateLevelInfo();
    playerX = START_X;
    playerCurveIndex = null;
    playerLastFunctionProbeX = playerX;
    updateCurveRideState(playerX, playerX);
    // Auch ältere/importierte Welten mit bereits überfluteten Kakteen korrigieren.
    commitFloodedCacti();
    // Sandbox erneut laden wie ein Level: gespeicherte Objekte erscheinen der Reihe nach.
    beginObjectAppearance();
    persistActiveContext();
}
function updateSandboxTools() {
    const active = sandboxEditing && level === 0 && sandboxAvailable();
    sandboxTools.classList.toggle('active', active);
    syncSandboxTabs(active);
    svg.classList.toggle('is-editing',active&&!!placementType);
    if (!active) {
        placementType = null;
        selectedSandboxObject = null;
        document.querySelectorAll('[data-terrain-tool]').forEach(b=>{b.classList.remove('active');b.setAttribute('aria-pressed','false');});
        document.getElementById('deleteObject').disabled = true;
        document.getElementById('deleteAllObjects').disabled = true;
        updateSandboxHistoryButtons();
        return;
    }
    const selected = selectedSandboxObject;
    document.getElementById('addPipe').classList.toggle('active', placementType === 'pipe');
    document.getElementById('addCactus').classList.toggle('active', placementType === 'cactus');
    document.getElementById('addCactus').setAttribute('aria-pressed', String(placementType === 'cactus'));
    document.getElementById('addStar').classList.toggle('active', placementType === 'star');
    document.getElementById('addBlock').classList.toggle('active', placementType === 'block');
    document.querySelectorAll('[data-terrain-tool]').forEach(b=>{b.classList.toggle('active',placementType===b.dataset.terrainTool);b.setAttribute('aria-pressed',String(placementType===b.dataset.terrainTool));});
    const pipe = selected && selected.type === 'pipe' ? pipes.find(q => q.id === selected.id) : null;
    const block = selected && selected.type === 'block' ? blocks.find(q => q.id === selected.id) : null;
    document.getElementById('deleteObject').disabled = !selected;
    document.getElementById('deleteAllObjects').disabled = !(pipes.length || blocks.length || coins.length || Object.keys(sandboxTerrain).length || sandboxWater.length);
    updateSandboxHistoryButtons();
    if (pipe) {
        sandboxSelection.textContent = pipe.kind==='cactus'?'Kaktus ausgewählt. Ziehe ihn, um Position und Höhe einzustellen.':'Fresspflanze ausgewählt. Ziehe sie, um Position und Höhe einzustellen.';
    }
    else if (block) {
        sandboxSelection.textContent = 'Block ausgewählt (1 × 1). Ziehe ihn auf ein freies Feld oder lösche ihn.';
    }
    else if(selected && selected.type==='water'){sandboxSelection.textContent='Wasser ausgewählt. Ziehe die Wasserlinie oder lösche das Becken.';}
    else if (selected && selected.type === 'star') {
        sandboxSelection.textContent = 'Stern ausgewählt. Ziehe ihn an die gewünschte Stelle oder lösche ihn.';
    }
    else {
        sandboxSelection.textContent = placementType ? 'Platziermodus aktiv.' : 'Noch kein Objekt ausgewählt.';
    }
}
// ── Sandbox-Eingabe und Bearbeitungswerkzeuge ──
function getSvgPoint(event) {
    const point = svg.createSVGPoint();
    point.x = event.clientX;
    point.y = event.clientY;
    const matrix = svg.getScreenCTM();
    return matrix ? point.matrixTransform(matrix.inverse()) : { x: 0, y: 0 };
}
function graphPointFromEvent(event) {
    const pt = getSvgPoint(event);
    return {
        x: viewXMin + (pt.x / W) * (viewXMax - viewXMin),
        y: viewYMax - (pt.y / H) * (viewYMax - viewYMin)
    };
}
function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }
function findSandboxObject(type, id) {
    if(type==='water'){const q=sandboxWater.find(q=>String(q.x)===String(id));return q?{...q,id:q.x}:null;}
    if (type === 'pipe')
        return pipes.find(q => String(q.id) === String(id));
    if (type === 'star')
        return coins.find(q => q.sandbox && String(q.id) === String(id));
    if (type === 'block')
        return blocks.find(q => String(q.id) === String(id));
    return null;
}
function chooseSandboxObject(type, object) {
    selectedSandboxObject = object ? { type, id: object.id } : null;
    updateSandboxTools();
}
// -----------------------------------------------------------------------------
// Sandbox pointer, drag and keyboard interactions
// -----------------------------------------------------------------------------
const terrainTools=new Set(['earthAdd','slopeUp','slopeDown','waterAdd']);
function editTerrainAt(point,tool,gesture=null){
    const i=Math.floor(point.x), y=Math.floor(point.y);
    if(i<viewXMin||i>=goalX||point.y<viewYMin||point.y>=6){status.textContent='Gelände kann links der Zielflagge zwischen y = −8 und y = 5 gestaltet werden.';return;}
    const before=captureSandboxHistoryState();
    const previousStarConflicts=new Set(coins.filter(starOverlapsObjects).map(c=>c.id));
    const previousPipeBlockConflicts=new Set(pipes.flatMap(p=>blocks.filter(b=>pipeBlockOverlap(p,b)).map(b=>`${p.id}:${b.id}`)));
    const [a,b]=terrainColumn(i);
    if(tool==='earthAdd'){
        const original=gesture?(gesture.beforeState.terrain[i]||[0,0]):[a,b];
        const originalFloor=original[0]+(original[1]-original[0])*(point.x-i);
        const h=clamp(point.y<originalFloor-1e-8?y:y+1,viewYMin,5);sandboxTerrain[i]=[h,h];
    }
    else if(tool==='slopeUp'||tool==='slopeDown'){
        const h=clamp(y,viewYMin,4);sandboxTerrain[i]=tool==='slopeUp'?[h,h+1]:[h+1,h];
    }else if(tool==='waterAdd'){
        const h=clamp(Math.round(point.y*4)/4,viewYMin+.25,5);
        if(!Number.isFinite(h)||h<=viewYMin||h>5){status.textContent='Wähle einen Wasserstand oberhalb von −8 und höchstens 5.';return;}
        const span=waterRegionForSeed(point.x,h);
        if(!span){if(gesture){const old=basinAt(point.x);if(old)sandboxWater=sandboxWater.filter(q=>!seedInBasin(q,old));}status.textContent='Wasser kann nur oberhalb der Erdoberfläche in einer Senke gesetzt werden.';return;}
        // Ersetze das Wasser derselben zusammenhängenden Senke, nicht anderer Becken.
        const old=basinAt(point.x);
        sandboxWater=sandboxWater.filter(q=>waterRegionForSeed(q.x,h,true)!==span&&!seedInBasin(q,old));
        sandboxWater.push({x:point.x,surface:h});
    }
    if(coins.some(c=>!previousStarConflicts.has(c.id)&&starOverlapsObjects(c))||blocks.some(blockOverlapsTerrain)||pipes.some(p=>blocks.some(b=>pipeBlockOverlap(p,b)&&!previousPipeBlockConflicts.has(`${p.id}:${b.id}`)))){
        sandboxTerrain=JSON.parse(JSON.stringify(before.terrain||{}));
        sandboxWater=(before.water||[]).map(q=>({...q}));
        status.textContent='Hier liegt bereits ein Objekt oder Stern. Entferne oder verschiebe es zuerst.';return;
    }
    // Entfernte Senken hinterlassen keine unsichtbaren Wasserquellen.
    sandboxWater=sandboxWater.filter(q=>terrainFloor(q.x)<q.surface-1e-8);
    if(sandboxTerrain[i]?.every(v=>v===0))delete sandboxTerrain[i];
    if(gesture)return true;
    resetRunState();commitFloodedCacti();recordSandboxAction(before);updateSandboxTools();scene();persistActiveContext();
    status.textContent=`Gelände bearbeitet. Start: (${formatGermanNumber(START_X)} | ${formatGermanNumber(trajectoryY(START_X))}).`;
}
document.querySelectorAll('[data-terrain-tool]').forEach(button=>button.onclick=()=>{
    if(!sandboxEditing)return;placementType=placementType===button.dataset.terrainTool?null:button.dataset.terrainTool;selectedSandboxObject=null;updateSandboxTools();scene();status.textContent=placementType?'Geländewerkzeug aktiv: Klicke oder ziehe im Spielfeld.':'Geländewerkzeug beendet.';
});
// Ohne aktives Werkzeug lässt sich freie Fläche per Maus oder Finger verschieben.
// Ein erneutes Antippen des aktiven Werkzeugs beendet dessen Platziermodus.
function waterSurfaceHit(point,pointerType){
    const m=pointerType==='touch'?svg.getScreenCTM():null;
    const tolerance=m?Math.max(.14,Math.min(.30,12/(UNIT*Math.hypot(m.c,m.d)))):.14;
    return basinsForLevel().filter(b=>Math.abs(point.y-b.surface)<=tolerance&&b.cells.some(c=>Math.abs(c.hi-b.surface)<WATER_EPS&&point.x>=c.l-WATER_EPS&&point.x<=c.r+WATER_EPS&&waterContains(b,point.x,b.surface-.00001))).sort((a,b)=>Math.abs(a.surface-point.y)-Math.abs(b.surface-point.y))[0]||null;
}
// Zwei Finger verschieben die Kamera auch mit aktivem Modellierwerkzeug.
const touchScenePointers=new Map();let touchPan=null;
svg.addEventListener('pointerdown',e=>{
    if(e.pointerType!=='touch')return;
    touchScenePointers.set(e.pointerId,e.clientY);
    if(touchScenePointers.size<2&&!touchPan)return;
    if(!touchPan){
        rollbackTouchEdit();cameraDrag=null;cancelCameraFollow();
        const m=svg.getScreenCTM();if(!m)return;
        touchPan={ids:[...touchScenePointers.keys()].slice(0,2),start:cameraTop,scale:Math.hypot(m.c,m.d),y:[...touchScenePointers.values()].slice(0,2).reduce((a,b)=>a+b,0)/2};
        svg.classList.add('is-camera-dragging');
    }
    for(const id of touchScenePointers.keys())try{svg.setPointerCapture(id);}catch(_){}
    e.preventDefault();e.stopImmediatePropagation();
},true);
svg.addEventListener('pointermove',e=>{
    if(e.pointerType!=='touch'||!touchScenePointers.has(e.pointerId))return;
    touchScenePointers.set(e.pointerId,e.clientY);if(!touchPan)return;
    const ys=touchPan.ids.map(id=>touchScenePointers.get(id));
    if(ys.every(Number.isFinite))setCameraTop(touchPan.start-((ys[0]+ys[1])/2-touchPan.y)/touchPan.scale);
    e.preventDefault();e.stopImmediatePropagation();
},true);
function endTouchPan(e){
    if(e.pointerType!=='touch')return;
    touchScenePointers.delete(e.pointerId);
    if(!touchPan)return;
    e.stopImmediatePropagation();
    if(!touchScenePointers.size){touchPan=null;svg.classList.remove('is-camera-dragging');}
}
for(const type of ['pointerup','pointercancel','lostpointercapture'])svg.addEventListener(type,endTouchPan,true);
function sandboxObjectHit(event,point){
    const direct=event.target.closest?.('[data-object-type][data-object-id]');
    if(direct||event.pointerType!=='touch')return direct||null;
    const m=svg.getScreenCTM();if(!m)return null;
    const radius=Math.min(.43,22/(UNIT*Math.hypot(m.a,m.b)));
    const star=coins.filter(c=>c.sandbox&&!c.hit&&Math.hypot(c.x-point.x,c.y-point.y)<=radius).sort((a,b)=>Math.hypot(a.x-point.x,a.y-point.y)-Math.hypot(b.x-point.x,b.y-point.y))[0];
    return star?[...svg.querySelectorAll('[data-object-type="star"]')].find(n=>n.getAttribute('data-object-id')===String(star.id))||null:null;
}
svg.addEventListener('pointerdown',event=>{
    if(!event.isPrimary||event.button!==0||cameraDrag||dragInfo)return;
    if(sandboxEditing&&sandboxTab==='model'){
        const q=graphPointFromEvent(event);
        if(placementType||sandboxObjectHit(event,q)||waterSurfaceHit(q,event.pointerType)||basinAt(q.x,q.y-1e-7)||basinAt(q.x,q.y-.12))return;
    }
    const matrix=svg.getScreenCTM();if(!matrix)return;
    cameraDrag={id:event.pointerId,y:event.clientY,x:event.clientX,start:cameraTop,scale:Math.hypot(matrix.c,matrix.d),moved:false,star:starAtPointer(event)};
    // Touch erhält sofort eine stabile Zeigerbindung am SVG, nicht am pro Frame ersetzten Kindknoten.
    try{svg.setPointerCapture(event.pointerId);}catch(_){}
    // Auf Wolken bleiben die bestehenden Klick-Easter-Eggs erhalten.
    if(sandboxEditing&&!event.target.closest?.('[data-cloud-index]'))event.stopImmediatePropagation();
},true);
svg.addEventListener('pointermove',event=>{
    const d=cameraDrag;if(!d||d.id!==event.pointerId)return;
    if(!d.moved&&Math.abs(event.clientY-d.y)<4)return;
    if(!d.moved){d.moved=true;cancelCameraFollow();try{svg.setPointerCapture(event.pointerId);}catch(_){}svg.classList.add('is-camera-dragging');}
    event.preventDefault();event.stopImmediatePropagation();
    setCameraTop(d.start-(event.clientY-d.y)/d.scale);
},true);
function endCameraDrag(event){
    const d=cameraDrag;if(!d||d.id!==event.pointerId)return;
    cameraDrag=null;svg.classList.remove('is-camera-dragging');
    if(d.moved){event.stopImmediatePropagation();try{svg.releasePointerCapture(event.pointerId);}catch(_){}}
    else if(event.type==='pointerup'&&d.star&&Math.abs(event.clientX-d.x)<8){showStarCoordinates(d.star);}else if(sandboxEditing&&!placementType){chooseSandboxObject(null,null);scene();}
}
svg.addEventListener('pointerup',endCameraDrag,true);
svg.addEventListener('pointercancel',endCameraDrag,true);
svg.addEventListener('lostpointercapture',endCameraDrag,true);
window.addEventListener('pointerup',endCameraDrag);
svg.addEventListener('pointerdown', event => {
    if (!event.isPrimary||event.button!==0||dragInfo||cameraDrag||!sandboxEditing || sandboxTab!=='model' || level !== 0 || !sandboxAvailable())
        return;
    if (simulationPrepared || running || flagLowering || celebrationMode || attemptEnded || deathLocked || playerX>START_X) {resetRunState();scene();status.textContent='Lauf zurückgesetzt. Du kannst die Sandbox bearbeiten.';}
    const point = graphPointFromEvent(event);
    const element = sandboxObjectHit(event,point);
    const surfaceHit=waterSurfaceHit(point,event.pointerType);
    const wet=surfaceHit||basinAt(point.x,point.y-1e-7)||basinAt(point.x,point.y-.12);
    if(point.x>=viewXMin&&point.x<goalX&&!element&&wet&&(surfaceHit||!placementType||placementType==='waterAdd')){
        const seed=sandboxWater.find(q=>seedInBasin(q,wet));
        if(seed){event.preventDefault();placementType=null;chooseSandboxObject('water',{id:seed.x});dragInfo={type:'water',id:seed.x,pointerId:event.pointerId,startY:point.y,startHeight:wet.surface,anchorX:point.x,from:wet.from,to:wet.to,seeds:wet.seeds.map(q=>({...q})),beforeState:captureSandboxHistoryState(),moved:false};try{svg.setPointerCapture(event.pointerId);}catch(_){}scene();return;}
    }
    if(!element&&terrainTools.has(placementType)){
        event.preventDefault();

        dragInfo={type:'terrain',tool:placementType,pointerId:event.pointerId,beforeState:captureSandboxHistoryState(),lastPoint:point,moved:false};
        try{svg.setPointerCapture(event.pointerId);}catch(_){}
        paintTerrainStroke(dragInfo,point);return;
    }
    // Ein bereits vorhandenes Objekt hat immer Vorrang vor dem Platzierwerkzeug:
    // anklicken wählt es aus und beginnt eine normale Drag-Bewegung.
    if (element) {
        const type = element.getAttribute('data-object-type');
        const object = findSandboxObject(type, element.getAttribute('data-object-id'));
        if (!object)
            return;
        event.preventDefault();
        placementType = null;
        chooseSandboxObject(type, object);
        dragInfo = { type, id: object.id, pointerId: event.pointerId, moved: false, startX: point.x, startY: point.y, startObjectX: object.x, startObjectY: object.y, startHeight: object.height, lastValidX: object.x, lastValidY: object.y, lastValidHeight: object.height, beforeState: captureSandboxHistoryState() };
        if(type==='star')startStarAirDrag(dragInfo,object);
        try {
            svg.setPointerCapture(event.pointerId);
        }
        catch (_) { }
        scene();
        return;
    }
    // Platzieren ist ein wiederholbarer Modus: jeder freie Klick setzt ein weiteres Objekt.
    if (placementType) {
        event.preventDefault();
        // Nur innerhalb des dargestellten Koordinatensystems platzieren.
        const svgPoint = getSvgPoint(event);
        if (svgPoint.x < 0 || svgPoint.x > W || svgPoint.y < 0 || svgPoint.y > H)
            return;
        let newObject = null;
        const beforeState = captureSandboxHistoryState();
        if (placementType === 'pipe' || placementType === 'cactus') {
            // Auch eine zunächst ungültige Position wird als rote Vorschau gezeigt.
            // Durch Ziehen bei gedrückter Maustaste kann eine gültige Position gefunden werden.
            const pipe = { id: nextSandboxId++, x: clamp(point.x, viewXMin + .4, viewXMax - .4), w: .8, kind: placementType==='cactus'?'cactus':'plant', height: clamp(point.y, terrainFloor(clamp(point.x,viewXMin+.4,viewXMax-.4))+.6, viewYMax-.15), sandbox: true };
            pipe.dragInvalid = pipeOverlapsOtherObjects(pipe, pipe.id);
            pipes.push(pipe);
            newObject = pipe;
            chooseSandboxObject('pipe', pipe);
        }
        else if (placementType === 'star') {
            const starX=clamp(point.x,viewXMin+.25,viewXMax-.25);
            const star = { id: nextSandboxId++, x:starX, y:clamp(point.y,viewYMin+.25,viewYMax-.25), hit:false,sandbox:true };
            const air=starAirSpace();let cells=air.cells;
            if(starOverlapsObjects(star)){const open=new Set(cells.filter(c=>Math.abs(c.hi-air.ymax)<1e-8).map(c=>c.component));cells=cells.filter(c=>open.has(c.component));}
            const initial=nearestStarAir(star,cells);if(!initial)return;
            star.x=initial.x;star.y=initial.y;star.dragInvalid=false;
            coins.push(star);
            newObject = star;
            updateCoinCount();
            chooseSandboxObject('star', star);
        }
        else if (placementType === 'block') {
            // Auch bei einer ungültigen Startposition zunächst eine rote Blockvorschau
            // anlegen. Solange die Maustaste gedrückt bleibt, kann sie weggezogen werden.
            const block = { id: nextSandboxId++, x: clamp(Math.floor(point.x) + .5, viewXMin + .5, viewXMax - .5), y: clamp(Math.floor(point.y) + .5, viewYMin+.5, viewYMax-.5), sandbox: true, shadeOrder: createBlockShadeOrder(blocks) };
            block.dragInvalid = blockOverlapsAnotherBlock(block, block.id);
            blocks.push(block);
            newObject = block;
            chooseSandboxObject('block', block);
        }
        // Nach dem Setzen kann das Objekt bei gehaltener Maustaste / gehaltenem Finger direkt positioniert werden.
        if (newObject) {
            const candidateIsValid = newObject.dragInvalid !== true;
            dragInfo = {
                type: placementType==='cactus'?'pipe':placementType, id: newObject.id, pointerId: event.pointerId, moved: false,
                startX: point.x, startY: point.y, startObjectX: newObject.x, startObjectY: newObject.y, startHeight: newObject.height,
                lastValidX: candidateIsValid ? newObject.x : null,
                lastValidY: candidateIsValid ? newObject.y : null,
                lastValidHeight: candidateIsValid ? newObject.height : null,
                isNew: true,
                beforeState
            };
            if(dragInfo.type==='star')startStarAirDrag(dragInfo,newObject);
            try {
                svg.setPointerCapture(event.pointerId);
            }
            catch (_) { }
        }
        // placementType bleibt aktiv, bis ESC oder ein vorhandenes Objekt angeklickt wird.
        updateSandboxTools();
        scene();
        persistActiveContext();
        return;
    }
    // Freie Fläche ohne aktiven Platziermodus: bestehende Auswahl beenden.
    chooseSandboxObject(null, null);
    scene();
});
function paintTerrainStroke(d,point){
    const last=d.lastPoint||point;
    const steps=Math.max(1,Math.min(160,Math.ceil(Math.max(Math.abs(point.x-last.x),Math.abs(point.y-last.y))*5)));
    const cells=new Map();
    for(let k=1;k<=steps;k++){
        const q={x:last.x+(point.x-last.x)*k/steps,y:last.y+(point.y-last.y)*k/steps};
        cells.set(Math.floor(q.x),q);
    }
    const initial=JSON.stringify([sandboxTerrain,sandboxWater]);
    for(const q of cells.values())editTerrainAt(q,d.tool,d);
    d.lastPoint=point;
    if(JSON.stringify([sandboxTerrain,sandboxWater])!==initial){d.moved=true;resetRunState();updateSandboxTools();scene();}
}
svg.addEventListener('pointermove', event => {
    if (!dragInfo || dragInfo.pointerId !== event.pointerId || !sandboxEditing)
        return;
    const point = graphPointFromEvent(event);
    if(dragInfo.type==='terrain'){paintTerrainStroke(dragInfo,point);return;}
    if(dragInfo.type==='water'){
        const d=dragInfo;const h=clamp(Math.round((d.startHeight+point.y-d.startY)*4)/4,viewYMin,5);
        if(Math.abs(h-d.startHeight)<1e-8&&!d.moved)return;
        d.moved=true;
        const original=d.beforeState.water||[];
        const span=waterRegionForSeed(d.anchorX,h)||waterRegionForSeed(Number(d.id),h);
        sandboxWater=original.filter(q=>!d.seeds.some(s=>s.x===q.x&&s.surface===q.surface)&&!(span&&waterRegionForSeed(q.x,h,true)===span)).map(q=>({...q}));
        if(span&&h>viewYMin){const x=waterRegionForSeed(d.anchorX,h)===span?d.anchorX:clamp(Number(d.id),span.from+1e-6,span.to-1e-6);sandboxWater.push({x,surface:h});selectedSandboxObject={type:'water',id:x};}else selectedSandboxObject=null;
        updateSandboxTools();scene();return;
    }
    const object = findSandboxObject(dragInfo.type, dragInfo.id);
    if (!object) return;
    if (dragInfo.type === 'pipe') {
        object.x = clamp(dragInfo.startObjectX + (point.x - dragInfo.startX), viewXMin + object.w / 2, viewXMax - object.w / 2);
        object.height = clamp(dragInfo.startHeight + (point.y - dragInfo.startY), terrainFloor(object.x)+.6, viewYMax-.15);
        object.dragInvalid = pipeOverlapsOtherObjects(object, object.id);
        if (!object.dragInvalid) {
            dragInfo.lastValidX = object.x;
            dragInfo.lastValidHeight = object.height;
        }
    }
    else if (dragInfo.type === 'block') {
        object.x = clamp(Math.floor(point.x) + .5, viewXMin + .5, viewXMax - .5);
        object.y = clamp(Math.floor(point.y) + .5, viewYMin+.5, viewYMax-.5);
        object.dragInvalid = blockOverlapsAnotherBlock(object, object.id);
        if (!object.dragInvalid) {
            dragInfo.lastValidX = object.x;
            dragInfo.lastValidY = object.y;
        }
    }
    else {
        moveStarInAir(dragInfo,object,point);
    }
    dragInfo.moved = true;
    scene();
});
function endSandboxDrag(event) {
    if (dragInfo && (event.pointerId === undefined || dragInfo.pointerId === event.pointerId)) {
        const completedDrag = dragInfo;
        if(completedDrag.type==='terrain'){dragInfo=null;if(completedDrag.moved){commitFloodedCacti();playSound(completedDrag.tool==='waterAdd'?'water':'place');recordSandboxAction(completedDrag.beforeState);status.textContent='Gelände bearbeitet.';}updateSandboxTools();scene();persistActiveContext();return;}
        if(completedDrag.type==='water'){dragInfo=null;if(completedDrag.moved){resetRunState();commitFloodedCacti();playSound('water');recordSandboxAction(completedDrag.beforeState);}updateSandboxTools();scene();persistActiveContext();return;}
        const object = findSandboxObject(completedDrag.type, completedDrag.id);
        let committed = !!object;
        if (object && (['block','pipe','star'].includes(completedDrag.type))) {
            if (object.dragInvalid && completedDrag.isNew) {
                // Ein neu angelegter ungültiger Kandidat wird nur behalten, wenn er vor dem Loslassen gültig wurde.
                if (completedDrag.type === 'pipe')
                    pipes = pipes.filter(item => String(item.id) !== String(object.id));
                else if(completedDrag.type==='star')
                    coins=coins.filter(item=>String(item.id)!==String(object.id));
                else
                    blocks = blocks.filter(item => String(item.id) !== String(object.id));
                if (selectedSandboxObject && String(selectedSandboxObject.id) === String(object.id))
                    selectedSandboxObject = null;
                committed = false;
            }
            else if (object.dragInvalid) {
                object.x = Number.isFinite(completedDrag.lastValidX) ? completedDrag.lastValidX : completedDrag.startObjectX;
                if (completedDrag.type === 'block' || completedDrag.type === 'star') {
                    object.y = Number.isFinite(completedDrag.lastValidY) ? completedDrag.lastValidY : completedDrag.startObjectY;
                }
                else {
                    object.height = Number.isFinite(completedDrag.lastValidHeight) ? completedDrag.lastValidHeight : completedDrag.startHeight;
                }
            }
            delete object.dragInvalid;
        }
        dragInfo = null;updateCoinCount();
        if (committed && completedDrag.beforeState){
            recordSandboxAction(completedDrag.beforeState);if(completedDrag.isNew||completedDrag.moved)playSound('place');
        }
        updateSandboxTools();
        scene();
        if(event.type==='pointerup'&&committed&&completedDrag.type==='star'&&!completedDrag.isNew&&(!completedDrag.moved||Math.hypot(object.x-completedDrag.startObjectX,object.y-completedDrag.startObjectY)<.025))showStarCoordinates(object);
        persistActiveContext();
    }
}
svg.addEventListener('pointerup', endSandboxDrag);
function rollbackTouchEdit(){
    if(!dragInfo)return;
    const before=dragInfo.beforeState;dragInfo=null;
    if(before){restoreSandboxWorld(before);destroyedBlockIds.clear();for(const id of before.destroyedBlockIds||[])destroyedBlockIds.add(id);}
    selectedSandboxObject=null;updateSandboxTools();scene();persistActiveContext();
}
function cancelTouchEdit(event){
    if(event.pointerType!=='touch'){if(event.type==='pointercancel')endSandboxDrag(event);return;}
    if(dragInfo?.pointerId===event.pointerId)rollbackTouchEdit();
}
svg.addEventListener('pointercancel',cancelTouchEdit);
svg.addEventListener('lostpointercapture',cancelTouchEdit);
document.getElementById('addPipe').onclick = () => {
    if (!sandboxEditing)
        return;
    placementType = placementType==='pipe'?null:'pipe';
    selectedSandboxObject = null;
    updateSandboxTools();
    scene();
    status.textContent = placementType?'Fresspflanze-Platziermodus aktiviert.':'Platziermodus beendet.';
    persistActiveContext();
};
document.getElementById('addCactus').onclick = () => {
    if (!sandboxEditing) return;
    placementType = placementType==='cactus'?null:'cactus';
    selectedSandboxObject = null;
    updateSandboxTools();
    scene();
    status.textContent = placementType?'Kaktus-Platziermodus aktiviert.':'Platziermodus beendet.';
    persistActiveContext();
};
document.getElementById('addStar').onclick = () => {
    if (!sandboxEditing)
        return;
    placementType = placementType==='star'?null:'star';
    selectedSandboxObject = null;
    updateSandboxTools();
    scene();
    status.textContent = placementType?'Stern-Platziermodus aktiviert.':'Platziermodus beendet.';
    persistActiveContext();
};
document.getElementById('addBlock').onclick = () => {
    if (!sandboxEditing)
        return;
    placementType = placementType==='block'?null:'block';
    selectedSandboxObject = null;
    updateSandboxTools();
    scene();
    status.textContent = placementType?'Block-Platziermodus aktiviert.':'Platziermodus beendet.';
    persistActiveContext();
};
function deleteSelectedSandboxObject() {
    if (!sandboxEditing || !selectedSandboxObject)
        return;
    if(simulationPrepared||preRunFloodPipes)resetRunState();
    const beforeState = captureSandboxHistoryState();
    placementType = null;
    dragInfo = null;
    const { type, id } = selectedSandboxObject;
    const selectedObject = findSandboxObject(type, id);
    if (selectedObject && type!=='water') startDespawn(type, selectedObject);
    if(type==='water'){const b=basinBySeed(Number(id));if(b)sandboxWater=sandboxWater.filter(q=>!seedInBasin(q,b));resetRunState();}
    if (type === 'pipe')
        pipes = pipes.filter(q => q.id !== id);
    if (type === 'star')
        coins = coins.filter(q => q.id !== id);
    if (type === 'block') {
        blocks = blocks.filter(q => q.id !== id);
        if (String(playerSupportedBlockId) === String(id))
            playerSupportedBlockId = null;
    }
    if(simulationPrepared)resetRunState();
    updateCoinCount();
    selectedSandboxObject = null;
    recordSandboxAction(beforeState);
    updateSandboxTools();
    scene();
    if (despawnAnimations.length && !raf) { last = 0; raf = requestAnimationFrame(animate); }
    persistActiveContext();
}
document.getElementById('deleteObject').onclick = deleteSelectedSandboxObject;
function deleteAllSandboxObjects() {
    if (!sandboxEditing || level !== 0 || !sandboxAvailable())
        return;
    if (!(pipes.length || blocks.length || coins.length || Object.keys(sandboxTerrain).length || sandboxWater.length))
        return;
    const beforeState = captureSandboxHistoryState();
    const visiblePipes = pipes.filter(item => item.sandbox === true);
    const visibleBlocks = activeBlocks().filter(item => item.sandbox === true);
    const visibleStars = coins.filter(item => item.sandbox === true && !item.hit);
    stop();
    visiblePipes.forEach(item => startDespawn('pipe', item));
    visibleBlocks.forEach(item => startDespawn('block', item));
    visibleStars.forEach(item => startDespawn('star', item));
    preRunFloodPipes=null;
    pipes = [];
    blocks = [];
    coins = [];
    sandboxTerrain={};sandboxWater=[];
    destroyedBlockIds.clear();
    blockDebris = [];
    nextSandboxId = 1;
    placementType = null;
    selectedSandboxObject = null;
    dragInfo = null;
    playerSupportedBlockId = null;
    playerFallAltitude = null;
    playerFallVelocity = 0;
    playerArrivalAltitude = null;
    playerX = START_X;
    resetFlagState();
    coinCount.textContent = 'Sterne: 0 / 0';
    status.textContent = 'Alle Sandbox-Objekte wurden gelöscht.';
    recordSandboxAction(beforeState);
    updateSandboxTools();
    scene();
    if (despawnAnimations.length && !raf) { last = 0; raf = requestAnimationFrame(animate); }
    persistActiveContext();
}
const deleteAllDialog = document.getElementById('deleteAllDialog');
document.getElementById('deleteAllObjects').onclick = () => {
    if (!sandboxEditing || level !== 0 || !sandboxAvailable() || !(pipes.length || blocks.length || coins.length || Object.keys(sandboxTerrain).length || sandboxWater.length)) return;
    if (!deleteAllDialog.open) deleteAllDialog.showModal();
};
document.getElementById('cancelDeleteAll').onclick = () => deleteAllDialog.close();
document.getElementById('confirmDeleteAll').onclick = () => {
    deleteAllDialog.close();
    deleteAllSandboxObjects();
};
document.getElementById('undoAction').onclick = undoSandboxAction;
document.getElementById('redoAction').onclick = redoSandboxAction;
// Ein gewöhnlicher UI-Knopf beendet im Sandboxmodus den aktuellen Platziermodus und die Auswahl.
// Die drei Platzierknöpfe starten anschließend bewusst ihren jeweils neuen Modus.
document.addEventListener('click', event => {
    if (!sandboxEditing || level !== 0 || !sandboxAvailable())
        return;
    const button = event.target && event.target.closest ? event.target.closest('button') : null;
    if (!button)
        return;
    if (button.dataset.terrainTool || ['addPipe', 'addCactus', 'addStar', 'addBlock', 'deleteObject', 'deleteAllObjects', 'undoAction', 'redoAction', 'cancelDeleteAll', 'confirmDeleteAll'].includes(button.id))
        return;
    if (!placementType && !selectedSandboxObject && !dragInfo)
        return;
    placementType = null;
    dragInfo = null;
    selectedSandboxObject = null;
    updateSandboxTools();
    scene();
}, true);
