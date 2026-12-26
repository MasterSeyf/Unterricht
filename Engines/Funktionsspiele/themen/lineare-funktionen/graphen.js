// ── Graphen und Brücken ──
function drawCurve(params, fromX, toX, color, attrs={}) {
    let lo=Math.max(fromX,viewXMin), hi=Math.min(toX,viewXMax);
    if (params.m===0) { if(params.b<viewYMin||params.b>viewYMax) return; }
    else {const a=(viewYMin-params.b)/params.m,b=(viewYMax-params.b)/params.m; lo=Math.max(lo,Math.min(a,b));hi=Math.min(hi,Math.max(a,b));}
    if(hi-lo>1e-8) return el('line',{x1:sx(lo),y1:sy(evaluateFunction(params,lo)),x2:sx(hi),y2:sy(evaluateFunction(params,hi)),stroke:color,'stroke-width':2.4,'stroke-linecap':'round','pointer-events':'none',...attrs});
}

function drawBridge(c,other,color,fromX=viewXMin,toX=viewXMax,segments=reachableBridgeSegments(c,other)){
    const parts=[];
    // Funktionsfarbe ist auch nach erneutem Parsen dieselbe, Objektidentität nicht.
    const first=color==='#7c3aed';
    for(const [start,end] of segments){
        const a=Math.max(start,fromX),b=Math.min(end,toX);if(b-a<1e-7)continue;
        const x1=sx(a),x2=sx(b),y1=sy(evaluateFunction(c,a)),y2=sy(evaluateFunction(c,b));
        const g=el('g',{'data-bridge':'true','data-bridge-from':a,'data-bridge-to':b,'data-bridge-function':first?'f':'g','pointer-events':'none'});
        const screenSlope=(y2-y1)/(x2-x1);
        parts.push({node:g,slope:screenSlope,intercept:y1-screenSlope*x1});
        const dx=x2-x1, dy=y2-y1, len=Math.hypot(dx,dy)||1;
        let nx=-dy/len, ny=dx/len;
        if(ny>0){nx*=-1;ny*=-1;} // Geländer bevorzugt oberhalb der Lauffläche
        const offset=(x,y,d)=>[x+nx*d,y+ny*d];
        const deckDepth=7.5, railOffset=11.5, lowerDepth=19;
        const outline='#344155', deckFill=first?'#eee7ff':'#d6faf1', deckShade=first?'#c4b5fd':'#5eead4';
        const supportFill=first?'#ddd6fe':'#ccfbf1';
        const steps=Math.max(2,Math.ceil(len/24));
        const point=t=>[x1+dx*t,y1+dy*t];
        const poly=(pts)=>pts.map(p=>p[0]+' '+p[1]).join(' ');

        const top1=[x1,y1], top2=[x2,y2];
        const deck1=[x1,y1+deckDepth], deck2=[x2,y2+deckDepth];
        const low1=[x1,y1+lowerDepth], low2=[x2,y2+lowerDepth];
        const rail1=offset(x1,y1,railOffset), rail2=offset(x2,y2,railOffset);

        // Weiche Brückenschattenfläche
        el('polygon',{points:poly([deck1,deck2,low2,low1]),fill:supportFill,'fill-opacity':.45,stroke:'none'},g);
        // Unterer Träger
        el('line',{x1:low1[0],y1:low1[1],x2:low2[0],y2:low2[1],stroke:outline,'stroke-width':4.2,'stroke-linecap':'round'},g);
        el('line',{x1:low1[0],y1:low1[1],x2:low2[0],y2:low2[1],stroke:deckShade,'stroke-width':2.2,'stroke-linecap':'round'},g);

        // Träger und Fachwerk
        let truss='';
        for(let k=0;k<=steps;k++){
            const t=k/steps, p=point(t), pDeck=[p[0],p[1]+deckDepth], pLow=[p[0],p[1]+lowerDepth];
            truss+=`M${pDeck[0]} ${pDeck[1]} L${pLow[0]} ${pLow[1]} `;
            if(k<steps){
                const t2=(k+1)/steps, q=point(t2), qDeck=[q[0],q[1]+deckDepth], qLow=[q[0],q[1]+lowerDepth];
                truss+=`M${pDeck[0]} ${pDeck[1]} L${qLow[0]} ${qLow[1]} `;
                truss+=`M${pLow[0]} ${pLow[1]} L${qDeck[0]} ${qDeck[1]} `;
            }
        }
        el('path',{d:truss,stroke:outline,'stroke-width':2.2,'stroke-linejoin':'round','stroke-linecap':'round',fill:'none',opacity:.8},g);
        el('path',{d:truss,stroke:deckShade,'stroke-width':1.1,'stroke-linecap':'round',fill:'none',opacity:.95},g);

        // Deckfläche
        el('polygon',{points:poly([top1,top2,deck2,deck1]),fill:deckFill,stroke:outline,'stroke-width':1.05},g);
        el('line',{x1,y1,x2,y2,stroke:color,'stroke-width':3.1,'stroke-linecap':'round'},g);
        el('line',{x1:deck1[0],y1:deck1[1],x2:deck2[0],y2:deck2[1],stroke:deckShade,'stroke-width':2,'stroke-linecap':'round',opacity:.92},g);

        // Querbohlen auf dem Deck
        for(let k=1;k<steps;k++){
            const t=k/steps, p=point(t);
            el('line',{x1:p[0],y1:p[1]+1.1,x2:p[0],y2:p[1]+deckDepth-1.1,stroke:outline,'stroke-width':.8,opacity:.45},g);
        }

        // Geländer oberhalb der Brücke
        el('line',{x1:rail1[0],y1:rail1[1],x2:rail2[0],y2:rail2[1],stroke:outline,'stroke-width':3.1,'stroke-linecap':'round'},g);
        el('line',{x1:rail1[0],y1:rail1[1],x2:rail2[0],y2:rail2[1],stroke:deckShade,'stroke-width':1.5,'stroke-linecap':'round'},g);
        for(let k=0;k<=steps;k++){
            const t=k/steps, p=point(t), r=offset(p[0],p[1],railOffset);
            el('line',{x1:p[0],y1:p[1]+1,x2:r[0],y2:r[1],stroke:outline,'stroke-width':1.8,'stroke-linecap':'round',opacity:.85},g);
        }

        // Endlager / Befestigungen
        for(const [x,y] of [[x1,y1],[x2,y2]]){
            el('circle',{cx:x,cy:y+2.8,r:4.1,fill:outline,stroke:deckShade,'stroke-width':1.1},g);
            el('circle',{cx:x,cy:y+2.8,r:1.5,fill:deckFill},g);
        }
    }
    return parts;
}

