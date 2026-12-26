const svg = document.getElementById('scene');
const status = document.getElementById('status');
const coinCount = document.getElementById('coinCount');
let functionMode = 'free';
const VALID_FUNCTION_MODES = ['free-hidden', 'free', 'parameters-simple', 'parameters'];

const parameterIds = [...document.querySelectorAll('.parambox')].map(field=>field.id);
const MAX_LEVEL = Object.keys(LEVELS).length;
const CONTEXT_STORAGE_KEY = STORAGE_PREFIX + GAME_VERSION;
function isFreeInputMode(mode = functionMode) { return mode === 'free' || mode === 'free-hidden'; }
function isHiddenPreviewMode(mode = functionMode) { return mode === 'free-hidden'; }
let traversedCurveSegments = [];
let activeCurveTrailSegment = null;
let pathVisible = true;
let sceneUniqueId = 0;
let renderParent = svg;
let staticSceneLayer = null;
let waterSceneLayer=null, terrainSceneLayer=null, sceneWorldKey=null;
let renderedWaterBasins=new Map(), waterClipSerial=0;
let dynamicSceneLayer = null;
let graphSceneLayer=null, graphSceneKey=null;
let graphNameStates=[];
let graphTransition=null;
const GRAPH_TRANSITION_MS=460;
let cloudCleanupCallbacks=[];
let staticSceneLevel = null;
let despawnAnimations = [];
let objectAppearances = [];
const DESPAWN_DURATION = 460;
const despawnDuration=item=>item.type==='flooded-cactus'?1000:DESPAWN_DURATION;

let savedContexts = loadSavedContexts();

// Der bisherige Speicherplatz bleibt Sandbox 1; keine Migration mit Datenverlust.
const sandboxKey=slot=>slot===1?'sandbox':`sandbox${slot}`;
const isSandboxKey=key=>['sandbox','sandbox2','sandbox3'].includes(key);
let sandboxSlot=[1,2,3].includes(savedContexts.__sandboxSlot)?savedContexts.__sandboxSlot:1;
functionMode = VALID_FUNCTION_MODES.includes(savedContexts.__functionMode) ? savedContexts.__functionMode : 'free';
const SKINS=[['mario','Mario'],['flo','Flo'],['princess','Prinzessin'],['robot','Roboter'],['fox','Fuchs']];
const ownedSkins=new Set(['mario',...(Array.isArray(savedContexts.__ownedSkins)?savedContexts.__ownedSkins.filter(id=>SKINS.some(([key])=>key===id)):[])]);
const oldSkinPrices={mario:0,flo:6,princess:9,robot:13,fox:17};
let skinSpent=Number.isInteger(savedContexts.__skinSpent)&&savedContexts.__skinSpent>=0?savedContexts.__skinSpent:[...ownedSkins].reduce((sum,id)=>sum+oldSkinPrices[id],0);
let playerSkin=ownedSkins.has(savedContexts.__skin)?savedContexts.__skin:'mario';
let pendingSkin=playerSkin;
let recentlyPurchasedSkin=null;

