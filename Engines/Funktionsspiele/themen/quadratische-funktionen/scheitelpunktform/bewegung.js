// V46: Ein Sprung bleibt bis zur Landung an dieselbe Funktion gebunden.
// Kurven im freien Fall werden ignoriert. Bezugshöhe ist die tragende Fläche.
let takeoffX=null;
function updateCurveRideState(previousX,x){
    playerLastFunctionProbeX=x;
    if(playerFallAltitude!==null||x<=previousX)return;
    const floor=terrainFloor(x);
    if(playerCurveIndex!==null){
        const y=curveValue(playerCurveIndex,x);
        if(!Number.isFinite(y)){
            beginPlayerFall(trajectoryY(previousX));
        }else if(y<=floor){
            playerCurveIndex=null;
            playerFreeY=floor;
        }
        return;
    }
    const support=supportedBlockAt(previousX);
    if(!support && (terrainAt(previousX)==='pit'||Math.abs(floor-playerFreeY)>.02))return;
    const surface=t=>support?support.y+.5:terrainFloor(t);
    const candidates=[];
    for(const [index,c] of [[1,p],[2,p2]]){
        if(!c)continue;
        const y0=evaluateFunction(c,previousX), y1=evaluateFunction(c,x);
        if(!Number.isFinite(y0)||!Number.isFinite(y1)||y1<=y0||
           y0>surface(previousX)+1e-9||y1<=surface(x))continue;
        let lo=previousX,hi=x;
        for(let k=0;k<20;k++){
            const mid=(lo+hi)/2;
            if(evaluateFunction(c,mid)>surface(mid))hi=mid;else lo=mid;
        }
        candidates.push({index,x:hi,y:y1});
    }
    if(!candidates.length)return;
    const first=candidates.sort((a,b)=>a.x-b.x||b.y-a.y)[0];
    takeoffX=first.x;
    playerCurveIndex=first.index;
    playerSupportedBlockId=null;
    playerFallVelocity=0;
}
function recordTraversedCurve(previousX,x,previousIndex){
    if(!isHiddenPreviewMode())return;
    const index=previousIndex??playerCurveIndex;
    if(index===null){activeCurveTrailSegment=null;return;}
    if(!activeCurveTrailSegment||activeCurveTrailSegment.index!==index){
        activeCurveTrailSegment={index,fromX:previousIndex===null?takeoffX:previousX,toX:x};
        traversedCurveSegments.push(activeCurveTrailSegment);
    }
    activeCurveTrailSegment.toX=x;
    if(playerCurveIndex!==index)activeCurveTrailSegment=null;
}
