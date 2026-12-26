// Sandbox tabs and portable, versioned level sharing. No remote services.
const sbEl=id=>document.getElementById(id);
function syncSandboxTabs(active=sandboxEditing&&level===0&&sandboxAvailable()){
    sbEl('sandboxTabs').hidden=!active;
    sbEl('sandboxSlots').hidden=!active||sandboxTab!=='task';
    sbEl('sandboxSlots').querySelectorAll('[data-slot]').forEach(btn=>btn.setAttribute('aria-pressed',String(+btn.dataset.slot===sandboxSlot)));
    sbEl('sandboxTaskPanel').hidden=active&&sandboxTab!=='task';
    sbEl('sandboxTools').hidden=!active||sandboxTab!=='model';
    sbEl('sandboxSharePanel').hidden=!active||sandboxTab!=='share';
    sbEl('sandboxDescriptionWrap').hidden=!active;
    sbEl('sandboxDescriptionLabel').textContent=`Sandbox ${sandboxSlot}`;
    sbEl('levelInfo').hidden=active;
    sbEl('sidebarIntroPanel').hidden=active;
    sbEl('sidebarIntroHeading').hidden=active;
    sbEl('introBody').hidden=active;
    const compact=active&&sandboxTab!=='task';
    document.querySelector('.levels').hidden=compact;
    for(const id of ['sandbox','runFeedback','coinCount','status'])sbEl(id).hidden=compact;
    const panels={task:'sandboxTaskPanel',model:'sandboxTools',share:'sandboxSharePanel'};
    document.querySelectorAll('[data-sandbox-tab]').forEach(btn=>{
        const selected=btn.dataset.sandboxTab===sandboxTab;
        btn.setAttribute('aria-selected',String(selected));btn.tabIndex=selected?0:-1;
        const panel=sbEl(panels[btn.dataset.sandboxTab]);
        if(active){panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby',btn.id);}
        else {panel.removeAttribute('role');panel.removeAttribute('aria-labelledby');}
    });
}
function selectSandboxTab(tab){
    if(!sandboxEditing||!['task','model','share'].includes(tab))return;
    if(dragInfo)return;
    sandboxTab=tab;
    placementType=null;selectedSandboxObject=null;
    updateSandboxTools();scene();
    if(tab==='share')refreshShare();
    if(tab==='task')requestAnimationFrame(checkDescriptionFit);
}
document.querySelectorAll('[data-sandbox-tab]').forEach(btn=>btn.onclick=()=>selectSandboxTab(btn.dataset.sandboxTab));
sbEl('sandboxTabs').addEventListener('keydown',e=>{
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
    const tabs=['model','task','share'],idx=tabs.indexOf(sandboxTab);
    e.preventDefault();e.stopPropagation();
    const next=tabs[e.key==='Home'?0:e.key==='End'?2:(idx+(e.key==='ArrowRight'?1:2))%3];
    selectSandboxTab(next);sbEl('sandboxTabs').querySelector('[data-sandbox-tab="'+next+'"]').focus();
});
sbEl('sandboxSlots').querySelectorAll('[data-slot]').forEach(btn=>btn.onclick=()=>{const n=+btn.dataset.slot;if(n!==sandboxSlot&&!dragInfo)loadSandbox(n);});
let descriptionWarningTimer=0;
function descriptionOverflows(){const field=sbEl('sandboxDescription');return field.clientHeight>0&&field.scrollHeight>field.clientHeight+1;}
function checkDescriptionFit(){const field=sbEl('sandboxDescription');if(!field.clientHeight)return;const over=descriptionOverflows(),warn=over||!!descriptionWarningTimer;field.style.overflowY=over?'auto':'hidden';sbEl('sandboxDescriptionWrap').classList.toggle('too-long',warn);field.setAttribute('aria-invalid',String(warn));}
function rejectDescription(){const field=sbEl('sandboxDescription');const wrap=sbEl('sandboxDescriptionWrap');wrap.classList.add('too-long');field.setAttribute('aria-invalid','true');clearTimeout(descriptionWarningTimer);descriptionWarningTimer=setTimeout(()=>{descriptionWarningTimer=0;checkDescriptionFit();},850);}
let descriptionSelection=[0,0];
sbEl('sandboxDescription').addEventListener('beforeinput',e=>{descriptionSelection=[e.target.selectionStart,e.target.selectionEnd];});
function acceptDescription(e){const field=e.target;if(e.isComposing)return;const proposed=field.value;if(descriptionOverflows()&&proposed.length>=sandboxDescription.length){field.value=sandboxDescription;field.setSelectionRange(Math.min(descriptionSelection[0],field.value.length),Math.min(descriptionSelection[1],field.value.length));field.scrollTop=0;rejectDescription();return;}sandboxDescription=proposed;checkDescriptionFit();persistActiveContext();}
sbEl('sandboxDescription').addEventListener('input',acceptDescription);
sbEl('sandboxDescription').addEventListener('compositionend',acceptDescription);
new ResizeObserver(checkDescriptionFit).observe(sbEl('sandboxDescription'));
const SHARE_LIMIT=256*1024;
function shareBytesToBase64(bytes){const chunks=[];for(let i=0;i<bytes.length;i+=0x8000)chunks.push(String.fromCharCode(...bytes.subarray(i,i+0x8000)));return btoa(chunks.join('')).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');}
function shareBase64ToBytes(value){if(!/^[A-Za-z0-9_-]+$/.test(value)||value.length%4===1)throw new Error('Ungültiger Levelcode.');const base=value.replace(/-/g,'+').replace(/_/g,'/');return Uint8Array.from(atob(base+'='.repeat((4-base.length%4)%4)),c=>c.charCodeAt(0));}
function makeSharedLevel(){
    const w=cloneSandboxWorld();
    // IDs and animation flags are reconstructed; collected stars are included again.
    const data={v:1,d:sandboxDescription,t:w.terrain,w:w.water.map(q=>[q.x,q.surface]),p:w.pipes.filter(q=>!q.dragInvalid).map(q=>[q.x,q.height,q.kind==='cactus'?1:0,q.w]),b:w.blocks.filter(q=>!q.dragInvalid).map(q=>[q.x,q.y,q.shadeOrder]),s:w.coins.map(q=>[q.x,q.y])};
    return data;
}
async function encodeSharedLevel(data){
    const bytes=new TextEncoder().encode(JSON.stringify(data));if(bytes.length>SHARE_LIMIT)throw new Error('Das Level ist zu groß zum Teilen.');
    if(typeof CompressionStream!=='function')return '1u.'+shareBytesToBase64(bytes);
    const stream=new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
    return '1.'+shareBytesToBase64(new Uint8Array(await new Response(stream).arrayBuffer()));
}
function extractShareCode(raw){
    raw=raw.trim();const match=raw.match(/(?:^#|[&#])level=([^&#]+)/);
    if(match)return match[1];if(/^1u?\.[A-Za-z0-9_-]+$/.test(raw))return raw;
    throw new Error('Bitte einen gültigen Freigabelink oder Levelcode einfügen.');
}
async function decodeSharedLevel(raw){
    const code=extractShareCode(raw);if(code.length>SHARE_LIMIT*2||!/^1u?\.[A-Za-z0-9_-]+$/.test(code))throw new Error('Ungültiges oder zu großes Freigabeformat.');
    const bytes=shareBase64ToBytes(code.slice(code.indexOf('.')+1));let json;
    if(code.startsWith('1u.')){if(bytes.length>SHARE_LIMIT)throw new Error('Level zu groß.');json=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}
    else{
        if(typeof DecompressionStream!=='function')throw new Error('Dieser Browser kann komprimierte Levelcodes nicht öffnen.');
        const reader=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
        const decoder=new TextDecoder('utf-8',{fatal:true});let size=0;const chunks=[];
        try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>SHARE_LIMIT)throw new Error('Level zu groß.');chunks.push(decoder.decode(value,{stream:true}));}chunks.push(decoder.decode());json=chunks.join('');}finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
    }
    return validateSharedLevel(JSON.parse(json));
}
function validateSharedLevel(d){
    const fail=()=>{throw new Error('Das Level enthält ungültige Daten.');};
    const num=(v,min,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
    const arr=(v,max)=>Array.isArray(v)&&v.length<=max;
    if(!d||d.v!==1||typeof d.d!=='string'||d.d.length>2000||!d.t||typeof d.t!=='object'||Array.isArray(d.t)||!arr(d.w,200)||!arr(d.p,300)||!arr(d.b,300)||!arr(d.s,300))fail();
    const terrain={};for(const [k,v] of Object.entries(d.t)){if(!/^-?\d+$/.test(k)||!num(+k,viewXMin,goalX-1)||!arr(v,2)||v.length!==2||!v.every(y=>Number.isInteger(y)&&num(y,viewYMin,5))||Math.abs(v[0]-v[1])>1)fail();terrain[+k]=v.slice();}
    const water=d.w.map(q=>{if(!arr(q,2)||q.length!==2||!num(q[0],viewXMin,goalX-1e-9)||!num(q[1],viewYMin+1e-9,5))fail();return {x:q[0],surface:q[1]};});
    let id=1;
    const pipes=d.p.map(q=>{if(!arr(q,4)||q.length!==4||!num(q[0],viewXMin+.39,viewXMax-.39)||!num(q[1],viewYMin,viewYMax)||![0,1].includes(q[2])||!num(q[3],.1,2))fail();return {id:id++,x:q[0],height:q[1],kind:q[2]?'cactus':'plant',w:q[3],sandbox:true};});
    const blocks=d.b.map(q=>{if(!arr(q,3)||q.length!==3||!num(q[0],viewXMin+.5,viewXMax-.5)||!num(q[1],viewYMin+.5,viewYMax-.5)||!Number.isInteger(q[0]-.5)||!Number.isInteger(q[1]-.5))fail();const b={id:id++,x:q[0],y:q[1],sandbox:true};if(Array.isArray(q[2])&&q[2].length===9&&q[2].every(v=>Number.isInteger(v)&&v>=0&&v<=8)&&new Set(q[2]).size===9)b.shadeOrder=q[2].slice();return b;});
    const coins=d.s.map(q=>{if(!arr(q,2)||q.length!==2||!num(q[0],viewXMin,viewXMax)||!num(q[1],viewYMin,viewYMax))fail();return {id:id++,x:q[0],y:q[1],hit:false,sandbox:true};});
    // Auch ältere Freigabecodes mit Lösungsdaten werden ohne diese geöffnet.
    const functions=defaultFunctionsForContext('sandbox');
    return {description:d.d,functions,world:{terrain,water,pipes,blocks,coins,nextSandboxId:id}};
}
let shareRevision=0, shareCode='', shareUrl='', shareView='link', qrRendered='';
// Lokale Pfade enthalten ggf. Benutzernamen und funktionieren nur auf einem Gerät.
const localShare=location.protocol==='file:';
if(localShare){
    sbEl('shareLinkTab').textContent='Levelcode';
    sbEl('shareImport').placeholder='Levelcode oder Freigabelink einfügen';
    document.querySelector('label[for="shareUrl"]').textContent='Levelcode zum Einfügen im gleichen Spiel';
    sbEl('copyShareLink').textContent='Code kopieren';
}
function shareBaseUrl(){return location.href.split('#')[0];}
function setShareView(view){shareView=view;sbEl('shareLinkTab').setAttribute('aria-pressed',String(view==='link'));sbEl('shareQrTab').setAttribute('aria-pressed',String(view==='qr'));sbEl('shareLinkPanel').hidden=view!=='link';sbEl('shareQrPanel').hidden=view!=='qr';sbEl('shareImportPanel').hidden=view!=='link';if(view==='qr')renderLevelQr();}
function renderLevelQr(){
    const canvas=sbEl('shareQrCanvas'),info=sbEl('shareQrInfo');
    if(!shareUrl){canvas.hidden=true;info.textContent='Link wird erstellt …';return;}
    if(qrRendered===shareUrl&&!canvas.hidden)return;
    canvas.hidden=true;
    const payload=shareUrl;
    const bytes=new TextEncoder().encode(payload);
    if(bytes.length>2953){info.textContent='Das Level ist zu groß für einen einzelnen QR-Code. Verwende den Freigabelink.';return;}
    try{const qr=new ShareQRCode(-1,bytes.length<=2331?0:1);qr.addData(Array.from(bytes,b=>String.fromCharCode(b)).join(''));qr.make();const n=qr.getModuleCount(),scale=Math.max(4,Math.ceil(680/(n+8)));canvas.width=canvas.height=(n+8)*scale;const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.fillStyle='#000';for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(qr.isDark(y,x))ctx.fillRect((x+4)*scale,(y+4)*scale,scale,scale);canvas.hidden=false;qrRendered=shareUrl;info.textContent=localShare?'Scanne den Code und füge ihn unter „Level laden“ ein.':'Scanne den QR-Code, um das Level zu öffnen.';}catch(e){info.textContent='QR-Code konnte nicht erstellt werden. Nutze den Freigabelink.';}
}
async function refreshShare(){
    const revision=++shareRevision;shareCode=shareUrl='';qrRendered='';sbEl('shareUrl').value='';sbEl('shareQrCanvas').hidden=true;sbEl('copyShareLink').disabled=true;
    sbEl('shareStatus').textContent='';sbEl('shareUrl').placeholder='Link wird erstellt …';
    try{const base=shareBaseUrl();const code=await encodeSharedLevel(makeSharedLevel());if(revision!==shareRevision)return;shareCode=code;shareUrl=localShare?code:base+'#level='+code;sbEl('shareUrl').value=shareUrl;sbEl('copyShareLink').disabled=false;if(shareView==='qr')renderLevelQr();}
    catch(e){if(revision!==shareRevision)return;sbEl('shareStatus').textContent=e.message;sbEl('shareUrl').placeholder='Link konnte nicht erstellt werden.';sbEl('shareQrInfo').textContent=e.message;}
}
async function copyShareValue(value){
    if(!value)return;
    try{await navigator.clipboard.writeText(value);sbEl('shareStatus').textContent='';return;}catch(_){}
    const t=document.createElement('textarea');t.value=value;t.style.cssText='position:fixed;left:0;top:0;opacity:0;pointer-events:none;';document.body.append(t);t.select();if(matchMedia('(pointer:coarse)').matches){t.setAttribute('readonly','');t.setSelectionRange(0,value.length);}
    let copied=false;try{copied=document.execCommand('copy');}catch(_){}t.remove();
    if(copied){sbEl('shareStatus').textContent='';sbEl('copyShareLink').focus({preventScroll:true});}
    else{sbEl('shareUrl').focus({preventScroll:true});sbEl('shareUrl').select();sbEl('shareStatus').textContent='Automatisches Kopieren nicht möglich. Der Link ist zum manuellen Kopieren markiert.';}
}
sbEl('shareLinkTab').onclick=()=>setShareView('link');sbEl('shareQrTab').onclick=()=>setShareView('qr');
sbEl('copyShareLink').onclick=()=>copyShareValue(shareUrl);
function applySharedLevel(data,slot,source='shared'){
    persistActiveContext();
    const key=sandboxKey(slot);
    // Beim Überschreiben des aktiven Platzes darf switchFunctionContext
    // nicht versehentlich noch den alten Zustand zurückschreiben.
    if(activeContextKey===key)activeContextKey=null;
    savedContexts[key]=data;sandboxUnlocked=true;updateLevelLocks();
    sandboxUndoStack=[];sandboxRedoStack=[];loadSandbox(slot);
    status.textContent=(source==='preset'?'Vorgefertigtes Level':'Geteiltes Level')+' in Sandbox '+slot+' geladen.';persistActiveContext();
}
function sandboxSlotOccupied(slot){const state=savedContexts[sandboxKey(slot)];const w=state?.world;const f=state?.functions;return !!(state?.description||w&&(w.pipes?.length||w.blocks?.length||w.coins?.length||Object.keys(w.terrain||{}).length||w.water?.length)||f&&(f.fExpression||f.gExpression||Object.values(f.parameters||{}).some(Boolean)));}
let pendingImport=null,importTarget=null;
const importDialog=sbEl('importSlotDialog');
function chooseImportSlot(slot){importTarget=slot;importDialog.querySelectorAll('[data-import-slot]').forEach(btn=>btn.setAttribute('aria-pressed',String(+btn.dataset.importSlot===slot)));const occupied=sandboxSlotOccupied(slot);sbEl('importSlotWarning').textContent=occupied?'Das bisherige Level in Sandbox '+slot+' wird überschrieben.':'Das Level wird in Sandbox '+slot+' gespeichert.';sbEl('confirmImportSlot').disabled=false;sbEl('confirmImportSlot').textContent=occupied?'Überschreiben':'Level laden';}
function requestImportSlot(data,source='shared'){
    persistActiveContext();
    if(pendingImport||importDialog.open)return Promise.resolve(false);
    importTarget=null;
    sbEl('importSlotDescription').textContent=source==='preset'?'Wähle den Speicherplatz für das vorgefertigte Level.':'Wähle den Speicherplatz für das geteilte Level.';
    importDialog.querySelectorAll('[data-import-slot]').forEach(btn=>{const slot=+btn.dataset.importSlot;const state=savedContexts[sandboxKey(slot)];btn.setAttribute('aria-pressed','false');btn.querySelector('small').textContent=sandboxSlotOccupied(slot)?(state?.description?.trim().slice(0,90)||'Belegt'):'Leer';});
    sbEl('confirmImportSlot').disabled=true;sbEl('confirmImportSlot').textContent='Level laden';sbEl('importSlotWarning').textContent='Wähle einen Speicherplatz.';
    return new Promise(resolve=>{pendingImport={data,resolve,source};importDialog.showModal();});
}
importDialog.querySelectorAll('[data-import-slot]').forEach(btn=>btn.onclick=()=>chooseImportSlot(+btn.dataset.importSlot));
sbEl('cancelImportSlot').onclick=()=>importDialog.close();
importDialog.addEventListener('close',()=>{if(pendingImport){const old=pendingImport;pendingImport=null;old.resolve(false);}});
sbEl('confirmImportSlot').onclick=()=>{if(!pendingImport||!importTarget)return;const item=pendingImport;pendingImport=null;importDialog.close();applySharedLevel(item.data,importTarget,item.source);item.resolve(true);};
async function importSharedLevel(raw){const data=await decodeSharedLevel(raw);return requestImportSlot(data);}
let shareImportWarningTimer=0;
function clearShareImportWarning(){clearTimeout(shareImportWarningTimer);sbEl('shareImport').classList.remove('invalid-share');sbEl('shareImport').removeAttribute('aria-invalid');}
function flashShareImportWarning(){clearShareImportWarning();const field=sbEl('shareImport');field.classList.add('invalid-share');field.setAttribute('aria-invalid','true');shareImportWarningTimer=setTimeout(clearShareImportWarning,850);}
sbEl('shareImport').addEventListener('input',clearShareImportWarning);
function presetSandboxData(n){const d=LEVELS[n],terrain={},water=(d.basins||[]).map(b=>({x:b.seedX??(b.from+b.to)/2,surface:b.surface??DEFAULT_WATER_SURFACE}));for(let x=viewXMin;x<goalX;x++){const basin=d.basins?.find(b=>x>=b.from&&x<b.to);const h=basin?(basin.swimmable?-2:BASIN_DEATH_Y):0;const t=d.terrain?.[x]||[h,h];if(t[0]!==0||t[1]!==0)terrain[x]=[...t];}let id=1;const pipes=d.pipes.map(p=>({...p,id:id++,sandbox:true})),blocks=d.blocks.map(([x,y])=>({id:id++,x:x+.5,y:y+.5,sandbox:true})),coins=[];const add=(x,y)=>{if(!coins.some(c=>Math.hypot(c.x-x,c.y-y)<1e-7))coins.push({x,y,id:id++,hit:false,sandbox:true});};d.targets.forEach(t=>t.xs.forEach(x=>add(x,evaluateFunction(t,x))));(d.extraStars||[]).forEach(([x,y])=>add(x,y));return {description:'',functions:defaultFunctionsForContext('sandbox'),world:{terrain,water,pipes,blocks,coins,nextSandboxId:id}};}
const presetDialog=sbEl('presetLevelDialog');
for(let n=1;n<=MAX_LEVEL;n++){const b=document.createElement('button');b.type='button';b.textContent='Level '+n;b.title=LEVELS[n].title;b.onclick=()=>{presetDialog.close();requestImportSlot(presetSandboxData(n),'preset');};sbEl('presetChoices').append(b);}
sbEl('openPresetLevel').onclick=()=>{if(!presetDialog.open)presetDialog.showModal();};sbEl('closePresetLevel').onclick=()=>presetDialog.close();
sbEl('importShare').onclick=async()=>{clearShareImportWarning();sbEl('shareStatus').textContent='';try{if(await importSharedLevel(sbEl('shareImport').value)){sbEl('shareImport').value='';sbEl('shareStatus').textContent='';}}catch(e){flashShareImportWarning();}};
let openedHash='';async function openSharedHash(){const hash=location.hash;if(!/(?:^#|&)level=/.test(hash)||hash===openedHash)return;if(helpDialog.open){helpDialog.addEventListener('close',openSharedHash,{once:true});return;}openedHash=hash;try{await importSharedLevel(hash);}catch(e){status.textContent='Geteiltes Level konnte nicht geladen werden: '+e.message;}}
window.addEventListener('hashchange',openSharedHash);

