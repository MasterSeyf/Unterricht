function evaluateFunction(c,x){
    if(!c)return NaN;
    return c.evaluate ? c.evaluate(x) : c.a*(x-c.d)**2+c.e;
}
function vertex(a,d,e){
    const params={a:rnumber(a),d:rnumber(d),e:rnumber(e),texts:[a,d,e].map(rtext)};
    if(![params.a,params.d,params.e].every(Number.isFinite))throw Error('Ungültiger Parameter.');
    return params;
}
function asVertex(curve){
    if(!curve?.ast)return curve;
    const [c,b,a,...rest]=polynomialFromAst(curve.ast);
    if(rest.some(v=>v.n)||(!a.n&&b.n))throw Error('Keine Scheitelpunktform möglich.');
    const d=a.n?rdiv(rneg(b),rmul(rat(2n),a)):rat(0n);
    return vertex(a,d,radd(c,rneg(rmul(a,rmul(d,d)))));
}
const fieldIds=[['a','d','e'],['a2','d2','e2']];
function readCurve(index){
    const name='Funktion '+(index+1);
    if(isFreeInputMode()){
        const text=document.getElementById(index?'gExpression':'fExpression').value.trim();
        return text?parseExpression(text,name):null;
    }
    const values=fieldIds[index].map(id=>document.getElementById(id).value.trim());
    if(!values.some(Boolean))return null;
    if(!values.every(Boolean))throw Error(name+': Fülle alle drei Parameter aus.');
    return vertex(...values.map(s=>readConstant(s,name)));
}
function read(){return readCurve(0);}
function readSecond(){return readCurve(1);}
function parameterFunctionToExpression(c){
    if(!c)return '';
    const [a,d,e]=c.texts;
    if(c.a===0)return e;
    const factor=a.includes('/')?'('+a+')':a;
    const shift=c.d===0?'':d.startsWith('-')?'+'+d.slice(1):'-'+d;
    return factor+'(x'+shift+')²'+(c.e===0?'':(c.e>0?'+':'')+e);
}
function convertFunctionMode(desired){
    if(isFreeInputMode(desired)===isFreeInputMode())return;
    const {first,second}=readPreviewPair();
    if(isFreeInputMode(desired))return setFreeExpressions(...[first,second].map(parameterFunctionToExpression));
    [first,second].forEach((curve,i)=>{
        let values=[];
        try{values=asVertex(curve)?.texts||[];}catch{/* Freie Terme können nicht immer umgewandelt werden. */}
        fieldIds[i].forEach((id,j)=>document.getElementById(id).value=values[j]??'');
    });
}
for(const input of document.querySelectorAll('.functionInput')){
    const button=document.createElement('button');
    button.type='button';
    button.className='squareKey';
    button.textContent='²';
    button.setAttribute('aria-label','Quadrat einfügen');
    button.onmousedown=e=>e.preventDefault();
    button.onclick=()=>{
        input.setRangeText('²',input.selectionStart,input.selectionEnd,'end');
        input.focus();
        input.dispatchEvent(new Event('input',{bubbles:true}));
    };
    input.after(button);
}
