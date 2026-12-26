// Auch Tastaturklicks erhalten dasselbe Feedback. Keine Animation gesperrter Knöpfe.
const pressFeedbackSelector='.mainControls button,.levels button,#sandbox,.sandboxSlots button,#showSettings,#showHelp,#copyShareLink';
const pressFeedbackAnimations=new WeakMap();
document.addEventListener('click',event=>{
    const button=event.target.closest?.(pressFeedbackSelector);
    if(!button||button.disabled||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    pressFeedbackAnimations.get(button)?.cancel();
    const animation=button.animate([{transform:'scale(.96)',filter:'brightness(.93)'},{transform:'scale(1.015)',filter:'brightness(1.04)',offset:.65},{transform:'scale(1)',filter:'brightness(1)'}],{duration:180,easing:'cubic-bezier(.2,.75,.3,1)'});
    pressFeedbackAnimations.set(button,animation);
},true);
// Eigene mathematische Tastatur für Touchgeräte; Textfelder bleiben nativ.
const touchLayoutQuery=matchMedia('(hover:none) and (pointer:coarse)');
const mathFields=[...document.querySelectorAll('.functionInput,.parambox')];
const originalInputModes=new Map(mathFields.map(input=>[input,input.getAttribute('inputmode')]));
let touchMathInput=null,touchMathBar=null;
// Auf iOS bleiben die Felder readonly, damit keine Systemtastatur erscheint.
// Der Cursor folgt der echten selectionStart/End-Position und der Textverschiebung.
let mathTouchCaret=null,mathCaretMeasure=null,mathCaretFrame=0;
function mathCaretMetrics(field){
    const style=getComputedStyle(field),r=field.getBoundingClientRect();
    if(!mathCaretMeasure){mathCaretMeasure=document.createElement('span');mathCaretMeasure.className='mathCaretMeasure';mathCaretMeasure.setAttribute('aria-hidden','true');document.body.append(mathCaretMeasure);}
    for(const prop of ['fontFamily','fontSize','fontWeight','fontStyle','fontStretch','fontVariantNumeric','fontFeatureSettings','letterSpacing','wordSpacing','textTransform'])mathCaretMeasure.style[prop]=style[prop];
    const width=text=>{mathCaretMeasure.textContent=text;return mathCaretMeasure.getBoundingClientRect().width;};
    const left=r.left+parseFloat(style.borderLeftWidth)+parseFloat(style.paddingLeft),right=r.right-parseFloat(style.borderRightWidth)-parseFloat(style.paddingRight);
    const available=Math.max(0,right-left),total=width(field.value);
    const centered=style.textAlign==='center'&&total<available;
    const start=left+(centered?(available-total)/2:0)-field.scrollLeft;
    return {r,style,width,left,right,start};
}
function hideMathTouchCaret(){if(mathTouchCaret)mathTouchCaret.hidden=true;}
function updateMathTouchCaret(){
    mathCaretFrame=0;
    const field=touchMathInput;
    if(!touchLayoutQuery.matches||!field?.readOnly||document.activeElement!==field||!touchMathBar||touchMathBar.hidden||field.selectionStart!==field.selectionEnd||field.getClientRects().length===0){hideMathTouchCaret();return;}
    const {r,style,width,left,right,start}=mathCaretMetrics(field);
    const pos=field.selectionStart??field.value.length;
    const x=start+width(field.value.slice(0,pos));
    const clip=field.closest('aside.card')?.getBoundingClientRect();
    if(x<left-1||x>right+1||r.bottom<=0||r.top>=innerHeight||(clip&&(r.top<clip.top-1||r.bottom>clip.bottom+1))){hideMathTouchCaret();return;}
    if(!mathTouchCaret){mathTouchCaret=document.createElement('span');mathTouchCaret.className='mathTouchCaret';mathTouchCaret.setAttribute('aria-hidden','true');document.body.append(mathTouchCaret);}
    const height=parseFloat(style.fontSize)*1.12;
    mathTouchCaret.style.left=`${Math.min(right-1,Math.max(left,x))}px`;
    mathTouchCaret.style.top=`${r.top+(r.height-height)/2}px`;
    mathTouchCaret.style.height=`${height}px`;
    mathTouchCaret.style.backgroundColor=style.color;mathTouchCaret.hidden=false;
}
function scheduleMathCaret(restart=false){
    if(restart&&mathTouchCaret){mathTouchCaret.style.animation='none';void mathTouchCaret.offsetWidth;mathTouchCaret.style.animation='';}
    if(!mathCaretFrame)mathCaretFrame=requestAnimationFrame(updateMathTouchCaret);
}
function revealMathCaret(field){
    if(!field.readOnly||!touchLayoutQuery.matches)return;
    const {width,start,left,right}=mathCaretMetrics(field),pos=field.selectionEnd??field.value.length;
    const x=start+width(field.value.slice(0,pos));
    if(x>right-2)field.scrollLeft+=x-right+2;
    else if(x<left)field.scrollLeft-=left-x;
    scheduleMathCaret(true);
}
function placeMathCaret(field,clientX){
    if(!field.readOnly||!touchLayoutQuery.matches||!Number.isFinite(clientX))return;
    const {width,start}=mathCaretMetrics(field);let pos=0,previous=0;
    for(let i=1;i<=field.value.length;i++){
        const next=width(field.value.slice(0,i));if(clientX-start<(previous+next)/2)break;
        pos=i;previous=next;
    }
    field.setSelectionRange(pos,pos);revealMathCaret(field);
}
// Undo history is local to each field and invalidated by external edits (e.g. level changes).
const mathEditHistory=new WeakMap();
function mathHistory(field){let h=mathEditHistory.get(field);if(!h||h.current!==field.value){h={current:field.value,entries:[]};mathEditHistory.set(field,h);}return h;}

const isAppleTouch=()=>/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
function updateTouchViewport(){
    const root=document.documentElement;
    if(!touchLayoutQuery.matches){root.style.removeProperty('--touch-vh');root.classList.remove('touch-keyboard');return;}
    const h=window.visualViewport?.height||window.innerHeight;
    root.style.setProperty('--touch-vh',`${h}px`);
    const keyboard=!!document.activeElement?.matches('input,textarea')&&h<window.innerHeight-100;
    root.classList.toggle('touch-keyboard',keyboard);
    if(keyboard&&document.activeElement){const r=document.activeElement.getBoundingClientRect();if(r.bottom>h-12||r.top<0)document.activeElement.scrollIntoView({block:'nearest',inline:'nearest'});}
    if(quizDialog.open)positionLevelQuiz();
}
function configureMathFields(){
    for(const input of mathFields){
        if(touchLayoutQuery.matches){input.inputMode='none';input.setAttribute('autocapitalize','off');input.setAttribute('autocorrect','off');input.spellcheck=false;
            // readonly verhindert unter iOS die native Eingabesitzung.
            input.readOnly=isAppleTouch();
        }else{const mode=originalInputModes.get(input);if(mode===null)input.removeAttribute('inputmode');else input.setAttribute('inputmode',mode);input.readOnly=false;}
    }
    if(!touchLayoutQuery.matches&&touchMathBar){touchMathBar.hidden=true;hideMathTouchCaret();}
}
function editMathField(field,value){
    if(value==='Left'||value==='Right'){
        const pos=value==='Left'?Math.max(0,field.selectionStart-1):Math.min(field.value.length,field.selectionEnd+1);
        field.setSelectionRange(pos,pos);revealMathCaret(field);return;
    }
    const h=mathHistory(field),start=field.selectionStart??field.value.length,end=field.selectionEnd??start;
    if(value==='Undo'){
        const previous=h.entries.pop();if(!previous)return;
        field.value=previous.value;field.setSelectionRange(previous.start,previous.end);
    }else{
        let from=start,to=end;
        if(value==='Backspace'){if(from===to)from=Math.max(0,from-1);value='';}
        else if(value==='Delete'){if(from===to)to=Math.min(field.value.length,to+1);value='';}
        if(!value&&from===to)return;
        h.entries.push({value:field.value,start,end});if(h.entries.length>100)h.entries.shift();
        field.setRangeText(value,from,to,'end');
    }
    h.current=field.value;field.dispatchEvent(new Event('input',{bubbles:true}));revealMathCaret(field);
}
function showTouchMathBar(input){
    if(!touchLayoutQuery.matches)return;
    if(!touchMathBar){
        touchMathBar=document.createElement('div');touchMathBar.className='touchMathBar';touchMathBar.setAttribute('aria-label','Mathematische Eingabehilfe');
        const keys=[['7','7'],['8','8'],['9','9'],['×','*','Multiplizieren'],['÷','/','Dividieren'],['','Backspace','Zeichen links vom Cursor löschen'],
            ['4','4'],['5','5'],['6','6'],['+','+','Addieren'],['−','-','Subtrahieren'],['','Delete','Zeichen rechts vom Cursor löschen'],
            ['1','1'],['2','2'],['3','3'],['0','0'],[',',',','Dezimalkomma'],['x','x','Variable x']];
        const icons={Backspace:'<path d="M9 5H21V19H9L2 12Z"/><path d="m12 9 6 6m0-6-6 6"/>',Delete:'<path d="M3 5H15L22 12L15 19H3Z"/><path d="m6 9 6 6m0-6-6 6"/>'};
        if(IS_JUMP)keys.push(['(','('],[')',')'],['²','²'],['^','^'],['←','Left','Cursor nach links'],['→','Right','Cursor nach rechts']);
        for(const [label,value,description] of keys){
            const b=document.createElement('button');b.type='button';b.textContent=label;
            const name=description||`${label} einfügen`;b.setAttribute('aria-label',name);b.title=name;
            if(icons[value])b.innerHTML=`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[value]}</svg>`;
            b.dataset.math=value;if(/^\d$/.test(value))b.dataset.mathDigit='';if(value==='Backspace'||value==='Delete')b.dataset.mathDelete='';
            touchMathBar.append(b);
        }
        // Eine physische Berührung erzeugt genau eine Eingabe. Kompatibilitäts-Clicks
        // (auch verzögerte oder doppelte Clicks unter Safari) ändern den Term nicht erneut.
        const keyPresses=new Map();
        function activateMathKey(button,field){
            if(!button||button.disabled||!field||touchMathInput!==field||touchMathBar.hidden)return;
            editMathField(field,button.dataset.math);
            if(document.activeElement!==field)field.focus({preventScroll:true});
        }
        touchMathBar.addEventListener('pointerdown',e=>{
            const button=e.target.closest('button');if(!button||button.disabled||e.button!==0)return;
            e.preventDefault();
            keyPresses.set(e.pointerId,{button,field:touchMathInput,x:e.clientX,y:e.clientY});
        });
        touchMathBar.addEventListener('pointermove',e=>{
            const press=keyPresses.get(e.pointerId);
            if(press&&Math.hypot(e.clientX-press.x,e.clientY-press.y)>14)keyPresses.delete(e.pointerId);
        });
        touchMathBar.addEventListener('pointerup',e=>{
            const press=keyPresses.get(e.pointerId);keyPresses.delete(e.pointerId);
            if(!press)return;
            e.preventDefault();
            const released=document.elementFromPoint(e.clientX,e.clientY)?.closest('button');
            if(released===press.button&&Math.hypot(e.clientX-press.x,e.clientY-press.y)<=14)activateMathKey(press.button,press.field);
        });
        document.addEventListener('pointerup',e=>keyPresses.delete(e.pointerId));
        document.addEventListener('pointercancel',e=>keyPresses.delete(e.pointerId));
        touchMathBar.addEventListener('click',e=>{
            const button=e.target.closest('button');if(!button)return;
            e.preventDefault();
            // Tastatur- und assistive Aktivierung bleiben möglich; physische Clicks
            // wurden bereits bei pointerup verarbeitet.
            if(e.detail===0&&!e.pointerType&&!e.sourceCapabilities?.firesTouchEvents)activateMathKey(button,touchMathInput);
        });
    }
    touchMathInput=input;
    touchMathBar.querySelector('[data-math="x"]').disabled=!input.matches('.functionInput');
    const panel=input.closest('.formulaPanel');if(touchMathBar.parentElement!==panel)panel.append(touchMathBar);touchMathBar.hidden=false;
    requestAnimationFrame(()=>{if(!touchMathBar.hidden&&touchMathInput===input){touchMathBar.scrollIntoView({block:'nearest',inline:'nearest'});scheduleMathCaret(true);}});
}
for(const input of mathFields){
    input.addEventListener('focus',()=>{if(outsideMathPointer===null)showTouchMathBar(input);});
    input.addEventListener('click',e=>{if(touchLayoutQuery.matches){input.focus({preventScroll:true});showTouchMathBar(input);if(e.detail||e.pointerType)placeMathCaret(input,e.clientX);scheduleMathCaret(true);}});
    for(const event of ['select','input','keyup','scroll'])input.addEventListener(event,()=>scheduleMathCaret(event!=='scroll'));
    input.addEventListener('keydown',e=>{if(touchLayoutQuery.matches&&(e.ctrlKey||e.metaKey)&&!e.shiftKey&&e.key.toLowerCase()==='z'&&mathHistory(input).entries.length){e.preventDefault();e.stopPropagation();editMathField(input,'Undo');return;}if(!input.readOnly||!touchLayoutQuery.matches||e.ctrlKey||e.metaKey||e.altKey)return;
        if(/^[0-9xX+*\/(),.−-]$/.test(e.key)||['Backspace','Delete'].includes(e.key)){if(!input.matches('.functionInput')&&/^[xX]$/.test(e.key))return;e.preventDefault();e.stopPropagation();editMathField(input,e.key.toLowerCase()==='x'?'x':e.key);}
    });
    input.addEventListener('paste',e=>{if(!input.readOnly||!touchLayoutQuery.matches)return;const value=e.clipboardData?.getData('text/plain');if(value!=null){e.preventDefault();editMathField(input,value);}});
}
configureMathFields();
// Bei einem Tap außerhalb darf die Tastatur erst verschwinden, wenn das
// Klickziel feststeht. Vorzeitiges Ausblenden verschiebt darunterliegende Knöpfe.
let outsideMathPointer=null, outsideMathTimer=0;
const inMathEditor=target=>!!target?.closest?.('.functionInput,.parambox,.touchMathBar');
function releaseMathPointer(){clearTimeout(outsideMathTimer);outsideMathTimer=0;outsideMathPointer=null;}
function closeTouchMathBar(){if(!touchMathBar||touchMathBar.hidden)return;touchMathBar.hidden=true;hideMathTouchCaret();const field=touchMathInput;touchMathInput=null;if(document.activeElement===field)field.blur();}
function closeMathIfUnfocused(){if(outsideMathPointer===null&&!inMathEditor(document.activeElement))closeTouchMathBar();}
document.addEventListener('pointerdown',e=>{
    if(!touchLayoutQuery.matches||e.target.closest?.('.touchMathBar'))return;
    releaseMathPointer();outsideMathPointer=e.pointerId;
},true);
document.addEventListener('pointerup',e=>{
    if(e.pointerId!==outsideMathPointer)return;
    // Safari kann den synthetischen Klick verzögert zustellen. Nur ohne Klick
    // (z.B. nach einer Ziehgeste) greift diese Rückfallebene.
    outsideMathTimer=setTimeout(()=>{releaseMathPointer();const field=document.activeElement;if(field?.matches('.functionInput,.parambox'))showTouchMathBar(field);else closeMathIfUnfocused();},550);
},true);
document.addEventListener('pointercancel',e=>{if(e.pointerId===outsideMathPointer){releaseMathPointer();closeMathIfUnfocused();}},true);
document.addEventListener('click',e=>{
    releaseMathPointer();
    if(touchLayoutQuery.matches&&!inMathEditor(e.target))closeTouchMathBar();
},true);
document.addEventListener('focusin',()=>{closeMathIfUnfocused();updateTouchViewport();});
document.addEventListener('focusout',()=>requestAnimationFrame(()=>{closeMathIfUnfocused();updateTouchViewport();}));
document.addEventListener('selectionchange',()=>scheduleMathCaret(true));
document.addEventListener('scroll',()=>{if(touchMathInput)scheduleMathCaret();},true);
window.addEventListener('resize',()=>{if(touchMathInput)scheduleMathCaret();});
window.visualViewport?.addEventListener('resize',()=>{if(touchMathInput)scheduleMathCaret();});
window.visualViewport?.addEventListener('scroll',()=>{if(touchMathInput)scheduleMathCaret();});
window.addEventListener('resize',updateTouchViewport);window.visualViewport?.addEventListener('resize',updateTouchViewport);touchLayoutQuery.addEventListener?.('change',()=>{configureMathFields();updateTouchViewport();});updateTouchViewport();
