function readUiFunctionState() {
    const value = id => document.getElementById(id).value;
    return {
        mode: functionMode,
        fExpression: value('fExpression'),
        gExpression: value('gExpression'),
        parameters: Object.fromEntries(parameterIds.map(id=>[id,value(id)]))
    };
}


function persistSavedContexts() {
    savedContexts.__progress = { unlockedLevel, sandboxUnlocked, allLevelsUnlocked, solvedLevels:[...solvedLevels].sort((a,b)=>a-b) };
    savedContexts.__functionMode = functionMode;
    savedContexts.__skin=playerSkin;
    savedContexts.__ownedSkins=[...ownedSkins];savedContexts.__earnedStars=earnedStars;savedContexts.__skinSpent=skinSpent;savedContexts.__eggBonusClaimed=eggBonusClaimed;savedContexts.__eggBonus10Claimed=eggBonus10Claimed;
    delete savedContexts.__soundEnabled;
    savedContexts.__sandboxSlot=sandboxSlot;
    try {
        localStorage.setItem(CONTEXT_STORAGE_KEY, JSON.stringify(savedContexts));
    }
    catch (_) { /* Speicherung ist optional, z. B. bei blockiertem localStorage. */ }
}
function persistActiveContext() {
    if(dragInfo?.isNew||dragInfo?.moved)return;
    if (!activeContextKey) {
        initialUiEdited = true;
        return;
    }
    const state = savedContexts[activeContextKey] && typeof savedContexts[activeContextKey] === 'object' ? savedContexts[activeContextKey] : {};
    state.functions = readUiFunctionState();
    if (isSandboxKey(activeContextKey) && level === 0 && sandboxEditing)
        {state.world = cloneSandboxWorld();state.description=sandboxDescription;}
    savedContexts[activeContextKey] = state;
    persistSavedContexts();
}
function restoreFunctionState(state, preferredMode = null) {
    if(!state)return;
    const sourceMode=VALID_FUNCTION_MODES.includes(state.mode)?state.mode:'free';
    const desiredMode=VALID_FUNCTION_MODES.includes(preferredMode)?preferredMode:sourceMode;
    setFreeExpressions(typeof state.fExpression==='string'?state.fExpression:'',typeof state.gExpression==='string'?state.gExpression:'');
    const values=state.parameters||{};
    parameterIds.forEach(id=>document.getElementById(id).value=typeof values[id]==='string'?values[id]:'');
    functionMode=sourceMode;
    let error='';
    try {convertFunctionMode(desiredMode);functionMode=desiredMode;} catch(e){error=e.message;}
    updateFunctionPanels();syncModeOptionCards(functionMode);
    const pair=readPreviewPair();p=pair.first;p2=pair.second;pathVisible=!pair.empty;if(pair.errors.length)error=pair.errors.join('\n');
    if(error)status.textContent=error;
    return error;
}
function defaultFunctionsForContext(key, fallback) {
    if(fallback)return fallback;
    if(IS_JUMP&&key==='level1')return {mode:'free',fExpression:'-0,5(x-7)²+4',gExpression:'',parameters:{}};
    return {mode:'free',fExpression:'',gExpression:'',parameters:{}};
}
function switchFunctionContext(key) {
    const currentFunctions = readUiFunctionState();
    if (activeContextKey) {
        const current = savedContexts[activeContextKey] && typeof savedContexts[activeContextKey] === 'object' ? savedContexts[activeContextKey] : {};
        current.functions = currentFunctions;
        if (isSandboxKey(activeContextKey) && level === 0 && sandboxEditing)
            {current.world = cloneSandboxWorld();current.description=sandboxDescription;}
        savedContexts[activeContextKey] = current;
    }
    let target = savedContexts[key] && typeof savedContexts[key] === 'object' ? savedContexts[key] : null;
    // Wenn in der ersten Ansicht bereits getippt wurde, ist diese neue Eingabe
    // wichtiger als ein eventuell älterer gespeicherter Stand.
    if (!target || !target.functions) {
        target = target || {};
        target.functions = defaultFunctionsForContext(key, (!activeContextKey && initialUiEdited && key === 'level1') ? currentFunctions : null);
    }
    if (isSandboxKey(key) && !target.world)
        target.world = { pipes: [], blocks: [], coins: [], nextSandboxId: 1 };
    savedContexts[key] = target;
    activeContextKey = key;
    initialUiEdited = false;
    // Die gewählte Darstellungsvariante bleibt auch beim erstmaligen Betreten eines anderen Levels gleich.
    const preferredMode = functionMode;
    const error = restoreFunctionState(target.functions, preferredMode);
    target.restoreError = error || '';
    target.functions = readUiFunctionState();
    persistSavedContexts();
    return target;
}
function restoreSandboxTerrain(world){
    sandboxTerrain={};sandboxWater=[];
    for(const [key,v] of Object.entries(world?.terrain||{}))if(Number.isInteger(+key)&&+key>=viewXMin&&+key<goalX&&Array.isArray(v)&&v.length===2&&v.every(y=>Number.isInteger(y)&&y>=viewYMin&&y<=5)&&Math.abs(v[0]-v[1])<=1)sandboxTerrain[key]=[...v];
    if(Array.isArray(world?.water))sandboxWater=world.water.filter(q=>Number.isFinite(q.x)&&q.x>=viewXMin&&q.x<goalX&&Number.isFinite(q.surface)&&q.surface>viewYMin&&q.surface<=5).map(q=>({x:q.x,surface:q.surface}));
}
function restoreSandboxWorld(world) {
    destroyedBlockIds.clear();
    const saved = world && typeof world === 'object' ? world : { pipes: [], blocks: [], coins: [], nextSandboxId: 1 };
    restoreSandboxTerrain(saved);
    pipes = Array.isArray(saved.pipes) ? saved.pipes.map(item => ({ ...item })) : [];
    blocks = Array.isArray(saved.blocks) ? saved.blocks.map(item => ({ ...item })).filter(b=>!blockOverlapsTerrain(b)) : [];
    ensureBlockShadeOrders(blocks);
    coins = Array.isArray(saved.coins) ? saved.coins.map(item => ({ ...item, hit:false })) : [];
    const maxId = [...pipes, ...blocks, ...coins].reduce((max, item) => Math.max(max, Number(item.id) || 0), 0);
    nextSandboxId = Math.max(Number(saved.nextSandboxId) || 1, maxId + 1);
    playerSupportedBlockId = null;
    playerFallAltitude = null;
    playerFallVelocity = 0;
    selectedSandboxObject = null;
    dragInfo = null;
    updateCoinCount();
}
