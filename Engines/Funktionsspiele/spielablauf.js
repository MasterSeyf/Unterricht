let simulationPrepared=false;
function updateMainControlState(){
    const simulateBtn=document.getElementById('simulate');
    const startBtn=document.getElementById('start');
    const stopBtn=document.getElementById('stop');
    const resetBtn=document.getElementById('reset');
    const setDisabled=(button,value)=>{if(button&&button.disabled!==value)button.disabled=value;};
    setDisabled(simulateBtn,!!(storkFlight || paused || running || flagLowering || celebrationMode || attemptEnded || deathLocked));
    setDisabled(startBtn,!!(storkFlight || paused || (!IS_JUMP&&!simulationPrepared) || running || flagLowering || celebrationMode || attemptEnded || deathLocked));
    setDisabled(stopBtn,!!(!paused && !running && !flagLowering && !celebrationMode && !storkFlight));
    const label=paused?'Fortsetzen':'Pausieren';
    if(stopBtn.textContent!==label)stopBtn.textContent=label;
    const title=label+' (P)';if(stopBtn.title!==title)stopBtn.title=title;
    setDisabled(resetBtn,!attemptStarted&&!simulationPrepared&&!storkReturned&&!storkFlight);
}
function setSimulationPrepared(prepared){
    if(simulationPrepared!==prepared)playSound(prepared?'simulate':'deconstruct');
    simulationPrepared=prepared;
    updateMainControlState();
}

