// Zoom Ctrl+molette ancré sur le curseur : le point de la page sous la souris reste sous la souris (fenêtre hors écran, molette réelle CDP).
// Usage : node test/test-zoom-ui.js
const path = require('path');
const os = require('os');
const { launchApp, sleep } = require('./lib/app.js');
const { makeAll } = require('./lib/make-pdfs.js');

const failures = [];
let passed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log('  ok   ', name); }
  else { failures.push(name); console.log('  ECHEC', name, detail !== undefined ? '→ ' + JSON.stringify(detail) : ''); }
}

(async () => {
  const f = await makeAll(path.join(os.tmpdir(), 'oricalpdf-ui-pdfs'));
  const c = await launchApp({ files: [f.a] });
  const J = async (e) => JSON.parse(await c.ev(e));
  try {
    await c.waitFor(`document.querySelectorAll('.docview.active canvas').length>0`);
    await sleep(800);
    const zoom = (z) => c.ev(`Promise.all([import('./js/ui.js'),import('./js/viewer.js')]).then(([u,V])=>V.setZoom(u.store.active,${z}))`);
    // Point de la page (unités de page à l'échelle 1, repère de la page affichée) sous l'écran (x, y), et page concernée.
    const under = (x, y) => J(`import('./js/ui.js').then(m=>{const d=m.store.active;const z=d.view.zoom;const recs=d.runtime.pages.filter(r=>r.div.getBoundingClientRect().width>0);
      const r=recs.find(r=>{const b=r.div.getBoundingClientRect();return ${x}>=b.left&&${x}<=b.right&&${y}>=b.top&&${y}<=b.bottom;});
      if(!r)return JSON.stringify(null);const b=r.div.getBoundingClientRect();return JSON.stringify({i:r.index,u:(${x}-b.left)/b.width,v:(${y}-b.top)/b.height,w:b.width,z});})`);
    const zoomOf = () => J(`import('./js/ui.js').then(m=>JSON.stringify(m.store.active.view.zoom))`);
    const [vx, vy, vw, vh] = await c.rect('.docview.active .viewer');

    const same = (a, b, label) => {
      const tol = 1.5 / Math.max(a.w, b.w); // 1,5 px à l'écran
      check(`${label} : même page sous le curseur`, a && b && a.i === b.i, [a, b]);
      check(`${label} : même point de la page sous le curseur (±1,5 px)`, a && b && Math.abs(a.u - b.u) <= tol && Math.abs(a.v - b.v) <= tol, [a, b]);
    };

    console.log('1. Mode continu');
    await zoom(1); await sleep(400);
    for (const [label, x, y, dy, n] of [
      ['zoom avant, quart haut-gauche de la fenêtre', vx + vw * 0.3, vy + vh * 0.3, -100, 3],
      ['zoom avant, près du bord droit', vx + vw * 0.8, vy + vh * 0.6, -100, 2],
      ['zoom arrière', vx + vw * 0.4, vy + vh * 0.7, 100, 2],
    ]) {
      const a = await under(x, y);
      const z0 = await zoomOf();
      for (let i = 0; i < n; i++) { await c.wheel(x, y, dy, 2); await sleep(120); }
      await sleep(300);
      const b = await under(x, y);
      const z1 = await zoomOf();
      check(`${label} : le zoom a changé de ${n} cran(s) de 10 %`, Math.abs(z1 / z0 - Math.pow(dy < 0 ? 1.1 : 1 / 1.1, n)) < 1e-3, [z0, z1]);
      same(a, b, label);
    }

    console.log('2. Coin d\'une page');
    await zoom(2); await sleep(400);
    const corner = await J(`import('./js/ui.js').then(m=>{const r=m.store.active.runtime.pages.find(r=>{const b=r.div.getBoundingClientRect();return b.width>0&&b.top>${vy}+20&&b.top<${vy + vh}-200;})||m.store.active.runtime.pages[0];const b=r.div.getBoundingClientRect();return JSON.stringify([Math.max(b.left,${vx})+6,Math.max(b.top,${vy})+6]);})`);
    {
      const a = await under(corner[0], corner[1]);
      for (let i = 0; i < 3; i++) { await c.wheel(corner[0], corner[1], -100, 2); await sleep(120); }
      await sleep(300);
      same(a, await under(corner[0], corner[1]), 'coin de page, zoom avant');
    }

    console.log('3. Page par page');
    await c.click('#rtab-view'); await sleep(150);
    await c.click('#rpanel-view [data-cmd=mode-single]'); await sleep(500);
    await zoom(1.2); await sleep(400);
    {
      const x = vx + vw * 0.55, y = vy + vh * 0.45;
      const a = await under(x, y);
      for (let i = 0; i < 2; i++) { await c.wheel(x, y, -100, 2); await sleep(120); }
      await sleep(300);
      same(a, await under(x, y), 'page par page');
    }
    await c.click('#rpanel-view [data-cmd=mode-continuous]'); await sleep(400);

    console.log('4. Boutons inchangés');
    await c.click('#rpanel-view [data-cmd=fit-width]'); await sleep(400);
    const fit = await J(`import('./js/ui.js').then(m=>{const d=m.store.active;const b=d.runtime.pages[0].div.getBoundingClientRect();return JSON.stringify({fit:d.view.fit,w:b.width,cw:d.runtime.viewer.clientWidth});})`);
    check('« Largeur » : ajusté à la largeur de la fenêtre', fit.fit === 'width' && fit.w > fit.cw * 0.85 && fit.w <= fit.cw, fit);
    const z0 = await zoomOf();
    await c.click('#rpanel-view [data-cmd=zoom-in]'); await sleep(300);
    check('« Zoom avant » du ruban : agrandit', (await zoomOf()) > z0);
    const zmax = await J(`Promise.all([import('./js/ui.js'),import('./js/viewer.js')]).then(([u,V])=>{V.setZoom(u.store.active,99);return JSON.stringify([u.store.active.view.zoom,V.MAX_SCALE]);})`);
    check('borne maximale respectée', zmax[0] === zmax[1], zmax);
  } catch (e) {
    failures.push('exception : ' + e.message);
    console.log('EXCEPTION', e);
  } finally {
    await c.close();
  }
  console.log(`\n${passed} vérifications réussies, ${failures.length} échec(s).`);
  if (failures.length) { console.log('Échecs :', failures.join(' | ')); process.exit(1); }
})();
