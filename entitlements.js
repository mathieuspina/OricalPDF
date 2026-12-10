// Droits d'usage des extensions (processus principal). Le module de licence n'existe pas encore : has(null) = true (extension gratuite),
// tout autre droit = false. Tests : ORICALPDF_TEST_ENTITLEMENTS (« ia.local,metier.exemple »), pris en compte SEULEMENT en mode test
// (témoin .oricalpdf-test dans ORICALPDF_USER_DATA, même règle que update-main.js).
const fs = require('fs');
const path = require('path');

const testMode = (env) => !!env.ORICALPDF_USER_DATA && fs.existsSync(path.join(env.ORICALPDF_USER_DATA, '.oricalpdf-test'));

function has(id, env = process.env) {
  if (id === null || id === undefined) return true;
  if (typeof id !== 'string') return false;
  if (testMode(env) && typeof env.ORICALPDF_TEST_ENTITLEMENTS === 'string') return env.ORICALPDF_TEST_ENTITLEMENTS.split(',').map((s) => s.trim()).includes(id);
  return false;
}

module.exports = { has, testMode };