const quizDialog=document.getElementById('levelQuizDialog'),quizCheck=document.getElementById('levelQuizCheck'),quizRetry=document.getElementById('levelQuizRetry'),quizChoices=document.getElementById('levelQuizChoices'),quizFeedback=document.getElementById('levelQuizFeedback');
let quizLevel=null,quizSelection=null,quizAnswered=false;
function closeLevelQuiz(){quizLevel=null;quizSelection=null;quizAnswered=false;if(quizDialog.open)quizDialog.close();}
// Das native modale Fenster bleibt im Fokus, wird jedoch am sichtbaren
// Spielfeld statt an der Mitte der ganzen Webseite ausgerichtet.
function positionLevelQuiz(){
    if(!quizDialog.open)return;
    const r=svg.getBoundingClientRect();
    const touchViewport=matchMedia('(hover:none) and (pointer:coarse)').matches?window.visualViewport:null;
    const vw=touchViewport?.width||document.documentElement.clientWidth,vh=touchViewport?.height||document.documentElement.clientHeight;
    // Bei sehr kleinen Ansichten bleibt das Fenster bedienbar, auch wenn
    // das Spielfeld selbst niedriger als der Dialog ist.
    const w=Math.max(1,Math.min(510,vw-16,r.width-12));
    const maxH=Math.max(1,Math.min(vh-16,r.height>=260?r.height-12:vh-16));
    quizDialog.style.width=`${w}px`;
    quizDialog.style.maxHeight=`${maxH}px`;
    const left=Math.max(8,Math.min(vw-8-quizDialog.offsetWidth,r.left+r.width/2-quizDialog.offsetWidth/2));
    const top=Math.max(8,Math.min(vh-8-quizDialog.offsetHeight,r.top+r.height/2-quizDialog.offsetHeight/2));
    quizDialog.style.left=`${left}px`;quizDialog.style.top=`${top}px`;
}
window.addEventListener('resize',positionLevelQuiz);
window.addEventListener('scroll',positionLevelQuiz,{passive:true});
if(typeof ResizeObserver!=='undefined')new ResizeObserver(positionLevelQuiz).observe(svg);
function openLevelQuiz(n){
    const q=LEVEL_QUIZZES[n];quizLevel=n;quizSelection=null;quizAnswered=false;
    document.getElementById('levelQuizSubtitle').textContent=`Level ${n} · Beantworte die Frage, um das Level abzuschließen.`;
    document.getElementById('levelQuizQuestion').textContent=q.question;
    quizFeedback.textContent='';quizFeedback.className='';quizCheck.textContent='Antwort überprüfen';quizCheck.disabled=true;quizRetry.hidden=false;quizRetry.disabled=false;quizRetry.style.visibility='';
    document.getElementById('quizCorrectReserve').textContent='Richtig! '+q.explanation;
    document.getElementById('quizWrongReserve').textContent='Noch nicht richtig. '+q.hint;
    quizChoices.replaceChildren();
    q.choices.forEach((answer,i)=>{const button=document.createElement('button');button.type='button';button.className='quizChoice';button.setAttribute('aria-pressed','false');const letter=document.createElement('span');letter.className='quizLetter';letter.textContent=String.fromCharCode(65+i);const text=document.createElement('span');text.textContent=answer;button.append(letter,text);button.onclick=()=>{if(quizAnswered)return;quizSelection=i;for(const [j,b] of [...quizChoices.children].entries()){b.setAttribute('aria-pressed',String(i===j));b.classList.remove('is-incorrect');}quizFeedback.textContent='';quizFeedback.className='';quizCheck.disabled=false;};quizChoices.append(button);});
    status.textContent='Alle Sterne eingesammelt. Beantworte noch die Verständnisfrage.';
    quizDialog.showModal();positionLevelQuiz();document.getElementById('levelQuizTitle').focus({preventScroll:true});
}
quizDialog.addEventListener('cancel',e=>e.preventDefault());
// Enter prüft die gewählte Antwort unabhängig vom fokussierten Knopf.
document.addEventListener('keydown',e=>{
    if(!quizDialog.open||e.key!=='Enter'||e.isComposing||e.ctrlKey||e.metaKey||e.altKey)return;
    e.preventDefault();e.stopPropagation();
    if(!e.repeat&&!quizCheck.disabled)quizCheck.click();
},true);
quizRetry.onclick=()=>{closeLevelQuiz();resetRunState();status.textContent='Lauf zurückgesetzt.';scene();persistActiveContext();};
quizCheck.onclick=()=>{
    if(quizLevel!==level||quizSelection===null)return;
    if(quizAnswered){closeLevelQuiz();beginWinCelebration();scene();if(!raf){last=0;raf=requestAnimationFrame(animate);}return;}
    const q=LEVEL_QUIZZES[quizLevel],correct=quizSelection===q.correct;
    quizChoices.children[quizSelection].classList.add(correct?'is-correct':'is-incorrect');
    quizFeedback.className=correct?'correct':'wrong';quizFeedback.textContent=correct?'Richtig! '+q.explanation:'Noch nicht richtig. '+q.hint;
    if(correct){quizAnswered=true;for(const b of quizChoices.children)b.disabled=true;quizRetry.disabled=true;quizRetry.style.visibility='hidden';quizCheck.textContent='Weiter';completeRegularLevel();playSound('success');}
    else{quizCheck.disabled=true;playSound('miss');}
};
function completeRegularLevel(){
    const wasComplete=solvedLevels.size===MAX_LEVEL;
    if(!solvedLevels.has(level))earnedStars+=levelStarTotal(level);
    const awardBonus=eggLevel()&&easterEggActivated&&!bonusClaimed();
    if(awardBonus){
        if(level===BONUS_LEVEL)eggBonusClaimed=true;else eggBonus10Claimed=true;eggBonusAwardedThisRun=true;
        eggBonusRevealed=EGG_BONUS_TOTAL;earnedStars+=EGG_BONUS_TOTAL;
        updateCoinCount();
    }
    solvedLevels.add(level);syncSkinPicker();
    if(!wasComplete&&solvedLevels.size===MAX_LEVEL)launchFinalFireworks();
    if(level<MAX_LEVEL)unlockedLevel=Math.max(unlockedLevel,level+1);else sandboxUnlocked=true;
    updateLevelLocks();persistSavedContexts();
    status.innerHTML=level===MAX_LEVEL?`<span class="ok">Level ${MAX_LEVEL} geschafft! Die Sandbox ist jetzt verfügbar. 🎉</span>`:`<span class="ok">Level ${level} geschafft! Level ${level+1} ist jetzt verfügbar. 🎉</span>`;
}
function beginWinCelebration(){
    celebrationMode='jump';celebrationElapsed=0;celebrationAltitude=0;playerX=goalX;playerMood='normal';playerArrivalAltitude=0;playerFallAltitude=null;playerFallVelocity=0;playerSupportedBlockId=null;
}
function finishFlagAnimation() {
    stopFlagSound();
    flagLowering = false;
    attemptEnded = true;
    const success = allCoinsCollected();
    if(success&&level>0&&LEVEL_QUIZZES[level]&&!solvedLevels.has(level)){openLevelQuiz(level);return;}
    playSound(success?'success':'miss');
    const got = coins.filter(c => c.hit).length;
    if (level === 0) {
        if (coins.length === 0) {
            status.textContent = 'Zielflagge erreicht.';
        }
        else if (allCoinsCollected()) {
            status.innerHTML = '<span class="ok">Sandbox geschafft! Alle Sterne wurden eingesammelt und die Zielflagge erreicht. 🎉</span>';
        }
        else {
            status.innerHTML = `<span class="coinsMissed">Zielflagge erreicht, aber nicht alle Sterne wurden eingesammelt (${got} von ${coins.length}). Drücke Reset und versuche es erneut. 🚩</span>`;
        }
    }
    else if (allCoinsCollected()) {
        completeRegularLevel();
    }
    else {
        status.innerHTML = `<span class="coinsMissed">Nicht alle Sterne wurden eingesammelt (${got} von ${coins.length}). Level ${level} ist noch nicht geschafft. Drücke „Reset“ und versuche es erneut. ❌</span>`;
    }
    if (!success) playerMood=coins.length?'sad':'normal';
    if (success) beginWinCelebration();
}
// ── Spielschleife und Versuchszustand ──
let jumpTimeRemainder=0;
function animate(t) {
    if(paused){raf=0;return;}
    if (!storkFlight && !running && !flagLowering && !celebrationMode && !appearanceAnimating && !blockDebris.length && !despawnAnimations.length && !objectAppearances.length) {
        raf = 0;
        return;
    }
    if (!last)
        last = t;
    const dt = Math.min(40, t - last);
    last = t;
    updateBlockDebris(dt);
    despawnAnimations = despawnAnimations.filter(item => t - item.startedAt < despawnDuration(item));
    objectAppearances = objectAppearances.filter(item => t - item.startedAt < APPEAR_DURATION + item.index * APPEAR_STAGGER);
    if (celebrationMode === 'jump') {
        celebrationElapsed += dt;
        const progress = Math.min(1, celebrationElapsed / CELEBRATION_JUMP_DURATION);
        playerX = goalX + (CELEBRATION_END_X - goalX) * progress;
        celebrationAltitude = CELEBRATION_JUMP_HEIGHT * 4 * progress * (1 - progress);
        playerArrivalAltitude = celebrationAltitude;
        if (progress >= 1) {
            celebrationMode = 'dance';
            celebrationElapsed = 0;
            celebrationAltitude = 0;
            playerX = CELEBRATION_END_X;
            playerArrivalAltitude = 0;
            playerMood = 'normal';
        }
    }
    else if (celebrationMode === 'dance') {
        celebrationElapsed += dt;
        playerX = CELEBRATION_END_X;
        celebrationAltitude = 0;
        playerArrivalAltitude = 0;
    }
    if(storkFlight)advanceStorkTransport(dt);
    const flagWasLowering=flagLowering;
    // Nur vollständige 2-ms-Schritte ausführen, Restzeit für den nächsten Frame merken.
    if(IS_JUMP && running)jumpTimeRemainder+=dt;
    const steps=IS_JUMP?Math.floor(jumpTimeRemainder/2):1;
    if(IS_JUMP)jumpTimeRemainder-=steps*2;
    const frameDuration=dt;
    for(let sub=0;running && sub<steps;sub++){
        const dt=IS_JUMP?2:frameDuration;
        const previousX = playerX;
        const previousBaseY = trajectoryY(previousX);
        const previousCurveIndex = playerCurveIndex;
        const wasFalling=playerFallAltitude!==null;
        const wasWet=!!basinAt(previousX,previousBaseY+1e-6);
        playerX = Math.min(goalX, playerX + dt * playerWalkingSpeed(previousX,previousBaseY));
        const wall=risingTerrainWallContact(previousX,playerX,previousBaseY,previousCurveIndex,dt);
        if(wall){
            // Auch in einer Schlucht ist die senkrechte Erdwand ein echtes
            // Hindernis. Kein wiederholtes Zurücksetzen auf dieselbe X-Position.
            playerX=wall.edge-1e-7;
            playerCurveIndex=null;playerSupportedBlockId=null;playerSlideBlockId=null;
            playerFreeY=wall.y;playerFallAltitude=null;playerFallVelocity=0;
            running=false;playerMood='hurt';deathLocked=true;deathCause='collision';playSound('death');
            status.innerHTML=`<strong style="color:#b91c1c">Die Spielfigur ist gegen eine Erdwand gestoßen. Nutze eine passende ${MESSAGE.path} oder Erdrampe.</strong>`;
            scene();
            raf=(appearanceAnimating||blockDebris.length||despawnAnimations.length||objectAppearances.length)?requestAnimationFrame(animate):0;
            return;
        }
        updateCurveRideState(previousX, playerX);
        const pathY = trajectoryY(playerX);
        const undersideHit = collidedWithBlockUnderside(previousBaseY, pathY, playerX);
        if (undersideHit) {
            // Starte den Fall an der tatsächlichen Kontaktposition, auch wenn ein steiler Graph
            // die Blockunterkante innerhalb eines Animationsschritts deutlich überschritten hätte.
            shatterBlock(undersideHit, Math.min(pathY, undersideHit.y - .5 - PLAYER_HEADROOM));
        }
        else {
            updatePlayerBlockSupport(playerX, dt, previousBaseY, previousX);
            if(!IS_JUMP)enforceCurveSupport(previousX,previousBaseY,playerX,dt);
        }
        recordTraversedCurve(previousX, playerX, previousCurveIndex, previousBaseY);
        const rawY = trajectoryY(playerX);
        if(!wasWet&&basinAt(playerX,rawY+1e-6))playSound('waterEnter',wasFalling?1.15:1);
        if(!wasFalling&&playerFallAltitude!==null)playSound('fall');
        // Ein Fuß setzt jeweils beim Nulldurchgang der sichtbaren Gangphase sin(8*x) auf.
        // Nur echte Brückensegmente, nicht Graphen auf Boden/Blockoberkanten, klingen metallisch.
        if(!wasFalling&&playerFallAltitude===null&&playerMood==='normal'&&
            Math.floor(previousX*8/Math.PI)<Math.floor(playerX*8/Math.PI)){
            const step=surfaceStepSound(playerX,rawY);if(step)playSound(step);
        }
        if(eggLevel()&&!easterEggActivated){
            const eggBlock=activeBlocks().find(b=>b.id===eggBlockId());
            if(eggBlock&&playerFallAltitude===null&&playerX>=eggBlock.x-(level===STORK_LEVEL?.15:.5)&&playerX<=eggBlock.x+.5&&Math.abs(rawY-(eggBlock.y+.5))<1e-6&&(supportedBlockAt(playerX)?.id===eggBlock.id||level===STORK_LEVEL)){
                easterEggActivated=true;easterEggAt=performance.now();
                emitFinalRocket(true);emitFinalRocket(true,.38);emitFinalRocket(true,.76);playSound('click');
            }
        }
        const shownY = rawY;
        updateCameraFollow(rawY,previousBaseY);
        if (terrainAt(playerX)==='pit' && rawY<=BASIN_DEATH_Y) {
            playerCurveIndex=null;playerFallAltitude=BASIN_DEATH_Y;playerFallVelocity=0;
            running=false;playerMood='hurt';deathLocked=true;deathCause='boundary';playSound('death');
            status.innerHTML=`<strong style="color:#b91c1c">Die Spielfigur hat den unteren Rand der Schlucht bei y = −8 erreicht. Drücke Reset und finde eine passende ${MESSAGE.path}.</strong>`;
            scene();raf=0;return;
        }
        // Die Figur hat eine sichtbare Höhe. Stoppe vor dem oberen Rand, statt sie aus dem Bild fliegen zu lassen.
        if (hitsUpperBoundary(shownY) || playerX - PLAYER_HALF_WIDTH < xMin) {
            running = false;
            playerMood = 'hurt';
            deathLocked = true;
            const upperHit=hitsUpperBoundary(shownY);
            deathCause=upperHit?'upper-collision':'boundary';
            if(upperHit){
                // Kontakt innerhalb des letzten Bewegungsschritts bestimmen, statt
                // den bereits über die Decke hinausgelaufenen Zustand darzustellen.
                const limit=(IS_JUMP?yMax:viewYMax)-PLAYER_HEADROOM;
                const contactY=previousBaseY<limit?Math.min(shownY,limit):previousBaseY;
                if(previousBaseY<limit&&shownY>previousBaseY){
                    const fraction=clamp((contactY-previousBaseY)/(shownY-previousBaseY),0,1);
                    playerX=previousX+(playerX-previousX)*fraction;
                }else if(previousBaseY>=limit){playerX=previousX;}
                playerArrivalAltitude=contactY;
                playerFallAltitude=null;playerFallVelocity=0;
                updateCameraFollow(contactY,previousBaseY);
            }
            playSound('death');
            status.innerHTML = '<strong style="color:#b91c1c">Die Spielfigur ist zu hoch gelaufen und hat den oberen Rand berührt. Drücke Reset für einen neuen Versuch. ⚠️</strong>';
            scene();
            if (appearanceAnimating || blockDebris.length || despawnAnimations.length || objectAppearances.length)
                raf = requestAnimationFrame(animate);
            else
                raf = 0;
            return;
        }
        const blockHit = collidedWithBlockSide();
        if (blockHit) {
            running = false;
            playerMood = 'hurt';
            deathLocked = true;deathCause='collision';playSound('death');
            status.innerHTML = '<strong style="color:#b91c1c">Die Spielfigur ist gegen die Seite eines Blocks gestoßen. Drücke Reset für einen neuen Versuch. 💥</strong>';
            scene();
            if (appearanceAnimating || blockDebris.length || despawnAnimations.length || objectAppearances.length)
                raf = requestAnimationFrame(animate);
            else
                raf = 0;
            return;
        }
        const pipe = collidedWithPipe();
        if (pipe) {
            running = false;
            playerMood = 'hurt';
            deathLocked = true;deathCause='collision';playSound('death');
            status.innerHTML = `<strong style="color:#b91c1c">Autsch! Die Spielfigur hat ${pipe.kind==='cactus'?'einen Kaktus':'eine Fresspflanze'} berührt. Drücke Reset für einen neuen Versuch. ${pipe.kind==='cactus'?'🌵':'🌱'}</strong>`;
            scene();
            if (appearanceAnimating || blockDebris.length || despawnAnimations.length || objectAppearances.length)
                raf = requestAnimationFrame(animate);
            else
                raf = 0;
            return;
        }
        updateCoins(previousX, previousBaseY);
        if(maybeStartStorkTransport(rawY)){scene();raf=requestAnimationFrame(animate);return;}
        if (playerX >= goalX) {
            playerX = goalX;
            running = false;
            flagLowering = true;playSound('flag');
            flagElapsed = 0;
            flagY = FLAG_TOP;
            playerArrivalStartAltitude = trajectoryY(playerX);
            playerArrivalAltitude = playerArrivalStartAltitude;
            flagDuration = FLAG_SLIDE_DURATION;
            startFlagSound();
            playerMood = 'checking';

        }
        else if (level === 0 && playerX >= xMax - .35) {
            playerX = xMax - .35;
            running = false;
            status.textContent = 'Zielflagge nicht erreicht. Drücke Reset für einen neuen Lauf.';
            scene();
            raf = 0;
            return;
        }
    }
    if (flagLowering && flagWasLowering) {
        flagElapsed += dt;
        const progress = Math.min(1, flagElapsed / flagDuration);
        updateFlagSound(progress);
        flagY = FLAG_TOP + (FLAG_BOTTOM - FLAG_TOP) * progress;
        const previousArrival=playerArrivalAltitude;
        playerArrivalAltitude = playerArrivalStartAltitude * (1 - progress);
        updateCameraFollow(playerArrivalAltitude,previousArrival);
        if (progress >= 1) {
            playerArrivalAltitude = 0;
            finishFlagAnimation();
        }
    }
    if (appearanceAnimating&&!initialBuildWaiting) {
        tickLevelAppearanceSound(t);
        const lastAppearanceIndex = pipes.length + activeBlocks().length + coins.length+(level===STORK_LEVEL&&!storkReturned?1:0);
        if (t - appearanceStartedAt >= APPEAR_DURATION + lastAppearanceIndex * APPEAR_STAGGER)
            appearanceAnimating = false;
    }
    scene();
    if (storkFlight || running || flagLowering || celebrationMode || appearanceAnimating || blockDebris.length || despawnAnimations.length || objectAppearances.length)
        raf = requestAnimationFrame(animate);
    else
        raf = 0;
}
function applyFunctionInputs(){
    const pair=readPreviewPair();p=pair.first;p2=pair.second;pathVisible=!pair.empty;
    if(IS_JUMP && pair.empty){scene();status.textContent=pair.errors.join("\n")||MESSAGE.missing;return false;}
    if(pair.errors.length){scene();status.textContent=pair.errors.join('\n');return !pair.empty;}
    return true;
}
function appendFunctionWarnings(){const errors=readPreviewPair().errors;if(errors.length)status.textContent+='\n'+errors.join('\n');}

