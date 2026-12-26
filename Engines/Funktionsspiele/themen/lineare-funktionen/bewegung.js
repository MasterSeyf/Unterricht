// Verläuft ein Graph an der rechten Plattformkante knapp unterhalb der Oberkante,
// rutscht die Spielfigur auf ihm weiter. So werden auch fallende Graphen (z. B. −x³) befahrbar.
// Nur gebaute Brücken oder exakt begehbare Oberflächen tragen die Figur.
// Die Vorhersage prüft zunächst die geometrischen Kandidaten, die Laufphysik
// anschließend dieselben ausgewählten Abschnitte wie die SVG-Darstellung.
let bridgePredictionGeometry=null;
let bridgePlanCache={key:null,segments:null};
function curveSolidSurface(c,x){
    const eps=1e-6,y=evaluateFunction(c,x),floor=terrainFloor(x);
    if(y<floor-eps||y<=viewYMin+eps)return false;
    const solids=activeBlocks();
    if(solids.some(b=>x>b.x-.5+eps&&x<b.x+.5-eps&&y>=b.y-.5-eps&&y<b.y+.5-eps))return false;
    return Math.abs(y-floor)<=eps||solids.some(b=>x>=b.x-.5-eps&&x<=b.x+.5+eps&&Math.abs(y-b.y-.5)<=eps);
}
function currentBridgePlan(){
    const key=bridgeGeometryKey();
    if(bridgePlanCache.key!==key)bridgePlanCache={key,segments:selectAnchoredBridges([p,p2])};
    return bridgePlanCache.segments;
}
function curveRideAllowed(index,x){
    const c=index===1?p:p2;
    if(!c||!Number.isFinite(x))return false;
    if(curveSolidSurface(c,x))return true;
    const segments=(bridgePredictionGeometry||currentBridgePlan())[index-1];
    return segments.some(([a,b])=>x>=a-1e-7&&x<=b+1e-7);
}
function enforceCurveSupport(previousX,previousY,x,dt){
    if(playerCurveIndex===null||curveRideAllowed(playerCurveIndex,x))return;
    const c=playerCurveIndex===1?p:p2;
    const segments=(bridgePredictionGeometry||currentBridgePlan())[playerCurveIndex-1];
    const end=segments.filter(([a,b])=>a<=previousX+1e-7&&b>=previousX-1e-7&&b<x).map(s=>s[1]).sort((a,b)=>b-a)[0];
    const altitude=end===undefined?previousY:evaluateFunction(c,end);
    const floor=terrainFloor(x);
    if((floor>=altitude-1e-7&&terrainAt(x)!=='pit')||(end!==undefined&&groundContinuesFromEdge(end,altitude,x))){
        playerCurveIndex=null;playerFreeY=floor;playerSupportedBlockId=null;
    }else{
        beginPlayerFall(altitude);updatePlayerBlockSupport(x,dt,altitude);
    }
}
function slideCurveAt(x, top, edgeX = x) {
    const candidates = [[1,p],[2,p2]].filter(([i,c]) => c && Math.abs(evaluateFunction(c,edgeX)-top) < 1e-7 && (c.m<=0 || evaluateFunction(c,x) <= top+.08) && evaluateFunction(c,x)>=terrainFloor(x)-.001 && curveRideAllowed(i,x));
    return candidates.length ? candidates[0][0] : null;
}

