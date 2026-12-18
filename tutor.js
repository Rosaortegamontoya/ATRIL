/* =====================================================================
   Atril · TUTOR ORAL (v2.9) — expones en voz alta y el tutor te corrige
   - Recorre el tema por apartados (y, si son largos, por bloques).
   - Tú hablas; el móvil lo transcribe; Gemini lo compara con TU tema y
     te devuelve: qué está bien, qué corregir y un truco para memorizar.
   - La corrección se lee en voz alta con la «voz del tutor» (masculina por
     defecto: Charon con voz IA o la voz masculina del móvil).
   - 🧭 Guion: la IA propone el esqueleto de cada apartado en 4-8 pasos con
     una palabra clave por paso y una frase para recordarlos. Se guarda en
     el propio apartado y se sincroniza con el resto del tema.
   - Manos libres: di «corrígeme» o «he terminado» para que te corrija, y
     «siguiente» o «repetir» para avanzar sin tocar la pantalla.
   Se engancha como modo «tutor» de Entreno: Entreno.start(t, 'tutor', ids).
   ===================================================================== */
const Tutor = {
  override: null,
  s() { return State.settings || {}; },

  /* ---------- Voz del tutor (sin tocar la voz de lectura habitual) ---------- */
  maleDevice() {
    const s = this.s(); const list = Locutor.deviceVoices();
    return (list.find(x => x.v.name === s.tutorDeviceVoice) || list.find(x => x.g === 'm') || {}).v || null;
  },
  voiceOverride() {
    const s = this.s(); if (s.tutorVoice === 'normal') return null;
    const o = { geminiVoice: s.tutorAIVoice || 'Charon', ttsStyle: 'docente' };
    const dv = this.maleDevice();
    if (dv) o.voiceName = dv.name; else o.voicePitch = 'grave';
    return o;
  },
  say(text, onDone) {
    this.override = this.voiceOverride(); this._starting = true;
    try { Locutor.read(text, () => { this.override = null; onDone && onDone(); }); } finally { this._starting = false; }
  },
  shutUp() { this.override = null; Locutor.stop(); },
  summary() {
    const s = this.s(); if (s.tutorVoice === 'normal') return 'Misma voz que la lectura';
    if (Locutor.engine() === 'gemini') return '✨ ' + (s.tutorAIVoice || 'Charon') + ' (voz IA masculina)';
    const v = this.maleDevice(); return v ? '📱 ' + v.name.replace(/^(Microsoft|Google)\s+/, '') : '📱 Voz del móvil en tono grave (no hay voz masculina instalada)';
  },
  panel(after) {
    const s = this.s(); const dev = Locutor.deviceVoices().filter(x => x.g === 'm');
    const male = Locutor.GEMINI_VOICES.m;
    const html = `<div style="display:grid;gap:12px;font-size:14px">
      <div class="seg" id="tvMode"><button data-k="male" class="${s.tutorVoice !== 'normal' ? 'on' : ''}">👨 Voz masculina</button><button data-k="normal" class="${s.tutorVoice === 'normal' ? 'on' : ''}">Misma voz que la lectura</button></div>
      <div><label class="small">Si usas la voz IA (Gemini)</label><select id="tvAI">${male.map(([n, d]) => `<option value="${n}">${n} — ${d}</option>`).join('')}</select></div>
      <div><label class="small">Si usas la voz del móvil</label><select id="tvDev"><option value="">Automática</option>${dev.map(x => `<option value="${esc(x.v.name)}">${esc(x.v.name.replace(/^(Microsoft|Google)\s+/, ''))}</option>`).join('')}</select>
        ${dev.length ? '' : '<p class="hint" style="margin:6px 0 0">Tu móvil no tiene voces masculinas en español: se usará tu voz en tono grave. Con la voz IA (🎚 Voz → «Voz IA natural») tendrás voces masculinas reales.</p>'}</div>
      <p class="hint" style="margin:0">El motor (móvil o IA) es el mismo que elegiste en 🎚 Voz. Aquí solo cambias quién te habla en el tutor.</p>
      <button class="btn" id="tvTest">▶ Probar la voz del tutor</button></div>`;
    const p = modal('Voz del tutor', html, [{ label: 'Listo', cls: 'primary', value: true }]);
    $('#tvAI').value = s.tutorAIVoice || 'Charon'; $('#tvDev').value = s.tutorDeviceVoice || '';
    $$('#tvMode button').forEach(b => b.onclick = () => { s.tutorVoice = b.dataset.k; $$('#tvMode button').forEach(x => x.classList.toggle('on', x === b)); State.saveSettings(); });
    $('#tvAI').onchange = e => { s.tutorAIVoice = e.target.value; State.saveSettings(); };
    $('#tvDev').onchange = e => { s.tutorDeviceVoice = e.target.value; State.saveSettings(); };
    $('#tvTest').onclick = () => this.say('Muy bien. Tienes la estructura clara. Ahora repasa la normativa autonómica y vuelve a intentarlo.');
    p.then(() => { this.shutUp(); after && after(); });
    return p;
  },

  /* ---------- Escucha de órdenes en la pantalla de corrección ---------- */
  cmd: null,
  listen(handlers) {
    this.stopListen();
    if (!Dictado.supported()) return;
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const r = new SR(); r.lang = 'es-ES'; r.continuous = true; r.interimResults = false; this.cmd = r;
    r.onresult = e => {
      const said = Array.from(e.results).slice(e.resultIndex).map(x => x[0].transcript).join(' ').toLowerCase();
      for (const [re, fn] of handlers) if (re.test(said)) { this.stopListen(); fn(); return; }
    };
    r.onend = () => { if (this.cmd === r) { try { r.start(); } catch (e) {} } };
    try { r.start(); } catch (e) {}
  },
  stopListen() { const r = this.cmd; this.cmd = null; try { r && r.stop(); } catch (e) {} },

  /* ---------- Guion (esqueleto) de un apartado ---------- */
  async makeGuion(t, sec) {
    if (!Eval.hasAI()) throw new Error('Para crear el guion necesitas la IA configurada en Ajustes.');
    const r = await Providers.json({
      system: `Eres preparador de oposiciones de Orientación Educativa (Castilla-La Mancha). Ayudas a una opositora con niebla mental a memorizar la ESTRUCTURA de un apartado de su tema escrito. A partir de SU texto, propone entre 4 y 8 pasos en el orden en que deben exponerse. Cada paso: una palabra clave corta y fácil de recordar (1-2 palabras), y una frase breve con lo que debe decir. Después, una frase o imagen mnemotécnica que encadene las palabras clave (por ejemplo, «una casa que se construye en orden: cambio, reto, palabras, leyes…»). Respeta el contenido del texto, no inventes normativa. Español de España.
Devuelve SOLO JSON: {"pasos":[{"clave":"…","idea":"…"}],"memo":"…"}`,
      messages: [{ role: 'user', content: 'TEMA: ' + t.title + '\nAPARTADO: ' + sec.title + '\n\nTEXTO:\n' + sec.text.slice(0, 40000) }]
    });
    const pasos = (r.pasos || []).filter(p => p && p.clave).slice(0, 10);
    if (!pasos.length) throw new Error('La IA no ha devuelto pasos');
    const fresh = await Temas.get(t.id); const s = fresh.sections.find(x => x.id === sec.id);
    s.guion = { pasos, memo: r.memo || '', at: Date.now() };
    await Temas.save(fresh); Entreno.ctx.t = fresh; return fresh;
  },
  guionHTML(sec, hidden) {
    const g = sec.guion; if (!g) return '';
    if (hidden) return `<div class="card"><div class="row between"><b>🧭 Guion</b><span class="muted small">Oculto · intenta recordarlo</span></div><p class="small" style="margin:6px 0 0">${g.pasos.map((p, i) => (i + 1) + '. ' + esc(p.clave)).join(' · ')}</p></div>`;
    return `<div class="card"><b>🧭 Guion del apartado</b><ol class="small" style="margin:8px 0 0 18px">${g.pasos.map(p => `<li><b>${esc(p.clave)}</b> — ${esc(p.idea || '')}</li>`).join('')}</ol>${g.memo ? `<p class="callout small" style="margin:8px 0 0;padding:8px 10px;border-radius:10px">💡 ${esc(g.memo)}</p>` : ''}</div>`;
  },

  /* ---------- Corrección ---------- */
  async correct(t, unit, answer) {
    const ref = unit.ref;
    if (!answer.trim()) return { nota: 0, bien: [], corregir: ['No se ha oído nada. Pulsa «Hablar» y vuelve a intentarlo.'], truco: '', hablado: 'No te he oído. Pulsa hablar y vuelve a intentarlo cuando quieras.', source: 'local' };
    if (!Eval.hasAI()) {
      const l = Eval.local(ref, answer);
      const corr = [...(l.ideas_ausentes || []).slice(0, 5).map(x => 'Te ha faltado: ' + x), ...(l.normativa_olvidada || []).slice(0, 3).map(x => 'Norma olvidada: ' + x)];
      return { nota: l.nota, bien: (l.ideas_presentes || []).slice(0, 5), corregir: corr, truco: '', source: 'local',
        hablado: `Llevas una nota aproximada de ${String(l.nota).replace('.', ',')}. ${corr.length ? 'Repasa sobre todo: ' + corr.slice(0, 3).join('. ') + '.' : 'Has nombrado las ideas clave.'} Es una corrección por palabras clave, sin inteligencia artificial.` };
    }
    const g = unit.sec.guion ? '\nGUION (pasos que debería seguir): ' + unit.sec.guion.pasos.map((p, i) => (i + 1) + '. ' + p.clave).join(' · ') : '';
    try {
      const r = await Providers.json({
        system: `Eres un tutor de oposiciones de Orientación Educativa (Castilla-La Mancha), cercano y exigente. La opositora ha expuesto EN VOZ ALTA ${unit.kind === 'indice' ? 'el ÍNDICE de su tema' : 'un fragmento de su tema'}; tienes la transcripción automática (puede tener errores de reconocimiento de voz: no se los cuentes como fallos, interpreta lo que quiso decir). Compárala con SU texto de referencia. Valora contenido, orden y precisión normativa (números, años, artículos), no la literalidad. Tiene fibromialgia y niebla mental: anima, sé concreta y breve, y da como mucho 3 correcciones, las más importantes.
Devuelve SOLO JSON:
{"nota":0-10,"bien":["2-3 cosas que ha dicho bien"],"corregir":["máximo 3 fallos u omisiones importantes, con la forma correcta"],"truco":"una pista mnemotécnica breve para lo que ha fallado (vacío si no hace falta)","hablado":"la corrección para LEER EN VOZ ALTA: 60-120 palabras, tono de conversación, sin listas, sin símbolos ni abreviaturas, números de normas dichos con naturalidad; empieza por lo positivo, luego lo que corregir y termina con el truco"}`,
        messages: [{ role: 'user', content: 'TEMA: ' + t.title + '\nPARTE: ' + unit.label + g + '\n\nTEXTO DE REFERENCIA:\n' + ref.slice(0, 60000) + '\n\n=====\nLO QUE HA DICHO LA OPOSITORA:\n' + answer }]
      });
      r.nota = +r.nota || 0; r.source = 'ia';
      r.bien = r.bien || []; r.corregir = r.corregir || [];
      if (!r.hablado) r.hablado = [r.bien[0], r.corregir.join('. '), r.truco].filter(Boolean).join('. ');
      return r;
    } catch (e) { console.warn(e); showAIError(e, 'La IA no ha podido corregir'); const l = Eval.local(ref, answer); return { nota: l.nota, bien: [], corregir: (l.ideas_ausentes || []).slice(0, 3), truco: '', hablado: 'No he podido usar la inteligencia artificial. Te dejo en pantalla una corrección aproximada.', source: 'local' }; }
  },

  /* ---------- Plan de la sesión: índice (opcional) + apartados por bloques ---------- */
  units(t, secs, size, withIndex) {
    const out = [];
    if (withIndex) out.push({ kind: 'indice', label: 'Índice del tema', sec: { id: '_idx', title: 'Índice del tema' }, ref: t.sections.map((s, i) => (i + 1) + '. ' + Temas.clean(s.title)).join('\n'), part: 1, parts: 1 });
    secs.forEach(s => {
      const pgs = Entreno.pages(s.text, size);
      pgs.forEach((p, k) => out.push({ kind: 'apartado', sec: s, ref: (k === 0 ? s.title + '\n' : '') + p, part: k + 1, parts: pgs.length,
        label: Temas.clean(s.title) + (pgs.length > 1 ? ' · bloque ' + (k + 1) + ' de ' + pgs.length : '') }));
    });
    return out;
  }
};

