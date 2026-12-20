/* =====================================================================
   Atril · CUADROS DE MEMORIA (v2.11)
   - Para cada apartado/epígrafe: un cuadro de REGLAS MNEMOTÉCNICAS (palabra
     o frase real formada con las iniciales) y otro de LEGISLACIÓN con el
     sistema de Ramón Campayo (números → consonantes) y una frase o imagen
     absurda para recordar cada norma.
   - Código Campayo: 1 t/d · 2 n/ñ · 3 m · 4 c/k/q · 5 l · 6 s/z · 7 f ·
     8 ch/j/g · 9 v/b/p · 0 r. Vocales y h libres; sin ll, rr, x, y, w.
   - Cada año tiene SIEMPRE la misma palabra en todas las normas (lista
     fija editable). Atril comprueba letra a letra cada palabra.
   - Sin IA funciona igual para la legislación con las palabras fijas;
     con IA completa palabras nuevas, frases-imagen y reglas.
   ===================================================================== */
const Memoria = {
  YEARS: { 1970: 'FARO', 1978: 'FICHA', 1983: 'GOMA', 1985: 'JALEA', 1990: 'VARA', 1996: 'PAZ', 2006: 'ROSA', 2007: 'RIFA', 2008: 'RAJA', 2009: 'ROPA', 2010: 'TORO', 2016: 'TAZA', 2018: 'DUCHA', 2020: 'NORIA', 2021: 'NATA', 2022: 'NENE', 2023: 'ÁNIMO', 2024: 'NUCA', 2026: 'NUEZ' },
  NUMS: { 1: 'TÉ', 2: 'ÑU', 3: 'MOHO', 7: 'FE', 8: 'HACHA', 71: 'FOTO', 79: 'FOBIA', 80: 'JURO', 81: 'JOTA', 82: 'JUNIO', 83: 'GAMA', 84: 'CHICO', 87: 'JEFE', 85: 'GOL', 92: 'PIANO', 93: 'PUMA', 104: 'TRUCO', 303: 'MÍRAME', 45: 'COLA' },
  // Frases ya trabajadas en tus fichas (se usan aunque no haya IA)
  IMG: {
    '2/2006': 'Un ÑU con una ROSA en la boca entra en una escuela donde caben todos (LOE).',
    '3/2020': 'Limpian el MOHO de la NORIA vieja: la LOMLOE renueva la LOE.',
    '8/2021': 'Un escudo con forma de HACHA protege la tarta de NATA de los niños (protección a la infancia).',
    '7/2010': 'Con FE, el TORO de La Mancha embiste a la desigualdad (Ley de Educación de CLM).',
    '85/2018': 'Tras el GOL de la inclusión, todos a la DUCHA juntos.',
    '92/2022': 'Un NENE toca el PIANO guiado por la orientadora.',
    '93/2007': 'Un PUMA vigila la puerta y sortea en una RIFA premios para quien viene cada día (absentismo).',
    '303/2007': 'Desde la cama del hospital, el niño grita «¡MÍRAME!» y le toca en la RIFA un profe en casa (EAEHD).',
    '45/2009': 'En el centro de menores hacen COLA, todos con la misma ROPA, para entrar a clase (EAECRM).',
    '104/2026': 'El TRUCO del curso está dentro de una NUEZ: el análisis de dificultades sustituye a la memoria.',
    '134/2023': '¡ÁNIMO!, el centro se evalúa a sí mismo (evaluación interna).',
    '299/1996': 'La LOGSE firma la PAZ con la compensación (antecedente).',
    '1174/1983': 'La compensación nace con una GOMA para borrar desigualdades.'
  },
  LEGEND: '1 t/d · 2 n/ñ · 3 m · 4 c/k/q · 5 l · 6 s/z · 7 f · 8 ch/j/g · 9 v/b/p · 0 r · vocales y h libres',

  /* ---------- Código ---------- */
  code(word) {
    const w = String(word || '').toLowerCase().replace(/[áàä]/g, 'a').replace(/[éèë]/g, 'e').replace(/[íìï]/g, 'i').replace(/[óòö]/g, 'o').replace(/[úùü]/g, 'u').replace(/[^a-zñ]/g, '');
    const M = { t: 1, d: 1, n: 2, ñ: 2, m: 3, c: 4, k: 4, q: 4, l: 5, s: 6, z: 6, f: 7, j: 8, g: 8, v: 9, b: 9, p: 9, r: 0 };
    let out = '';
    for (let i = 0; i < w.length; i++) {
      const two = w.slice(i, i + 2);
      if (two === 'ch') { out += '8'; i++; continue; }
      if (two === 'll' || two === 'rr') return null;
      const ch = w[i];
      if ('aeiouh'.includes(ch)) continue;
      if ('xyw'.includes(ch)) return null;
      if (M[ch] === undefined) return null;
      out += M[ch];
    }
    return out;
  },
  ok(word, digits) { return !!word && this.code(word) === String(digits); },
  split(word) { // «GOL» → «g8·l5»
    const w = String(word || '').toLowerCase(); const parts = []; const M = { t: 1, d: 1, n: 2, ñ: 2, m: 3, c: 4, k: 4, q: 4, l: 5, s: 6, z: 6, f: 7, j: 8, g: 8, v: 9, b: 9, p: 9, r: 0 };
    for (let i = 0; i < w.length; i++) { if (w.slice(i, i + 2) === 'ch') { parts.push('ch8'); i++; } else if (M[w[i]] !== undefined) parts.push(w[i] + M[w[i]]); }
    return parts.join('·');
  },

  /* ---------- Palabras fijas (las de serie + las tuyas) ---------- */
  dict() {
    const s = State.settings || {}; const c = s.campayo || {};
    return { years: { ...this.YEARS, ...(c.years || {}) }, nums: { ...this.NUMS, ...(c.nums || {}) } };
  },
  remember(kind, key, word) {
    const s = State.settings; if (!s || !word) return;
    s.campayo = s.campayo || { years: {}, nums: {} }; s.campayo[kind] = s.campayo[kind] || {};
    const d = this.dict()[kind]; if (d[key]) return; // la palabra fija nunca se cambia sola
    s.campayo[kind][key] = word.toUpperCase(); State.saveSettings();
  },
  yy(year) { return String(year).slice(-2); },

  /* ---------- Detectar normas en el texto ---------- */
  detect(text) {
    const out = []; const seen = new Set(); const t = (text || '').replace(/\s+/g, ' ');
    const type = raw => {
      const r = raw.replace(/\./g, '').toLowerCase();
      if (/^(lo|ley org)/.test(r)) return 'LO'; if (/^ley/.test(r)) return 'Ley'; if (/^(rd|real)/.test(r)) return 'RD';
      if (/^(d|decreto)$/.test(r) || r === 'decreto') return 'D.'; if (/^(o|orden)$/.test(r)) return 'Orden'; return raw;
    };
    const add = (tipo, num, year, label) => {
      const k = tipo + num + '/' + year; if (seen.has(k) || +year < 1950 || +year > 2099) return; seen.add(k);
      out.push({ norma: label, tipo, numero: String(num), anio: String(year) });
    };
    // LO 3/2020 · D. 85/2018 · Orden 104/2026 · RD 299/1996 · Ley 7/2010
    const re1 = /\b(L\.?\s?O\.?|Ley Orgánica|Ley|R\.?\s?D\.?|Real Decreto|Decreto|D\.|Orden|O\.)\s*(\d{1,4})\/(\d{4})/g; let m;
    while ((m = re1.exec(t))) add(type(m[1]), +m[2], m[3], type(m[1]) + ' ' + m[2] + '/' + m[3]);
    // Orden de 09/03/2007 → número = día y mes sin ceros (9 y 3 → 93)
    const re2 = /\b(Orden|Resolución|O\.|R\.)\s+(?:de\s+)?(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/g;
    while ((m = re2.exec(t))) { const tp = /^R/.test(m[1]) ? 'Resolución' : 'Orden'; add(tp, String(+m[2]) + String(+m[3]), m[4], tp + ' de ' + (+m[2]) + '/' + (+m[3]) + '/' + m[4]); }
    return out;
  },
  // Cuadro de legislación solo con las palabras fijas (sin IA)
  localLeyes(text) {
    const d = this.dict();
    return this.detect(text).map(n => ({ ...n, palabraNumero: d.nums[n.numero] || '', palabraAnio: d.years[n.anio] || '', imagen: this.IMG[n.numero + '/' + n.anio] || '' }));
  },

  /* ---------- Crear el cuadro de un apartado ---------- */
  async make(t, sec) {
    const text = sec.text || '';
    let leyes = this.localLeyes(sec.title + '\n' + text), reglas = [];
    if (Eval.hasAI()) {
      const d = this.dict();
      const fixed = 'AÑOS: ' + Object.entries(d.years).map(([k, v]) => k + ' ' + v).join(' · ') + '\nNÚMEROS: ' + Object.entries(d.nums).map(([k, v]) => k + ' ' + v).join(' · ');
      const r = await Providers.json({
        system: `Eres preparador de oposiciones de Orientación Educativa (Castilla-La Mancha) y experto en el método de memorización de Ramón Campayo. Ayudas a una opositora con niebla mental (fibromialgia) a memorizar un apartado de SU tema. Español de España.

1) REGLAS MNEMOTÉCNICAS: entre 2 y 4. Cada una es una PALABRA o FRASE REAL y fácil (no siglas sueltas) cuyas iniciales recuerdan una enumeración o una secuencia del texto, en orden. Indica qué recuerda cada inicial. Si el texto no tiene enumeraciones, crea una imagen o comparación visual breve.

2) LEGISLACIÓN con el sistema de conversión de números en letras de Ramón Campayo: ${this.LEGEND}. Evita ll, rr, x, y, w. Solo cuentan las consonantes.
- El número de la norma (o día y mes sin ceros en las órdenes con fecha: 9/3 → 93) se convierte en UNA palabra.
- El AÑO se codifica con sus dos últimas cifras y usa SIEMPRE la palabra fija de la lista si existe. Si no existe, crea una nueva.
- Usa SIEMPRE las palabras fijas cuando existan:
${fixed}
- Comprueba letra a letra que cada palabra tiene exactamente las consonantes del número, sin ninguna de más.
- Para cada norma, una FRASE o IMAGEN ABSURDA, corta y visual, que una la palabra del número, la palabra del año y el CONTENIDO de la norma (por ejemplo: D. 85/2018 → GOL + DUCHA: «tras el GOL de la inclusión, todos a la DUCHA juntos»).
- Incluye solo normas que aparezcan en el texto. No inventes normativa.

Devuelve SOLO JSON: {"reglas":[{"regla":"…","recuerda":"…"}],"leyes":[{"norma":"D. 85/2018","numero":"85","palabraNumero":"GOL","anio":"2018","palabraAnio":"DUCHA","imagen":"…"}]}`,
        messages: [{ role: 'user', content: 'TEMA: ' + t.title + '\nAPARTADO: ' + sec.title + (leyes.length ? '\nNORMAS DETECTADAS: ' + leyes.map(l => l.norma).join('; ') : '') + '\n\nTEXTO:\n' + text.slice(0, 30000) }]
      });
      reglas = (r.reglas || []).filter(x => x && x.regla).slice(0, 5);
      const ai = (r.leyes || []).filter(x => x && x.norma);
      // Une lo detectado con lo propuesto; las palabras fijas mandan siempre
      const key = l => String(l.numero || '').replace(/\D/g, '') + '/' + String(l.anio || '').replace(/\D/g, '');
      const byKey = Object.fromEntries(leyes.map(l => [key(l), l]));
      ai.forEach(a => { const k = key(a); if (byKey[k]) Object.assign(byKey[k], { imagen: a.imagen || '', palabraNumero: byKey[k].palabraNumero || a.palabraNumero, palabraAnio: byKey[k].palabraAnio || a.palabraAnio }); else { const n = { norma: a.norma, numero: String(a.numero || '').replace(/\D/g, ''), anio: String(a.anio || '').replace(/\D/g, ''), palabraNumero: a.palabraNumero, palabraAnio: a.palabraAnio, imagen: a.imagen || '' }; leyes.push(n); byKey[k] = n; } });
      leyes.forEach(l => {
        const fy = d.years[l.anio], fn = d.nums[l.numero];
        if (fy) l.palabraAnio = fy; if (fn) l.palabraNumero = fn;
        l.palabraNumero = (l.palabraNumero || '').toUpperCase(); l.palabraAnio = (l.palabraAnio || '').toUpperCase();
        // Las palabras nuevas y correctas pasan a tu lista fija
        if (!fy && l.anio && this.ok(l.palabraAnio, this.yy(l.anio))) this.remember('years', l.anio, l.palabraAnio);
        if (!fn && l.numero && this.ok(l.palabraNumero, l.numero)) this.remember('nums', l.numero, l.palabraNumero);
      });
    }
    if (!leyes.length && !reglas.length) throw new Error(Eval.hasAI() ? 'La IA no ha devuelto reglas ni normas para este apartado' : 'Este apartado no cita normas con número y año. Para las reglas mnemotécnicas necesitas la IA configurada en Ajustes.');
    const fresh = await Temas.get(t.id); const s = fresh.sections.find(x => x.id === sec.id);
    s.memoria = { reglas, leyes, at: Date.now() };
    await Temas.save(fresh); if (Entreno.ctx?.t?.id === t.id) Entreno.ctx.t = fresh;
    return fresh;
  },

  /* ---------- Cuadros ---------- */
  word(w, digits) {
    if (!w) return '<span class="muted">—</span>';
    const good = this.ok(w, digits);
    return `<b>${esc(w)}</b><br><small class="muted">${esc(this.split(w))}${good ? '' : ' <span style="color:#e06c5a">⚠ no da ' + esc(digits) + '</span>'}</small>`;
  },
  html(sec) {
    const m = sec.memoria; if (!m) return '';
    const th = 'style="text-align:left;padding:6px;border-bottom:1px solid var(--line,#444);font-size:12px"', td = 'style="padding:6px;vertical-align:top;border-bottom:1px solid var(--line,#333);font-size:13px"';
    const reglas = m.reglas?.length ? `<div class="card" style="overflow-x:auto"><b>🧠 Reglas mnemotécnicas</b>
      <table style="width:100%;border-collapse:collapse;margin-top:8px"><tr><th ${th}>Regla</th><th ${th}>Qué te recuerda</th></tr>
      ${m.reglas.map(r => `<tr><td ${td}><b style="color:var(--brass,#d9a441)">${esc(r.regla)}</b></td><td ${td}>${esc(r.recuerda || '')}</td></tr>`).join('')}</table></div>` : '';
    const leyes = m.leyes?.length ? `<div class="card" style="overflow-x:auto"><b>⚖️ Legislación · sistema Campayo</b>
      <p class="small muted" style="margin:4px 0 0">${esc(this.LEGEND)}</p>
      <table style="width:100%;border-collapse:collapse;margin-top:8px"><tr><th ${th}>Norma</th><th ${th}>Número</th><th ${th}>Año</th><th ${th}>Frase para recordar</th></tr>
      ${m.leyes.map(l => `<tr><td ${td}><b>${esc(l.norma)}</b></td><td ${td}>${this.word(l.palabraNumero, l.numero)}</td><td ${td}>${this.word(l.palabraAnio, this.yy(l.anio))}</td><td ${td}>${l.imagen ? esc(l.imagen) : '<span class="muted small">Pulsa «Rehacer» con la IA para crear la frase</span>'}</td></tr>`).join('')}</table></div>` : '';
    return reglas + leyes;
  },

  /* ---------- Ventanas ---------- */
  async show(tId, ids, title) {
    let t = await Temas.get(tId); const secs = () => t.sections.filter(s => ids.includes(s.id));
    const body = () => secs().map(s => `<div style="margin-bottom:14px"><div class="row between" style="gap:8px"><h3 style="margin:0;font-size:15px">${esc(s.title)}</h3>
        <button class="btn sm ghost" data-mk="${s.id}">${s.memoria ? '🔄 Rehacer' : '🧠 Crear cuadro'}</button></div>
        ${this.html(s) || '<p class="small muted">Aún sin cuadro.</p>'}</div>`).join('');
    const wrap = `<div id="memBox" style="font-size:14px">${body()}</div>`;
    const missing = secs().filter(s => !s.memoria);
    const p = modal('🧠 ' + title, wrap + (missing.length > 1 ? `<button class="btn primary" id="memAll">🧠 Crear los ${missing.length} cuadros que faltan</button>` : ''), [{ label: 'Cerrar', cls: 'primary', value: true }]);
    const bind = () => {
      $$('#memBox [data-mk]').forEach(b => b.onclick = async () => {
        b.disabled = true; b.textContent = 'Creando…';
        try { t = await this.make(t, t.sections.find(s => s.id === b.dataset.mk)); $('#memBox').innerHTML = body(); bind(); }
        catch (e) { b.disabled = false; b.textContent = '🧠 Crear cuadro'; e.aiDetail ? showAIError(e) : toast(e.message, 'bad'); }
      });
    };
    bind();
    $('#memAll') && ($('#memAll').onclick = async () => {
      const b = $('#memAll'); b.disabled = true; let n = 0;
      for (const s of secs().filter(x => !x.memoria)) {
        b.textContent = 'Creando ' + (++n) + ' de ' + missing.length + '…';
        try { t = await this.make(t, s); $('#memBox').innerHTML = body(); bind(); } catch (e) { console.warn(e); }
      }
      b.remove(); toast('Cuadros creados ✓', 'ok');
    });
    return p;
  },
  // Tus palabras fijas (años y números), editables
  async words() {
    const d = this.dict();
    const lines = o => Object.entries(o).sort((a, b) => +a[0] - +b[0]).map(([k, v]) => k + ' = ' + v).join('\n');
    const html = `<div style="display:grid;gap:10px;font-size:14px">
      <p class="hint" style="margin:0">${esc(this.LEGEND)}. Una línea por palabra: <b>2018 = DUCHA</b>. Cada año usa siempre la misma palabra en todas las normas.</p>
      <label class="small">Años</label><textarea id="cwY" class="editor" style="min-height:160px">${esc(lines(d.years))}</textarea>
      <label class="small">Números de normas y artículos</label><textarea id="cwN" class="editor" style="min-height:120px">${esc(lines(d.nums))}</textarea>
      <p class="small muted" id="cwMsg" style="margin:0"></p></div>`;
    const p = modal('📒 Mis palabras fijas (Campayo)', html, [{ label: 'Cancelar', value: false }, { label: 'Guardar', cls: 'primary', value: true }]);
    const parse = (txt, isYear) => { const o = {}, bad = []; txt.split('\n').forEach(l => { const m = l.match(/^\s*(\d{1,4})\s*[=:\-]\s*(\S.*?)\s*$/); if (!m) return; const w = m[2].toUpperCase(); if (!this.ok(w, isYear ? this.yy(m[1]) : m[1])) bad.push(m[1] + ' ' + w); o[m[1]] = w; }); return { o, bad }; };
    let last = null;
    const check = () => { const a = parse($('#cwY').value, true), b = parse($('#cwN').value, false); const bad = [...a.bad, ...b.bad]; $('#cwMsg').innerHTML = bad.length ? '⚠ No cuadran letra a letra: ' + esc(bad.join(' · ')) : '✓ Todas las palabras cuadran letra a letra.'; last = { a, b }; return last; };
    $('#cwY').oninput = check; $('#cwN').oninput = check; check();
    if (await p && last) { const { a, b } = last; State.settings.campayo = { years: a.o, nums: b.o }; State.saveSettings(); toast('Palabras guardadas', 'ok'); }
  }
};