function simulateRun(){
    if(storkFlight||paused||running)return;
    if (deathLocked) {
        status.textContent = 'Dieser Lauf ist vorbei. Drücke zuerst „Reset“, um einen neuen Lauf zu starten.';
        return;
    }
    if (attemptEnded) {
        status.textContent = 'Dieser Lauf ist beendet. Wähle das freigeschaltete nächste Level oder drücke Reset für einen neuen Versuch.';
        return;
    }
    if (flagLowering) {
        if (!raf) { last = 0; raf = requestAnimationFrame(animate); }
        return;
    }
    if(!applyFunctionInputs()) return;
    setSimulationPrepared(true);
    scene();
    status.textContent=isHiddenPreviewMode()?'Simulation vorbereitet. Starte die Spielfigur; der Laufweg wird erst beim Laufen sichtbar.':MESSAGE.ready;
    appendFunctionWarnings();
}
function startRun() {
    if(storkFlight||paused||running)return;
    if (deathLocked) {
        status.textContent = 'Dieser Lauf ist vorbei. Drücke zuerst „Reset“, um einen neuen Lauf zu starten.';
        return;
    }
    if (attemptEnded) {
        status.textContent = 'Dieser Lauf ist beendet. Wähle das freigeschaltete nächste Level oder drücke Reset für einen neuen Versuch.';
        return;
    }
    if (flagLowering) {
        if (!raf) {
            last = 0;
            raf = requestAnimationFrame(animate);
        }
        return;
    }
    if(!simulationPrepared&&!IS_JUMP){
        simulateRun();
        return;
    }
    if(!applyFunctionInputs()) return;
    if(IS_JUMP&&!simulationPrepared)setSimulationPrepared(true);
    if (!running) {
        if(playerX===START_X && sandboxEditing && !playerCurveIndex) playerSupportedBlockId=startBlockId();
        attemptStarted=true;
        playSound('start');running = true;
        updateMainControlState();
        last = 0;
        status.textContent = level ? 'Die Spielfigur läuft los, sammelt Sterne und läuft zur Zielflagge!' : 'Die Spielfigur läuft durch die Sandbox.';
        appendFunctionWarnings();
        raf = requestAnimationFrame(animate);
    }
}
function stop() {
    stopFlagSound();levelSoundActive=false;
    cancelCameraFollow();
    paused=false;pausedRunning=false;pausedAt=0;
    running = false;
    updateMainControlState();
    if (raf)
        cancelAnimationFrame(raf);
    raf = 0;
    last = 0;
}
function resetRunState(preserveReturn=false) {
    const retained=preserveReturn&&level===STORK_LEVEL&&storkReturned?{hits:coins.map(c=>c.hit),egg:easterEggActivated,bonus:eggBonusRevealed,at:easterEggAt,returning:storkReturn?{...storkReturn}:null}:null;
    cancelCameraFollow(true);
    stop();
    celebrationMode = null;
    celebrationElapsed = 0;
    celebrationAltitude = 0;
    traversedCurveSegments = [];
    activeCurveTrailSegment = null;
    blockDebris = [];
    destroyedBlockIds.clear();
    restoreRunFloodCacti();
    playerX = START_X;
    playerSupportedBlockId = null;
    playerCurveIndex = null;
    playerLastFunctionProbeX = playerX;
    playerFallAltitude = null;
    playerFallVelocity = 0;
    playerArrivalAltitude = null;
    playerArrivalStartAltitude = 0;
    coins.forEach(c => c.hit = false);
    resetFlagState();
    if(retained){storkReturned=true;coins.forEach((c,i)=>c.hit=retained.hits[i]);easterEggActivated=retained.egg;eggBonusRevealed=retained.bonus;easterEggAt=retained.at;if(retained.returning)beginStorkReturn(retained.returning);updateCoinCount();}else coinCount.textContent = `Sterne: 0 / ${coins.length}`;
}
function tryLiveUpdate() {
    // Jede Funktionsänderung verhält sich wie ein Reset: Die Spielfigur wird angehalten und an den Start gesetzt.
    if(storkFlight)return;
    resetRunState(true);
    try {
        const pair = readPreviewPair();
        p = pair.first;
        p2 = pair.second;
        playerCurveIndex = null;
        playerLastFunctionProbeX = playerX;
        pathVisible = !pair.empty;
        if (!pair.empty)
            updateCurveRideState(playerX, playerX);
        if (pair.empty) {
            scene();
            status.textContent = MESSAGE.missing;
        }
        else {
            updatePlayerBlockSupport(playerX);
            scene();
            status.textContent = level ? (storkReturned?'Funktion aktualisiert. Deine gesammelten Sterne bleiben erhalten.':`Level ${level}: Funktion aktualisiert; der Lauf wurde zurückgesetzt.`) : 'Funktion aktualisiert; der Lauf wurde zurückgesetzt.';
        }
        if(pair.errors.length)status.textContent=pair.errors.join('\n');
    }
    catch (e) {
        // Ungültige Eingabe deaktiviert die Vorschau; kein veralteter Graph bleibt sichtbar.
        p = null; p2 = null; pathVisible = false;
        scene();
        status.textContent = `${e.message} Der Lauf wurde zurückgesetzt.`;
    }
    if (activeContextKey)
        persistActiveContext();
    else
        initialUiEdited = true;
}
// -----------------------------------------------------------------------------
// Level definitions, reset logic and saved contexts
// -----------------------------------------------------------------------------

