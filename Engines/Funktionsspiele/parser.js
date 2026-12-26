function gcd(a,b){a=a<0n?-a:a;b=b<0n?-b:b;while(b){[a,b]=[b,a%b];}return a||1n;}
function rat(n,d=1n){if(d===0n)throw Error('Division durch null ist nicht erlaubt.');if(d<0n){n=-n;d=-d;}const g=gcd(n,d);n/=g;d/=g;if(String(n).length>100||String(d).length>100)throw Error('Die Zahl ist zu groß.');return {n,d};}
function radd(a,b){return rat(a.n*b.d+b.n*a.d,a.d*b.d);}
function rneg(a){return rat(-a.n,a.d);}
function rmul(a,b){return rat(a.n*b.n,a.d*b.d);}
function rdiv(a,b){return rat(a.n*b.d,a.d*b.n);}
function rnumber(a){return Number(a.n)/Number(a.d);}
function rdecimal(raw){const match=String(raw).replace(',','.').match(/^([+-]?)(\d*)(?:\.(\d*))?(?:e([+-]?\d+))?$/i);if(!match||!(match[2]||match[3]))throw Error('Ungültige Zahl.');const frac=match[3]||'',exp=Number(match[4]||0)-frac.length;if(Math.abs(exp)>100)throw Error('Die Zahl ist zu groß oder zu klein.');let n=BigInt((match[2]||'0')+frac);if(match[1]==='-')n=-n;return exp>=0?rat(n*10n**BigInt(exp)):rat(n,10n**BigInt(-exp));}
function rtext(a){
    if(a.d===1n)return String(a.n);
    let d=a.d,twos=0,fives=0;while(d%2n===0n){d/=2n;twos++;}while(d%5n===0n){d/=5n;fives++;}
    const places=Math.max(twos,fives);
    if(d===1n&&places<=6){const sign=a.n<0n?'-':'',abs=a.n<0n?-a.n:a.n;const digits=String(abs*10n**BigInt(places)/a.d).padStart(places+1,'0');return sign+digits.slice(0,-places)+','+digits.slice(-places);}
    return `${a.n}/${a.d}`;
}
function formatGermanNumber(value){return Number.isFinite(value)?Number(value.toPrecision(10)).toLocaleString('de-DE',{useGrouping:false,maximumFractionDigits:12}):'';}