// La voz del tutor se aplica solo mientras habla el tutor (la lectura normal no cambia)
Locutor.s = function () {
  const base = State.settings || {}; const o = Tutor.override;
  if (!o) return base;
  return new Proxy(base, { get: (b, k) => (k in o ? o[k] : b[k]), set: (b, k, v) => { b[k] = v; return true; } });
};
// Si alguien para la voz del tutor, la lectura normal vuelve a su voz de siempre
(() => { const stop = Locutor.stop.bind(Locutor); Locutor.stop = function () { if (!Tutor._starting) Tutor.override = null; return stop(); }; })();

/* =====================================================================
   Modo «tutor» dentro de los entrenamientos del tema
   ===================================================================== */
Object.assign(Entreno, {
  async _tutor(t, ids) {
    const secs = this.secs(t, ids);
    const all = secs.length === t.sections.length;
    const st = { i: 0, size: +(State.settings.tutorChunk || 220), withIndex: all, hands: !!State.settings.tutorHands, hide: false, results: [], started: false };
    let units = Tutor.units(t, secs, st.size, st.withIndex);
    const leave = () => { Tutor.stopListen(); Tutor.shutUp(); Dictado.stop(); };
    const back = () => { leave(); this.back(); };

    /* Portada: cómo funciona y opciones */
    const intro = () => {
      this.root().innerHTML = this.head(t.title, '🎙 Tutor oral · ' + (all ? 'tema entero' : secs.length + (secs.length === 1 ? ' apartado' : ' apartados'))) + `
        <div class="card"><p style="margin:0">Expón en voz alta, parte por parte. Al terminar cada parte, el tutor te dice <b>qué está bien</b>, <b>qué corregir</b> y un <b>truco para memorizar</b>, y te lo lee en voz alta.</p>
          <p class="hint" style="margin:8px 0 0">Antes de empezar cada apartado puedes crear su 🧭 <b>guion</b> (los pasos en orden con una palabra clave) y ocultarlo cuando ya lo tengas.</p></div>
        <div class="card" style="display:grid;gap:12px">
          <div><label class="small">Tamaño de cada parte</label>
            <div class="seg" id="tSize">${[[150, 'Cortas'], [220, 'Medias'], [400, 'Largas'], [100000, 'Apartado entero']].map(([v, l]) => `<button data-v="${v}" class="${st.size === v ? 'on' : ''}">${l}</button>`).join('')}</div></div>
          ${all ? `<label class="row" style="gap:8px"><input type="checkbox" id="tIdx" ${st.withIndex ? 'checked' : ''}/> <span>Empezar diciendo el índice del tema</span></label>` : ''}
          <label class="row" style="gap:8px"><input type="checkbox" id="tHands" ${st.hands ? 'checked' : ''}/> <span>Manos libres: di <b>«corrígeme»</b> al acabar, y <b>«siguiente»</b> o <b>«repetir»</b> después</span></label>
          <div class="row between"><span class="small muted">Voz del tutor: <b id="tvSum">${esc(Tutor.summary())}</b></span><button class="btn sm" id="tVoz">🎚 Cambiar</button></div>
        </div>
        <p class="small muted" id="tCount">${units.length} partes en total.</p>
        <button class="btn primary" id="tGo">Empezar</button>`;
      this.bindBack(); $('#bk').onclick = back;
      const recount = () => { units = Tutor.units(t, secs, st.size, st.withIndex); $('#tCount').textContent = units.length + ' partes en total.'; };
      $$('#tSize button').forEach(b => b.onclick = () => { st.size = +b.dataset.v; State.settings.tutorChunk = st.size; State.saveSettings(); $$('#tSize button').forEach(x => x.classList.toggle('on', x === b)); recount(); });
      $('#tIdx') && ($('#tIdx').onchange = e => { st.withIndex = e.target.checked; recount(); });
      $('#tHands').onchange = e => { st.hands = e.target.checked; State.settings.tutorHands = st.hands; State.saveSettings(); };
      $('#tVoz').onclick = () => Tutor.panel(() => { const x = $('#tvSum'); if (x) x.textContent = Tutor.summary(); });
      $('#tGo').onclick = () => { st.i = 0; st.results = []; speak(); };
    };

    /* Paso 1: la opositora expone */
    const speak = () => {
      leave();
      const u = units[st.i]; if (!u) return finish();
      const freshSec = u.kind === 'apartado' ? (this.ctx.t.sections.find(x => x.id === u.sec.id) || u.sec) : u.sec; u.sec = freshSec;
      const key = 'tutor:' + t.id + ':' + st.i;
      this.root().innerHTML = this.head(u.label, '🎙 Tutor oral · parte ' + (st.i + 1) + ' de ' + units.length) + `
        <div class="gauge" style="margin:0 0 10px"><div class="bar"><i style="width:${st.i / units.length * 100}%"></i></div></div>
        ${u.kind === 'indice' ? '<div class="card"><b>Di el índice de memoria:</b> número y título de cada apartado, en orden.</div>' : (u.part === 1 ? '' : `<div class="card"><span class="small muted">Sigue el apartado</span> <b>${esc(Temas.clean(u.sec.title))}</b>. Empieza por: «${esc(U.sentences(u.ref.replace(/^.*\n/, ''))[0]?.split(/\s+/).slice(0, 4).join(' ') || '')}…»</div>`)}
        ${u.kind === 'apartado' && u.part === 1 ? (Tutor.guionHTML(u.sec, st.hide) || '') : ''}
        ${u.kind === 'apartado' && u.part === 1 ? `<div class="row wrap" style="margin:6px 0 10px">${u.sec.guion ? `<button class="btn sm ghost" id="tHide">${st.hide ? '👀 Mostrar guion' : '🙈 Ocultar guion'}</button>` : ''}<button class="btn sm ghost" id="tGuion">${u.sec.guion ? '🔄 Rehacer guion' : '🧭 Crear guion de este apartado'}</button><button class="btn sm ghost" id="tMem">${u.sec.memoria ? (st.memo ? '🙈 Ocultar cuadro de memoria' : '🧠 Ver cuadro de memoria') : '🧠 Crear cuadro de memoria'}</button></div>${st.memo && u.sec.memoria ? window.Memoria.html(u.sec) : ''}` : ''}
        <div class="row wrap sticky-tools"><button class="btn primary" id="tMic">🎙 Hablar</button><button class="btn ghost" id="tPeek">👀 Ver el texto</button><button class="btn ghost" id="tSkip">Saltar →</button></div>
        <textarea id="tAns" class="editor answer" style="min-height:160px" placeholder="Pulsa «Hablar» y expón. Aquí aparecerá lo que dices (puedes corregirlo con el teclado).">${esc(U.draft.get(key))}</textarea>
        <div class="row"><button class="btn primary" id="tCorr">✅ He terminado, corrígeme</button><span class="muted small" id="tWords"></span></div>
        <div id="tRef"></div>`;
      $('#bk').onclick = back;
      const ta = $('#tAns');
      let fired = false;
      const go = () => { if (fired) return; fired = true; Dictado.stop(); U.draft.del(key); review(ta.value.replace(/[\s,.]*(corr[ií]geme|he terminado)[\s.!]*$/i, '').trim()); };
      ta.oninput = () => {
        U.draft.set(key, ta.value); $('#tWords').textContent = (ta.value.match(/\S+/g) || []).length + ' palabras';
        if (st.hands && /(corr[ií]geme|he terminado)[\s.!]*$/i.test(ta.value)) go();
      };
      $('#tMic').onclick = () => Dictado.toggle(ta, $('#tMic'));
      $('#tCorr').onclick = go;
      $('#tSkip').onclick = async () => { await closeSection(u); st.i++; speak(); };
      $('#tPeek').onclick = () => { const r = $('#tRef'); r.innerHTML = r.innerHTML ? '' : `<div class="card reading">${esc(u.ref)}</div>`; };
      $('#tHide') && ($('#tHide').onclick = () => { st.hide = !st.hide; speak(); });
      $('#tGuion') && ($('#tGuion').onclick = async () => {
        const b = $('#tGuion'); b.disabled = true; b.textContent = 'Creando guion…';
        try { await Tutor.makeGuion(t, u.sec); st.hide = false; speak(); } catch (e) { b.disabled = false; b.textContent = '🧭 Crear guion de este apartado'; e.aiDetail ? showAIError(e) : toast(e.message, 'bad'); }
      });
      $('#tMem') && ($('#tMem').onclick = async () => {
        if (u.sec.memoria) { st.memo = !st.memo; return speak(); }
        const m = $('#tMem'); m.disabled = true; m.textContent = 'Creando cuadro…';
        try { const fresh = await Memoria.make(t, u.sec); u.sec = fresh.sections.find(x => x.id === u.sec.id) || u.sec; st.memo = true; speak(); } catch (e) { m.disabled = false; m.textContent = '🧠 Crear cuadro de memoria'; e.aiDetail ? showAIError(e) : toast(e.message, 'bad'); }
      });
      if (st.hands && Dictado.supported()) Dictado.start(ta, $('#tMic'));
    };

    /* Paso 2: corrección hablada */
    const review = async said => {
      const u = units[st.i];
      this.root().innerHTML = this.head(u.label, '🎙 Tutor oral · corrigiendo…') + '<div class="card"><p class="muted">El tutor está escuchando tu exposición…</p></div>';
      $('#bk').onclick = back;
      const r = await Tutor.correct(this.ctx.t, u, said);
      st.results[st.i] = { u, r, said };
      const li = (a, c) => a && a.length ? `<ul class="fb-list">${a.map(x => `<li><span class="dot" style="background:${c}"></span><span>${esc(String(x))}</span></li>`).join('')}</ul>` : '';
      const col = r.nota < 5 ? 'var(--bad)' : r.nota < 7.5 ? 'var(--warn)' : 'var(--ok)';
      const last = st.i === units.length - 1;
      this.root().innerHTML = this.head(u.label, '🎙 Tutor oral · parte ' + (st.i + 1) + ' de ' + units.length) + `
        <div class="row" style="gap:12px;align-items:center;margin-bottom:8px"><div class="card stat" style="margin:0;min-width:96px"><div class="n" style="color:${col}">${(+r.nota).toFixed(1)}</div><div class="l">Nota /10</div></div>
          <div class="row wrap" style="flex:1"><button class="btn" id="tAgainVoice">🔊 Escuchar otra vez</button><button class="btn ghost" id="tVoz2">🎚 Voz del tutor</button></div></div>
        ${r.bien?.length ? `<div class="card"><h3>✅ Lo que está bien</h3>${li(r.bien, 'var(--ok)')}</div>` : ''}
        ${r.corregir?.length ? `<div class="card"><h3>✏️ Para corregir</h3>${li(r.corregir, 'var(--warn)')}</div>` : ''}
        ${r.truco ? `<div class="card callout">💡 ${esc(r.truco)}</div>` : ''}
        <details class="card"><summary>Ver lo que dijiste y tu texto</summary><p class="small"><b>Tú:</b> ${esc(said || '—')}</p><div class="reading">${esc(u.ref)}</div></details>
        ${st.hands ? '<p class="hint">Manos libres: di «siguiente» o «repetir».</p>' : ''}
        <div class="row between"><button class="btn" id="tRep">🔁 Repetir esta parte</button><button class="btn primary" id="tNext">${last ? 'Terminar ✓' : 'Siguiente parte →'}</button></div>`;
      $('#bk').onclick = back;
      const next = async () => { leave(); await closeSection(u); st.i++; speak(); };
      const rep = () => { leave(); speak(); };
      $('#tNext').onclick = next; $('#tRep').onclick = rep;
      const cmds = [[/siguiente|adelante|continuar|vale,? sigue/, next], [/repetir|otra vez|de nuevo/, rep]];
      const talk = () => Tutor.say(r.hablado || '', () => { if (st.hands) Tutor.listen(cmds); });
      $('#tAgainVoice').onclick = () => { Tutor.stopListen(); talk(); };
      $('#tVoz2').onclick = () => Tutor.panel();
      talk();
    };

    /* Al acabar el último bloque de un apartado: guarda intento y repaso espaciado */
    const closeSection = async u => {
      if (u.kind === 'indice') { const res = st.results[st.i]; if (res) await this.saveAttempt(this.ctx.t, 'Tutor oral · Índice', res.r.nota); return; }
      if (u.part !== u.parts) return;
      const mine = st.results.filter(x => x && x.u.sec.id === u.sec.id);
      if (!mine.length) return;
      const nota = +(mine.reduce((a, x) => a + x.r.nota, 0) / mine.length).toFixed(1);
      const fresh = await Temas.get(t.id); const s = fresh.sections.find(x => x.id === u.sec.id);
      if (s) { SRS.grade(s, SRS.suggest(nota), nota); await Temas.save(fresh); this.ctx.t = fresh; }
      this.ctx.ids = [u.sec.id];
      await this.saveAttempt(fresh, 'Tutor oral · ' + Temas.clean(u.sec.title), nota, { answer: mine.map(x => x.said).join('\n\n'), eval: mine.map(x => x.r) });
    };

    /* Resumen final */
    const finish = () => {
      leave();
      const done = st.results.filter(Boolean);
      const bySec = []; done.forEach(x => { const k = x.u.sec.id; let g = bySec.find(y => y.id === k); if (!g) bySec.push(g = { id: k, title: x.u.kind === 'indice' ? 'Índice' : Temas.clean(x.u.sec.title), n: [] }); g.n.push(x.r.nota); });
      bySec.forEach(g => g.avg = +(g.n.reduce((a, b) => a + b, 0) / g.n.length).toFixed(1));
      const media = bySec.length ? +(bySec.reduce((a, g) => a + g.avg, 0) / bySec.length).toFixed(1) : 0;
      const weak = bySec.filter(g => g.avg < 7).map(g => g.title);
      this.root().innerHTML = this.head(t.title, '🎙 Tutor oral · resumen') + `
        <div class="card callout">Nota media: <b>${String(media).replace('.', ',')}</b> / 10 · ${bySec.length} ${bySec.length === 1 ? 'parte trabajada' : 'partes trabajadas'}</div>
        <div class="card">${bySec.map(g => `<div class="gauge"><div class="top"><span>${esc(g.title)}</span><b>${g.avg}</b></div><div class="bar"><i style="width:${g.avg * 10}%"></i></div></div>`).join('') || '<p class="muted small">No has expuesto ninguna parte.</p>'}</div>
        ${weak.length ? `<div class="card"><b>Para repasar mañana:</b> ${esc(weak.join(' · '))}</div>` : ''}
        <div class="row wrap"><button class="btn primary" id="tAgain">🔁 Volver a empezar</button><button class="btn" id="tEnd">Volver al tema</button></div>`;
      $('#bk').onclick = back; $('#tEnd').onclick = back; $('#tAgain').onclick = () => { st.i = 0; st.results = []; speak(); };
      if (bySec.length) Tutor.say(`Has terminado. Tu nota media es ${String(media).replace('.', ',')}. ${weak.length ? 'Mañana repasa: ' + weak.join(', ') + '.' : 'Todo por encima del siete. Muy bien.'}`);
    };

    intro();
  }
});
