/**
 * Pixel Art - Ruben: En Busca de Angelo (Claude)
 *
 * Convierte el dibujo del juego (que sigue siendo el mismo arte por código) en pixel art
 * de verdad, no en un simple "pixelado":
 *   1. Cuadrícula de 320×180: cada píxel del juego mide 3×3 del canvas de 960×540.
 *   2. Contornos: si en un bloque hay dos tonos (tinta y relleno) se elige uno de los dos,
 *      nunca el promedio, así la línea de tinta queda nítida y no se ensucia.
 *   3. Un solo tratamiento de color (grade) y una paleta fija (PALETTE) para todo el juego.
 *   4. Bandas de color limpias; tramado solo en la franja entre banda y banda.
 *   4b. Personajes, enemigos, vecinos y piedras: sprites con contorno, luz y sombra (sprite()).
 *   5. Los textos dibujados en el canvas usan una letra de píxeles propia.
 *
 * Trabaja sobre el cuadro ya dibujado: main.js llama al hook `onAfterRender` y acá se copia
 * a un canvas encima de #gameCanvas (WebGL; si no hay, en 2D). El canvas original sigue
 * recibiendo el ratón y midiendo 960×540: ningún otro módulo se entera.
 *
 * API: PixelArt.enabled · PixelArt.setEnabled(bool) · PixelArt.CELL ·
 *      PixelArt.snap(v) (redondea a la cuadrícula; sin pixel art devuelve v) ·
 *      PixelArt.pixelate(canvas, celda) (convierte un lienzo suelto: Diario, tarjetas) ·
 *      PixelArt.sprite(ctx, x, y, w, h, dibujar, dueño) (acabado de sprite para una figura; con
 *        `dueño` su dibujo se rehace cada dos cuadros y en el otro solo se mueve) ·
 *      PixelArt.stamp(ctx, x, y, filas, colores) (píxeles exactos: caras) ·
 *      PixelArt.tone(r, g, b) · PixelArt.toneGap(a, b) (en qué tono de la paleta cae un color y
 *        distancia entre dos tonos) · PixelArt.source('#hex') (qué color dibujar para que salga ese tono) ·
 *      PixelArt.terrain(canvas) (plataforma ya pintada → celdas con contorno, luz y sombra)
 */