// An einer von links erreichten oberen Erdkante endet eine Brücke ebenso
// wie an einer Blockoberseite. Ein Abfahrtsrand (Gelände nur links) ist
// dagegen weiterhin ein möglicher Beginn einer Brücke.
function incomingTerrainCorner(c,edge){
    const eps=1e-6;
    if(!c||edge<=viewXMin||edge>=viewXMax||Math.abs(edge-Math.round(edge))>eps)return false;
    edge=Math.round(edge);
    const [la,lb]=terrainColumn(edge-1),[ra,rb]=terrainColumn(edge);
    if(ra<=viewYMin+eps||Math.abs(evaluateFunction(c,edge)-ra)>eps)return false;
    if(lb>ra+eps)return false;
    if(Math.abs(lb-ra)<=eps&&Math.abs((lb-la)-(rb-ra))<=eps)return false;
    // Der Graph muss vor der Kante tatsächlich frei über dem Gelände liegen.
    return evaluateFunction(c,edge-.01)>terrainFloor(edge-.01)+1e-8;
}
function updateCurveRideState(previousX, currentX) {
    if (playerFallAltitude !== null) return;
    const curves = [[1,p],[2,p2]].filter(([i,c])=>c);
    const eps = 1e-8;
    if (playerCurveIndex !== null) {
        const active = playerCurveIndex === 1 ? p : p2;
        const other = playerCurveIndex === 1 ? p2 : p;
        for(let edge=Math.ceil(previousX-1e-8);edge<=currentX;edge++){
            if(incomingTerrainCorner(active,edge)){
                playerCurveIndex=null;playerSupportedBlockId=null;
                playerFreeY=terrainFloor(currentX);playerLastFunctionProbeX=currentX;
                return;
            }
        }
        if (active && other && Math.abs(active.m-other.m)>eps) {
            const cross=(other.b-active.b)/(active.m-other.m);
            if (cross>previousX+eps && cross<=currentX+eps && evaluateFunction(active,cross) > viewYMin - .2) {
                const next=playerCurveIndex===1?2:1;
                // Kein Wechsel in eine Blockseite, ein ungebautes Stück oder
                // eine winzige freie Reststrecke unmittelbar vor einem Block.
                const probe=Math.min(goalX,Math.max(currentX,cross+.025));
                if(curveRideAllowed(next,currentX)&&curveRideAllowed(next,probe))playerCurveIndex=next;
            }
        }
        const y=curveValue(playerCurveIndex,currentX), floor=terrainFloor(currentX);
        if(!Number.isFinite(y)){playerCurveIndex=null;playerFreeY=terrainFloor(previousX);}
        else if(y < floor-eps && floor>BASIN_DEATH_Y+eps){playerCurveIndex=null;playerFreeY=floor;}
        return;
    }
    const support = supportedBlockAt(previousX);
    const height = support ? support.y+.5 : playerFreeY;
    const candidates=[];
    // Schnittpunkt mit der tatsächlich befahrenen Erdoberfläche (auch bei schrägen Kacheln).
    const continuous=!support && Math.abs(terrainFloor(previousX)-height)<1e-6;
    const nextHeight=continuous && Math.abs(terrainFloor(currentX)-height)<.15 ? terrainFloor(currentX):height;
    for (const [index,c] of curves) {
        // Von Plattformen nur steigende Geraden; die Kantenlogik übernimmt den Rest.
        if(support && c.m<=0)continue;
        const d0=evaluateFunction(c,previousX)-height, d1=evaluateFunction(c,currentX)-nextHeight;
        const end=evaluateFunction(c,currentX), floor=terrainFloor(currentX);
        if(end < floor-1e-7)continue;
        // Am exakten Kontakt nicht im nächsten Schritt erneut auf dieselbe
        // Fortsetzung aufspringen; der Lauf bleibt auf der Erdoberfläche.
        if(!support && Math.abs(d0)<eps && incomingTerrainCorner(c,previousX))continue;
        // Auf gleicher Höhe ist eine waagerechte Gerade insbesondere an einer Beckenkante nutzbar.
        const crossing=Math.abs(d0)<eps || (d0*d1<=0 && Math.abs(d0-d1)>eps);
        if(!crossing)continue;
        if(!support && c.m<=0 && floor>=height-eps && end<=nextHeight+eps)continue;
        const cross=Math.abs(d0)<eps?previousX:previousX+(currentX-previousX)*d0/(d0-d1);
        if((!support || (cross>support.x-.5+eps && cross<=support.x+.5+eps))&&curveRideAllowed(index,currentX))candidates.push({index,cross});
    }
    candidates.sort((a,b)=>a.cross-b.cross || a.index-b.index);
    if (candidates.length) {
        if (support) playerSlideBlockId=support.id;
        playerSupportedBlockId=null;
        playerCurveIndex=candidates[0].index;
    }
    playerLastFunctionProbeX=currentX;
}
function fallingBridgeContact(fromX,x,fromY,toY){
    const dx=x-fromX,dy=toY-fromY,eps=1e-8;
    const plan=bridgePredictionGeometry||currentBridgePlan();
    const hits=[];
    for(const [index,c] of [[1,p],[2,p2]]){
        if(!c)continue;
        const gap=fromY-evaluateFunction(c,fromX),relative=dy-c.m*dx;
        if(relative>=-eps||gap<-eps)continue;
        const t=Math.max(0,-gap/relative);
        if(t>1+eps)continue;
        const contactX=fromX+dx*t;
        const segment=plan[index-1].find(([a,b])=>contactX>=a-eps&&contactX<=b+eps&&x<=b+eps);
        if(!segment||!curveRideAllowed(index,x))continue;
        // Nicht durch eine bereits früher erreichte Bodenoberfläche fangen.
        if(evaluateFunction(c,contactX)<terrainFloor(contactX)-eps)continue;
        hits.push({index,t,x:contactX,y:evaluateFunction(c,contactX)});
    }
    return hits.sort((a,b)=>a.t-b.t||a.index-b.index)[0]||null;
}

