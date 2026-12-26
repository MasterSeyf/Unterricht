const GAME_VERSION=47;
const IS_JUMP=true, START_X=.33, STAR_RADIUS=.38, PLAYER_HEADROOM=58/60;
const STORAGE_PREFIX='scheitelpunktspielV';
const SKIN_PRICES={mario:0,flo:5,princess:5,robot:5,fox:5};
const MESSAGE={
    path:'Flugbahn',task:'Sammle alle Sterne und erreiche die Zielflagge.',
    ready:'Flugbahnen vorbereitet. Drücke „Starten“, um loszulaufen.',
    reset:'Flugbahnen zurückgesetzt.',missing:'Gib mindestens eine gültige Funktion ein.'
};
function loadSavedContexts(){
    const keys=[];
    for(let i=GAME_VERSION;i>=47;i--)keys.push(STORAGE_PREFIX+i);
    keys.push('marioParabelnV21Contexts');
    for(const key of keys){
        try {
            const data=JSON.parse(localStorage.getItem(key));
            if(!data||typeof data!=='object'||Array.isArray(data))continue;
            if(key==='marioParabelnV21Contexts'&&data.__progress?.sandboxUnlocked)
                data.__progress.solvedLevels=[1,2,3];
            return data;
        }catch{}
    }
    return {};
}

const BONUS_LEVEL=null, STORK_LEVEL=null;
