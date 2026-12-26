function drawCurve(c,from,to,color,options={}){
    const steps=Math.max(1,Math.ceil((to-from)*65));
    let path='',pen=false,labels=[];
    for(let i=0;i<=steps;i++){
        const x=from+(to-from)*i/steps,y=evaluateFunction(c,x);
        if(!Number.isFinite(y)||y<viewYMin-.2||y>viewYMax+.2){pen=false;continue;}
        path+=(pen?'L':'M')+sx(x).toFixed(2)+' '+sy(y).toFixed(2)+' ';
        pen=true;
        if(i%5===0&&x>viewXMin+.4&&x<viewXMax-.4)labels.push({x,y});
    }
    if(!path)return;
    const line=el('path',{d:path,stroke:color,fill:'none','stroke-width':simulationPrepared?5:3,
        'stroke-linecap':'round','pointer-events':'none',...options});
    if(simulationPrepared&&!isHiddenPreviewMode()&&!matchMedia('(prefers-reduced-motion: reduce)').matches)
        line.animate([{strokeWidth:'3px',opacity:.65},{strokeWidth:'5px',opacity:1}],{duration:GRAPH_TRANSITION_MS});
    return labels;
}
function updateGraphNamePositions(){
    const occupied=[];
    for(const {node,points} of graphNameStates){
        const pos=points.find(({x,y})=>sy(y)>cameraTop+34&&sy(y)<cameraTop+cameraHeight-18&&
          !occupied.some(q=>Math.abs(q.x-x)<.6&&Math.abs(q.y-y)<.6)&&
          !coins.some(q=>Math.hypot(q.x-x,q.y-y)<.55));
        node.style.display=pos?'':'none';
        if(pos){node.setAttribute('x',sx(pos.x));node.setAttribute('y',sy(pos.y)-13);occupied.push(pos);}
    }
}
function drawGraphLayer(){
    const hidden=isHiddenPreviewMode();
    const key=JSON.stringify([level,functionMode,pathVisible,p?.expression??p?.texts,p2?.expression??p2?.texts,simulationPrepared,hidden?traversedCurveSegments:null]);
    if(graphSceneKey===key)return;
    graphSceneKey=key;
    graphSceneLayer.replaceChildren();
    graphNameStates=[];
    renderParent=graphSceneLayer;
    if(!pathVisible)return;
    [p,p2].forEach((curve,i)=>{
        if(!curve)return;
        const color=i?'#0f766e':'#7c3aed';
        const spans=hidden?traversedCurveSegments.filter(s=>s.index===i+1):[{fromX:viewXMin,toX:viewXMax}];
        const points=[];
        for(const s of spans)points.push(...(drawCurve(curve,s.fromX,s.toX,color,{'data-curve':i+1})||[]));
        if(!points.length)return;
        const node=el('text',{fill:color,'font-weight':'bold','font-size':20,'text-anchor':'middle',stroke:'white','stroke-width':4,'paint-order':'stroke','pointer-events':'none'});
        node.textContent=i?'g':'f';
        graphNameStates.push({node,points:points.reverse()});
    });
    updateGraphNamePositions();
}
function drawParameterMarker(c){
    if(functionMode!=='parameters'||!c.a||c.d<viewXMin||c.d>viewXMax)return;
    const x=sx(c.d),y=sy(c.e),color=c===p?'#7c3aed':'#0f766e';
    const group=el('g',{'pointer-events':'none'});
    el('line',{x1:x,x2:x,y1:0,y2:H,stroke:color,'stroke-width':1.6,'stroke-dasharray':'6 5',opacity:.75},group);
    el('circle',{cx:x,cy:y,r:6,fill:color,stroke:'white','stroke-width':2},group);
    const side=c.d>8?-1:1;
    addText({x:x+side*12,y:y-12,fill:color,'font-size':16,'font-weight':'bold','text-anchor':side===1?'start':'end',stroke:'white','stroke-width':4,'paint-order':'stroke'},
        'S('+c.texts[1]+' | '+c.texts[2]+')',group);
}