// Die Lauffläche entspricht exakt dem Graphen; feste Kontakte und Weltgrenzen sind Anker.
// Der Mast ist ein Endanker, kein Ausgangspunkt für einen weiteren Abschnitt.
function bridgeHitsGoal(c){
    const y=evaluateFunction(c,goalX);
    return y>=terrainFloor(goalX)-1e-7 && y<=yMax+1e-7;
}
function bridgeSegments(c,other){
    const eps=1e-7, anchors=[], cuts=[viewXMin,0,goalX,viewXMax];
    const add=x=>{
        if(!Number.isFinite(x)||x<viewXMin-eps||x>viewXMax+eps)return;
        const y=evaluateFunction(c,x);
        if(y<viewYMin-eps||y>viewYMax+eps)return;
        x=clamp(x,viewXMin,viewXMax);anchors.push(x);cuts.push(x);
    };
    const intersection=(l,r,a,b)=>{
        const m=(b-a)/(r-l), intercept=a-m*l;
        if(Math.abs(c.m-m)<eps){if(Math.abs(c.b-intercept)<eps){add(l);add(r);}return;}
        const x=(intercept-c.b)/(c.m-m);if(x>=l-eps&&x<=r+eps)add(x);
    };
    if(c.m!==0){add((viewYMin-c.b)/c.m);add((viewYMax-c.b)/c.m);}
    // Der linke Rand ist nur eine geometrische Schnittgrenze, kein Brückenstart.
    add(viewXMin);add(viewXMax);
    for(let i=viewXMin;i<viewXMax;i++){
        const [a,b]=terrainColumn(i);cuts.push(i,i+1);
        if(a>viewYMin||b>viewYMin)intersection(i,i+1,a,b);
        if(i>viewXMin){const prev=terrainColumn(i-1)[1],y=evaluateFunction(c,i);if(Math.abs(prev-a)>eps&&y>=Math.min(a,prev)-eps&&y<=Math.max(a,prev)+eps)add(i);}
    }
    const solidBlocks=activeBlocks();
    for(const block of solidBlocks){
        const l=block.x-.5,r=block.x+.5,top=block.y+.5,bottom=block.y-.5;
        cuts.push(l,r);intersection(l,r,top,top);intersection(l,r,bottom,bottom);
        for(const x of [l,r]){const y=evaluateFunction(c,x);if(y>=bottom-eps&&y<=top+eps)add(x);}
    }
    if(other&&Math.abs(c.m-other.m)>eps){const x=(other.b-c.b)/(c.m-other.m);if(x>=viewXMin&&x<=viewXMax&&evaluateFunction(c,x)>=terrainFloor(x)-eps)add(x);}
    const hitsGoal=bridgeHitsGoal(c);if(hitsGoal)add(goalX);
    const sorted=[...new Set(anchors.map(x=>Math.round(x*1e8)/1e8))].sort((a,b)=>a-b);
    const free=x=>{const y=evaluateFunction(c,x);return y>terrainFloor(x)+eps&&y<=viewYMax+eps&&y>viewYMin&&!solidBlocks.some(b=>x>b.x-.5+eps&&x<b.x+.5-eps&&y>b.y-.5-eps&&y<=b.y+.5+eps);};
    const result=[];
    for(let i=1;i<sorted.length;i++){
        const a=sorted[i-1],b=sorted[i];if(b-a<eps||a<=viewXMin+eps||(hitsGoal&&a>=goalX-eps))continue;
        const points=[a,...cuts.filter(x=>x>a+eps&&x<b-eps).sort((x,y)=>x-y),b];
        if(points.slice(1).every((x,j)=>free((x+points[j])/2)))result.push([a,b]);
    }
    return result;
}
// Ermittelt die tatsächlich erreichbaren Laufabschnitte, ohne den laufenden Versuch zu verändern.
// Der geometrische Graph bleibt vollständig sichtbar; nur begehbare Abschnitte erhalten den Brückenaufbau.
let bridgeRouteCache={key:null,runs:[]};

