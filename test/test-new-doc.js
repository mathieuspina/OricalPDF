// Nouveau PDF vierge (src/new-doc.js) : formats, réglage newDoc, nom « Sans titre N », PDF construit relu par pdf.js.
// Usage : node test/test-new-doc.js
const PDFLib = require('@cantoo/pdf-lib');
const NewDoc = require('../src/new-doc.js');

const failures = [];
let passed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log('  ok   ', name); }
  else { failures.push(name); console.log('  ECHEC', name, detail !== undefined ? '→ ' + JSON.stringify(detail).slice(0, 400) : ''); }
}
const J = JSON.stringify;
const near = (a, b, tol = 0.01) => Math.abs(a - b) <= tol;
// Dimensions de référence en points (ISO 216 : mm × 72 / 25,4 ; Lettre US : 612 × 792).
const REF = { A4: [595.28, 841.89], A3: [841.89, 1190.55], A2: [1190.55, 1683.78], A1: [1683.78, 2383.94], A0: [2383.94, 3370.39], Letter: [612, 792] };

(async () => {
  console.log('1. Formats et orientation');
  check('6 formats dans l\'ordre A4, A3, A2, A1, A0, Lettre', J(NewDoc.FORMATS.map((f) => f.id)) === J(['A4', 'A3', 'A2', 'A1', 'A0', 'Letter']));
  for (const [id, [w, h]] of Object.entries(REF)) {
    const p = NewDoc.pageSize(id, 'portrait');
    const l = NewDoc.pageSize(id, 'landscape');
    check(`${id} : portrait ${w} × ${h} pt, paysage inversé`, near(p.w, w) && near(p.h, h) && near(l.w, h) && near(l.h, w), { p, l });
  }
  check('format inconnu → null', NewDoc.pageSize('B5', 'portrait') === null);
  check('orientation inconnue → portrait', J(NewDoc.pageSize('A4', 'oblique')) === J(NewDoc.pageSize('A4', 'portrait')));

  console.log('2. Réglage newDoc (dernier choix)');
  check('valeur de départ : A4, portrait, 1 page', J(NewDoc.normalize(undefined)) === J({ format: 'A4', orient: 'portrait', count: 1 }));
  for (const [name, v] of [['null', null], ['nombre', 3], ['texte illisible', '{oups'], ['tableau', [1, 2]]]) {
    check(`valeur ${name} → valeur de départ`, J(NewDoc.normalize(v)) === J(NewDoc.DEFAULTS), NewDoc.normalize(v));
  }
  check('valeur valide gardée', J(NewDoc.normalize({ format: 'A0', orient: 'landscape', count: 100 })) === J({ format: 'A0', orient: 'landscape', count: 100 }));
  check('texte JSON accepté', J(NewDoc.normalize('{"format":"Letter","orient":"landscape","count":"7"}')) === J({ format: 'Letter', orient: 'landscape', count: 7 }));
  check('champ illisible → valeur de départ de CE champ seulement', J(NewDoc.normalize({ format: 'B5', orient: 'landscape', count: 0 })) === J({ format: 'A4', orient: 'landscape', count: 1 })
    && NewDoc.normalize({ format: 'A3', count: 101 }).count === 1 && NewDoc.normalize({ format: 'A3', count: 2.5 }).count === 1 && NewDoc.normalize({ format: 'A3' }).format === 'A3');
  check('countError : 1 et 100 valides ; 0, 101, 2,5, NaN refusés', NewDoc.countError(1) === '' && NewDoc.countError(100) === ''
    && [0, 101, 2.5, NaN].every((n) => NewDoc.countError(n).includes('entre 1 et 100')));

  console.log('3. Nom de l\'onglet');
  check('aucun onglet → « Sans titre 1 »', NewDoc.untitledName([]) === 'Sans titre 1' && NewDoc.untitledName() === 'Sans titre 1');
  check('suivant → « Sans titre 2 »', NewDoc.untitledName(['plan.pdf', 'Sans titre 1']) === 'Sans titre 2');
  check('numéro libéré réutilisé (plus petit libre)', NewDoc.untitledName(['Sans titre 1', 'Sans titre 3']) === 'Sans titre 2');
  check('noms voisins ignorés (« Sans titre.pdf », « Sans titre 2 (copie) »)', NewDoc.untitledName(['Sans titre.pdf', 'Sans titre 1 (copie)', 'sans titre 1']) === 'Sans titre 1');
  check('nom proposé à l\'enregistrement : « Sans titre.pdf »', NewDoc.SAVE_NAME === 'Sans titre.pdf');

  console.log('4. PDF construit, relu par pdf.js (±0,5 pt)');
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  for (const [format, orient, count] of [['A4', 'portrait', 1], ['A3', 'landscape', 3], ['A0', 'landscape', 1], ['Letter', 'portrait', 2], ['A1', 'portrait', 100]]) {
    const bytes = await NewDoc.build(PDFLib, { format, orient, count });
    const pdf = await pdfjs.getDocument({ data: new Uint8Array(bytes), verbosity: 0 }).promise;
    const sizes = [];
    for (let i = 1; i <= pdf.numPages; i++) { const p = await pdf.getPage(i); sizes.push([p.view[2] - p.view[0], p.view[3] - p.view[1], p.rotate]); }
    const exp = NewDoc.pageSize(format, orient);
    const ok = pdf.numPages === count && sizes.every(([w, h, r]) => near(w, exp.w, 0.5) && near(h, exp.h, 0.5) && r === 0);
    const meta = await pdf.getMetadata();
    check(`${format} ${orient} × ${count} : ${count} page(s) à ${exp.w.toFixed(2)} × ${exp.h.toFixed(2)} pt, sans /Rotate`, ok, sizes.slice(0, 3));
    if (format === 'A4') check('métadonnées : Producteur / Créateur Orical PDF, sans titre ni auteur', meta.info.Producer === 'Orical PDF' && meta.info.Creator === 'Orical PDF' && !meta.info.Title && !meta.info.Author, meta.info);
    const txt = await (await pdf.getPage(1)).getTextContent();
    if (format === 'A4') check('page vierge : aucun texte', txt.items.length === 0);
    await pdf.destroy();
  }
  const bad = await NewDoc.build(PDFLib, { format: 'zz', count: 999 });
  check('options illisibles → A4 portrait, 1 page', (await PDFLib.PDFDocument.load(bad)).getPageCount() === 1);

  console.log(`\n${passed} vérifications réussies, ${failures.length} échec(s).`);
  process.exit(failures.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
