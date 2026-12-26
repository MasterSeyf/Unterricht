/* Gemeinsamer Einstieg für GitHub Pages und den optionalen Offline-Export.
 * Die unveränderten Spielmodule teilen einen strikten JavaScript-Kontext.
 * Nur feste, gleichursprüngliche Projektdateien werden geladen, keine Nutzereingaben.
 */
(function () {
  'use strict';
  // Jedes Spiel wählt seinen eigenen Themenordner. Weitere Themen benötigen
  // keinen Eintrag in dieser Engine. Nur sichere relative Pfadsegmente zulassen.
  function canonicalTopic(id) {
    if (typeof id !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*$/.test(id)) {
      throw Error('Ungültiger Themenpfad: ' + id);
    }
    return id;
  }
  // @ steht für das jeweilige Thema. start.js muss zuletzt laufen.
  const order = '@spiel @level engine sounds gelaende parser @mathematik @bewegung physik @graphen grafik tiere spielfiguren spielablauf aufgaben speichern sandbox bedienung qrcode teilen tastatur start'.split(' ');
  function paths(id) {
    const canonical = canonicalTopic(id);
    const topic = 'themen/' + canonical + '/';
    const scripts = order.map(name => name.replace('@', topic) + '.js');
    return {canonical, topic, scripts, files: ['seite.html', 'parameter.html', 'style.css', topic + 'style.css', topic + 'texte.json', ...scripts]};
  }
  const render = (text, values) => text.replace(/\{\{(\w+)\}\}/g, (_, name) => {
    if (!Object.hasOwn(values, name)) throw Error('Fehlender Platzhalter ' + name);
    return values[name];
  });
  function assemble(id, read) {
    const {canonical, topic, scripts} = paths(id);
    const t = JSON.parse(read(topic + 'texte.json'));
    const version = read(topic + 'spiel.js').match(/const GAME_VERSION\s*=\s*(\d+)/)?.[1];
    if (!version) throw Error('GAME_VERSION fehlt in ' + topic);
    t.title = t.title.replace('%VERSION%', version);
    t.version = version;
    t.topic = canonical;
    for (const letter of ['f', 'g']) {
      const fields = {}, ids = [];
      for (const [symbol, name, step] of t.parameters) {
        const fieldId = symbol + (letter === 'g' ? '2' : '');
        ids.push(fieldId);
        fields[symbol] = render(read('parameter.html'), {id: fieldId, letter, symbol, name, step});
      }
      t['row' + letter] = t.formula.replace(/\{(\w+)\}/g, (_, key) => fields[key]);
      t['ids' + letter] = ids.join(',');
    }
    t.levels = Array.from({length: t.levels}, (_, i) => '<button class="level" data-n="' + (i + 1) + '">Level ' + (i + 1) + '</button>').join('');
    t.hints = t.hints.map(s => '<li>' + s + '</li>').join('\n');
    t.styles = read('style.css') + '\n' + read(topic + 'style.css');
    t.scripts = "'use strict';\n" + scripts.map(file => '// ─── ' + file + ' ───\n' + read(file)).join('\n;\n');
    return {html: render(read('seite.html'), t), scripts: t.scripts};
  }
  // Optionaler Offline-Export (Node.js). Keine Ausführung im Browser erforderlich.
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {paths, assemble};
    return;
  }
  const entry = document.currentScript;
  const id = entry.dataset.thema;
  const base = new URL('./', entry.src);
  function showError(error) {
    console.error('Funktionsspiel konnte nicht geladen werden:', error);
    document.documentElement.dataset.engineReady = 'error';
    const main = document.createElement('main');
    main.style.cssText = 'max-width:38rem;margin:10vh auto;padding:1rem;font:16px/1.5 system-ui,sans-serif;color:#243247';
    const title = document.createElement('h1');
    title.textContent = 'Das Spiel konnte nicht geladen werden.';
    const explanation = document.createElement('p');
    explanation.textContent = location.protocol === 'file:'
      ? 'Diese index.html verwendet die gemeinsame Engine. Öffne das Spiel über GitHub Pages oder nutze die separate Offline-HTML-Datei.'
      : 'Prüfe, ob der vollständige Ordner Engines/Funktionsspiele im Repository liegt. Lade die Seite anschließend neu.';
    const detail = document.createElement('p');
    detail.textContent = error.message || String(error);
    const retry = document.createElement('button');
    retry.textContent = 'Seite neu laden';
    retry.addEventListener('click', () => location.reload());
    main.append(title, explanation, detail, retry);
    document.body.replaceChildren(main);
  }
  async function launch() {
    if (location.protocol === 'file:') throw Error('Lokale Einzeldatei erforderlich.');
    if (base.origin !== location.origin) throw Error('Die Engine muss auf derselben Website liegen.');
    const {files} = paths(id);
    const loaded = new Map(await Promise.all(files.map(async file => {
      const response = await fetch(new URL(file, base), {cache: 'no-cache', mode: 'same-origin'});
      if (!response.ok) throw Error(file + ': HTTP ' + response.status);
      return [file, await response.text()];
    })));
    const {html, scripts} = assemble(id, file => loaded.get(file));
    const template = new DOMParser().parseFromString(html, 'text/html');
    template.body.querySelector('script').remove();
    document.head.replaceChildren(...template.head.childNodes);
    document.body.replaceChildren(...template.body.childNodes);
    const script = document.createElement('script');
    script.textContent = scripts;
    // Als ein klassisches Skript starten: identische Deklarationsreihenfolge und
    // identisches Verhalten wie im Offline-Spiel, ohne Build auf GitHub.
    let failure;
    const onError = event => { failure = event.error || Error(event.message); };
    window.addEventListener('error', onError);
    try { document.body.append(script); }
    finally { window.removeEventListener('error', onError); }
    if (failure) throw failure;
    document.documentElement.dataset.engineReady = 'true';
  }
  launch().catch(showError);
})();