let regularBridgeKeyCache=null;
function bridgeGeometryKey(){
    if(level!==0){
        const c=regularBridgeKeyCache;
        if(c&&c.level===level&&c.m===p?.m&&c.b===p?.b&&c.m2===p2?.m&&c.b2===p2?.b&&c.blocks.length===blocks.length&&blocks.every((v,i)=>{const q=c.blocks[i];return q.id===v.id&&q.x===v.x&&q.y===v.y&&q.dead===destroyedBlockIds.has(String(v.id));}))return c.key;
        const key=JSON.stringify([level,null,p?.m,p?.b,p2?.m,p2?.b,activeBlocks().map(b=>[b.id,b.x,b.y]),null,null]);
        regularBridgeKeyCache={level,m:p?.m,b:p?.b,m2:p2?.m,b2:p2?.b,blocks:blocks.map(v=>({id:v.id,x:v.x,y:v.y,dead:destroyedBlockIds.has(String(v.id))})),key};
        return key;
    }
    return JSON.stringify([level,sandboxTerrain,p?.m,p?.b,p2?.m,p2?.b,activeBlocks().map(b=>[b.id,b.x,b.y]),sandboxWater,pipes.filter(isWaterPipe).map(p=>[p.x,p.w,p.height])]);
}

function predictedBridgeRuns(){
    const key=bridgeGeometryKey();
    if(bridgeRouteCache.key===key)return bridgeRouteCache.runs;
    const saved=[playerX,playerFreeY,playerCurveIndex,playerSupportedBlockId,playerSlideBlockId,playerFallAltitude,playerFallVelocity,playerLastFunctionProbeX,playerArrivalAltitude];
    const runs=[];let run=null;
    const previousPrediction=bridgePredictionGeometry;
    const solids=activeBlocks();
    bridgePredictionGeometry=[p?bridgeSegments(p,p2).filter(s=>!bridgeRoofedDeadEnd(p,s,solids)):[],p2?bridgeSegments(p2,p).filter(s=>!bridgeRoofedDeadEnd(p2,s,solids)):[]];
    try{
        playerX=0;playerFreeY=terrainFloor(0);playerCurveIndex=null;playerSlideBlockId=null;playerFallAltitude=null;playerFallVelocity=0;playerLastFunctionProbeX=0;playerArrivalAltitude=null;
        playerSupportedBlockId=((level&&LEVELS[level].start)||(level===0&&sandboxEditing))?activeBlocks().filter(b=>b.x===-.5&&b.y+.5>=terrainFloor(0)-1e-8&&!hitsUpperBoundary(b.y+.5)).sort((a,b)=>b.y-a.y)[0]?.id||null:null;
        const dt=10;
        for(let k=0;k<Math.ceil(goalX/(dt*PLAYER_WALK_SPEED*PLAYER_WATER_SPEED_FACTOR))+2&&playerX<goalX-1e-8;k++){
            const old=playerX,prevY=trajectoryY(old),prevIndex=playerCurveIndex;
            playerX=Math.min(goalX,old+dt*playerWalkingSpeed(old,prevY));
            if(risingTerrainWallContact(old,playerX,prevY,prevIndex,dt))break;
            updateCurveRideState(old,playerX);
            const ride=playerCurveIndex;
            if(collidedWithBlockUnderside(prevY,trajectoryY(playerX),playerX))break;
            updatePlayerBlockSupport(playerX,dt,prevY,old);
            enforceCurveSupport(old,prevY,playerX,dt);
            const idx=ride??prevIndex??playerCurveIndex;
            if(idx!==null){
                if(run&&run.index===idx&&Math.abs(run.to-old)<1e-6)run.to=playerX;
                else{run={index:idx,from:old,to:playerX};runs.push(run);}
            }else run=null;
            if((terrainAt(playerX)==='pit'&&trajectoryY(playerX)<=BASIN_DEATH_Y)||hitsUpperBoundary(trajectoryY(playerX))||collidedWithBlockSide())break;
        }
    }finally{bridgePredictionGeometry=previousPrediction;[playerX,playerFreeY,playerCurveIndex,playerSupportedBlockId,playerSlideBlockId,playerFallAltitude,playerFallVelocity,playerLastFunctionProbeX,playerArrivalAltitude]=saved;}
    bridgeRouteCache={key,runs};return runs;
}
// Ein Rand oder der Fahnenmast begrenzt die Brücke, trägt sie aber nicht.
// Ein echter Auflagepunkt liegt auf einer begehbaren Gelände- oder Blockoberkante.
function bridgeHasWalkableAnchor(c,x,solidBlocks=activeBlocks()){
    const eps=1e-6,y=evaluateFunction(c,x);
    if(y<=viewYMin+eps||y>viewYMax+eps)return false;
    const inside=solidBlocks.some(b=>x>b.x-.5+eps&&x<b.x+.5-eps&&y>=b.y-.5-eps&&y<b.y+.5-eps);
    if(inside)return false;
    if(solidBlocks.some(b=>x>=b.x-.5-eps&&x<=b.x+.5+eps&&Math.abs(y-b.y-.5)<eps))return true;
    // An einer Fallkante zählen beide tatsächlichen Geländeecken.
    const columns=[Math.floor(x+eps)];
    if(Math.abs(x-Math.round(x))<eps)columns.push(Math.round(x)-1);
    return columns.some(i=>{
        if(i<viewXMin||i>=viewXMax)return false;
        const [a,b]=terrainColumn(i),h=a+(b-a)*clamp(x-i,0,1);
        return h>viewYMin+eps&&Math.abs(y-h)<eps;
    });
}
// Eine Brücke darf auch seitlich an einer freiliegenden Blockwand befestigt
// werden. Diese Befestigung ist keine begehbare Oberkante: Betreten nur
// durch die unveränderte Kontakt-/Landungsphysik.
function bridgeHasRightFaceAnchor(c,x,solids=activeBlocks()){
    const eps=1e-6,y=evaluateFunction(c,x),probe=x+1e-4;
    if(y<=viewYMin+eps||y>viewYMax+eps||y<terrainFloor(probe)-eps)return false;
    const atFace=solids.some(b=>Math.abs(x-b.x-.5)<eps&&y>=b.y-.5-eps&&y<=b.y+.5+eps);
    if(!atFace)return false;
    const nextY=evaluateFunction(c,probe);
    return !solids.some(b=>probe>b.x-.5+eps&&probe<b.x+.5-eps&&nextY>b.y-.5-eps&&nextY<b.y+.5+eps);
}
// Ein unbefahrener, überdachter Sackgassenabschnitt ist kein sinnvoller
// Ersatz für eine Brücke außerhalb der Blockformation.
function bridgeRoofedDeadEnd(c,[a,b],solids){
    const eps=1e-6;
    if(!solids.some(o=>Math.abs(o.x-.5-b)<eps&&evaluateFunction(c,b)>o.y-.5-eps&&evaluateFunction(c,b)<o.y+.5-eps))return false;
    const xs=[a,b,...solids.flatMap(o=>[o.x-.5,o.x+.5]).filter(x=>x>a+eps&&x<b-eps)].sort((l,r)=>l-r);
    return xs.slice(1).every((x,i)=>{const mid=(x+xs[i])/2,y=evaluateFunction(c,mid);return solids.some(o=>mid>o.x-.5-eps&&mid<o.x+.5+eps&&o.y-.5>=y-eps);});
}
function bridgeAtWorldEdge(c,x){
    return x>viewXMin+1e-7&&(Math.abs(x-viewXMax)<1e-7||
        Math.abs(evaluateFunction(c,x)-viewYMin)<1e-6||Math.abs(evaluateFunction(c,x)-viewYMax)<1e-6);
}
function selectAnchoredBridges(curves){
    const eps=1e-6,solidBlocks=activeBlocks(),runs=predictedBridgeRuns();
    const entries=curves.map((c,i)=>{
        const segments=c?bridgeSegments(c,curves[1-i]):[];
        const used=segments.filter(([a,b])=>runs.some(r=>r.index===i+1&&
            Math.min(b,r.to)-Math.max(a,r.from)>Math.min(.055,(b-a)*.5)));
        const side=new Set(segments.filter(([a,b])=>bridgeHasRightFaceAnchor(c,a,solidBlocks)));
        const direct=new Set(segments.filter(s=>bridgeHasWalkableAnchor(c,s[0],solidBlocks)||bridgeHasWalkableAnchor(c,s[1],solidBlocks)));
        const deadEnds=new Set(segments.filter(s=>bridgeRoofedDeadEnd(c,s,solidBlocks)));
        return {c,segments,used:used.filter(s=>!deadEnds.has(s)),direct,side,deadEnds,selected:new Set()};
    });
    const [f,g]=curves;
    const cross=f&&g&&Math.abs(f.m-g.m)>1e-7?(g.b-f.b)/(f.m-g.m):null;
    let allowSideAnchors=false;
    const supported=(i,segment)=>{
        if(entries[i].direct.has(segment))return true;
        // Seitenbefestigung nur als erste Brücke der Funktion, nicht als
        // nachträgliche Verlängerung eines bereits verankerten Laufwegs.
        if(allowSideAnchors&&!entries[i].selected.size&&entries[i].side.has(segment))return true;
        // Der Schnittpunkt ist erst dann begehbar, wenn die andere Gerade
        // dort eine tatsächlich verankerte Brücke besitzt. Kein Zirkelschluss.
        return cross!==null&&segment.some(x=>Math.abs(x-cross)<eps)&&
            [...entries[1-i].selected].some(([a,b])=>cross>=a-eps&&cross<=b+eps);
    };
    const add=(i,segment)=>{
        if(!segment||entries[i].deadEnds.has(segment)||entries[i].selected.has(segment)||!supported(i,segment))return false;
        entries[i].selected.add(segment);return true;
    };
    // Vorrang für den Laufweg aus V47; der nächste Kontaktpunkt begrenzt
    // jeden Abschnitt. Nicht benutzte Fortsetzungen werden nicht angehängt.
    const addUsed=()=>{
        let changed;
        do{changed=false;entries.forEach((e,i)=>e.used.forEach(s=>{if(add(i,s))changed=true;}));}while(changed);
    };
    addUsed();
    allowSideAnchors=true;
    addUsed();
    // Auch eine momentan unerreichbare Brücke ist möglich, sofern sie einen
    // echten Auflagepunkt hat. Zunächst feste Kontakte, dann Brückenanschlüsse.
    entries.forEach((e,i)=>{
        if(!e.selected.size)add(i,e.segments.find(s=>e.side.has(s)&&!e.deadEnds.has(s))||e.segments.find(s=>e.direct.has(s)&&!e.deadEnds.has(s)));
    });
    addUsed();
    entries.forEach((e,i)=>{
        if(!e.selected.size)add(i,e.segments.find(s=>supported(i,s)&&!e.deadEnds.has(s)));
    });
    addUsed();
    // Vorgelagerte Randabschnitte aus V49 bleiben möglich, aber ebenfalls
    // nur mit einem tragfähigen Kontakt; keine automatische Verlängerung rechts.
    entries.forEach((e,i)=>{
        const used=e.used.filter(s=>e.selected.has(s));
        if(!used.length)return;
        const first=used[0][0];
        add(i,e.segments.find(s=>bridgeAtWorldEdge(e.c,s[0])&&s[1]<=first+eps&&supported(i,s)&&!(cross!==null&&Math.abs(s[1]-cross)<eps&&entries[1-i].selected.size)));
    });
    return entries.map(e=>e.segments.filter(s=>e.selected.has(s)));
}
function reachableBridgeSegments(c,other){
    // Die beiden Funktionen werden gemeinsam ausgewertet, damit ein
    // ungestütztes Geradenpaar sich nicht gegenseitig zum Anker erklären kann.
    const curves=c===p?[c,other]:[other,c];
    return (curves[0]===p&&curves[1]===p2?currentBridgePlan():selectAnchoredBridges(curves))[c===p?0:1];
}

