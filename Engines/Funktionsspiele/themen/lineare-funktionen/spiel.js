const GAME_VERSION = 114;
document.title = `M_08_LineareFunktionen_V${GAME_VERSION}`;
const STORAGE_PREFIX = 'rampenLineareFunktionenKl8V';

function loadSavedContexts() {
    // Neuester gültiger Spielstand gewinnt; ältere Versionen bleiben lesbar.
    for (let version = GAME_VERSION; version >= 3; version--) {
        try {
            const raw = localStorage.getItem(STORAGE_PREFIX + version);
            if (!raw) continue;
            const value = JSON.parse(raw);
            if (value && typeof value === 'object' && !Array.isArray(value)) {
                // V66: Die bisherigen Aufgaben 5, 6 und 7 wurden umsortiert.
                // Sandbox, Einstellungen und Freischaltungen bleiben erhalten.
                // Level 9 ist neu; sein alter Lösungszustand gilt nicht weiter.
                if(version<66){
                    const prior={...value};
                    for(const [to,from] of [[5,7],[6,5],[7,6]]){
                        if(Object.hasOwn(prior,`level${from}`))value[`level${to}`]=prior[`level${from}`];
                        else delete value[`level${to}`];
                    }
                    delete value.level9;
                    if(value.__progress&&typeof value.__progress==='object'){
                        const progress=value.__progress;
                        const solved=Array.isArray(progress.solvedLevels)?progress.solvedLevels:Array.from({length:Math.max(0,Math.min(10,Number(progress.unlockedLevel)||1)-1)},(_,i)=>i+1);
                        const moved={5:6,6:7,7:5};
                        progress.solvedLevels=[...new Set(solved.filter(n=>Number.isInteger(n)&&n>=1&&n<=10&&n!==9).map(n=>moved[n]||n))];
                    }
                }
                return value;
            }
        } catch (_) { /* Ungültiger oder nicht verfügbarer Speicher. */ }
    }
    return {};
}

const SKIN_PRICES={mario:0,flo:11,princess:11,robot:11,fox:11};

const IS_JUMP=false, START_X=0, STAR_RADIUS=.3, PLAYER_HEADROOM=58/62.5;
const MESSAGE={missing:'Keine Gerade eingegeben: Die Spielfigur läuft beim Start auf dem Boden weiter.',path:'Gerade',ready:'Brücken simuliert. Drücke „Starten“, um die Spielfigur loslaufen zu lassen.',reset:'Brücken zurückgesetzt.',task:'Stelle passende Geraden ein, sammle alle Sterne und erreiche die Zielflagge.'};

const BONUS_LEVEL=5, STORK_LEVEL=10;