function drawDashedRemainder(curve,color,segments,from=viewXMin,to=viewXMax){
    const style={'stroke-dasharray':'7 6','stroke-width':1.7,opacity:.62,'stroke-linecap':'butt','data-graph-dashed':'1'};
    let cursor=from;
    for(const [a,b] of segments){
        if(b<=cursor||a>=to)continue;
        if(a>cursor)drawCurve(curve,cursor,Math.min(a,to),color,style);
        cursor=Math.max(cursor,Math.min(b,to));
    }
    if(cursor<to)drawCurve(curve,cursor,to,color,style);
}
function createPreparedGraph(state){
    if(state.prepared)return;
    const previousParent=renderParent;
    const layer=el('g',{'data-graph-prepared':'1',opacity:0},state.root);
    const segments=state.curves[0]===p&&state.curves[1]===p2?currentBridgePlan():selectAnchoredBridges(state.curves);
    const dashed=el('g',{'data-graph-remainder':'1'},layer);
    renderParent=dashed;
    state.curves.forEach((c,i)=>{if(c)drawDashedRemainder(c,i?'#0f766e':'#7c3aed',segments[i]);});
    const bridges=el('g',{},layer);renderParent=bridges;
    state.parts=state.curves.flatMap((c,i)=>c?drawBridge(c,state.curves[1-i],i?'#0f766e':'#7c3aed',viewXMin,viewXMax,segments[i]):[]);
    state.prepared=layer;
    renderParent=previousParent;
}
function paintGraphTransition(state,progress){
    state.progress=progress;
    state.root.setAttribute('data-graph-progress',progress.toFixed(4));
    state.solid.setAttribute('opacity',1-progress);
    if(!state.prepared)return;
    state.prepared.setAttribute('opacity',progress);
    // Affine Scherung/Stauchung um die exakte Graphenlinie: Jeder Punkt
    // der Lauffläche bleibt fest, während Geländer und Träger herauswachsen.
    const scale=.025+.975*progress;
    for(const {node,slope,intercept} of state.parts){
        if(progress===1)node.removeAttribute('transform');
        else node.setAttribute('transform',`matrix(1 ${(1-scale)*slope} 0 ${scale} 0 ${(1-scale)*intercept})`);
    }
}
function transitionGraph(state,target){
    if(state.target===target)return;
    if(state.raf)cancelAnimationFrame(state.raf);
    state.raf=0;state.target=target;
    if(target)createPreparedGraph(state);
    const from=state.progress;
    const duration=GRAPH_TRANSITION_MS*Math.abs(target-from);
    const finish=()=>{
        paintGraphTransition(state,target);
        if(!target&&state.prepared){state.prepared.remove();state.prepared=null;state.parts=[];}
        state.raf=0;
    };
    if(duration<1){finish();return;}
    const start=performance.now();
    const tick=now=>{
        if(!state.root.isConnected){state.raf=0;return;}
        const t=clamp((now-start)/duration,0,1),eased=t*t*(3-2*t);
        paintGraphTransition(state,from+(target-from)*eased);
        if(t<1)state.raf=requestAnimationFrame(tick);else finish();
    };
    paintGraphTransition(state,from);
    state.raf=requestAnimationFrame(tick);
}
// Beschriftungen bleiben an ihrem bevorzugten Graphenabschnitt, solange er
// sichtbar ist. Die Kamera verschiebt nur die Textknoten, nie die Brücken.
function drawGraphNames(hidden){
    graphNameStates=[];
    const placed=[], obstacles=activeBlocks();
    for(const [i,c] of [p,p2].entries()){
        if(!c)continue;
        const spans=(hidden?traversedCurveSegments.filter(s=>s.index===i+1).map(s=>[s.fromX,s.toX]):[[viewXMin,viewXMax]])
            .filter(([a,b])=>b>a+.001);
        if(!spans.length)continue;
        const n=Math.hypot(1,c.m), candidates=[];
        const make=(x,side)=>({baseX:x,baseY:evaluateFunction(c,x),side,x:x-side*.36*c.m/n,y:evaluateFunction(c,x)+side*.36/n});
        const free=q=>q.y>=terrainFloor(q.x)+.18&&!obstacles.some(b=>Math.abs(q.x-b.x)<.75&&Math.abs(q.y-b.y)<.75)&&!pipes.some(p=>Math.abs(q.x-p.x)<p.w/2+.24&&q.y<p.height+.25&&q.y>terrainFloor(q.x));
        const inWorld=q=>q.x>=viewXMin+.25&&q.x<=viewXMax-.25&&q.y>=viewYMin+.25&&q.y<=viewYMax-.25;
        let best=null, fallback=null;
        for(const [a,b] of spans){
            const lo=Math.max(a,viewXMin),hi=Math.min(b,viewXMax);if(hi<lo)continue;
            const count=Math.max(1,Math.ceil((hi-lo)*14));
            for(let k=0;k<=count;k++)for(const side of [1,-1]){
                const q=make(lo+(hi-lo)*k/count,side);
                if(!inWorld(q)||q.baseY<viewYMin||q.baseY>viewYMax)continue;
                q.free=free(q);candidates.push(q);
                const other=i===0?p2:p,nearOther=!hidden&&other?Math.abs(q.y-evaluateFunction(other,q.x))/Math.hypot(1,other.m):2;
                const nearStar=Math.min(2,...coins.map(s=>Math.hypot(q.x-s.x,q.y-s.y))),nearLabel=Math.min(2,...placed.map(s=>Math.hypot(q.x-s.x,q.y-s.y)));
                q.score=(q.y>=defaultViewYMin+.35?5:0)+Math.min(1,nearOther)*2+Math.min(1,nearStar)*2+Math.min(1,nearLabel)*4-Math.abs(q.baseX-(i?10:4))*.15+(side===1?.4:0);
                if(!fallback||q.score>fallback.score)fallback=q;
                if(q.free&&(!best||q.score>best.score))best=q;
            }
        }
        const preferred=best||fallback||make(clamp(i?10:4,spans[0][0],spans[0][1]),1);
        placed.push(preferred);
        const node=el('text',{'text-anchor':'middle','font-size':23,'font-weight':800,'font-style':'italic',fill:i?'#0f766e':'#7c3aed',stroke:'#fff','stroke-width':4,'paint-order':'stroke fill','pointer-events':'none','data-graph-name':i?'g':'f'},graphSceneLayer);
        node.textContent=i?'g':'f';
        graphNameStates.push({c,spans,make,free,candidates,preferred,node});
    }
    updateGraphNamePositions();
}
function updateGraphNamePositions(){
    if(!graphNameStates.length)return;
    const top=viewYMax-cameraTop/UNIT,bottom=top-cameraHeight/UNIT;
    const placed=[];
    for(const state of graphNameStates){
        const {c,spans,make,free,candidates,preferred,node}=state;
        if(!node.isConnected)continue;
        const valid=q=>q.x>=viewXMin+.25-1e-8&&q.x<=viewXMax-.25+1e-8&&q.y>=bottom+.25-1e-8&&q.y<=top-.3+1e-8&&q.baseY>=bottom-1e-8&&q.baseY<=top+1e-8;
        // Exakte Schnittintervalle mit dem sichtbaren Rechteck, damit sich die
        // Schrift beim Kameraschwenk stetig statt in Abtastschritten bewegt.
        const dynamic=[];
        for(const [a,b] of spans)for(const side of [1,-1]){
            const offset=make(0,side),ox=offset.x,oy=offset.y-c.b;
            let lo=Math.max(a,viewXMin,viewXMin+.25-ox),hi=Math.min(b,viewXMax,viewXMax-.25-ox);
            const ylo=Math.max(bottom,bottom+.25-oy),yhi=Math.min(top,top-.3-oy);
            if(ylo>yhi)continue;
            if(c.m===0){if(c.b<ylo||c.b>yhi)continue;}
            else {const aa=(ylo-c.b)/c.m,bb=(yhi-c.b)/c.m;lo=Math.max(lo,Math.min(aa,bb));hi=Math.min(hi,Math.max(aa,bb));}
            if(lo>hi)continue;
            const closest=(preferred.x-ox+c.m*(preferred.y-c.b-oy))/(1+c.m*c.m);
            for(const x of [clamp(closest,lo,hi),lo,hi]){const q=make(x,side);q.free=free(q);dynamic.push(q);}
        }
        let best=null,bestScore=Infinity;
        for(const q of [...dynamic,...candidates]){
            if(!valid(q))continue;
            const separation=Math.min(2,...placed.map(p=>Math.hypot(q.x-p.x,q.y-p.y)));
            const score=Math.hypot(q.x-preferred.x,q.y-preferred.y)+(q.free?0:100)+(separation<.55?20*(.55-separation)+4:0)+(q.side===preferred.side?0:.025);
            if(score<bestScore){best=q;bestScore=score;}
        }
        // Liegt nur ein sehr kurzes Stück in einer Ecke, den Text möglichst
        // nah an dieses Stück und gerade noch vollständig ins Bild setzen.
        if(!best){
            for(const [a,b] of spans){
                let lo=Math.max(a,viewXMin),hi=Math.min(b,viewXMax);
                if(c.m===0){if(c.b<bottom||c.b>top)continue;}
                else {const aa=(bottom-c.b)/c.m,bb=(top-c.b)/c.m;lo=Math.max(lo,Math.min(aa,bb));hi=Math.min(hi,Math.max(aa,bb));}
                if(hi-lo<1e-8)continue;
                const x=clamp(preferred.baseX,lo,hi);
                for(const side of [preferred.side,-preferred.side]){
                    const q=make(x,side);q.x=clamp(q.x,viewXMin+.25,viewXMax-.25);q.y=clamp(q.y,bottom+.25,top-.3);
                    const score=Math.hypot(q.x-preferred.x,q.y-preferred.y)+(free(q)?0:100);
                    if(score<bestScore){best=q;bestScore=score;}
                }
            }
        }
        // Bei einem vollständig außerhalb der Ansicht liegenden Graphen keine
        // irreführende, frei schwebende Beschriftung anzeigen.
        if(!best){node.setAttribute('visibility','hidden');continue;}
        placed.push(best);node.removeAttribute('visibility');
        node.setAttribute('x',sx(best.x));node.setAttribute('y',sy(best.y)+6);
    }
}
function drawGraphLayer(){
    const hidden=isHiddenPreviewMode();
    const preview=pathVisible&&!hidden;
    const key=JSON.stringify([bridgeGeometryKey(),pathVisible,functionMode,
        hidden?traversedCurveSegments:null,hidden?simulationPrepared:null]);
    if(graphSceneKey===key){
        if(graphTransition)transitionGraph(graphTransition,simulationPrepared?1:0);
        return;
    }
    const previous=graphTransition;
    disposeGraphTransition();
    graphSceneLayer.replaceChildren();
    graphNameStates=[];
    renderParent=graphSceneLayer;
    if(preview){
        const root=el('g',{'data-graph-preview':'1'},graphSceneLayer);
        const solid=el('g',{'data-graph-solid':'1'},root);renderParent=solid;
        const curves=[p,p2];
        const initialStyle={};
        curves.forEach((c,i)=>{if(c)drawCurve(c,viewXMin,viewXMax,i?'#0f766e':'#7c3aed',initialStyle);});
        const progress=simulationPrepared&&previous?.level===level?previous.progress:0;
        const state={root,solid,curves,level,progress,target:null,raf:0,prepared:null,parts:[]};
        graphTransition=state;
        transitionGraph(state,simulationPrepared?1:0);
    }else if(pathVisible&&hidden){
        // Im Modus ohne Vorschau wird weiterhin nur der zurückgelegte Weg
        // sichtbar. Die Konstruktion wächst dort mit der Spielfigur.
        const segments=simulationPrepared?currentBridgePlan():[[],[]];
        traversedCurveSegments.forEach(segment=>{
            const i=segment.index-1,curve=i===0?p:p2;
            if(!curve||segment.toX<=segment.fromX+.001)return;
            const color=i?'#0f766e':'#7c3aed';
            if(simulationPrepared){
                drawDashedRemainder(curve,color,segments[i],segment.fromX,segment.toX);
                drawBridge(curve,i===0?p2:p,color,segment.fromX,segment.toX,segments[i]);
            }else drawCurve(curve,segment.fromX,segment.toX,color);
        });
    }
    if(pathVisible)drawGraphNames(hidden);
    graphSceneKey=key;
}