function recordTraversedCurve(previousX,currentX,previousCurveIndex,previousY=0) {
    if(!isHiddenPreviewMode()) {activeCurveTrailSegment=null;return;}
    const current=playerCurveIndex;
    const get=index=>index===1?p:p2;
    const add=(index,fromX,toX)=>{
        if(index===null||toX<=fromX+1e-9)return;
        const curve=get(index);if(!curve)return;
        if(toX<=fromX+1e-9)return;
        const prev=traversedCurveSegments[traversedCurveSegments.length-1];
        if(prev&&prev.index===index&&Math.abs(prev.toX-fromX)<1e-7)prev.toX=toX;
        else traversedCurveSegments.push({index,fromX,toX});
    };
    if(previousCurveIndex!==null&&current!==null&&previousCurveIndex!==current){
        const a=get(previousCurveIndex),b=get(current);
        const cross=a&&b&&a.m!==b.m?(b.b-a.b)/(a.m-b.m):currentX;
        const split=clamp(cross,previousX,currentX);
        add(previousCurveIndex,previousX,split);add(current,split,currentX);
    }else if(current!==null){
        const c=get(current);
        const from=previousCurveIndex===null&&c&&c.m!==0?clamp((previousY-c.b)/c.m,previousX,currentX):previousX;
        add(current,from,currentX);
    }else if(previousCurveIndex!==null){
        const c=get(previousCurveIndex),landed=supportedBlockAt(currentX);
        const contactY=landed ? landed.y+.5 : playerFallAltitude===null ? playerFreeY : null;
        const to=contactY!==null&&c&&c.m!==0?clamp((contactY-c.b)/c.m,previousX,currentX):currentX;
        add(previousCurveIndex,previousX,to);
    }
}
