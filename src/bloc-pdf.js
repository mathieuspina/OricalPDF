// Blocs : réécriture du contenu d'une page (contrat § 6). Pur (pdf-lib passé en paramètre). Produit un PDF d'UNE page (nouvelle source
// de page, comme le caviardage) où le dessin du bloc est déplacé / mis à l'échelle / supprimé :
//  - méthode « xobject » (le générateur a déclaré la Form XObject du bloc) : chaque invocation « /Nom Do » du flux de la page est
//    enveloppée par « q X cm /Nom Do Q », X = C · T · C⁻¹ (C = matrice courante au moment du Do, T = transformation voulue dans le repère
//    de la page) ; suppression = l'invocation est retirée (la XObject reste dans les ressources, inutilisée) ;
//  - méthode « masque » (repli, clairement inférieure) : rectangle blanc opaque sur l'ancienne bbox ; déplacement / échelle = copie de la
//    région (page d'origine découpée à la bbox, Form XObject) redessinée à sa nouvelle place.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./blocs.js'));
  else root.BlocPdf = factory(root.Blocs);
})(typeof self !== 'undefined' ? self : this, function (Blocs) {
  'use strict';

  // ------------------------------------------------------------------ lecture du flux de contenu (opérateurs, opérandes, positions)
  const isWS = (c) => c === 0 || c === 9 || c === 10 || c === 12 || c === 13 || c === 32;
  const isDelim = (c) => c === 40 || c === 41 || c === 60 || c === 62 || c === 91 || c === 93 || c === 123 || c === 125 || c === 47 || c === 37;
  const latin1 = (b, s, e) => { let t = ''; for (let i = s; i < e; i++) t += String.fromCharCode(b[i]); return t; };
  const decodeName = (raw) => raw.replace(/#([0-9A-Fa-f]{2})/g, (m, h) => String.fromCharCode(parseInt(h, 16)));
  const encodeName = (n) => n.replace(/[^!-~]|[#()<>[\]{}/%]/g, (ch) => '#' + ch.charCodeAt(0).toString(16).padStart(2, '0'));

  function lex(b) {
    const toks = [];
    const n = b.length;
    let i = 0;
    while (i < n) {
      const c = b[i];
      if (isWS(c)) { i++; continue; }
      if (c === 37) { while (i < n && b[i] !== 10 && b[i] !== 13) i++; continue; } // commentaire
      const s = i;
      if (c === 40) { // chaîne littérale (parenthèses imbriquées, échappements)
        let depth = 0;
        while (i < n) { const d = b[i]; if (d === 92) { i += 2; continue; } if (d === 40) depth++; else if (d === 41 && --depth === 0) { i++; break; } i++; }
        toks.push({ t: 'str', s, e: i }); continue;
      }
      if (c === 60 && b[i + 1] === 60) { toks.push({ t: '<<', s, e: i + 2 }); i += 2; continue; }
      if (c === 62 && b[i + 1] === 62) { toks.push({ t: '>>', s, e: i + 2 }); i += 2; continue; }
      if (c === 60) { while (i < n && b[i] !== 62) i++; i++; toks.push({ t: 'hex', s, e: i }); continue; }
      if (c === 91 || c === 93 || c === 123 || c === 125 || c === 41 || c === 62) { toks.push({ t: String.fromCharCode(c), s, e: i + 1 }); i++; continue; }
      if (c === 47) { i++; while (i < n && !isWS(b[i]) && !isDelim(b[i])) i++; toks.push({ t: 'name', v: decodeName(latin1(b, s + 1, i)), s, e: i }); continue; }
      while (i < n && !isWS(b[i]) && !isDelim(b[i])) i++;
      const w = latin1(b, s, i);
      if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(w)) toks.push({ t: 'num', v: +w, s, e: i });
      else {
        toks.push({ t: 'op', v: w, s, e: i });
        if (w === 'ID') { // image en ligne : données binaires jusqu'à « EI » précédé d'un blanc
          i++;
          while (i < n && !(isWS(b[i - 1]) && b[i] === 69 && b[i + 1] === 73 && (i + 2 >= n || isWS(b[i + 2]) || isDelim(b[i + 2])))) i++;
        }
      }
    }
    return toks;
  }

  // Invocations de XObject au niveau de la page : [{ name, s, e (octets de « /Nom Do »), ctm }].
  function scanDo(b) {
    const toks = lex(b);
    const out = [];
    const stack = [];
    let ctm = Blocs.I.slice();
    let last = -1; // indice du dernier opérateur
    for (let k = 0; k < toks.length; k++) {
      const t = toks[k];
      if (t.t !== 'op') continue;
      const ops = toks.slice(last + 1, k);
      if (t.v === 'q') stack.push(ctm.slice());
      else if (t.v === 'Q') ctm = stack.pop() || Blocs.I.slice();
      else if (t.v === 'cm' && ops.length >= 6 && ops.slice(-6).every((x) => x.t === 'num')) ctm = Blocs.mul(ops.slice(-6).map((x) => x.v), ctm);
      else if (t.v === 'Do' && ops.length && ops[ops.length - 1].t === 'name') { const nm = ops[ops.length - 1]; out.push({ name: nm.v, s: nm.s, e: t.e, ctm: ctm.slice() }); }
      if (!['true', 'false', 'null'].includes(t.v)) last = k;
    }
    return out;
  }

  const num = (v) => { const r = Math.round(v * 1e6) / 1e6; return Object.is(r, -0) ? '0' : String(r); };
  const enc = (s) => new TextEncoder().encode(s);
  function concat(parts) {
    const n = parts.reduce((t, p) => t + p.length, 0);
    const out = new Uint8Array(n);
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
  }

  // Nouveau flux : chaque invocation de `name` remplacée (T = null : supprimée).
  function rewrite(bytes, name, T) {
    const hits = scanDo(bytes).filter((h) => h.name === name);
    if (!hits.length) return null;
    const parts = [];
    let pos = 0;
    for (const h of hits) {
      parts.push(bytes.subarray(pos, h.s));
      if (T) {
        const Ci = Blocs.inv(h.ctm);
        const X = Ci ? Blocs.mul(Blocs.mul(h.ctm, T), Ci) : T;
        parts.push(enc(`q ${X.map(num).join(' ')} cm /${encodeName(name)} Do Q`));
      } else parts.push(enc(' '));
      pos = h.e;
    }
    parts.push(bytes.subarray(pos));
    return { bytes: concat(parts), count: hits.length };
  }

  function decode(PDFLib, s) {
    if (s instanceof PDFLib.PDFRawStream) return PDFLib.decodePDFRawStream(s).decode();
    if (typeof s.getUnencodedContents === 'function') return s.getUnencodedContents();
    return s.getContents();
  }
  function pageContent(PDFLib, doc, page) {
    const c = page.node.get(PDFLib.PDFName.of('Contents'));
    if (!c) return new Uint8Array(0);
    const v = doc.context.lookup(c);
    const refs = v instanceof PDFLib.PDFArray ? v.asArray() : [c];
    const parts = [];
    for (const r of refs) { const s = doc.context.lookup(r); if (s) { parts.push(decode(PDFLib, s)); parts.push(enc('\n')); } }
    return concat(parts);
  }

  // → { bytes (PDF d'une page), method: 'xobject' | 'masque', count (invocations réécrites) }.
  // op : { kind: 'delete' } | { kind: 'move' | 'scale', T: matrice, k }.
  async function bake(PDFLib, srcBytes, pageIndex, bloc, op) {
    const { PDFDocument, PDFName, rgb } = PDFLib;
    const src = await PDFDocument.load(srcBytes, { ignoreEncryption: true, updateMetadata: false });
    const out = await PDFDocument.create({ updateMetadata: false });
    const [pg] = await out.copyPages(src, [pageIndex]);
    out.addPage(pg);
    const T = op.kind === 'delete' ? null : op.T;
    const xo = bloc.xobject ? String(bloc.xobject).replace(/^\//, '') : null;
    let method = 'masque', count = 0;
    if (xo) {
      const r = rewrite(pageContent(PDFLib, out, pg), xo, T);
      if (r) {
        pg.node.set(PDFName.of('Contents'), out.context.register(out.context.flateStream(r.bytes)));
        method = 'xobject'; count = r.count;
      }
    }
    if (method === 'masque') {
      const [x0, y0, x1, y1] = bloc.bbox;
      let emb = null;
      // page sans /Contents (vierge) : rien à reporter (pdf-lib refuse embedPage)
      if (T && src.getPage(pageIndex).node.get(PDFName.of('Contents'))) emb = await out.embedPage(src.getPage(pageIndex), { left: x0, bottom: y0, right: x1, top: y1 });
      pg.drawRectangle({ x: x0, y: y0, width: x1 - x0, height: y1 - y0, color: rgb(1, 1, 1), borderWidth: 0 });
      if (emb) { const p = Blocs.apply(T, [x0, y0]); pg.drawPage(emb, { x: p[0], y: p[1], xScale: T[0], yScale: T[3] }); }
    }
    return { bytes: await out.save({ useObjectStreams: false }), method, count };
  }

  return { lex, scanDo, rewrite, bake, pageContent, encodeName };
});