// Lernhilfen nur im einfachsten Modus: Achsenabschnitt und Steigungsdreieck.
function drawParameterMarker(params, color) {
    if(functionMode !== 'parameters') return;
    const guideColor = '#dc2626', {m,b}=params;
    const label={fill:guideColor,'font-size':16,'font-weight':'bold','paint-order':'stroke',stroke:'white','stroke-width':4,'pointer-events':'none'};
    if(b>=viewYMin && b<=viewYMax) {
        el('circle',{cx:sx(0),cy:sy(b),r:7,fill:'#fff',stroke:guideColor,'stroke-width':3,'pointer-events':'none'});
        el('circle',{cx:sx(0),cy:sy(b),r:3.5,fill:guideColor,'pointer-events':'none'});
        const txt=`b = ${params.bText??formatGermanNumber(b)}`;
        addText({...label,x:sx(0)-11,y:clamp(sy(b)-12,19,H-8),'text-anchor':'end','font-size':Math.min(16,190/txt.length),'data-intercept-label':'1'},txt);
    }
    // Der erste Eckpunkt liegt stets auf der y-Achse. Bei sehr steilen
    // Geraden wird nur die Breite verkleinert, nicht der Start verschoben.
    if(m===0||b<viewYMin||b>viewYMax)return;
    let slope;
    try{slope=readConstant(params.mText??String(m),'Steigung');}catch(e){slope=rdecimal(String(m));}
    const room=m>0?viewYMax-b:m<0?b-viewYMin:Infinity;
    if(room<=1e-9&&m!==0)return;
    const maxDx=m===0?6:Math.min(6,room/Math.abs(m));
    let dx=Number(slope.d)<=6?Number(slope.d):1;
    if(dx>maxDx+1e-8){dx=[1,.5,.25,.1,.05,.01,.005,.001,.0001,.00001,.000001].find(d=>d<=maxDx+1e-9)??maxDx*.8;}
    if(dx<=0)return;
    const rise=rmul(slope,rdecimal(String(dx))),riseText=rtext(rise),widthText=formatGermanNumber(dx),resultText=params.mText??rtext(slope);
    const x0=sx(0),x1=sx(dx),y0=sy(b),y1=sy(b+m*dx);
    const g=el('g',{'data-slope-triangle':'1','data-start-x':'0','pointer-events':'none'});
    if(m!==0)el('path',{d:`M${x0} ${y0} H${x1} V${y1} Z`,fill:'#fecaca',opacity:.35,stroke:guideColor,'stroke-width':4},g);
    el('path',{d:`M${x0} ${y0} H${x1} V${y1}`,fill:'none',stroke:guideColor,'stroke-width':4},g);
    const small={...label,'font-size':14};
    addText({...small,x:(x0+x1)/2,y:clamp(y0+(m<0?-11:18),16,H-8),'text-anchor':'middle'},widthText,g);
    const middle=clamp((y0+y1)/2,32,H-32);
    addText({...small,x:x1+8,y:middle+5},riseText,g);
    // Setzt die Rechnung rechts neben die Höhe, mit einem echten Bruchstrich.
    const calc=el('g',{'data-slope-calculation':'1','aria-label':`m = ${riseText} geteilt durch ${widthText} = ${resultText}`},g);
    let cx=x1+Math.max(28,riseText.length*8+20),cy=middle;
    const fractionW=Math.max(26,Math.max(riseText.length,widthText.length)*9+8),calcW=40+fractionW+25+resultText.length*10;
    const scale=Math.min(1,(W-cx-8)/calcW);
    if(scale<1)calc.setAttribute('transform',`translate(${cx} ${cy}) scale(${Math.max(.45,scale)}) translate(${-cx} ${-cy})`);
    addText({...label,x:cx,y:cy+5},'m =',calc);cx+=37;
    addText({...label,x:cx+fractionW/2,y:cy-9,'text-anchor':'middle'},riseText,calc);
    el('line',{x1:cx,y1:cy,x2:cx+fractionW,y2:cy,stroke:guideColor,'stroke-width':2,'stroke-linecap':'round'},calc);
    addText({...label,x:cx+fractionW/2,y:cy+19,'text-anchor':'middle'},widthText,calc);
    addText({...label,x:cx+fractionW+10,y:cy+5},`= ${resultText}`,calc);
}
