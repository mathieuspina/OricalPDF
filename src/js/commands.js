// Registre des commandes du ruban : identifiant (data-cmd) → fonction(bouton). Rempli par app.js (commandes du cœur) et par les extensions
// (src/js/ext-api.js) ; lu par le clic du ruban (app.js) et par les favoris (même data-cmd). État propre à une commande (actif / grisé) :
// states[id](doc) → { active, disabled } | null, lu par refreshRibbon AVANT les cas du cœur (une commande sans état est grisée sans document).
export const commands = {};
const states = {};

export const has = (id) => Object.prototype.hasOwnProperty.call(commands, id);

export function register(id, fn, state) {
  commands[id] = fn;
  if (state) states[id] = state; else delete states[id];
}

export function unregister(id) { delete commands[id]; delete states[id]; }

// État d'une commande pour le ruban ; une erreur de la fonction d'état grise le bouton (jamais d'exception dans refreshRibbon)
export function stateOf(id, doc) {
  const s = states[id];
  if (!s) return null;
  try { return s(doc) || null; } catch (e) { console.warn(`Commande ${id} : état illisible :`, e && e.message); return { disabled: true }; }
}
