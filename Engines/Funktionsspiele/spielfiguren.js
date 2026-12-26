function drawAirborneShadow(x, altitude){
    const eps=1e-6;
    let surface=null;
    const consider=(y,m,kind,visible=true)=>{
        if(Number.isFinite(y)&&y<=altitude+eps&&(!surface||y>surface.y+eps))surface={y,m,kind,visible};
    };
    const floor=terrainFloor(x), col=terrainColumn(Math.floor(x));
    if(terrainAt(x)!=='pit')consider(floor,col[1]-col[0],'terrain');
    for(const block of activeBlocks()){
        if(x>=block.x-.5-eps&&x<=block.x+.5+eps)consider(block.y+.5,0,'block');
    }
    if(!IS_JUMP&&simulationPrepared&&pathVisible){
        const plan=currentBridgePlan();
        [p,p2].forEach((curve,i)=>{
            if(!curve||!plan[i]?.some(([a,b])=>x>=a-eps&&x<=b+eps))return;
            const visible=!isHiddenPreviewMode()||traversedCurveSegments.some(s=>s.index===i+1&&x>=s.fromX-eps&&x<=s.toX+eps);
            consider(evaluateFunction(curve,x),curve.m,'bridge',visible);
        });
    }
    if(!surface||!surface.visible)return;
    const distance=Math.max(0,altitude-surface.y), angle=-Math.atan(surface.m)*180/Math.PI;
    const rx=Math.max(7,25-distance*4), opacity=Math.max(.035,.18-distance*.025);
    const cx=sx(x),cy=sy(surface.y);
    el('ellipse',{cx,cy,rx,ry:3.3,fill:'#172033',opacity,transform:`rotate(${angle} ${cx} ${cy})`,'data-player-shadow':surface.kind,'pointer-events':'none'});
}
function player() {
    // Spielfigur: gemeinsame Bewegung, Pose und Skin-Zeichnung.
    const celebratoryJump = celebrationMode === 'jump';
    const dancing = celebrationMode === 'dance';
    // Siegestanz wie in den Sprungkurven: seitlicher Hüftschwung, sanfte Neigung
    // und abwechselnde Fußhebung. Spielzeit statt Echtzeit hält die Pose in der Pause fest.
    const dancePhase = dancing ? celebrationElapsed / 185 : 0;
    const hipSway = dancing ? Math.sin(dancePhase) * 2.3 : 0;
    const danceTilt = dancing ? Math.sin(dancePhase) * 4 : 0;
    const stationaryGroundPose = !running && !flagLowering && !celebratoryJump && !dancing && !attemptEnded && !deathLocked && playerMood === 'normal' &&
        playerFallAltitude === null && playerArrivalAltitude === null;
    const displayMood = deathLocked || playerMood==='hurt' ? 'dead' : dancing ? 'dancing' : playerMood;
    const sad = displayMood === 'sad';
    const support = celebratoryJump || dancing ? null : supportedBlockAt(playerX);
    const standingOnBlock = !!support;
    const rawAltitude = celebratoryJump ? celebrationAltitude : (dancing ? 0 : (stationaryGroundPose ? (support ? support.y+.5 : terrainFloor(playerX)) : (playerArrivalAltitude !== null ? playerArrivalAltitude : trajectoryY(playerX))));
    const altitude = rawAltitude;
    const dead=displayMood==='dead';
    const airborne = !dead && (celebratoryJump || (!dancing && (playerFallAltitude!==null||(IS_JUMP&&playerCurveIndex!==null))));
    const curve=playerCurveIndex===1?p:playerCurveIndex===2?p2:null;
    const groundCol=terrainColumn(Math.floor(playerX));
    const slope=(!dead&&!airborne&&!dancing&&!flagLowering&&playerArrivalAltitude===null&&!standingOnBlock)?(stationaryGroundPose?0:(curve?(IS_JUMP?0:curve.m):groundCol[1]-groundCol[0])):0;
    const water=basinAt(playerX,altitude+1e-7);
    const underwater = !!water && altitude < water.surface;
    const walking = running && playerMood === 'normal' && !airborne && !dancing;
    const step = dancing ? Math.sin(dancePhase * 1.65) : walking ? Math.sin(playerX * 8) : 0;
    const liftHeight = dancing ? 3.2 : 4;
    const leftLift = Math.max(0, step) * liftHeight;
    const rightLift = Math.max(0, -step) * liftHeight;
    const stride=walking?-Math.cos(playerX*8)*8:0;
    const lean=walking&&!dancing?clamp(6+Math.atan(slope)*180/Math.PI*.10,2,12):0;
    const baseY = sy(dancing ? 0 : altitude);
    const x = dancing ? sx(playerX) - 20 + hipSway : Math.round(sx(playerX) - 20);
    const y = Math.round(baseY - 60);
    if (airborne) drawAirborneShadow(playerX, altitude);
    // Beim Deckenkontakt bleibt der Fußpunkt an seiner Weltposition.
    const upperDeath=dead&&deathCause==='upper-collision';
    const deathY=upperDeath?y:clamp(y,23,H-60);
    const g = el('g', { transform: `translate(${x},${dead?deathY:y})${dancing ? ` rotate(${danceTilt} 20 42)` : ''}`, 'aria-label': dead?'Spielfigur ausgeschieden':sad ? 'Die Spielfigur ist traurig, weil Sterne fehlen' : dancing ? 'Die Spielfigur tanzt zum Levelabschluss' : (airborne ? 'Spielfigur fällt oder springt' : 'Spielfigur läuft oder steht'), 'data-mood':displayMood,'data-pose':dead?'dead':sad?'sad':airborne?'airborne':dancing?'dancing':walking?'walking':'standing','data-slope':slope });
    g.setAttribute('data-player-skin',playerSkin);
    const tipped=dead&&(deathCause==='collision'||upperDeath);
    const art=el('g',{transform:upperDeath?'rotate(-68 20 60)':tipped?'translate(0,11) rotate(-68 20 43) scale(.92)':'', 'data-death-cause':dead?(deathCause||'boundary'):'none','data-death-posture':dead?(tipped?'tipped':'upright'):'none'},g);
    drawSkinArt(art,playerSkin,{airborne,dancing,displayMood,sad,dead,altitude,leftLift,rightLift,dancePhase,stride,slope,lean,walking});
    if(dead){
        const head=svg.createSVGPoint();head.x=20;head.y=5;
        const pos=head.matrixTransform(art.transform.baseVal.consolidate()?.matrix||svg.createSVGMatrix());
        const haloX=clamp(pos.x,12-x,W-x-12), haloY=Math.max(14-deathY,pos.y-15);
        const halo=el('g',{'data-death-effect':'1',transform:`translate(${haloX} ${haloY})`},g);
        const orbitPath='M -13 0 A 13 7 0 1 0 13 0 A 13 7 0 1 0 -13 0';
        for(let i=0;i<3;i++){
            const star=el('g',{'data-death-star':i},halo);
            el('animateMotion',{path:orbitPath,dur:'1.8s',begin:`-${i*.6}s`,repeatCount:'indefinite',rotate:'0'},star);
            el('animate',{attributeName:'opacity',values:'.55;1;.8;.55',dur:'1.8s',begin:`-${i*.6}s`,repeatCount:'indefinite'},star);
            el('animateTransform',{attributeName:'transform',type:'scale',values:'1 1;1.18 1.18;1 1;.88 .88;1 1',dur:'1.8s',begin:`-${i*.6}s`,repeatCount:'indefinite',additive:'sum'},star);
            el('path',{d:'M0 -4 L1.2 -1.3 L4 -1.2 L2 1 L2.5 4 L0 2.5 L-2.5 4 L-2 1 L-4 -1.2 L-1.2 -1.3 Z',fill:'#ffda45',stroke:'#a86c12','stroke-width':.8},star);
        }
    }
    if (underwater && !dead) {
        for (let i = 0; i < 3; i++) {
            // SVG-Zeit laeuft unabhaengig vom Spielstart und von der Pause.
            const duration=1.55, offset=i*duration/3;
            const now=svg.getCurrentTime(), begin=Math.floor((now+offset)/duration)*duration-offset;
            const bubble=el('circle',{cx:31+i*4,cy:12,r:1.4+(i%2)*.7,fill:'#fff',opacity:0,'data-player-bubble':i},g);
            el('animate',{attributeName:'cy',values:'12;-15',dur:`${duration}s`,begin:`${begin}s`,repeatCount:'indefinite'},bubble);
            el('animate',{attributeName:'opacity',values:'0;.65;.55;0',keyTimes:'0;.15;.8;1',dur:`${duration}s`,begin:`${begin}s`,repeatCount:'indefinite'},bubble);
            el('animate',{attributeName:'cx',values:`${31+i*4};${33+i*4};${30+i*4};${31+i*4}`,dur:`${duration}s`,begin:`${begin}s`,repeatCount:'indefinite'},bubble);
        }
    }
}
// ── Spielfiguren und Posen ──
function drawSkinArt(g,id,pose={}){
    const {airborne=false,dancing=false,displayMood='normal',sad=false,dead=false,altitude=0,leftLift=0,rightLift=0,dancePhase=0,stride=0,slope=0,lean=0,walking=false}=pose;
    // Fußhöhe folgt der realen Steigung; der Oberkörper bleibt weitgehend aufrecht.
    const footOffset=(x,lift)=>-clamp(slope*(x-20),-12,12)-lift;
    if(id==='mario'){
    const skin = '#f4c7a1', outline = '#3b2f2f', red = '#d62828', redDark = '#8f1d1d', blue = '#2563eb', blueDark = '#1e3a8a', brown = '#8b5e34', yellow = '#facc15';
    const limb = (d, stroke, width = 5) => {
        el('path', { d, fill: 'none', stroke: outline, 'stroke-width': width + 2.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, g);
        el('path', { d, fill: 'none', stroke, 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, g);
    };
    const shoe = (cx, cy) => el('ellipse', { cx, cy, rx: 6.5, ry: 3.2, fill: brown, stroke: outline, 'stroke-width': 1.4 }, g);
    const glove = (cx, cy) => el('circle', { cx, cy, r: 3, fill: '#fff', stroke: outline, 'stroke-width': 1.2 }, g);
    if (airborne) {
        limb('M14 47 Q9 54 3 57', blue, 5.6);
        limb('M27 47 Q32 54 38 57', blue, 5.6);
        shoe(3, 57.5);
        shoe(38, 57.5);
    } else if (dancing) {
        limb(`M14 47 L12 ${53-leftLift}`, blue, 5.6);
        limb(`M27 47 L28 ${53-rightLift}`, blue, 5.6);
        shoe(11,56-leftLift);shoe(29,56-rightLift);
    } else {
        const lx=16+stride,rx=24-stride,ly=footOffset(lx,leftLift),ry=footOffset(rx,rightLift);
        limb(`M14 47 L${lx} ${53+ly}`, blue, 5.6);
        limb(`M27 47 L${rx} ${53+ry}`, blue, 5.6);
        shoe(lx,56+ly);shoe(rx,56+ry);
    }
    g=el('g',{transform:`rotate(${lean} 20 46)`},g);
    // Körper und Latzhose
    el('ellipse', { cx: 20, cy: 38, rx: 12.5, ry: 12, fill: red, stroke: outline, 'stroke-width': 2 }, g);
    el('rect', { x: 9, y: 38, width: 22, height: 10, rx: 4, fill: blue, stroke: outline, 'stroke-width': 2 }, g);
    el('rect', { x: 12.5, y: 31.5, width: 15, height: 10.5, rx: 3, fill: blue, stroke: outline, 'stroke-width': 2 }, g);
    el('line', { x1: 12.8, y1: 32, x2: 9.5, y2: 40, stroke: outline, 'stroke-width': 2 }, g);
    el('line', { x1: 27.2, y1: 32, x2: 30.5, y2: 40, stroke: outline, 'stroke-width': 2 }, g);
    el('line', { x1: 12.8, y1: 32, x2: 9.5, y2: 40, stroke: blue, 'stroke-width': 4.2 }, g);
    el('line', { x1: 27.2, y1: 32, x2: 30.5, y2: 40, stroke: blue, 'stroke-width': 4.2 }, g);
    el('circle', { cx: 14, cy: 35.2, r: 1.5, fill: yellow, stroke: outline, 'stroke-width': .8 }, g);
    el('circle', { cx: 26, cy: 35.2, r: 1.5, fill: yellow, stroke: outline, 'stroke-width': .8 }, g);
    // Arme
    if (sad) {
        limb('M9 34 Q7 42 8 48', red, 4.2); glove(8,48);
        limb('M31 34 Q33 42 32 48', red, 4.2); glove(32,48);
    } else if (displayMood === 'checking') {
        limb('M9 34 Q5 39 5 45', red, 4.2); glove(5,45);
        limb('M31 34 Q37 27 34 15', red, 4.2); glove(34,15);
    } else if (airborne) {
        const armRaise = clamp(Math.abs(altitude) / 4.2, 0, 1);
        const handY = 44 - armRaise * 26;
        limb(`M9 34 Q${3 - armRaise * 2} ${38 - armRaise * 8} ${4 - armRaise * 2} ${handY}`, red, 4.2);
        limb(`M31 34 Q${37 + armRaise * 2} ${38 - armRaise * 8} ${36 + armRaise * 2} ${handY}`, red, 4.2);
        glove(4 - armRaise * 2, handY); glove(36 + armRaise * 2, handY);
    } else if (dancing) {
        const armWave = Math.sin(dancePhase * 1.15);
        const leftY = 26 + armWave * 3, rightY = 26 - armWave * 3;
        limb(`M9 34 Q3 32 3 ${leftY}`, red, 4.2);
        limb(`M31 34 Q37 32 37 ${rightY}`, red, 4.2);
        glove(3,leftY); glove(37,rightY);
    } else {
        const swing=walking?stride*.58:0;
        limb(`M9 34 Q5 39 ${5-swing} 45`, red, 4.2);
        limb(`M31 34 Q35 39 ${35+swing} 45`, red, 4.2);
        glove(5-swing,45); glove(35+swing,45);
    }
    // Glatte Vektorfigur: Gesicht und Mütze sind getrennt, beide Augen liegen frei unter dem Schirm.
    const faceOutline='#56372c';
    el('ellipse',{cx:9.1,cy:22.1,rx:3.1,ry:4,fill:'#eeb88e',stroke:faceOutline,'stroke-width':1.3},g);
    el('ellipse',{cx:31,cy:22.1,rx:3.1,ry:4,fill:'#eeb88e',stroke:faceOutline,'stroke-width':1.3},g);
    el('path',{d:'M9 17 C9 9 31 9 31 17 L31 24 C31 31 26 33.5 20 33.5 C14 33.5 9 31 9 24 Z',fill:'#f4c7a1',stroke:faceOutline,'stroke-width':1.6},g);
    el('path',{d:'M9.2 16.5 Q8 20 11 24 L12 17 Z M28 17 L29 24 Q32 21 31 16.5 Z',fill:'#754327',stroke:faceOutline,'stroke-width':.8},g);
    // Breite, runde rote Schirmmütze mit separatem M-Emblem.
    el('path',{d:'M6.5 14.5 C5.4 6.9 11.5 2 20 2 C28.5 2 34.6 6.9 33.5 14.5 Q20 19 6.5 14.5 Z',fill:'#e73838',stroke:'#7f1d1d','stroke-width':1.7,'stroke-linejoin':'round'},g);
    el('path',{d:'M9 9 Q12 4.5 19.5 4.5',fill:'none',stroke:'#ff8b7f','stroke-width':1.9,'stroke-linecap':'round'},g);
    el('path',{d:'M6.5 14.5 Q20 11.8 33.5 14.5 Q35 17.5 31.5 18 Q20 16.3 8.5 18 Q5 17.5 6.5 14.5 Z',fill:'#b91c1c',stroke:'#7f1d1d','stroke-width':1.1},g);
    el('circle',{cx:20,cy:9.1,r:4.3,fill:'#fff',stroke:'#a62424','stroke-width':.8},g);
    addText({x:20,y:11.3,'text-anchor':'middle','font-size':6.7,'font-weight':'bold','font-family':'Arial,sans-serif',fill:'#b91c1c'},'M',g);
    // Zwei gut sichtbare Augen mit weißer Sklera und blauen Iriden.
    for(const ex of [15,25]){
        if(dead||displayMood==='hurt'){
            el('path',{d:`M${ex-2.1} 20 L${ex+2.1} 24 M${ex+2.1} 20 L${ex-2.1} 24`,stroke:'#452c25','stroke-width':1.6,'stroke-linecap':'round'},g);
        }else{
            el('ellipse',{cx:ex,cy:21.5,rx:3.2,ry:4.05,fill:'#fff',stroke:'#6a4434','stroke-width':.75},g);
            el('ellipse',{cx:ex+(sad?0:.65),cy:sad?23:21.65,rx:1.65,ry:2.5,fill:'#357ab8'},g);
            el('ellipse',{cx:ex+(sad?0:.85),cy:sad?23.2:21.9,rx:.85,ry:1.6,fill:'#172033'},g);
            el('circle',{cx:ex+(sad?-.5:.2),cy:sad?22:20.5,r:.65,fill:'#fff'},g);
        }
    }
    // Nase sitzt zwischen den Augen; Schnurrbart darunter, nicht vor den Augen.
    el('path',{d:'M13 26 Q15 24.8 20 27 Q25 24.8 27 26 Q26 30.5 23 30.5 Q21 30 20 28.8 Q19 30 17 30.5 Q14 30.5 13 26 Z',fill:'#5c3527',stroke:'#43271f','stroke-width':.8},g);
    el('ellipse',{cx:20,cy:25.5,rx:3.1,ry:2.55,fill:'#f6c69c',stroke:'#a66f50','stroke-width':.8},g);
    if(sad){
        el('path',{d:'M11.5 18.8 L17.5 16.8 M22.5 16.8 L28.5 18.8',stroke:'#704333','stroke-width':1.4,'stroke-linecap':'round'},g);
        el('path',{d:'M27.5 25.5 Q31.5 30 30 32 Q27.5 34 26.5 31 Q26 29 27.5 25.5 Z',fill:'#a5e7ff',stroke:'#2886b1','stroke-width':.75},g);
    }
    if(dead||displayMood==='hurt'||sad)el('path',{d:'M17.5 32 Q20 29.6 22.5 32',fill:'none',stroke:'#704333','stroke-width':1,'stroke-linecap':'round'},g);
    else el('path',{d:'M17.5 30.8 Q20 33.2 22.5 30.8',fill:(dancing||displayMood==='happy')?'#8f3030':'none',stroke:'#704333','stroke-width':1,'stroke-linecap':'round'},g);
    }else if(id==='flo'){
        g=el('g',{transform:'translate(0,3)'},g);
    const skin = '#4caf50', dark = '#1b5e20', belly = '#dcf5bd', scarf = '#f97316';
    const limb = (d, width = 5) => {
        el('path', { d, fill: 'none', stroke: dark, 'stroke-width': width + 2.4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, g);
        el('path', { d, fill: 'none', stroke: skin, 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, g);
    };
    const hand = (hx, hy) => el('circle', { cx: hx, cy: hy, r: 2.8, fill: skin, stroke: dark, 'stroke-width': 1.3 }, g);
    // Beine und Füße
    if (airborne) {
        limb('M13 45 Q8 51 3 54', 5.5);
        limb('M25 45 Q30 51 35 54', 5.5);
        el('ellipse', { cx: 3, cy: 54.5, rx: 4.5, ry: 2.4, fill: skin, stroke: dark, 'stroke-width': 1.3 }, g);
        el('ellipse', { cx: 35, cy: 54.5, rx: 4.5, ry: 2.4, fill: skin, stroke: dark, 'stroke-width': 1.3 }, g);
    }
    else if (dancing) {
        // Originale Fußbewegung von Flo aus dem Sprungkurven-Spiel.
        limb(`M13 45 L11 ${51-leftLift}`,5.5);limb(`M25 45 L27 ${51-rightLift}`,5.5);
        el('ellipse',{cx:10,cy:53-leftLift,rx:6.5,ry:3,fill:skin,stroke:dark,'stroke-width':1.5},g);
        el('ellipse',{cx:28,cy:53-rightLift,rx:6.5,ry:3,fill:skin,stroke:dark,'stroke-width':1.5},g);
    }
    else {
        const lx=15+stride,rx=23-stride,ly=footOffset(lx,leftLift),ry=footOffset(rx,rightLift);
        limb(`M13 45 L${lx} ${51+ly}`,5.5);limb(`M25 45 L${rx} ${51+ry}`,5.5);
        el('ellipse',{cx:lx,cy:53+ly,rx:6.5,ry:3,fill:skin,stroke:dark,'stroke-width':1.5},g);
        el('ellipse',{cx:rx,cy:53+ry,rx:6.5,ry:3,fill:skin,stroke:dark,'stroke-width':1.5},g);
    }
    g=el('g',{transform:`rotate(${lean} 19 44)`},g);
    // Körper mit hellem Bauch
    el('ellipse', { cx: 19, cy: 39, rx: 12.5, ry: 11, fill: skin, stroke: dark, 'stroke-width': 2 }, g);
    el('ellipse', { cx: 19, cy: 41.5, rx: 7.5, ry: 7, fill: belly }, g);
    // Arme
    if (displayMood === 'checking') {
        limb('M8 35 Q5 39 5 44', 4);
        hand(5, 44);
        limb('M30 34 Q37 27 33 15', 4);
        hand(33, 15);
    }
    else if (airborne) {
        const armRaise = clamp(altitude / 4.2, 0, 1);
        const handY = 44 - armRaise * 26;
        limb(`M8 35 Q${3 - armRaise * 2} ${38 - armRaise * 8} ${4 - armRaise * 2} ${handY}`, 4);
        limb(`M30 35 Q${35 + armRaise * 2} ${38 - armRaise * 8} ${34 + armRaise * 2} ${handY}`, 4);
        hand(4 - armRaise * 2, handY);
        hand(34 + armRaise * 2, handY);
    }
    else if (dancing) {
        const armWave = Math.sin(dancePhase * 1.15);
        const leftY = 26 + armWave * 3, rightY = 26 - armWave * 3;
        limb(`M8 35 Q3 32 3 ${leftY}`, 4);
        limb(`M30 35 Q35 32 35 ${rightY}`, 4);
        hand(3, leftY);
        hand(35, rightY);
    }
    else {
        const swing=walking?stride*.58:0;
        limb(`M8 35 Q5 39 ${5-swing} 44`, 4);
        limb(`M30 35 Q33 39 ${33+swing} 44`, 4);
        hand(5-swing,44);hand(33+swing,44);
    }
    // Halstuch
    el('path', { d: 'M7 28.5 Q19 34 31 28.5 L31 32 Q19 37.5 7 32 Z', fill: scarf, stroke: '#9a3412', 'stroke-width': 1.2, 'stroke-linejoin': 'round' }, g);
    el('path', { d: 'M10 32 L5 37.5 L12.5 35 Z', fill: scarf, stroke: '#9a3412', 'stroke-width': 1.1, 'stroke-linejoin': 'round' }, g);
    // Kopf und Augen
    el('ellipse', { cx: 19, cy: 21, rx: 15, ry: 9.5, fill: skin, stroke: dark, 'stroke-width': 2 }, g);
    [11, 27].forEach(ex => {
        el('circle', { cx: ex, cy: 11.5, r: 6.6, fill: skin, stroke: dark, 'stroke-width': 2 }, g);
        el('circle', { cx: ex, cy: 11.5, r: 4.6, fill: '#fff' }, g);
    });
    el('ellipse', { cx: 7.5, cy: 23.5, rx: 2.4, ry: 1.5, fill: '#f9a8d4', opacity: .85 }, g);
    el('ellipse', { cx: 30.5, cy: 23.5, rx: 2.4, ry: 1.5, fill: '#f9a8d4', opacity: .85 }, g);
    if (dead || sad) {
        if(dead)[11,27].forEach(ex=>el('path',{d:`M${ex-2.6} 9 L${ex+2.6} 14 M${ex+2.6} 9 L${ex-2.6} 14`,stroke:'#111827','stroke-width':1.8,'stroke-linecap':'round'},g));
        else [11,27].forEach(ex=>{el('circle',{cx:ex,cy:13,r:2.4,fill:'#111827'},g);el('path',{d:`M${ex-3.4} 9.5 l6.8 -1.6`,stroke:dark,'stroke-width':1.4,'stroke-linecap':'round'},g);});
        el('path', { d: 'M12 26.5 Q19 21.5 26 26.5', fill: 'none', stroke: dark, 'stroke-width': 2, 'stroke-linecap': 'round' }, g);
        if(sad)el('path', { d: 'M27.8 13.6 C28.9 15.3 29.1 17.2 27.8 18.2 C26.4 17.4 26.3 15.5 27.8 13.6 Z', fill: '#38bdf8', stroke: '#0284c7', 'stroke-width': 1 }, g);
    }
    else {
        [11, 27].forEach(ex => {
            el('circle', { cx: ex + 1.6, cy: 12, r: 2.3, fill: '#111827' }, g);
            el('circle', { cx: ex + 2.3, cy: 11.1, r: .8, fill: '#fff' }, g);
        });
        if (dancing)
            el('path', { d: 'M11 23 Q19 31 28 23 Z', fill: '#7f1d1d', stroke: dark, 'stroke-width': 1.6, 'stroke-linejoin': 'round' }, g);
        else
            el('path', { d: 'M10 23 Q19 29.5 29 23', fill: 'none', stroke: dark, 'stroke-width': 1.8, 'stroke-linecap': 'round' }, g);
    }
    }else drawExtraSkin(g,id,pose);
}
function drawExtraSkin(g,id,{airborne=false,dancing=false,sad=false,dead=false,displayMood='normal',leftLift=0,rightLift=0,dancePhase=0,stride=0,slope=0,lean=0,walking=false}={}){
    const robot=id==='robot', fox=id==='fox', bad=sad||dead;
    const dark=robot?'#34465a':fox?'#663b2b':'#603d54';
    const body=robot?'#a8c7d9':fox?'#cf713b':'#ce75ad';
    const face=robot?'#d5eef2':fox?'#f5a255':'#f3c9a4';
    const shape=(tag,attrs)=>el(tag,attrs,g);
    const path=(d,fill,stroke=dark,w=1.5)=>shape('path',{d,fill,stroke,'stroke-width':w,'stroke-linejoin':'round','stroke-linecap':'round'});
    const oval=(cx,cy,rx,ry,fill,stroke=dark)=>shape('ellipse',{cx,cy,rx,ry,fill,stroke,'stroke-width':1.4});
    const rect=(x,y,width,height,rx,fill)=>shape('rect',{x,y,width,height,rx,fill,stroke:dark,'stroke-width':1.5});
    const limb=(d,c,w=5)=>{path(d,'none',dark,w+2);path(d,'none',c,w);};
    if(fox){path('M15.7 42.5 Q6.6 41.8 -0.6 34.2 Q-6 42.1 0.8 49.8 Q7.8 54.4 16.1 46.9 Z','#d67a3f');path('M0.2 34.7 Q-4 41.6 1 48.4 L5.1 45.4 Q1.8 40.7 0.2 34.7 Z','#fff1d1');}
    const legPairs=[[16,leftLift,-1],[24,rightLift,1]];
    for(const [x,lift,side] of legPairs){
        // Etwas breiterer Stand; bei der Prinzessin bleiben die Schuhe neben dem Kleid sichtbar.
        const foot=dancing?20+side*(id==='princess'?10:9):x+(airborne?side*5:-side*stride),y=(dancing?56-lift:56-lift-clamp(slope*(foot-20),-12,12));
        limb(`M${x} 45 L${foot} ${y-2}`,robot?'#7f9eb1':fox?'#b65830':'#a65c99');oval(foot,y,6,3,robot?'#526a80':fox?'#75432d':'#794366');
    }
    g=el('g',{transform:`rotate(${lean} 20 46)`},g);
    const checking=displayMood==='checking';
    const armY=bad?47:dancing?26+Math.sin(dancePhase*1.15)*3:airborne?28:43;
    const rightY=checking?15:dancing?52-armY:armY;
    const swing=walking&&!dancing?stride*.58:0;
    const elbowY=dancing?32:35;
    limb(`M10 34 Q4 ${elbowY} ${4-swing} ${armY}`,body,4.5);limb(checking?`M30 34 Q39 27 34 15`:`M30 34 Q36 ${elbowY} ${36+swing} ${rightY}`,body,4.5);
    oval(4-swing,armY,3,3,face);oval(checking?34:36+swing,rightY,3,3,face);
    if(robot){rect(9,29,22,20,4,body);rect(14,35,12,9,2,'#436077');shape('circle',{cx:20,cy:39.5,r:2.6,fill:'#8df0b5'});rect(6,7,28,24,6,body);rect(9,11,22,15,4,'#243c4c');path('M20 7 V2','none',dark,2);oval(20,2,2.5,2.5,'#f6ce6b');}
    else if(fox){oval(20,39,11,11,body);oval(20,41,7,7,'#fff1d1','none');path('M6 19 L7 3 L18 13 M22 13 L33 3 L34 19',face);path('M9 13 L10 7 L15 14 M25 14 L30 7 L31 13','#f7d0b6','none');oval(20,22,15,12,face);path('M7 24 Q15 20 20 27 Q25 20 33 24 Q29 34 20 34 Q11 34 7 24 Z','#fff1d1','none');}
    else{oval(20,19,15,16,'#966443');path('M10 31 Q20 27 30 31 L35 51 Q20 56 5 51 Z',body);path('M12 32 Q20 38 28 32 L25 50 L15 50 Z','#f2add7','none');oval(20,21,12,13,face);path('M8 15 Q11 6 23 7 L32 16 Q20 15 16 11 Q13 15 8 15 Z','#966443');path('M11 9 L10 1 L17 6 L20 0 L24 6 L31 1 L29 9 Z','#f7d36f','#9b742d',1);shape('circle',{cx:20,cy:5,r:1.6,fill:'#d74d91'});}
    const eyeY=robot?17:20;
    for(const x of [14,26]){if(dead){path(`M${x-2.6} ${eyeY-2.6} l5.2 5.2 M${x+2.6} ${eyeY-2.6} l-5.2 5.2`,'none',robot?'#ff7777':dark,1.8);}else{oval(x,eyeY,robot?2.8:3,3.5,robot?'#8df0e7':'#fff',robot?'none':dark);if(!robot)oval(x+(sad?0:.7),eyeY+(sad?1.2:.4),1.45,2,'#243244','none');if(sad&&!robot)path(`M${x-3} ${eyeY-4} l6 -1.4`,'none',dark,1);}}
    if(fox)oval(20,27,2.5,1.7,dark,'none');
    const my=robot?23:29;path(bad?`M16 ${my+1} Q20 ${my-3} 24 ${my+1}`:`M16 ${my-1} Q20 ${my+3} 24 ${my-1}`,'none',robot?'#8df0e7':dark,1.5);
    if(sad)path('M29 23 Q33 29 29 31 Q26 29 29 23 Z','#a5e7ff','#2886b1',.7);
}
function syncSkinPicker(){
    const balance=starBalance();document.getElementById('skinBalance').textContent=`★ ${balance}`;
    document.querySelectorAll('.skinChoice').forEach(button=>{const id=button.dataset.skin,owned=ownedSkins.has(id),selected=id===pendingSkin;button.classList.toggle('selected',selected);button.classList.toggle('purchaseSelected',selected&&owned&&id===recentlyPurchasedSkin);button.setAttribute('aria-checked',String(selected));button.dataset.locked=String(!owned);button.dataset.affordable=String(owned||balance>=SKIN_PRICES[id]);button.querySelector('.skinPrice').textContent=owned?(selected?'Ausgewählt':'Im Besitz'):`★ ${SKIN_PRICES[id]}`;button.title=owned?'Spielfigur auswählen':`Für ${SKIN_PRICES[id]} Sterne kaufen`;});
}
function rejectSkin(button){
    if(!button)return;clearTimeout(button.rejectionTimer);button.classList.remove('skinRejected');void button.offsetWidth;button.classList.add('skinRejected');button.rejectionTimer=setTimeout(()=>button.classList.remove('skinRejected'),850);playSound('skinReject');
}
function initSkinPicker(){
    const picker=document.getElementById('skinPicker');
    for(const [id,name] of SKINS){const b=document.createElement('button');b.type='button';b.className='skinChoice';b.dataset.skin=id;b.setAttribute('role','radio');
        const preview=document.createElementNS('http://www.w3.org/2000/svg','svg');preview.setAttribute('viewBox','-4 -2 50 64');preview.setAttribute('aria-hidden','true');b.append(preview);drawSkinArt(preview,id);const label=document.createElement('span');label.textContent=name;b.append(label);const price=document.createElement('span');price.className='skinPrice';b.append(price);b.onclick=()=>{const buying=!ownedSkins.has(id);if(buying&&starBalance()<SKIN_PRICES[id]){rejectSkin(b);return;}if(buying){skinSpent+=SKIN_PRICES[id];ownedSkins.add(id);recentlyPurchasedSkin=id;playSound('skinAccept');}else{if(id!==playerSkin)recentlyPurchasedSkin=null;playUiClick();}playerSkin=pendingSkin=id;syncSkinPicker();persistSavedContexts();scene();};picker.append(b);
    }syncSkinPicker();
}
// Akzeptiert sowohl 1,25 als auch 1.25. Ungültige oder gemischte Schreibweisen werden abgewiesen.
// -----------------------------------------------------------------------------
// Function parsing, validation and representation conversion
// -----------------------------------------------------------------------------
// Exakte Brüche für die Eingabe und Moduswechsel, Gleitkommazahlen nur für die Bewegung.
// ── Exakte rationale Arithmetik und Ausdrucksparser ──
