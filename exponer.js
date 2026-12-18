/* =====================================================================
   Atril · EXPONER TEMAS (v2.10) — exposición oral de temas por epígrafes
   - Pantalla propia en el menú («🎤 Exponer temas»), sin entrar en cada tema.
   - Cada tema aparece dividido en sus epígrafes: los subapartados (2.1, 2.2…)
     se agrupan bajo su epígrafe principal (2.).
   - Puedes exponer un epígrafe entero (con todos sus subapartados seguidos),
     un subapartado suelto, varios marcados o el tema entero empezando por el
     índice. La exposición la hace el 🎙 Tutor oral (corrección en voz alta).
   - Al terminar, «← Exponer temas» te devuelve aquí.
   ===================================================================== */
const Exponer = {
  open: {},
  root() { return $('#exponerRoot'); },

  // Agrupa los apartados por el número de su epígrafe principal
  groups(t) {
    const out = []; let cur = null;
    (t.sections || []).forEach(s => {
      const m = (s.title || '').match(/^\s*(\d{1,2})(?:\.\d{1,2})*[.)\-]?\s+/);
      const n = m ? m[1] : null;
      if (n && cur && cur.n === n) { cur.secs.push(s); return; }
      cur = { n, head: s, secs: [s] }; out.push(cur);
    });
    return out;
  },
  short(s) { const m = (s.title || '').match(/^\s*\d{1,2}(\.\d{1,2})+/); const c = Temas.clean(s.title); return m ? m[0].trim() + ' ' + (c.length > 26 ? c.slice(0, 26) + '…' : c) : (c.length > 30 ? c.slice(0, 30) + '…' : c); },
  // Un epígrafe que solo es título (sin texto propio) no se expone: se pasa a sus subapartados
  ids(gr) { const ok = gr.secs.filter(s => !(gr.secs.length > 1 && s === gr.head && this.words(s) < 15)); return (ok.length ? ok : gr.secs).map(s => s.id); },
  words(s) { return ((s.text || '').match(/\S+/g) || []).length; },
  mins(secs) { const m = secs.reduce((a, s) => a + (+s.minutes || 0), 0); return m ? m + '′' : ''; },

  async render() {
    const r = this.root(); if (!r) return;
    const temas = (await Temas.list()).filter(t => (t.sections || []).length);
    const sel = temas.filter(t => t.selected); const list = sel.length ? [...sel, ...temas.filter(t => !t.selected)] : temas;
    if (!list.length) {
      r.innerHTML = `<div class="empty">Aún no hay temas con apartados. Ve a <b>📚 Temario → + Nuevo tema</b> y sube el Word o PDF del tema: la app lo divide en epígrafes y aquí podrás exponerlo.</div>`;
      return;
    }
    r.innerHTML = `
      <div class="card"><p style="margin:0">Elige un tema y expón en voz alta <b>un epígrafe</b>, <b>un subapartado</b> o <b>el tema entero</b>. Al acabar cada parte, el tutor te dice qué está bien, qué corregir y un truco para memorizar, en voz alta.</p>
        <p class="hint" style="margin:8px 0 0">Días de poca energía: un solo epígrafe basta. Cada exposición queda en el registro de sesiones y en el repaso espaciado.</p></div>
      <div class="toolbar"><input id="expSearch" placeholder="Buscar tema…" value="${esc(this._q || '')}"/><button class="btn ghost" id="expWords">📒 Mis palabras fijas</button></div>
      <div id="expList" style="display:grid;gap:12px;grid-template-columns:minmax(0,1fr)"></div>
      <style>#expList .card{min-width:0;overflow:hidden}#expList .btn{white-space:normal;text-align:left;max-width:100%}#expList b{overflow-wrap:anywhere}</style>`;
    $('#expWords').onclick = () => Memoria.words();
    $('#expSearch').oninput = e => { this._q = e.target.value; this.paint(list); };
    this.paint(list);
  },

  paint(list) {
    const q = U.norm(this._q || '');
    const shown = list.filter(t => !q || U.norm((t.num || '') + ' ' + t.title).includes(q));
    const box = $('#expList'); if (!box) return;
    box.innerHTML = shown.map(t => {
      const g = this.groups(t); const isOpen = this.open[t.id] || shown.length === 1;
      return `<div class="card" data-t="${t.id}">
        <button class="row between exp-head" data-toggle="${t.id}" style="width:100%;background:none;border:0;padding:0;text-align:left;cursor:pointer;color:inherit">
          <span><span class="small muted">${t.num ? 'Tema ' + esc(t.num) : 'Tema'}${t.selected ? ' ★' : ''} · ${g.length} epígrafes</span><br><b>${esc(t.title)}</b></span>
          <span style="font-size:20px">${isOpen ? '▾' : '▸'}</span></button>
        ${isOpen ? `<div style="display:grid;gap:8px;margin-top:12px">
          <button class="btn primary" data-all="${t.id}">🎙 Exponer el tema entero (empieza por el índice)</button>
          <button class="btn" data-memall="${t.id}">🧠 Cuadros de memoria de todo el tema (reglas y legislación Campayo)</button>
          ${g.map((gr, gi) => {
            const st = SRS.status(gr.head); const multi = gr.secs.length > 1;
            return `<div style="border:1px solid var(--line, #ddd);border-radius:10px;padding:10px">
              <div class="row between" style="gap:8px;align-items:flex-start">
                <label class="row" style="gap:8px;align-items:flex-start;flex:1"><input type="checkbox" data-pick="${this.ids(gr).join(',')}"/>
                  <span><b>${esc(gr.head.title)}</b><br><small class="muted">${multi ? this.ids(gr).length + ' partes · ' : ''}${gr.secs.reduce((a, s) => a + this.words(s), 0)} palabras${this.mins(gr.secs) ? ' · ' + this.mins(gr.secs) : ''}</small></span></label>
                <span class="pill" style="border-color:${st.c};color:${st.c};white-space:nowrap">${st.t}</span></div>
              <div class="row wrap" style="gap:6px;margin-top:8px">
                <button class="btn sm" data-go="${t.id}" data-ids="${this.ids(gr).join(',')}">🎙 Exponer ${multi ? 'el epígrafe entero' : 'este epígrafe'}</button>
                <button class="btn ghost sm" data-mem="${t.id}" data-ids="${this.ids(gr).join(',')}" data-title="${esc(Temas.clean(gr.head.title))}">🧠 ${gr.secs.some(s => s.memoria) ? 'Cuadro de memoria' : 'Crear cuadro'}</button>
                ${multi ? gr.secs.filter(s => !(s === gr.head && this.words(s) < 15)).map(s => `<button class="btn ghost sm" data-go="${t.id}" data-ids="${s.id}">${esc(this.short(s))}</button>`).join('') : ''}
              </div></div>`;
          }).join('')}
          <button class="btn" data-picked="${t.id}">🎙 Exponer los epígrafes marcados</button>
        </div>` : ''}</div>`;
    }).join('') || '<p class="muted">Ningún tema coincide con la búsqueda.</p>';

    $$('[data-toggle]', box).forEach(b => b.onclick = () => { const id = b.dataset.toggle; this.open[id] = !this.open[id]; this.paint(list); });
    $$('[data-all]', box).forEach(b => b.onclick = () => this.go(b.dataset.all, []));
    $$('[data-go]', box).forEach(b => b.onclick = () => this.go(b.dataset.go, b.dataset.ids.split(',')));
    $$('[data-mem]', box).forEach(b => b.onclick = async () => { await Memoria.show(b.dataset.mem, b.dataset.ids.split(','), b.dataset.title); this.render(); });
    $$('[data-memall]', box).forEach(b => b.onclick = async () => { const t = await Temas.get(b.dataset.memall); await Memoria.show(t.id, t.sections.map(s => s.id), 'Tema ' + (t.num || '') + ' · cuadros de memoria'); this.render(); });
    $$('[data-picked]', box).forEach(b => b.onclick = () => {
      const card = b.closest('[data-t]');
      const ids = $$('[data-pick]', card).filter(x => x.checked).flatMap(x => x.dataset.pick.split(','));
      if (!ids.length) return toast('Marca al menos un epígrafe', 'bad');
      this.go(b.dataset.picked, ids);
    });
  },

  async go(id, ids) {
    const t = await Temas.get(id); if (!t) return this.render();
    // ids vacío = tema entero; el tutor añade el índice al principio
    const all = !ids.length ? t.sections.map(s => s.id) : ids;
    Entreno._from = 'exponer';
    await Entreno.start(t, 'tutor', all);
  }
};

// Engancha la pantalla al menú sin tocar la navegación existente
(() => {
  const go = UI.go.bind(UI);
  UI.go = v => { go(v); if (v === 'exponer') Exponer.render(); };
})();
