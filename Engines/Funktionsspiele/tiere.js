function waterWaveFrames(left,right,surface,closed=false){
    const count=Math.max(4,Math.ceil((right-left)/5));
    return Array.from({length:13},(_,frame)=>{
        const phase=2*Math.PI*frame/12;
        let d=`M${left} ${surface}`;
        for(let i=1;i<count;i++){
            const u=i/count, x=left+(right-left)*u;
            const envelope=Math.min(1,(x-left)/10,(right-x)/10);
            const dy=envelope*1.8*Math.sin((x-left)/12-phase);
            d+=` L${x.toFixed(3)} ${(surface+dy).toFixed(3)}`;
        }
        d+=` L${right} ${surface}`;
        return closed?d+` L${right} ${H} L${left} ${H} Z`:d;
    });
}
function drawAnimatedWaterPath(group,frames,attrs){
    const path=el('path',{...attrs,d:frames[0]},group);
    el('animate',{attributeName:'d',values:frames.join(';'),dur:'2.4s',repeatCount:'indefinite',calcMode:'linear'},path);
    return path;
}
// Dekorative Fische: zufällige, nicht wiederholte Wegpunkte und ein eigener
// Animationszyklus, unabhängig von Start, Pause und Spielphysik.
// ── Fischanimation und Wasserraumprüfung ──
let waterFish=[], waterFishRaf=0, waterFishLast=0;
function waterBasinArea(basin){return basin.area;}
// Flachster Boden über der gesamten Fischbreite bzw. dem gesamten Weg.
// Auch senkrechte Geländekanten werden von beiden Seiten berücksichtigt.
// Ein ganzer Fisch (nicht nur sein Mittelpunkt) muss im selben Wassergebiet liegen.
const waterBoundaryCache=new WeakMap();
function waterBoundaryCuts(basin){
    if(!waterBoundaryCache.has(basin)){
        waterBoundaryCache.set(basin,[...new Set(basin.cells.flatMap(c=>[c.l,c.r]))].sort((a,b)=>a-b));
    }
    return waterBoundaryCache.get(basin);
}
function waterRectangleFits(basin,x0,x1,y0,y1){
    const l=viewXMin+x0/UNIT,r=viewXMin+x1/UNIT,lo=viewYMax-y1/UNIT,hi=viewYMax-y0/UNIT;
    if(l<basin.from-WATER_EPS||r>basin.to+WATER_EPS)return false;
    const cuts=[l,...waterBoundaryCuts(basin).filter(x=>x>l&&x<r),r];
    for(let i=1;i<cuts.length;i++){
        const a=cuts[i-1],b=cuts[i];if(b-a<WATER_EPS)continue;
        if(!basin.cells.some(c=>c.l<=a+WATER_EPS&&c.r>=b-WATER_EPS&&c.hi>=hi-WATER_EPS&&Math.max(cellBottom(c,a),cellBottom(c,b))<=lo+WATER_EPS))return false;
    }
    return true;
}
function randomFishPoint(f){
    const x=f.left+Math.random()*(f.right-f.left);
    const intervals=waterIntervalsAt(f.basin,viewXMin+x/UNIT).filter(([lo,hi])=>(hi-lo)*UNIT>2*f.vertical+5);
    if(!intervals.length)return null;
    const [lo,hi]=intervals[Math.floor(Math.random()*intervals.length)];
    const top=Math.max(f.top,sy(hi)+f.vertical+2),bottom=sy(lo)-f.vertical;
    if(bottom<=top)return null;
    const y=top+Math.random()*(bottom-top);
    return waterRectangleFits(f.basin,x-f.margin,x+f.margin,y-f.vertical,y+f.vertical)?{x,y}:null;
}
function fishRouteFits(f,a,b){
    if(b.x<f.left||b.x>f.right||b.y<f.top)return false;
    const n=Math.max(1,Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)/8));
    for(let j=0;j<n;j++){
        const t=j/n,u=(j+1)/n;
        const x0=a.x+(b.x-a.x)*t,x1=a.x+(b.x-a.x)*u;
        const y0=a.y+(b.y-a.y)*t,y1=a.y+(b.y-a.y)*u;
        if(!waterRectangleFits(f.basin,Math.min(x0,x1)-f.margin,Math.max(x0,x1)+f.margin,Math.min(y0,y1)-f.vertical,Math.max(y0,y1)+f.vertical))return false;
    }
    return true;
}
function chooseFishWaypoint(f){
    const a={x:f.x,y:f.y};
    const minDx=Math.min(25,(f.right-f.left)*.28);
    // Eine leichte Vorliebe für die aktuelle Richtung verhindert nervöses Wenden.
    const preferred=Math.random()<.68?f.dir:-f.dir;
    let next=null;
    for(let k=0;k<100;k++){
        const q=randomFishPoint(f);if(!q)continue;
        const dx=q.x-a.x;
        if(k<45&&(Math.abs(dx)<minDx||Math.sign(dx)!==preferred))continue;
        if(k>=45&&k<80&&Math.abs(dx)<minDx)continue;
        if(k>=80&&Math.hypot(dx,q.y-a.y)<8)continue;
        if(fishRouteFits(f,a,q)){next=q;break;}
    }
    if(!next){f.route=null;f.retry=1.5;return;}
    const dx=next.x-a.x;
    // Bei rein vertikaler Bewegung bleibt die letzte Blickrichtung erhalten.
    if(Math.abs(dx)>.001)f.dir=Math.sign(dx);
    f.route={a,b:next,elapsed:0,duration:Math.max(2.0,Math.hypot(dx,next.y-a.y)/(14+Math.random()*14))};
    f.node.setAttribute('data-fish-direction',f.dir>0?'right':'left');
    f.shape.setAttribute('transform',`scale(${-f.dir*f.scale} ${f.scale})`);
}
function advanceWaterFish(dt){
    for(const f of waterFish){
        if(!f.route){f.retry=Math.max(0,(f.retry||0)-dt);if(!f.retry)chooseFishWaypoint(f);}
        const r=f.route;
        if(r){
            r.elapsed=Math.min(r.duration,r.elapsed+dt);
            const t=r.elapsed/r.duration;
            // Monotoner, sanfter Anlauf und Auslauf; Vorzeichen von dx bleibt konstant.
            const e=t*t*(3-2*t);
            f.x=r.a.x+(r.b.x-r.a.x)*e;f.y=r.a.y+(r.b.y-r.a.y)*e;
            if(t===1){f.route=null;f.retry=.12+Math.random()*.35;}
        }
        f.node.setAttribute('transform',`translate(${f.x} ${f.y})`);
    }
}
function animateWaterFish(now){
    waterFishRaf=0;
    const dt=waterFishLast?Math.min(.12,Math.max(0,(now-waterFishLast)/1000)):0;
    waterFishLast=now;
    advanceWaterFish(dt);
    if(waterFish.length)waterFishRaf=requestAnimationFrame(animateWaterFish);
}
function drawBasinFish(parent,basin){
    const area=waterBasinArea(basin);
    if(area<4-1e-8)return;
    const count=Math.min(8,1+Math.floor((area-4+1e-8)/4));
    const palettes=[['#ffd166','#f59e0b','#b45309'],['#7dd3fc','#38bdf8','#0369a1'],['#f9a8d4','#ec4899','#9d174d'],['#86efac','#22c55e','#166534'],['#c4b5fd','#8b5cf6','#5b21b6']];
    const colorOffset=Math.floor(Math.random()*palettes.length);
    for(let i=0;i<count;i++){
        const scale=.82+Math.random()*.38,margin=14*scale+2,vertical=5*scale+3;
        const f={basin,scale,margin,vertical,left:sx(basin.from)+margin,right:sx(basin.to)-margin,top:sy(basin.surface)+vertical+5,dir:Math.random()<.5?-1:1,route:null,retry:0};
        if(f.right<=f.left)continue;
        let q=null;for(let k=0;k<100&&!q;k++)q=randomFishPoint(f);
        if(!q)continue;
        f.x=q.x;f.y=q.y;
        f.node=el('g',{'data-water-fish':'1',opacity:.68+Math.random()*.18,transform:`translate(${f.x} ${f.y})`},parent);
        f.shape=el('g',{},f.node);
        const [body,tail,stroke]=palettes[(colorOffset+i)%palettes.length];
        el('path',{d:'M-8 0 C-5 -4 2 -4 7 0 C2 4 -5 4 -8 0 Z',fill:body,stroke,'stroke-width':1},f.shape);
        el('path',{d:'M7 0 L13 -4 L13 4 Z',fill:tail,stroke,'stroke-width':1},f.shape);
        el('circle',{cx:-3,cy:-.5,r:1,fill:'#111827'},f.shape);
        f.shape.setAttribute('transform',`scale(${-f.dir*scale} ${scale})`);
        chooseFishWaypoint(f);waterFish.push(f);
    }
    if(waterFish.length&&!waterFishRaf){waterFishLast=0;waterFishRaf=requestAnimationFrame(animateWaterFish);}
}
// Unabhängige Dekoration; keine Auswirkungen auf Spielphysik oder Sterne.
const BIRD_LEVELS=new Set([1,2,4,6,8,9,10]), BIRD_OFFSETS=[-.4,0,.4];
let birdFlock=null,birdLayer=null,birdRaf=0,birdLast=0;
const birdRand=(a,b)=>a+Math.random()*(b-a),birdEase=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
function disposeBirdFlock(){if(birdRaf)cancelAnimationFrame(birdRaf);birdRaf=0;birdLast=0;birdFlock=null;birdLayer?.remove();birdLayer=null;}
function birdGeometry(){return {blocks:activeBlocks(),water:basinsForLevel(),pipes:pipes.filter(p=>p.height>terrainFloor(p.x)+.1)};}
// Oberflächen und Luftvolumen getrennt prüfen: unter Überhängen bleibt Platz.
function birdSurfaces(x,g){return [terrainFloor(x),...g.blocks.filter(b=>Math.abs(x-b.x)<.5-1e-6).map(b=>b.y+.5)];}
function birdRoof(x,y,g,margin=.23){return g.blocks.some(b=>Math.abs(b.x-x)<.5+margin&&b.y-.5>=y-.015);}
function birdSpotValid(x,y,g,margin=.24){
 if(x-margin<viewXMin+.08||x+margin>viewXMax-.08||y<viewYMin+.5||y>6.1)return false;
 if(Math.abs(x-goalX)<margin+.07)return false;
 for(const dx of [-margin,0,margin])if(!birdSurfaces(x+dx,g).some(h=>Math.abs(h-y)<.015))return false;
 return birdVolumeClear(x-margin,x+margin,y,y+.44,g)&&!coins.some(c=>Math.abs(c.x-x)<.42&&Math.abs(c.y-y-.16)<.5);
}
function birdPerchValid(s,g){return !!s&&BIRD_OFFSETS.every(off=>birdSpotValid(s.x+off,s.y,g));}
function birdPerches(g=birdGeometry()){
 if(g.sites)return g.sites;
 const sites=[];
 for(let x=-1.15;x<=viewXMax-.72;x+=.15)for(const y of new Set(birdSurfaces(x,g))){
  const s={x,y};if(!birdPerchValid(s,g))continue;
  if(BIRD_OFFSETS.every(off=>birdSkyAccess({x:x+off,y},g)))sites.push(s);
 }
 return g.sites=sites;
}
function birdPlayerPosition(){const b=supportedBlockAt(playerX);return {x:playerX,y:!running&&!flagLowering&&!celebrationMode&&!attemptEnded&&!deathLocked&&playerFallAltitude===null&&playerArrivalAltitude===null?(b?b.y+.5:terrainFloor(playerX)):trajectoryY(playerX)};}
function birdDistance(s){const p=birdPlayerPosition();return Math.min(...BIRD_OFFSETS.map(dx=>Math.hypot(s.x+dx-p.x,s.y+.13-p.y-.32)));}
function chooseBirdPerch(sites,origin=null){let list=sites.filter(s=>birdDistance(s)>1.65&&(!origin||Math.abs(s.x-origin.x)>2));if(!list.length)list=sites.filter(s=>birdDistance(s)>1.3&&(!origin||Math.abs(s.x-origin.x)>.7));return list.length?list[Math.floor(Math.random()*list.length)]:null;}
function makeBird(parent,i){
 const palettes=[['#d3a06a','#94643f','#fff0d4'],['#a8b5c6','#66798f','#eaf0f8'],['#d6b6a4','#9a7564','#fff1e3'],['#b4b5a0','#74785c','#f5f0db']];
 const [body,wing,belly]=palettes[(birdFlock.color+i)%palettes.length],node=el('g',{'data-bird':i,'pointer-events':'none'},parent),shape=el('g',{},node);
 const feet=el('g',{stroke:'#8b583d','stroke-width':1.35,'stroke-linecap':'round',fill:'none'},shape);
 el('path',{d:'M-2 -5 L-3 0 h3 M2 -5 L3 0 h3'},feet);
 el('path',{d:'M-6 -7 L-13 -11 L-10 -4 L-5 -4 Z',fill:wing,stroke:'#655249','stroke-width':.8},shape);
 el('ellipse',{cx:-1,cy:-7,rx:7.5,ry:5.6,fill:body,stroke:'#655249','stroke-width':.95},shape);
 el('ellipse',{cx:1.4,cy:-5.7,rx:5,ry:3.4,fill:belly},shape);
 const flap=el('path',{fill:wing,stroke:'#655249','stroke-width':.8,'stroke-linejoin':'round'},shape);
 el('circle',{cx:5,cy:-11.5,r:4.5,fill:body,stroke:'#655249','stroke-width':.9},shape);
 el('path',{d:'M9 -12 L13 -10 L9 -9 Z',fill:'#e5a346',stroke:'#a26e35','stroke-width':.65},shape);
 el('circle',{cx:6.3,cy:-12.5,r:1.05,fill:'#27323a'},shape);
 return {node,shape,feet,flap,scale:birdRand(.79,.90),dir:Math.random()<.5?-1:1,phase:birdRand(0,6.28),nextHop:birdRand(.55,2.2),hop:null,dx:0,x:0,y:0};
}
function paintBird(b,x,y,air=false,time=0,walking=false){
 if(b.x!==x||b.y!==y||!b.node.hasAttribute('transform'))b.node.setAttribute('transform',`translate(${sx(x)} ${sy(y)})`);b.x=x;b.y=y;const shapeTransform=`scale(${b.dir*b.scale} ${b.scale})`;if(b.shape.getAttribute('transform')!==shapeTransform)b.shape.setAttribute('transform',shapeTransform);const opacity=air?'0.12':'1';if(b.feet.getAttribute('opacity')!==opacity)b.feet.setAttribute('opacity',opacity);
 const stride=walking?Math.sin(time*28+b.phase)*2.8:0;
 b.feet.firstElementChild.setAttribute('d',`M-2 -5 L${-3+stride} ${-Math.max(0,stride)*.45} h3 M2 -5 L${3-stride} ${-Math.max(0,-stride)*.45} h3`);
 const w=Math.sin(time*19+b.phase);b.flap.setAttribute('d',air?`M-4 -8 Q-9 ${-9+w*10} -14 ${-12+w*12} Q-9 -4 0 -7 Z`:'M-5 -9 Q-11 -8 -7 -4 Q-1 -4 1 -9 Z');b.node.setAttribute('data-bird-airborne',air?'1':'0');b.node.setAttribute('data-bird-walking',walking?'1':'0');
}
// Eine zusammenhängende kubische Flugkurve, ohne getrennte Aufstiegs-/Quer-/Abstiegsphase.
// Die zeitliche Ease-in-out-Abbildung lässt Start und Landung sanft auslaufen.
function birdCurvePoint(c,t){
 if(c.points){const d=t*c.length;let lo=1,hi=c.points.length-1;while(lo<hi){const mid=(lo+hi)>>1;if(c.distances[mid]<d)lo=mid+1;else hi=mid;}const i=lo,a=c.points[i-1],b=c.points[i],f=(d-c.distances[i-1])/Math.max(1e-9,c.distances[i]-c.distances[i-1]);return {x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f};}
 const v=1-t,a=v*v*v,b=3*v*v*t,d=3*v*t*t,e=t*t*t;return {x:a*c[0].x+b*c[1].x+d*c[2].x+e*c[3].x,y:a*c[0].y+b*c[1].y+d*c[2].y+e*c[3].y};
}
// Bodenkontakt ist zulässig. Nur das tatsächliche Hindernisvolumen sperrt den Flug.
function birdVolumeClear(lo,hi,bottom,top,g){
 if(lo<viewXMin+.015||hi>viewXMax-.015||bottom<viewYMin+.2||top>viewYMax-.015)return false;
 if(Math.max(terrainFloor(lo),terrainFloor(hi))>bottom+.015)return false;
 for(let k=Math.ceil(lo);k<=hi;k++)if(Math.max(terrainColumn(k-1)[1],terrainColumn(k)[0])>bottom+.015)return false;
 if(g.blocks.some(o=>lo<o.x+.5-1e-6&&hi>o.x-.5+1e-6&&o.y+.5>bottom+.015&&o.y-.5<top-.005))return false;
 if(g.pipes.some(p=>lo<p.x+p.w/2+.055&&hi>p.x-p.w/2-.055&&p.height+(p.kind==='cactus'?.04:.65)>bottom+.015&&terrainFloor(p.x)<top))return false;
 for(const x of [lo,(lo+hi)/2,hi])if(waterAtPoint(g.water,x,bottom+.025))return false;
 return true;
}
function birdBufferedClear(q,g,pad=.22){return birdVolumeClear(q.x-.18-pad,q.x+.18+pad,q.y-pad,q.y+.30+pad,g);}
function birdSafeSweep(a,b,g,margin=.22){const length=Math.hypot(b.x-a.x,b.y-a.y),n=Math.max(2,Math.ceil(length/.10));for(let i=0;i<=n;i++){const t=i/n,q={x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t};if(!birdBufferedClear(q,g,margin))return false;}return birdSweepClear(a,b,g);}
function birdAirClear(q,g){return birdVolumeClear(q.x-.18,q.x+.18,q.y,q.y+.30,g);}
function birdSweepClear(a,b,g){return birdVolumeClear(Math.min(a.x,b.x)-.18,Math.max(a.x,b.x)+.18,Math.min(a.y,b.y),Math.max(a.y,b.y)+.30,g);}
// Zusammenhängendes Wegenetz der freien Luft. Geschlossene Hohlräume bleiben ausgeschlossen.
function birdAirGrid(g){
 if(g.airGrid)return g.airGrid;
 const step=.25,x0=viewXMin+.25,y0=viewYMin+.5,nx=Math.floor((viewXMax-.25-x0)/step)+1,ny=Math.floor((viewYMax-.5-y0)/step)+1;
 const nodes=Array.from({length:nx*ny},(_,i)=>({x:x0+(i%nx)*step,y:y0+Math.floor(i/nx)*step,links:[],sky:false}));
 for(const n of nodes){n.valid=birdAirClear(n,g);n.clearance=n.valid?(birdBufferedClear(n,g,.30)?0:birdBufferedClear(n,g,.16)?1:3):9;}
 for(let i=0;i<nodes.length;i++)if(nodes[i].valid){for(const [dx,dy] of [[1,0],[0,1],[1,1],[-1,1]]){
  const x=i%nx+dx,y=Math.floor(i/nx)+dy;if(x<0||x>=nx||y>=ny)continue;const j=y*nx+x;
  if(nodes[j].valid&&birdSweepClear(nodes[i],nodes[j],g)){nodes[i].links.push(j);nodes[j].links.push(i);}
 }}
 const queue=[];for(let i=(ny-1)*nx;i<nodes.length;i++)if(nodes[i].valid){nodes[i].sky=true;queue.push(i);}
 for(let k=0;k<queue.length;k++)for(const j of nodes[queue[k]].links)if(!nodes[j].sky){nodes[j].sky=true;queue.push(j);}
 return g.airGrid={nodes,step,x0,y0,nx,ny};
}
function birdGridNeighbors(q,g){const grid=birdAirGrid(g),{nodes,step,x0,y0,nx,ny}=grid,ix=Math.round((q.x-x0)/step),iy=Math.round((q.y-y0)/step),out=[];
 for(let y=Math.max(0,iy-3);y<=Math.min(ny-1,iy+3);y++)for(let x=Math.max(0,ix-3);x<=Math.min(nx-1,ix+3);x++){const i=y*nx+x,n=nodes[i];if(n.sky&&Math.hypot(n.x-q.x,n.y-q.y)<=.76&&birdSweepClear(q,n,g))out.push(i);}
 return out.sort((a,b)=>Math.hypot(nodes[a].x-q.x,nodes[a].y-q.y)-Math.hypot(nodes[b].x-q.x,nodes[b].y-q.y));
}
function birdSkyAccess(q,g){return birdSweepClear(q,{x:q.x,y:viewYMax-.5},g)||birdGridNeighbors(q,g).length>0;}
function birdGridCorners(a,z,g){
 const grid=birdAirGrid(g),nodes=grid.nodes,starts=birdGridNeighbors(a,g),ends=new Set(birdGridNeighbors(z,g));if(!starts.length||!ends.size)return null;
 const prev=new Int32Array(nodes.length).fill(-2),dist=new Float64Array(nodes.length).fill(Infinity),heap=[];
 const push=(id,cost)=>{let k=heap.length;heap.push({id,cost});while(k){const p=(k-1)>>1;if(heap[p].cost<=cost)break;heap[k]=heap[p];k=p;}heap[k]={id,cost};};
 const pop=()=>{const head=heap[0],tail=heap.pop();if(heap.length){let k=0;while(k*2+1<heap.length){let j=k*2+1;if(j+1<heap.length&&heap[j+1].cost<heap[j].cost)j++;if(heap[j].cost>=tail.cost)break;heap[k]=heap[j];k=j;}heap[k]=tail;}return head;};
 for(const i of starts){dist[i]=Math.hypot(nodes[i].x-a.x,nodes[i].y-a.y)*(1+.9*nodes[i].clearance);prev[i]=-1;push(i,dist[i]);}let end=-1,best=Infinity;
 while(heap.length){const {id:i,cost}=pop();if(cost!==dist[i])continue;if(cost>best)break;if(ends.has(i)){const total=cost+Math.hypot(nodes[i].x-z.x,nodes[i].y-z.y)*(1+.9*nodes[i].clearance);if(total<best){best=total;end=i;}}for(const j of nodes[i].links){if(!nodes[j].sky)continue;const d=cost+Math.hypot(nodes[j].x-nodes[i].x,nodes[j].y-nodes[i].y)*(1+1.6*(nodes[i].clearance+nodes[j].clearance)/2);if(d<dist[j]){dist[j]=d;prev[j]=i;push(j,d);}}}
 if(end<0)return null;
 const raw=[z];for(let i=end;i!==-1;i=prev[i])raw.push(nodes[i]);raw.push(a);raw.reverse();
 const corners=[a];for(let i=0;i<raw.length-1;){let j=raw.length-1;while(j>i+1&&!birdSafeSweep(raw[i],raw[j],g,.18))j--;corners.push(raw[j]);i=j;}
 return corners;
}
function birdRoundedRoute(corners,g){
 corners=corners.filter((q,i)=>{if(i===0||i===corners.length-1)return true;const p=corners[i-1],r=corners[i+1];return Math.abs((q.x-p.x)*(r.y-q.y)-(q.y-p.y)*(r.x-q.x))>1e-7;});
 const a=corners[0],z=corners[corners.length-1];
 const points=[a];const lerp=(p,q,t)=>({x:p.x+(q.x-p.x)*t,y:p.y+(q.y-p.y)*t});
 for(let i=1;i<corners.length-1;i++){
  const p=corners[i-1],q=corners[i],r=corners[i+1];let rounded=false;
  for(const k of [.45,.34,.24,.12,.05]){const u=lerp(q,p,k),v=lerp(q,r,k),arc=[u];for(let j=1;j<=12;j++){const t=j/12;arc.push(lerp(lerp(u,q,t),lerp(q,v,t),t));}
   if(birdSweepClear(points[points.length-1],u,g)&&arc.every((n,j)=>j===0||birdSweepClear(arc[j-1],n,g))){points.push(...arc);rounded=true;break;}}
  if(!rounded)points.push(q);
 }
 points.push(z);if(points.some((p,i)=>i&&!birdSweepClear(points[i-1],p,g)))return null;
 const distances=[0];for(let i=1;i<points.length;i++)distances.push(distances[i-1]+Math.hypot(points[i].x-points[i-1].x,points[i].y-points[i-1].y));return {points,distances,length:distances[distances.length-1]};
}
function birdGridRoute(a,z,g){
 const corners=birdGridCorners(a,z,g);return corners?birdRoundedRoute(corners,g):null;
}
// Bei Überhängen nach Möglichkeit erst in den freien Himmel steigen.
function birdScenicGridRoute(a,z,g,lift){
 const high=Math.min(viewYMax-.7,Math.max(a.y,z.y)+lift);
 const mid=(a.x+z.x)/2,dx=z.x-a.x;
 for(const y of [high,high-.65,high-1.25]){
  if(y<Math.max(a.y,z.y)+.85)continue;
  for(const x of [mid,mid+dx*.22,mid-dx*.22,a.x,z.x]){
   const q={x,y};if(!birdAirClear(q,g)||!birdSkyAccess(q,g))continue;
   const first=birdGridCorners(a,q,g);if(!first)continue;
   const second=birdGridCorners(q,z,g);if(!second)continue;
   const path=birdRoundedRoute([...first,...second.slice(1)],g);if(path)return path;
  }
 }
 return birdGridRoute(a,z,g);
}
function birdFlightCurve(a,z,g,variation=1){
 const dx=z.x-a.x,dist=Math.abs(dx),base=Math.min(4.6,(2.65+.20*dist)*variation);
 if(birdRoof(a.x,a.y,g)||birdRoof(z.x,z.y,g))return birdScenicGridRoute(a,z,g,base*.86);
 // Großzügige, unterschiedlich hohe Bögen; bei Hindernissen die Schulter oder Höhe anpassen.
 for(const lift of [base,base+.65,base+1.4,base+2.3,base+3.5,base+4.8,base+6.2,base+7.8,base-.65,base-1.3,base-1.95].filter(h=>h>.45)){
  for(const [startShoulder,endShoulder] of [[.22,.22],[.12,.12],[.055,.055],[.015,.015],[0,0],[-.06,.08],[.08,-.06],[-.06,-.06],[-.14,.02],[.02,-.14],[-.14,-.14]]){
   const c=[a,{x:a.x+dx*startShoulder,y:a.y+lift},{x:z.x-dx*endShoulder,y:z.y+lift},z];
   let valid=true,prev=a;const samples=Math.max(180,Math.ceil(dist*65));
   for(let i=1;i<=samples;i++){const q=birdCurvePoint(c,i/samples);const margin=.24*Math.min(1,Math.hypot(q.x-a.x,q.y-a.y)/.75,Math.hypot(q.x-z.x,q.y-z.y)/.75);if(!birdBufferedClear(q,g,margin)||!birdSweepClear(prev,q,g)){valid=false;break;}prev=q;}
   if(valid)return c;
  }
 }
 return birdScenicGridRoute(a,z,g,base*.86);
}
function makeBirdRoute(f,target,reason){
 const variation=birdRand(.9,1.18),origins=f.birds.map(b=>({x:b.x,y:b.y})),paths=origins.map((a,i)=>birdFlightCurve(a,{x:target.x+BIRD_OFFSETS[i],y:target.y},f.geometry,variation));
 if(paths.some(c=>!c))return null;
 const dist=Math.max(...paths.map(c=>{if(c.points)return c.length;let length=0,prev=birdCurvePoint(c,0);for(let i=1;i<=32;i++){const q=birdCurvePoint(c,i/32);length+=Math.hypot(q.x-prev.x,q.y-prev.y);prev=q;}return length;}));
 return {to:target,origins,paths,start:f.time,duration:Math.min(6.8,2.15+.24*dist)*birdRand(.93,1.08),reason,checked:false};
}
function findBirdRoute(f,origin,reason,allowNearOrigin=false){
 const sites=birdPerches(f.geometry),preferred=chooseBirdPerch(sites,origin);
 const candidates=sites.filter(s=>birdDistance(s)>1.3&&(!origin||Math.abs(s.x-origin.x)>.7));
 // Zufällige Reihenfolge, aber bevorzugt einen deutlich anderen Platz.
 const shuffled=candidates.map(s=>({s,k:Math.random()})).sort((a,b)=>a.k-b.k).map(v=>v.s);
 const alternatives=allowNearOrigin?sites.filter(s=>birdDistance(s)>1.3):[];
 for(const target of [preferred,...shuffled,...alternatives])if(target){const route=makeBirdRoute(f,target,reason);if(route)return route;}
 return null;
}
function startBirdFlight(f,reason){
 const route=findBirdRoute(f,f.site,reason,!birdPerchValid(f.site,f.geometry));
 if(!route){f.retryAt=f.time+2;return false;}
 f.flight=route;for(const b of f.birds)b.hop=null;
 f.layer.setAttribute('data-bird-state','flying');f.layer.setAttribute('data-bird-flight-reason',reason);return true;
}
function birdCurrentDistance(f){const p=birdPlayerPosition();return Math.min(...f.birds.map(b=>Math.hypot(b.x-p.x,b.y+.13-p.y-.32)));}
function birdGroundTarget(f,b,i){
 const anchor=f.site.x+BIRD_OFFSETS[i],y=f.site.y,current=anchor+b.dx;
 // Jeder Vogel darf seinen Platz verlassen, aber nicht durch einen Nachbarn,
 // über eine Kante oder in Wasser, Sterne und Hindernisse laufen.
 const others=f.birds.filter(q=>q!==b).map(q=>{const j=f.birds.indexOf(q),a=f.site.x+BIRD_OFFSETS[j];return [Math.min(q.x,a+(q.hop?.to??q.dx)),Math.max(q.x,a+(q.hop?.to??q.dx))];});
 const canReach=x=>{const lo=Math.min(current,x),hi=Math.max(current,x);if(others.some(([l,r])=>hi>l-.30&&lo<r+.30))return false;const n=Math.max(1,Math.ceil((hi-lo)/.035));for(let j=0;j<=n;j++)if(!birdSpotValid(lo+(hi-lo)*j/n,y,f.geometry,.19))return false;return true;};
 const sign=Math.random()<.5?-1:1,candidates=[];
 for(const d of [sign,-sign])for(const distance of [birdRand(.34,.59),birdRand(.19,.32),.13,.085]){const target=Math.max(-.62,Math.min(.62,b.dx+d*distance));if(Math.abs(target-b.dx)>.055&&canReach(anchor+target))candidates.push(target);}
 return candidates.length?candidates[0]:null;
}
function tickBirdFlock(dt){
 const f=birdFlock;if(!f)return;f.time+=dt;
 const key=activeBlocks().map(b=>b.id).join(',');if(key!==f.key){f.geometry=birdGeometry();f.key=key;}
 const g=f.geometry;
 if(!f.flight){const invalid=!birdPerchValid(f.site,g)||f.birds.some((b,i)=>!birdSpotValid(f.site.x+BIRD_OFFSETS[i]+b.dx,f.site.y,g,.19)),near=!appearanceAnimating&&!deathLocked&&birdCurrentDistance(f)<1.22;
  if(f.time>=f.retryAt&&(invalid||near||f.time>=f.nextFlight))startBirdFlight(f,invalid?'support':near?'player':'random');
  if(invalid&&!f.flight){f.layer.setAttribute('visibility','hidden');return;}
  f.layer.removeAttribute('visibility');}
 if(f.flight){
  const r=f.flight;
  const elapsed=f.time-r.start,invalidTarget=!birdPerchValid(r.to,g);
  if(r.brake){
   const b=r.brake,u=Math.min(1,Math.max(0,(f.time-b.start)/b.duration)),e=u*(2-u);
   f.birds.forEach((v,i)=>{const t=b.progress[i]+(b.end[i]-b.progress[i])*e,q=birdCurvePoint(r.paths[i],birdEase(t));if(Math.abs(q.x-v.x)>.001)v.dir=Math.sign(q.x-v.x);paintBird(v,q.x,q.y,true,f.time);});
   if(u>=1){f.flight=b.alt;f.flight.start=f.time;f.layer.setAttribute('data-bird-state','flying');f.layer.setAttribute('data-bird-flight-reason','redirect');}
   return;
  }
  // Recheck throughout the approach, not only once at 70%. Continue the
  // existing trajectory while braking; the new route starts from rest.
  if((elapsed>=r.duration*.30&&f.time>=(r.nextCheck??0))||invalidTarget){
   r.nextCheck=f.time+.18;
   if(invalidTarget||birdDistance(r.to)<1.40){
    const progress=f.birds.map((_,i)=>Math.max(0,Math.min(1,(f.time-r.start-i*.10)/r.duration)));
    const duration=Math.max(.08,Math.min(.62,2*r.duration*Math.max(0,1-Math.max(...progress))));
    const end=progress.map(t=>Math.min(1,t+duration/(2*r.duration)));
    const virtual={...f,time:f.time+duration,birds:f.birds.map((v,i)=>({...v,...birdCurvePoint(r.paths[i],birdEase(end[i]))}))};
    const alt=findBirdRoute(virtual,r.to,'redirect',invalidTarget);
    if(alt){
        r.brake={start:f.time,duration,progress,end,alt};
        f.birds.forEach((v,i)=>{const q=birdCurvePoint(r.paths[i],birdEase(progress[i]));if(Math.abs(q.x-v.x)>.001)v.dir=Math.sign(q.x-v.x);paintBird(v,q.x,q.y,true,f.time);});
        f.layer.setAttribute('data-bird-state','braking');return;
    }
    // If no alternate route is available, retain the valid approach and
    // retry shortly. A removed perch is handled by the support check below.
   }
  }
  let finished=true;
  f.birds.forEach((b,i)=>{const t=Math.max(0,Math.min(1,(f.time-r.start-i*.10)/r.duration));if(t<1)finished=false;const c=r.paths[i],q=birdCurvePoint(c,birdEase(t));if(Math.abs(q.x-b.x)>.001)b.dir=Math.sign(q.x-b.x);paintBird(b,q.x,q.y,t>0&&t<1,f.time);});
  if(finished){f.site=r.to;f.flight=null;f.nextFlight=f.time+birdRand(60,90);f.retryAt=f.time+.7;for(const b of f.birds){b.dx=0;b.hop=null;b.nextHop=f.time+birdRand(.55,2.2);}f.layer.setAttribute('data-bird-state','resting');if(!birdPerchValid(f.site,g)){f.retryAt=f.time;startBirdFlight(f,'support');}}
  return;
 }
 f.birds.forEach((b,i)=>{
  if(!b.hop&&f.time>=b.nextHop){const target=birdGroundTarget(f,b,i);if(target!==null){const distance=Math.abs(target-b.dx);b.hop={start:f.time,from:b.dx,to:target,duration:Math.max(.32,.14+distance/birdRand(.52,.80)),jump:Math.random()<.28};b.dir=Math.sign(target-b.dx)||b.dir;}else{if(Math.random()<.3)b.dir*=-1;b.nextHop=f.time+birdRand(.55,1.6);}}
  let height=0,walking=false;if(b.hop){const h=b.hop,t=Math.min(1,(f.time-h.start)/h.duration);b.dx=h.from+(h.to-h.from)*birdEase(t);height=h.jump?.13*Math.sin(Math.PI*t):.012*Math.abs(Math.sin(t*Math.PI*3));walking=!h.jump&&t<1;if(t>=1){b.hop=null;b.nextHop=f.time+birdRand(.65,2.7);}}
  paintBird(b,f.site.x+BIRD_OFFSETS[i]+b.dx,f.site.y+height,false,f.time,walking);
 });
}
function animateBirdFlock(now){birdRaf=0;if(!birdFlock||!birdLayer?.isConnected)return;const dt=birdLast?Math.min(.10,Math.max(0,(now-birdLast)/1000)):0;if(!birdLast||now-birdLast>=28){birdLast=now;if(!document.hidden&&!paused)tickBirdFlock(dt);}birdRaf=requestAnimationFrame(animateBirdFlock);}
function initializeBirdFlock(){
 disposeBirdFlock();if(!BIRD_LEVELS.has(level))return;
 const geometry=birdGeometry(),sites=birdPerches(geometry),ground=sites.filter(s=>Math.abs(terrainFloor(s.x)-s.y)<.015),site=chooseBirdPerch(ground)||chooseBirdPerch(sites);if(!site)return;
 birdLayer=el('g',{'data-scene-layer':'birds','data-bird-state':'resting','pointer-events':'none','aria-hidden':'true'},svg);svg.insertBefore(birdLayer,graphSceneLayer);
 birdFlock={layer:birdLayer,site,geometry,key:geometry.blocks.map(b=>b.id).join(','),birds:[],color:Math.floor(Math.random()*4),time:0,nextFlight:birdRand(60,90),retryAt:0,flight:null};
 birdFlock.birds=BIRD_OFFSETS.map((_,i)=>makeBird(birdLayer,i));birdFlock.birds.forEach((b,i)=>paintBird(b,site.x+BIRD_OFFSETS[i],site.y));tickBirdFlock(0);birdRaf=requestAnimationFrame(animateBirdFlock);
}

