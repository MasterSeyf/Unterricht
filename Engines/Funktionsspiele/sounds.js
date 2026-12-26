// Kurze Originalklänge mit kontrollierter Gesamtlautstärke. Web Audio ohne externe Dateien.
const soundEnabled=true;
let audioContext=null,soundMaster=null,soundUnlocked=false;
const soundLast=new Map();let liveVoices=0;
let audioPrimed=false;
const pendingSounds=new Map();
function flushPendingSounds(){
    if(!audioReady())return;
    const now=performance.now(), items=[...pendingSounds];pendingSounds.clear();
    for(const [name,item] of items)if(now-item.at<650)playSound(name,item.strength);
}
function unlockSound(event){
    if(!soundEnabled||document.hidden||event?.isTrusted===false)return;
    soundUnlocked=true;
    try{
        if(!audioContext||audioContext.state==='closed'){
            const C=window.AudioContext||window.webkitAudioContext;if(!C)return;
            audioContext=new C();audioNoiseBuffer=null;audioPrimed=false;liveVoices=0;soundLast.clear();
            soundMaster=audioContext.createGain();soundMaster.gain.value=.95;
            const limiter=audioContext.createDynamicsCompressor();limiter.threshold.value=-15;limiter.knee.value=18;limiter.ratio.value=4;limiter.attack.value=.004;limiter.release.value=.12;soundMaster.connect(limiter);limiter.connect(audioContext.destination);
            audioContext.addEventListener('statechange',()=>{if(audioReady())flushPendingSounds();});
        }
        // Safari: resume und eine stille Quelle im echten Klick; auch interrupted.
        const ctx=audioContext;
        if(ctx.state!=='running')ctx.resume().then(()=>{if(audioContext===ctx)flushPendingSounds();}).catch(()=>{});
        if(!audioPrimed||ctx.state!=='running'){
            const silent=ctx.createBufferSource();silent.buffer=ctx.createBuffer(1,128,ctx.sampleRate);silent.connect(ctx.destination);silent.onended=()=>silent.disconnect();silent.start(0);audioPrimed=true;
        }
        flushPendingSounds();
    }catch(_){}
}
const soundNotes={skinAccept:[[523.25,.12,.075],[659.25,.14,.065,.075],[783.99,.19,.075,.15]],skinReject:[[280,.10,.075,0,205],[180,.14,.065,.09,145]],click:[[400,.055,.055]],star:[[660,.09,.095],[880,.13,.065,.055]],start:[[330,.08,.06],[440,.11,.055,.06]],pause:[[330,.07,.055]],resume:[[440,.08,.055]],reset:[[440,.07,.055],[300,.09,.05,.06]],water:[[220,.13,.075,0,95]],break:[[125,.13,.08,0,65]],wilt:[[250,.18,.07,0,95]],place:[[390,.07,.05]],remove:[[300,.10,.05,0,160]],death:[[310,.13,.075],[235,.15,.065,.11],[175,.20,.045,.24]],flag:[[440,.10,.045],[550,.13,.045,.1]],success:[[440,.15,.085],[550,.15,.07,.12],[660,.24,.075,.24]],miss:[[330,.14,.055],[270,.17,.045,.13]],firework:[[100,.14,.04,0,48]],fall:[[300,.15,.033,0,175]],levelSelect:[[280,.07,.050],[415,.09,.040,.05]]};
let audioNoiseBuffer=null,flagSoundVoice=null;
let levelSoundCursor=0,levelSoundActive=false,initialBuildWaiting=false;
function audioReady(){return soundEnabled&&soundUnlocked&&audioContext&&audioContext.state==='running'&&!document.hidden;}
function noiseBuffer(){
    if(!audioNoiseBuffer){
        audioNoiseBuffer=audioContext.createBuffer(1,Math.ceil(audioContext.sampleRate*2),audioContext.sampleRate);
        const a=audioNoiseBuffer.getChannelData(0);let seed=21431;
        for(let i=0;i<a.length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;a[i]=seed/2147483648-1;}
    }
    return audioNoiseBuffer;
}
function audioEnvelope(g,t,duration,volume,attack=.006){
    g.gain.setValueAtTime(.0001,t);g.gain.linearRampToValueAtTime(Math.max(.0002,volume),t+Math.min(attack,duration*.3));g.gain.exponentialRampToValueAtTime(.0001,t+duration);
}
function soundTone(t,hz,duration,volume,endHz=hz,type='sine',attack=.006){
    if(liveVoices>=36)return;
    const o=audioContext.createOscillator(),g=audioContext.createGain();
    o.type=type;o.frequency.setValueAtTime(hz,t);o.frequency.exponentialRampToValueAtTime(endHz,t+duration);
    audioEnvelope(g,t,duration,volume,attack);o.connect(g);g.connect(soundMaster);liveVoices++;
    o.onended=()=>{liveVoices--;o.disconnect();g.disconnect();};o.start(t);o.stop(t+duration+.012);
}
function soundNoise(t,duration,volume,hz,endHz=hz,q=.7,type='bandpass',attack=.005){
    if(liveVoices>=36)return;
    const n=audioContext.createBufferSource(),f=audioContext.createBiquadFilter(),g=audioContext.createGain();
    n.buffer=noiseBuffer();f.type=type;f.Q.value=q;f.frequency.setValueAtTime(hz,t);f.frequency.exponentialRampToValueAtTime(endHz,t+duration);
    audioEnvelope(g,t,duration,volume,attack);n.connect(f);f.connect(g);g.connect(soundMaster);liveVoices++;
    n.onended=()=>{liveVoices--;n.disconnect();f.disconnect();g.disconnect();};n.start(t,Math.random()*.8);n.stop(t+duration+.012);
}
function metalContact(t,force=1,pitch=1){
    // Dumpfer Anschlag, unharmonische Metallresonanzen und kurzes Rasseln.
    soundNoise(t,.055,.16*force,1900*pitch,850*pitch,1.3);
    soundTone(t,183*pitch,.085,.065*force,145*pitch,'triangle');
    soundTone(t,521*pitch,.092,.062*force,509*pitch);
    soundTone(t,1087*pitch,.075,.034*force,1068*pitch);
    soundTone(t,1733*pitch,.049,.019*force);
}
function playSound(name,strength=1){
    if(!audioReady()){if(soundUnlocked&&audioContext&&!document.hidden&&audioContext.state!=='closed'){pendingSounds.set(name,{strength,at:performance.now()});if(pendingSounds.size>8)pendingSounds.delete(pendingSounds.keys().next().value);}return;}
    const now=audioContext.currentTime;
    const wait=({firework:0,click:.055,land:.09,bridgeLand:.09,star:.09,bridgeStep:.06,blockStep:.06,grassStep:.06,sandStep:.06,levelPop:.07,waterEnter:.12})[name]??.12;
    if(now-(soundLast.get(name)??-100)<wait)return;soundLast.set(name,now);
    strength=Math.max(.35,Math.min(1.5,strength));
    if(name==='firework'){
        // Ein weicher, aber auf kleinen Lautsprechern hörbarer Knall mit Nachhall.
        const v=.9+Math.random()*.16;
        soundNoise(now,.26,.32*v,1200,420,.7,'lowpass',.009);
        soundNoise(now+.015,.42,.19*v,580,180,.65,'bandpass',.018);
        soundTone(now,185,.23,.21*v,87,'triangle',.009);
        soundTone(now+.012,340,.12,.075*v,148,'sine',.008);
        soundNoise(now+.085,.23,.07*v,1900,850,.7,'bandpass',.024);
        return;
    }
    if(name==='simulate'||name==='deconstruct'){
        // Vier mechanische Rastvorgänge über die 460-ms-Brückenanimation.
        const building=name==='simulate';
        soundNoise(now,.40,.085,building?470:950,building?1050:340,1.3,'bandpass',.035);
        [0,.085,.19,.32].forEach((d,i)=>metalContact(now+d,i===3?.94:.65,(building?[.77,.91,1.04,.85]:[1.07,.9,.78,.67])[i]));
        return;
    }
    if(name==='bridgeStep'||name==='bridgeLand'){
        metalContact(now,(name==='bridgeLand'?1.05:.57)*strength,.91+Math.random()*.16);return;
    }
    if(name==='blockStep'||name==='grassStep'||name==='sandStep'){
        const pitch=.91+Math.random()*.18;
        if(name==='blockStep'){
            soundTone(now,155*pitch,.075,.075*strength,98*pitch,'sine',.005);
            soundTone(now,320*pitch,.052,.031*strength,260*pitch,'triangle');
            soundNoise(now,.055,.055*strength,780*pitch,340*pitch,.7,'lowpass');
        }else if(name==='grassStep'){
            soundNoise(now,.075,.085*strength,1250*pitch,580*pitch,.65,'bandpass',.012);
            soundTone(now,105*pitch,.06,.033*strength,72*pitch);
        }else{
            soundNoise(now,.105,.095*strength,680*pitch,330*pitch,.6,'lowpass',.014);
            soundNoise(now+.018,.055,.025*strength,1300*pitch,720*pitch,.7,'bandpass',.012);
        }
        return;
    }
    if(name==='land'){
        soundNoise(now,.115,.22*strength,420,115,.85,'lowpass');
        soundTone(now,112,.13,.14*strength,51,'sine',.003);return;
    }
    if(name==='waterEnter'){
        // Breites Platschen mit abklingendem Rauschen und zwei kleinen Blasen.
        soundNoise(now,.29,.155*strength,940,320,.55,'lowpass',.027);
        soundNoise(now+.025,.25,.075*strength,440,155,.55,'lowpass',.035);
        soundTone(now+.065,205,.14,.048*strength,102,'sine',.025);
        soundTone(now+.14,330,.12,.025*strength,160,'sine',.022);return;
    }
    if(name==='levelPop'){
        const pitch=.9+Math.random()*.25;
        soundNoise(now,.055,.07,950*pitch,450*pitch,1.1);
        soundTone(now,290*pitch,.085,.045,490*pitch,'sine');return;
    }
    for(const [hz,duration,volume,delay=0,endHz=hz] of soundNotes[name]||[])
        soundTone(now+delay,hz,duration,volume,endHz,'sine',.009);
}
function stopFlagSound(){
    if(!flagSoundVoice)return;
    const {n,f,g}=flagSoundVoice;flagSoundVoice=null;
    const now=audioContext.currentTime;g.gain.cancelScheduledValues(now);g.gain.setTargetAtTime(.0001,now,.018);
    try{n.stop(now+.09);}catch(_){}
}
function startFlagSound(){
    if(flagSoundVoice||!audioReady()||paused||!flagLowering)return;
    const now=audioContext.currentTime, n=audioContext.createBufferSource(),f=audioContext.createBiquadFilter(),g=audioContext.createGain();
    n.buffer=noiseBuffer();n.loop=true;f.type='lowpass';f.Q.value=.48;f.frequency.value=470;
    g.gain.setValueAtTime(.0001,now);g.gain.setTargetAtTime(.065,now,.13);
    n.connect(f);f.connect(g);g.connect(soundMaster);flagSoundVoice={n,f,g};
    n.onended=()=>{n.disconnect();f.disconnect();g.disconnect();};n.start(now);
}
function updateFlagSound(progress){
    startFlagSound();if(!flagSoundVoice)return;
    const now=audioContext.currentTime;
    flagSoundVoice.f.frequency.setTargetAtTime(470-135*progress+12*Math.sin(progress*18),now,.045);
    flagSoundVoice.g.gain.setTargetAtTime(.065*Math.min(1,Math.max(.03,(1-progress)*9)),now,.085);
}
function tickLevelAppearanceSound(t){
    if(!levelSoundActive||!appearanceAnimating||initialBuildWaiting)return;
    const total=pipes.length+activeBlocks().length+1+coins.length+(level===STORK_LEVEL&&!storkReturned?1:0);
    const index=Math.min(total-1,Math.floor((t-appearanceStartedAt)/APPEAR_STAGGER));
    if(index>=levelSoundCursor){levelSoundCursor=index+1;playSound('levelPop');}
    if(levelSoundCursor>=total)levelSoundActive=false;
}
function surfaceStepSound(x,y){
    const eps=1e-5;
    if(supportedBlockAt(x)||activeBlocks().some(b=>x>=b.x-.5-eps&&x<=b.x+.5+eps&&Math.abs(y-b.y-.5)<eps))return 'blockStep';
    if(Math.abs(y-terrainFloor(x))<eps){
        // Dasselbe Material wie im Oberflächenstreifen: Mittelpunkt des Teilblocks.
        const i=Math.min(viewXMax-1,Math.max(viewXMin,Math.floor(x)));
        const col=Math.min(2,Math.max(0,Math.floor((x-i)*3)));
        const mid=i+(col+.5)/3;
        return groundSurfaceWet(mid,terrainFloor(mid),basinsForLevel(),waterObstacleRects())?'sandStep':'grassStep';
    }
    if(!IS_JUMP&&playerCurveIndex!==null&&currentBridgePlan()[playerCurveIndex-1].some(([a,b])=>x>=a-eps&&x<=b+eps))return 'bridgeStep';
    return null;
}
function landingSound(onBridge,speed){
    // Die Routenberechnung verwendet dieselbe Physik, darf aber keinen Ton auslösen.
    if(running&&(IS_JUMP||!bridgePredictionGeometry))playSound(onBridge?'bridgeLand':'land',Math.max(.6,Math.min(1.5,speed/.010)));
}
document.addEventListener('pointerdown',e=>{if(e.pointerType!=='touch')unlockSound(e);},{capture:true});
for(const type of ['click','pointerup','touchend','keydown'])document.addEventListener(type,unlockSound,{capture:true,passive:true});
function playUiClick(){playSound('click');}
document.addEventListener('click',e=>{const b=e.target.closest?.('button');if(b&&!b.disabled&&!['simulate','start','stop','reset','sandbox'].includes(b.id)&&!b.matches('.level,.sandboxSlots button,.skinChoice'))playUiClick();},true);
document.addEventListener('visibilitychange',()=>{if(document.hidden){stopFlagSound();pendingSounds.clear();}else if(audioReady()&&flagLowering&&!paused)startFlagSound();});

