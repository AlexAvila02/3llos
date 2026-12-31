/**
 * Diario de Ruben - Objetos, Notas de Angelo y Estadísticas (Claude)
 *
 * - Objetos coleccionables en las salas (`room.collectibles: [{ item, x, y }]`).
 * - Menú "Diario" con tres pestañas: OBJETOS · ESTADÍSTICAS · NOTAS DE ANGELO.
 * - OBJETOS, como la pantalla de equipo de un RPG: a la izquierda Ruben probando lo elegido
 *   (js/gear-stage.js) con sus ranuras debajo; en el medio la mochila (BAG); a la derecha la
 *   ficha, con lo que sube y lo que baja al equiparlo. La espada de siempre figura como un arma
 *   más ('espada'): no se guarda, es "ninguna otra arma equipada".
 *   Las pociones también se equipan ahí (una: la de la tecla rápida), pero las lleva js/potions.js.
 * - ESTADÍSTICAS de Ruben: daño, velocidad de ataque, defensa (probabilidad de
 *   bloquear un golpe), velocidad y alcance. A la izquierda se equipa, a la derecha se ve el resultado.
 *     · SOLO suben EQUIPANDO objetos del diario (los maestros ya no entrenan estadísticas).
 *     · Ranuras por tipo (EQUIP[id].slot): 'weapon' (1 arma), 'outfit' (1 vestimenta),
 *       'charm' (SLOT_MAX.charm recuerdos, y uno más con 12 emblemas: slotMax).
 *     · Armas y vestimentas se VEN en Ruben: applyPassives escribe player.gear y player.js
 *       las dibuja (WEAPON_LOOKS / OUTFIT_LOOKS).
 * - EMBLEMAS DEL REINO: cada 4, una mejora que queda para siempre (RANKS). No se guardan aparte:
 *   salen de contar los emblemas juntados, así las partidas viejas también las tienen.
 * - Progreso guardado en Progress 'diario' (js/progress.js).
 *
 * Abrir / cerrar: I o Tab (si no están asignadas a otra acción) · botón del HUD ·
 * "DIARIO" en el menú de pausa · 🎮 Select/Back. Dentro: Q/E o LB/RB cambian de pestaña,
 * flechas o cruceta mueven la selección, Enter / A elige, Esc / B cierra.
 *
 * Se integra con GameHooks (onInit, onAfterUpdate, onBeforeTogglePause, onRenderWorld;
 *   ver MAPA.md), ajusta player.mods (estadísticas) y amplía MenuNavigator (js/menu-nav.js)
 *   para que el mando navegue el Diario.
 */