function resetFlagState() {
    jumpTimeRemainder=0;
    hintRecorded=false;clearStorkTransport();clearStarCoordinates();
    closeLevelQuiz();
    if(fireworksLevel!==null&&fireworksLevel!==level)clearFinalFireworks();
    attemptStarted=false;
    easterEggActivated=false;easterEggAt=0;eggBonusRevealed=0;eggBonusAwardedThisRun=false;clearEggRockets();
    setSimulationPrepared(false);
    playerSlideBlockId = null;
    playerFreeY=terrainFloor(START_X);
    celebrationMode = null;
    celebrationElapsed = 0;
    celebrationAltitude = 0;
    deathLocked = false;deathCause=null;
    flagY = FLAG_TOP;
    flagLowering = false;
    flagElapsed = 0;
    flagDuration = FLAG_SLIDE_DURATION;
    playerArrivalAltitude = null;
    playerArrivalStartAltitude = 0;
    playerCurveIndex = null;
    playerLastFunctionProbeX = playerX;
    playerFallAltitude = null;
    playerFallVelocity = 0;
    playerSupportedBlockId = null;
    attemptEnded = false;
    appearanceAnimating = false;
    playerMood = 'normal';
    if ((level && LEVELS[level].start) || (level===0 && sandboxEditing)) playerSupportedBlockId = startBlockId();
}

// Die lineare Startplattform endet bei x=0. Im Sprungspiel dürfen
// schwebende Decken am Start die Figur nicht nach oben versetzen.
function startBlockId(){
    const base=terrainFloor(START_X);
    const column=blocks.filter(b=>b.x===(IS_JUMP ? .5 : -.5) &&
        b.y+.5>=base-1e-8 && !hitsUpperBoundary(b.y+.5)).sort((a,b)=>a.y-b.y);
    if(!IS_JUMP)return column.at(-1)?.id??null;
    let top=base,id=null;
    for(const block of column){
        if(block.y-.5>top+1e-8)break;
        top=block.y+.5;
        id=block.id;
    }
    return id;
}
