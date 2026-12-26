function evaluateFunction(params, x) {
    return params ? params.m * x + params.b : NaN;
}

function linearParameters(m,b){const mv=rnumber(m),bv=rnumber(b);if(!Number.isFinite(mv)||!Number.isFinite(bv)||Math.abs(mv)>1e6||Math.abs(bv)>1e6)throw Error('Bitte verwende Zahlen zwischen −1 000 000 und 1 000 000.');return {m:mv,b:bv,mText:rtext(m),bText:rtext(b)};}
function readFreeFunction(inputId,label){
    const raw=document.getElementById(inputId).value.trim();if(!raw)return null;
    const poly=polynomialFromAst(parseExpression(raw,label).ast);
    if(poly.slice(2).some(a=>a.n!==0n))throw Error(`${label}: Der Term ist nicht linear. Verwende m·x+b.`);
    return linearParameters(poly[1],poly[0]);
}
function readFunctionInputs(mId,bId,label){
    const m=document.getElementById(mId).value.trim(),b=document.getElementById(bId).value.trim();
    if(!m&&!b)return null;
    // Ein einzelner fehlender Parameter ist Null; zwei leere Felder deaktivieren die Funktion.
    return linearParameters(m?readConstant(m,'Steigung m'):rat(0n),b?readConstant(b,'y-Achsenabschnitt b'):rat(0n));
}
function read(){return isFreeInputMode()?readFreeFunction('fExpression','Funktion 1'):readFunctionInputs('m','b','Funktion 1');}
function readSecond(){return isFreeInputMode()?readFreeFunction('gExpression','Funktion 2'):readFunctionInputs('m2','b2','Funktion 2');}

function parameterFunctionToExpression(params){
    if(!params)return '';
    const m=params.mText,b=params.bText;
    if(params.m===0)return b;
    const mx=params.m===1?'x':params.m===-1?'-x':m.includes('/')?`(${m})x`:`${m}x`;
    return mx+(params.b===0?'':(params.b>0?'+':'')+b);
}
function formatParameterValues(params,ids){document.getElementById(ids[0]).value=params?params.mText:'';document.getElementById(ids[1]).value=params?params.bText:'';}

function convertFunctionMode(desired){
    if(functionMode===desired)return;
    // Erst beide Eingaben unabhängig prüfen. Ungültige Terme nur beim
    // Moduswechsel verwerfen, niemals beim laufenden Tippen.
    const pair=readPreviewPair();
    const sourceFree=isFreeInputMode(functionMode),targetFree=isFreeInputMode(desired);
    if(!pair.first){document.getElementById('fExpression').value='';formatParameterValues(null,['m','b']);}
    if(!pair.second){document.getElementById('gExpression').value='';formatParameterValues(null,['m2','b2']);}
    if(sourceFree===targetFree)return;
    if(targetFree)setFreeExpressions(parameterFunctionToExpression(pair.first),parameterFunctionToExpression(pair.second));
    else{formatParameterValues(pair.first,['m','b']);formatParameterValues(pair.second,['m2','b2']);}
}
