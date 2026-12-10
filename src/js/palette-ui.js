// Palette personnelle : 5 couleurs proposées sous chaque choix de couleur (après Noir et Blanc), réglées dans Réglages > Palette des annotations
// (#opt-pal-0..4, #opt-palette-reset) ou par clic droit sur une pastille du panneau Propriétés (« Remplacer par la couleur actuelle »).
// Réglage `palette` (settings.json) : relu au démarrage, valeur illisible = couleurs de départ (Palette.normalize). Tout changement
// émet 'palette' sur le bus : le panneau Propriétés se redessine aussitôt.
import { $, bus } from './ui.js';
import * as Settings from './settings.js';

const { Palette } = window;

export const colors = () => Palette.normalize(Settings.get('palette'));
function save(list) { Settings.set('palette', Palette.normalize(list)); syncSettings(); bus.emit('palette', colors()); }
export const setSlot = (i, color) => save(Palette.replace(colors(), i, color));
export const reset = () => save(Palette.defaults());

export function syncSettings() {
  const p = colors();
  for (let i = 0; i < Palette.SIZE; i++) { const el = $(`opt-pal-${i}`); if (el) el.value = Palette.toHex(p[i]); }
  const r = $('opt-palette-reset');
  if (r) r.disabled = Palette.isDefault(p);
}

// ------------------------------------------------------------------ menu contextuel d'une pastille personnelle (#palmenu)
let menuFor = null;
export function closeMenu(restoreFocus) {
  const m = $('palmenu');
  if (m.hidden) return;
  m.hidden = true;
  const f = menuFor;
  menuFor = null;
  if (restoreFocus && f && f.el.isConnected) f.el.focus();
}
// el : pastille ; slot : case 0..4 ; current() : couleur actuelle du champ ([r, g, b] ou null si « Aucun »).
export function openMenu(el, slot, current, x, y, keyboard) {
  const m = $('palmenu');
  menuFor = { el, slot };
  m.replaceChildren();
  const cur = current();
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'recent-item'; b.setAttribute('role', 'menuitem');
  b.dataset.pal = 'replace';
  b.textContent = 'Remplacer par la couleur actuelle';
  if (cur) b.title = `La case ${slot + 1} de la palette prend la couleur ${Palette.toHex(cur)} (modifiable aussi dans Réglages > Palette des annotations).`;
  else { b.disabled = true; b.setAttribute('aria-disabled', 'true'); b.title = 'Aucune couleur actuelle (« Aucun » est coché).'; }
  b.addEventListener('click', () => { closeMenu(true); setSlot(slot, cur); });
  m.append(b);
  m.hidden = false;
  const r = m.getBoundingClientRect();
  m.style.left = Math.max(8, Math.min(x, window.innerWidth - r.width - 8)) + 'px';
  m.style.top = Math.max(8, Math.min(y, window.innerHeight - r.height - 8)) + 'px';
  if (keyboard && !b.disabled) b.focus();
}

export function initPalette() {
  syncSettings();
  for (let i = 0; i < Palette.SIZE; i++) {
    $(`opt-pal-${i}`).addEventListener('change', (e) => { const c = Palette.fromHex(e.target.value); if (c) setSlot(i, c); });
  }
  $('opt-palette-reset').addEventListener('click', () => reset());
  $('btn-settings').addEventListener('click', () => syncSettings());
  document.addEventListener('keydown', (e) => {
    if ($('palmenu').hidden) return;
    if (e.key === 'Escape' || e.key === 'Tab') { closeMenu(true); if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); } return; }
    if ((e.key === 'Enter' || e.key === ' ') && document.activeElement && document.activeElement.closest('#palmenu') && !document.activeElement.disabled) {
      e.preventDefault(); e.stopPropagation(); document.activeElement.click();
    }
  }, true);
  document.addEventListener('mousedown', (e) => { if (!$('palmenu').hidden && !e.target.closest('#palmenu')) closeMenu(false); });
  window.addEventListener('blur', () => closeMenu(false));
  window.addEventListener('resize', () => closeMenu(false));
}
