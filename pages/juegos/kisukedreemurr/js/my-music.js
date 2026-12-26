/**
 * Mi música - Ruben: En Busca de Angelo (Claude)
 *
 * Pausa → OPCIONES → MI MÚSICA: el jugador elige un archivo de audio de su computadora y pasa a
 * ser el tema principal, en repetición: suena en el inicio y en todas las zonas, menos en la
 * Laguna del Maestro (tiene su propio tema). Mientras suena calla la música del juego.
 *
 * El archivo queda SOLO en ese navegador (IndexedDB): no se sube, no viaja por el multijugador
 * y no forma parte del proyecto. No agregar canciones con derechos a `sounds/`: eso sí se publica.
 *
 * API: MyMusic.isOn() → true si reemplaza a la música del juego (lo consultan audio.js y
 *   sunset-theme.js) · MyMusic.playing() · MyMusic.use(File)
 * Guardado: IndexedDB 'ruben_musica' (canción) · localStorage 'ruben_mi_musica_v1' (sí / no).
 * Hooks: onInit · onAfterUpdate (MAPA.md).
 */
(function () {
  'use strict';

  const KEY = 'ruben_mi_musica_v1';
  const LEVEL = 0.3;         // volumen máximo: por debajo de los efectos (× el elegido en OPCIONES)
  const FADE = 1 / 60;       // fundido de ~1 s

  let game = null, song = null, url = '', on = true, starting = false, wait = 0;
  let fade = 0;              // fundido actual, de 0 a 1
  let btn = null, change = null, picker = null;
  const audio = new Audio();
  audio.loop = true;
  audio.preload = 'auto';
  audio.volume = 0;
  try { on = window.localStorage.getItem(KEY) !== '0'; } catch (e) { /* sin almacenamiento */ }

  const isOn = () => !!song && on;
  const say = (t) => { if (game) game.showNotification(t); };

  // ---------------- guardado en este navegador ----------------
  function db(mode, run) {
    return new Promise((ok, fail) => {
      const open = window.indexedDB.open('ruben_musica', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('song');
      open.onerror = () => fail(open.error);
      open.onsuccess = () => {
        const d = open.result, tx = d.transaction('song', mode), rq = run(tx.objectStore('song'));
        tx.oncomplete = () => { d.close(); ok(rq.result); };
        tx.onerror = tx.onabort = () => { d.close(); fail(tx.error); };
      };
    });
  }

  function setSong(blob, name) {
    if (url) URL.revokeObjectURL(url);
    song = { name };
    url = URL.createObjectURL(blob);
    audio.pause();
    audio.volume = fade = 0;
    audio.src = url;
    refresh();
  }

  // ¿El navegador puede reproducirlo?
  function playable(file) {
    return new Promise((ok) => {
      const a = new Audio(), u = URL.createObjectURL(file);
      const end = (r) => { a.onloadedmetadata = a.onerror = null; a.removeAttribute('src'); URL.revokeObjectURL(u); ok(r); };
      a.onloadedmetadata = () => end(true);
      a.onerror = () => end(false);
      a.src = u;
    });
  }

  async function use(file) {
    if (!file) return false;
    if (!(await playable(file))) { say('No se pudo leer ese archivo de audio'); return false; }
    setSong(file, file.name);
    setOn(true);
    try {
      await db('readwrite', (s) => s.put({ name: file.name, blob: file }, 'actual'));
      say('♪ Tu música quedó puesta');
    } catch (e) {
      say('♪ Suena ahora, pero no se pudo guardar para la próxima');
    }
    return true;
  }

  function setOn(v) {
    on = v;
    try { window.localStorage.setItem(KEY, v ? '1' : '0'); } catch (e) { /* */ }
    refresh();
  }

  // ---------------- sonido ----------------
  function step() {
    const sm = window.soundManager;
    const want = isOn() && !document.hidden && !(sm && (sm.isLagunaActive || sm.isMuted));
    if (want && audio.paused) {
      // Los navegadores no dejan sonar nada hasta el primer clic o tecla
      const ua = navigator.userActivation;
      if (starting || --wait > 0 || (ua && !ua.hasBeenActive)) return;
      wait = 30;
      starting = true;
      audio.play().catch(() => {}).then(() => { starting = false; });
      return;
    }
    if (audio.paused) return;
    fade = Math.max(0, Math.min(1, fade + (want ? FADE : -FADE)));
    audio.volume = fade * LEVEL * (sm ? sm.level('music') : 1);
    if (!want && !fade) audio.pause();   // sigue desde ahí al volver
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) audio.pause(); });

  // ---------------- botones ----------------
  function refresh() {
    if (!btn) return;
    btn.querySelector('.btn-label').textContent = !song ? 'ELEGIR MI MÚSICA' : 'MI MÚSICA: ' + (on ? 'SÍ' : 'NO');
    btn.title = song ? song.name : 'Usar una canción de tu computadora (no se sube a ningún lado)';
    change.hidden = !song;
  }
  function pick() {
    const ua = navigator.userActivation;
    if (ua && !ua.isActive) { say('Para elegir la canción usá el ratón o el teclado'); return; }  // p. ej. con el mando
    picker.value = '';
    picker.click();
  }

  function install(g) {
    game = g;
    const row = document.getElementById('my-music-row');
    if (!row) return;
    btn = document.getElementById('btn-my-music');
    change = document.getElementById('btn-my-music-change');
    picker = document.createElement('input');
    picker.type = 'file';
    picker.accept = 'audio/*';
    picker.id = 'my-music-file';
    picker.hidden = true;
    row.appendChild(picker);
    picker.addEventListener('change', () => use(picker.files[0]));
    btn.addEventListener('click', () => { if (song) setOn(!on); else pick(); });
    change.addEventListener('click', pick);
    refresh();
    window.GameHooks.onAfterUpdate.push(step);
    db('readonly', (s) => s.get('actual')).then((r) => {
      if (r && r.blob && !song) setSong(r.blob, r.name);
      else if (!r && !song) useLocalDefault();
    }).catch(() => useLocalDefault());
  }

  // Tema principal por defecto: sounds/tema-principal.mp3 (archivo en sounds/, se publica en la web).
  // Si el archivo no está, no pasa nada: suena la música del juego.
  function useLocalDefault() {
    if (song) return;
    const probe = new Audio();
    probe.onloadedmetadata = () => {
      probe.onloadedmetadata = probe.onerror = null;
      if (song) return;
      song = { name: 'Tema principal' };
      url = '';
      audio.pause();
      audio.volume = fade = 0;
      audio.src = 'sounds/tema-principal.mp3';
      refresh();
    };
    probe.onerror = () => { probe.onloadedmetadata = probe.onerror = null; };
    probe.src = 'sounds/tema-principal.mp3';
  }

  window.MyMusic = { isOn, use, playing: () => !audio.paused, _audio: audio };
  window.GameHooks = window.GameHooks || {};
  (window.GameHooks.onInit = window.GameHooks.onInit || []).push((g) => {
    try { install(g); } catch (e) { console.error('[Mi música]', e); }
  });
})();