let activeContextKey = null;
let savedContextSchemaVersion = Number(savedContexts.__schemaVersion) || 0;
let initialUiEdited = false;
const xMin = -1, xMax = 13, yMin = -2, yMax = 7;
const viewXMin = -2, viewXMax = 14, viewYMin = -8, viewYMax = 8;
const defaultViewYMin=-5;
// Eine gemeinsame Skalierung: 1 Einheit horizontal = 1 Einheit vertikal.
const UNIT = 62.5;
const W = (viewXMax-viewXMin)*UNIT, H = (viewYMax-viewYMin)*UNIT;
const cameraHeight=(viewYMax-defaultViewYMin)*UNIT;
let cameraTop=0, cameraDrag=null, starCoordinatesReady=false;
let cameraFollowActive=false,cameraFollowTarget=0,cameraFollowRaf=0,cameraFollowLast=0;
function cancelCameraFollow(restore=false){
    const followed=cameraFollowActive;
    if(cameraFollowRaf)cancelAnimationFrame(cameraFollowRaf);
    cameraFollowRaf=0;cameraFollowLast=0;cameraFollowActive=false;
    cameraFollowTarget=cameraTop;
    if(restore&&followed)setCameraTop(0);
}
function cameraFollowFrame(t){
    cameraFollowRaf=0;
    if(!cameraFollowActive||cameraDrag||paused)return;
    const dt=cameraFollowLast?Math.min(50,t-cameraFollowLast):16;
    cameraFollowLast=t;
    const diff=cameraFollowTarget-cameraTop;
    if(Math.abs(diff)<.25){
        setCameraTop(cameraFollowTarget);cameraFollowLast=0;
        if(cameraFollowTarget===0)cameraFollowActive=false;
        return;
    }
    // Beim Aufstieg ruhiger zurückschwenken; beim Sturz schneller folgen.
    const timeConstant=diff<0?180:95;
    setCameraTop(cameraTop+diff*(1-Math.exp(-dt/timeConstant)));
    cameraFollowRaf=requestAnimationFrame(cameraFollowFrame);
}
function updateCameraFollow(y,previousY=y){
    if(cameraDrag||touchPan||paused||!Number.isFinite(y))return;
    // Standardansicht bleibt ruhig. Bei abgesenkter Kamera auch aufwärts
    // folgen, insbesondere nach einem manuellen Schwenk in der Sandbox.
    const needsDown=y<defaultViewYMin+.7&&sy(y)>cameraTop+cameraHeight-.7*UNIT;
    const needsUp=cameraTop>.25&&(y>previousY+1e-5||sy(y)-58<cameraTop+.65*UNIT);
    if(!cameraFollowActive&&!needsDown&&!needsUp)return;
    cameraFollowActive=true;
    const ahead=playerFallAltitude!==null?Math.min(.95,playerFallVelocity*110):0;
    cameraFollowTarget=Math.max(0,Math.min(H-cameraHeight,sy(y-ahead)-cameraHeight+.7*UNIT));
    if(!cameraFollowRaf&&Math.abs(cameraFollowTarget-cameraTop)>.01){
        cameraFollowLast=0;cameraFollowRaf=requestAnimationFrame(cameraFollowFrame);
    }else if(!cameraFollowRaf&&cameraFollowTarget===0){cameraFollowActive=false;}
}
function setCameraTop(value){
    cameraTop=Math.max(0,Math.min(H-cameraHeight,value));
    svg.setAttribute('viewBox',`0 ${cameraTop} ${W} ${cameraHeight}`);
    updateGraphNamePositions();
    if(starCoordinatesReady)refreshStarCoordinates();
}
setCameraTop(0);
const sx = x => (x-viewXMin)*UNIT;
const sy = y => (viewYMax-y)*UNIT;
let p = null, p2 = null, playerX = START_X, running = false, raf = 0, last = 0, coins = [], level = 0;
let paused=false, pausedRunning=false, pausedAt=0, attemptStarted=false;
let unlockedLevel = Math.max(1, Math.min(MAX_LEVEL, Number(savedContexts.__progress && savedContexts.__progress.unlockedLevel) || 1)), sandboxUnlocked = !!(savedContexts.__progress && savedContexts.__progress.sandboxUnlocked);
// Lehrkraft-Option: alle Level und die Sandbox ohne vorheriges Durchspielen öffnen.
let allLevelsUnlocked = !!(savedContexts.__progress && savedContexts.__progress.allLevelsUnlocked);
const oldProgress=savedContexts.__progress||{};
const solvedLevels=new Set(Array.isArray(oldProgress.solvedLevels)
    ? oldProgress.solvedLevels.filter(n=>Number.isInteger(n)&&n>=1&&n<=MAX_LEVEL)
    : Array.from({length:unlockedLevel-1},(_,i)=>i+1));
// Jeder abgeschlossene reguläre Level vergütet seine eindeutigen Sterne genau einmal.
function levelStarTotal(n){const d=LEVELS[n],stars=[];if(!d)return 0;const add=(x,y)=>{if(!stars.some(c=>Math.hypot(c.x-x,c.y-y)<1e-7))stars.push({x,y});};d.targets.forEach(t=>t.xs.forEach(x=>add(x,evaluateFunction(t,x))));(d.extraStars||[]).forEach(([x,y])=>add(x,y));return stars.length;}
let earnedStars=0;
const EGG_BONUS_TOTAL=3;
// Bonus ist unabhängig vom normalen Levelabschluss: auch nachträglich einmalig verdienbar.
let eggBonusClaimed=savedContexts.__eggBonusClaimed===true,eggBonus10Claimed=savedContexts.__eggBonus10Claimed===true;
function eggLevel(n=level){return n===BONUS_LEVEL||n===STORK_LEVEL;}
function bonusClaimed(n=level){return n===BONUS_LEVEL?eggBonusClaimed:n===STORK_LEVEL?eggBonus10Claimed:false;}
function eggBlockId(n=level){return n===BONUS_LEVEL?`L${BONUS_LEVEL}-block-2`:n===STORK_LEVEL?`L${STORK_LEVEL}-block-2`:null;}
function starBalance(){return Math.max(0,earnedStars-skinSpent);}
function sandboxAvailable() { return sandboxUnlocked || allLevelsUnlocked; }

