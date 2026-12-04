// Import this entry instead of the raw JSON: the complete library is assembled
// from small literals to avoid Hermes dropping a verse in very large arrays.
const { unpackOfflineBible } = require('../../config/offline-pack.cjs');

module.exports = unpackOfflineBible(require('./offline.json'));