(function () {
  'use strict';

  const INK = '#3a2416';


  // ------------------------------------------------------------------
  // Catálogo de objetos
  // ------------------------------------------------------------------
  // desc = UNA línea corta: en la pestaña OBJETOS mandan el dibujo y la comparación
  const ITEMS = {
    espada:     { name: 'Espada de Ruben', desc: 'La de siempre. Pareja en todo.', kind: 'Arma' },
    llave:      { name: 'Llave del Portón Norte', desc: 'Abrió el camino al Bosque de los Susurros.', kind: 'Objeto clave' },
    emblema:    { name: 'Emblema del Reino', desc: 'Escudos del viejo ejército de la familia.', kind: 'Reliquia', stack: true },
    panuelo:    { name: 'Pañuelo de Angelo', desc: 'Bordado por mamá. Todavía huele a fogata.', kind: 'Objeto' },
    mapa:       { name: 'Mapa Rasgado', desc: 'Marca con carbón el camino a la Montaña Gris.', kind: 'Objeto' },
    brujula:    { name: 'Brújula de Papá', desc: 'Siempre apunta hacia el castillo.', kind: 'Recuerdo' },
    campanilla: { name: 'Campanilla de Plata', desc: 'Angelo la usaba para no perderse en la niebla.', kind: 'Recuerdo' },
    retrato:    { name: 'Retrato Familiar', desc: 'Papá, mamá, Angelo y un Ruben chiquito.', kind: 'Recuerdo' },
    sello:      { name: 'Sello del Reino', desc: 'Prueba de quiénes son.', kind: 'Objeto clave' },
    cuchillo:   { name: 'Cuchillo de Caza', desc: 'Corto y liviano: tajos mucho más rápidos.', kind: 'Arma' },
    // Objetos de los abismos (js/abyss.js): se consiguen cayendo por los barrancos
    baston:     { name: 'Bastón del Ermitaño', desc: 'Una vara larga: llega mucho más lejos.', kind: 'Arma' },
    colmillo:   { name: 'Colmillo de Topo', desc: 'Afilado por años de cavar en la oscuridad.', kind: 'Amuleto' },
    caparazon:  { name: 'Caparazón Hueco', desc: 'La coraza vacía de un escarabajo gigante.', kind: 'Amuleto' },
    // Premios de volver con un poder (js/power-paths.js)
    espadon:    { name: 'Espada del Rey', desc: 'Dormía en la armería. Pega como ninguna.', kind: 'Arma' },
    pluma:      { name: 'Pluma de Halcón', desc: 'De un nido en las copas: se corre más liviano.', kind: 'Amuleto' },
    // Torre del Este (js/levels-torre.js)
    catalejo:   { name: 'Catalejo de Angelo', desc: 'Con él, Angelo vio el humo de las canteras.', kind: 'Recuerdo' },
    // Canteras del Este (js/levels-canteras.js)
    cuarzo:     { name: 'Cuarzo Ahumado', desc: 'Pesado y tibio: guarda algo de la tierra.', kind: 'Amuleto' },
    farol:      { name: 'Farol del Minero', desc: 'Angelo lo dejó en la cornisa más alta de la mina.', kind: 'Recuerdo' },
    // Pociones (js/potions.js): la cantidad y cuál se bebe las lleva Potions, no el diario
    cura:       { name: 'Poción de cura', desc: 'Cura de a poco, durante un buen rato.', kind: 'Poción', stack: true },
    fuerte:     { name: 'Cura fuerte', desc: 'Cura mucho y enseguida.', kind: 'Poción', stack: true },
    energia:    { name: 'Energizante', desc: 'Acelera todo por un ratito.', kind: 'Poción', stack: true }
  };
  // Mochila: un bolsillo por tipo. cells = casillas que se ven (las vacías no dicen cuánto falta)
  const BAG = [
    { title: 'ARMAS', cells: 5, ids: ['espada', 'cuchillo', 'baston', 'espadon'] },
    { title: 'POCIONES', cells: 5, ids: ['cura', 'fuerte', 'energia'] },
    { title: 'RECUERDOS Y AMULETOS', cells: 10, ids: ['brujula', 'campanilla', 'retrato', 'catalejo', 'colmillo', 'caparazon', 'cuarzo', 'farol', 'sello', 'pluma'] },
    { title: 'OBJETOS', cells: 5, ids: ['llave', 'emblema', 'panuelo', 'mapa'] }
  ];
  const ITEM_ORDER = BAG.flatMap(b => b.ids);


  // ------------------------------------------------------------------
  // Estadísticas de Ruben (pestaña ESTADÍSTICAS del Diario)
  // ------------------------------------------------------------------
  const BASE_DAMAGE = 15;            // daño del tajo básico (player.js: 15 * mods.attackDamage)
  const BASE_ATTACK_FRAMES = 18;     // cuadros entre tajos sin mejoras (player.js)
  // help = qué cambia en el juego
  const STATS = {
    dmg:  { name: 'Daño', help: 'Vida que saca cada tajo', icon: 'blade' },
    atk:  { name: 'Velocidad de ataque', help: 'Tajos por segundo', icon: 'timer' },
    def:  { name: 'Defensa', help: 'Golpes que Ruben bloquea', icon: 'shield' },
    move: { name: 'Velocidad', help: 'Qué tan rápido corre Ruben', icon: 'boot' },
    rng:  { name: 'Alcance', help: 'Qué tan lejos llega el tajo', icon: 'reach' }
  };
  const BAR_FULL = 1.8;              // la barra llena es 180% (Ruben sin objetos: 100%)
  const STAT_ORDER = ['dmg', 'atk', 'def', 'move', 'rng'];
  // Mejoras por emblemas: at = cuántos hacen falta. hp = vida máxima (un golpe quita 4),
  // energy = energía elemental (fracción de la inicial), dmg = daño (fracción), charm = ranuras de recuerdo
  const RANKS = [
    { at: 4,  hp: 4,         icon: 'heart',  text: 'Vida +4' },
    { at: 8,  energy: 0.25,  icon: 'orb',    text: 'Energía +25%' },
    { at: 12, charm: 1,      icon: 'shield', text: 'Tercer recuerdo' },
    { at: 16, hp: 4,         icon: 'heart',  text: 'Vida +4' },
    { at: 20, energy: 0.25,  icon: 'orb',    text: 'Energía +25%' },
    { at: 24, hp: 8,         icon: 'heart',  text: 'Vida +8' },
    { at: 28, dmg: 0.2,      icon: 'blade',  text: 'Daño +20%' }
  ];
  // Suma de una mejora ('hp' | 'energy' | 'charm' | 'dmg') con esa cantidad de emblemas
  const rankSum = (key, emblems) => RANKS.reduce((n, r) => n + (emblems >= r.at && r[key] || 0), 0);
  const countEmblems = (collected) => Object.values(collected).filter(v => v === 'emblema').length;
  // Ranuras de equipo: cuántos objetos de cada tipo a la vez (sin contar mejoras: ver slotMax)
  const SLOT_MAX = { weapon: 1, outfit: 1, charm: 2 };
  const SLOT_NAMES = { weapon: 'ARMA', outfit: 'VESTIMENTA', charm: 'RECUERDOS' };
  const SLOT_ORDER = ['weapon', 'outfit', 'charm'];
  const SLOT_LABEL = { weapon: 'ARMA', outfit: 'ROPA', charm: 'RECUERDO', potion: 'POCIÓN' };   // debajo de cada ranura
  // Objetos del diario que se equipan: suman un % a una estadística (única forma de subirlas).
  // look = cómo se ve en Ruben (armas y vestimentas; ver WEAPON_LOOKS / OUTFIT_LOOKS en player.js)
  const EQUIP = {
    cuchillo:   { slot: 'weapon', stat: 'atk',  bonus: 0.25, look: 'cuchillo' },
    baston:     { slot: 'weapon', stat: 'rng',  bonus: 0.5,  look: 'baston' },
    espadon:    { slot: 'weapon', stat: 'dmg',  bonus: 0.35, look: 'espadon' },
    pluma:      { slot: 'charm',  stat: 'move', bonus: 0.2 },
    colmillo:   { slot: 'charm',  stat: 'dmg',  bonus: 0.2 },
    caparazon:  { slot: 'charm',  stat: 'def',  bonus: 0.15 },
    brujula:    { slot: 'charm',  stat: 'move', bonus: 0.12 },
    campanilla: { slot: 'charm',  stat: 'atk',  bonus: 0.15 },
    retrato:    { slot: 'charm',  stat: 'dmg',  bonus: 0.15 },
    sello:      { slot: 'charm',  stat: 'def',  bonus: 0.12 },
    catalejo:   { slot: 'charm',  stat: 'rng',  bonus: 0.2 },
    cuarzo:     { slot: 'charm',  stat: 'def',  bonus: 0.18 },
    farol:      { slot: 'charm',  stat: 'move', bonus: 0.15 }
  };
  // Poción (o null). La "equipada" es la que bebe la tecla rápida: siempre hay una
  const potion = (id) => (window.Potions && window.Potions.TYPES[id]) || null;
  const canEquip = (id) => id === 'espada' || !!EQUIP[id] || !!potion(id);
  const slotOf = (id) => (id === 'espada' ? 'weapon' : EQUIP[id] ? EQUIP[id].slot : potion(id) ? 'potion' : null);

  // ------------------------------------------------------------------
  // Íconos dibujados a mano con Canvas (tinta marrón, estilo años 50)
  // Coordenadas en una caja de 32 x 32 centrada en (0, 0)
  // ------------------------------------------------------------------
  function heartPath(c, s = 1, ox = 0, oy = 0) {
    c.beginPath();
    c.moveTo(ox, oy + 10 * s);
    c.bezierCurveTo(ox - 14 * s, oy, ox - 10 * s, oy - 12 * s, ox, oy - 5 * s);
    c.bezierCurveTo(ox + 10 * s, oy - 12 * s, ox + 14 * s, oy, ox, oy + 10 * s);
    c.closePath();
  }
  function sparkle(c, x, y, r, color = '#fff2d0') {
    c.save();
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(x, y - r); c.quadraticCurveTo(x, y, x + r, y);
    c.quadraticCurveTo(x, y, x, y + r); c.quadraticCurveTo(x, y, x - r, y);
    c.quadraticCurveTo(x, y, x, y - r);
    c.fill();
    c.restore();
  }
  function fs(c, fill) { c.fillStyle = fill; c.fill(); c.stroke(); }

  // Frasco de poción: cuello, corcho, líquido hasta la mitad y brillo
  function flask(c, r, neck, liquid) {
    const body = () => { c.beginPath(); c.arc(0, 4, r, -Math.PI / 2 + neck / r, Math.PI * 1.5 - neck / r); c.lineTo(-neck, -9); c.lineTo(neck, -9); c.closePath(); };
    body(); c.fillStyle = '#e6f1ea'; c.fill();
    c.save(); body(); c.clip(); c.fillStyle = liquid; c.fillRect(-16, 0, 32, 20); c.restore();
    body(); c.stroke();
    c.beginPath(); c.roundRect(-neck - 1, -14, neck * 2 + 2, 5, 1.5); fs(c, '#a5673a');
    c.save(); c.strokeStyle = 'rgba(255,255,255,0.85)'; c.lineWidth = 1.8;
    c.beginPath(); c.arc(0, 4, r - 3.4, Math.PI * 0.85, Math.PI * 1.2); c.stroke(); c.restore();
  }

  const ICONS = {
    cura(c) { flask(c, 9, 3, '#4fae62'); },
    fuerte(c) {
      flask(c, 11, 4, '#d8433a');
      c.save(); c.fillStyle = '#fff6dc'; c.fillRect(-1.5, 3, 3, 9); c.fillRect(-4.5, 6, 9, 3); c.restore();
    },
    energia(c) {
      // Botella alta con un rayo
      c.beginPath(); c.moveTo(-3.5, -9); c.lineTo(3.5, -9); c.quadraticCurveTo(8, -6, 8, -1); c.lineTo(8, 14); c.lineTo(-8, 14); c.lineTo(-8, -1); c.quadraticCurveTo(-8, -6, -3.5, -9); c.closePath(); fs(c, '#ef8f2e');
      c.beginPath(); c.roundRect(-4.5, -14, 9, 5, 1.5); fs(c, '#5c6b8a');
      c.save(); c.fillStyle = '#fff2a0'; c.beginPath(); c.moveTo(2.5, -6); c.lineTo(-5, 4.5); c.lineTo(-0.5, 4.5); c.lineTo(-2.5, 12); c.lineTo(5, 1.5); c.lineTo(0.5, 1.5); c.closePath(); c.fill(); c.restore();
    },
    farol(c) {
      // Farol de minero: asa, techo, vidrio con llama y base
      c.lineWidth = 1.8;
      c.beginPath(); c.arc(0, -11, 5, Math.PI, 0); c.stroke();
      c.beginPath(); c.moveTo(-8, -6); c.lineTo(8, -6); c.lineTo(5, -10); c.lineTo(-5, -10); c.closePath(); fs(c, '#6e4a2a');
      c.beginPath(); c.roundRect(-7, -6, 14, 14, 2); fs(c, '#ffe6a6');
      c.save(); c.fillStyle = '#f29a3a';
      c.beginPath(); c.moveTo(0, -3); c.quadraticCurveTo(4, 2, 0, 5); c.quadraticCurveTo(-4, 2, 0, -3); c.fill(); c.restore();
      c.beginPath(); c.moveTo(-3.5, -6); c.lineTo(-3.5, 8); c.moveTo(3.5, -6); c.lineTo(3.5, 8); c.stroke();
      c.beginPath(); c.roundRect(-9, 8, 18, 4, 1.5); fs(c, '#6e4a2a');
    },
    cuarzo(c) {
      // Racimo de cristales ahumados sobre una piedra
      c.lineWidth = 1.8;
      c.beginPath(); c.ellipse(0, 9, 12, 4.5, 0, 0, Math.PI * 2); fs(c, '#9d9483');
      const xtal = (x, h, w, tilt, fill) => {
        c.save(); c.translate(x, 8); c.rotate(tilt);
        c.beginPath(); c.moveTo(-w, 0); c.lineTo(-w, -h + w); c.lineTo(0, -h); c.lineTo(w, -h + w); c.lineTo(w, 0); c.closePath();
        fs(c, fill);
        c.save(); c.strokeStyle = 'rgba(255,255,255,0.75)'; c.lineWidth = 1.2;
        c.beginPath(); c.moveTo(-w * 0.4, -2); c.lineTo(-w * 0.4, -h + w + 1); c.stroke(); c.restore();
        c.restore();
      };
      xtal(-6, 14, 3.4, -0.45, '#8c7a9c');
      xtal(6, 13, 3.2, 0.42, '#a593b5');
      xtal(0, 21, 4.4, 0, '#6e5a80');
    },
    catalejo(c) {
      // Catalejo de latón en diagonal: tres tramos, lente con brillo y correa de cuero
      c.save();
      c.rotate(-0.55);
      c.lineWidth = 1.8;
      c.beginPath(); c.roundRect(-13, -3, 9, 6, 1.5); fs(c, '#8a5a32');
      c.beginPath(); c.roundRect(-5, -4.2, 9, 8.4, 1.5); fs(c, '#d9a634');
      c.beginPath(); c.roundRect(3, -5.4, 9, 10.8, 1.8); fs(c, '#c8963e');
      c.beginPath(); c.ellipse(12.5, 0, 1.8, 5.2, 0, 0, Math.PI * 2); fs(c, '#9fd0ea');
      c.save(); c.strokeStyle = 'rgba(255,255,255,0.85)'; c.lineWidth = 1.2;
      c.beginPath(); c.moveTo(4.5, -3.4); c.lineTo(10.5, -3.4); c.stroke();
      c.beginPath(); c.moveTo(-3.5, -2.4); c.lineTo(2.5, -2.4); c.stroke(); c.restore();
      c.lineWidth = 1.4; c.strokeStyle = '#6e3a1e';
      c.beginPath(); c.moveTo(-9, 3); c.quadraticCurveTo(-2, 12, 7, 5.4); c.stroke();
      c.restore();
    },
    emblema(c) {
      c.beginPath();
      c.moveTo(-11, -12); c.lineTo(11, -12); c.lineTo(11, 0);
      c.quadraticCurveTo(11, 10, 0, 14); c.quadraticCurveTo(-11, 10, -11, 0); c.closePath();
      const g = c.createLinearGradient(0, -12, 0, 14);
      g.addColorStop(0, '#f6d57a'); g.addColorStop(1, '#bf8a2b');
      fs(c, g);
      c.lineWidth = 1.5;
      c.beginPath();
      c.moveTo(-7, -4); c.lineTo(0, 3); c.lineTo(7, -4); c.lineTo(7, 1); c.lineTo(0, 8); c.lineTo(-7, 1); c.closePath();
      fs(c, '#b83b3b');
      c.beginPath(); c.arc(0, -7.5, 2.2, 0, Math.PI * 2); fs(c, '#fff2d0');
    },
    llave(c) {
      c.rotate(-0.55);
      c.beginPath();
      c.arc(-8, 0, 6, 0, Math.PI * 2);
      c.arc(-8, 0, 2.4, 0, Math.PI * 2, true);
      c.fillStyle = '#e2b54a'; c.fill('evenodd'); c.stroke();
      c.beginPath(); c.roundRect(-2.5, -2, 17, 4, 1.5); fs(c, '#e2b54a');
      c.beginPath(); c.rect(8, 2, 3, 5); fs(c, '#e2b54a');
      c.beginPath(); c.rect(12, 2, 2.5, 3.5); fs(c, '#e2b54a');
    },
    panuelo(c) {
      c.rotate(Math.PI / 4);
      c.beginPath(); c.roundRect(-10, -10, 20, 20, 3); fs(c, '#c9524a');
      c.save();
      c.strokeStyle = '#f5e2ba'; c.lineWidth = 1.3; c.setLineDash([2, 2]);
      c.strokeRect(-6.5, -6.5, 13, 13);
      c.restore();
      c.beginPath(); c.moveTo(4, 10); c.lineTo(10, 10); c.lineTo(10, 4); c.closePath(); fs(c, '#e07a6e');
      c.rotate(-Math.PI / 4);
      c.fillStyle = '#f5e2ba';
      c.font = 'bold 8px Georgia, serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText('AR', 0, 0.5);
    },
    mapa(c) {
      c.beginPath();
      c.moveTo(-12, -10); c.lineTo(10, -11); c.lineTo(12, -4); c.lineTo(9, 0); c.lineTo(12, 5);
      c.lineTo(11, 11); c.lineTo(-11, 10); c.closePath();
      fs(c, '#f2dcae');
      c.save();
      c.strokeStyle = 'rgba(58, 36, 22, 0.35)'; c.lineWidth = 1;
      c.beginPath(); c.moveTo(-4, -10.5); c.lineTo(-4, 10.5); c.moveTo(4, -10.8); c.lineTo(4, 10.6); c.stroke();
      c.strokeStyle = '#b83b3b'; c.lineWidth = 1.6; c.setLineDash([2, 2]);
      c.beginPath(); c.moveTo(-8, 6); c.quadraticCurveTo(-3, -6, 2, 2); c.quadraticCurveTo(5, 6, 7, -4); c.stroke();
      c.setLineDash([]); c.lineWidth = 1.8;
      c.beginPath(); c.moveTo(5, -6.5); c.lineTo(9, -2.5); c.moveTo(9, -6.5); c.lineTo(5, -2.5); c.stroke();
      c.restore();
    },
    brujula(c) {
      c.beginPath(); c.arc(0, -13.5, 2.6, 0, Math.PI * 2); c.stroke();
      c.beginPath(); c.arc(0, 0, 12, 0, Math.PI * 2); fs(c, '#c8963e');
      c.lineWidth = 1.2;
      c.beginPath(); c.arc(0, 0, 8.8, 0, Math.PI * 2); fs(c, '#f5e8c8');
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4;
        c.beginPath(); c.moveTo(Math.cos(a) * 7, Math.sin(a) * 7); c.lineTo(Math.cos(a) * 8.6, Math.sin(a) * 8.6); c.stroke();
      }
      c.rotate(0.6);
      c.beginPath(); c.moveTo(0, -7.5); c.lineTo(2.4, 0); c.lineTo(-2.4, 0); c.closePath(); fs(c, '#c63d33');
      c.beginPath(); c.moveTo(0, 7.5); c.lineTo(2.4, 0); c.lineTo(-2.4, 0); c.closePath(); fs(c, '#8a96a3');
      c.beginPath(); c.arc(0, 0, 1.4, 0, Math.PI * 2); fs(c, INK);
    },
    campanilla(c) {
      c.lineWidth = 1.6;
      c.beginPath(); c.ellipse(-4.5, -12, 4, 2.6, -0.4, 0, Math.PI * 2); fs(c, '#4a6fa5');
      c.beginPath(); c.ellipse(4.5, -12, 4, 2.6, 0.4, 0, Math.PI * 2); fs(c, '#4a6fa5');
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(-9, 7); c.quadraticCurveTo(-9, -10, 0, -10); c.quadraticCurveTo(9, -10, 9, 7);
      c.lineTo(11.5, 9.5); c.lineTo(-11.5, 9.5); c.closePath();
      const g = c.createLinearGradient(-9, 0, 9, 0);
      g.addColorStop(0, '#9aa8b4'); g.addColorStop(0.35, '#eef3f6'); g.addColorStop(1, '#8796a3');
      fs(c, g);
      c.beginPath(); c.arc(0, -11.5, 2, 0, Math.PI * 2); fs(c, '#3b5a88');
      c.beginPath(); c.arc(0, 11.5, 2.6, 0, Math.PI * 2); fs(c, '#d9a634');
      c.save(); c.strokeStyle = 'rgba(255,255,255,0.8)'; c.lineWidth = 1.4;
      c.beginPath(); c.moveTo(-5, 4); c.quadraticCurveTo(-5.5, -4, -2, -6.5); c.stroke(); c.restore();
    },
    retrato(c) {
      c.beginPath(); c.roundRect(-12, -12, 24, 24, 2); fs(c, '#d9a634');
      c.lineWidth = 1.3;
      c.beginPath(); c.rect(-8.5, -8.5, 17, 17); fs(c, '#6e3746');
      const fig = (x, y, r, body) => {
        c.beginPath(); c.arc(x, y + r + 3.2, r * 1.15, Math.PI, 0); c.lineTo(x + r * 1.15, 8.5); c.lineTo(x - r * 1.15, 8.5); c.closePath();
        c.fillStyle = body; c.fill();
        c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fillStyle = '#f2cfa6'; c.fill();
      };
      fig(-4.8, -2, 2.4, '#3f7d5a');
      fig(-0.6, -3, 2.5, '#8c2732');
      fig(3.4, 0, 2.0, '#d9a634');
      fig(6.2, 2.6, 1.5, '#4a6fa5');
      c.beginPath(); c.rect(-8.5, -8.5, 17, 17); c.stroke();
      c.save(); c.fillStyle = 'rgba(30,16,10,0.45)';
      c.beginPath(); c.moveTo(4, -8.5); c.lineTo(8.5, -8.5); c.lineTo(8.5, -3); c.closePath(); c.fill(); c.restore();
    },
    sello(c) {
      c.beginPath(); c.moveTo(-5, 6); c.lineTo(-9, 15); c.lineTo(-5, 13); c.lineTo(-2, 16); c.lineTo(0, 7); fs(c, '#7d1f1d');
      c.beginPath(); c.moveTo(5, 6); c.lineTo(9, 15); c.lineTo(5, 13); c.lineTo(2, 16); c.lineTo(0, 7); fs(c, '#7d1f1d');
      c.beginPath();
      const N = 12;
      for (let i = 0; i <= N; i++) {
        const a = (i / N) * Math.PI * 2;
        const r = 11 + (i % 2 ? 1.4 : -0.4);
        const x = Math.cos(a) * r, y = Math.sin(a) * r - 1;
        if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
      }
      c.closePath(); fs(c, '#b0302c');
      c.save(); c.strokeStyle = '#e07a6e'; c.lineWidth = 1.2;
      c.beginPath(); c.arc(0, -1, 7.2, 0, Math.PI * 2); c.stroke(); c.restore();
      c.lineWidth = 1.1;
      c.beginPath(); c.moveTo(-5, 2.5); c.lineTo(-5, -4); c.lineTo(-2.5, -1); c.lineTo(0, -5.5); c.lineTo(2.5, -1); c.lineTo(5, -4); c.lineTo(5, 2.5); c.closePath();
      fs(c, '#e9b04a');
    },
    cuchillo(c) {
      sparkle(c, 10, -11, 2.8); sparkle(c, -11, 9, 2.2);
      c.rotate(-Math.PI / 4);
      // Hoja: lomo recto, panza curva hacia la punta
      c.beginPath();
      c.moveTo(-2, -3.2); c.lineTo(15, -2.2);
      c.quadraticCurveTo(10, 5.5, -2, 3.6); c.closePath();
      fs(c, '#e4ebef');
      c.save(); c.strokeStyle = 'rgba(255,255,255,0.9)'; c.lineWidth = 1.2;
      c.beginPath(); c.moveTo(1, -1.4); c.lineTo(11, -1.1); c.stroke(); c.restore();
      // Virola de bronce
      c.beginPath(); c.roundRect(-4.6, -4.6, 3.4, 9.6, 1.2); fs(c, '#c98a3a');
      // Mango de nogal con remaches
      c.beginPath(); c.roundRect(-15, -3, 10.6, 6.2, 2.6); fs(c, '#7a4a2b');
      c.fillStyle = '#e9c46a';
      c.beginPath(); c.arc(-12, 0.1, 1.1, 0, Math.PI * 2); c.arc(-7.8, 0.1, 1.1, 0, Math.PI * 2); c.fill();
    },
    baston(c) {
      sparkle(c, -11, -10, 2.8); sparkle(c, 11, 10, 2.2);
      c.rotate(Math.PI / 4);
      c.beginPath(); c.roundRect(-2.2, -11, 4.4, 27, 2); fs(c, '#9a6a3c');
      c.fillStyle = '#6b4426';
      c.beginPath(); c.arc(0, -1, 1.2, 0, Math.PI * 2); c.arc(0.4, 7, 1, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.roundRect(-3, -10.5, 6, 4, 1.2); fs(c, '#e2c98f');
      c.beginPath(); c.arc(0, -14, 4.4, 0, Math.PI * 2); fs(c, '#6fc49a');
      c.save(); c.fillStyle = 'rgba(255,255,255,0.85)';
      c.beginPath(); c.arc(-1.4, -15.4, 1.4, 0, Math.PI * 2); c.fill(); c.restore();
    },
    espadon(c) {
      // Espada ancha en diagonal: hoja con canal, guarda dorada y pomo rojo
      sparkle(c, -9, -12, 2.8); sparkle(c, 12, 3, 2.2);
      c.rotate(Math.PI / 4);
      c.lineWidth = 1.8;
      c.beginPath(); c.moveTo(-4, 4); c.lineTo(-4, -12); c.lineTo(0, -18); c.lineTo(4, -12); c.lineTo(4, 4); c.closePath(); fs(c, '#e8edf2');
      c.save(); c.strokeStyle = '#9aa8b4'; c.lineWidth = 1.6;
      c.beginPath(); c.moveTo(0, -12); c.lineTo(0, 3); c.stroke(); c.restore();
      c.beginPath(); c.roundRect(-9, 3.5, 18, 4.5, 2); fs(c, '#e9b04a');
      c.beginPath(); c.roundRect(-2, 8, 4, 6, 1); fs(c, '#7a4a2b');
      c.beginPath(); c.arc(0, 16, 3, 0, Math.PI * 2); fs(c, '#c63d33');
    },
    pluma(c) {
      // Pluma de halcón: vano claro con franjas y el cañón
      sparkle(c, 11, -10, 2.4);
      c.rotate(0.6);
      c.beginPath(); c.moveTo(0, -16); c.quadraticCurveTo(9, -8, 6, 5); c.lineTo(0, 10); c.lineTo(-6, 5); c.quadraticCurveTo(-9, -8, 0, -16); c.closePath(); fs(c, '#e6cfa2');
      c.save(); c.strokeStyle = '#8a5a32'; c.lineWidth = 2.6;
      for (const y of [-7, -1, 5]) { c.beginPath(); c.moveTo(-5, y + 1); c.lineTo(0, y - 2); c.lineTo(5, y + 1); c.stroke(); }
      c.restore();
      c.beginPath(); c.moveTo(0, -12); c.lineTo(0, 16); c.stroke();
    },
    colmillo(c) {
      sparkle(c, 10, -10, 2.6);
      c.beginPath(); c.arc(0, -10, 2.4, 0, Math.PI * 2); c.stroke();
      c.save(); c.lineWidth = 1.4;
      c.beginPath(); c.moveTo(-9, -12); c.quadraticCurveTo(0, -4, 9, -12); c.stroke(); c.restore();
      c.beginPath();
      c.moveTo(-5.5, -7); c.quadraticCurveTo(-7, 6, 1, 15); c.quadraticCurveTo(3, 5, 5.5, -7);
      c.quadraticCurveTo(0, -9.5, -5.5, -7); c.closePath(); fs(c, '#f4ead2');
      c.save(); c.strokeStyle = 'rgba(58,36,22,0.35)'; c.lineWidth = 1;
      c.beginPath(); c.moveTo(-2.5, -4); c.quadraticCurveTo(-3, 4, 0.5, 10); c.stroke(); c.restore();
    },
    caparazon(c) {
      c.beginPath(); c.ellipse(0, -12, 5, 2.6, 0, 0, Math.PI * 2); fs(c, '#3d5a2f');
      c.beginPath(); c.ellipse(0, 1, 12, 13, 0, 0, Math.PI * 2); fs(c, '#5f8a4a');
      c.save(); c.lineWidth = 1.6;
      c.beginPath(); c.moveTo(0, -12); c.lineTo(0, 14); c.stroke();
      c.fillStyle = 'rgba(255,255,230,0.35)';
      c.beginPath(); c.ellipse(-5, -4, 3, 5, -0.3, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#3d5a2f';
      c.beginPath(); c.arc(5, 2, 2, 0, Math.PI * 2); c.arc(-5, 7, 1.6, 0, Math.PI * 2); c.arc(6, -6, 1.4, 0, Math.PI * 2); c.fill();
      c.restore();
    },
    corazon(c) {
      heartPath(c); fs(c, '#d4483b');
      c.save(); c.fillStyle = 'rgba(255,255,255,0.6)';
      c.beginPath(); c.ellipse(-4.5, -3.5, 2.6, 1.6, -0.6, 0, Math.PI * 2); c.fill(); c.restore();
    },
    diario(c) {
      c.beginPath(); c.roundRect(-11, -12, 22, 24, 3); fs(c, '#7a4a2b');
      c.beginPath(); c.rect(-11, -12, 5, 24); fs(c, '#4a2a18');
      c.beginPath(); c.rect(9, -10, 2.5, 20); fs(c, '#f5e2ba');
      c.beginPath(); c.arc(2, 0, 4, 0, Math.PI * 2); fs(c, '#d9a634');
      c.beginPath(); c.roundRect(7, -2.2, 6, 4.4, 1); fs(c, '#d9a634');
    },
    bellota(c) {
      c.beginPath(); c.ellipse(0, 4, 8, 9, 0, 0, Math.PI * 2); fs(c, '#c98a3a');
      c.save(); c.fillStyle = 'rgba(255,240,200,0.55)';
      c.beginPath(); c.ellipse(-3.5, 5, 2, 3.5, 0.2, 0, Math.PI * 2); c.fill(); c.restore();
      c.beginPath();
      c.moveTo(-10, -2); c.quadraticCurveTo(-9, -11, 0, -11); c.quadraticCurveTo(9, -11, 10, -2);
      c.quadraticCurveTo(0, 1.5, -10, -2); c.closePath(); fs(c, '#7a5230');
      c.save(); c.strokeStyle = 'rgba(245,226,186,0.45)'; c.lineWidth = 1;
      c.beginPath();
      for (let x = -6; x <= 6; x += 4) { c.moveTo(x - 2, -8); c.lineTo(x + 2, -2); }
      c.stroke(); c.restore();
      c.lineWidth = 2.6; c.beginPath(); c.moveTo(0, -11); c.quadraticCurveTo(1, -14, 3, -15); c.stroke();
    },
    brote(c) {
      c.beginPath(); c.ellipse(0, 12, 9, 2.8, 0, 0, Math.PI * 2); fs(c, '#7a5230');
      c.lineWidth = 4; c.beginPath(); c.moveTo(0, 12); c.quadraticCurveTo(-1.5, 3, 0, -2); c.stroke();
      c.strokeStyle = '#4f9a5c'; c.lineWidth = 2; c.stroke(); c.strokeStyle = INK;
      c.lineWidth = 1.8;
      c.beginPath(); c.moveTo(0, -1); c.quadraticCurveTo(-12, -2, -11, -10); c.quadraticCurveTo(-2, -10, 0, -1); fs(c, '#6aa84f');
      c.beginPath(); c.moveTo(0, -2); c.quadraticCurveTo(13, -1, 12, -12); c.quadraticCurveTo(1, -13, 0, -2); fs(c, '#86c063');
      sparkle(c, 9, 5, 3.2); sparkle(c, -9, 3, 2.4); sparkle(c, 4, -15, 2.2);
    },
    roble(c) {
      const pts = [[0, -14], [4, -12], [5, -8], [9, -8], [8, -3], [12, 0], [8, 3], [9, 8], [3, 7], [1.5, 11]];
      c.beginPath();
      c.moveTo(0, -14);
      for (let i = 1; i < pts.length; i++) {
        const [x, y] = pts[i], [px, py] = pts[i - 1];
        c.quadraticCurveTo((px + x) / 2 + 2.5, (py + y) / 2, x, y);
      }
      c.lineTo(-1.5, 11);
      for (let i = pts.length - 1; i > 0; i--) {
        const [x, y] = pts[i - 1], [px, py] = pts[i];
        c.quadraticCurveTo(-((px + x) / 2 + 2.5), (py + y) / 2, -x, y);
      }
      c.closePath(); fs(c, '#a77a2e');
      c.save(); c.strokeStyle = 'rgba(58,36,22,0.6)'; c.lineWidth = 1.2;
      c.beginPath(); c.moveTo(0, -11); c.lineTo(0, 16);
      c.moveTo(0, -4); c.lineTo(6, -6); c.moveTo(0, -4); c.lineTo(-6, -6);
      c.moveTo(0, 3); c.lineTo(6, 1); c.moveTo(0, 3); c.lineTo(-6, 1);
      c.stroke(); c.restore();
    },
    espada(c) {
      sparkle(c, 10, -9, 3); sparkle(c, -10, 7, 2.2);
      c.rotate(Math.PI / 4);
      c.beginPath(); c.moveTo(-2.4, -12); c.lineTo(0, -16); c.lineTo(2.4, -12); c.lineTo(2.4, 4); c.lineTo(-2.4, 4); c.closePath();
      fs(c, '#e4ebef');
      c.save(); c.strokeStyle = 'rgba(58,36,22,0.4)'; c.lineWidth = 1;
      c.beginPath(); c.moveTo(0, -12); c.lineTo(0, 3); c.stroke(); c.restore();
      c.beginPath(); c.roundRect(-7, 4, 14, 3.6, 1.5); fs(c, '#d9a634');
      c.beginPath(); c.rect(-1.7, 7.6, 3.4, 6); fs(c, '#6b3f26');
      c.beginPath(); c.arc(0, 15.2, 2.3, 0, Math.PI * 2); fs(c, '#d9a634');
    },
    tajos(c) {
      const crescent = (r, fill) => {
        c.beginPath();
        c.arc(0, 0, r, -2.5, 0.7);
        c.arc(-r * 0.28, r * 0.18, r * 0.72, 0.7, -2.5, true);
        c.closePath(); fs(c, fill);
      };
      c.save(); c.translate(-3, 3); crescent(10, '#f0c75a'); c.restore();
      c.save(); c.translate(3, -2); crescent(12, '#fff2d0'); c.restore();
      c.save(); c.lineWidth = 1.6;
      c.beginPath(); c.moveTo(-14, 10); c.lineTo(-9, 10); c.moveTo(-13, 14); c.lineTo(-6, 14); c.stroke(); c.restore();
    },
    botin(c) {
      c.beginPath(); c.moveTo(-5, -4); c.lineTo(-3.5, -10); c.lineTo(3.5, -10); c.lineTo(5, -4); c.closePath(); fs(c, '#a77a45');
      c.beginPath();
      c.moveTo(-9, -3); c.quadraticCurveTo(-14, 13, 0, 13); c.quadraticCurveTo(14, 13, 9, -3); c.quadraticCurveTo(0, -0.5, -9, -3);
      c.closePath(); fs(c, '#c49a5e');
      c.lineWidth = 2.2; c.beginPath(); c.moveTo(-6, -4); c.quadraticCurveTo(0, -1.5, 6, -4); c.stroke();
      c.lineWidth = 1.4; heartPath(c, 0.45, 0, 5); fs(c, '#d4483b');
    },
    bota(c) {
      c.save(); c.lineWidth = 1.8;
      c.beginPath(); c.moveTo(-15, -3); c.lineTo(-9, -3); c.moveTo(-16, 2); c.lineTo(-8, 2); c.moveTo(-14, 7); c.lineTo(-9, 7); c.stroke(); c.restore();
      c.beginPath();
      c.moveTo(-5, -11); c.lineTo(4, -11); c.lineTo(4, 2); c.quadraticCurveTo(13, 3, 13, 8); c.lineTo(13, 11); c.lineTo(-5, 11); c.closePath();
      fs(c, '#7a4a2b');
      c.beginPath(); c.roundRect(-6.5, -13.5, 12, 4.5, 1.5); fs(c, '#d9a634');
      c.save(); c.strokeStyle = 'rgba(245,226,186,0.5)'; c.lineWidth = 1.2;
      c.beginPath(); c.moveTo(-5, 8); c.lineTo(13, 8); c.stroke(); c.restore();
      c.beginPath(); c.moveTo(4, -6); c.quadraticCurveTo(12, -12, 14, -6); c.quadraticCurveTo(10, -6, 4, -2); fs(c, '#f5e8c8');
    },
    piedra(c) {
      c.save(); c.lineWidth = 1.6; c.setLineDash([2.5, 2.5]);
      c.beginPath(); c.moveTo(-15, 12); c.quadraticCurveTo(-14, -2, -6, -6); c.stroke(); c.restore();
      c.beginPath();
      c.moveTo(-5, -4); c.lineTo(1, -9); c.lineTo(8, -6); c.lineTo(11, 1); c.lineTo(7, 8); c.lineTo(-2, 9); c.lineTo(-7, 3); c.closePath();
      fs(c, '#8b7a62');
      c.save(); c.fillStyle = 'rgba(255,240,210,0.45)';
      c.beginPath(); c.moveTo(-2, -4); c.lineTo(2, -6.5); c.lineTo(5, -4.5); c.lineTo(0, -2); c.closePath(); c.fill(); c.restore();
      c.save(); c.strokeStyle = 'rgba(58,36,22,0.5)'; c.lineWidth = 1;
      c.beginPath(); c.moveTo(2, 0); c.lineTo(6, 4); c.stroke(); c.restore();
    },
    pluma(c) {
      sparkle(c, -10, -8, 2.6); sparkle(c, 10, 9, 2.2);
      c.rotate(0.6);
      c.beginPath(); c.moveTo(0, -15); c.quadraticCurveTo(9, -6, 4, 8); c.lineTo(0, 11); c.lineTo(-4, 8); c.quadraticCurveTo(-9, -6, 0, -15); c.closePath();
      fs(c, '#f5e8c8');
      c.save(); c.strokeStyle = 'rgba(58,36,22,0.45)'; c.lineWidth = 1;
      c.beginPath();
      for (let y = -8; y <= 5; y += 4) { c.moveTo(0, y); c.lineTo(5, y - 3); c.moveTo(0, y); c.lineTo(-5, y - 3); }
      c.stroke(); c.restore();
      c.lineWidth = 1.8; c.beginPath(); c.moveTo(0, -13); c.lineTo(0, 16); c.stroke();
      c.beginPath(); c.moveTo(0, -15); c.quadraticCurveTo(3, -12, 2.4, -9); c.lineTo(-2.4, -9); c.quadraticCurveTo(-3, -12, 0, -15); fs(c, '#d9a634');
    }
  };

  function drawIcon(ctx, key, cx, cy, size, opts = {}) {
    const fn = ICONS[key];
    if (!fn) return;
    ctx.save();
    ctx.translate(cx, cy);
    if (opts.scaleX !== undefined) ctx.scale(opts.scaleX, 1);
    ctx.scale(size / 32, size / 32);
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = INK;
    fn(ctx);
    ctx.restore();
  }

  // Lienzo nítido (alta densidad) con un ícono dibujado; `hidden` = silueta "por descubrir"
  const pixelOn = () => !!(window.PixelArt && window.PixelArt.enabled);
  function iconCanvas(key, size, hidden = false) {
    // Pixel art: 1:1 con la cuadrícula de 3 (los muy chicos, al doble para que se entiendan)
    const dpr = pixelOn() ? (size < 30 ? 2 : 1) : Math.min(3, window.devicePixelRatio || 1);
    const cv = document.createElement('canvas');
    cv.width = Math.round(size * dpr);
    cv.height = Math.round(size * dpr);
    cv.style.width = size + 'px';
    cv.style.height = size + 'px';
    cv.className = 'journal-icon';
    paintIcon(cv, key, hidden);
    return cv;
  }
  function paintIcon(cv, key, hidden = false) {
    const c = cv.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, cv.width, cv.height);
    if (pixelOn()) window.PixelArt.sprite(c, 0, 0, cv.width, cv.height, (k) => drawIcon(k, key, cv.width / 2, cv.height / 2, cv.width * 0.86));
    else drawIcon(c, key, cv.width / 2, cv.height / 2, cv.width * 0.86);
    if (hidden) {
      c.globalCompositeOperation = 'source-atop';
      c.fillStyle = 'rgba(58, 36, 22, 0.88)';
      c.fillRect(0, 0, cv.width, cv.height);
      c.globalCompositeOperation = 'source-over';
    }
    if (window.PixelArt) window.PixelArt.pixelate(cv, window.PixelArt.CELL);
  }

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }


  // ------------------------------------------------------------------
  // Diario
  // ------------------------------------------------------------------
  function emptySave() {
    return { collected: {}, notes: {}, valor: 0, equipped: [] };
  }

  class Journal {
    constructor(game) {
      this.game = game;
      this.save = this.load();
      this.counted = new WeakSet();   // enemigos ya contados como derrotados
      this.tab = 'items';
      this.selectedItem = 'espada';
      this.openedFromPause = false;
      this.resetArmed = 0;

      const p = game.player;
      this.base = {
        maxHp: p.maxHp, speed: p.speed, jumpForce: p.jumpForce,
        attackCooldown: p.mods ? p.mods.attackCooldown : BASE_ATTACK_FRAMES
      };

      this.syncRoomsWithSave();
      this.wrapGame();
      this.buildUI();
      this.hookMenuNav();
      this.setupKeys();
      this.applyPassives();
      p.hp = p.maxHp;
      this.refreshHud();
    }

    // ---------------- Guardado ----------------
    load() {
      try {
        const data = window.Progress.read('diario');
        if (!data) return emptySave();
        const s = emptySave();
        s.collected = data.collected || {};
        s.notes = data.notes || {};
        s.valor = Number(data.valor) || 0;
        // (los niveles entrenados con maestros de guardados viejos se descartan:
        //  las estadísticas ahora salen solo de los objetos)
        const count = {};
        for (const id of Array.isArray(data.equipped) ? data.equipped : []) {
          const e = EQUIP[id];
          if (!e || s.equipped.includes(id)) continue;
          count[e.slot] = (count[e.slot] || 0) + 1;
          if (count[e.slot] <= this.slotMax(e.slot, s.collected)) s.equipped.push(id);
        }
        return s;
      } catch (e) {
        return emptySave();
      }
    }
    persist() { window.Progress.write('diario', this.save); }

    syncRoomsWithSave() {
      this.game.world.rooms.forEach((room, id) => {
        if (!room || !room.collectibles) return;
        room.collectibles.forEach((c, i) => { c.collected = !!this.save.collected[`${id}:${i}`]; });
      });
    }

    // ---------------- Cuentas ----------------
    emblemCount() {
      return countEmblems(this.save.collected);
    }
    // La próxima mejora por emblemas, o null si ya están todas
    nextRank() {
      const n = this.emblemCount();
      return RANKS.find(r => n < r.at) || null;
    }
    slotMax(slot, collected = this.save.collected) {
      return SLOT_MAX[slot] + (slot === 'charm' ? rankSum('charm', countEmblems(collected)) : 0);
    }
    ownsItem(id) {
      if (id === 'espada') return true;
      if (id === 'llave') return this.game.player.keys > 0 || !!(this.game.world.rooms[2] && this.game.world.rooms[2].keyItem && this.game.world.rooms[2].keyItem.collected);
      if (potion(id)) return this.itemCount(id) > 0 || this.isEquipped(id);
      return Object.values(this.save.collected).includes(id);
    }
    itemCount(id) { return potion(id) ? window.Potions.get(id) : Object.values(this.save.collected).filter(v => v === id).length; }
    worldCount(id) {
      let n = 0;
      for (const room of this.game.world.rooms) {
        if (room && room.collectibles) n += room.collectibles.filter(c => c.item === id).length;
      }
      return n;
    }
    whereFound(id) {
      for (const key of Object.keys(this.save.collected)) {
        if (this.save.collected[key] === id) {
          const room = this.game.world.rooms[+key.split(':')[0]];
          if (room) return room.name;
        }
      }
      if (id === 'llave') return 'ALTOZANO DEL MOLINO';
      return null;
    }

    // ---------------- Estadísticas ----------------
    // Todas aceptan otra lista de objetos equipados, para comparar antes de equipar.
    // Bonus de los objetos equipados sobre una estadística (fracción: 0.15 = +15%)
    equipBonus(id, list = this.save.equipped) {
      let sum = 0;
      for (const eid of list) {
        const e = EQUIP[eid];
        if (e && e.stat === id) sum += e.bonus;
      }
      return sum;
    }
    // Multiplicador de daño, velocidad de ataque o de movimiento (1 = sin mejoras)
    statMult(id, list) { return this.ownMult(id) + this.equipBonus(id, list); }
    // Lo de Ruben solo: 1, más el daño que dan los emblemas
    ownMult(id) { return 1 + (id === 'dmg' ? rankSum('dmg', this.emblemCount()) : 0); }
    blockChance(list) { return Math.min(0.5, this.equipBonus('def', list)); }
    // Objeto equipado en una ranura que tiene look (arma / vestimenta), o null
    equippedLook(slot) {
      for (const id of this.save.equipped) {
        const e = EQUIP[id];
        if (e && e.slot === slot && e.look) return e.look;
      }
      return null;
    }
    attackCooldown(list) { return Math.max(6, Math.round(this.base.attackCooldown / this.statMult('atk', list))); }

    applyPassives() {
      const p = this.game.player, b = this.base;
      const emblems = this.emblemCount();
      p.maxHp = b.maxHp + rankSum('hp', emblems);
      if (window.Stamina) window.Stamina.setBonus(rankSum('energy', emblems));
      p.hp = Math.min(p.hp, p.maxHp);
      const boost = window.Potions ? window.Potions.boost() : { atk: 1, move: 1 };   // energizante
      p.speed = b.speed * this.statMult('move') * boost.move;
      p.jumpForce = b.jumpForce;
      // Estadísticas de combate: player.js las lee de player.mods
      if (p.mods) {
        p.mods.attackDamage = this.statMult('dmg');
        p.mods.attackCooldown = Math.max(6, Math.round(this.attackCooldown() / boost.atk));
        p.mods.blockChance = this.blockChance();
        p.mods.attackRange = this.statMult('rng');
      }
      // Lo equipado que se ve en el sprite (player.js dibuja arma y vestimenta)
      if (p.gear) {
        p.gear.weapon = this.equippedLook('weapon');
        p.gear.outfit = this.equippedLook('outfit');
      }
      if (this.game.updateHUD) this.game.updateHUD();
    }

    // Valor de cada fila de la pestaña ESTADÍSTICAS, en unidades del juego
    statText(id, list) {
      if (id === 'def') return `${Math.round(this.blockChance(list) * 100)}%`;
      const m = this.statMult(id, list);
      if (id === 'dmg') return `${Math.round(BASE_DAMAGE * m)}`;
      if (id === 'atk') return (60 / this.attackCooldown(list)).toFixed(1).replace('.', ',');
      return `${Math.round(m * 100)}%`;
    }
    inSlot(slot) { return this.save.equipped.filter(o => EQUIP[o] && EQUIP[o].slot === slot); }
    isEquipped(id) { return potion(id) ? window.Potions.selected === id : id === 'espada' ? !this.inSlot('weapon').length : this.save.equipped.includes(id); }
    // Cómo quedaría lo equipado al apretar el botón de un objeto; null si no hay lugar
    nextLoadout(id) {
      const now = this.save.equipped, slot = slotOf(id);
      if (potion(id)) return now;
      if (id === 'espada') return now.filter(o => EQUIP[o].slot !== 'weapon');
      if (now.includes(id)) return now.filter(o => o !== id);
      if (this.slotMax(slot) === 1) return now.filter(o => EQUIP[o].slot !== slot).concat(id);
      return this.inSlot(slot).length < this.slotMax(slot) ? now.concat(id) : null;
    }
    // Equipa / quita un objeto del diario. Arma y vestimenta: una sola (la nueva reemplaza
    // a la anterior). Recuerdos: hasta slotMax('charm').
    toggleEquip(id) {
      if (!canEquip(id) || !this.ownsItem(id)) return false;
      if ((id === 'espada' || potion(id)) && this.isEquipped(id)) return false;
      const next = this.nextLoadout(id);
      if (!next) {
        this.game.showNotification(`Ya tenés ${this.slotMax(slotOf(id))} recuerdos equipados: quitá uno primero`);
        return false;
      }
      if (potion(id)) {
        window.Potions.select(id);
        if (window.SaveGame) window.SaveGame.saveNow();
      }
      this.save.equipped = next;
      const on = this.isEquipped(id);
      const sm = window.soundManager;
      if (on && sm && sm.playPickup) try { sm.playPickup(); } catch (err) { /* */ }
      this.persist();
      this.applyPassives();
      this.renderStats();
      this.refreshHeader();
      if (this.tab === 'items' && this.isOpen()) {
        this.markSlots();
        this.renderItemDetail();
        if (on && this.stage) this.stage.cheer();
      }
      return true;
    }

    // ---------------- Envoltorios del motor ----------------
    wrapGame() {
      const H = window.GameHooks;
      H.onAfterUpdate.push(() => this.tick());
      // Con el Diario abierto, "pausa" lo cierra (en vez de abrir el menú de pausa)
      H.onBeforeTogglePause.push(() => {
        if (!this.isOpen()) return false;
        this.close(false);
        return true;
      });
      H.onRenderWorld.push((game, ctx, cam) => this.renderWorld(ctx, cam));
    }

    // ---------------- Lógica por cuadro ----------------
    tick() {
      const g = this.game;
      if (!g.isPlaying || g.isPaused || g.deathTimer > 0 || g.hitStopFrames > 0) return;
      const p = g.player;
      if (p.dead) return;
      const roomId = g.world.currentRoomIndex;
      const room = g.world.getCurrentRoom();
      const px = p.x + p.width / 2, py = p.y + p.height / 2;

      // Objetos
      if (room.collectibles) {
        room.collectibles.forEach((c, i) => {
          if (c.collected) return;
          if (Math.hypot(px - c.x, py - c.y) < 30) this.collect(roomId, i, c);
        });
      }

      // Notas leídas (las muestra main.js por cercanía)
      const note = g.activeNote;
      if (note && room.tablets) {
        const idx = room.tablets.indexOf(note);
        if (idx >= 0 && !this.save.notes[`${roomId}:${idx}`]) {
          this.save.notes[`${roomId}:${idx}`] = true;
          this.persist();
          this.notesDirty = true;
        }
      }

      // Llave (para que el HUD/diario se entere)
      if (p.keys !== this.lastKeys) { this.lastKeys = p.keys; this.itemsDirty = true; }

      // Enemigos derrotados -> Valor
      for (const e of g.enemies) {
        if (e && e.alive === false && !this.counted.has(e)) {
          this.counted.add(e);
          this.onEnemyDefeated(e);
        }
      }
    }

    onEnemyDefeated() {
      this.save.valor += 1;
      this.persist();
    }

    collect(roomId, index, c) {
      const next = this.nextRank();
      c.collected = true;
      this.save.collected[`${roomId}:${index}`] = c.item;
      this.persist();
      this.itemsDirty = true;
      const info = ITEMS[c.item] || { name: c.item };
      window.particleSystem.createDoubleJumpSparks(c.x, c.y);
      window.particleSystem.createShockwave(c.x, c.y, 34, '#ffe9a8', 3);
      const sm = window.soundManager;
      if (c.item === 'emblema') {
        const n = this.emblemCount();
        if (next && n >= next.at) this.rankUp(next, c);
        else {
          if (sm && sm.playPickup) sm.playPickup();
          const left = next ? next.at - n : 0;
          this.game.showNotification(`Emblema del Reino · ${n}/${this.worldCount('emblema')}` +
            (left ? ` · ${left === 1 ? 'falta 1' : 'faltan ' + left} para mejorar` : ''));
        }
      } else {
        if (sm && sm.playUnlockAbility) sm.playUnlockAbility();
        const verb = EQUIP[c.item] ? 'equipalo' : 'miralo';
        this.game.showNotification(`Encontraste: ${info.name} · ${verb} en el Diario (${this.openKeyLabel()} / Select)`);
      }
      this.selectedItem = c.item;
    }

    // Se completó un grupo de emblemas: la mejora vale desde ya y Ruben queda con la vida llena
    rankUp(rank, at) {
      const p = this.game.player, ps = window.particleSystem, sm = window.soundManager;
      this.applyPassives();
      p.hp = p.maxHp;
      this.game.updateHUD();
      if (sm && sm.playUnlockAbility) sm.playUnlockAbility();
      ps.createShockwave(at.x, at.y, 78, '#ffd34d', 4);
      ps.createDoubleJumpSparks(p.x + p.width / 2, p.y + p.height / 2);
      this.game.showNotification(`¡${rank.at} emblemas! ${rank.text}`);
    }

    // ---------------- Dibujo en el mundo ----------------
    renderWorld(ctx, cam) {
      const room = this.game.world.getCurrentRoom();
      const now = Date.now();

      // Objetos flotando con brillo
      if (room.collectibles) {
        for (const c of room.collectibles) {
          if (c.collected) continue;
          const sx = c.x - cam.x;
          const sy = c.y - cam.y + Math.sin(now * 0.004 + c.x * 0.01) * 4;
          if (sx < -40 || sx > 1000) continue;
          ctx.save();
          const glow = ctx.createRadialGradient(sx, sy, 2, sx, sy, 26);
          glow.addColorStop(0, c.item === 'emblema' ? 'rgba(255, 226, 138, 0.55)' : 'rgba(255, 242, 208, 0.6)');
          glow.addColorStop(1, 'rgba(255, 226, 138, 0)');
          ctx.fillStyle = glow;
          ctx.beginPath(); ctx.arc(sx, sy, 26, 0, Math.PI * 2); ctx.fill();
          const spin = c.item === 'emblema' ? Math.cos(now * 0.003 + c.x) : 1;
          const scaleX = c.item === 'emblema' ? (Math.abs(spin) < 0.15 ? 0.15 * Math.sign(spin || 1) : spin) : 1;
          // Pixel art: un poco más grande y con el acabado de sprite de los personajes
          if (pixelOn()) window.PixelArt.sprite(ctx, sx - 24, sy - 24, 48, 48, (k) => drawIcon(k, c.item, sx, sy, 32, { scaleX }));
          else drawIcon(ctx, c.item, sx, sy, 26, { scaleX });
          const tw = (now * 0.002 + c.x * 0.03) % 1;
          if (tw < 0.5) sparkle(ctx, sx + 11, sy - 11, 3 * Math.sin(tw * Math.PI * 2));
          ctx.restore();
        }
      }

      // Bajadas (salidas con hint 'down')
      if (room.exits) {
        const t = now * 0.003;
        for (const ex of room.exits) {
          if (!ex.hint || ex.hint.dir !== 'down') continue;
          const ax = ex.hint.x + ex.hint.w / 2 - cam.x;
          const ay = ex.y - 18 - cam.y + Math.sin(t) * 4;
          ctx.save();
          ctx.fillStyle = '#f9efd8';
          ctx.strokeStyle = INK;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(ax, ay + 12); ctx.lineTo(ax + 10, ay); ctx.lineTo(ax + 4, ay); ctx.lineTo(ax + 4, ay - 10);
          ctx.lineTo(ax - 4, ay - 10); ctx.lineTo(ax - 4, ay); ctx.lineTo(ax - 10, ay); ctx.closePath();
          ctx.fill(); ctx.stroke();
          ctx.restore();
        }
      }
    }

    // ---------------- Interfaz ----------------
    openKeyLabel() {
      const cm = this.game.controlsManager;
      if (cm && cm.getActionForKey) {
        if (!cm.getActionForKey('KeyI')) return 'I';
        if (!cm.getActionForKey('Tab')) return 'Tab';
        return 'Select';
      }
      return 'I';
    }

    buildUI() {
      const hud = document.getElementById('hud-overlay') || document.body;

      // Botón del HUD junto a llave / objeto en mano
      const slots = document.querySelector('.items-display');
      if (slots) {
        const btn = el('button', 'item-slot journal-hud-btn');
        btn.id = 'journal-hud-btn';
        btn.type = 'button';
        btn.title = 'Diario de Ruben: objetos, estadísticas y notas';
        btn.appendChild(iconCanvas('diario', 16));
        btn.appendChild(el('span', 'slot-text', 'Diario'));
        this.hudKey = el('span', 'journal-key', this.openKeyLabel());
        btn.appendChild(this.hudKey);
        btn.addEventListener('click', () => { if (this.isOpen()) this.close(); else this.open(); });
        slots.appendChild(btn);
        this.hudBtn = btn;
      }

      // Botón en el menú de pausa
      const actions = document.querySelector('#pause-modal .pause-actions');
      if (actions) {
        const b = el('button', 'btn-secondary', 'DIARIO DE RUBEN');
        if (window.UIIcons) b.insertAdjacentHTML('afterbegin', window.UIIcons.svg('book', 'ui-icon'));
        b.id = 'btn-pause-journal';
        b.type = 'button';
        const resume = document.getElementById('btn-pause-resume');
        if (resume && resume.nextSibling) actions.insertBefore(b, resume.nextSibling); else actions.appendChild(b);
        b.addEventListener('click', () => this.open(true));
      }

      // Ventana del diario
      const modal = el('div', 'modal-overlay hidden');
      modal.id = 'journal-modal';
      modal.innerHTML = `
        <div class="modal-card journal-card" role="dialog" aria-label="Diario de Ruben">
          <div class="journal-header">
            <div class="journal-title-wrap">
              <h2 class="modal-title">DIARIO DE RUBEN</h2>
              <p class="modal-subtitle" id="journal-subtitle"></p>
            </div>
            <button class="btn-close" id="journal-close" type="button" title="Cerrar">✕</button>
          </div>
          <div class="journal-tabs" role="tablist">
            <button class="journal-tab" type="button" data-tab="items" id="journal-tab-items">OBJETOS</button>
            <button class="journal-tab" type="button" data-tab="stats" id="journal-tab-stats">ESTADÍSTICAS</button>
            <button class="journal-tab" type="button" data-tab="notes" id="journal-tab-notes">CARTAS DE ANGELO</button>
          </div>
          <div class="journal-page" data-page="items">
            <div class="gear-doll">
              <div class="gear-view" id="gear-view"></div>
              <div class="gear-slots" id="gear-slots"></div>
            </div>
            <div class="gear-bag" id="journal-items-grid"></div>
            <div class="gear-card" id="journal-item-detail">
              <div class="gear-info"></div>
              <button class="journal-equip-btn" type="button">EQUIPAR</button>
            </div>
          </div>
          <div class="journal-page" data-page="stats">
            <div class="journal-stats" id="journal-stats"></div>
          </div>
          <div class="journal-page" data-page="notes">
            <div class="journal-notes" id="journal-notes"></div>
          </div>
          <div class="journal-footer">
            <span><span id="journal-footer-click"><b>Clic</b> elegir · <b>Doble clic</b> equipar · </span>${window.UIIcons ? window.UIIcons.svg('gamepad', 'ui-inline') : ''} <b>A</b>/<b>Enter</b> confirmar · <b>LB</b>/<b>RB</b> o <b>Q</b>/<b>E</b> pestañas · <b>B</b>/<b id="journal-footer-key">I</b>/<b>Esc</b> cerrar</span>
          </div>
        </div>`;
      const notif = document.getElementById('notification');
      if (notif && notif.parentNode === hud) hud.insertBefore(modal, notif); else hud.appendChild(modal);
      this.modal = modal;

      modal.querySelector('#journal-close').addEventListener('click', () => this.close());
      modal.addEventListener('mousedown', (e) => { if (e.target === modal) this.close(); });
      modal.querySelectorAll('.journal-tab').forEach(t => {
        t.addEventListener('click', () => this.setTab(t.dataset.tab));
      });

      // OBJETOS: ranuras fijas (una por lugar) y botón de la ficha; no se rehacen, así no pierden el foco
      const slotsBox = modal.querySelector('#gear-slots');
      this.gearSlots = [];
      const places = SLOT_ORDER.filter(slot => Object.keys(EQUIP).some(id => EQUIP[id].slot === slot));
      if (window.Potions) places.push('potion');
      for (const slot of places) {
        const n = slot === 'charm' ? SLOT_MAX.charm + rankSum('charm', Infinity) : SLOT_MAX[slot] || 1;
        for (let i = 0; i < n; i++) {
          const cell = el('div', 'gear-slot');
          const b = this.slotButton(null);
          cell.appendChild(b);
          // Varias ranuras iguales: un solo nombre, debajo de la del medio
          cell.appendChild(el('span', 'gear-slot-label', n === 1 ? SLOT_LABEL[slot] : i === n >> 1 ? SLOT_NAMES[slot] : '\u00a0'));
          slotsBox.appendChild(cell);
          this.gearSlots.push({ slot, i, b });
        }
      }
      modal.querySelector('.journal-equip-btn').addEventListener('click', () => this.toggleEquip(this.selectedItem));
    }

    // Casilla de la mochila o ranura de equipo. Se elige con clic o al llegar con el foco
    // (no al pasar el ratón: de camino al botón EQUIPAR se cambiaba de objeto)
    slotButton(id) {
      const b = el('button', 'journal-slot');
      b.type = 'button';
      if (id) this.fillSlot(b, id);
      const select = () => { if (b.dataset.item) this.selectItem(b.dataset.item); };
      b.addEventListener('click', select);
      b.addEventListener('focus', select);
      b.addEventListener('dblclick', () => { if (canEquip(b.dataset.item)) this.toggleEquip(b.dataset.item); });
      return b;
    }
    fillSlot(b, id) {
      b.dataset.item = id;
      b.dataset.kind = slotOf(id) || 'thing';
      b.title = ITEMS[id].name;
      b.setAttribute('aria-label', ITEMS[id].name);
      b.textContent = '';
      b.appendChild(iconCanvas(id, 40));
      if (ITEMS[id].stack) b.appendChild(el('span', 'journal-slot-count', `${this.itemCount(id)}`));
    }
    bagButton() { return this.modal.querySelector('.gear-bag .journal-slot.selected'); }
    selectItem(id) {
      if (this.selectedItem === id) return;
      this.selectedItem = id;
      this.markSlots();
      this.renderItemDetail();
    }

    isOpen() { return !!this.modal && !this.modal.classList.contains('hidden'); }

    open(fromPause = false) {
      const g = this.game;
      if (!g.isPlaying || g.deathTimer > 0 || this.isOpen()) return;
      if (g.controlsManager && g.controlsManager.isModalOpen && g.controlsManager.isModalOpen()) return;
      this.openedFromPause = fromPause || g.isPaused;
      const pause = document.getElementById('pause-modal');
      if (pause) pause.classList.add('hidden');
      g.isPaused = true;
      g.keys = {};
      this.renderAll();
      this.modal.classList.remove('hidden');
      if (this.tab === 'items') {
        if (this.stage) this.startStage();
        // Con teclado o mando se empieza parado en lo elegido, no en la pestaña
        if (g.menuNav && this.bagButton()) g.menuNav.lastFocus['journal-modal'] = this.bagButton();
      }
      if (window.soundManager && window.soundManager.playPickup) try { window.soundManager.playPickup(); } catch (e) { /* */ }
    }

    close(returnToPause = true) {
      if (!this.isOpen()) return;
      const g = this.game;
      this.modal.classList.add('hidden');
      g.keys = {};
      if (this.openedFromPause && returnToPause) {
        const pause = document.getElementById('pause-modal');
        if (pause) pause.classList.remove('hidden');
        g.isPaused = true;
      } else {
        g.isPaused = false;
        const pause = document.getElementById('pause-modal');
        if (pause) pause.classList.add('hidden');
      }
      if (document.activeElement && this.modal.contains(document.activeElement)) document.activeElement.blur();
      if (this.hudBtn && document.activeElement === this.hudBtn) this.hudBtn.blur();
      if (this.game.menuNav) {
        this.game.menuNav.clearHighlight();
        this.game.menuNav.focused = null;
      }
      this.refreshHud();
    }

    setTab(tab) {
      this.tab = tab;
      this.modal.querySelectorAll('.journal-tab').forEach(t => t.classList.toggle('active', t.dataset.tab === tab));
      this.modal.querySelectorAll('.journal-page').forEach(p => p.classList.toggle('hidden', p.dataset.page !== tab));
      this.modal.querySelector('#journal-footer-click').hidden = tab !== 'items';
      if (tab === 'items') this.renderItems();
      if (tab === 'stats') this.renderStats();
      if (tab === 'notes') this.renderNotes();
      const nav = this.game.menuNav;
      const tabBtn = this.modal.querySelector('.journal-tab[data-tab="' + tab + '"]');
      // Mantener el foco en la pestaña activa al cambiar con LB/RB o Q/E
      if (nav && tabBtn) {
        nav.lastFocus['journal-modal'] = tabBtn;
        if (this.isOpen()) nav.setFocus(tabBtn, false);
        else { nav.clearHighlight(); nav.focused = null; }
      } else if (nav) {
        nav.clearHighlight();
        nav.focused = null;
      }
    }
    cycleTab(dir) {
      const order = ['items', 'stats', 'notes'];
      const i = (order.indexOf(this.tab) + dir + order.length) % order.length;
      this.setTab(order[i]);
      if (window.soundManager && window.soundManager.playJump) try { window.soundManager.playJump(); } catch (e) { /* */ }
    }

    renderAll() {
      this.refreshHeader();
      this.setTab(this.tab);
    }

    refreshHeader() {
      if (!this.modal) return;
      this.modal.querySelector('#journal-subtitle').textContent =
        `EMBLEMAS ${this.emblemCount()}/${this.worldCount('emblema')}` + (this.nextRank() ? ` · PRÓXIMA MEJORA: ${this.nextRank().at}` : '') + ` · VALOR ${this.save.valor}`;
      const fk = this.modal.querySelector('#journal-footer-key');
      if (fk) fk.textContent = this.openKeyLabel();
    }

    refreshHud() {
      if (this.hudKey) this.hudKey.textContent = this.openKeyLabel();
    }

    renderItems() {
      const bag = this.modal.querySelector('#journal-items-grid');
      bag.textContent = '';
      if (!this.ownsItem(this.selectedItem)) this.selectedItem = 'espada';
      // Solo se muestran los objetos ya conseguidos: nada revela cuántos faltan
      for (const pocket of BAG) {
        const box = el('div', 'gear-pocket');
        box.appendChild(el('div', 'gear-title', pocket.title));
        const grid = el('div', 'gear-grid');
        const ids = pocket.ids.filter(id => this.ownsItem(id));
        for (const id of ids) grid.appendChild(this.slotButton(id));
        for (let i = ids.length; i < pocket.cells; i++) grid.appendChild(el('div', 'journal-slot empty'));
        box.appendChild(grid);
        bag.appendChild(box);
      }
      for (const g of this.gearSlots) g.item = undefined;   // redibujar (pudo cambiar el estilo)
      if (!this.stage && window.GearStage) {
        this.stage = window.GearStage.create(drawIcon);
        this.modal.querySelector('#gear-view').appendChild(this.stage.canvas);
      }
      this.markSlots();
      this.renderItemDetail();
      this.itemsDirty = false;
    }

    // Lo equipado en sus ranuras, la marca "E" en la mochila y el cursor en lo elegido
    markSlots() {
      for (const g of this.gearSlots) {
        if (g.slot === 'charm' && g.i >= this.slotMax('charm')) { this.lockSlot(g); continue; }
        const id = g.slot === 'potion' ? window.Potions.selected : this.inSlot(g.slot)[g.i] || (g.slot === 'weapon' ? 'espada' : null);
        if (g.item !== id) {
          g.item = id;
          if (id) this.fillSlot(g.b, id);
          else { g.b.textContent = ''; delete g.b.dataset.item; delete g.b.dataset.kind; g.b.title = 'Vacío'; g.b.setAttribute('aria-label', 'Ranura vacía'); }
          g.b.disabled = !id;
          g.b.classList.toggle('empty', !id);
          g.b.classList.remove('locked');
        }
      }
      this.modal.querySelectorAll('.journal-page[data-page="items"] .journal-slot').forEach(b => {
        const id = b.dataset.item;
        b.classList.toggle('selected', !!id && id === this.selectedItem);
        b.classList.toggle('equipped', !!id && !!b.closest('.gear-bag') && canEquip(id) && this.isEquipped(id));
      });
    }

    // Ranura que todavía no se ganó: muestra con cuántos emblemas se abre
    lockSlot(g) {
      if (g.item === 'locked') return;
      g.item = 'locked';
      const at = RANKS.find(r => r.charm && SLOT_MAX.charm + rankSum('charm', r.at) > g.i).at;
      g.b.textContent = '';
      delete g.b.dataset.item; delete g.b.dataset.kind;
      g.b.appendChild(iconCanvas('emblema', 40));
      g.b.appendChild(el('span', 'journal-slot-count', `${at}`));
      g.b.title = `Se abre con ${at} emblemas`;
      g.b.setAttribute('aria-label', g.b.title);
      g.b.disabled = true;
      g.b.classList.add('empty', 'locked');
    }

    // Ficha del objeto elegido: dibujo, qué es y qué cambia al equiparlo
    renderItemDetail() {
      const id = this.selectedItem, info = ITEMS[id];
      const box = this.modal.querySelector('.gear-info');
      const btn = this.modal.querySelector('.journal-equip-btn');
      const on = canEquip(id) && this.isEquipped(id);
      const now = this.save.equipped;
      const next = canEquip(id) ? this.nextLoadout(id) : null;
      const full = canEquip(id) && !next;
      // Con el objeto (to) y sin él (from)
      const to = !canEquip(id) || on ? now : next || now.concat(id);
      const from = on && id !== 'espada' ? next : now;

      box.textContent = '';
      box.dataset.kind = slotOf(id) || 'thing';
      const head = el('div', 'gear-head');
      const art = el('div', 'gear-art');
      art.appendChild(iconCanvas(id, pixelOn() ? 40 : 60));   // pixel art: el mismo de la mochila, agrandado
      head.appendChild(art);
      const txt = el('div', 'gear-head-text');
      txt.appendChild(el('span', 'gear-kind', info.kind));
      const name = el('h3', 'gear-name', info.name);
      if (info.stack) name.appendChild(el('span', 'gear-count', ` ×${this.itemCount(id)}`));
      txt.appendChild(name);
      head.appendChild(txt);
      box.appendChild(head);
      box.appendChild(el('p', 'gear-desc', info.desc));

      const rows = STAT_ORDER.filter(s => this.statText(s, from) !== this.statText(s, to));
      if (rows.length) box.appendChild(el('div', 'gear-title', on ? 'TE ESTÁ DANDO' : 'SI LO EQUIPÁS'));
      for (const s of rows) box.appendChild(this.compareRow(s, from, to));
      if (potion(id)) this.potionRows(id, box);
      if (id === 'emblema') this.rankRows(box);
      if (full) box.appendChild(el('p', 'gear-warn', 'No hay lugar: quitá un recuerdo primero.'));

      btn.classList.toggle('hidden', !canEquip(id));
      btn.classList.toggle('on', on);
      btn.classList.toggle('full', full);
      btn.textContent = !on ? 'EQUIPAR' : id === 'espada' || potion(id) ? '✓ EN USO' : 'QUITAR';

      if (this.stage) {
        const e = EQUIP[id];
        const weapon = slotOf(id) === 'weapon' ? (e ? e.look : null) : this.equippedLook('weapon');
        const act = !canEquip(id) || potion(id) ? 'lift' : !e ? 'swing' : e.stat === 'move' ? 'run' : e.stat === 'def' ? 'guard' : 'swing';
        this.stage.show({ item: id, weapon, act, cooldown: this.attackCooldown(to) });
        if (this.isOpen()) this.startStage();
      }
    }

    // Mejoras por emblemas: ganadas, la próxima (con lo que se lleva juntado) y las que siguen
    rankRows(box) {
      const n = this.emblemCount(), next = this.nextRank();
      box.appendChild(el('div', 'gear-title', 'CADA 4, RUBEN MEJORA'));
      for (const r of RANKS) {
        const row = el('div', 'gear-stat gear-rank ' + (n >= r.at ? 'up' : r === next ? 'next' : 'later'));
        if (window.UIIcons) row.insertAdjacentHTML('beforeend', window.UIIcons.svg(r.icon, 'gear-stat-icon'));
        row.appendChild(el('span', 'gear-stat-name', r.text));
        const val = el('span', 'gear-stat-value');
        val.appendChild(el('b', '', n >= r.at ? '✓' : r === next ? `${n}/${r.at}` : `${r.at}`));
        row.appendChild(val);
        box.appendChild(row);
      }
    }

    // Lo que hace una poción al beberla, y con qué tecla
    potionRows(id, box) {
      const ty = potion(id), rows = [];
      if (ty.heal) rows.push(['heart', 'Vida', `+${ty.heal * ty.ticks}`]);
      if (ty.atk) rows.push([STATS.atk.icon, STATS.atk.name, `+${Math.round((ty.atk - 1) * 100)}%`]);
      if (ty.move) rows.push([STATS.move.icon, STATS.move.name, `+${Math.round((ty.move - 1) * 100)}%`]);
      rows.push(['timer', 'Duración', `${Math.round((ty.frames || ty.every * ty.ticks) / 60)} s`]);
      box.appendChild(el('div', 'gear-title', `AL BEBERLA (${window.Potions.keyLabel()})`));
      for (const [icon, name, value] of rows) {
        const row = el('div', 'gear-stat up');
        if (window.UIIcons) row.insertAdjacentHTML('beforeend', window.UIIcons.svg(icon, 'gear-stat-icon'));
        row.appendChild(el('span', 'gear-stat-name', name));
        const val = el('span', 'gear-stat-value');
        val.appendChild(el('b', '', value));
        row.appendChild(val);
        box.appendChild(row);
      }
      if (!this.itemCount(id)) box.appendChild(el('p', 'gear-warn', 'No te queda ninguna.'));
    }

    // Una estadística antes → después, con bloques: verde lo que gana, rojo lo que pierde
    compareRow(id, from, to) {
      const N = 12;
      const level = (list) => Math.round(N * Math.min(1, id === 'def' ? this.blockChance(list) / 0.5 : this.statMult(id, list) / BAR_FULL));
      const up = this.equipBonus(id, to) > this.equipBonus(id, from);
      let a = level(from), b = level(to);
      if (a === b) { if (up) b = Math.min(N, b + 1); else a = Math.min(N, a + 1); }   // que siempre se note
      const row = el('div', 'gear-stat ' + (up ? 'up' : 'down'));
      if (window.UIIcons) row.insertAdjacentHTML('beforeend', window.UIIcons.svg(STATS[id].icon, 'gear-stat-icon'));
      row.appendChild(el('span', 'gear-stat-name', STATS[id].name));
      const val = el('span', 'gear-stat-value');
      val.appendChild(el('i', '', this.statText(id, from)));
      val.appendChild(el('b', '', `${up ? '▲' : '▼'} ${this.statText(id, to)}`));
      row.appendChild(val);
      const bar = el('div', 'gear-pips');
      for (let i = 0; i < N; i++) bar.appendChild(el('i', i < Math.min(a, b) ? 'full' : i < Math.max(a, b) ? 'diff' : ''));
      row.appendChild(bar);
      return row;
    }

    // Ruben probándose lo elegido: se mueve mientras el Diario está abierto en OBJETOS
    startStage() {
      this.stage.start(() => this.isOpen() && this.tab === 'items');
    }

    // Una fila por estadística: ícono, qué es, valor actual, lo que suman los objetos y una barra
    // (marrón = Ruben solo, verde = objetos equipados)
    statRow(id) {
      const s = STATS[id], bonus = this.equipBonus(id);
      const row = el('div', 'stat-row' + (bonus > 0 ? ' boosted' : ''));
      row.dataset.stat = id;
      if (window.UIIcons) row.insertAdjacentHTML('beforeend', window.UIIcons.svg(s.icon, 'stat-icon'));
      const txt = el('div', 'stat-text');
      txt.appendChild(el('div', 'stat-name', s.name));
      txt.appendChild(el('div', 'stat-help', s.help));
      row.appendChild(txt);
      if (bonus > 0) row.appendChild(el('span', 'stat-bonus', `+${Math.round(bonus * 100)}%`));
      row.appendChild(el('span', 'stat-value', this.statText(id)));
      const own = id === 'def' ? 0 : this.ownMult(id) / BAR_FULL;
      const extra = id === 'def' ? this.blockChance() / 0.5 : bonus / BAR_FULL;
      const bar = el('div', 'stat-bar');
      const a = el('i', 'stat-bar-own'), b = el('i', 'stat-bar-extra');
      a.style.width = own * 100 + '%';
      b.style.width = Math.min(1 - own, extra) * 100 + '%';
      bar.appendChild(a); bar.appendChild(b);
      row.appendChild(bar);
      return row;
    }

    // Pestaña ESTADÍSTICAS: a la izquierda lo que se puede equipar, a la derecha cómo queda Ruben
    renderStats() {
      const box = this.modal.querySelector('#journal-stats');
      // Guardar scroll y foco actual en un botón .stat-equip para restaurarlos al reconstruir la lista
      const oldList = box.querySelector('.stats-equip');
      const prevScroll = oldList ? oldList.scrollTop : 0;
      const nav = this.game.menuNav;
      const activeEl = (nav && nav.focused && box.contains(nav.focused))
        ? nav.focused
        : (box.contains(document.activeElement) ? document.activeElement : null);
      const focusedSlot = activeEl && activeEl.classList && activeEl.classList.contains('stat-equip') ? activeEl : null;
      const focusedItem = focusedSlot ? focusedSlot.dataset.item : null;
      const hadPadFocus = !!(focusedSlot && nav && nav.focused === focusedSlot);
      box.innerHTML = '';

      const left = el('div', 'stats-equip');
      const right = el('div', 'stats-ruben');
      // Señala la estadística que toca el objeto apuntado
      const light = (stat) => right.querySelectorAll('.stat-row').forEach(r =>
        r.classList.toggle('lit', r.dataset.stat === stat));

      // Una sección por ranura (arma, vestimenta, recuerdos); solo las que tienen objetos conseguidos
      let any = false;
      for (const slot of SLOT_ORDER) {
        const ids = Object.keys(EQUIP).filter(id => EQUIP[id].slot === slot && this.ownsItem(id));
        if (!ids.length) continue;
        any = true;
        const used = this.save.equipped.filter(o => EQUIP[o] && EQUIP[o].slot === slot).length;
        const eq = el('div', 'stats-section');
        eq.appendChild(el('div', 'stats-title', `${SLOT_NAMES[slot]} · ${used} DE ${this.slotMax(slot)} EN USO`));
        const list = el('div', 'stats-equip-list');
        for (const id of ids) {
          const e = EQUIP[id];
          const on = this.save.equipped.includes(id);
          const b = el('button', 'stat-equip' + (on ? ' equipped' : ''));
          b.type = 'button';
          b.dataset.item = id;
          b.title = on ? 'Clic para quitar' : 'Clic para equipar';
          b.appendChild(iconCanvas(id, 32));
          const txt = el('span', 'stat-equip-text');
          txt.appendChild(el('span', 'stat-equip-name', ITEMS[id].name));
          txt.appendChild(el('span', 'stat-equip-desc', `+${Math.round(e.bonus * 100)}% ${STATS[e.stat].name.toLowerCase()}`));
          b.appendChild(txt);
          b.appendChild(el('span', 'stat-equip-state', on ? '✓ EQUIPADO' : 'EQUIPAR'));
          b.addEventListener('click', () => this.toggleEquip(id));
          b.addEventListener('mouseenter', () => light(e.stat));
          b.addEventListener('focus', () => light(e.stat));
          b.addEventListener('mouseleave', () => light(null));
          b.addEventListener('blur', () => light(null));
          list.appendChild(b);
        }
        eq.appendChild(list);
        left.appendChild(eq);
      }
      if (!any) {
        left.appendChild(el('div', 'stats-title', 'EQUIPO'));
        left.appendChild(el('p', 'stats-empty', 'Todavía no tenés nada para equipar. Buscá armas y recuerdos por el reino: cada uno mejora una estadística.'));
      }

      right.appendChild(el('div', 'stats-title', `ASÍ ESTÁ RUBEN · VIDA ${this.game.player.maxHp}`));
      for (const id of STAT_ORDER) right.appendChild(this.statRow(id));
      const legend = el('div', 'stats-legend');
      legend.appendChild(el('span', 'lg-own', 'Ruben solo'));
      legend.appendChild(el('span', 'lg-extra', 'Sumado por objetos'));
      right.appendChild(legend);

      box.appendChild(left);
      box.appendChild(right);
      left.scrollTop = prevScroll;
      if (focusedItem) {
        const nb = box.querySelector('.stat-equip[data-item="' + focusedItem + '"]');
        if (nb) {
          if (hadPadFocus && nav) nav.setFocus(nb, false);
          else nb.focus({ preventScroll: true });
        }
      }
    }

    renderNotes() {
      const list = this.modal.querySelector('#journal-notes');
      list.innerHTML = '';
      let total = 0, found = 0;
      const entries = [];
      this.game.world.rooms.forEach((room, rid) => {
        if (!room || !room.tablets) return;
        room.tablets.forEach((tab, i) => {
          // Cuentan las cartas; las inscripciones leídas también se listan; los carteles no
          if (tab.letter) total++;
          if (tab.style === 'cartel' || !this.save.notes[`${rid}:${i}`]) return;
          if (tab.letter) found++;
          entries.push({ room, tab });
        });
      });
      list.appendChild(el('div', 'journal-notes-count', `Cartas encontradas: ${found} de ${total}`));
      if (!entries.length) {
        list.appendChild(el('p', 'journal-notes-empty', 'Todavía no leíste ninguna carta. Acercate a los pergaminos y pulsá Arriba (↑) para leerlos.'));
      }
      for (const { room, tab } of entries) {
        const card = el('article', 'journal-note');
        const head = el('div', 'journal-note-head');
        head.appendChild(el('span', 'journal-note-speaker', tab.speaker));
        head.appendChild(el('span', 'journal-note-room', room.name));
        card.appendChild(head);
        card.appendChild(el('p', 'journal-note-text', tab.text));
        list.appendChild(card);
      }
      this.notesDirty = false;
    }

    resetAll() {
      this.save = emptySave();
      this.persist();
      this.syncRoomsWithSave();
      this.applyPassives();
      this.renderAll();
      this.refreshHud();
      this.game.showNotification('El diario quedó en blanco');
    }

    // ---------------- Mando ----------------
    hookMenuNav() {
      const nav = this.game.menuNav;
      if (!nav) return;
      nav.defaults['journal-modal'] = 'journal-tab-items';
      const origGet = nav.getActiveMenu.bind(nav);
      nav.getActiveMenu = () => (this.isOpen() ? this.modal : origGet());
      // En OBJETOS: pestañas ↓ lo elegido; mochila → ficha y ← ranuras al llegar al borde de la fila.
      // (Lo más cercano a la derecha de las armas era la X: se cerraba el Diario sin querer)
      const origMove = nav.move.bind(nav);
      const itemsMove = (fo, dir) => {
        const equip = this.modal.querySelector('.journal-equip-btn');
        if (fo.classList.contains('journal-tab')) return dir === 'down' ? this.bagButton() : null;
        if (fo === equip) return dir === 'left' ? this.bagButton() : null;
        if (!fo.closest('.gear-bag') || (dir !== 'left' && dir !== 'right')) return null;
        const next = dir === 'right' ? fo.nextElementSibling : fo.previousElementSibling;
        if (next && next.offsetTop === fo.offsetTop && next.dataset.item) return next;
        if (dir === 'left') return this.gearSlots[0].b;
        return equip.classList.contains('hidden') ? fo : equip;
      };
      nav.move = (container, dir) => {
        const fo = nav.focused;
        const to = container === this.modal && this.tab === 'items' && fo && container.contains(fo) ? itemsMove(fo, dir) : null;
        if (to) nav.setFocus(to); else origMove(container, dir);
      };
      const origHandle = nav.handlePad.bind(nav);
      nav.handlePad = (pressed, prev) => {
        const just = (i) => pressed[i] && !prev[i];
        if (this.isOpen()) {
          if (just(1)) { this.close(); return true; }
          if (just(8)) { this.close(); return true; }
          if (just(9)) { this.close(false); return true; }
          if (just(4)) { this.cycleTab(-1); return true; }
          if (just(5)) { this.cycleTab(1); return true; }
          const fo = nav.focused;
          // Scroll con mando en NOTAS DE ANGELO cuando el foco está en las pestañas
          if (this.tab === 'notes' && fo && (fo.id === 'journal-tab-notes' || (fo.classList && fo.classList.contains('journal-tab')))) {
            const notesBox = this.modal.querySelector('#journal-notes');
            const k = this.game.keys || {};
            if (notesBox && notesBox.scrollHeight > notesBox.clientHeight) {
              if (k.PadDown && notesBox.scrollTop + notesBox.clientHeight < notesBox.scrollHeight - 2) {
                notesBox.scrollTop += 4;
                return true;
              }
              if (k.PadUp && notesBox.scrollTop > 0) {
                notesBox.scrollTop = Math.max(0, notesBox.scrollTop - 4);
                return true;
              }
            }
          }
          // Confirmación en dos pasos: A sobre un objeto de la grilla lo selecciona y pasa el foco a EQUIPAR
          if (just(0) && fo && fo.classList && fo.classList.contains('journal-slot')) {
            const id = fo.dataset.item;
            if (this.selectedItem !== id) fo.click();
            if (canEquip(id)) {
              const eqBtn = this.modal.querySelector('#journal-item-detail .journal-equip-btn');
              if (eqBtn) nav.setFocus(eqBtn, true);
            }
            return true;
          }
          return origHandle(pressed, prev);
        }
        const g = this.game;
        const menuVisible = !!origGet();
        if (!menuVisible && g.isPlaying && !g.isPaused && g.deathTimer <= 0 && just(8)) {
          this.open();
          return true;
        }
        return origHandle(pressed, prev);
      };
    }

    // ---------------- Teclado ----------------
    setupKeys() {
      window.addEventListener('keydown', (e) => {
        const g = this.game;
        const cm = g.controlsManager;
        if (cm && cm.isListening && cm.isListening()) return;
        const boundElsewhere = cm && cm.getActionForKey && cm.getActionForKey(e.code);
        const isToggle = (e.code === 'KeyI' || e.code === 'Tab') && !boundElsewhere;

        if (this.isOpen()) {
          e.stopImmediatePropagation();
          if (e.code === 'Escape' || isToggle) { e.preventDefault(); if (!e.repeat) this.close(); return; }
          if (e.code === 'KeyQ') { e.preventDefault(); this.cycleTab(-1); return; }
          if (e.code === 'KeyE') { e.preventDefault(); this.cycleTab(1); return; }
          const dirs = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right' };
          const nav = g.menuNav;
          if (dirs[e.code] && nav) {
            e.preventDefault();
            nav.activeId = 'journal-modal';
            if (!nav.focused || !this.modal.contains(nav.focused)) nav.ensureFocus(this.modal);
            else nav.move(this.modal, dirs[e.code]);
            return;
          }
          // Mantener Enter / Espacio no equipa y quita sin parar
          if ((e.code === 'Enter' || e.code === 'Space') && e.repeat) { e.preventDefault(); return; }
          if ((e.code === 'Enter' || e.code === 'Space') && document.activeElement && this.modal.contains(document.activeElement)) {
            e.preventDefault();
            const ae = document.activeElement;
            // Confirmación en dos pasos: sobre un objeto equipable de la grilla, pasar el foco a EQUIPAR
            if (ae.classList.contains('journal-slot')) {
              if (canEquip(ae.dataset.item)) {
                if (this.selectedItem !== ae.dataset.item) ae.click();
                const eqBtn = this.modal.querySelector('#journal-item-detail .journal-equip-btn');
                if (eqBtn) {
                  eqBtn.focus();
                  if (nav) nav.setFocus(eqBtn, true);
                }
              } else {
                ae.click();
              }
            } else {
              ae.click();
            }
            return;
          }
          // Sin nada enfocado en el modal, Enter mueve el foco al botón EQUIPAR del objeto seleccionado
          if (e.code === 'Enter' && this.tab === 'items' && canEquip(this.selectedItem)) {
            e.preventDefault();
            const eqBtn = this.modal.querySelector('#journal-item-detail .journal-equip-btn');
            if (eqBtn) {
              eqBtn.focus();
              if (nav) nav.setFocus(eqBtn, true);
            }
            return;
          }
          if (e.code === 'Space' || e.code === 'Enter') e.preventDefault();
          return;
        }

        if (isToggle && !e.repeat && g.isPlaying && !g.isPaused && g.deathTimer <= 0) {
          e.preventDefault();
          e.stopImmediatePropagation();
          this.open();
        }
      }, true);
    }
  }

  window.JournalData = { ITEMS, ITEM_ORDER, STATS, STAT_ORDER, EQUIP, RANKS, drawIcon };
  window.GameHooks = window.GameHooks || { onInit: [], onRoomLoad: [], onUpdate: [], onRenderWorld: [], onAction: [] };
  window.GameHooks.onInit = window.GameHooks.onInit || [];
  window.GameHooks.onRenderWorld = window.GameHooks.onRenderWorld || [];
  // "Reiniciar juego" (menú de pausa): el diario vuelve a empezar en blanco
  window.GameHooks.onRestartGame = window.GameHooks.onRestartGame || [];
  window.GameHooks.onRestartGame.push((game) => {
    const j = game.journal;
    if (!j) return;
    j.save = emptySave();
    j.selectedItem = 'espada';
    j.tab = 'items';
    j.counted = new WeakSet();
    j.lastKeys = 0;
    j.persist();
    j.syncRoomsWithSave();
    j.applyPassives();
    j.refreshHud();
    if (window.BgContinuity) window.BgContinuity.reset();
  });
  window.GameHooks.onInit.push((game) => {
    try {
      game.journal = new Journal(game);
    } catch (e) {
      console.error('[Diario] no se pudo iniciar:', e);
    }
  });
})();