// Kleiner mathematischer Parser: unterstützt x, Klammern, Grundrechenarten, Potenzen,
// implizite Multiplikation (z. B. 2x) und einige gebräuchliche Funktionen.
const mathFunctions = {
    abs: Math.abs, sqrt: Math.sqrt, sin: Math.sin, cos: Math.cos, tan: Math.tan,
    exp: Math.exp, ln: Math.log, log: value => Math.log10(value)
};
const superscriptDigits = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁻': '-', '⁺': '+' };
function normalizeExpression(raw) {
    let text = String(raw).trim();
    text = text.replace(/^(?:[fg]\s*\(\s*x\s*\)|y)\s*=/i, '');
    text = text.replace(/[−–]/g, '-').replace(/[×·]/g, '*').replace(/π/g, 'pi');
    text = text.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]+/g, run => '^' + Array.from(run, char => superscriptDigits[char]).join(''));
    return text.trim();
}
function parseExpression(raw, label) {
    const text = normalizeExpression(raw);
    if (!IS_JUMP && text.length > 160) throw Error('Die Eingabe ist zu lang (maximal 160 Zeichen).');
    if (!text)
        throw new Error(`Gib eine Funktionsgleichung für ${label} ein.`);
    const tokens = [];
    let index = 0;
    while (index < text.length) {
        const rest = text.slice(index);
        if (/^\s+/.test(rest)) {
            index += rest.match(/^\s+/)[0].length;
            continue;
        }
        const number = rest.match(/^(?:(?:\d+(?:[.,]\d+)?)|(?:[.,]\d+))/);
        if (number) {
            tokens.push({ type: 'number', value: Number(number[0].replace(',', '.')), raw: number[0] });
            index += number[0].length;
            continue;
        }
        const identifier = rest.match(/^[a-zA-Z]+/);
        if (identifier) {
            tokens.push({ type: 'identifier', value: identifier[0].toLowerCase() });
            index += identifier[0].length;
            continue;
        }
        const char = text[index];
        if ('+-*/^()'.includes(char)) {
            tokens.push({ type: 'operator', value: char });
            index++;
            continue;
        }
        throw new Error(`Zeichen „${char}“ ist in ${label} nicht erlaubt.`);
    }
    if (!tokens.length)
        throw new Error(`Gib eine Funktionsgleichung für ${label} ein.`);
    // Multiplikation darf wie im Schulbuch ohne Punkt geschrieben werden: 2x, 3(x+1), (x+1)(x-1).
    const functionNames = new Set(Object.keys(mathFunctions));
    const canEnd = token => token.type === 'number' || token.value === ')' || (token.type === 'identifier' && !functionNames.has(token.value));
    const canStart = token => token.type === 'number' || token.type === 'identifier' || token.value === '(';
    const expanded = [];
    for (let i = 0; i < tokens.length; i++) {
        const current = tokens[i];
        const previous = expanded.length ? expanded[expanded.length - 1] : null;
        if (previous && canEnd(previous) && canStart(current))
            expanded.push({ type: 'operator', value: '*' });
        expanded.push(current);
    }
    let pos = 0;
    const peek = value => expanded[pos] && (value === undefined || expanded[pos].value === value);
    const take = value => {
        if (!peek(value))
            return null;
        return expanded[pos++];
    };
    function primary() {
        const number = take();
        if (!number)
            throw new Error(`Unvollständige Funktionsgleichung für ${label}.`);
        if (number.type === 'number')
            return { type: 'number', value: number.value, raw: number.raw };
        if (number.value === '(') {
            const node = addition();
            if (!take(')'))
                throw new Error(`In ${label} fehlt eine schließende Klammer.`);
            return node;
        }
        if (number.type === 'identifier') {
            if (number.value === 'x')
                return { type: 'x' };
            if (number.value === 'pi')
                return { type: 'number', value: Math.PI };
            if (number.value === 'e')
                return { type: 'number', value: Math.E };
            if (Object.prototype.hasOwnProperty.call(mathFunctions, number.value)) {
                if (!take('('))
                    throw new Error(`Schreibe ${number.value} mit Klammern, zum Beispiel ${number.value}(x).`);
                const argument = addition();
                if (!take(')'))
                    throw new Error(`In ${label} fehlt eine schließende Klammer bei ${number.value}.`);
                return { type: 'function', name: number.value, argument };
            }
            throw new Error(`Unbekannte Variable oder Funktion „${number.value}“ in ${label}. Verwende x als Variable.`);
        }
        throw new Error(`Unerwartetes Zeichen „${number.value}“ in ${label}.`);
    }
    function power() {
        const base = primary();
        if (take('^'))
            return { type: 'binary', op: '^', left: base, right: unary() };
        return base;
    }
    function unary() {
        if (take('+'))
            return { type: 'unary', op: '+', value: unary() };
        if (take('-'))
            return { type: 'unary', op: '-', value: unary() };
        return power();
    }
    function multiplication() {
        let node = unary();
        while (peek('*') || peek('/')) {
            const op = expanded[pos++].value;
            node = { type: 'binary', op, left: node, right: unary() };
        }
        return node;
    }
    function addition() {
        let node = multiplication();
        while (peek('+') || peek('-')) {
            const op = expanded[pos++].value;
            node = { type: 'binary', op, left: node, right: multiplication() };
        }
        return node;
    }
    const ast = addition();
    if (pos !== expanded.length) {
        const token = expanded[pos];
        if (token && token.value === ')')
            throw new Error(`Es gibt eine überzählige schließende Klammer in ${label}.`);
        throw new Error(`Die Funktionsgleichung für ${label} konnte nicht vollständig gelesen werden.`);
    }
    function evaluate(node, x) {
        if (node.type === 'number')
            return node.value;
        if (node.type === 'x')
            return x;
        if (node.type === 'unary')
            return node.op === '-' ? -evaluate(node.value, x) : evaluate(node.value, x);
        if (node.type === 'function')
            return mathFunctions[node.name](evaluate(node.argument, x));
        const left = evaluate(node.left, x), right = evaluate(node.right, x);
        if (node.op === '+')
            return left + right;
        if (node.op === '-')
            return left - right;
        if (node.op === '*')
            return left * right;
        if (node.op === '/')
            return left / right;
        if (node.op === '^')
            return left ** right;
        return NaN;
    }
    return { evaluate: (x) => evaluate(ast, x), expression: text, ast };
}
// Polynomrechnung auf exakten rationalen Koeffizienten. Die Themen prüfen den zulässigen Grad.
const MAX_POLY_DEGREE=6;
function polynomialFromAst(node){
    const zero=()=>Array.from({length:MAX_POLY_DEGREE+1},()=>rat(0n));
    const constant=a=>{const p=zero();p[0]=a;return p;};
    const isConst=p=>p.slice(1).every(a=>a.n===0n);
    const mul=(a,b)=>{const p=zero();for(let i=0;i<a.length;i++)for(let j=0;j<b.length;j++){if(!a[i].n||!b[j].n)continue;if(i+j>MAX_POLY_DEGREE)throw Error('Der Term enthält zu hohe Potenzen.');p[i+j]=radd(p[i+j],rmul(a[i],b[j]));}return p;};
    if(node.type==='number'&&node.raw!==undefined)return constant(rdecimal(node.raw));
    if(node.type==='x'){const p=zero();p[1]=rat(1n);return p;}
    if(node.type==='unary'){const p=polynomialFromAst(node.value);return node.op==='-'?p.map(rneg):p;}
    if(node.type!=='binary')throw Error('Verwende nur Zahlen, x und die Grundrechenarten.');
    const a=polynomialFromAst(node.left),b=polynomialFromAst(node.right);
    if(node.op==='+')return a.map((v,i)=>radd(v,b[i]));
    if(node.op==='-')return a.map((v,i)=>radd(v,rneg(b[i])));
    if(node.op==='*')return mul(a,b);
    if(node.op==='/'){if(!isConst(b))throw Error('x darf nicht im Nenner stehen.');return a.map(v=>rdiv(v,b[0]));}
    if(node.op==='^'){if(!isConst(b)||b[0].d!==1n||b[0].n<0n||b[0].n>6n)throw Error('Nur kleine nichtnegative ganzzahlige Potenzen sind zulässig.');let p=constant(rat(1n));for(let k=0;k<Number(b[0].n);k++)p=mul(p,a);return p;}
    throw Error('Unzulässiger Term.');
}
function readConstant(raw,label){const p=polynomialFromAst(parseExpression(raw,label).ast);if(p.slice(1).some(a=>a.n!==0n))throw Error(`${label}: Gib eine Zahl oder einen Bruch ohne x ein.`);return p[0];}

function readFunctionPair(){const first=read(),second=readSecond();return {first,second,empty:!first&&!second};}
// Fehler einer Eingabe dürfen die gültige andere Funktion nicht ausblenden.
function readPreviewPair(){const errors=[];const get=(reader,name)=>{try{return reader();}catch(e){errors.push(`${name}: ${e.message.replace(/^Funktion [12]:\s*/, '')}`);return null;}};const first=get(read,'f'),second=get(readSecond,'g');return {first,second,empty:!first&&!second,errors};}
