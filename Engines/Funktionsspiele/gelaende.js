// Gelände als Rasterprofil: jede Spalte besitzt eine linke und rechte Oberkante.
// Gleiche Höhen ergeben ganze Erdkacheln, ±1 eine schräge Kachel. -8 ist offen.
const BASIN_DEATH_Y = viewYMin;
const DEFAULT_WATER_SURFACE = 0;
let sandboxTerrain = {}, sandboxWater = [];
// ── Gelände, Wassergeometrie und Materialkontakt ──
function terrainColumn(i){
    const def=LEVELS[level];
    const edit=level===0?sandboxTerrain[i]:def?.terrain?.[i];
    if(edit)return edit;
    const basin=def?.basins?.find(b=>i>=b.from && i<b.to);
    const height=basin?(basin.swimmable?-2:BASIN_DEATH_Y):0;
    return [height,height];
}
function terrainFloor(x){const i=Math.max(viewXMin,Math.min(viewXMax-1,Math.floor(x)));const [a,b]=terrainColumn(i);return a+(b-a)*Math.max(0,Math.min(1,x-i));}
function terrainAt(x){return terrainFloor(x)<=BASIN_DEATH_Y+1e-8?'pit':'land';}
function terrainOnlySpans(h){
    const spans=[];
    for(let i=viewXMin;i<viewXMax;i++){
        const [a,b]=terrainColumn(i); let left=i,right=i+1;
        if(a>=h && b>=h)continue;
        if(a>=h)left=i+(h-a)/(b-a);
        if(b>=h)right=i+(h-a)/(b-a);
        if(right-left<1e-8)continue;
        const prev=spans[spans.length-1];
        // Eine Berührung an einer trockenen Spitze trennt die Becken.
        if(prev && Math.abs(prev.to-left)<1e-8 && left===i && a<h && terrainColumn(i-1)[1]<h)prev.to=right;
        else spans.push({from:left,to:right});
    }
    return spans;
}
const regularWaterSeeds=new Map();
function waterSeeds(){
    if(level===0)return sandboxWater;
    if(!regularWaterSeeds.has(level))regularWaterSeeds.set(level,(LEVELS[level]?.basins||[]).map(b=>({x:b.seedX??(b.from+b.to)/2,surface:b.surface??DEFAULT_WATER_SURFACE})));
    return regularWaterSeeds.get(level);
}
// Wasser ist eine zusammenhängende zweidimensionale Freifläche unterhalb
// des gewählten Pegels. Zerlegung in Trapeze an allen Gelände- und Objektkanten.
const WATER_EPS=1e-8;
function buildWaterObstacleRects(){
    const rects=blocks.filter(isWaterBlock).map(b=>({l:b.x-.5,r:b.x+.5,lo:b.y-.5,hi:b.y+.5}));
    for(const p of pipes){
        if(!isWaterPipe(p))continue;
        const base=terrainFloor(p.x);if(p.height<=base+.1)continue;
        const rim=p.height-Math.min(.84,(p.height-base)*.47);
        // Genau der grüne Rohrkörper und die breitere Lippe; Kopf und Blätter nicht.
        rects.push({l:p.x-p.w*.39,r:p.x+p.w*.39,lo:viewYMin,hi:rim-8/UNIT});
        rects.push({l:p.x-p.w/2,r:p.x+p.w/2,lo:rim-13/UNIT,hi:rim+2/UNIT});
    }
    return rects.filter(r=>r.hi>r.lo+WATER_EPS);
}
// Nur geometrisch relevante Eigenschaften gehören in den Schlüssel. Eine
// direkte Zustandsänderung (auch Undo, Reset, Blockbruch) wird dadurch erkannt.
let waterGeometrySnapshot=null;
function terrainGeometryKey(){return level===0?JSON.stringify(sandboxTerrain):'';}
function isWaterBlock(b){return !destroyedBlockIds.has(String(b.id))&&!b.dragInvalid;}
function isWaterPipe(p){return p.kind!=='cactus'&&!p.dragInvalid;}
// Schneller Vergleich mit dem letzten geometrischen Snapshot, ohne pro
// Abfrage neue Rechtecke, Filterlisten oder JSON-Strings anzulegen.
function sameWaterObjects(objects,snapshot,eligible,isPipe=false){
    let index=0;
    for(const object of objects){
        if(!eligible(object))continue;
        const previous=snapshot[index++];
        if(!previous||object.x!==previous.x||
            (isPipe?(object.w!==previous.w||object.height!==previous.height):object.y!==previous.y))return false;
    }
    return index===snapshot.length;
}
function getWaterGeometry(terrainKey=terrainGeometryKey()){
    const cached=waterGeometrySnapshot;
    if(cached&&cached.level===level&&cached.terrainKey===terrainKey&&
        sameWaterObjects(blocks,cached.blocks,isWaterBlock)&&sameWaterObjects(pipes,cached.pipes,isWaterPipe,true))return cached;
    const rects=buildWaterObstacleRects();
    const obstacleKey=JSON.stringify(rects);
    waterGeometrySnapshot={level,terrainKey,rects,obstacleKey,
        blocks:blocks.filter(isWaterBlock).map(({x,y})=>({x,y})),
        pipes:pipes.filter(isWaterPipe).map(({x,w,height})=>({x,w,height})),
        key:JSON.stringify([level,terrainKey,rects])};
    return waterGeometrySnapshot;
}
function waterObstacleRects(){return getWaterGeometry().rects;}
let waterGeometryCacheKey=null, waterGeometryCache=new Map(), basinCacheKey=null, basinCache=[];
let basinObstacleKey=null, basinRevision=0;
function waterRegionsAtHeight(h){
    const geometry=getWaterGeometry(), key=geometry.key;
    if(key!==waterGeometryCacheKey){waterGeometryCacheKey=key;waterGeometryCache.clear();}
    if(waterGeometryCache.has(h))return waterGeometryCache.get(h);
    const rects=geometry.rects.filter(r=>r.lo<h-WATER_EPS&&r.hi>viewYMin+WATER_EPS);
    const slabs=[],cells=[];
    for(let i=viewXMin;i<viewXMax;i++){
        const [a,b]=terrainColumn(i), slope=b-a, floor=x=>a+slope*(x-i);
        const edges=[i,i+1];
        const local=rects.filter(r=>r.l<i+1-WATER_EPS&&r.r>i+WATER_EPS);
        const add=x=>{if(x>i+WATER_EPS&&x<i+1-WATER_EPS)edges.push(x);};
        for(const r of local){add(r.l);add(r.r);}
        if(slope)for(const y of [h,...local.flatMap(r=>[r.lo,r.hi])])add(i+(y-a)/slope);
        edges.sort((a,b)=>a-b);
        for(let j=0;j<edges.length-1;j++){
            const l=edges[j],r=edges[j+1];if(r-l<WATER_EPS)continue;
            const m=(l+r)/2;
            const solids=local.filter(q=>q.l<m&&q.r>m).sort((a,b)=>a.lo-b.lo);
            const intervals=[];let bottom=viewYMin;
            for(const q of solids){if(q.lo>bottom+WATER_EPS)intervals.push([bottom,Math.min(h,q.lo)]);bottom=Math.max(bottom,q.hi);if(bottom>=h)break;}
            if(bottom<h)intervals.push([bottom,h]);
            const slab=[];
            for(const [lo,hi] of intervals){
                if(hi<=Math.max(lo,floor(m))+WATER_EPS)continue;
                const c={l,r,loL:Math.max(lo,floor(l)),loR:Math.max(lo,floor(r)),hi,idx:cells.length};
                c.loL=Math.min(hi,c.loL);c.loR=Math.min(hi,c.loR);cells.push(c);slab.push(c);
            }
            slabs.push({l,r,cells:slab});
        }
    }
    const parents=cells.map(c=>c.idx);
    function root(i){while(parents[i]!==i){parents[i]=parents[parents[i]];i=parents[i];}return i;}
    for(let i=1;i<slabs.length;i++){
        const a=slabs[i-1],b=slabs[i];if(Math.abs(a.r-b.l)>WATER_EPS)continue;
        for(const u of a.cells)for(const v of b.cells){
            if(Math.min(u.hi,v.hi)-Math.max(u.loR,v.loL)>WATER_EPS)parents[root(u.idx)]=root(v.idx);
        }
    }
    const groups=new Map();
    for(const c of cells){const id=root(c.idx);if(!groups.has(id))groups.set(id,[]);groups.get(id).push(c);}
    const regions=[...groups.values()].map(cs=>({from:Math.min(...cs.map(c=>c.l)),to:Math.max(...cs.map(c=>c.r)),surface:h,cells:cs,
        area:cs.reduce((a,c)=>a+(c.r-c.l)*(c.hi-(c.loL+c.loR)/2),0)}));
    waterGeometryCache.set(h,regions);return regions;
}
function cellBottom(c,x){return c.loL+(c.loR-c.loL)*Math.max(0,Math.min(1,(x-c.l)/(c.r-c.l)));}
function waterIntervalsAt(region,x){return region.cells.filter(c=>x>=c.l-WATER_EPS&&x<=c.r+WATER_EPS).map(c=>[cellBottom(c,x),c.hi]);}
function waterContains(region,x,y){
    if(x<region.from-WATER_EPS||x>region.to+WATER_EPS)return false;
    return region.cells.some(c=>x>=c.l-WATER_EPS&&x<=c.r+WATER_EPS&&
        y<c.hi-WATER_EPS&&y>=cellBottom(c,x)-WATER_EPS);
}
function waterRegionForSeed(x,h,allowDisplacement=false){
    const rs=waterRegionsAtHeight(h);
    // Der Klick setzt den Pegel; bevorzugt wird die freie Fläche an der Oberfläche.
    const at=rs.map(r=>({r,ys:waterIntervalsAt(r,x)})).filter(v=>v.ys.some(([lo,hi])=>hi-lo>WATER_EPS));
    if(at.length){at.sort((a,b)=>Math.max(...b.ys.map(y=>y[1]))-Math.max(...a.ys.map(y=>y[1])));return at[0].r;}
    if(!allowDisplacement)return null;
    // Wird ein vorhandener Saatpunkt von einem Objekt verdeckt, verdränge ihn
    // in die nächste freie Fläche derselben ursprünglichen Geländesenke.
    const span=terrainOnlySpans(h).find(r=>x>=r.from-WATER_EPS&&x<r.to-WATER_EPS);
    if(!span)return null;
    const candidates=rs.filter(r=>r.from<span.to-WATER_EPS&&r.to>span.from+WATER_EPS);
    candidates.sort((a,b)=>Math.max(a.from-x,x-a.to,0)-Math.max(b.from-x,x-b.to,0)||b.area-a.area);
    return candidates[0]||null;
}
const regularBasinKeys=new Map();
function basinsForLevel(){
    const seeds=waterSeeds();
    const terrainKey=terrainGeometryKey();
    // Nur die Sandbox verändert ihre Quellen. Für reguläre Level bleibt der
    // Schlüssel gleich, auch wenn ein Blockbruch eine neue Geometrie erzeugt.
    let key;
    if(level===0)key=JSON.stringify([level,terrainKey,seeds]);
    else{if(!regularBasinKeys.has(level))regularBasinKeys.set(level,JSON.stringify([level,terrainKey,seeds]));key=regularBasinKeys.get(level);}
    const geometry=seeds.length?getWaterGeometry(terrainKey):null;
    const rects=geometry?geometry.rects:[];
    const obstacleKey=geometry?geometry.obstacleKey:'[]';
    if(key===basinCacheKey&&obstacleKey===basinObstacleKey)return basinCache;
    const regions=new Map();
    for(const seed of seeds){
        const r=waterRegionForSeed(seed.x,seed.surface,true);if(!r)continue;
        if(!regions.has(r))regions.set(r,{...r,seeds:[]});regions.get(r).seeds.push({...seed});
    }
    // Bei wiederverbundenen Becken zählt der höhere gesetzte Pegel. Ein
    // darunter vollständig enthaltenes Becken darf nicht doppelt gerendert werden.
    const result=[];
    for(const r of [...regions.values()].sort((a,b)=>b.surface-a.surface)){
        const c=r.cells[0], x=(c.l+c.r)/2, y=(cellBottom(c,x)+c.hi)/2;
        const larger=result.find(q=>q.surface>r.surface+WATER_EPS&&waterContains(q,x,y));
        if(larger)larger.seeds.push(...r.seeds);else result.push(r);
    }
    result.reverse();
    // Bei geänderter Hindernisgeometrie den Zusammenhang vollständig neu prüfen.
    // Bleibt die Wasserform identisch, den bisherigen Hintergrund/Fische erhalten.
    const unchanged=key===basinCacheKey&&result.length===basinCache.length&&result.every((r,i)=>
        waterRenderKey(r)===waterRenderKey(basinCache[i])&&JSON.stringify(r.seeds)===JSON.stringify(basinCache[i].seeds));
    basinCacheKey=key;basinObstacleKey=obstacleKey;
    if(!unchanged){basinCache=result;basinRevision++;}
    return basinCache;
}
// Oberflächenmaterial unter einem aufliegenden Hindernis: Das Rohr verdrängt
// Wasser, aber macht den Boden nicht automatisch trocken. Die Färbung nutzt
// die tatsächlichen Wasserstände an den seitlichen Rändern des Festkörpers.
// Materialkontakt, keine zusätzliche Wasserfläche: ein Festkörper kann die
// direkte Benetzung einer Erdkante verdecken. Nur sein eigener Kontakt mit
// echtem Wasser zählt; keine Weitergabe durch eine trockene Blockkette.
const MATERIAL_PROBE=1e-6;
function waterAtPoint(regions,x,y){return regions.some(q=>waterContains(q,x,y));}
// Ein gemeinsames Kontaktprofil für verdeckte Boden- und Wandflächen.
// Die Oberseite zählt nur bei tatsächlich darüberliegendem Wasser, nicht
// bei einer bloßen Berührung mit der Wasseroberfläche.
// Ein einmal pro Geometrie aufgebautes Materialkontaktmodell. Es markiert
// Festkörper mit Wasser von oben, bündiger freier Oberkante oder einer
// vollständig benetzten Lage direkt an einer gegenüberliegenden Erdwand.
// Von dort kann Nässe senkrecht durch aufeinanderliegende Blöcke weitergegeben
// werden, aber niemals seitlich durch eine über den Pegel ragende Blockkette.
const materialContactCache=new WeakMap();
function submergedObstacleSet(regions,rects){
    const cached=materialContactCache.get(rects);
    if(cached?.regions===regions)return cached.wet;
    const e=MATERIAL_PROBE, wet=new Set(), waterline=new Set(), flush=new Set();
    const overlap=(a,b)=>Math.min(a.r,b.r)-Math.max(a.l,b.l)>WATER_EPS;
    const above=(a,b)=>b.hi>a.hi+WATER_EPS&&b.lo<=a.hi+WATER_EPS&&overlap(a,b);
    for(const r of rects){
        if(regions.some(q=>q.cells.some(c=>{
            const l=Math.max(r.l,c.l),right=Math.min(r.r,c.r);
            return right>l+WATER_EPS&&c.hi>r.hi+e&&Math.min(cellBottom(c,l),cellBottom(c,right))<=r.hi+e;
        })))wet.add(r);
        // Eine seitlich vollständig benetzte Lage direkt an einer Erdwand
        // ist auch unter einem höheren, aus dem Wasser ragenden Stapel nass.
        // Anders als bei einer breiten Staumauer liegt auf der Gegenseite
        // unmittelbar Erde, nicht ein weiterer trockener Festkörper.
        // Die Prüfung erfolgt auf Höhe der Oberkante dieser einzelnen Lage.
        const contactY=r.hi-e;
        const leftX=r.l-e,rightX=r.r+e;
        const earthAt=x=>x>viewXMin&&x<viewXMax&&terrainFloor(x)>=contactY;
        // Bei einer niedrigeren Nachbarstufe kann Wasser direkt über der
        // seitlichen Oberkante liegen, obwohl der Punkt darunter fest ist.
        const sideAt=x=>regions.some(q=>q.surface>=r.hi-e&&(waterContains(q,x,contactY)||waterContains(q,x,r.hi+e)));
        if((earthAt(leftX)&&sideAt(rightX))||(earthAt(rightX)&&sideAt(leftX)))wet.add(r);
        // Eine exakt bündige freie Oberkante ist ebenfalls nass, wenn Wasser
        // am selben Pegel seitlich anliegt. Eine darüberliegende trockene
        // Blocklage darf nicht als freie Oberkante missverstanden werden.
        if(rects.some(q=>q!==r&&above(r,q)))continue;
        const atLevel=regions.filter(q=>Math.abs(q.surface-r.hi)<=e);
        if(!atLevel.length)continue;
        flush.add(r);
        if(atLevel.some(q=>waterContains(q,r.l-e,r.hi-e)||waterContains(q,r.r+e,r.hi-e)))waterline.add(r);
    }
    // Benachbarte freie Oberkanten am selben Wasserpegel bilden eine Reihe.
    // Es bleibt ein reines Materialmerkmal; Wasserflächen werden nicht erweitert.
    let changed=true;
    while(changed){
        changed=false;
        for(const r of flush){
            if(waterline.has(r))continue;
            if([...waterline].some(q=>Math.abs(q.hi-r.hi)<=e&&(Math.abs(q.r-r.l)<=e||Math.abs(r.r-q.l)<=e))){waterline.add(r);changed=true;}
        }
    }
    for(const r of waterline)wet.add(r);
    // Kontakt über die Auflagefläche nach unten, auch bei versetzten Stapeln.
    // Keine bloße Punkt-/Eckberührung und keine horizontale Kettenreaktion.
    changed=true;
    while(changed){
        changed=false;
        for(const r of rects){
            if(!wet.has(r)&&[...wet].some(q=>above(r,q))){wet.add(r);changed=true;}
        }
    }
    materialContactCache.set(rects,{regions,wet});return wet;
}
function wetObstacleProfile(rect,y,regions,rects){
    if(y<rect.lo-WATER_EPS||y>rect.hi+WATER_EPS)return {left:false,right:false,top:false};
    const e=MATERIAL_PROBE;
    return {left:waterAtPoint(regions,rect.l-e,y),right:waterAtPoint(regions,rect.r+e,y),top:submergedObstacleSet(regions,rects).has(rect)};
}
function wetObstacleContact(rect,y,regions,rects){
    const c=wetObstacleProfile(rect,y,regions,rects);return c.left||c.right||c.top;
}
function coveredWetAt(x,y,regions,rects){
    return rects.some(r=>x>=r.l-WATER_EPS&&x<=r.r+WATER_EPS&&wetObstacleContact(r,y,regions,rects));
}
function groundSurfaceWet(x,height,regions,rects){
    const e=MATERIAL_PROBE,y=height+e;
    if(waterAtPoint(regions,x,y))return true;
    const covering=rects.filter(r=>r.lo<=y&&r.hi>y&&x>=r.l-WATER_EPS&&x<=r.r+WATER_EPS);
    if(!covering.length)return false;
    const submerged=submergedObstacleSet(regions,rects);
    if(covering.some(r=>submerged.has(r)))return true;
    for(const r of covering){
        const mid=(r.l+r.r)/2;
        const sideWet=px=>px>viewXMin&&px<viewXMax&&waterAtPoint(regions,px,Math.max(height,terrainFloor(px))+e);
        if(x<=mid+WATER_EPS&&sideWet(r.l-e))return true;
        if(x>=mid-WATER_EPS&&sideWet(r.r+e))return true;
    }
    return false;
}
function basinAt(x,y){const regions=basinsForLevel();for(let i=regions.length-1;i>=0;i--){const b=regions[i];if(y===undefined?waterIntervalsAt(b,x).some(([lo,hi])=>hi>lo+WATER_EPS):waterContains(b,x,y))return b;}return null;}
function basinBySeed(x){return basinsForLevel().find(b=>b.seeds.some(s=>s.x===x))||null;}
function seedInBasin(seed,b){return !!b&&b.seeds.some(s=>s.x===seed.x&&s.surface===seed.surface);}
