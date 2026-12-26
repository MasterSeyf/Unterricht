function scaleAround(scale, cx, cy) {
    return `translate(${cx} ${cy}) scale(${scale}) translate(${-cx} ${-cy})`;
}
function popScaleFromElapsed(elapsed) {
    if (elapsed <= 0)
        return 0.001;
    const t = Math.min(1, elapsed / APPEAR_DURATION);
    if (t >= 1)
        return 1;
    // Ease-out-back: wächst ein wenig über die Zielgröße hinaus und pendelt sich ein.
    const c1 = 1.70158, c3 = c1 + 1;
    return Math.max(0.001, 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2));
}
function popScale(index) {
    return appearanceAnimating
        ? popScaleFromElapsed((initialBuildWaiting?appearanceStartedAt:paused?pausedAt:performance.now()) - appearanceStartedAt - index * APPEAR_STAGGER)
        : 1;
}
function objectPopScale(type, object, fallbackIndex) {
    const entry = objectAppearances.find(item => item.type === type && String(item.id) === String(object.id));
    if (!entry)
        return popScale(fallbackIndex);
    return popScaleFromElapsed((paused?pausedAt:performance.now()) - entry.startedAt - entry.index * APPEAR_STAGGER);
}
function beginObjectAppearance() {
    appearanceStartedAt = performance.now();
    appearanceAnimating = true;
    levelSoundCursor=0;levelSoundActive=true;
    // Der erste Aufbau beginnt nach dem Begrüßungsdialog: Safari und andere
    // Browser erlauben Web Audio erst nach einer echten Benutzerinteraktion.
    initialBuildWaiting=!soundUnlocked&&helpDialog.open;
    if(initialBuildWaiting){scene();return;}
    playSound('levelSelect');
    last = 0;
    scene();
    if (raf)
        cancelAnimationFrame(raf);
    raf = requestAnimationFrame(animate);
}
function addText(attrs, text, parent = renderParent) {
    el('text', attrs, parent).textContent = text;
}