earnedStars=Number.isInteger(savedContexts.__earnedStars)&&savedContexts.__earnedStars>=0?Math.min(savedContexts.__earnedStars,10000):[...solvedLevels].reduce((sum,n)=>sum+levelStarTotal(n),0);

let playerFreeY=0;

let pipes = [];
let blocks = []; // Sandbox-Plattformen mit einer Kantenlänge von genau einer Einheit.
let destroyedBlockIds = new Set(); // Zerstörung gilt nur für den aktuellen Versuch; Reset belebt die Blöcke wieder.
let playerSupportedBlockId = null;
let playerSlideBlockId = null; // Block, von dessen Kante die Spielfigur gerade auf einen fallenden Graphen rutscht.
// Die Regeln für den Wechsel der aktiven Kurve liegen im jeweiligen Themenmodul.
let playerCurveIndex = null; // 1 = f(x), 2 = g(x), null = Boden/Plattform/Fall
let playerLastFunctionProbeX = .4;
let playerFallAltitude = null;
let playerFallVelocity = 0;
let blockDebris = [];
const PLAYER_FALL_GRAVITY = 0.000014; // Koordinateneinheiten pro ms²; sorgt für zunehmende Fallgeschwindigkeit.
const PLAYER_MAX_FALL_SPEED = 0.014;
const BLOCK_TILE_COLORS = ['#e9b45d', '#d99b45', '#f0c475', '#dba04c', '#f4cb80', '#c98738', '#e5ad55', '#d69a43', '#edbd68'];
// Die Kollisionsbreite ist bewusst etwas kleiner als die sichtbare Figur.
const PLAYER_HALF_WIDTH = .24;
// Die tatsächliche Kopfoberkante, nicht ein zusätzlicher Sicherheitsabstand, begrenzt den Lauf.
function hitsUpperBoundary(feetY){return feetY+PLAYER_HEADROOM>=(IS_JUMP?yMax:viewYMax)-1e-8;}
const goalX = 12;
// Die Flagge ist 0,4 Koordinateneinheiten hoch; ihr Mittelpunkt startet exakt bei y=6,5.
const FLAG_TOP = 6.5, FLAG_HALF_HEIGHT = .2, FLAG_BOTTOM = FLAG_HALF_HEIGHT;
// Referenz: bisherige Abstiegslänge bei Ankunft auf y=3 (max(1600, 3*520)).
const FLAG_SLIDE_DURATION = 1600;
let flagY = FLAG_TOP, flagLowering = false, flagElapsed = 0, flagDuration = FLAG_SLIDE_DURATION, attemptEnded = false, deathLocked = false;
let playerArrivalAltitude = null, playerArrivalStartAltitude = 0;
// Nach einem erfolgreichen Levelabschluss springt die Spielfigur einmal zum Zielpunkt und tanzt dort weiter.
let celebrationMode = null; // null, 'jump' oder 'dance'
let celebrationElapsed = 0, celebrationAltitude = 0;
const CELEBRATION_JUMP_DURATION = 920;
const CELEBRATION_JUMP_HEIGHT = 0.78;
const CELEBRATION_END_X = 13;
let deathCause = null; // collision, upper-collision oder boundary
let playerMood = 'normal'; // normal, checking, sad (Sterne fehlen), hurt
let appearanceAnimating = false, appearanceStartedAt = 0;
const APPEAR_DURATION = 520, APPEAR_STAGGER = 95;
let sandboxEditing = false, placementType = null, selectedSandboxObject = null, dragInfo = null, nextSandboxId = 1;
let sandboxTab='task', sandboxDescription='';
const MAX_SANDBOX_HISTORY = 100;
let sandboxUndoStack = [], sandboxRedoStack = [];
const sandboxTools = document.getElementById('sandboxTools');
const sandboxSelection = document.getElementById('sandboxSelection');
// -----------------------------------------------------------------------------
// SVG utilities and shared geometry
// -----------------------------------------------------------------------------
function el(tag, attrs = {}, parent = renderParent) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for(const key of Object.keys(attrs))node.setAttribute(key,attrs[key]);
    parent.appendChild(node);
    return node;
}