// ── Statischer Szenenaufbau: Hintergrund, Wasser, Material, Achsen ──

function clearStorkTransport(){storkFlight=null;storkReturned=false;cancelStorkReturn();storkIdleLayer?.remove();storkIdleLayer=null;}
function cancelStorkReturn(){if(storkReturnRaf)cancelAnimationFrame(storkReturnRaf);storkReturnRaf=0;storkReturn=null;}
function beginStorkReturn(state=null){cancelStorkReturn();storkReturn=state||{elapsed:0,last:0,duration:5400};storkReturn.last=0;storkReturnRaf=requestAnimationFrame(tickStorkReturn);}
function tickStorkReturn(now){storkReturnRaf=0;if(!storkReturn||level!==STORK_LEVEL||!storkReturned)return;const f=storkReturn,dt=f.last?Math.min(50,now-f.last):0;f.last=now;if(!paused&&!document.hidden)f.elapsed+=dt;if(f.elapsed>=f.duration){cancelStorkReturn();storkIdleLayer?.remove();storkIdleLayer=null;return;}drawReturningStork();storkReturnRaf=requestAnimationFrame(tickStorkReturn);}
function drawReturningStork(){if(!storkReturn)return;const t=birdEase(clamp(storkReturn.elapsed/storkReturn.duration,0,1)),x=(viewXMax+1.6)*t,y=terrainFloor(0)+.78+(6.7-terrainFloor(0)-.78)*Math.sin(Math.PI*t*.5);if(!storkIdleLayer?.isConnected){storkIdleLayer=el('g',{'data-stork-idle':'1','pointer-events':'none'},svg);svg.insertBefore(storkIdleLayer,dynamicSceneLayer);}storkIdleLayer.replaceChildren();storkArt(storkIdleLayer,x,y,true,1,false);}
function discardFailedStorkProgress(){if(level===STORK_LEVEL&&storkReturned&&deathLocked){storkReturned=false;cancelStorkReturn();storkIdleLayer?.remove();storkIdleLayer=null;coins.forEach(c=>c.hit=false);easterEggActivated=false;eggBonusRevealed=0;clearEggRockets();updateCoinCount();}}
function maybeStartStorkTransport(y){if(level!==STORK_LEVEL||storkReturned||storkFlight||playerFallAltitude!==null)return false;const b=activeBlocks().find(q=>q.id==='L10-block-3');if(!b||Math.abs(y-(b.y+.5))>.035||playerX<b.x-.12||playerX>b.x+.5)return false;storkFlight={x:playerX,y,elapsed:0,duration:4100};running=false;playerCurveIndex=null;playerSupportedBlockId=null;playerArrivalAltitude=y;status.textContent='Der Storch bringt dich zurück. Deine Sterne bleiben erhalten!';playSound('flag');updateMainControlState();return true;}
function advanceStorkTransport(dt){const f=storkFlight;if(!f)return;f.elapsed+=dt;const t=clamp(f.elapsed/f.duration,0,1),e=birdEase(t),previous=playerArrivalAltitude??f.y;playerX=f.x*(1-e);playerArrivalAltitude=f.y+(terrainFloor(0)-f.y)*e+1.35*Math.sin(Math.PI*e);updateCameraFollow(playerArrivalAltitude,previous);if(t>=1){storkReturned=true;const revealed=easterEggActivated?EGG_BONUS_TOTAL:eggBonusRevealed;eggBonusRevealed=revealed;resetRunState(true);beginStorkReturn();applyFunctionInputs();status.textContent='Zurück am Start! Passe deine Geraden an und sammle die übrigen Sterne.';updateCoinCount();persistActiveContext();}}
function storkArt(parent,x,y,flying=false,direction=-1,carrying=true){
    const g=el('g',{transform:`translate(${sx(x)} ${sy(y)})`,'data-stork':flying?'flying':'resting','pointer-events':'none'},parent),face=el('g',{transform:`scale(${direction*.82} .82)`},g);
    const outline='#7c858c',ivory='#fffdf8',shade='#e6e9e9',dark='#343e49',leg='#b95639',beak='#e4774a';
    const path=(d,fill,stroke=outline,w=1.15,p=face)=>el('path',{d,fill,stroke,'stroke-width':w,'stroke-linecap':'round','stroke-linejoin':'round'},p);
    const beat=Math.sin(performance.now()/90),legs=el('g',{},face);
    if(flying){path(carrying?'M-6 -24 L-12 -7 L-5 5 L2 5 M5 -23 L1 -7 L8 5 L15 5':'M-6 -24 L-23 -17 L-31 -19 M5 -23 L-14 -14 L-23 -16','none',leg,2.4,legs);}
    else{path('M-6 -24 L-8 -12 L-7 -2 Q-6 0 2 0 M5 -24 L7 -12 L7 -2 Q8 0 16 0','none',leg,2.5,legs);path('M-7 -1 L-11 0 M7 -1 L3 0','none',leg,1.3,legs);}
    if(flying){path(`M-3 -33 Q-15 ${-48-14*beat} -35 ${-42-29*beat} Q-25 -27 4 -24Z`,shade,outline);}
    path('M-17 -32 Q-26 -34 -29 -27 L-19 -22 L-11 -24Z',dark);
    path('M-20 -31 C-14 -42 8 -44 19 -32 C24 -23 10 -16 -3 -17 C-16 -17 -23 -23 -20 -31Z',ivory);
    path('M-17 -24 Q-4 -18 13 -25 Q3 -16 -7 -19Z',shade,'none');
    const head=el('g',{},face),neck=flying?'M9 -31 C19 -39 28 -43 34 -43':'M10 -31 C20 -37 12 -51 22 -60';
    path(neck,'none',outline,12.4,head);path(neck,'none',ivory,10.2,head);
    const hx=flying?35:23,hy=flying?-43:-60;
    el('ellipse',{cx:hx,cy:hy,rx:8.2,ry:7.1,fill:ivory,stroke:outline,'stroke-width':1.05},head);
    path(`M${hx+5} ${hy-3} L${hx+27} ${hy+1} L${hx+5} ${hy+3}Z`,beak,'#a94b32',.9,head);
    path(`M${hx+7} ${hy} L${hx+25} ${hy+1}`,'none','#b65437',.65,head);
    el('circle',{cx:hx+2.8,cy:hy-1.6,r:2.1,fill:'#222e39'},head);el('circle',{cx:hx+3.4,cy:hy-2.2,r:.65,fill:'#fff'},head);
    if(flying){
        const wing=el('g',{},face),tip=-42-29*beat;
        path(`M3 -34 Q-16 ${-50-14*beat} -47 ${tip} Q-39 ${tip+13} -30 ${tip+17} Q-31 ${tip+21} -19 ${tip+21} Q-19 -22 5 -25Z`,ivory,outline,1.3,wing);
        path(`M-47 ${tip} Q-39 ${tip+13} -30 ${tip+17} Q-31 ${tip+21} -19 ${tip+21} L-12 ${tip+13} Q-29 ${tip+7} -36 ${tip-2}Z`,dark,'none',1,wing);
    }else{
        path('M-18 -30 Q-8 -40 8 -31 Q5 -20 -14 -22 L-21 -26Z',shade,outline,.8);
        path('M-19 -29 Q-9 -28 0 -24 Q-8 -19 -18 -23 L-23 -25Z',dark,'none');
        el('animateTransform',{attributeName:'transform',type:'rotate',values:'0 10 -31;0 10 -31;87 10 -31;93 10 -31;0 10 -31;0 10 -31',keyTimes:'0;.58;.65;.73;.81;1',dur:'9s',repeatCount:'indefinite'},head);
    }
    return g;
}
function drawStork(){
    if(level!==STORK_LEVEL){storkIdleLayer?.remove();storkIdleLayer=null;return;}
    if(storkReturn){if(!storkIdleLayer?.isConnected)drawReturningStork();return;}
    if(storkFlight){storkIdleLayer?.remove();storkIdleLayer=null;storkArt(dynamicSceneLayer,playerX,(playerArrivalAltitude??5)+.78,true);return;}
    const b=activeBlocks().find(q=>q.id==='L10-block-3');
    if(storkReturned||!b){storkIdleLayer?.remove();storkIdleLayer=null;return;}
    if(!storkIdleLayer?.isConnected){storkIdleLayer=el('g',{'data-stork-idle':'1','pointer-events':'none'},svg);svg.insertBefore(storkIdleLayer,dynamicSceneLayer);storkArt(storkIdleLayer,b.x,b.y+.5);}
    const scale=popScale(pipes.length+activeBlocks().length+1+coins.length);storkIdleLayer.setAttribute('transform',scaleAround(scale,sx(b.x),sy(b.y+.5)));
}