function drawCoin(c, scale = 1) {
    if (c.hit)
        return;
    const isSandboxStar = c.sandbox === true;
    const isSelected = isSandboxStar && selectedSandboxObject && selectedSandboxObject.type === 'star' && String(selectedSandboxObject.id) === String(c.id);
    const starTransform = scaleAround(scale, sx(c.x), sy(c.y));
    const g = el('g', { transform: starTransform, 'data-star-coordinate':`${c.x},${c.y}`, ...(!isSandboxStar?{style:'cursor:pointer'}:{}), ...(isSandboxStar ? { 'data-object-type': 'star', 'data-object-id': c.id, 'style': 'cursor:grab' } : {}) });
    if (isSelected || c.dragInvalid)
        el('circle', { cx: sx(c.x), cy: sy(c.y), r: 19, fill: 'none', stroke: c.dragInvalid?'#dc2626':'#facc15', 'stroke-width': 5 }, g);
    el('circle', { cx: sx(c.x), cy: sy(c.y), r: 14, fill: '#ffd84d', stroke: isSelected ? '#facc15' : '#b98200', 'stroke-width': isSelected ? 4 : 3 }, g);
    addText({ x: sx(c.x), y: sy(c.y) + 6, 'text-anchor': 'middle', 'font-size': 18, 'font-weight': 'bold', fill: '#8a5a00' }, '★', g);
}
// -----------------------------------------------------------------------------
// Scene rendering: background, grid, terrain, objects and character
// -----------------------------------------------------------------------------
// Baue Himmel, Raster, Achsen und Terrain nur beim Levelwechsel neu auf.
// Die beweglichen Elemente werden davon getrennt pro Animationsframe gezeichnet.
function sceneBackgroundKey() {
    // Trockene Objektänderungen verändern weder den Wasser-Cache noch den SVG-Hintergrund.
    basinsForLevel();
    if (level === 0)
        return sandboxEditing ? `sandbox:${sandboxSlot}:${basinRevision}` : 'start';
    return `level-${level}:${basinRevision}`;
}
function hashStringSeed(value) {
    let hash = 2166136261;
    for (let i = 0; i < value.length; i++) {
        hash ^= value.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
}
function makeSeededRandom(seed) {
    let state = seed >>> 0;
    return () => {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return state / 4294967296;
    };
}
// ── Dekorative Himmelsanimationen ──
function drawCloudBlob(parent,cx,cy,parts,{fill='#ffffff',shadow='#000000',shadowOpacity=.15}={}){
    const shadowGroup=el('g',{transform:'translate(5 5)',opacity:shadowOpacity},parent);
    const bodyGroup=el('g',{'data-cloud-body':'1'},parent);
    for(const p of parts){
        el('circle',{cx:cx+p[0],cy:cy+p[1],r:p[2],fill:shadow},shadowGroup);
        el('circle',{cx:cx+p[0],cy:cy+p[1],r:p[2],fill},bodyGroup);
    }
    bodyGroup.querySelectorAll('circle').forEach(c=>c.style.transition='fill .24s ease');
    return bodyGroup;
}
function cloudVariantParts(variant){
    const variants=[
        [[-41,11,23],[-14,-2,28],[16,-4,30],[42,6,23],[-3,17,24]],
        [[-35,10,22],[-7,-6,25],[23,-2,27],[50,10,21],[10,17,23]],
        [[-47,11,21],[-20,-1,25],[8,-8,32],[36,-2,26],[62,10,20],[2,18,25]],
        [[-31,12,20],[-8,-4,24],[19,-9,30],[44,2,25],[5,18,22]],
        [[-61,13,20],[-42,-1,25],[-18,12,22],[6,-9,30],[30,8,24],[54,-2,25],[77,13,20],[18,18,22]],
        [[-73,13,19],[-53,-2,23],[-29,11,21],[-6,-10,28],[18,9,23],[43,-7,28],[67,8,23],[90,14,19],[22,19,21]]
    ];
    return variants[variant%variants.length];
}
function chooseCloudVariants(count, rand){
    const variants=[];
    const occurrences=new Map();
    let usedWide=false;
    for(let slot=0; slot<count; slot++){
        let choices=[0,1,2,3,4,5].filter(v => (occurrences.get(v)||0) < 2);
        if(usedWide) choices=choices.filter(v => v<4);
        if(slot>0) choices=choices.filter(v => v!==variants[slot-1]);
        if(!choices.length) choices=[0,1,2,3].filter(v=>v!==variants[slot-1]);
        const choice=choices[Math.floor(rand()*choices.length)];
        variants.push(choice);
        occurrences.set(choice,(occurrences.get(choice)||0)+1);
        if(choice>=4) usedWide=true;
    }
    return variants;
}
function setupCloudRegularBlink(eyeGroup, closedGroup, rand){
    let blinkShow, blinkLoopTimer;
    const doBlink=()=>{
        if(!eyeGroup.isConnected)return;
        eyeGroup.style.opacity='0';
        closedGroup.style.opacity='1';
        const hold=110+rand()*120;
        blinkShow=setTimeout(()=>{ eyeGroup.style.opacity='1'; closedGroup.style.opacity='0'; }, hold);
        blinkLoopTimer=setTimeout(doBlink, 30000 + rand()*150000);
    };
    blinkLoopTimer=setTimeout(doBlink, 30000 + rand()*150000);
    return ()=>{ clearTimeout(blinkShow); clearTimeout(blinkLoopTimer); eyeGroup.style.opacity='1'; closedGroup.style.opacity='0'; };
}
function drawCloudCharacter(parent,cx,cy,variant,rand){
    const parts=cloudVariantParts(variant);
    const bodyGroup=drawCloudBlob(parent,cx,cy,parts);
    const xs=parts.map(p=>cx+p[0]), rs=parts.map(p=>p[2]);
    const minX=Math.min(...xs.map((x,i)=>x-rs[i])), maxX=Math.max(...xs.map((x,i)=>x+rs[i]));
    const mid=(minX+maxX)/2;
    const faceVariant=variant%4;
    const normalEyes = faceVariant===1 ? [[mid-7,cy+3],[mid+8,cy+3]] : faceVariant===2 ? [[mid-8,cy+1],[mid+9,cy+1]] : faceVariant===3 ? [[mid-7,cy+1],[mid+8,cy+1]] : [[mid-8,cy+2],[mid+9,cy+2]];
    const eyeGroup=el('g',{'data-cloud-normal-face':'1','pointer-events':'none'},parent);
    normalEyes.forEach(([x,y])=>el('ellipse',{cx:x,cy:y,rx:3.4,ry:7.4,fill:'#06040a'},eyeGroup));
    const blinkGroup=el('g',{'data-cloud-normal-blink':'1','pointer-events':'none',opacity:0},parent);
    normalEyes.forEach(([x,y])=>el('path',{d:`M${x-3.8} ${y+.4} Q${x} ${y+2.6} ${x+3.8} ${y+.4}`,fill:'none',stroke:'#06040a','stroke-width':2.2,'stroke-linecap':'round'},blinkGroup));
    eyeGroup.style.transition='opacity .22s ease';
    blinkGroup.style.transition='opacity .12s ease';
    const face=el('g',{'data-cloud-blush-face':'1','pointer-events':'none',opacity:0},parent);
    face.style.transition='opacity .24s ease';
    const blushEyes=el('g',{'data-cloud-blush-open':'1'},face);
    const blushClosed=el('g',{'data-cloud-blush-blink':'1',opacity:0},face);
    for(const side of [-1,1]){
        const ex=mid+side*7.7, bx=mid+side*19.5;
        el('path',{d:`M${ex-4.7} ${cy+4} Q${ex} ${cy-2.4} ${ex+4.7} ${cy+4}`,fill:'none',stroke:'#532d40','stroke-width':2.6,'stroke-linecap':'round'},blushEyes);
        el('path',{d:`M${ex-4.8} ${cy-4} l${side*3.5} 1.5`,fill:'none',stroke:'#8d4a58','stroke-width':1.5,'stroke-linecap':'round'},blushEyes);
        el('path',{d:`M${ex-4.8} ${cy+2.8} Q${ex} ${cy+5.2} ${ex+4.8} ${cy+2.8}`,fill:'none',stroke:'#6b4253','stroke-width':2.1,'stroke-linecap':'round'},blushClosed);
        el('ellipse',{cx:bx,cy:cy+11,rx:9,ry:4.8,fill:'#f38e9f',opacity:.78},face);
        for(let j=-1;j<=1;j++)el('path',{d:`M${bx+j*3-1} ${cy+13} l2 -4`,stroke:'#dc697e','stroke-width':1,'stroke-linecap':'round'},face);
    }
    el('path',{d:`M${mid-4} ${cy+8.2} q2.5 -2.9 4.5 -.2 q2.2 2.5 5 -.1`,stroke:'#884050',fill:'none','stroke-width':1.6,'stroke-linecap':'round'},face);
    let regularBlinkCleanup=setupCloudRegularBlink(eyeGroup, blinkGroup, rand);
    let taps=[], timer, blinkIn, blinkOut;
    cloudCleanupCallbacks.push(()=>{
        regularBlinkCleanup();clearTimeout(timer);clearTimeout(blinkIn);clearTimeout(blinkOut);
    });
    parent.addEventListener('pointerdown',event=>{
        if(!event.isPrimary || event.button!==0 || (sandboxEditing && placementType))return;
        event.stopPropagation();
        const now=performance.now();
        if(taps.length && now-taps.at(-1)>500)taps=[];
        taps=taps.filter(t=>now-t<=1800);taps.push(now);
        if(taps.length<5)return;
        taps=[]; clearTimeout(timer); clearTimeout(blinkIn); clearTimeout(blinkOut);
        regularBlinkCleanup();
        parent.setAttribute('data-cloud-blushing','true');
        bodyGroup.querySelectorAll('circle').forEach(c=>c.setAttribute('fill','#ffe2e5'));
        eyeGroup.style.opacity='0'; blinkGroup.style.opacity='0'; face.style.opacity='1';
        blushEyes.setAttribute('opacity','1'); blushClosed.setAttribute('opacity','0');
        blinkIn=setTimeout(()=>{ blushEyes.setAttribute('opacity','0'); blushClosed.setAttribute('opacity','1'); },980);
        blinkOut=setTimeout(()=>{ blushEyes.setAttribute('opacity','1'); blushClosed.setAttribute('opacity','0'); },1180);
        timer=setTimeout(()=>{
            if(!parent.isConnected)return;
            parent.removeAttribute('data-cloud-blushing');
            bodyGroup.querySelectorAll('circle').forEach(c=>c.setAttribute('fill','#ffffff'));
            eyeGroup.style.opacity='1'; blinkGroup.style.opacity='0'; face.style.opacity='0';
            blushEyes.setAttribute('opacity','1'); blushClosed.setAttribute('opacity','0');
            regularBlinkCleanup=setupCloudRegularBlink(eyeGroup, blinkGroup, rand);
        },2350);
    });
}
function drawPixelClouds(sceneKey, defs) {
    const rand = makeSeededRandom(hashStringSeed(`cloud-layout:${sceneKey}`));
    const count = 3 + (rand() > .48 ? 1 : 0);
    const slotWidth = W / count;
    const variants=chooseCloudVariants(count, rand);
    for (let slot = 0; slot < count; slot++) {
        const variant = variants[slot];
        const cx = slotWidth * (slot + .5) + (rand() - .5) * 46;
        const cy = 54 + rand() * 78;
        const cloud = el('g', { opacity: .95, 'data-cloud-index': slot, 'data-cloud-scene': sceneKey, 'data-cloud-wide': variant>=4 ? '1':'0', 'data-cloud-variant': String(variant) }, renderParent);
        el('animateTransform',{attributeName:'transform',type:'translate',values:`-14 0;8 -2;14 1;-7 3;-14 0`,dur:`${26+slot*6}s`,repeatCount:'indefinite'},cloud);
        const cloudRand = makeSeededRandom(hashStringSeed(`cloud-blink:${sceneKey}:${slot}:${variant}`));
        drawCloudCharacter(cloud,cx,cy,variant,cloudRand);
    }
}

// Verstecktes Hintergrunddetail: einmal pro Aufenthalt, unabhängig vom Spiel-RAF.
const MOUNTAIN_EGG_LEVEL = 5;
const MOUNTAIN_EGG_DELAY_SECONDS = 15;
const MOUNTAIN_EGG_DURATION_SECONDS = 4.4;
function drawMountainEasterEgg(hill, parent) {
    const cx=sx(hill.start+hill.width/2), cy=sy(hill.height-.65);
    const now=svg.getCurrentTime();
    const begin=`${now+MOUNTAIN_EGG_DELAY_SECONDS}s`, dur=`${MOUNTAIN_EGG_DURATION_SECONDS}s`;
    const face=el('g',{'data-mountain-egg':'1','data-egg-start':now+MOUNTAIN_EGG_DELAY_SECONDS,transform:`translate(${cx} ${cy})`,opacity:0,'pointer-events':'none'},parent);
    el('animate',{attributeName:'opacity',begin,dur,values:'0;1;1;0',keyTimes:'0;.09;.91;1',fill:'freeze'},face);
    for(const offset of [-14,14]){
        const anchor=el('g',{transform:`translate(${offset} 0)`},face);
        const eye=el('g',{transform:'scale(1 .025)','data-mountain-eye':'1'},anchor);
        el('animateTransform',{attributeName:'transform',type:'scale',begin,dur,values:'1 .025;1 1;1 1;1 .025;1 1;1 1;1 .025',keyTimes:'0;.12;.53;.56;.60;.86;1',fill:'freeze'},eye);
        el('ellipse',{rx:9,ry:12,fill:'#f5fae9',stroke:'#6e9068','stroke-width':1.4},eye);
        const pupil=el('g',{'data-mountain-pupil':'1'},eye);
        el('animateTransform',{attributeName:'transform',type:'translate',begin,dur,values:'0 0;0 0;-3 0;-3 0;3 -1;3 -1;0 0;0 0',keyTimes:'0;.15;.26;.39;.48;.72;.83;1',fill:'freeze'},pupil);
        el('ellipse',{cx:0,cy:0,rx:3.6,ry:5.6,fill:'#304f3e'},pupil);
        el('circle',{cx:-1.1,cy:-2.1,r:1.2,fill:'#fff',opacity:.9},pupil);
    }
}
function drawDecorativeMountains(sceneKey, defs) {
    const rand = makeSeededRandom(hashStringSeed(`mountains:${sceneKey}`));
    // Pro Spielwelt ein großer und ein kleiner Hügel. Positionen sind reproduzierbar,
    // vollständig dekorativ und haben keinerlei Einfluss auf Spielphysik oder Kollisionen.
    const largeStart = -2 + rand() * 8; // 7 Einheiten breit, endet spätestens bei x=13.
    let smallStart = -2 + rand() * 10; // 5 Einheiten breit, endet spätestens bei x=13.
    if (smallStart + 2.5 > largeStart + 1.8 && smallStart < largeStart + 5.2)
        smallStart = smallStart + 5.5 <= 8 ? smallStart + 5.5 : Math.max(-2, smallStart - 5.5);
    // Der kleine Berg liegt hinter dem großen. Da beide halbtransparent sind,
    // reicht reine Zeichenreihenfolge nicht: Ein SVG-Maskenbereich entfernt den
    // kleinen Berg vollständig innerhalb der Silhouette des großen Berges.
    const hills = [
        { start: smallStart, width: 5, height: 2, fill: '#c6dfbb', outline: '#b1cda7', opacity: .85, kind: 'small' },
        { start: largeStart, width: 7, height: 3, fill: '#b8d5ad', outline: '#a3c09a', opacity: .90, kind: 'large' }
    ];
    const largeHill = hills.find(hill => hill.kind === 'large');
    const largePeakStart = largeHill.start + largeHill.height;
    const largePeakEnd = largePeakStart + 1;
    const largePath = `M${sx(largeHill.start + viewYMin)} ${H} L${sx(largeHill.start)} ${sy(0)} L${sx(largePeakStart - .22)} ${sy(largeHill.height - .22)} Q${sx(largePeakStart)} ${sy(largeHill.height)} ${sx(largePeakStart + .28)} ${sy(largeHill.height)} L${sx(largePeakEnd - .28)} ${sy(largeHill.height)} Q${sx(largePeakEnd)} ${sy(largeHill.height)} ${sx(largePeakEnd + .22)} ${sy(largeHill.height - .22)} L${sx(largeHill.start + largeHill.width)} ${sy(0)} L${sx(largeHill.start + largeHill.width - viewYMin)} ${H} Z`;
    const overlapMaskId = `mountain-overlap-mask-${sceneKey.replace(/[^a-z0-9]/gi, '-')}`;
    const overlapMask = el('mask', { id: overlapMaskId, maskUnits: 'userSpaceOnUse', x: 0, y: 0, width: W, height: H }, defs);
    el('rect', { x: 0, y: 0, width: W, height: H, fill: '#fff' }, overlapMask);
    // Mit einer leicht verbreiterten Maske wird auch ein Antialiasing-Saum vermieden.
    el('path', { d: largePath, fill: '#000', stroke: '#000', 'stroke-width': 3, 'stroke-linejoin': 'round' }, overlapMask);
    for (let i = 0; i < hills.length; i++) {
        const hill = hills[i];
        const end = hill.start + hill.width;
        const peakStart = hill.start + hill.height;
        const peakEnd = peakStart + 1;
        const path = `M${sx(hill.start + viewYMin)} ${H} L${sx(hill.start)} ${sy(0)} L${sx(peakStart - .22)} ${sy(hill.height - .22)} Q${sx(peakStart)} ${sy(hill.height)} ${sx(peakStart + .28)} ${sy(hill.height)} L${sx(peakEnd - .28)} ${sy(hill.height)} Q${sx(peakEnd)} ${sy(hill.height)} ${sx(peakEnd + .22)} ${sy(hill.height - .22)} L${sx(end)} ${sy(0)} L${sx(end - viewYMin)} ${H} Z`;
        // Große Berge sind mit 90 %, kleine mit 85 % Deckkraft gezeichnet.
        const groupAttrs = { 'pointer-events': 'none', 'aria-hidden': 'true', opacity: hill.opacity };
        if (hill.kind === 'small') groupAttrs.mask = `url(#${overlapMaskId})`;
        const group = el('g', groupAttrs, renderParent);
        el('path', { d: path, fill: hill.fill, stroke: hill.outline, 'stroke-width': 2.4, 'stroke-linejoin': 'round' }, group);
        const clipId = `mountain-clip-${sceneKey.replace(/[^a-z0-9]/gi, '-')}-${i}`;
        const clip = el('clipPath', { id: clipId }, defs);
        el('path', { d: path }, clip);
        const spots = el('g', { 'clip-path': `url(#${clipId})` }, group);
        if(level===MOUNTAIN_EGG_LEVEL && hill.kind==='large') drawMountainEasterEgg(hill,spots);
        const spotY = sy(.65);
        const spotXs = [hill.start + hill.width * .34, hill.start + hill.width * .66];
        spotXs.forEach((x, j) => {
            el('ellipse', { cx: sx(x), cy: spotY + (j ? 7 : 0), rx: Math.max(6, sx(0.13) - sx(0)), ry: 5, fill: '#e0eed6', opacity: .62 }, spots);
        });
    }
}

// Die Wasserlinie schwingt um ihre mathematische Sollhöhe; beide Endpunkte bleiben fest.

function initializeSceneLayers(){
    disposeBirdFlock();
    if(waterFishRaf)cancelAnimationFrame(waterFishRaf);
    waterFishRaf=0;waterFishLast=0;waterFish=[];
    renderedWaterBasins.clear();
    cloudCleanupCallbacks.forEach(cleanup=>cleanup());
    cloudCleanupCallbacks=[];
    disposeGraphTransition();
    svg.replaceChildren();
    sceneUniqueId = 0;
    renderParent = svg;
    const defs = el('defs', {}, svg);
    const waterGradient=el('linearGradient',{id:'basinWater',x1:'0%',y1:'0%',x2:'0%',y2:'100%'},defs);
    el('stop',{offset:'0%','stop-color':'#9adff7'},waterGradient);
    el('stop',{offset:'100%','stop-color':'#4ba6d2'},waterGradient);
    const deepGlow=el('linearGradient',{id:'deepWaterGlow',gradientUnits:'userSpaceOnUse',x1:0,y1:sy(viewYMin+1),x2:0,y2:sy(viewYMin)},defs);
    el('stop',{offset:'0%','stop-color':'#e57a72','stop-opacity':0},deepGlow);
    el('stop',{offset:'40%','stop-color':'#f17859','stop-opacity':.20},deepGlow);
    el('stop',{offset:'76%','stop-color':'#ed503c','stop-opacity':.55},deepGlow);
    el('stop',{offset:'100%','stop-color':'#f26335','stop-opacity':.82},deepGlow);
    // Der warme Horizont liegt hinter Gelände und Wasser; nur freie Schluchten
    // geben den Blick auf die Tiefe frei. Keine zusätzliche Kollisionsfläche.
    const abyss=el('linearGradient',{id:'abyssGlow',gradientUnits:'userSpaceOnUse',x1:0,y1:sy(viewYMin+1),x2:0,y2:sy(viewYMin)},defs);
    el('stop',{offset:'0%','stop-color':'#f5b17c','stop-opacity':0},abyss);
    el('stop',{offset:'38%','stop-color':'#ef9a7e','stop-opacity':.18},abyss);
    el('stop',{offset:'76%','stop-color':'#e78062','stop-opacity':.53},abyss);
    el('stop',{offset:'100%','stop-color':'#ef9863','stop-opacity':.76},abyss);
    for(const [id,color,alpha] of [['depthEmberDry','#ffd7a7',.32],['depthEmberWet','#ffc892',.24]]){
        const flame=el('linearGradient',{id,gradientUnits:'userSpaceOnUse',x1:0,y1:H-34,x2:0,y2:H},defs);
        el('stop',{offset:'0%','stop-color':color,'stop-opacity':0},flame);
        el('stop',{offset:'34%','stop-color':color,'stop-opacity':alpha*.24},flame);
        el('stop',{offset:'72%','stop-color':color,'stop-opacity':alpha*.72},flame);
        const stop=el('stop',{offset:'100%','stop-color':color,'stop-opacity':alpha},flame);
        el('animate',{attributeName:'stop-opacity',values:`${alpha};${alpha*.82};${alpha*.96};${alpha}`,dur:'4.6s',repeatCount:'indefinite'},stop);
    }
    const emberBlur=el('filter',{id:'depthEmberBlur',x:'-10%',y:'-22%',width:'120%',height:'144%'},defs);
    el('feGaussianBlur',{stdDeviation:'2.2'},emberBlur);
    const emberGlow=el('filter',{id:'depthEmberGlow',x:'-12%',y:'-28%',width:'124%',height:'160%'},defs);
    el('feGaussianBlur',{stdDeviation:'5.5',result:'blur'},emberGlow);
    el('feColorMatrix',{in:'blur',type:'matrix',values:'1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 .42 0'},emberGlow);
    const sky = el('linearGradient', { id: 'sky', gradientUnits:'userSpaceOnUse', x1: 0, y1: 0, x2: 0, y2: cameraHeight }, defs);
    el('stop', { offset: '0%', 'stop-color': '#8ed8ff' }, sky);
    el('stop', { offset: '100%', 'stop-color': '#e6f7ff' }, sky);
    const grass = el('linearGradient', { id: 'grass', x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
    el('stop', { offset: '0%', 'stop-color': '#58c45b' }, grass);
    el('stop', { offset: '100%', 'stop-color': '#2e8b3c' }, grass);
    const pipeBody = el('linearGradient', { id: 'pipeBody', x1: 0, y1: 0, x2: 1, y2: 0 }, defs);
    el('stop', { offset: '0%', 'stop-color': '#15803d' }, pipeBody);
    el('stop', { offset: '45%', 'stop-color': '#4ade80' }, pipeBody);
    el('stop', { offset: '100%', 'stop-color': '#166534' }, pipeBody);
    const flagPoleMetal = el('linearGradient', { id: 'flagPoleMetal', x1: 0, y1: 0, x2: 1, y2: 0 }, defs);
    el('stop', { offset: '0%', 'stop-color': '#626c76' }, flagPoleMetal);
    el('stop', { offset: '28%', 'stop-color': '#d9e0e5' }, flagPoleMetal);
    el('stop', { offset: '52%', 'stop-color': '#9aa5af' }, flagPoleMetal);
    el('stop', { offset: '74%', 'stop-color': '#eef2f5' }, flagPoleMetal);
    el('stop', { offset: '100%', 'stop-color': '#58626c' }, flagPoleMetal);
    staticSceneLayer = el('g', { 'data-scene-layer': 'background' }, svg);
    graphSceneLayer = el('g', { 'data-scene-layer': 'graphs' }, svg);
    graphSceneKey=null;
    graphNameStates=[];
    dynamicSceneLayer = el('g', { 'data-scene-layer': 'objects' }, svg);
    renderParent = staticSceneLayer;
    return defs;
}
// Ruhige, unregelmäßige Wärmeflammen: weich auslaufend, innerhalb der
// letzten Tiefeneinheit. SVG-Animation bleibt unabhängig von der Lauf-RAF.
function drawDepthEmbers(parent,left,right,wet=false){
    const count=Math.max(4,Math.ceil((right-left)/7.5));
    const frames=Array.from({length:25},(_,k)=>{
        const phase=2*Math.PI*k/24;
        const points=Array.from({length:count+1},(_,j)=>{
            const x=left+(right-left)*j/count;
            const wave=.5+.5*Math.sin(x*.12+phase+.55*Math.sin(x*.052-phase));
            const height=6+13*Math.pow(wave,1.9)+2.3*Math.sin(x*.058-2*phase);
            return [x,H-height];
        });
        let d=`M${left} ${H} L${points[0][0]} ${points[0][1]}`;
        for(let j=1;j<points.length;j++){
            const [x,y]=points[j],[px,py]=points[j-1],mid=(x+px)/2;
            d+=` C${mid.toFixed(2)} ${py.toFixed(2)} ${mid.toFixed(2)} ${y.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)}`;
        }
        return d+` L${right} ${H} Z`;
    });
    const glow=el('path',{d:frames[0],fill:`url(#depthEmber${wet?'Wet':'Dry'})`,'fill-opacity':wet?.38:.42,filter:'url(#depthEmberGlow)','data-depth-embers-glow':wet?'water':'dry','pointer-events':'none'},parent);
    const node=el('path',{d:frames[0],fill:`url(#depthEmber${wet?'Wet':'Dry'})`,'fill-opacity':wet?.72:.76,filter:'url(#depthEmberBlur)','data-depth-embers':wet?'water':'dry','pointer-events':'none'},parent);
    el('animate',{attributeName:'d',values:frames.join(';'),dur:wet?'6.1s':'4.9s',repeatCount:'indefinite'},glow);
    el('animate',{attributeName:'d',values:frames.join(';'),dur:wet?'6.1s':'4.9s',repeatCount:'indefinite'},node);
    el('animate',{attributeName:'opacity',values:wet?'0.75;0.62;0.82;0.75':'0.78;0.68;0.85;0.78',dur:wet?'5.2s':'4.4s',repeatCount:'indefinite'},node);
    el('animate',{attributeName:'opacity',values:wet?'0.44;0.36;0.48;0.44':'0.34;0.28;0.38;0.34',dur:wet?'5.7s':'4.9s',repeatCount:'indefinite'},glow);
}
// Unabhängiger, fortlaufender Feuerwerkstakt. Nur ein Timer und begrenzte
// Lebensdauer pro Rakete; kein Wiederholen einer vorgefertigten Sequenz.
let fireworksLayer=null,fireworksTimer=0,fireworksLevel=null,fireworksSerial=0;
let storkFlight=null,storkReturned=false,storkIdleLayer=null,storkReturn=null,storkReturnRaf=0;
let butterflyLayer=null,butterflyKey=null,starCoordLayer=null,starCoordTimers=new Map();starCoordinatesReady=true;
let easterEggActivated=false,easterEggAt=0;
let eggBonusRevealed=0,eggBonusAwardedThisRun=false;
const eggRocketTimers=new Set();
function clearEggRockets(){for(const timer of eggRocketTimers){clearTimeout(timer);fireworkAudioTimers.delete(timer);}eggRocketTimers.clear();fireworksLayer?.querySelectorAll('[data-egg-rocket]').forEach(n=>n.remove());}
let lastFireworkX=null,lastFireworkColor=null;
const fireworkAudioTimers=new Set();
function clearFinalFireworks(){
    clearEggRockets();
    if(fireworksTimer)clearTimeout(fireworksTimer);
    for(const timer of fireworkAudioTimers)clearTimeout(timer);fireworkAudioTimers.clear();
    fireworksTimer=0;fireworksLevel=null;lastFireworkX=null;lastFireworkColor=null;
    fireworksLayer?.replaceChildren();
}
function launchFinalFireworks(){
    if(!fireworksLayer||!fireworksLayer.isConnected)return;
    if(fireworksLevel===level)return;
    clearFinalFireworks();fireworksLevel=level;
    emitFinalRocket();
}
// Goldener Stern im Explosionszentrum: fünf echte, auseinanderfliegende Fragmente.
// Die Animation ist rein dekorativ; keine zusätzlichen Pflichtsterne im Level.
function drawEggBonusBurst(group,x,y,burst,showReward){
    const center=el('g',{transform:`translate(${x} ${y})`,'data-egg-bonus-star':'1','pointer-events':'none'},group);
    const r=19,inner=8.5,vertices=Array.from({length:10},(_,i)=>{const a=-Math.PI/2+i*Math.PI/5,rad=i%2?inner:r;return [Math.cos(a)*rad,Math.sin(a)*rad];});
    const points=arr=>arr.map(p=>p.join(',')).join(' ');
    const whole=el('g',{opacity:0},center);
    el('polygon',{points:points(vertices),fill:'#ffe16a',stroke:'#b57b12','stroke-width':1.7,'stroke-linejoin':'round'},whole);
    el('animate',{attributeName:'opacity',values:'0;1;1;0',keyTimes:'0;.28;.98;1',begin:`${burst-.23}s`,dur:'.23s',fill:'freeze'},whole);
    el('animateTransform',{attributeName:'transform',type:'scale',values:'.45;1.12;1',keyTimes:'0;.65;1',begin:`${burst-.23}s`,dur:'.23s',fill:'freeze'},whole);
    for(let k=0;k<5;k++){
        const tip=vertices[k*2],prev=vertices[(k*2+9)%10],next=vertices[(k*2+1)%10],angle=-Math.PI/2+k*2*Math.PI/5;
        const fragment=el('g',{opacity:0,'data-egg-star-fragment':k},center);
        const shard=el('polygon',{points:points([[0,0],prev,tip,next]),fill:k%2?'#ffcd45':'#ffe77c',stroke:'#b57b12','stroke-width':1.1,'stroke-linejoin':'round'},fragment);
        const dx=Math.cos(angle)*(40+Math.random()*12),dy=Math.sin(angle)*(38+Math.random()*10),rot=(Math.random()>.5?1:-1)*(65+Math.random()*100);
        el('animateTransform',{attributeName:'transform',type:'translate',values:`0 0;${dx*.72} ${dy*.72};${dx} ${dy+21}`,keyTimes:'0;.45;1',calcMode:'spline',keySplines:'.18 .55 .45 1;.3 0 .75 1',begin:`${burst}s`,dur:'.85s',fill:'freeze'},fragment);
        el('animateTransform',{attributeName:'transform',type:'rotate',values:`0;${rot}`,begin:`${burst}s`,dur:'.85s',fill:'freeze'},shard);
        el('animate',{attributeName:'opacity',values:'1;1;0',keyTimes:'0;.35;1',begin:`${burst}s`,dur:'.85s',fill:'freeze'},fragment);
    }
    if(showReward){
        const label=el('g',{opacity:0,'data-egg-bonus-label':'1'},center);
        addText({x:0,y:-25,'text-anchor':'middle','font-size':23,'font-weight':800,fill:'#a46a04',stroke:'#fff8df','stroke-width':4,'paint-order':'stroke'},'+1 ★',label);
        el('animateTransform',{attributeName:'transform',type:'translate',values:'0 0;0 -30',begin:`${burst+.13}s`,dur:'1.1s',fill:'freeze'},label);
        el('animate',{attributeName:'opacity',values:'0;1;1;0',keyTimes:'0;.18;.7;1',begin:`${burst+.13}s`,dur:'1.1s',fill:'freeze'},label);
    }
}
function emitFinalRocket(single=false,delay=0){
    if(!single)fireworksTimer=0;
    if(!fireworksLayer?.isConnected||(!single&&fireworksLevel!==level)){if(!single)clearFinalFireworks();return;}
    const rocketLayer=fireworksLayer;
    const now=svg.getCurrentTime()+delay,rand=Math.random;
    const colors=['#efab32','#ee6497','#39b9c6','#ae7ce9','#f2c659','#52c98b'];
    let x=110+rand()*780;
    for(let j=0;j<12&&lastFireworkX!==null&&Math.abs(x-lastFireworkX)<105;j++)x=110+rand()*780;
    lastFireworkX=x;
    const colorOptions=colors.filter(c=>c!==lastFireworkColor),color=colorOptions[Math.floor(rand()*colorOptions.length)];lastFireworkColor=color;
    const y=single?90+rand()*75:70+rand()*175,flight=.8+rand()*.35,burst=now+flight,i=fireworksSerial++;
    const currentLevel=level;
    const group=el('g',{'data-firework-batch':i,'data-firework-expires':burst+1.65,...(single?{'data-egg-rocket':'1'}:{})},fireworksLayer);
    // SMIL-Burst und Zeitgeber teilen eine einmalige Audioauslösung.
    let burstPlayed=false;
    const playBurst=()=>{
        if(burstPlayed||level!==currentLevel||!group.isConnected||(!single&&fireworksLevel!==currentLevel))return;
        burstPlayed=true;
        if(single&&eggLevel(currentLevel)&&easterEggActivated){
            eggBonusRevealed=Math.min(EGG_BONUS_TOTAL,eggBonusRevealed+1);
            updateCoinCount();
            if(running&&!deathLocked)status.textContent=bonusClaimed(currentLevel)?'Den Bonus hast du bereits erhalten.':'Bonussterne entdeckt! Du erhältst sie, wenn du das Level erfolgreich abschließt.';
        }
        if(audioReady())playSound('firework');
        else if(soundUnlocked&&audioContext?.state==='suspended'&&!document.hidden){audioContext.resume().then(()=>{if(level===currentLevel&&group.isConnected)playSound('firework');}).catch(()=>{});}
    };
    const audioTimer=setTimeout(()=>{fireworkAudioTimers.delete(audioTimer);eggRocketTimers.delete(audioTimer);playBurst();},(flight+delay)*1000);fireworkAudioTimers.add(audioTimer);if(single)eggRocketTimers.add(audioTimer);
    const rocket=el('g',{opacity:0,'data-firework-rocket':i},group);
    el('path',{d:'M0 0 L0 18',stroke:'#fff0b0','stroke-width':2.8,'stroke-linecap':'round',opacity:.8},rocket);
    el('circle',{r:3,fill:'#fff8d3'},rocket);
    const startX=x+(rand()-.5)*65;
    el('animateTransform',{attributeName:'transform',type:'translate',values:`${startX} ${sy(0)+90};${x} ${y}`,begin:`${now}s`,dur:`${flight}s`,fill:'freeze'},rocket);
    el('animate',{attributeName:'opacity',values:'0;1;1;0',keyTimes:'0;.1;.9;1',begin:`${now}s`,dur:`${flight}s`},rocket);
    const count=28+Math.floor(rand()*5),size=1.18+rand()*.12,rotation=rand()*Math.PI*2;
    for(let j=0;j<count;j++){
        const angle=rotation+2*Math.PI*j/count+rand()*.15,r=(27+rand()*43)*size,dx=Math.cos(angle)*r,dy=Math.sin(angle)*r;
        const spark=el('circle',{cx:x,cy:y,r:2+rand()*1.4,fill:j%5===0?'#fff9e2':color,opacity:0,'data-firework-spark':i},group);
        el('animateTransform',{attributeName:'transform',type:'translate',values:`0 0;${dx*.7} ${dy*.7};${dx} ${dy+15}`,begin:`${burst}s`,dur:'1.5s',fill:'freeze'},spark);
        const burstAnimation=el('animate',{attributeName:'opacity',values:'0;1;.85;0',keyTimes:'0;.08;.4;1',begin:`${burst}s`,dur:'1.5s'},spark);
        if(j===0)burstAnimation.addEventListener('beginEvent',playBurst,{once:true});
    }
    if(single&&eggLevel(currentLevel))drawEggBonusBurst(group,x,y,burst,!bonusClaimed(currentLevel));
    for(const node of [...fireworksLayer.children])if(+node.dataset.fireworkExpires<svg.getCurrentTime())node.remove();
    if(!single)fireworksTimer=setTimeout(emitFinalRocket,460+rand()*490);
    else setTimeout(()=>group.remove(),(delay+flight+1.7)*1000);
}
function drawSkyAndGrid(defs){
    el('rect', { x: 0, y: 0, width: W, height: H, fill: 'url(#sky)' });
    renderParent = staticSceneLayer;
    drawPixelClouds(level===0?"sandbox":`level-${level}`, defs);
    fireworksLayer=el('g',{'data-final-fireworks':'1','pointer-events':'none'},staticSceneLayer);
    if(fireworksLevel===level&&!fireworksTimer)emitFinalRocket();
    drawDecorativeMountains(level===0?"sandbox":`level-${level}`, defs);
    el('rect',{x:0,y:sy(viewYMin+1),width:W,height:UNIT,fill:'url(#abyssGlow)','data-abyss-glow':'1','pointer-events':'none'});
    drawDepthEmbers(staticSceneLayer,0,W);
    // Ein neutrales, gut lesbares 1×1-Raster reicht bis zu allen sichtbaren Rändern.
    // Anders als in der vorigen Version werden die Rasterfelder selbst nicht abwechselnd eingefärbt.
    // Numerische Beschriftungen weiter unten bleiben absichtlich auf dem bisherigen Wertebereich.
    for (let x = viewXMin; x <= viewXMax; x++) {
        el('line', { x1: sx(x), y1: sy(viewYMin), x2: sx(x), y2: sy(viewYMax), stroke: '#a9c3d5', 'pointer-events':'none' });
    }
    for (let y = viewYMin; y <= viewYMax; y++) {
        el('line', { x1: sx(viewXMin), y1: sy(y), x2: sx(viewXMax), y2: sy(y), stroke: '#a9c3d5', 'pointer-events':'none' });
    }
}
function drawWaterBasin(defs,basin,parent){
    // Jedes Becken besitzt eigene SVG-Elemente und eine eigene Clip-Geometrie.
    // Unveränderte Becken behalten ihre Animationen und Fischzustände.
    const left=sx(basin.from), right=sx(basin.to), surface=sy(basin.surface);
    const id=`waterclip-${waterClipSerial++}`;
    const cp=el('clipPath',{id},defs);
    for(const c of basin.cells){
        const top=sy(c.hi)-(Math.abs(c.hi-basin.surface)<WATER_EPS?2:0);
        el('polygon',{points:`${sx(c.l)},${top} ${sx(c.r)},${top} ${sx(c.r)},${sy(c.loR)} ${sx(c.l)},${sy(c.loL)}`},cp);
    }
    const g=el('g',{'clip-path':`url(#${id})`,'data-terrain':'water','data-water-level':basin.surface,'pointer-events':'none'},parent);
    drawAnimatedWaterPath(g,waterWaveFrames(left,right,surface,true),{fill:'url(#basinWater)','data-water-fill':'1'});
    // Nur Becken mit Verbindung bis zur unteren Weltgrenze: dieselbe animierte
    // Wasserform, derselbe Clip, transparenter Verlauf von -7 bis -8.
    if(basin.cells.some(c=>Math.min(c.loL,c.loR)<=viewYMin+WATER_EPS)){
        drawAnimatedWaterPath(g,waterWaveFrames(left,right,surface,true),{fill:'url(#deepWaterGlow)','data-deep-water-glow':'1'});
        drawDepthEmbers(g,left,right,true);
    }
    for(let y=Math.ceil(viewYMin);y<basin.surface;y++)el('line',{x1:left,y1:sy(y),x2:right,y2:sy(y),stroke:'#306b91','stroke-width':.8,opacity:.4},g);
    for(let x=Math.ceil(basin.from);x<basin.to;x++)el('line',{x1:sx(x),y1:surface,x2:sx(x),y2:H,stroke:'#306b91','stroke-width':.8,opacity:.4},g);
    // Reproduzierbare zweidimensionale Streuung im freien Wasser, nicht im Erdreich.
    const rand=makeSeededRandom(hashStringSeed(`bubbles:${level}:${basin.from}:${basin.to}:${basin.surface}`));
    const area=waterBasinArea(basin)*UNIT*UNIT;
    const count=Math.min(45,Math.max(1,Math.round(area/1700)));
    drawBasinFish(g,basin);
    const bubbles=[];
    for(let tries=0;tries<count*40 && bubbles.length<count;tries++){
        const r=1.7+rand()*2.7, xx=left+6+rand()*Math.max(0,right-left-12);
        if(xx+r>=right || xx-r<=left)continue;
        const bottom=Math.min(H,sy(terrainFloor(viewXMin+xx/UNIT)));
        if(bottom-surface<22)continue;
        const yy=surface+9+r+rand()*(bottom-surface-15-2*r);
        if(!waterRectangleFits(basin,xx-r-3,xx+r+3,yy-r-6,yy+r+3))continue;
        if(bubbles.some(q=>Math.hypot(q.x-xx,q.y-yy)<q.r+r+9))continue;
        bubbles.push({x:xx,y:yy,r});
        const bubble=el('circle',{cx:xx,cy:yy,r,fill:'none',stroke:'#e7f9ff','stroke-width':1.2,opacity:.42+rand()*.3,'data-water-bubble':'1'},g);
        el('animateTransform',{attributeName:'transform',type:'translate',values:'0 0;2 -3;0 -5;-2 -2;0 0',dur:`${3+rand()*3}s`,repeatCount:'indefinite'},bubble);
    }
    drawAnimatedWaterPath(g,waterWaveFrames(left,right,surface),{fill:'none',stroke:'#e5f8ff','stroke-width':2,'stroke-linecap':'round','data-water-crest':'1'});
    return {group:g,clip:cp,basin};
}
// Reine Formsignatur ohne Saatpunkte, interne Zellindizes oder Objektidentitäten.
// Benachbarte gleichartige Trapeze werden zusammengefasst, damit eine rein
// rechnerische Unterteilung keine laufende Animation neu startet.
function waterRenderKey(basin){
    const round=v=>Math.round(v*1e8)/1e8;
    const cells=basin.cells.map(c=>({l:round(c.l),r:round(c.r),loL:round(c.loL),loR:round(c.loR),hi:round(c.hi)}));
    cells.sort((a,b)=>a.hi-b.hi||a.l-b.l||a.loL-b.loL||a.r-b.r||a.loR-b.loR);
    const merged=[];
    for(const c of cells){
        const last=merged.at(-1);
        if(last&&last.hi===c.hi&&last.r===c.l&&last.loR===c.loL&&
            Math.abs((last.loR-last.loL)/(last.r-last.l)-(c.loR-c.loL)/(c.r-c.l))<1e-6){
            last.r=c.r;last.loR=c.loR;
        }else merged.push({...c});
    }
    return JSON.stringify([round(basin.surface),merged]);
}
function syncWaterLayer(defs,basins){
    const desired=basins.map(basin=>({basin,key:waterRenderKey(basin)}));
    const keys=new Set(desired.map(v=>v.key));
    for(const [key,record] of renderedWaterBasins){
        if(keys.has(key))continue;
        waterFish=waterFish.filter(f=>f.basin!==record.basin);
        record.group.remove();record.clip.remove();renderedWaterBasins.delete(key);
    }
    for(let i=0;i<desired.length;i++){
        const {basin,key}=desired[i];
        if(renderedWaterBasins.has(key))continue;
        const record=drawWaterBasin(defs,basin,waterSceneLayer);
        // Unveränderte Knoten niemals aus dem DOM lösen oder verschieben.
        const following=desired.slice(i+1).map(v=>renderedWaterBasins.get(v.key)).find(Boolean);
        if(following)waterSceneLayer.insertBefore(record.group,following.group);
        renderedWaterBasins.set(key,record);
    }
    if(!waterFish.length&&waterFishRaf){cancelAnimationFrame(waterFishRaf);waterFishRaf=0;waterFishLast=0;}
}
function createTerrainMaterialModel(terrainWater,surfaceObstacles){
    const eps=1e-7;
    // Deterministische Zufallsfarben nach V5, keine zyklische Farbfolge.
    const tileColor=(palette,i,y,row,col,salt=0)=>{
        let h=Math.imul(i+0x9e37,0x45d9f3b)^Math.imul(y+0x85eb,0x27d4eb2d)^Math.imul(level+1,0x165667b1)^Math.imul(row+1,0x9e3779b1)^Math.imul(col+1,0x85ebca77)^salt;
        h^=h>>>16; h=Math.imul(h,0x7feb352d); h^=h>>>15;
        h=Math.imul(h,0x846ca68b); h^=h>>>16; return palette[(h>>>0)%palette.length];
    };
    // Bei waagerechter Oberflaeche hat Luftkontakt Vorrang. Bei Rampen
    // gilt pro Teilblock die 50-Prozent-Regel. Genau 50 Prozent bleiben Gras.
    const submergedTop=(x0,x1,h0,h1)=>{
        const mid=(x0+x1)/2, midHeight=(h0+h1)/2;
        return groundSurfaceWet(mid,midHeight,terrainWater,surfaceObstacles);
    };
    // Direkte und durch einen nassen Einzelblock verdeckte Wandkontakte.
    // Die Intervalle werden an allen Wasser- und Objektkanten zerlegt, damit
    // auch ein nur teilweise überfluteter Teilblock korrekt bewertet wird.
    const computeWallContact=(i,side,bottom,top,edgeHeight)=>{
        const edge=i+(side===1?1:0);
        if(edge<=viewXMin||edge>=viewXMax)return {wet:0,air:0};
        const neighbor=terrainColumn(i+side)[side===1?0:1];
        const probe=edge+side*eps*10;
        const lo=Math.max(bottom,neighbor),hi=Math.min(top,edgeHeight);
        if(hi<=lo+eps)return {wet:0,air:0};
        const local=surfaceObstacles.filter(r=>probe>=r.l-WATER_EPS&&probe<=r.r+WATER_EPS&&r.hi>lo&&r.lo<hi);
        const samples=[lo,hi];
        const add=h=>{if(h>lo+eps&&h<hi-eps)samples.push(h);};
        const addWater=x=>terrainWater.forEach(q=>waterIntervalsAt(q,x).forEach(([a,b])=>{add(a);add(b);}));
        addWater(probe);
        for(const r of local){add(r.lo);add(r.hi);addWater(r.l-1e-6);addWater(r.r+1e-6);}
        samples.sort((a,b)=>a-b);
        let wet=0,air=0;
        for(let k=1;k<samples.length;k++){
            const len=samples[k]-samples[k-1];if(len<=eps)continue;
            const y=(samples[k]+samples[k-1])/2;
            if(waterAtPoint(terrainWater,probe,y)||coveredWetAt(probe,y,terrainWater,surfaceObstacles))wet+=len;
            else air+=len;
        }
        return {wet,air};
    };
    const wallContactCache=new Map();
    const wallContact=(i,side,bottom,top,edgeHeight)=>{
        const key=`${i}:${side}:${bottom}:${top}:${edgeHeight}`;
        if(!wallContactCache.has(key))wallContactCache.set(key,computeWallContact(i,side,bottom,top,edgeHeight));
        return wallContactCache.get(key);
    };
    const wetWall=(i,side,bottom,top,edgeHeight)=>wallContact(i,side,bottom,top,edgeHeight).wet>eps;
    const airWall=(i,side,bottom,top,edgeHeight)=>wallContact(i,side,bottom,top,edgeHeight).air>(top-bottom)/2+eps;
    // Echte rechtwinklige Unterwasserecken ergänzen. Die schräge Oberflächenlage
    // besteht aus Parallelogrammen, nicht aus gestuften quadratischen Zellen.
    // Deshalb darf sie nicht als Folge von Sand-Nachbarn im Drittelraster dienen.
    const cornerSand=new Set(), cornerGrass=new Set();
    const splitCornerFill=new Map();
    const cellKey=(gx,gy)=>`${gx}:${gy}`;
    for(let i=viewXMin;i<viewXMax;i++){
        const [a,b]=terrainColumn(i);
        for(const side of [-1,1]){
            const j=i+side;
            if(j<viewXMin||j>=viewXMax)continue;
            const [na,nb]=terrainColumn(j);
            // Die niedrigere Nachbaroberfläche kann flach oder schräg sein.
            // Die Ecke liegt unmittelbar unter ihrer Kante, nicht unter ihrer Mitte.
            const h=side===1?na:nb, edgeHeight=side===1?b:a;
            if(h<=viewYMin)continue;
            if(edgeHeight<h+1/3-eps)continue;
            const wet=wetWall(i,side,h,h+1/3,edgeHeight);
            const air=airWall(i,side,h,h+1/3,edgeHeight);
            if(!wet&&!air)continue;
            const nx0=side===1?j:j+2/3;
            const nu=side===1?0:2/3, nv=nu+1/3;
            const wetTop=submergedTop(nx0,nx0+1/3,na+(nb-na)*nu,na+(nb-na)*nv);
            // Der Block am Fuß der Wand darf die Sand-Innenecke nicht
            // unterbrechen, auch wenn seine trockene Bodenhälfte Gras bleibt.
            const cornerCoveredWet=wet&&coveredWetAt(i+(side===1?1:0)+side*1e-6,h+1e-6,terrainWater,surfaceObstacles);
            const sandCorner=wet&&(wetTop||cornerCoveredWet);
            if(!sandCorner&&!(air&&!wetTop))continue;
            const col=side===1?2:0;
            const h0=a+(b-a)*col/3,h1=a+(b-a)*(col+1)/3;
            // Der Eckblock muss vollständig unterhalb des Oberflächenstreifens liegen.
            if(Math.min(h0,h1)-1/3<h-eps)continue;
            const key=cellKey(3*i+col,Math.round(3*h)-1);
            // Bei einer Rampe, deren HOHE Seite an die Wand stößt, reicht
            // der Oberflächenstreifen diagonal in die Eckzelle des Nachbarn.
            // Der Wandkontakt wird oberhalb h ermittelt; darunter liegt Erde.
            const rampHighAtWall=na!==nb && h===Math.max(na,nb);
            if(rampHighAtWall){
                splitCornerFill.set(key,{material:sandCorner?'sand':'grass',orient:side===-1?'ul':'ur'});
            }else{
                (sandCorner?cornerSand:cornerGrass).add(key);
            }
        }
    }
    // Am freien Rampenfuß bleibt der Oberflächenstreifen diagonal geteilt,
    // unabhängig davon, ob die angrenzende Spalte flach oder schräg ist.
    // Nur der Sonderfall eines benetzten, aufliegenden Hindernisses an einer
    // stetigen Rampe-Flachboden-Naht ergänzt die verdeckte Innenecke.
    for(let i=viewXMin;i<viewXMax;i++){
        const [a,b]=terrainColumn(i);
        if(a===b)continue;
        const side=a>b?1:-1,j=i+side;
        if(j<viewXMin||j>=viewXMax)continue;
        const h=Math.min(a,b), [na,nb]=terrainColumn(j);
        if(na!==h||nb!==h||h<=viewYMin)continue;
        const edge=i+(side===1?1:0),col=side===1?2:0;
        const rampWet=submergedTop(i+col/3,i+(col+1)/3,a+(b-a)*col/3,a+(b-a)*(col+1)/3);
        const covered=coveredWetAt(edge+side*MATERIAL_PROBE,h+MATERIAL_PROBE,terrainWater,surfaceObstacles);
        if(rampWet&&covered)cornerSand.add(cellKey(i*3+col,Math.round(3*h)-1));
    }
    // Material des quadratischen Grundrasters, vor dem Oberflächenstreifen.
    const baseTileMaterial=(i,col,gy)=>{
        const [a,b]=terrainColumn(i), lo=gy/3, hi=(gy+1)/3, key=cellKey(3*i+col,gy);
        if(splitCornerFill.has(key))return 'soil';
        const grass=cornerGrass.has(key)||(col===0&&airWall(i,-1,lo,hi,a))||(col===2&&airWall(i,1,lo,hi,b));
        const sand=cornerSand.has(key)||(col===0&&wetWall(i,-1,lo,hi,a))||(col===2&&wetWall(i,1,lo,hi,b));
        return cornerSand.has(key)?'sand':grass?'grass':sand?'sand':'soil';
    };
    return {tileColor,submergedTop,wetWall,baseTileMaterial,cellKey,cornerSand,cornerGrass,splitCornerFill};
}
// Eigenes, deterministisches Pixelmuster, abgestimmt auf das Drittelraster.
function drawObsidianBottom(g,i,left,tileColor){
    const y=viewYMin,top=sy(y+1),sub=UNIT/3;
    const group=el('g',{'data-obsidian-layer':'1','pointer-events':'none'},g);
    const base=['#62505b','#695561','#705a65','#604d59','#755e69','#584852'];
    const chips=['#796370','#685361','#8a707c','#51434e','#6c5763','#5c4b57'];
    for(let row=0;row<3;row++)for(let col=0;col<3;col++){
        const x=left+col*sub, yy=top+row*sub;
        el('rect',{x,y:yy,width:sub,height:sub,fill:tileColor(base,i,y,row,col,73),stroke:'#493b44','stroke-width':.65,'data-earth-tile':`${y}:${row}:${col}`,'data-earth-material':'obsidian'},group);
        const r=makeSeededRandom(hashStringSeed(`obsidian:${i}:${row}:${col}`));
        const px=sub/5;
        for(let k=0;k<7;k++){
            const u=Math.floor(r()*5),v=Math.floor(r()*5),w=Math.min(5-u,1+Math.floor(r()*2));
            el('rect',{x:x+u*px,y:yy+v*px,width:w*px,height:px,fill:chips[Math.floor(r()*chips.length)],opacity:.82},group);
        }
        el('path',{d:`M${x+1} ${yy+sub-1} V${yy+1} H${x+sub-1}`,stroke:'#a08a91','stroke-width':.65,opacity:.5,fill:'none'},group);
    }
    el('rect',{x:left,y:top,width:UNIT,height:UNIT,fill:'none',stroke:'#493b44','stroke-width':1},group);
}
function drawTerrainLayer(defs,model){
    const soilColors=['#d6a06a','#e2b17b','#ca925e','#e9bd8e','#dca875'];
    const sandColors=['#f4dc83','#f8e6a0','#e9cb70','#fbe9ac','#efd17a'];
    const grassColors=['#64bf57','#55ae49','#72c563'];
    const {tileColor,submergedTop,wetWall,baseTileMaterial,cellKey,cornerSand,cornerGrass,splitCornerFill}=model;
    for(let i=viewXMin;i<viewXMax;i++){
        const [a,b]=terrainColumn(i); if(Math.max(a,b)<=viewYMin)continue;
        const left=sx(i),right=sx(i+1), topA=sy(a),topB=sy(b);
        const polygon=`${left},${topA} ${right},${topB} ${right},${H} ${left},${H}`;
        const id=`earthclip-${i-viewXMin}`,cp=el('clipPath',{id},defs);el('polygon',{points:polygon},cp);
        const g=el('g',{'clip-path':`url(#${id})`,'data-terrain-column':i,'pointer-events':'none'});
        el('polygon',{points:polygon,fill:'#d6a06a'},g);
        for(let y=viewYMin+1;y<Math.max(a,b);y++){
            const top=sy(y+1),sub=UNIT/3;
            for(let row=0;row<3;row++)for(let col=0;col<3;col++){
                const x=left+col*sub, yy=top+row*sub;
                const hi=y+1-row/3,lo=hi-1/3;
                const key=cellKey(i*3+col,3*y+2-row);
                const sideSand=(col===0&&wetWall(i,-1,lo,hi,a))||(col===2&&wetWall(i,1,lo,hi,b));
                const corner=cornerSand.has(key);
                const split=splitCornerFill.get(key);
                const material=baseTileMaterial(i,col,3*y+2-row);
                const grassy=material==='grass', sandy=material==='sand';
                const color=tileColor(grassy?grassColors:sandy?sandColors:soilColors,i,y,row,col);
                el('rect',{x,y:yy,width:sub,height:sub,fill:color,stroke:grassy?'#397d3b':sandy?'#ad9048':'#76513a','stroke-width':.55,...(grassy?{'data-wall-grass':'1'}:{}),'data-earth-tile':`${y}:${row}:${col}`,'data-earth-material':split?`${split.material}-split`:material,...(sandy&&sideSand?{'data-wall-sand':'1'}:{}),...(sandy&&corner?{'data-corner-sand':'1'}:{}),...(grassy&&cornerGrass.has(key)?{'data-corner-grass':'1'}:{})},g);
                if(split){
                    const splitSandy=split.material==='sand';
                    const splitColor=tileColor(splitSandy?sandColors:grassColors,i,y,row,col,0x18abc9);
                    const splitStroke=splitSandy?'#ad9048':'#397d3b';
                    const splitHighlight=splitSandy?'#fff4cc':'#a8df91';
                    const pts=split.orient==='ul' ? `${x},${yy} ${x+sub},${yy} ${x},${yy+sub}` : `${x},${yy} ${x+sub},${yy} ${x+sub},${yy+sub}`;
                    el('polygon',{points:pts,fill:splitColor,stroke:splitStroke,'stroke-width':.55,'data-split-corner':split.orient},g);
                    if(split.orient==='ul') el('line',{x1:x,y1:yy+sub,x2:x+sub,y2:yy,stroke:splitStroke,'stroke-width':.8,'data-split-diagonal':'1'},g);
                    else el('line',{x1:x,y1:yy,x2:x+sub,y2:yy+sub,stroke:splitStroke,'stroke-width':.8,'data-split-diagonal':'1'},g);
                    el('path',{d:`M${x+1.5} ${yy+1.5} h${sub-3} M${x+1.5} ${yy+1.5} v${sub-3}`,fill:'none',stroke:'#f1c99b','stroke-width':.5,opacity:.65},g);
                    el('path',{d:split.orient==='ul'?`M${x+1.5} ${yy+1.5} H${x+sub-3} M${x+1.5} ${yy+1.5} V${yy+sub-3}`:`M${x+1.5} ${yy+1.5} H${x+sub-3} M${x+sub-1.5} ${yy+1.5} V${yy+sub-3}`,fill:'none',stroke:splitHighlight,'stroke-width':.5,opacity:.55},g);
                }else{
                    el('path',{d:`M${x+1.5} ${yy+1.5} h${sub-3} M${x+1.5} ${yy+1.5} v${sub-3}`,fill:'none',stroke:grassy?'#a8df91':sandy?'#fff4cc':'#f1c99b','stroke-width':.5,opacity:.65},g);
                }
            }
            el('rect',{x:left,y:top,width:UNIT,height:UNIT,fill:'none',stroke:'#76513a','stroke-width':1},g);
        }
        // Jeder der drei Oberflächen-Teilblöcke erhält sein eigenes Material.
        const grassDepth=UNIT/3;
        for(let col=0;col<3;col++){
            const u=col/3,v=(col+1)/3;
            const x0=left+(right-left)*u,x1=left+(right-left)*v;
            const h0=a+(b-a)*u,h1=a+(b-a)*v;
            const t0=sy(h0),t1=sy(h1);
            const underWater=submergedTop(i+u,i+v,h0,h1);
            const sideSand=(col===0&&wetWall(i,-1,a-1/3,a,a))||(col===2&&wetWall(i,1,b-1/3,b,b));
            const sandy=underWater;
            const stroke=sandy?'#ad9048':'#397d3b', highlight=sandy?'#fff4cc':'#a8df91';
            const shade=tileColor(sandy?sandColors:grassColors,i,Math.max(a,b),0,col,0x18abc9);
            const material=sandy?'sand':'grass';
            const merged=a!==b && baseTileMaterial(i,col,Math.round(3*Math.min(h0,h1))-1)===material;
            const yy=Math.max(t0,t1);
            const topAttrs={fill:shade,stroke,'stroke-width':.8,'data-grass-tile':col,'data-top-material':material,...(underWater?{'data-underwater-top':'1'}:{}),...(sideSand&&sandy?{'data-wall-sand':'1'}:{})};
            if(merged){
                // Das obere Dreieck und die volle darunterliegende Rasterzelle
                // werden getrennt gezeichnet. Keine diagonale Linie im Quadrat.
                el('rect',{x:x0,y:yy,width:x1-x0,height:grassDepth,...topAttrs,'data-merged-surface':'1'},g);
                el('polygon',{points:`${x0},${t0} ${x1},${t1} ${x1},${yy} ${x0},${yy}`,...topAttrs,'data-ramp-surface-triangle':'1'},g);
            }else{
                el('polygon',{points:`${x0},${t0} ${x1},${t1} ${x1},${t1+grassDepth} ${x0},${t0+grassDepth}`,...topAttrs},g);
            }
            el('path',{d:`M${x0+1.5} ${t0+2+(t1-t0)*1.5/(x1-x0)} L${x1-1.5} ${t1+2-(t1-t0)*1.5/(x1-x0)}`,stroke:highlight,'stroke-width':.7,fill:'none',opacity:.75},g);
            // Waagerechte Rasterlinie kreuzt den schrägen Teilblock von Ecke zu Ecke.
            if(a!==b){
                const yy=Math.max(t0,t1);
                el('line',{x1:x0,y1:yy,x2:x1,y2:yy,stroke,'stroke-width':.85,'data-ramp-horizontal':'1','data-ramp-separator':'1'},g);
            }
            el('line',{x1:x0,y1:t0,x2:x1,y2:t1,stroke,'stroke-width':1.6},g);
        }
        // Das Erdclip schneidet auch Obsidian an Rampen und offenen Schluchten exakt ab.
        drawObsidianBottom(g,i,left,tileColor);
    }
}
function drawCoordinateAxes(){
    const groundY=sy(0);
    // Dicke Achsenlinie nur auf dem Boden bei y=0; in freier Luft/Wasser feine gestrichelte Orientierung.
    for(let i=viewXMin;i<viewXMax;i++){
        const [a,b]=terrainColumn(i),end=Math.min(sx(i+1),W-15);if(end<=sx(i))continue;
        const solid=a===0&&b===0;
        el('line',{x1:sx(i),y1:groundY,x2:end,y2:groundY,stroke:'#243447','stroke-width':solid?3:1.1,...(solid?{}:{'stroke-dasharray':'4 5',opacity:.7})});
    }
    el('line', { x1: sx(0), y1: sy(viewYMin), x2: sx(0), y2: sy(viewYMax) + 15, stroke: '#243447', 'stroke-width': 3 });
    // Pfeilspitzen markieren die positiven Richtungen der Koordinatenachsen.
    el('polygon', { points: `${sx(viewXMax) - 1},${groundY} ${sx(viewXMax) - 15},${groundY - 7} ${sx(viewXMax) - 15},${groundY + 7}`, fill: '#243447' });
    el('polygon', { points: `${sx(0)},${sy(viewYMax) + 1} ${sx(0) - 7},${sy(viewYMax) + 15} ${sx(0) + 7},${sy(viewYMax) + 15}`, fill: '#243447' });
    // x-Beschriftungen liegen direkt unterhalb der Achse im grünen Wiesenstreifen.
    for (let x = Math.ceil(xMin); x <= xMax; x++) {
        addText({ x: sx(x), y: groundY + 17, 'text-anchor': 'middle', 'font-size': 14, fill: '#173b20', 'font-weight': 'bold', stroke: '#e4f1c9', 'stroke-width': 2.4, 'paint-order': 'stroke' }, String(x));
    }
    // y-Zahlen stehen links der Achse. Die Achsenbuchstaben liegen jeweils eine halbe Einheit hinter der letzten Zahl.
    for (let y = Math.ceil(viewYMin)+1; y <= yMax; y++) {
        const labelStyle = { x: sx(0) - 10, y: Math.min(H-4,y===defaultViewYMin?sy(y)-4:sy(y)+5), 'text-anchor': 'end', 'font-size': 14, fill: '#243447', 'font-weight': 'bold' };
        // Negative y labels get the same light outline as the x labels, including future negative ticks.
        if (y < 0)
            Object.assign(labelStyle, { stroke: '#e4f1c9', 'stroke-width': 2.4, 'paint-order': 'stroke' });
        addText(labelStyle, String(y));
    }
    addText({ x: sx(viewXMax) - 7, y: groundY + 17, 'text-anchor': 'end', 'font-size': 18, 'font-weight': 'bold', fill: '#172033' }, 'x');
    addText({ x: sx(0) - 8, y: sy(viewYMax) + 19, 'text-anchor': 'end', 'font-size': 18, 'font-weight': 'bold', fill: '#172033' }, 'y');
    if ((level > 0 && LEVELS[level]) || (level===0 && sandboxEditing)) {
        const label = level===0 ? `Sandbox ${sandboxSlot}` : `Level ${level} · ${LEVELS[level].title}`;
        el('rect', { x: sx(0) + 16, y: 10, width: 28 + label.length * 8.4, height: 28, rx: 8, fill: '#ffffff', opacity: .88, stroke: '#93c5fd', 'stroke-width': 1.5 });
        addText({ x: sx(0) + 30, y: 29, 'font-size': 15, 'font-weight': 'bold', fill: '#1e3a8a' }, label);
    }
}
function buildStaticScene(sceneKey=sceneBackgroundKey()){
    const terrainWater=basinsForLevel();
    const worldKey=level===0?(sandboxEditing?'sandbox':'start'):`level-${level}`;
    let defs;
    if(sceneWorldKey!==worldKey||!waterSceneLayer?.isConnected){
        defs=initializeSceneLayers();
        drawSkyAndGrid(defs);
        waterSceneLayer=el('g',{'data-background-layer':'water'},staticSceneLayer);
        terrainSceneLayer=el('g',{'data-background-layer':'terrain'},staticSceneLayer);
        sceneWorldKey=worldKey;
    }else{
        defs=svg.querySelector('defs');
        terrainSceneLayer.replaceChildren();
        defs.querySelectorAll('[id^="earthclip-"]').forEach(node=>node.remove());
    }
    syncWaterLayer(defs,terrainWater);
    renderParent=terrainSceneLayer;
    drawTerrainLayer(defs,createTerrainMaterialModel(terrainWater,waterObstacleRects()));
    drawCoordinateAxes();
    staticSceneLevel=sceneKey;
    renderParent=dynamicSceneLayer;
}
// Brückendekoration wird unabhängig von der Spielphysik animiert. Die
// Graphenebene bleibt bei einem Wechsel Simulieren/Reset dieselbe; so kann
// ein laufender Übergang auch ohne Sprung umgekehrt werden.
function disposeGraphTransition(){
    if(graphTransition?.raf)cancelAnimationFrame(graphTransition.raf);
    graphTransition=null;
}

// Unveränderte Block- und Sternzeichnungen wiederverwenden. Schwache Referenzen
// geben die SVG-Knoten nach Levelwechsel/Undo frei. Pflanzen, Hebel und Figur
// behalten ihre zeitabhängige Darstellung; Despawn-Kopien bleiben unabhängig.
const worldSpriteCache=new WeakMap();
function drawCachedWorldSprite(obj,scale,kind){
    if(kind==='star'&&obj.hit)return;
    if(kind==='block'&&eggLevel()&&obj.id===eggBlockId()){drawBlock(obj,scale);return;}
    const selected=selectedSandboxObject?.type===kind&&String(selectedSandboxObject.id)===String(obj.id);
    const key=[kind,obj.x,obj.y,obj.id,obj.sandbox===true,!!selected,!!obj.dragInvalid,kind==='block'?obj.shadeOrder?.join(','):''].join('|');
    let cached=worldSpriteCache.get(obj);
    if(!cached||cached.key!==key){
        if(kind==='block')drawBlock(obj,1);else drawCoin(obj,1);
        cached={key,node:renderParent.lastElementChild,scale:1};
        worldSpriteCache.set(obj,cached);
    }else renderParent.appendChild(cached.node);
    if(cached.scale!==scale){cached.node.setAttribute('transform',scaleAround(scale,sx(obj.x),sy(obj.y)));cached.scale=scale;}
}
// Kleine, rein dekorative Schmetterlingsgruppen auf trockenen Grünflächen.
const BUTTERFLY_LEVELS=new Set([1,2,3,4,6,7,8,9,10]);
function ensureButterflies(){
 if(!BUTTERFLY_LEVELS.has(level)){butterflyLayer?.remove();butterflyLayer=null;butterflyKey=null;return;}
 if(butterflyLayer?.isConnected&&butterflyKey===level)return;
 butterflyLayer?.remove();butterflyKey=level;butterflyLayer=el('g',{'data-scene-layer':'butterflies','pointer-events':'none','aria-hidden':'true'},svg);svg.insertBefore(butterflyLayer,graphSceneLayer);
 const geo=birdGeometry(),sites=[];
 for(let x=-1.1;x<13.2;x+=.5){const y=terrainFloor(x);if(y<0||y>5.1||Math.abs(terrainFloor(x-.45)-y)>.6||Math.abs(terrainFloor(x+.45)-y)>.6||basinAt(x,y+.06))continue;
 const cy=y+.82;let good=birdVolumeClear(x-.72,x+.72,cy-.40,cy+.43,geo);for(let dx=-.7;dx<=.7;dx+=.2)if(basinAt(x+dx,cy-.36))good=false;if(good)sites.push({x,y:cy});}
 if(!sites.length)return;
 const site=sites[Math.floor(Math.random()*sites.length)],colors=['#f6bb44','#f6a1a7','#a7b6f3'];
 for(let i=0;i<4;i++){const x=sx(site.x),y=sy(site.y),rx=UNIT*(.42+.14*Math.random()),ry=UNIT*(.15+.09*Math.random()),phase=Math.random()*Math.PI*2;
 const g=el('g',{'data-butterfly':i},butterflyLayer),body=el('g',{transform:'scale(.78)'},g),wing=el('g',{},body),color=colors[i%colors.length];
 el('path',{d:'M0 0 C-3 -8 -9 -7 -7 -1 C-9 4 -3 5 0 1 C3 5 9 4 7 -1 C9 -7 3 -8 0 0Z',fill:color,stroke:'#866b59','stroke-width':.75},wing);el('path',{d:'M0 -3 V4',stroke:'#594b42','stroke-width':1.2,'stroke-linecap':'round'},body);
 el('animateTransform',{attributeName:'transform',type:'scale',values:'1 1;.28 1;1 1',dur:`${.23+Math.random()*.15}s`,repeatCount:'indefinite'},wing);
 const points=Array.from({length:12},(_,j)=>{const a=phase+j*Math.PI/6;return [x+rx*Math.cos(a),y+ry*Math.sin(2*a)+3*Math.sin(a)];});
 const d='M'+points[0].join(' ')+' '+points.map((a,j)=>{const prev=points[(j+11)%12],b=points[(j+1)%12],next=points[(j+2)%12];const c=a.map((v,k)=>v+(b[k]-prev[k])/6),e=b.map((v,k)=>v-(next[k]-a[k])/6);return 'C'+c.join(' ')+' '+e.join(' ')+' '+b.join(' ');}).join(' ')+'Z';
 el('animateMotion',{path:d,dur:`${5.5+Math.random()*4}s`,begin:`-${Math.random()*5}s`,repeatCount:'indefinite',calcMode:'paced'},g);
 }
}
function starAtPointer(event){const q=graphPointFromEvent(event),matrix=svg.getScreenCTM();const radius=event.pointerType==='touch'&&matrix?Math.max(.25,Math.min(.48,22/(UNIT*Math.hypot(matrix.a,matrix.b)))):.29;return coins.filter(c=>!c.hit&&Math.hypot(c.x-q.x,c.y-q.y)<=radius).sort((a,b)=>Math.hypot(a.x-q.x,a.y-q.y)-Math.hypot(b.x-q.x,b.y-q.y))[0]||null;}
function clearStarCoordinates(){for(const item of starCoordTimers.values())clearTimeout(item.timer);starCoordTimers.clear();starCoordLayer?.remove();starCoordLayer=null;}
function refreshStarCoordinates(){if(!starCoordTimers.size)return;if(!starCoordLayer?.isConnected)starCoordLayer=el('g',{'data-star-coordinates':'1','pointer-events':'none'},svg);for(const [star,item] of starCoordTimers){if(star.hit||!coins.includes(star)){clearTimeout(item.timer);item.node?.remove();starCoordTimers.delete(star);}else{if(!item.node.isConnected)starCoordLayer.append(item.node);item.node.setAttribute('transform',`translate(${sx(star.x)} ${sy(star.y)})`);positionStarCoordinate(star,item);}}}
function starCoordinateText(v){if(level===0){const rounded=Math.round(v*100)/100;return (rounded===0?0:rounded).toLocaleString('de-DE',{useGrouping:false,maximumFractionDigits:2});}if(Math.abs(v-Math.round(v*100)/100)<1e-8)return formatGermanNumber(Math.round(v*100)/100);for(let d=2;d<=12;d++){const n=Math.round(v*d);if(Math.abs(n/d-v)<1e-8)return rtext(rat(BigInt(n),BigInt(d)));}return formatGermanNumber(v);}
function positionStarCoordinate(star,item){if(item.inner)item.inner.setAttribute('transform',`translate(${clamp(sx(star.x),item.width/2+3,W-item.width/2-3)-sx(star.x)} ${sy(star.y)-cameraTop<50?52:-24})`);}
function holdStarCoordinates(star,item,wait=1960){
    clearTimeout(item.timer);
    item.timer=setTimeout(()=>{
        if(starCoordTimers.get(star)!==item)return;
        item.phase='out';item.animation?.cancel();
        item.animation=item.inner.animate([{opacity:1,translate:'0 0'},{opacity:0,translate:'0 -5px'}],{duration:504,fill:'both',easing:'ease-in'});
        item.timer=setTimeout(()=>{if(starCoordTimers.get(star)===item){item.node.remove();starCoordTimers.delete(star);}},504);
    },wait);
}
function showStarCoordinates(star){
    if(!star||star.hit||!coins.includes(star))return;
    const old=starCoordTimers.get(star);
    if(old){
        if(old.phase==='out'){
            const style=getComputedStyle(old.inner),opacity=Number(style.opacity),translate=style.translate==='none'?'0 0':style.translate;
            old.animation.cancel();old.phase='in';
            old.animation=old.inner.animate([{opacity,translate},{opacity:1,translate:'0 0'}],{duration:Math.max(90,336*(1-opacity)),fill:'both',easing:'ease-out'});
        }
        const remaining=old.phase==='in'?Math.max(0,Number(old.animation.effect.getTiming().duration)-(old.animation.currentTime||0)):0;
        holdStarCoordinates(star,old,1960+remaining);return;
    }
    if(!starCoordLayer?.isConnected)starCoordLayer=el('g',{'data-star-coordinates':'1','pointer-events':'none'},svg);
    const g=el('g',{transform:`translate(${sx(star.x)} ${sy(star.y)})`},starCoordLayer),text=`(${starCoordinateText(star.x)} | ${starCoordinateText(star.y)})`;
    const inner=el('g',{},g),rect=el('rect',{y:-22,height:26,rx:7,fill:'#fff8e4',stroke:'#ba8b29','stroke-width':1.4},inner),label=el('text',{x:0,y:-4,'text-anchor':'middle','font-size':15,'font-weight':700,fill:'#664b16'},inner);
    label.textContent=text;const width=Math.ceil((label.getComputedTextLength()||text.length*8.6)+12);rect.setAttribute('x',-width/2);rect.setAttribute('width',width);
    const item={node:g,inner,width,phase:'in',animation:inner.animate([{opacity:0,translate:'0 7px'},{opacity:1,translate:'0 0'}],{duration:336,fill:'both',easing:'ease-out'}),timer:0};
    starCoordTimers.set(star,item);positionStarCoordinate(star,item);holdStarCoordinates(star,item,2296);
}
// Storch: ein einmaliger Rückflug pro Versuch. Die Figur wird während des
// Transports nicht von der normalen Kollisions- oder Sammellogik bewegt.

function scene() {
    recordHintFailure();discardFailedStorkProgress();
    const sceneKey=sceneBackgroundKey();
    if (!dynamicSceneLayer || staticSceneLevel !== sceneKey)
        buildStaticScene(sceneKey);
    dynamicSceneLayer.replaceChildren();
    sceneUniqueId = 0;
    // Diese Masken und ClipPaths gehören zur dynamischen Pflanze bzw. Auswahl.
    // Statische Gradienten bleiben erhalten und werden nicht pro Frame neu erzeugt.
    const defs = svg.querySelector('defs');
    if (defs)
        defs.querySelectorAll('[id^="plant-mouth-mask-"], [id^="selected-"], [id^="obstacle-ground-"]').forEach(node => node.remove());
    renderParent = dynamicSceneLayer;
    if(BIRD_LEVELS.has(level)&&!birdFlock)initializeBirdFlock();
    ensureButterflies();
    drawGraphLayer();
    renderParent=dynamicSceneLayer;
    pipes.forEach((pipe, index) => drawPipe(pipe, objectPopScale('pipe', pipe, index)));
    const visibleBlocks=activeBlocks();
    visibleBlocks.forEach((block, index) => drawCachedWorldSprite(block, objectPopScale('block', block, pipes.length + index),'block'));
    blockDebris.forEach(drawBlockDebris);
    drawGoal(popScale(pipes.length + visibleBlocks.length));
    coins.forEach((c, index) => {if(!c.hit)drawCachedWorldSprite(c, objectPopScale('star', c, pipes.length + visibleBlocks.length + 1 + index),'star');});
    drawDespawnAnimations();
    drawStork();
    player();
    refreshStarCoordinates();
    if (pathVisible && !isHiddenPreviewMode()) { if (p) drawParameterMarker(p, '#dc2626'); if (p2) drawParameterMarker(p2, '#dc2626'); }
    // Die Auswahlkontur wird als oberste SVG-Ebene gezeichnet, auch wenn die Spielfigur davorsteht.
    drawSelectionOverlay();
    drawFloodedCactusPreview();
    updateMainControlState();
}

function obstacleFootHeight(pipe){return terrainRangeMinimum(pipe.x-pipe.w/2,pipe.x+pipe.w/2);}
function obstacleGroundProfile(pipe){
    const lo=pipe.x-pipe.w/2-.12,hi=pipe.x+pipe.w/2+.12,points=[];
    for(let i=Math.floor(lo);i<Math.ceil(hi);i++){
        const l=Math.max(i,lo),r=Math.min(i+1,hi);if(r-l<1e-8)continue;
        const [a,b]=terrainColumn(clamp(i,viewXMin,viewXMax-1));
        points.push([l,a+(b-a)*(l-i)],[r,a+(b-a)*(r-i)]);
    }
    const bottom=Math.min(...points.map(q=>q[1]));
    const id=`obstacle-ground-${sceneUniqueId++}`;
    const cp=el('clipPath',{id,clipPathUnits:'userSpaceOnUse'},svg.querySelector('defs'));
    el('polygon',{points:[[sx(lo),0],[sx(hi),0],...points.slice().reverse().map(q=>[sx(q[0]),sy(q[1])])].map(q=>q.join(',')).join(' ')},cp);
    return {id,footY:sy(bottom)+1};
}
function drawCactus(pipe, scale = 1) {
    // Kaktus. Kollisionsbereich: Rechteck der Breite pipe.w und Höhe pipe.height ab dem Boden.
    const cx = sx(pipe.x), groundY = sy(terrainFloor(pipe.x)), topY = sy(pipe.height);
    if(pipe.height<=terrainFloor(pipe.x)+.1)return;
    const fullW = sx(pipe.x + pipe.w / 2) - sx(pipe.x - pipe.w / 2);
    const bodyW = Math.max(14, fullW * .5);
    const r = bodyW / 2;
    const h = groundY - topY;
    const {id:groundClip,footY}=obstacleGroundProfile(pipe);
    const isSandboxObject = pipe.sandbox === true;
    const g = el('g', { transform: scaleAround(scale, cx, groundY), 'aria-label': 'Kaktus', 'data-cactus':'1','clip-path':`url(#${groundClip})`, ...(isSandboxObject ? { 'data-object-type': 'pipe', 'data-object-id': pipe.id, 'style': 'cursor:grab' } : {}) });
    const green = '#3f9b4a', dark = '#1f5f2a', light = '#8fd694';
    const armW = Math.max(7, bodyW * .55);
    const arm = (side, attachFrac, riseFrac) => {
        const ay = groundY - h * attachFrac;
        const outerX = cx + side * (fullW / 2 - armW / 2 - 1);
        const armTop = Math.max(topY + 8, ay - h * riseFrac);
        const d = `M${cx} ${ay} H${outerX} V${armTop}`;
        el('path', { d, fill: 'none', stroke: dark, 'stroke-width': armW + 3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, g);
        el('path', { d, fill: 'none', stroke: green, 'stroke-width': armW, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, g);
        el('path', { d: `M${outerX - side * armW * .18} ${ay - 3} V${armTop + 2}`, fill: 'none', stroke: light, 'stroke-width': 1.4, opacity: .8 }, g);
    };
    if (h > 45)
        arm(-1, .36, .24);
    if (h > 80)
        arm(1, .58, .2);
    const left = cx - r, right = cx + r;
    el('path', { d: `M${left} ${footY} V${topY + r} A${r} ${r} 0 0 1 ${right} ${topY + r} V${footY} Z`, fill: green, stroke: dark, 'stroke-width': 2.5, 'stroke-linejoin': 'round' }, g);
    [-.22, .22].forEach(offset => el('path', { d: `M${cx + bodyW * offset} ${topY + r * .9} V${footY - 1}`, fill: 'none', stroke: dark, 'stroke-width': 1.2, opacity: .35 }, g));
    el('path', { d: `M${cx - bodyW * .08} ${topY + r * .7} V${footY - 1}`, fill: 'none', stroke: light, 'stroke-width': 1.6, opacity: .7 }, g);
    for (let yy = topY + r + 5; yy < footY - 3; yy += 12) {
        el('path', { d: `M${left} ${yy} l-4 -2 M${right} ${yy + 6} l4 -2 M${cx} ${yy + 3} l0 -3`, fill: 'none', stroke: '#fef3c7', 'stroke-width': 1.3, 'stroke-linecap': 'round' }, g);
    }
    if(pipe.floodSad){
        const ey=topY+Math.min(h*.38,r+8), ex=Math.min(4,bodyW*.22);
        for(const side of [-1,1]){el('circle',{cx:cx+side*ex,cy:ey,r:1.7,fill:'#173521','data-sad-eye':'1'},g);el('path',{d:`M${cx+side*ex-2} ${ey-3-side} l4 ${2*side}`,stroke:'#173521','stroke-width':1.2,fill:'none','stroke-linecap':'round'},g);}
        el('path',{d:`M${cx-3.4} ${ey+7} Q${cx} ${ey+1.2} ${cx+3.4} ${ey+7}`,stroke:'#173521','stroke-width':1.7,fill:'none','stroke-linecap':'round','data-cactus-sad':'1'},g);
    }
    // Kleine Blüte auf der Spitze.
    const fy = topY + 1;
    for (let i = 0; i < 5; i++) {
        const angle = -Math.PI / 2 + i * 2 * Math.PI / 5;
        el('circle', { cx: cx + Math.cos(angle) * 3.6, cy: fy + Math.sin(angle) * 3.6, r: 3, fill: '#f472b6', stroke: '#be185d', 'stroke-width': .8 }, g);
    }
    el('circle', { cx, cy: fy, r: 2.2, fill: '#facc15' }, g);
}
function drawPipe(pipe, scale = 1) {
    if(pipe.kind==='cactus') return drawCactus(pipe,scale);
    const base=terrainFloor(pipe.x);if(pipe.height<=base+.1)return;
    const cx = sx(pipe.x), groundY = sy(base);
    const plantHeight = Math.min(.84, (pipe.height-base) * .47);
    const topY = sy(pipe.height);
    const rimY = sy(Math.max(base, pipe.height - plantHeight));
    const plantHeightPx = Math.max(1, rimY - topY);
    const bodyW = sx(pipe.x + pipe.w * .39) - sx(pipe.x - pipe.w * .39);
    const rimW = sx(pipe.x + pipe.w / 2) - sx(pipe.x - pipe.w / 2);
    const {id:groundClip,footY}=obstacleGroundProfile(pipe);
    const isSandboxObject = pipe.sandbox === true;
    const g = el('g', { transform: scaleAround(scale, cx, groundY), 'aria-label': 'Röhre mit Piranha-Pflanze in transparenter 2D-Seitenansicht','clip-path':`url(#${groundClip})`, ...(isSandboxObject ? { 'data-object-type': 'pipe', 'data-object-id': pipe.id, 'style': 'cursor:grab' } : {}) });
    // Pro Szene eindeutige IDs verhindern, dass SVG-Masken benachbarter Röhren kollidieren.
    const headRy = Math.min(24, Math.max(10, plantHeightPx * .36));
    const headRx = Math.max(8, Math.min(40, rimW / 2 - 3));
    const headCy = topY + headRy * 1.02;
    const hingeY = headCy + headRy * .48;
    // Die Blätter sitzen hoch an der Röhrenlippe und sind vertikal flach;
    // ihre unteren Ansätze liegen hinter der Lippe statt aus dem Rohrkörper auszutreten.
    const leafY = rimY - 7;
    const leafSpan = Math.max(5, Math.min(31, rimW / 2 - 2));
    const leftLeaf = `M${cx - 3} ${leafY + 4} C${cx - leafSpan * .28} ${leafY + 1} ${cx - leafSpan * .54} ${leafY - 5} ${cx - leafSpan * .77} ${leafY - 3} L${cx - leafSpan} ${leafY - 2} L${cx - leafSpan * .94} ${leafY + 2} C${cx - leafSpan * .86} ${leafY + 7} ${cx - leafSpan * .60} ${leafY + 9} ${cx - leafSpan * .38} ${leafY + 7} C${cx - leafSpan * .20} ${leafY + 7} ${cx - 8} ${leafY + 6} ${cx - 3} ${leafY + 4} Z`;
    const rightLeaf = `M${cx + 3} ${leafY + 4} C${cx + leafSpan * .28} ${leafY + 1} ${cx + leafSpan * .54} ${leafY - 5} ${cx + leafSpan * .77} ${leafY - 3} L${cx + leafSpan} ${leafY - 2} L${cx + leafSpan * .94} ${leafY + 2} C${cx + leafSpan * .86} ${leafY + 7} ${cx + leafSpan * .60} ${leafY + 9} ${cx + leafSpan * .38} ${leafY + 7} C${cx + leafSpan * .20} ${leafY + 7} ${cx + 8} ${leafY + 6} ${cx + 3} ${leafY + 4} Z`;
    // Stängel zuerst hinter dem Rohr zeichnen.
    el('path', { d: `M${cx - 5} ${headCy + headRy * .65} Q${cx - 4} ${headCy + headRy + 8} ${cx - 5} ${rimY + 8} L${cx + 5} ${rimY + 8} Q${cx + 4} ${headCy + headRy + 8} ${cx + 5} ${headCy + headRy * .65} Z`, fill: '#55b83f', stroke: '#101010', 'stroke-width': 2.4 }, g);
    // Blätter liegen hinter Rohrkörper und Röhrenlippe. Ihre Ansätze werden verdeckt,
    // die oberen, schmaleren Teile wachsen sichtbar aus der Röhrenöffnung heraus.
    el('path', { d: leftLeaf, fill: '#65bf4b', stroke: '#101010', 'stroke-width': 2.8, 'stroke-linejoin': 'round' }, g);
    el('path', { d: rightLeaf, fill: '#65bf4b', stroke: '#101010', 'stroke-width': 2.8, 'stroke-linejoin': 'round' }, g);
    el('path', { d: `M${cx - 4} ${leafY + 5} Q${cx - leafSpan * .30} ${leafY + 1} ${cx - leafSpan * .70} ${leafY + 1}`, fill: 'none', stroke: '#17391a', 'stroke-width': 2.1, 'stroke-linecap': 'round' }, g);
    el('path', { d: `M${cx + 4} ${leafY + 5} Q${cx + leafSpan * .30} ${leafY + 1} ${cx + leafSpan * .70} ${leafY + 1}`, fill: 'none', stroke: '#17391a', 'stroke-width': 2.1, 'stroke-linecap': 'round' }, g);
    // Rohrkörper und obere Lippe kommen danach und verdecken die Blattansätze.
    el('rect', { x: cx - bodyW / 2, y: rimY + 8, width: bodyW, height: Math.max(0, footY - rimY - 8), rx: 2, fill: 'url(#pipeBody)', stroke: '#071e12', 'stroke-width': 3 }, g);
    el('rect', { x: cx - bodyW * .29, y: rimY + 11, width: Math.max(2, bodyW * .13), height: Math.max(0, footY - rimY - 12), fill: '#f0fdf4', opacity: .95 }, g);
    el('rect', { x: cx - rimW / 2, y: rimY - 2, width: rimW, height: 15, rx: 1, fill: '#008f4c', stroke: '#071e12', 'stroke-width': 3 }, g);
    el('rect', { x: cx - rimW * .31, y: rimY + 1, width: Math.max(2, rimW * .12), height: 9, fill: '#f0fdf4' }, g);
    el('rect', { x: cx - rimW * .18, y: rimY + 1, width: Math.max(2, rimW * .035), height: 9, fill: '#d1fae5', opacity: .8 }, g);
    // Rote, seitlich geöffnete Kopf-Silhouette. Die Maulspalte wird ausmaskiert,
    // sodass der Hintergrund beim Öffnen tatsächlich transparent bleibt (kein schwarzer Fleck).
    const maskId = `plant-mouth-mask-${sceneUniqueId++}`;
    const mouthCut = (open) => {
        const spread = headRx * (.10 + .82 * open);
        const upperY = headCy - headRy * .80;
        return `M${cx - spread} ${upperY} C${cx - spread * .78} ${headCy - headRy * .40} ${cx - headRx * .12} ${hingeY - headRy * .10} ${cx} ${hingeY} C${cx + headRx * .12} ${hingeY - headRy * .10} ${cx + spread * .78} ${headCy - headRy * .40} ${cx + spread} ${upperY} L${cx + headRx * 1.35} ${headCy - headRy * 1.45} L${cx - headRx * 1.35} ${headCy - headRy * 1.45} Z`;
    };
    const mask = el('mask', { id: maskId, maskUnits: 'userSpaceOnUse', x: cx - headRx - 4, y: headCy - headRy - 4, width: headRx * 2 + 8, height: headRy * 2 + 8 }, svg.querySelector('defs'));
    el('ellipse', { cx, cy: headCy, rx: headRx + 3, ry: headRy + 3, fill: '#fff' }, mask);
    const animationDuration = 1.45;
    const rootTime = typeof svg.getCurrentTime === 'function' ? svg.getCurrentTime() : performance.now() / 1000;
    const phase = ((rootTime % animationDuration) + animationDuration) % animationDuration / animationDuration;
    const chompOpen = .5 - .5 * Math.cos(phase * 2 * Math.PI);
    // Begin-Zeit liegt auf dem aktuellen globalen SVG-Zyklus. Beim Neuzeichnen während
    // der Einblendung startet das Maul deshalb nicht wieder sichtbar bei geschlossen.
    const chompCycleStart = Math.floor(rootTime / animationDuration) * animationDuration;
    const hole = el('path', { d: mouthCut(chompOpen), fill: '#000' }, mask);
    el('ellipse', { cx, cy: headCy, rx: headRx, ry: headRy, fill: '#f01624', stroke: '#101010', 'stroke-width': 3.5, mask: `url(#${maskId})` }, g);
    // Weiße Flecken bleiben auf dem roten Teil der Pflanze.
    el('ellipse', { cx: cx - headRx * .60, cy: headCy + headRy * .28, rx: Math.max(3, headRy * .24), ry: Math.max(4, headRy * .34), fill: '#fff' }, g);
    el('ellipse', { cx: cx + headRx * .10, cy: headCy + headRy * .64, rx: Math.max(3.2, headRy * .28), ry: Math.max(2.5, headRy * .19), fill: '#fff', transform: `rotate(-25 ${cx + headRx * .10} ${headCy + headRy * .64})` }, g);
    el('ellipse', { cx: cx + headRx * .68, cy: headCy + headRy * .27, rx: Math.max(2.5, headRy * .20), ry: Math.max(4, headRy * .31), fill: '#fff' }, g);
    const jawPath = (open) => {
        const spread = headRx * (.10 + .82 * open);
        const upperY = headCy - headRy * .80;
        return `M${cx - spread} ${upperY} C${cx - spread * .78} ${headCy - headRy * .40} ${cx - headRx * .12} ${hingeY - headRy * .10} ${cx} ${hingeY} C${cx + headRx * .12} ${hingeY - headRy * .10} ${cx + spread * .78} ${headCy - headRy * .40} ${cx + spread} ${upperY}`;
    };
    const jawWidth = Math.max(7, headRy * .70);
    const jawOutline = el('path', { d: jawPath(chompOpen), fill: 'none', stroke: '#101010', 'stroke-width': jawWidth + 4.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, g);
    const jawWhite = el('path', { d: jawPath(chompOpen), fill: 'none', stroke: '#fff', 'stroke-width': jawWidth, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, g);
    // Kleine gelbe Zähne zeigen in die nach oben offene Maulspalte und bewegen sich mit den Kiefern.
    function toothPoints(side, open, t) {
        const spread = headRx * (.10 + .82 * open);
        const upperY = headCy - headRy * .80;
        const tx = cx + side * spread * t;
        const ty = hingeY + (upperY - hingeY) * t;
        const size = Math.max(2, headRy * (.14 + .06 * open));
        return side < 0
            ? `${tx - size} ${ty - size} ${tx + size * .15} ${ty - size * .82} ${tx + size * 1.25} ${ty + size * 1.15}`
            : `${tx + size} ${ty - size} ${tx - size * .15} ${ty - size * .82} ${tx - size * 1.25} ${ty + size * 1.15}`;
    }
    const teeth = [];
    [-1, 1].forEach(side => [.28, .52, .75].forEach(t => {
        const pts = toothPoints(side, chompOpen, t).split(' ').reduce((acc, val, i) => {
            if (i % 2 === 0)
                acc.push(`${val},`);
            else
                acc[acc.length - 1] += val;
            return acc;
        }, []).join(' ');
        teeth.push({ side, t, node: el('polygon', { points: pts, fill: '#ffd63e', stroke: '#101010', 'stroke-width': 1.2, 'stroke-linejoin': 'round' }, g) });
    }));
    {
        const values = [0, .5, 1, .5, 0];
        const times = '0;0.25;0.5;0.75;1';
        const splines = '0.42 0 0.58 1;0.42 0 0.58 1;0.42 0 0.58 1;0.42 0 0.58 1';
        const addMorph = (node, attributeName, getValue, convert = value => value) => el('animate', {
            attributeName, values: values.map(value => convert(getValue(value))).join(';'), dur: `${animationDuration}s`,
            begin: `${chompCycleStart}s`, repeatCount: 'indefinite', fill: 'freeze',
            calcMode: 'spline', keyTimes: times, keySplines: splines
        }, node);
        addMorph(hole, 'd', mouthCut);
        addMorph(jawOutline, 'd', jawPath);
        addMorph(jawWhite, 'd', jawPath);
        teeth.forEach(({ side, t, node }) => addMorph(node, 'points', open => toothPoints(side, open, t), raw => {
            const vals = raw.trim().split(/\s+/);
            const pairs = [];
            for (let i = 0; i < vals.length; i += 2)
                pairs.push(`${vals[i]},${vals[i + 1]}`);
            return pairs.join(' ');
        }));
    }
}

function drawFloodedCactusPreview(){
    if(!sandboxEditing||!['water','terrain','pipe','block'].includes(dragInfo?.type))return;
    const regions=basinsForLevel();
    for(const p of pipes){
        if(p.dragInvalid||!cactusFlooded(p,regions))continue;
        const x=sx(p.x-p.w/2)-4,y=sy(p.height)-9,w=p.w*UNIT+8,h=sy(obstacleFootHeight(p))-y;
        el('rect',{x,y,width:w,height:h,rx:7,fill:'#ef4444','fill-opacity':.18,stroke:'#dc2626','stroke-width':3.5,'data-flooded-cactus-preview':p.id,'pointer-events':'none'});
    }
}
// Spielbedingte Blockbrüche ändern das Modell nicht dauerhaft. Beim Reset
// kehren die während des Laufs ertrunkenen Kakteen gemeinsam mit den Blöcken zurück.
let preRunFloodPipes=null;
function commitFloodedCacti(temporary=false){
    if(!pipes.some(p=>p.kind==='cactus'))return 0;
    const regions=basinsForLevel(),dead=pipes.filter(p=>!p.dragInvalid&&cactusFlooded(p,regions));
    if(!dead.length)return 0;
    if(temporary&&!preRunFloodPipes)preRunFloodPipes=pipes.slice();
    const victims=new Set(dead);
    pipes=pipes.filter(p=>!victims.has(p));
    if(selectedSandboxObject?.type==='pipe'&&dead.some(p=>String(p.id)===String(selectedSandboxObject.id)))selectedSandboxObject=null;
    for(const p of dead)startDespawn('flooded-cactus',p);
    playSound('wilt');return dead.length;
}
function restoreRunFloodCacti(){
    if(!preRunFloodPipes)return;
    pipes=preRunFloodPipes;preRunFloodPipes=null;
    despawnAnimations=despawnAnimations.filter(a=>a.type!=='flooded-cactus');
}
function drawSelectionOverlay() {
    if (!sandboxEditing || !selectedSandboxObject)
        return;
    const { type, id } = selectedSandboxObject;
    if(type==='water'){const b=basinBySeed(Number(id));if(b){const runs=[];for(const c of b.cells.filter(c=>Math.abs(c.hi-b.surface)<WATER_EPS).sort((a,b)=>a.l-b.l)){const last=runs.at(-1);if(last&&Math.abs(last.r-c.l)<WATER_EPS)last.r=c.r;else runs.push({l:c.l,r:c.r});}const top=sy(b.surface);for(const r of runs)el('line',{x1:sx(r.l),y1:top,x2:sx(r.r),y2:top,stroke:'#facc15','stroke-width':4,'pointer-events':'none','data-water-selected':'1'});const best=runs.sort((a,b)=>(b.r-b.l)-(a.r-a.l))[0];if(best)el('circle',{cx:sx((best.l+best.r)/2),cy:top,r:5,fill:'#fff',stroke:'#d97706','stroke-width':2,'pointer-events':'none'});}return;}
    if (type === 'pipe') {
        const pipe = pipes.find(item => String(item.id) === String(id));
        if (!pipe)
            return;
        const cx = sx(pipe.x), groundY = sy(obstacleFootHeight(pipe)), topY = sy(pipe.height);
        const fullW = sx(pipe.x + pipe.w / 2) - sx(pipe.x - pipe.w / 2);
        el('rect', { x: cx - fullW / 2 - 4, y: topY - 9, width: fullW + 8, height: groundY - topY + 9, rx: 7, fill: 'none', stroke: pipe.dragInvalid ? '#dc2626' : '#facc15', 'stroke-width': 4, 'pointer-events': 'none' });
        if (pipe.dragInvalid)
            el('rect', { x: cx - fullW / 2 - 4, y: topY - 9, width: fullW + 8, height: groundY - topY + 9, rx: 7, fill: '#ef4444', opacity: .18, 'pointer-events': 'none' });
        return;
    }
    if (type === 'block') {
        const block = activeBlocks().find(item => String(item.id) === String(id));
        if (!block)
            return;
        el('rect', { x: sx(block.x - .5) - 2, y: sy(block.y + .5) - 2, width: sx(block.x + .5) - sx(block.x - .5) + 4, height: sy(block.y - .5) - sy(block.y + .5) + 4, fill: 'none', stroke: block.dragInvalid ? '#dc2626' : '#facc15', 'stroke-width': 5, 'pointer-events': 'none' });
    }
    else if (type === 'star') {
        const star = coins.find(item => item.sandbox && String(item.id) === String(id) && !item.hit);
        if (!star)
            return;
        el('circle', { cx: sx(star.x), cy: sy(star.y), r: 20, fill: 'none', stroke: '#facc15', 'stroke-width': 5, 'pointer-events': 'none' });
    }
}
function drawBlock(block, scale = 1) {
    const left = sx(block.x - .5), right = sx(block.x + .5);
    const top = sy(block.y + .5), bottom = sy(block.y - .5);
    const width = right - left, height = bottom - top;
    const cx = sx(block.x), cy = sy(block.y);
    const isSelected = !!(selectedSandboxObject && selectedSandboxObject.type === 'block' && String(selectedSandboxObject.id) === String(block.id));
    const invalid = block.dragInvalid === true;
    if (!Array.isArray(block.shadeOrder) || block.shadeOrder.length !== 9)
        block.shadeOrder = createBlockShadeOrder(blocks.filter(other => String(other.id) !== String(block.id)));
    const g = el('g', { transform: scaleAround(scale, cx, cy), 'aria-label': 'Block, eine Einheit breit und hoch, mit neun quadratischen Mustern', 'data-object-type': 'block', 'data-object-id': block.id, style: 'cursor:grab' });
    // Die Kontur wird nach innen versetzt, sodass alle vier Außenkanten inklusive der Unterkante vollständig sichtbar bleiben.
    const border = 3;
    el('rect', { x: left + border / 2, y: top + border / 2, width: Math.max(1, width - border), height: Math.max(1, height - border), fill: invalid ? '#fecaca' : '#b77932', stroke: invalid ? '#dc2626' : (isSelected ? '#facc15' : '#45250f'), 'stroke-width': border, 'stroke-linejoin': 'miter' }, g);
    // Die neun Kacheln sind quadratisch und symmetrisch innerhalb des Blocks angeordnet.
    const gap = Math.max(1.8, Math.min(width, height) * .035);
    const inset = Math.max(5, Math.min(width, height) * .09);
    const tile = Math.min((width - 2 * inset - 2 * gap) / 3, (height - 2 * inset - 2 * gap) / 3);
    const patternWidth = tile * 3 + gap * 2;
    const patternHeight = patternWidth;
    const patternLeft = cx - patternWidth / 2;
    const patternTop = cy - patternHeight / 2;
    for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 3; col++) {
            const slot = row * 3 + col;
            const shadeIndex = block.shadeOrder[slot] ?? slot;
            const tx = patternLeft + col * (tile + gap), ty = patternTop + row * (tile + gap);
            el('rect', { x: tx, y: ty, width: tile, height: tile, fill: invalid ? '#fca5a5' : BLOCK_TILE_COLORS[shadeIndex], stroke: invalid ? '#b91c1c' : '#754318', 'stroke-width': 1.15, 'stroke-linejoin': 'miter' }, g);
            el('path', { d: `M${tx + 2} ${ty + 2} H${tx + tile - 2} M${tx + 2} ${ty + 2} V${ty + tile - 2}`, fill: 'none', stroke: invalid ? '#fee2e2' : '#ffdfa0', 'stroke-width': 1, opacity: .85 }, g);
        }
    }
    if(eggLevel()&&block.id===eggBlockId()){
        const marker=el('g',{'data-easter-egg-marker':block.id,'pointer-events':'none'},g);
        const lx=cx,ly=top-3,progress=easterEggActivated?birdEase((performance.now()-easterEggAt)/260):0,angle=-32+92*progress;
        el('rect',{x:lx-9,y:top-5,width:18,height:5,rx:1.5,fill:'#74664e',stroke:'#493d2d','stroke-width':1},marker);
        el('circle',{cx:lx,cy:ly,r:3.3,fill:'#9ca3af',stroke:'#4b5563','stroke-width':1},marker);
        const arm=el('g',{transform:`rotate(${angle} ${lx} ${ly})`,'data-egg-lever':progress},marker);
        el('path',{d:`M${lx} ${ly} v-16`,stroke:'#58616b','stroke-width':3.6,'stroke-linecap':'round'},arm);
        el('circle',{cx:lx,cy:ly-16,r:4,fill:easterEggActivated?'#d9ad56':'#d66b51',stroke:'#754635','stroke-width':1.1},arm);
    }
    if (invalid) {
        el('rect', { x: left + border / 2, y: top + border / 2, width: Math.max(1, width - border), height: Math.max(1, height - border), fill: '#ef4444', opacity: .20, 'pointer-events': 'none' }, g);
    }
}
function startDespawn(type, object) {
    if (!object) return;
    if(type!=='flooded-cactus')playSound('remove');
    const snapshot = { ...object };
    delete snapshot.dragInvalid;
    if (type === 'star') snapshot.hit = false;
    despawnAnimations.push({ type, object: snapshot, startedAt: performance.now(), ...(type==='flooded-cactus'?{fallDirection:Math.random()<.5?-1:1}:{}) });
    if (!raf) {
        last = 0;
        raf = requestAnimationFrame(animate);
    }
}
function drawDespawnAnimations(now = performance.now()) {
    const previousParent = renderParent;
    despawnAnimations = despawnAnimations.filter(item => now - item.startedAt < despawnDuration(item));
    for (const item of despawnAnimations) {
        const progress = clamp((now - item.startedAt) / despawnDuration(item), 0, 1);
        const obj = item.object;
        if(item.type==='flooded-cactus'){
            const x=sx(obj.x),y=sy(terrainFloor(obj.x));
            const tip=Math.min(1,progress),angle=(item.fallDirection||1)*88*(tip*tip*(3-2*tip));
            const wrapper=el('g',{transform:`rotate(${angle} ${x} ${y})`,opacity:1-Math.max(0,(progress-.72)/.28),'data-cactus-fall':'1','pointer-events':'none','aria-hidden':'true'},dynamicSceneLayer);
            renderParent=wrapper;drawCactus({...obj,sandbox:false,floodSad:true},1);continue;
        }
        const worldX = obj.x;
        const worldY = item.type === 'pipe' ? obj.height * .5 : (item.type === 'block' ? obj.y : obj.y);
        const cx = sx(worldX), cy = sy(worldY);
        const scale = 1 - .94 * progress;
        const wrapper = el('g', {
            opacity: 1 - progress,
            transform: scaleAround(scale, cx, cy),
            'pointer-events': 'none',
            'aria-hidden': 'true'
        }, dynamicSceneLayer);
        renderParent = wrapper;
        if (item.type === 'pipe') drawPipe(obj, 1);
        else if (item.type === 'block') drawBlock(obj, 1);
        else if (item.type === 'star') drawCoin(obj, 1);
    }
    renderParent = previousParent;
}
function drawBlockDebris(piece) {
    const half = piece.size / 2;
    const left = sx(piece.x - half), right = sx(piece.x + half);
    const top = sy(piece.y + half), bottom = sy(piece.y - half);
    const cx = (left + right) / 2, cy = (top + bottom) / 2;
    const opacity = Math.max(0, 1 - piece.age / piece.life);
    const g = el('g', { opacity, transform: `rotate(${piece.angle} ${cx} ${cy})`, 'pointer-events': 'none' });
    el('rect', { x: left, y: top, width: right - left, height: bottom - top, fill: piece.color, stroke: '#754318', 'stroke-width': 1.1 }, g);
    el('path', { d: `M${left + 2} ${top + 2} H${right - 2} M${left + 2} ${top + 2} V${bottom - 2}`, fill: 'none', stroke: '#ffdfa0', 'stroke-width': 1, opacity: .85 }, g);
}
function updateBlockDebris(dt) {
    if (!blockDebris.length)
        return;
    blockDebris.forEach(piece => {
        piece.age += dt;
        piece.x += piece.vx * dt;
        piece.y += piece.vy * dt;
        piece.vy -= .000018 * dt;
        piece.angle += piece.spin * dt;
    });
    blockDebris = blockDebris.filter(piece => piece.age < piece.life);
}
function shatterBlock(block, impactY) {
    const exists = blocks.find(item => String(item.id) === String(block.id));
    if (!exists || destroyedBlockIds.has(String(block.id)))
        return false;
    destroyedBlockIds.add(String(block.id));playSound('break');
    commitFloodedCacti(true);
    const order = Array.isArray(block.shadeOrder) ? block.shadeOrder : [0, 1, 2, 3, 4, 5, 6, 7, 8];
    const size = 1 / 3;
    for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 3; col++) {
            const slot = row * 3 + col;
            blockDebris.push({
                x: block.x - .5 + (col + .5) * size,
                y: block.y + .5 - (row + .5) * size,
                size, color: BLOCK_TILE_COLORS[order[slot] ?? slot],
                vx: (col - 1) * .0026 + (Math.random() - .5) * .0015,
                vy: .0028 + Math.random() * .0042 + row * .0004,
                angle: 0, spin: (Math.random() - .5) * .8, age: 0, life: 820 + Math.random() * 260
            });
        }
    }
    if (String(playerSupportedBlockId) === String(block.id))
        playerSupportedBlockId = null;
    if (selectedSandboxObject && selectedSandboxObject.type === 'block' && String(selectedSandboxObject.id) === String(block.id)) {
        selectedSandboxObject = null;
        updateSandboxTools();
    }
    beginPlayerFall(impactY);
    status.textContent = 'Block zerbricht! Die Spielfigur fällt hinunter … 💥';
    persistActiveContext();
    return true;
}
function drawGoal(scale = 1) {
    const x = sx(12), groundY = sy(0), topY = sy(yMax);
    const g = el('g', { transform: scaleAround(scale, x, groundY), 'aria-label': 'Ziel mit Zielflagge' });
    // Der Mast verläuft exakt im sichtbaren Koordinatensystem von y=7 bis y=0.
    el('rect', { x: x - 3, y: topY, width: 6, height: groundY - topY, fill: 'url(#flagPoleMetal)', stroke: '#56616b', 'stroke-width': 1.5 }, g);
    el('circle', { cx: x, cy: topY, r: 5, fill: '#facc15', stroke: '#854d0e', 'stroke-width': 2 }, g);
    // Kleiner Sockel endet exakt auf der Erdlinie.
    el('rect', { x: x - 12, y: groundY - 5, width: 24, height: 5, rx: 2, fill: '#64748b', stroke: '#334155', 'stroke-width': 1.5 }, g);
    // flagY bezeichnet den Mittelpunkt. Beim Start liegt er exakt bei y=6,5.
    const centerY = sy(flagY);
    const halfHeightPx = (H / (viewYMax - viewYMin)) * FLAG_HALF_HEIGHT;
    const upperY = centerY - halfHeightPx, lowerY = centerY + halfHeightPx;
    const flagPath = (wave) => `M${x + 4} ${upperY} C${x + 15} ${upperY - 1 + wave * .12} ${x + 27} ${centerY - halfHeightPx * .44 + wave} ${x + 43} ${centerY + wave * .75} C${x + 32} ${centerY + halfHeightPx * .52 + wave * 1.15} ${x + 18} ${lowerY + wave * .18} ${x + 4} ${lowerY} Z`;
    const worldIsAnimating = running || flagLowering || appearanceAnimating;
    const wave = Math.sin(performance.now() / 240) * 3;
    const flag = el('path', { d: flagPath(worldIsAnimating ? wave : 0), fill: '#22c55e', stroke: '#166534', 'stroke-width': 2, 'stroke-linejoin': 'round' }, g);
    if (!worldIsAnimating) {
        el('animate', { attributeName: 'd', values: [-3, 0, 3, 0, -3].map(flagPath).join(';'), dur: '1.9s', repeatCount: 'indefinite', calcMode: 'spline', keyTimes: '0;0.25;0.5;0.75;1', keySplines: '0.42 0 0.58 1;0.42 0 0.58 1;0.42 0 0.58 1;0.42 0 0.58 1' }, flag);
    }
    const flagStar = el('text', { x: x + 13 + wave * .35, y: centerY + 4 + wave * .20, 'font-size': 12, 'font-weight': 'bold', fill: '#fff', stroke: '#166534', 'stroke-width': 1.5, 'paint-order': 'stroke' }, g);
    flagStar.textContent = '★';
    if (!worldIsAnimating)
        el('animateTransform', { attributeName: 'transform', type: 'translate', values: '0 0;2 0;0 0;-1.5 0;0 0', dur: '1.9s', repeatCount: 'indefinite' }, flagStar);
    // Die weiße Zielbeschriftung liegt oberhalb des Masts auf gleicher Höhe wie das y an der Achse.
    const axisLetterY = sy(yMax) + 5 - (H / (viewYMax - viewYMin)) * .5;
    addText({ x: x - 9, y: axisLetterY, 'font-size': 11, 'font-weight': 'bold', fill: '#fff', stroke: '#166534', 'stroke-width': 2, 'paint-order': 'stroke' }, 'Ziel', g);
}
// Der Fallschatten liegt auf der obersten tatsächlich vorhandenen Fläche
// unter der Figur, niemals auf dem Boden unter einer konstruierten Brücke.
