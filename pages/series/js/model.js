/**
 * Fachada de compatibilidad para tests en Node (`require('../pages/series/js/model.js')`).
 * En el navegador, pages/series/index.html carga directamente model-core.js,
 * model-stats.js y model-compare.js en orden secuencial.
 */
(function () {
  if (typeof module !== 'undefined' && module.exports) {
    const core = require('./model-core.js');
    const stats = require('./model-stats.js');
    const compare = require('./model-compare.js');
    module.exports = Object.assign({}, core, stats, compare);
  }
})();