(function () {
  'use strict';

  const CELL = 3;
  const KEY = 'ruben_estilo_v1';
  const LUT_N = 40;       // pasos por canal de la tabla de colores
  const LUT_G = 1.4;      // más pasos en las sombras (noche, grutas), donde el ojo distingue más
  const DITHER = 0.5;     // 0.5 = bandas lisas, sin tramado (los puntitos cansan la vista); menos = más tramado
  const LUT_Q = Uint8Array.from({ length: 256 }, (_, i) => Math.round(Math.pow(i / 255, 1 / LUT_G) * (LUT_N - 1)));

  // Paleta del juego: 64 colores (k-means en OKLab sobre las 25 salas a 6 horas del día, ya con
  // grade()) + 2 verdes azulados para el agua (sin ellos la laguna sale gris; las demás salas no cambian)
  const PALETTE = [
    '#191632', '#281d2f', '#1f2038', '#221e46', '#302228', '#272557', '#3e2827', '#2f2c51', '#373231', '#402a42', '#4d2b21', '#522b32',
    '#3f2d5f', '#4b3830', '#46404a', '#593a2a', '#5a3354', '#434937', '#6c3334', '#404869', '#6f3754', '#614a41', '#73412e', '#833e51',
    '#87412f', '#735437', '#4c673c', '#595e67', '#735474', '#97414a', '#8c5a31', '#9f4d2b', '#ae4646', '#896d4a', '#8e6d79', '#a26562',
    '#6e8537', '#c45443', '#a76e38', '#78849b', '#dd5d41', '#aa8854', '#c5775a', '#b99083', '#ee7143', '#9da343', '#e3884f', '#ff7e39',
    '#d1a252', '#a7b1cc', '#f1a262', '#ff974c', '#ddb593', '#ffac52', '#ffbf6e', '#ffd676', '#ede3d8', '#ffefaf', '#26160f', '#fffaf0',
    '#ffd34d', '#58b7e8', '#8fdcf5', '#ffe8b2',
    '#2f93a6', '#20697c',
    // Tonos apagados del cielo tranquilo (calmSky): sin ellos el degradado salta de violeta a oliva
    '#433753', '#574160', '#574278', '#865b6c', '#b07b76', '#c78a7b', '#d49b7f', '#f2ca98'
  ];

  // ------------------------------------------------------------------ paleta → tabla
  // Para cada color (LUT_N pasos por canal) guarda: color A, color B y si se traman las dos (alfa de B)
  let lutA = null, lutB = null;

  const lin = (v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  function oklab(r, g, b) {
    r = lin(r / 255); g = lin(g / 255); b = lin(b / 255);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
  }

  // Color propio del juego (todo pasa por acá: mundo, Diario, mapa, tarjetas): más vivo y con
  // más contraste, sombras hacia el ciruela y luces hacia el dorado, como se pinta un sprite
  function grade(c) {
    const L = c[0], S = L * L * (3 - 2 * L), dark = Math.max(0, 1 - L / 0.55);
    // Las sombras se levantan un poco: de noche y en las grutas se tiene que ver por dónde se camina
    const l = L > 0.5 ? L + (S - L) * 0.4 : L + 0.055 * Math.min(1, dark * 1.6) * Math.min(1, L / 0.12);
    return [l, c[1] * 1.2 + 0.01 * dark, c[2] * 1.2 - 0.012 * dark + 0.014 * L * L];
  }

  function buildLut(palette) {
    const rgb = palette.map((h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]);
    // El tono pesa más que el brillo: un marrón nunca se resuelve con un verde parecido
    const hue = (c) => [c[0], c[1] * 1.6, c[2] * 1.6];
    const lab = rgb.map((c) => hue(oklab(c[0], c[1], c[2])));
    const n = rgb.length;
    // Vecinos con los que cada color puede tramarse (pares muy distintos harían ruido)
    const near = lab.map((p, i) => lab.map((q, j) => [j, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])])
      .filter((e) => e[0] !== i && e[1] < 0.11));
    lutA = new Uint8Array(LUT_N * LUT_N * LUT_N * 4);
    lutB = new Uint8Array(LUT_N * LUT_N * LUT_N * 4);
    const up = Array.from({ length: LUT_N }, (_, i) => Math.pow(i / (LUT_N - 1), LUT_G) * 255);
    for (let b = 0; b < LUT_N; b++) for (let g = 0; g < LUT_N; g++) for (let r = 0; r < LUT_N; r++) {
      const c = hue(grade(oklab(up[r], up[g], up[b])));
      let a = 0, best = Infinity;
      for (let i = 0; i < n; i++) {
        const p = lab[i], d = (c[0] - p[0]) ** 2 + (c[1] - p[1]) ** 2 + (c[2] - p[2]) ** 2;
        if (d < best) { best = d; a = i; }
      }
      let cost = Math.sqrt(best), bi = a, mix = 0;
      const pa = lab[a];
      for (const [j, dist] of near[a]) {
        const q = lab[j];
        const e = Math.hypot(c[0] - (pa[0] + q[0]) / 2, c[1] - (pa[1] + q[1]) / 2, c[2] - (pa[2] + q[2]) / 2) + dist * DITHER;
        if (e < cost) { cost = e; bi = j; mix = 1; }
      }
      const o = ((g * LUT_N + b) * LUT_N + r) * 4; // textura de LUT_N² × LUT_N: fila = verde
      lutA[o] = rgb[a][0]; lutA[o + 1] = rgb[a][1]; lutA[o + 2] = rgb[a][2]; lutA[o + 3] = 255;
      lutB[o] = rgb[bi][0]; lutB[o + 1] = rgb[bi][1]; lutB[o + 2] = rgb[bi][2]; lutB[o + 3] = mix * 255;
    }
  }

  // Tono de la paleta (0xRRGGBB) en que termina un color ya dibujado
  function tone(r, g, b) {
    if (!lutA) return 0;
    const o = ((LUT_Q[Math.round(g)] * LUT_N + LUT_Q[Math.round(b)]) * LUT_N + LUT_Q[Math.round(r)]) * 4;
    return (lutA[o] << 16) | (lutA[o + 1] << 8) | lutA[o + 2];
  }
  const toneLab = new Map();
  function labOf(c) {
    if (!toneLab.has(c)) toneLab.set(c, oklab(c >> 16, (c >> 8) & 255, c & 255));
    return toneLab.get(c);
  }
  function toneGap(a, b) {
    const p = labOf(a), q = labOf(b);
    return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  }

  // Al revés que tone(): color [r, g, b] que hay que dibujar para que en pantalla salga exactamente
  // ese tono de la paleta. Es el centro de su zona de la tabla, lejos del límite con otros tonos.
  const sources = new Map();
  function source(hex) {
    const id = parseInt(hex.slice(1), 16);
    if (sources.has(id) || !lutA) return sources.get(id) || [id >> 16, (id >> 8) & 255, id & 255];
    const up = (i) => Math.pow(i / (LUT_N - 1), LUT_G) * 255, sum = [0, 0, 0], cells = [];
    for (let o = 0, n = LUT_N ** 3; o < n; o++) {
      if (((lutA[o * 4] << 16) | (lutA[o * 4 + 1] << 8) | lutA[o * 4 + 2]) !== id) continue;
      const c = [o % LUT_N, Math.floor(o / (LUT_N * LUT_N)), Math.floor(o / LUT_N) % LUT_N]; // r, g, b
      cells.push(c);
      for (let i = 0; i < 3; i++) sum[i] += c[i];
    }
    let best = null, far = Infinity;
    for (const c of cells) {
      const d = Math.hypot(...c.map((v, i) => v - sum[i] / cells.length));
      if (d < far) { far = d; best = c; }
    }
    const out = best ? best.map(up) : [id >> 16, (id >> 8) & 255, id & 255];
    sources.set(id, out);
    return out;
  }

  // ------------------------------------------------------------------ WebGL
  const VS = 'attribute vec2 p; varying vec2 v; void main(){ v = vec2(p.x, -p.y) * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }';
  const FS = `
    precision highp float;
    varying vec2 v;
    uniform sampler2D src, la, lb;
    uniform vec2 size;      // tamaño del canvas del juego
    uniform float raw;      // 1 = sin paleta (para extraerla)
    const float N = ${CELL}.0;
    float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
    vec3 at(vec2 q) { return texture2D(src, (q + 0.5) / size).rgb; }
    void main() {
      vec2 id = floor(v * size / N);
      vec2 o = id * N;
      float mn = 9.0, mx = -1.0;
      for (int j = 0; j < ${CELL}; j++) for (int i = 0; i < ${CELL}; i++) {
        float l = lum(at(o + vec2(float(i), float(j))));
        mn = min(mn, l); mx = max(mx, l);
      }
      // Dos tonos en el bloque (tinta y relleno): quedarse con uno, nunca con la mezcla
      float mid = mx - mn > 0.09 ? (mn + mx) * 0.5 : 9.0;
      vec3 D = vec3(0.0), G = vec3(0.0);
      float n = 0.0;
      for (int j = 0; j < ${CELL}; j++) for (int i = 0; i < ${CELL}; i++) {
        vec3 c = at(o + vec2(float(i), float(j)));
        if (lum(c) <= mid) { D += c; n += 1.0; } else G += c;
      }
      float T = N * N;
      D /= max(n, 1.0); G /= max(T - n, 1.0);
      vec3 col = D;
      if (n < T - 0.5) {
        float k = n / T;
        // La tinta gana con un tercio del bloque; el resto, por mayoría
        float need = lum(D) < 0.24 ? 0.34 : 0.5;
        float around = (lum(at(o + vec2(-N, 1.0))) + lum(at(o + vec2(N * 2.0, 1.0))) + lum(at(o + vec2(1.0, N * 2.0))) + lum(at(o + vec2(1.0, -N)))) * 0.25;
        bool pop = k < 0.6 && abs(lum(G) - around) > abs(lum(D) - around) + 0.16;
        col = (k >= need && !pop) ? D : G;
      }
      if (raw > 0.5) { gl_FragColor = vec4(col, 1.0); return; }
      vec3 q = floor(pow(col, vec3(1.0 / ${LUT_G.toFixed(2)})) * ${LUT_N - 1}.0 + 0.5);
      vec2 uv = vec2((q.b * ${LUT_N}.0 + q.r + 0.5) / ${LUT_N * LUT_N}.0, (q.g + 0.5) / ${LUT_N}.0);
      vec4 A = texture2D(la, uv), B = texture2D(lb, uv);
      bool useB = B.a > 0.5 && mx - mn < 0.035 && mod(id.x + id.y, 2.0) < 0.5;
      gl_FragColor = vec4(useB ? B.rgb : A.rgb, 1.0);
    }`;

  // Segundo paso: agranda la imagen de una celda por píxel al tamaño exacto de la pantalla.
  // Todos los píxeles del juego quedan iguales también con medidas que no son múltiplo justo.
  const FS_UP = `
    precision highp float;
    varying vec2 v;
    uniform sampler2D img;
    uniform vec2 grid, outSize;
    void main() {
      vec2 p = vec2(v.x, 1.0 - v.y) * grid, k = max(outSize / grid, 1.0);
      vec2 f = fract(p) - 0.5, r = 0.5 - 0.5 / k;
      gl_FragColor = vec4(texture2D(img, (floor(p) + (f - clamp(f, -r, r)) * k + 0.5) / grid).rgb, 1.0);
    }`;

  let game = null, view = null, gl = null, U = null, tex = null, view2d = null;
  let up = null, fitted = false;

  function initGL() {
    gl = view.getContext('webgl', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' });
    if (!gl) return false;
    const sh = (type, code) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, code); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const link = (code) => {
      const p = gl.createProgram();
      gl.attachShader(p, sh(gl.VERTEX_SHADER, VS));
      gl.attachShader(p, sh(gl.FRAGMENT_SHADER, code));
      gl.bindAttribLocation(p, 0, 'p'); // los dos pasos dibujan el mismo triángulo
      gl.linkProgram(p); gl.useProgram(p);
      return p;
    };
    const pr = link(FS);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    U = {};
    for (const n of ['src', 'la', 'lb', 'size', 'raw']) U[n] = gl.getUniformLocation(pr, n);
    const mk = (unit) => {
      const t = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    };
    tex = [mk(0), mk(1), mk(2)];
    uploadLut();
    gl.uniform1i(U.src, 0); gl.uniform1i(U.la, 1); gl.uniform1i(U.lb, 2);
    // Imagen intermedia: una celda del juego = un píxel
    const cells = mk(3), w = game.canvas.width / CELL, h = game.canvas.height / CELL;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, cells, 0);
    const pu = link(FS_UP);
    gl.uniform1i(gl.getUniformLocation(pu, 'img'), 3);
    gl.uniform2f(gl.getUniformLocation(pu, 'grid'), w, h);
    up = { pr, pu, fb, w, h, out: gl.getUniformLocation(pu, 'outSize') };
    return true;
  }

  function uploadLut() {
    if (!gl) return;
    [lutA, lutB].forEach((data, i) => {
      gl.activeTexture(gl.TEXTURE1 + i);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, LUT_N * LUT_N, LUT_N, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    });
  }

  // El lienzo mide lo mismo que en la pantalla, en píxeles reales (también con el zoom de
  // Windows en 125 % o 150 %). Se vuelve a medir solo cuando cambia la ventana.
  function fitView() {
    if (fitted) return;
    const r = view.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    if (!r.width) return;
    fitted = true;
    const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
    if (view.width !== w || view.height !== h) { view.width = w; view.height = h; }
  }

  function present(raw) {
    const cv = game.canvas;
    if (gl) {
      if (gl.isContextLost()) { view.style.display = 'none'; return; }
      fitView();
      gl.useProgram(up.pr);
      gl.bindFramebuffer(gl.FRAMEBUFFER, up.fb);
      gl.viewport(0, 0, up.w, up.h);
      gl.activeTexture(gl.TEXTURE0);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, cv);
      gl.uniform2f(U.size, cv.width, cv.height);
      gl.uniform1f(U.raw, raw ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.useProgram(up.pu);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, view.width, view.height);
      gl.uniform2f(up.out, view.width, view.height);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    } else {
      const w = cv.width / CELL, h = cv.height / CELL;
      if (view.width !== w || view.height !== h) { view.width = w; view.height = h; }
      view2d.putImageData(reduce(game.ctx.getImageData(0, 0, cv.width, cv.height), CELL), 0, 0);
    }
  }

  // ------------------------------------------------------------------ misma cuenta en JS
  // (lienzos sueltos del Diario y las tarjetas, y navegadores sin WebGL)
  function reduce(img, cell) {
    const W = img.width, src = img.data;
    const w = Math.floor(W / cell), h = Math.floor(img.height / cell), N = cell * cell;
    const out = new ImageData(w, h), dst = out.data;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let mn = 999, mx = -1, al = 0, solid = 0;
      for (let j = 0; j < cell; j++) for (let i = 0; i < cell; i++) {
        const o = ((y * cell + j) * W + x * cell + i) * 4;
        al += src[o + 3];
        if (src[o + 3] < 100) continue;
        solid++;
        const l = src[o] * 0.299 + src[o + 1] * 0.587 + src[o + 2] * 0.114;
        if (l < mn) mn = l;
        if (l > mx) mx = l;
      }
      if (!solid || al < 110 * N) continue; // transparente
      const mid = mx - mn > 25 ? (mn + mx) / 2 : 999;
      let n = 0, dr = 0, dg = 0, db = 0, lr = 0, lg = 0, lb = 0;
      for (let j = 0; j < cell; j++) for (let i = 0; i < cell; i++) {
        const o = ((y * cell + j) * W + x * cell + i) * 4;
        if (src[o + 3] < 100) continue;
        const l = src[o] * 0.299 + src[o + 1] * 0.587 + src[o + 2] * 0.114;
        if (l <= mid) { n++; dr += src[o]; dg += src[o + 1]; db += src[o + 2]; }
        else { lr += src[o]; lg += src[o + 1]; lb += src[o + 2]; }
      }
      const dark = n * 2 >= solid;
      const k = dark ? n : solid - n;
      const r = LUT_Q[Math.round((dark ? dr : lr) / k)];
      const g = LUT_Q[Math.round((dark ? dg : lg) / k)];
      const b = LUT_Q[Math.round((dark ? db : lb) / k)];
      const q = ((g * LUT_N + b) * LUT_N + r) * 4;
      const useB = mx - mn < 9 && lutB[q + 3] > 0 && !((x + y) & 1);
      const L = useB ? lutB : lutA, o = (y * w + x) * 4;
      dst[o] = L[q]; dst[o + 1] = L[q + 1]; dst[o + 2] = L[q + 2]; dst[o + 3] = 255;
    }
    return out;
  }

  let tmp = null;
  // celda por defecto: 3 píxeles CSS, igual que en el juego
  function pixelate(cv, cell = Math.max(1, Math.round(CELL * Math.min(3, window.devicePixelRatio || 1)))) {
    if (!PA.enabled || !lutA) return;
    try {
      const c = cv.getContext('2d');
      const img = reduce(c.getImageData(0, 0, cv.width, cv.height), cell);
      if (!tmp) tmp = document.createElement('canvas');
      tmp.width = img.width; tmp.height = img.height;
      tmp.getContext('2d').putImageData(img, 0, 0);
      c.save();
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.globalAlpha = 1;
      c.imageSmoothingEnabled = false;
      c.clearRect(0, 0, cv.width, cv.height);
      c.drawImage(tmp, 0, 0, img.width * cell, img.height * cell);
      c.restore();
    } catch (e) { /* lienzo sin tamaño: se deja como está */ }
  }

  // ------------------------------------------------------------------ sprites
  // Personajes, enemigos, vecinos y piedras se dibujan aparte y se pasan a la cuadrícula como
  // sprites: un tono por celda, contorno de tinta de 1 píxel alrededor, luz arriba y sombra
  // abajo. Es lo que les da a todos el mismo acabado y los despega del fondo.
  const INK = [38, 22, 20];
  let halo = '';
  let sc = null, sctx = null, cellCv = null, cellCtx = null;
  let frame = 0, turn = 0;
  const kept = new WeakMap(); // dueño -> { cv, c, cw, chh, halo, turn }
  function sprite(ctx, x, y, w, h, draw, owner) {
    const cv = ctx.canvas;
    const x0 = Math.floor(x / CELL) * CELL, y0 = Math.floor(y / CELL) * CELL;
    const cw = Math.ceil(w / CELL) + 1, chh = Math.ceil(h / CELL) + 1;
    // Fuera de cuadro (o sprite dentro de otro): dibujo directo
    if (!PA.enabled || ctx === sctx || x0 > cv.width || y0 > cv.height || x0 + cw * CELL < 0 || y0 + chh * CELL < 0) { draw(ctx); return; }
    const W = cw * CELL, H = chh * CELL;
    let own = owner && kept.get(owner);
    if (own && own.cw === cw && own.chh === chh && (frame + own.turn) & 1) { place(ctx, own.cv, own.halo, x, y, w, h, x0, y0, cw, chh); return; }
    if (!sc) {
      sc = document.createElement('canvas');
      sctx = sc.getContext('2d', { willReadFrequently: true });
      installText(sctx);
      thinInk(sctx);
      cellCv = document.createElement('canvas');
      cellCtx = cellCv.getContext('2d');
    }
    if (sc.width < W || sc.height < H) { sc.width = Math.max(sc.width, W); sc.height = Math.max(sc.height, H); }
    sctx.setTransform(1, 0, 0, 1, 0, 0);
    sctx.clearRect(0, 0, W, H);
    sctx.save();
    sctx.setTransform(1, 0, 0, 1, -x0, -y0);
    halo = '';
    try { draw(sctx); } finally { sctx.restore(); }
    const cells = toSprite(sctx.getImageData(0, 0, W, H).data, W, cw, chh);
    if (owner) {
      if (!own) {
        const cv = document.createElement('canvas');
        kept.set(owner, own = { cv, c: cv.getContext('2d'), turn: turn++ & 1 }); // se reparten: la mitad en cada cuadro
      }
      if (own.cw !== cw || own.chh !== chh) { own.cv.width = own.cw = cw; own.cv.height = own.chh = chh; }
      own.c.putImageData(cells, 0, 0);
      own.halo = halo;
    } else {
      if (cellCv.width < cw || cellCv.height < chh) { cellCv.width = Math.max(cellCv.width, cw); cellCv.height = Math.max(cellCv.height, chh); }
      cellCtx.putImageData(cells, 0, 0);
    }
    place(ctx, owner ? own.cv : cellCv, halo, x, y, w, h, x0, y0, cw, chh);
  }

  function place(ctx, cells, halo, x, y, w, h, x0, y0, cw, chh) {
    if (halo) {
      // Resplandor (shadowBlur del dibujo original): dos círculos translúcidos, mucho más barato
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = halo;
      for (const r of [24, 17]) {
        ctx.globalAlpha = 0.16 + 0.05 * Math.sin(performance.now() * 0.005);
        ctx.beginPath(); ctx.arc(x + w / 2, y + h / 2, r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(cells, 0, 0, cw, chh, x0, y0, cw * CELL, chh * CELL);
    ctx.restore();
  }

  // Dentro de un sprite, la tinta que bordea una forma rellena se afina: el contorno exterior
  // lo pone toSprite() y así las líneas internas no tapan caras y ropa. Las líneas sueltas
  // (antenas, patas, riendas) quedan como están.
  function thinInk(c) {
    const P = CanvasRenderingContext2D.prototype;
    let filled = false;
    // El desenfoque es carísimo en un lienzo de lectura: solo se anota su color
    Object.defineProperty(c, 'shadowBlur', { get: () => 0, set: (v) => { if (v > 0) halo = c.shadowColor; } });
    c.beginPath = function () { filled = false; P.beginPath.call(this); };
    c.fill = function (...a) { filled = true; P.fill.apply(this, a); };
    c.stroke = function (...a) {
      const lw = this.lineWidth, st = this.strokeStyle;
      if (filled && lw > 1 && lw < 2.6 && typeof st === 'string' && st[0] === '#' &&
        parseInt(st.slice(1, 3), 16) * 0.3 + parseInt(st.slice(3, 5), 16) * 0.59 + parseInt(st.slice(5, 7), 16) * 0.11 < 62) {
        this.lineWidth = 0.9; P.stroke.apply(this, a); this.lineWidth = lw;
      } else P.stroke.apply(this, a);
    };
  }

  let kind = new Uint8Array(0); // 0 vacío · 1 relleno · 2 tinta
  function toSprite(src, W, w, h) {
    const img = new ImageData(w, h), out = img.data, N = CELL * CELL;
    if (kind.length < w * h) kind = new Uint8Array(w * h);
    kind.fill(0, 0, w * h);
    const px32 = new Uint32Array(src.buffer, src.byteOffset, W * h * CELL);
    let y0 = h, y1 = -1, x0 = w, x1 = -1; // solo se repasa la parte con dibujo
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const at = y * CELL * W + x * CELL;
      if (!px32[at + W + 1] && !px32[at] && !px32[at + 2] && !px32[at + 2 * W] && !px32[at + 2 * W + 2]) continue;
      if (y < y0) y0 = y; if (y > y1) y1 = y; if (x < x0) x0 = x; if (x > x1) x1 = x;
      let al = 0, ink = 0, mn = 999, mx = -1;
      for (let j = 0; j < CELL; j++) for (let i = 0; i < CELL; i++) {
        const o = ((y * CELL + j) * W + x * CELL + i) * 4, a = src[o + 3];
        if (!a) continue;
        al += a;
        if (a < 120) continue;
        const l = src[o] * 0.299 + src[o + 1] * 0.587 + src[o + 2] * 0.114;
        if (l < 62) { ink++; continue; }
        if (l < mn) mn = l;
        if (l > mx) mx = l;
      }
      if (al < 9 * N) continue;
      const c = y * w + x, q = c * 4, solid = al >= 128 * N;
      const dark = ink >= 4, mid = mx - mn > 26 ? (mn + mx) / 2 : 999;
      let r = 0, g = 0, b = 0, n = 0, R = 0, Gg = 0, B = 0, m = 0;
      for (let j = 0; j < CELL; j++) for (let i = 0; i < CELL; i++) {
        const o = ((y * CELL + j) * W + x * CELL + i) * 4, a = src[o + 3];
        if (!a) continue;
        if (solid) {
          if (a < 120) continue;
          const l = src[o] * 0.299 + src[o + 1] * 0.587 + src[o + 2] * 0.114;
          if (dark !== (l < 62)) continue;
          if (!dark && l > mid) { R += src[o]; Gg += src[o + 1]; B += src[o + 2]; m++; continue; }
        }
        r += src[o]; g += src[o + 1]; b += src[o + 2]; n++;
      }
      if (m > n) { r = R; g = Gg; b = B; n = m; }
      if (!n) continue;
      // Las figuras van un punto más claras que el escenario: se leen también sobre fondos oscuros
      const gain = dark ? 1 : 1.1;
      out[q] = (r / n) * gain + (dark ? 0 : 8); out[q + 1] = (g / n) * gain + (dark ? 0 : 6); out[q + 2] = (b / n) * gain + (dark ? 0 : 6);
      // Brillos y sombras translúcidos: en tres pasos, como en un sprite
      out[q + 3] = solid ? 255 : Math.min(200, Math.ceil(al / N / 42) * 42);
      if (solid) kind[c] = dark ? 2 : 1;
    }
    const K = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : kind[y * w + x]);
    // Borde de la figura: vacío, o tinta que toca el vacío
    const edge = (x, y) => { const k = K(x, y); return !k || (k === 2 && (!K(x - 1, y) || !K(x + 1, y) || !K(x, y - 1) || !K(x, y + 1))); };
    for (let y = Math.max(0, y0 - 1); y <= Math.min(h - 1, y1 + 1); y++) for (let x = Math.max(0, x0 - 1); x <= Math.min(w - 1, x1 + 1); x++) {
      const c = y * w + x, q = c * 4, k = kind[c];
      if (k === 1) {
        if (edge(x, y + 1)) { out[q] *= 0.76; out[q + 1] *= 0.7; out[q + 2] *= 0.78; }
        else if (edge(x, y - 1)) { out[q] += (255 - out[q]) * 0.26; out[q + 1] += (240 - out[q + 1]) * 0.24; out[q + 2] += (200 - out[q + 2]) * 0.16; }
      } else if (k === 2 || K(x - 1, y) === 1 || K(x + 1, y) === 1 || K(x, y - 1) === 1 || K(x, y + 1) === 1) {
        out[q] = INK[0]; out[q + 1] = INK[1]; out[q + 2] = INK[2]; out[q + 3] = 255;
      }
    }
    return img;
  }

  // Terreno: el lienzo pintado de una plataforma pasa a celdas (1 píxel = 1 celda) con contorno
  // de tinta, filo de luz arriba, borde oscuro abajo y su sombra caída sobre el paisaje.
  // Se hace una sola vez por plataforma (terrain-art.js guarda el resultado).
  function terrain(cv) {
    const w = Math.floor(cv.width / CELL), h = Math.floor(cv.height / CELL), W = cv.width;
    const src = cv.getContext('2d').getImageData(0, 0, W, cv.height).data;
    const img = new ImageData(w, h), out = img.data, full = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let n = 0, mn = 999, mx = -1;
      const px = [];
      for (let j = 0; j < CELL; j++) for (let i = 0; i < CELL; i++) {
        const o = ((y * CELL + j) * W + x * CELL + i) * 4;
        if (src[o + 3] < 120) continue;
        const l = src[o] * 0.299 + src[o + 1] * 0.587 + src[o + 2] * 0.114;
        px.push(o, l); n++;
        if (l < mn) mn = l;
        if (l > mx) mx = l;
      }
      if (n < 5) continue;
      // Dos tonos en la celda: gana la mayoría, nunca la mezcla
      const mid = mx - mn > 25 ? (mn + mx) / 2 : 999, s = [0, 0, 0, 0], t = [0, 0, 0, 0];
      for (let k = 0; k < px.length; k += 2) { const q = px[k + 1] <= mid ? s : t, o = px[k]; q[0] += src[o]; q[1] += src[o + 1]; q[2] += src[o + 2]; q[3]++; }
      const c = s[3] >= t[3] ? s : t, q = (y * w + x) * 4;
      out[q] = c[0] / c[3]; out[q + 1] = c[1] / c[3]; out[q + 2] = c[2] / c[3]; out[q + 3] = 255;
      full[y * w + x] = 1;
    }
    const F = (x, y) => x >= 0 && y >= 0 && x < w && y < h && full[y * w + x];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const q = (y * w + x) * 4;
      if (F(x, y)) {
        if (!F(x, y - 1)) { out[q] += (255 - out[q]) * 0.34; out[q + 1] += (244 - out[q + 1]) * 0.34; out[q + 2] += (170 - out[q + 2]) * 0.2; }
        else if (!F(x, y + 1)) { out[q] *= 0.6; out[q + 1] *= 0.55; out[q + 2] *= 0.66; }
      } else if (F(x - 1, y) || F(x + 1, y) || F(x, y - 1) || F(x, y + 1)) {
        out[q] = INK[0]; out[q + 1] = INK[1]; out[q + 2] = INK[2]; out[q + 3] = 255;
      } else if (F(x - 1, y - 3) || F(x - 1, y - 4)) {
        out[q] = 20; out[q + 1] = 20; out[q + 2] = 80; out[q + 3] = 128; // violeta: con marrón salía verdosa o celeste según el fondo
      }
    }
    const small = document.createElement('canvas');
    small.width = w; small.height = h;
    small.getContext('2d').putImageData(img, 0, 0);
    return small;
  }

  // Sello de píxeles exactos (caras): `rows` son filas de letras y `colors` su color; '.' = nada.
  // Se centra en (x, y) del sistema de coordenadas actual y no se deforma con él.
  function stamp(ctx, x, y, rows, colors) {
    const T = ctx.getTransform(), w = rows[0].length;
    const X = Math.round((T.a * x + T.c * y + T.e) / CELL - w / 2) * CELL;
    const Y = Math.round((T.b * x + T.d * y + T.f) / CELL - rows.length / 2) * CELL;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    rows.forEach((row, j) => { for (let i = 0; i < w; i++) if (row[i] !== '.') { ctx.fillStyle = colors[row[i]]; ctx.fillRect(X + i * CELL, Y + j * CELL, CELL, CELL); } });
    ctx.restore();
  }

  // Ojos de bichos y vecinos. Devuelve false si el estilo no es pixel art (se dibujan en vector).
  // f = hacia dónde mira (la pupila va de ese lado, también si el dibujo está espejado)
  const EYES = { K: '#2b1712', W: '#fffaf0' };
  const LOOKS = { side: ['WK', 'WK'], pair: ['W.W', 'K.K'], dot: ['K', 'K'], shut: ['K'], wide: ['W', 'K'] };
  function eyes(ctx, x, y, look, f = 1) {
    if (!PA.enabled) return false;
    let rows = LOOKS[look];
    if (look === 'side' && f * ctx.getTransform().a < 0) rows = ['KW', 'KW'];
    stamp(ctx, x, y, rows, EYES);
    return true;
  }

  // ------------------------------------------------------------------ letra de píxeles
  // Mayúsculas de 7 filas, minúsculas de 5 (empiezan en la fila 2), colas en las filas 7-8
  const G = {
    A: '.XX.|X..X|X..X|XXXX|X..X|X..X|X..X', B: 'XXX.|X..X|X..X|XXX.|X..X|X..X|XXX.', C: '.XX.|X..X|X...|X...|X...|X..X|.XX.',
    D: 'XXX.|X..X|X..X|X..X|X..X|X..X|XXX.', E: 'XXXX|X...|X...|XXX.|X...|X...|XXXX', F: 'XXXX|X...|X...|XXX.|X...|X...|X...',
    G: '.XX.|X..X|X...|X.XX|X..X|X..X|.XXX', H: 'X..X|X..X|X..X|XXXX|X..X|X..X|X..X', I: 'XXX|.X.|.X.|.X.|.X.|.X.|XXX',
    J: '..XX|...X|...X|...X|X..X|X..X|.XX.', K: 'X..X|X..X|X.X.|XX..|X.X.|X..X|X..X', L: 'X...|X...|X...|X...|X...|X...|XXXX',
    M: 'X...X|XX.XX|X.X.X|X.X.X|X...X|X...X|X...X', N: 'X...X|XX..X|X.X.X|X..XX|X...X|X...X|X...X', O: '.XX.|X..X|X..X|X..X|X..X|X..X|.XX.',
    P: 'XXX.|X..X|X..X|XXX.|X...|X...|X...', Q: '.XX.|X..X|X..X|X..X|X..X|X.X.|.X.X', R: 'XXX.|X..X|X..X|XXX.|X.X.|X..X|X..X',
    S: '.XXX|X...|X...|.XX.|...X|...X|XXX.', T: 'XXXXX|..X..|..X..|..X..|..X..|..X..|..X..', U: 'X..X|X..X|X..X|X..X|X..X|X..X|.XX.',
    V: 'X...X|X...X|X...X|X...X|.X.X.|.X.X.|..X..', W: 'X...X|X...X|X...X|X.X.X|X.X.X|XX.XX|X...X', X: 'X...X|X...X|.X.X.|..X..|.X.X.|X...X|X...X',
    Y: 'X...X|X...X|.X.X.|..X..|..X..|..X..|..X..', Z: 'XXXX|...X|..X.|.X..|X...|X...|XXXX',
    a: '||.XX.|...X|.XXX|X..X|.XXX', b: 'X...|X...|XXX.|X..X|X..X|X..X|XXX.', c: '||.XX|X..|X..|X..|.XX', d: '...X|...X|.XXX|X..X|X..X|X..X|.XXX',
    e: '||.XX.|X..X|XXXX|X...|.XXX', f: '.XX|X..|XXX|X..|X..|X..|X..', g: '||.XXX|X..X|X..X|X..X|.XXX|...X|.XX.', h: 'X...|X...|XXX.|X..X|X..X|X..X|X..X',
    i: 'X||X|X|X|X|X', j: '.X||.X|.X|.X|.X|.X|.X|X.', k: 'X...|X...|X..X|X.X.|XX..|X.X.|X..X', l: 'X.|X.|X.|X.|X.|X.|.X',
    m: '||XXXX.|X.X.X|X.X.X|X.X.X|X.X.X', n: '||XXX.|X..X|X..X|X..X|X..X', o: '||.XX.|X..X|X..X|X..X|.XX.', p: '||XXX.|X..X|X..X|X..X|XXX.|X...|X...',
    q: '||.XXX|X..X|X..X|X..X|.XXX|...X|...X', r: '||X.X|XX.|X..|X..|X..', s: '||.XXX|X...|.XX.|...X|XXX.', t: '.X.|.X.|XXX|.X.|.X.|.X.|..X',
    u: '||X..X|X..X|X..X|X..X|.XXX', v: '||X...X|X...X|.X.X.|.X.X.|..X..', w: '||X...X|X.X.X|X.X.X|X.X.X|.X.X.', x: '||X..X|X..X|.XX.|X..X|X..X',
    y: '||X..X|X..X|X..X|X..X|.XXX|...X|.XX.', z: '||XXXX|..X.|.X..|X...|XXXX',
    0: '.XX.|X..X|X..X|X..X|X..X|X..X|.XX.', 1: '.X.|XX.|.X.|.X.|.X.|.X.|XXX', 2: '.XX.|X..X|...X|..X.|.X..|X...|XXXX', 3: 'XXX.|...X|...X|.XX.|...X|...X|XXX.',
    4: 'X..X|X..X|X..X|XXXX|...X|...X|...X', 5: 'XXXX|X...|X...|XXX.|...X|...X|XXX.', 6: '.XX.|X...|X...|XXX.|X..X|X..X|.XX.', 7: 'XXXX|...X|...X|..X.|.X..|.X..|.X..',
    8: '.XX.|X..X|X..X|.XX.|X..X|X..X|.XX.', 9: '.XX.|X..X|X..X|.XXX|...X|...X|.XX.',
    '!': 'XX|XX|XX|XX|XX||XX', '?': '.XX.|X..X|...X|..X.|.X..||.X..', '¡': 'X||X|X|X|X|X', '¿': '.X..||.X..|X...|X...|X..X|.XX.',
    '.': '||||||X', ',': '||||||.X|X.', ':': '||X||||X', ';': '||.X||||.X|X.', '-': '|||XXX', '_': '||||||XXXX', '+': '||.X.|XXX|.X.', '·': '|||X', "'": 'X|X',
    '"': 'X.X|X.X', '/': '..X|..X|.X.|.X.|.X.|X..|X..', '(': '.X|X.|X.|X.|X.|X.|.X', ')': 'X.|.X|.X|.X|.X|.X|X.', '[': 'XX|X.|X.|X.|X.|X.|XX', ']': 'XX|.X|.X|.X|.X|.X|XX',
    '#': '.X.X.|.X.X.|XXXXX|.X.X.|XXXXX|.X.X.|.X.X.', '=': '||XXX||XXX', '↑': '..X..|.XXX.|X.X.X|..X..|..X..|..X..|..X..', '↓': '..X..|..X..|..X..|..X..|X.X.X|.XXX.|..X..',
    '←': '|..X...|.X....|XXXXXX|.X....|..X...', '→': '|...X..|....X.|XXXXXX|....X.|...X..'
  };
  // Letra chica (3×5) para carteles angostos escritos en mayúsculas
  const S = {
    A: '.X.|X.X|XXX|X.X|X.X', B: 'XX.|X.X|XX.|X.X|XX.', C: '.XX|X..|X..|X..|.XX', D: 'XX.|X.X|X.X|X.X|XX.', E: 'XXX|X..|XX.|X..|XXX', F: 'XXX|X..|XX.|X..|X..',
    G: '.XX|X..|X.X|X.X|.XX', H: 'X.X|X.X|XXX|X.X|X.X', I: 'X|X|X|X|X', J: '..X|..X|..X|X.X|.X.', K: 'X.X|X.X|XX.|X.X|X.X', L: 'X..|X..|X..|X..|XXX', M: 'X...X|XX.XX|X.X.X|X...X|X...X',
    N: 'X..X|XX.X|X.XX|X..X|X..X', O: 'XXX|X.X|X.X|X.X|XXX', P: 'XXX|X.X|XXX|X..|X..', Q: 'XXX|X.X|X.X|XXX|..X', R: 'XX.|X.X|XX.|X.X|X.X', S: '.XX|X..|.X.|..X|XX.', T: 'XXX|.X.|.X.|.X.|.X.',
    U: 'X.X|X.X|X.X|X.X|XXX', V: 'X.X|X.X|X.X|X.X|.X.', W: 'X...X|X...X|X.X.X|XX.XX|X...X', X: 'X.X|X.X|.X.|X.X|X.X', Y: 'X.X|X.X|.X.|.X.|.X.', Z: 'XXX|..X|.X.|X..|XXX', Ñ: null
  };
  const ACC = { '\u0301': [[2, 0], [1, 1]], '\u0300': [[1, 0], [2, 1]], '\u0308': [[0, 1], [2, 1]], '\u0303': [[1, 0], [3, 0], [0, 1], [2, 1]] };

  const glyphs = new Map();
  function glyph(ch, small) {
    const k = (small ? 's' : 'n') + ch;
    if (glyphs.has(k)) return glyphs.get(k);
    const parts = ch.normalize('NFD');
    const def = (small ? S : G)[parts[0]];
    let out = null;
    if (def && (parts.length === 1 || (parts.length === 2 && ACC[parts[1]]))) {
      const px = [], rows = def.split('|');
      let w = 0;
      const lower = !small && parts[0] !== parts[0].toUpperCase();
      rows.forEach((row, y) => { for (let x = 0; x < row.length; x++) if (row[x] === 'X' && !(parts.length > 1 && parts[0] === 'i' && y === 0)) px.push([x, y]); w = Math.max(w, row.length); });
      if (parts.length > 1) for (const [ax, ay] of ACC[parts[1]]) px.push([ax - (w < 3 ? 1 : 0), ay - (lower ? 1 : 3)]);
      out = { px, w };
    }
    glyphs.set(k, out);
    return out;
  }

  // Medidas y píxeles de un texto; null si tiene algún carácter que la letra no dibuja
  function layout(ctx, text) {
    const m = /(\d+(?:\.\d+)?)px/.exec(ctx.font);
    const size = m ? parseFloat(m[1]) : 12;
    text = String(text);
    const small = size <= 12 && text.length > 3 && /^[A-Z]+$/.test(text);
    const scale = CELL * Math.max(1, Math.round((size * 0.74) / 14));
    const list = [];
    let x = 0;
    for (const ch of text.normalize('NFC')) {
      if (ch === ' ') { x += 3; continue; }
      const g = glyph(ch, small);
      if (!g) return null;
      list.push([g, x]);
      x += g.w + 1;
    }
    return { list, width: Math.max(0, x - 1) * scale, scale, h: small ? 5 : 7 };
  }

  function drawText(ctx, text, x, y, outline) {
    const L = layout(ctx, text);
    if (!L) return false;
    const T = ctx.getTransform();
    let px = T.a * x + T.c * y + T.e, py = T.b * x + T.d * y + T.f;
    if (ctx.textAlign === 'center') px -= L.width / 2;
    else if (ctx.textAlign === 'right' || ctx.textAlign === 'end') px -= L.width;
    if (ctx.textBaseline === 'middle') py -= (L.h * L.scale) / 2;
    else if (ctx.textBaseline !== 'top' && ctx.textBaseline !== 'hanging') py -= L.h * L.scale;
    px = Math.round(px / CELL) * CELL; py = Math.round(py / CELL) * CELL;
    const s = L.scale;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (outline) ctx.fillStyle = ctx.strokeStyle;
    ctx.beginPath();
    for (const [g, gx] of L.list) for (const [ax, ay] of g.px) {
      const rx = px + (gx + ax) * s, ry = py + ay * s;
      if (outline) ctx.rect(rx - CELL, ry - CELL, s + CELL * 2, s + CELL * 2);
      else ctx.rect(rx, ry, s, s);
    }
    ctx.fill();
    ctx.restore();
    return true;
  }

  // Solo el contexto del canvas del juego (los demás lienzos conservan su letra)
  function installText(ctx) {
    const P = CanvasRenderingContext2D.prototype;
    ctx.fillText = function (t, x, y, ...r) { if (!PA.enabled || !drawText(this, t, x, y, false)) P.fillText.call(this, t, x, y, ...r); };
    ctx.strokeText = function (t, x, y, ...r) { if (!PA.enabled || !drawText(this, t, x, y, true)) P.strokeText.call(this, t, x, y, ...r); };
    ctx.measureText = function (t) {
      const L = PA.enabled ? layout(this, t) : null;
      return L ? { width: L.width } : P.measureText.call(this, t);
    };
  }

  // ------------------------------------------------------------------ encendido / apagado
  const PA = window.PixelArt = {
    CELL,
    PALETTE,
    enabled: true,
    snap: (v) => (PA.enabled ? Math.round(v / CELL) * CELL : v),
    pixelate,
    sprite,
    stamp,
    terrain,
    eyes,
    tone,
    toneGap,
    source,
    resized() { fitted = false; }, // la ventana cambió de tamaño (js/fullscreen.js)
    useFont: installText, // letra de píxeles para otro lienzo (el mapa)
    setEnabled(on) {
      PA.enabled = !!on;
      try { window.localStorage.setItem(KEY, on ? 'pixel' : 'clasico'); } catch (e) { /* sin almacenamiento */ }
      apply();
    },
    _setPalette(p) { buildLut(p); sources.clear(); uploadLut(); },
    _present: present,
    _lab: (r, g, b) => grade(oklab(r, g, b))
  };
  try { PA.enabled = window.localStorage.getItem(KEY) !== 'clasico'; } catch (e) { /* */ }

  function apply() {
    fitted = false;
    document.documentElement.classList.toggle('pixel-art', PA.enabled);
    if (view) view.style.display = PA.enabled ? '' : 'none';
    for (const b of document.querySelectorAll('[data-art-style]')) b.textContent = PA.enabled ? 'ESTILO: PIXEL ART' : 'ESTILO: DIBUJO';
  }
  apply();

  window.GameHooks = window.GameHooks || {};
  (window.GameHooks.onInit = window.GameHooks.onInit || []).push((g) => {
    game = g;
    try {
      buildLut(PALETTE);
      view = document.createElement('canvas');
      view.id = 'pixelCanvas';
      view.setAttribute('aria-hidden', 'true');
      g.canvas.insertAdjacentElement('afterend', view);
      let ok = false;
      try { ok = initGL(); } catch (e) { console.warn('[PixelArt] sin WebGL:', e); gl = null; }
      if (!ok) {
        // Un canvas que ya pidió WebGL no puede dar 2D: se cambia por uno nuevo
        const v2 = view.cloneNode(false);
        view.replaceWith(v2); view = v2; gl = null;
        view2d = view.getContext('2d');
      } else {
        // Si la placa de video se reinicia, se ve el dibujo original hasta recuperarla
        view.addEventListener('webglcontextlost', (e) => { e.preventDefault(); view.style.display = 'none'; });
        view.addEventListener('webglcontextrestored', () => { try { initGL(); apply(); } catch (e) { console.warn('[PixelArt]', e); } });
      }
      installText(g.ctx);
      let odd = false;
      window.GameHooks.onAfterRender.push(() => {
        if (!PA.enabled) return;
        frame++;
        // Sin WebGL la conversión es lenta (~15 ms): un cuadro de cada dos
        if (!gl && (odd = !odd)) return;
        present(false);
      });
      for (const id of ['btn-art-style', 'btn-pause-style']) {
        const btn = document.getElementById(id);
        if (btn) btn.addEventListener('click', () => PA.setEnabled(!PA.enabled));
      }
      apply();
    } catch (e) {
      PA.enabled = false;
      apply();
      console.error('[PixelArt] no se pudo iniciar:', e);
    }
  });
})();
