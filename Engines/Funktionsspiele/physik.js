// ── Objektgeometrie und Kollisionen ──
function activeBlocks() { return destroyedBlockIds.size?blocks.filter(block => !destroyedBlockIds.has(String(block.id))):blocks.slice(); }
function blockOverlapsPlayerX(block, x) {
    return x + PLAYER_HALF_WIDTH > block.x - .5 && x - PLAYER_HALF_WIDTH < block.x + .5;
}
// Intervall-Extrema getrennt vom punktweisen Geländeprofil: an senkrechten
// Kanten werden beide angrenzenden Spalten berücksichtigt.
function terrainRangeExtrema(lo,hi){
    let min=Infinity, max=-Infinity;
    for(let i=Math.floor(lo);i<Math.ceil(hi);i++){
        const l=Math.max(lo,i),r=Math.min(hi,i+1);
        if(r-l<=WATER_EPS)continue;
        const [a,b]=terrainColumn(i), h0=a+(b-a)*(l-i), h1=a+(b-a)*(r-i);
        min=Math.min(min,h0,h1);max=Math.max(max,h0,h1);
    }
    return {min,max};
}
function terrainRangeMinimum(lo,hi){return terrainRangeExtrema(lo,hi).min;}
function pipeBlockOverlap(pipe,block){
    const l=Math.max(pipe.x-pipe.w/2,block.x-.5),r=Math.min(pipe.x+pipe.w/2,block.x+.5);
    if(r-l<=WATER_EPS)return false;
    return block.y+.5>terrainRangeMinimum(l,r)+WATER_EPS && block.y-.5<pipe.height-WATER_EPS;
}
function blockOverlapsGreenPipe(candidate){return pipes.some(pipe=>pipeBlockOverlap(pipe,candidate));}
function blockOverlapsTerrain(candidate){
    return terrainRangeExtrema(candidate.x-.5,candidate.x+.5).max>candidate.y-.5+WATER_EPS;
}
function starInsideBlock(star,block){return Math.abs(star.x-block.x)<.5-1e-7&&Math.abs(star.y-block.y)<.5-1e-7;}
function starInsidePipe(star,pipe){return Math.abs(star.x-pipe.x)<pipe.w/2-1e-7&&star.y>terrainFloor(star.x)+1e-7&&star.y<pipe.height-1e-7;}
function starOverlapsObjects(star){return star.y<terrainFloor(star.x)-1e-7||activeBlocks().some(b=>starInsideBlock(star,b))||pipes.some(q=>starInsidePipe(star,q));}
// Exact vertical decomposition of the free space for the centre of a star.
// A drag may use only the component containing the initial star. A boundary
// contact is legal, but a zero-width passage never joins two components.
function starAirSpace(){
    const xmin=viewXMin+.25,xmax=viewXMax-.25,ymin=viewYMin+.25,ymax=viewYMax-.25,eps=1e-8;
    const solids=[...activeBlocks().map(b=>({l:b.x-.5,r:b.x+.5,lo:b.y-.5,hi:b.y+.5})),...pipes.map(p=>({l:p.x-p.w/2,r:p.x+p.w/2,lo:ymin,hi:p.height}))];
    const cuts=[xmin,xmax,...Array.from({length:viewXMax-viewXMin-1},(_,i)=>viewXMin+i+1)];
    for(const o of solids)for(const x of [o.l,o.r])if(x>xmin&&x<xmax)cuts.push(x);
    const xs=cuts.sort((a,b)=>a-b).filter((x,i,a)=>!i||x-a[i-1]>eps),cells=[],slabs=[];
    for(let k=0;k<xs.length-1;k++){
        const l=xs[k],r=xs[k+1],mid=(l+r)/2,col=Math.floor(mid),[a,b]=terrainColumn(col),slope=b-a;
        const floor=x=>a+slope*(x-col);
        const ranges=solids.filter(o=>o.l<mid&&o.r>mid).map(o=>[Math.max(ymin,o.lo),Math.min(ymax,o.hi)]).filter(([a,b])=>b>a+eps).sort((a,b)=>a[0]-b[0]);
        const gaps=[];let y=ymin;for(const [lo,hi] of ranges){if(lo>y+eps)gaps.push([y,lo]);y=Math.max(y,hi);}if(y<ymax-eps)gaps.push([y,ymax]);
        const slab=[];slabs.push(slab);
        for(const [lo,hi] of gaps){
            let left=l,right=r;const fl=floor(l),fr=floor(r);
            if(fl>=hi-eps&&fr>=hi-eps)continue;
            if(fl>hi&&slope<0)left=l+(hi-fl)/slope;
            if(fr>hi&&slope>0)right=l+(hi-fl)/slope;
            if(right-left<=eps)continue;
            const bottom=x=>Math.max(lo,floor(x)),corners=[{x:left,y:hi},{x:right,y:hi},{x:right,y:bottom(right)}];
            if(Math.abs(slope)>eps){const cross=col+(lo-a)/slope;if(cross>left+eps&&cross<right-eps)corners.push({x:cross,y:lo});}
            corners.push({x:left,y:bottom(left)});
            const c={id:cells.length,left,right,bottom,hi,corners,links:[],component:-1,center:{x:(left+right)/2,y:(bottom((left+right)/2)+hi)/2}};
            cells.push(c);slab.push(c);
        }
        if(k>0)for(const c of slab)for(const prev of slabs[k-1])if(Math.abs(prev.right-l)<eps&&Math.abs(c.left-l)<eps&&Math.min(prev.hi,c.hi)-Math.max(prev.bottom(l),c.bottom(l))>eps){c.links.push(prev);prev.links.push(c);}
    }
    const components=[];for(const c of cells)if(c.component<0){const id=components.length,group=[c];c.component=id;for(let i=0;i<group.length;i++)for(const n of group[i].links)if(n.component<0){n.component=id;group.push(n);}components.push(group);}
    return {cells,components,xmin,xmax,ymin,ymax};
}
function starCellContains(c,q){return q.x>=c.left-1e-9&&q.x<=c.right+1e-9&&q.y>=c.bottom(q.x)-1e-9&&q.y<=c.hi+1e-9;}
function nearestStarAir(q,cells){
    let best=null,dist=Infinity;
    const consider=(c,p)=>{
        // At a vertical terrain edge the closed polygon may belong to the
        // lower side, while terrainFloor uses the higher side. Nudge inward.
        if(starOverlapsObjects(p)){p={x:p.x+(c.center.x-p.x)*1e-6,y:p.y+(c.center.y-p.y)*1e-6};if(starOverlapsObjects(p))return;}
        const d=(p.x-q.x)**2+(p.y-q.y)**2;if(d<dist){dist=d;best={x:p.x,y:p.y,component:c.component};}
    };
    for(const c of cells){if(starCellContains(c,q)){consider(c,{x:q.x,y:q.y});if(dist===0)break;}
        for(let i=0;i<c.corners.length;i++){const a=c.corners[i],b=c.corners[(i+1)%c.corners.length],dx=b.x-a.x,dy=b.y-a.y,len=dx*dx+dy*dy,t=len?clamp(((q.x-a.x)*dx+(q.y-a.y)*dy)/len,0,1):0;consider(c,{x:a.x+t*dx,y:a.y+t*dy});}
    }return best;
}
function startStarAirDrag(d,star,space=starAirSpace()){
    const initial=nearestStarAir(star,space.cells);d.starAir=space;d.starComponent=initial?.component??-1;
    if(initial){star.x=initial.x;star.y=initial.y;star.dragInvalid=false;d.lastValidX=star.x;d.lastValidY=star.y;}
}
function moveStarInAir(d,star,point){
    if(!d.starAir)startStarAirDrag(d,star);
    const cells=d.starAir.components[d.starComponent];if(!cells?.length)return;
    const q={x:clamp(point.x,d.starAir.xmin,d.starAir.xmax),y:clamp(point.y,d.starAir.ymin,d.starAir.ymax)};
    const next=nearestStarAir(q,cells);if(next){star.x=next.x;star.y=next.y;star.dragInvalid=false;d.lastValidX=star.x;d.lastValidY=star.y;}
}
function blockOverlapsAnotherBlock(candidate, ignoreId = candidate.id) {
    const overlapsBlock = blocks.some(other => String(other.id) !== String(ignoreId) &&
        Math.abs(other.x - candidate.x) < 1 - 1e-8 &&
        Math.abs(other.y - candidate.y) < 1 - 1e-8);
    return overlapsBlock || blockOverlapsGreenPipe(candidate) || blockOverlapsTerrain(candidate) || coins.some(c=>starInsideBlock(c,candidate));
}
function pipeOverlapsOtherPipe(candidate, ignoreId = candidate.id) {
    const candidateLeft = candidate.x - candidate.w / 2;
    const candidateRight = candidate.x + candidate.w / 2;
    return pipes.some(other => {
        if (String(other.id) === String(ignoreId))
            return false;
        const otherLeft = other.x - other.w / 2;
        const otherRight = other.x + other.w / 2;
        const horizontalOverlap = candidateRight > otherLeft + 1e-8 && candidateLeft < otherRight - 1e-8;
        // Die Röhren stehen auf der jeweiligen Geländeoberfläche.
        return horizontalOverlap && Math.min(candidate.height, other.height) > Math.max(terrainFloor(candidate.x),terrainFloor(other.x))+1e-8;
    });
}
function pipeOverlapsBlock(candidate){return activeBlocks().some(block=>pipeBlockOverlap(candidate,block));}
function cactusFlooded(candidate,regions=basinsForLevel()){
    if(candidate.kind!=='cactus')return false;
    const left=candidate.x-candidate.w/2,right=candidate.x+candidate.w/2,lo=obstacleFootHeight(candidate),hi=candidate.height;
    return regions.some(q=>q.cells.some(c=>{
        const l=Math.max(left,c.l),r=Math.min(right,c.r);
        return r-l>WATER_EPS && Math.min(hi,c.hi)-Math.max(lo,Math.min(cellBottom(c,l),cellBottom(c,r)))>WATER_EPS;
    }));
}
function pipeOverlapsOtherObjects(candidate, ignoreId = candidate.id) {
    return terrainAt(candidate.x)==='pit' || cactusFlooded(candidate) || pipeOverlapsOtherPipe(candidate, ignoreId) || pipeOverlapsBlock(candidate) || coins.some(c=>starInsidePipe(c,candidate));
}
function deterministicShuffle(values, seed) {
    const out = values.slice();
    let state = seed >>> 0;
    for (let i = out.length - 1; i > 0; i--) {
        state = (Math.imul(state ^ (state >>> 15), 1 | state) + 0x6d2b79f5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 7), t | 61);
        const random32 = (t ^ (t >>> 14)) >>> 0;
        const j = random32 % (i + 1);
        [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
}
function sameShadeOrder(a, b) {
    return Array.isArray(a) && Array.isArray(b) && a.length === 9 && b.length === 9 && a.every((value, index) => value === b[index]);
}
function createBlockShadeOrder(existingBlocks = []) {
    const used = existingBlocks.map(block => block.shadeOrder).filter(order => Array.isArray(order) && order.length === 9);
    let order = [0, 1, 2, 3, 4, 5, 6, 7, 8];
    // Faires Fisher–Yates: jede Anordnung ist eine zufällige Permutation der neun Helligkeitswerte.
    for (let attempt = 0; attempt < 120; attempt++) {
        order = [0, 1, 2, 3, 4, 5, 6, 7, 8];
        for (let i = order.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [order[i], order[j]] = [order[j], order[i]];
        }
        if (!used.some(usedOrder => sameShadeOrder(usedOrder, order)))
            return order;
    }
    // Extrem unwahrscheinlicher Fallback, falls die Zufallsfunktion viele Wiederholungen liefert.
    order.push(order.shift());
    return order;
}
function ensureBlockShadeOrders(blockList) {
    const prepared = [];
    blockList.forEach(block => {
        const valid = Array.isArray(block.shadeOrder) && block.shadeOrder.length === 9 &&
            block.shadeOrder.every(value => Number.isInteger(value) && value >= 0 && value <= 8) &&
            new Set(block.shadeOrder).size === 9;
        if (!valid || prepared.some(prev => sameShadeOrder(prev.shadeOrder, block.shadeOrder))) {
            block.shadeOrder = createBlockShadeOrder(prepared);
        }
        prepared.push(block);
    });
}
// ── Laufphysik und Plattformen ──
function curveValue(index, x) {
    return evaluateFunction(index === 1 ? p : p2, x);
}

function beginPlayerFall(altitude) {
    playerSupportedBlockId = null;
    playerCurveIndex = null;
    playerFallAltitude = altitude;
    playerFallVelocity = 0;
    playerLastFunctionProbeX = playerX;
}

// Kontakt an einer Kachelgrenze muss von der richtigen Seite ausgewertet werden.
// Die Füße können auf eine bündig anschließende Oberfläche wechseln, auch
// wenn der Körper wegen seiner Breite die Blockseite schon vorher berührt.
function terrainEdgeHeight(x,side){
    const i=side<0?Math.ceil(x)-1:Math.floor(x);
    if(i<viewXMin||i>=viewXMax)return null;
    const [a,b]=terrainColumn(i);return a+(b-a)*clamp(x-i,0,1);
}
function connectedGroundApproach(block,x,y){
    const left=block.x-.5,top=block.y+.5,eps=1e-6;
    if(playerFallAltitude!==null||playerCurveIndex!==null||playerSupportedBlockId!==null)return false;
    if(x>left+eps||x<left-PLAYER_HALF_WIDTH-eps)return false;
    const edgeY=terrainEdgeHeight(left,-1);
    return edgeY!==null&&Math.abs(edgeY-top)<eps&&Math.abs(y-terrainFloor(Math.min(x,left-eps)))<.025;
}
function groundContinuesFromEdge(edge,height,x){
    const right=terrainEdgeHeight(edge,1);
    return right!==null&&right>viewYMin+1e-7&&Math.abs(right-height)<1e-6&&terrainAt(x)!=='pit';
}
function updatePlayerBlockSupport(x, dt = 0, previousBaseY = null, previousX = x) {
    if (playerSlideBlockId !== null) {
        const slideBlock = activeBlocks().find(block => String(block.id) === String(playerSlideBlockId));
        if (!slideBlock || !blockOverlapsPlayerX(slideBlock, x))
            playerSlideBlockId = null;
    }
    // Ein Sturz kann auf einer tatsächlich konstruierten Brücke landen,
    // sofern deren Oberfläche von oben gekreuzt wird, nicht von unten.
    if (playerFallAltitude !== null) {
        const previousAltitude = playerFallAltitude;
        const stepTime = Math.max(0, dt);
        playerFallVelocity = Math.min(PLAYER_MAX_FALL_SPEED, playerFallVelocity + PLAYER_FALL_GRAVITY * stepTime);
        const terrain = terrainAt(x);
        const floor = terrainFloor(x);
        const rawAltitude=previousAltitude-playerFallVelocity*stepTime;
        const nextAltitude = Math.max(floor, rawAltitude);
        const blockLanding = activeBlocks()
            .filter(block => {
            const top = block.y + .5;
            return String(block.id) !== String(playerSlideBlockId) && blockOverlapsPlayerX(block, x) && previousAltitude >= top - .01 && nextAltitude <= top + .01;
        })
            .sort((a, b) => b.y - a.y)[0] || null;
        const bridgeLanding=IS_JUMP?null:fallingBridgeContact(previousX,x,previousAltitude,rawAltitude);
        const blockTime=blockLanding?Math.max(0,(previousAltitude-blockLanding.y-.5)/Math.max(1e-12,previousAltitude-rawAltitude)):Infinity;
        const groundTime=terrain!=='pit'&&rawAltitude<=floor?Math.max(0,(previousAltitude-floor)/Math.max(1e-12,previousAltitude-rawAltitude)):Infinity;
        if(bridgeLanding&&bridgeLanding.t<=Math.min(blockTime,groundTime)+1e-8){
            landingSound(true,playerFallVelocity);
            playerCurveIndex=bridgeLanding.index;playerSupportedBlockId=null;playerFallAltitude=null;playerFallVelocity=0;playerLastFunctionProbeX=x;return;
        }
        if (blockLanding) {
            landingSound(false,playerFallVelocity);
            playerSupportedBlockId = blockLanding.id;
            playerFallAltitude = null;
            playerFallVelocity = 0;
            playerCurveIndex = null;
            playerLastFunctionProbeX = x;
            return;
        }
        if (nextAltitude <= floor && terrain!=='pit') {
            landingSound(false,playerFallVelocity);
            playerFreeY=floor;
            playerFallAltitude = null;
            playerFallVelocity = 0;
            playerSupportedBlockId = null;
            playerCurveIndex = null;
            playerLastFunctionProbeX = x;
            return;
        }
        playerFallAltitude = nextAltitude;
        return;
    }
    const active = activeBlocks().find(block => String(block.id) === String(playerSupportedBlockId));
    if (active) {
        // Eine Blockoberseite bleibt eine reale Plattform, selbst wenn eine Funktion
        // darüber verläuft. Hinter der rechten Kante geht es auf einem Nachbarblock
        // weiter, auf einem passenden Graphen als Rutsche oder im freien Fall.
        const top = active.y + .5;
        if (x > active.x + .5) {
            const neighbour = activeBlocks().find(block => block !== active && Math.abs(block.y + .5 - top) < 1e-6 && x >= block.x - .5 && x <= block.x + .5 + 1e-9);
            if (neighbour) {
                playerSupportedBlockId = neighbour.id;
                return;
            }
            const slide = IS_JUMP ? null : slideCurveAt(x, top, active.x + .5);
            if (slide !== null) {
                playerSupportedBlockId = null;
                playerSlideBlockId = active.id;
                playerCurveIndex = slide;
                playerFallAltitude = null;
                playerFallVelocity = 0;
                playerLastFunctionProbeX = x;
                return;
            }
        }
        // Eine bündige Erdrampe oder ebene Erde beginnt an der Kante,
        // nicht erst wenn der gesamte Körper den Block verlassen hat.
        if(x>active.x+.5&&groundContinuesFromEdge(active.x+.5,top,x)){
            playerSupportedBlockId=null;playerSlideBlockId=active.id;playerFreeY=terrainFloor(x);
            playerFallVelocity=0;playerLastFunctionProbeX=x;return;
        }
        if (blockOverlapsPlayerX(active, x))
            return;
        beginPlayerFall(active.y + .5);
        updatePlayerBlockSupport(x, dt, previousBaseY, previousX);
        return;
    }
    if(playerCurveIndex===null){
        // Beim Überqueren der linken Blockkante zählt die ankommende
        // Erdoberfläche, nicht der Boden unter dem Block.
        const contact=activeBlocks().find(block=>{
            const edge=block.x-.5;
            return previousX<=edge+1e-8&&x>=edge-1e-8&&connectedGroundApproach(block,previousX,previousBaseY??playerFreeY);
        });
        if(contact){playerSupportedBlockId=contact.id;playerFallVelocity=0;playerLastFunctionProbeX=x;return;}
        const floor=terrainFloor(x);
        // Eine Schräge trägt die Figur kontinuierlich. Eine echte Stufe nach unten löst einen Fall aus.
        const change=floor-playerFreeY;
        if(change < -Math.max(.02,Math.abs(x-previousX)*1.05)){
            beginPlayerFall(playerFreeY);updatePlayerBlockSupport(x,dt,previousBaseY,previousX);return;
        }
        playerFreeY=floor;
    }
    const currentY = trajectoryY(x);
    const previousY = Number.isFinite(previousBaseY) ? previousBaseY : playerFreeY;
    if (!IS_JUMP && playerCurveIndex !== null) {
        const attachCandidate = activeBlocks().filter(block => String(block.id) !== String(playerSlideBlockId) && blockOverlapsPlayerX(block, x)).sort((a,b) => b.y - a.y).find(block => {
            const top = block.y + .5;
            const curve=playerCurveIndex===1?p:p2;
            const left=block.x-.5;
            if(curve && curve.m>0 && x>=left-1e-7 && x<=left+.22 && Math.abs(evaluateFunction(curve,left)-top)<1e-6)return true;
            return currentY < previousY && previousY >= top - .02 && currentY <= top + .02;
        });
        if (attachCandidate) {
            playerSupportedBlockId = attachCandidate.id;
            playerCurveIndex = null;
            playerFallAltitude = null;
            playerFallVelocity = 0;
            playerLastFunctionProbeX = x;
            return;
        }
    }
    // Eine Plattformlandung ist nur beim Abstieg möglich. Ohne diese Richtungsprüfung
    // konnte die Spielfigur unmittelbar nach dem Absprung wegen einer kleinen Y-Toleranz
    // wieder an derselben Blockoberkante festgesetzt werden.
    const descending = currentY < previousY - 1e-5;
    const candidates = descending ? activeBlocks().filter(block => {
        const top = block.y + .5;
        return String(block.id) !== String(playerSlideBlockId) && blockOverlapsPlayerX(block, x) && previousY >= top - .02 && currentY <= top + .02;
    }).sort((a, b) => b.y - a.y) : [];
    if (candidates.length) {
        playerSupportedBlockId = candidates[0].id;
        playerCurveIndex = null;
        playerFallAltitude = null;
        playerFallVelocity = 0;
        playerLastFunctionProbeX = x;
    }
}
function supportedBlockAt(x) {
    const block = activeBlocks().find(item => String(item.id) === String(playerSupportedBlockId));
    if (!block || !blockOverlapsPlayerX(block, x))
        return null;
    return block;
}
function trajectoryY(x) {
    if (playerArrivalAltitude !== null && Math.abs(x - playerX) < .001)
        return playerArrivalAltitude;
    if (playerFallAltitude !== null)
        return playerFallAltitude;
    const block = supportedBlockAt(x);
    if (block)
        return block.y + .5;
    if (playerCurveIndex !== null)
        return curveValue(playerCurveIndex, x);
    return playerFreeY;
}

// Laufvorhersage und tatsächliche Bewegung verwenden denselben Wasserfaktor.
const PLAYER_WALK_SPEED=.0025, PLAYER_WATER_SPEED_FACTOR=.75;
function playerWalkingSpeed(x,y){return PLAYER_WALK_SPEED*(basinAt(x,y+1e-6)?PLAYER_WATER_SPEED_FACTOR:1);}

function risingTerrainWallContact(fromX,toX,fromY,curveIndex,dt){
    if(toX<=fromX)return null;
    for(let edge=Math.floor(fromX)+1;edge<=Math.floor(toX);edge++){
        const left=terrainColumn(edge-1)[1],right=terrainColumn(edge)[0];
        if(right<=left+1e-7)continue;
        let y=fromY;
        if(playerFallAltitude!==null){
            const elapsed=dt*(edge-fromX)/(toX-fromX);
            y=fromY-Math.min(PLAYER_MAX_FALL_SPEED,playerFallVelocity+PLAYER_FALL_GRAVITY*elapsed)*elapsed;
        }else if(curveIndex!==null)y=curveValue(curveIndex,edge);
        else if(!supportedBlockAt(fromX)&&Math.abs(fromY-terrainFloor(fromX))<1e-6)y=left;
        if(y<right-.025)return {edge,y};
    }
    return null;
}

function allCoinsCollected() {
    return coins.length > 0 && coins.every(c => c.hit);
}
// Sterne werden entlang der ganzen in diesem Frame zurückgelegten Strecke geprüft,
// damit auch auf langsamen Geräten (große Zeitschritte) an steilen Stellen kein Stern übersprungen wird.
function updateCoins(previousX = playerX, previousY = trajectoryY(previousX)) {
    let newlyCollected = false;
    const span = playerX - previousX;
    const steps = Math.max(1, Math.ceil(Math.abs(span) / .01));
    const endY=trajectoryY(playerX);
    for (let i = 0; i <= steps; i++) {
        const probeX = previousX + span * i / steps;
        const probeY = previousY + (endY-previousY)*i/steps;
        coins.forEach(c => {
            if (!c.hit && Math.hypot(probeX - c.x, probeY - c.y) < STAR_RADIUS) {
                c.hit = true;
                newlyCollected = true;
            }
        });
    }
    if(newlyCollected){updateCoinCount();playSound('star');}
    if (newlyCollected && sandboxEditing)
        persistActiveContext();
    if (newlyCollected && allCoinsCollected() && level===0)
        status.innerHTML = '<span class="coinsDone">Alle Sterne eingesammelt! ⭐</span>';
}
function collidedWithPipe() {
    const playerHeight = trajectoryY(playerX);
    return pipes.find(pipe => pipe.height>terrainFloor(pipe.x)+.1 && playerHeight + PLAYER_HEADROOM > obstacleFootHeight(pipe) && Math.abs(playerX - pipe.x) < pipe.w / 2 + PLAYER_HALF_WIDTH && playerHeight <= pipe.height);
}
function collidedWithBlockUnderside(previousBaseY, currentBaseY, currentX) {
    if (playerFallAltitude !== null || !Number.isFinite(previousBaseY) || !Number.isFinite(currentBaseY))
        return null;
    if (currentBaseY <= previousBaseY + .00001)
        return null; // Kein Aufwärtskontakt.
    return activeBlocks().find(block => {
        if (String(block.id) === String(playerSupportedBlockId) || String(block.id) === String(playerSlideBlockId))
            return false;
        const curve=playerCurveIndex===1?p:playerCurveIndex===2?p2:null;
        if(curve&&curve.m>0&&currentX<=block.x-.5+1e-7&&Math.abs(evaluateFunction(curve,block.x-.5)-(block.y+.5))<1e-6)return false;
        const bottom = block.y - .5;
        const previousHead = previousBaseY + PLAYER_HEADROOM;
        const currentHead = currentBaseY + PLAYER_HEADROOM;
        return blockOverlapsPlayerX(block, currentX) &&
            previousHead < bottom - .015 && currentHead >= bottom - .015;
    }) || null;
}
function collidedWithBlockSide() {
    const baseY = trajectoryY(playerX);
    const headY = baseY + PLAYER_HEADROOM;
    const supported = supportedBlockAt(playerX);
    return activeBlocks().find(block => {
        if ((supported && String(supported.id) === String(block.id)) || String(block.id) === String(playerSlideBlockId))
            return false;
        const curve=playerCurveIndex===1?p:playerCurveIndex===2?p2:null;
        const left=block.x-.5;
        if(curve && curve.m>0 && playerX<=left+1e-7 && playerX>=left-PLAYER_HALF_WIDTH-1e-7 && Math.abs(evaluateFunction(curve,left)-(block.y+.5))<1e-6)return false;
        if(connectedGroundApproach(block,playerX,baseY))return false;
        const overlapsX = playerX + PLAYER_HALF_WIDTH > block.x - .5 && playerX - PLAYER_HALF_WIDTH < block.x + .5;
        const overlapsY = baseY < block.y + .5 - .02 && headY > block.y - .5 + .02;
        return overlapsX && overlapsY;
    });
}
