/* =====================================================================
   ATRIL · sync.js  (v2.2)
   1) REGISTRO DE SESIONES: tabla con todo lo que entrenas (temas,
      supuestos, lectura y ensayos orales), con fecha, dispositivo,
      duración y nota. Filtros y descarga en CSV/Excel.
   2) SINCRONIZACIÓN ENTRE DISPOSITIVOS: guarda tus datos en un «gist»
      SECRETO de tu cuenta de GitHub (la misma donde publicas Atril).
      Cada dispositivo se conecta una vez con un token personal y desde
      entonces temas, supuestos, repasos, documentos y el registro se
      combinan solos (al abrir, cada 5 minutos y al cerrar).
      · La clave de la IA y el token NUNCA se suben.
      · Si dos dispositivos cambian lo mismo, gana el cambio más reciente;
        en los temas se conserva el repaso más reciente de cada apartado.
   Se apoya en DB, State, Docs, RAG, toast, modal, esc, $ y $$ de app.js.
   ===================================================================== */
'use strict';

const Sync = {
  STORES: ['temas', 'supuestos', 'attempts', 'sessions', 'docs'],
  DESC: 'Atril · sincronización (no borrar)',
  API: 'https://api.github.com',
  PART: 700000,              // tamaño máximo de cada archivo del gist (la API corta a partir de 1 MB)
  MAX_TEXT: 2500000,         // los documentos de más de ~2,5 MB de texto no se suben
  SETTINGS_KEYS: ['examDate', 'extraTime', 'examMinutes', 'supMinutes', 'normativaRef', 'studyChunk', 'voiceRate', 'voicePitch', 'voicePauses', 'ttsEngine', 'geminiVoice', 'ttsStyle', 'tutorVoice', 'tutorAIVoice', 'tutorDeviceVoice', 'tutorChunk', 'tutorHands'],
  cfg: { token: '', gistId: '', device: '', auto: true, last: 0, lastError: '' },
  _syncing: false, _dirty: false, _busy: null,

  /* ---------- configuración del dispositivo (no se exporta ni se sube) ---------- */
  guessDevice() {
    const ua = navigator.userAgent || '';
    if (/iPad|Tablet/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'Tablet';
    if (/Android|iPhone|Mobile/i.test(ua)) return 'Móvil';
    return 'Ordenador';
  },
  async loadCfg() {
    const v = (await DB.get('kv', 'sync:cfg'))?.v || {};
    this.cfg = Object.assign({ token: '', gistId: '', device: '', auto: true, last: 0, lastError: '' }, v);
    if (!this.cfg.device) { this.cfg.device = this.guessDevice(); await this.saveCfg(); }
  },
  async saveCfg() { await this._raw.put('kv', { k: 'sync:cfg', v: this.cfg }); },
  device() { return this.cfg.device || this.guessDevice(); },
  ready() { return !!this.cfg.token; },

  /* ---------- marcas de cambio y borrados (para combinar bien) ---------- */
  ts(r) { return r ? (r._mod || r.updated || r.ended || r.at || r.added || r.created || r.started || 0) : 0; },
  patchDB() {
    if (this._raw) return;
    this._raw = { put: DB.put.bind(DB), del: DB.del.bind(DB) };
    const self = this;
    DB.put = async function (store, val) {
      if (!self._syncing && val && typeof val === 'object') {
        if (self.STORES.includes(store)) { val._mod = Date.now(); self.markDirty(); }
        if ((store === 'attempts' || store === 'sessions') && !val.device) val.device = self.device();
        if (store === 'texts') self.markDirty();
      }
      return self._raw.put(store, val);
    };
    DB.del = async function (store, key) {
      if (!self._syncing && self.STORES.includes(store)) await self.tomb(store, key);
      return self._raw.del(store, key);
    };
    const save = State.saveSettings.bind(State);
    State.saveSettings = async function () {
      await save();
      if (!self._syncing && State.profile) { await self._raw.put('kv', { k: 'sync:smod:' + State.profile.id, v: Date.now() }); self.markDirty(); }
    };
  },
  async tombs() { return (await DB.get('kv', 'sync:tombs'))?.v || []; },
  async tomb(store, id) {
    const list = (await this.tombs()).filter(t => !(t.s === store && t.id === id));
    list.push({ s: store, id, at: Date.now() });
    const cut = Date.now() - 120 * 86400000;           // se olvidan a los 4 meses
    await this._raw.put('kv', { k: 'sync:tombs', v: list.filter(t => t.at > cut) });
    this.markDirty();
  },
  markDirty() { this._dirty = true; },

  /* ---------- GitHub Gist ---------- */
  async gh(path, opt = {}) {
    const r = await fetch(this.API + path, { ...opt, headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + this.cfg.token, 'Content-Type': 'application/json', ...(opt.headers || {}) } });
    if (r.status === 401) throw new Error('El token no es válido o ha caducado. Crea uno nuevo (permiso «gist»).');
    if (r.status === 403 || r.status === 404) {
      const t = (await r.text()).slice(0, 200);
      if (r.status === 404 && path.startsWith('/gists/')) { const e = new Error('gist-not-found'); e.code = 404; throw e; }
      throw new Error('GitHub ' + r.status + ': ' + t + ' (¿el token tiene el permiso «gist»?)');
    }
    if (!r.ok) throw new Error('GitHub ' + r.status + ': ' + (await r.text()).slice(0, 200));
    return r.status === 204 ? null : r.json();
  },
  async findGist() {
    for (let page = 1; page <= 5; page++) {
      const list = await this.gh('/gists?per_page=100&page=' + page);
      const g = list.find(x => x.description === this.DESC);
      if (g) return g.id;
      if (list.length < 100) break;
    }
    return null;
  },
  async createGist(payloadFiles) {
    const g = await this.gh('/gists', { method: 'POST', body: JSON.stringify({ description: this.DESC, public: false, files: payloadFiles }) });
    return g.id;
  },
  async readRemote() {
    if (!this.cfg.gistId) this.cfg.gistId = (await this.findGist()) || '';
    if (!this.cfg.gistId) return { gist: null, data: null };
    let g;
    try { g = await this.gh('/gists/' + this.cfg.gistId); }
    catch (e) { if (e.code === 404) { this.cfg.gistId = (await this.findGist()) || ''; if (!this.cfg.gistId) return { gist: null, data: null }; g = await this.gh('/gists/' + this.cfg.gistId); } else throw e; }
    // junta las partes atril-<n>.json
    const names = Object.keys(g.files).filter(n => /^atril-\d+\.json$/.test(n)).sort((a, b) => parseInt(a.slice(6)) - parseInt(b.slice(6)));
    let txt = '';
    for (const n of names) {
      const f = g.files[n];
      txt += f.truncated ? await (await fetch(f.raw_url)).text() : f.content;
    }
    let data = null; try { data = txt ? JSON.parse(txt) : null; } catch (e) { throw new Error('Los datos de la nube están dañados (' + e.message + ').'); }
    return { gist: g, data, txt };
  },
  split(txt) { const out = []; for (let i = 0; i < txt.length; i += this.PART) out.push(txt.slice(i, i + this.PART)); return out.length ? out : ['{}']; },

  /* ---------- datos locales del perfil activo ---------- */
  async localData() {
    const pid = State.profile.id, d = { stores: {}, texts: {} };
    for (const st of this.STORES) d.stores[st] = await DB.byIndex(st, 'profile', pid);
    for (const doc of d.stores.docs) { const t = await DB.get('texts', doc.id); if (t) d.texts[doc.id] = t.text; }
    const s = {}; this.SETTINGS_KEYS.forEach(k => { if (State.settings[k] !== undefined) s[k] = State.settings[k]; });
    d.settings = { v: s, mod: (await DB.get('kv', 'sync:smod:' + pid))?.v || 0 };
    d.tombs = await this.tombs();
    return d;
  },
  clean(r) { const x = { ...r }; delete x.profileId; if (x.vec) delete x.vec; return x; },
  // combina dos versiones de un tema conservando el repaso más reciente de cada apartado
  mergeTema(a, b) {
    const [win, lose] = this.ts(a) >= this.ts(b) ? [a, b] : [b, a];
    const out = JSON.parse(JSON.stringify(win));
    const other = Object.fromEntries((lose.sections || []).map(s => [s.id, s]));
    const key = r => r ? (r.last || '') + '|' + String((r.history || []).length).padStart(4, '0') : '';
    (out.sections || []).forEach(s => { const o = other[s.id]; if (o?.srs && key(o.srs) > key(s.srs)) s.srs = o.srs; });
    return out;
  },
  merge(local, remote) {
    const tombs = new Map();
    for (const t of [...(local.tombs || []), ...(remote?.tombs || [])]) { const k = t.s + ':' + t.id; if (!tombs.has(k) || tombs.get(k).at < t.at) tombs.set(k, t); }
    const out = { app: 'atril-sync', v: 1, updated: Date.now(), by: this.device(), profileName: State.profile.name, stores: {}, texts: {}, tombs: [...tombs.values()] };
    for (const st of this.STORES) {
      const map = new Map();
      for (const r of (remote?.stores?.[st] || [])) map.set(r.id, r);
      for (const r0 of (local.stores[st] || [])) {
        const r = this.clean(r0), o = map.get(r.id);
        if (!o) map.set(r.id, r);
        else if (st === 'temas') map.set(r.id, this.mergeTema(r, o));
        else if (this.ts(r) >= this.ts(o)) map.set(r.id, r);
      }
      for (const [id, r] of map) { const t = tombs.get(st + ':' + id); if (t && t.at >= this.ts(r)) map.delete(id); }
      out.stores[st] = [...map.values()];
    }
    // textos de los documentos (solo los que existen y no son enormes)
    const rt = remote?.texts || {};
    for (const doc of out.stores.docs) {
      const t = local.texts[doc.id] ?? rt[doc.id];
      if (t != null && t.length <= this.MAX_TEXT) out.texts[doc.id] = t;
    }
    out.stores.docs = out.stores.docs.filter(d => out.texts[d.id] != null);
    // ajustes del examen: gana el más reciente
    const rs = remote?.settings || { v: {}, mod: 0 };
    out.settings = (local.settings.mod >= rs.mod) ? local.settings : rs;
    return out;
  },
  // aplica a este dispositivo lo que ha cambiado en la nube
  async apply(merged, local) {
    const pid = State.profile.id; let changes = 0; const newDocs = [];
    this._syncing = true;
    try {
      for (const st of this.STORES) {
        const loc = new Map((local.stores[st] || []).map(r => [r.id, r]));
        for (const r of merged.stores[st]) {
          const l = loc.get(r.id);
          const same = l && JSON.stringify(this.clean(l)) === JSON.stringify(r);
          if (same) continue;
          const rec = { ...r, profileId: pid };
          if (st === 'docs' && l) { rec.indexed = l.indexed; rec.chunkCount = l.chunkCount; rec.vector = l.vector; }
          if (st === 'docs' && !l) { rec.indexed = false; rec.chunkCount = 0; newDocs.push(rec); }
          await this._raw.put(st, rec); changes++;
        }
        const keep = new Set(merged.stores[st].map(r => r.id));
        for (const [id] of loc) if (!keep.has(id) && merged.tombs.some(t => t.s === st && t.id === id)) {
          await this._raw.del(st, id); changes++;
          if (st === 'docs') { await this._raw.del('texts', id); for (const c of await DB.byIndex('chunks', 'doc', id)) await this._raw.del('chunks', c.id); }
        }
      }
      for (const [docId, text] of Object.entries(merged.texts)) if (local.texts[docId] !== text) await this._raw.put('texts', { docId, text });
      await this._raw.put('kv', { k: 'sync:tombs', v: merged.tombs });
      if (merged.settings.mod > local.settings.mod) {
        Object.assign(State.settings, merged.settings.v);
        await State.saveSettings(); await this._raw.put('kv', { k: 'sync:smod:' + pid, v: merged.settings.mod });
      }
    } finally { this._syncing = false; }
    // indexa en segundo plano los documentos que llegan de otro dispositivo
    for (const d of newDocs) RAG.index(d, merged.texts[d.id] || '').catch(e => console.warn(e));
    return changes;
  },

  /* ---------- ciclo completo ---------- */
  async run({ quiet = false } = {}) {
    if (!this.ready() || !State.profile) return;
    if (this._busy) return this._busy;
    this._busy = (async () => {
      this.status('Sincronizando…');
      try {
        this._dirty = false;
        const { data: remote, txt: remoteTxt } = await this.readRemote();
        const local = await this.localData();
        const merged = this.merge(local, remote);
        const changes = await this.apply(merged, local);
        // sube solo si hay algo distinto
        const body = JSON.stringify({ ...merged, updated: 0 });
        const remoteBody = remote ? JSON.stringify({ ...remote, updated: 0, by: merged.by, profileName: merged.profileName }) : '';
        if (body !== remoteBody) {
          const parts = this.split(JSON.stringify(merged));
          const files = {}; parts.forEach((p, i) => files['atril-' + i + '.json'] = { content: p });
          if (!this.cfg.gistId) { files['LEEME.md'] = { content: 'Datos de sincronización de la app Atril. No edites ni borres este gist.' }; this.cfg.gistId = await this.createGist(files); }
          else {
            const g = await this.gh('/gists/' + this.cfg.gistId);
            Object.keys(g.files).filter(n => /^atril-\d+\.json$/.test(n) && !files[n]).forEach(n => files[n] = null);   // partes sobrantes
            await this.gh('/gists/' + this.cfg.gistId, { method: 'PATCH', body: JSON.stringify({ files }) });
          }
        }
        this.cfg.last = Date.now(); this.cfg.lastError = ''; await this.saveCfg();
        this.status('Sincronizado ' + this.when(this.cfg.last) + (changes ? ' · ' + changes + ' cambios recibidos' : ''));
        if (changes) { if (!quiet) toast('Sincronizado: ' + changes + ' cambios de otros dispositivos ✓', 'ok'); this.refreshView(); }
        else if (!quiet) toast('Sincronizado ✓', 'ok');
      } catch (e) {
        console.warn(e); this.cfg.lastError = e.message; await this.saveCfg();
        this.status('⚠️ ' + e.message);
        if (!quiet) toast('No se pudo sincronizar: ' + e.message, 'bad');
      } finally { this._busy = null; }
    })();
    return this._busy;
  },
  refreshView() {
    const v = $('.view.active')?.id?.replace('view-', '');
    // no interrumpe un entrenamiento en curso
    if (v === 'inicio' || v === 'stats' || v === 'biblioteca') UI.go(v);
    else if ((v === 'temario' || v === 'supuestos') && !$('#bk')) UI.go(v);
    if (v === 'stats') Registro.render();
  },
  when(t) { if (!t) return 'nunca'; const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'ahora mismo' : m < 60 ? 'hace ' + m + ' min' : new Date(t).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); },
  status(msg) { $$('.sync-status').forEach(x => x.textContent = msg); },

  /* ---------- interfaz en Ajustes ---------- */
  renderSettings() {
    let card = $('#syncCard');
    if (!card) {
      const host = $('#view-ajustes'); if (!host) return;
      card = el('div', { class: 'card', id: 'syncCard' });
      const first = host.querySelector('.card'); host.insertBefore(card, first);
    }
    const c = this.cfg;
    card.innerHTML = `<h3>☁️ Sincronizar entre dispositivos</h3>
      <p class="hint">Así tienes los mismos temas, supuestos, repasos y registro de sesiones en el móvil, la tablet y el ordenador. Se guardan en un <b>gist secreto</b> de tu cuenta de GitHub (la misma de Atril). La clave de la IA no se sube. No guardes datos de alumnado en Atril.</p>
      <div class="grid cols-2 tight">
        <div class="field"><label>Nombre de este dispositivo</label><input id="syDev" value="${esc(c.device)}" placeholder="Móvil, Portátil casa, Ordenador cole…"/></div>
        <div class="field"><label>Token de GitHub (permiso «gist»)</label><input type="password" id="syTok" value="${c.token ? '••••••••••••' : ''}" placeholder="ghp_…" autocomplete="off"/></div>
      </div>
      <details style="margin-bottom:12px"><summary class="small" style="cursor:pointer">Cómo conseguir el token (solo una vez, 2 minutos)</summary>
        <ol class="small" style="line-height:1.7;margin:8px 0 0 18px">
          <li>Abre <a href="https://github.com/settings/tokens/new?scopes=gist&description=Atril%20sincronizacion" target="_blank" rel="noopener">github.com/settings/tokens/new</a> (entra con tu cuenta de GitHub).</li>
          <li>En <b>Expiration</b> elige «No expiration» o una fecha posterior al examen.</li>
          <li>Deja marcada solo la casilla <b>gist</b> y pulsa <b>Generate token</b>.</li>
          <li>Copia el código (empieza por <code>ghp_</code>) y pégalo aquí. Haz lo mismo en cada dispositivo: puedes usar el mismo token o crear uno por dispositivo.</li>
        </ol></details>
      <label class="chk" style="margin-bottom:12px"><input type="checkbox" id="syAuto" ${c.auto ? 'checked' : ''}/> Sincronizar automáticamente (al abrir, cada 5 minutos si hay cambios y al salir)</label>
      <div class="row wrap"><button class="btn primary" id="syGo">${c.token ? '🔄 Sincronizar ahora' : 'Conectar y sincronizar'}</button>${c.token ? '<button class="btn ghost danger" id="syOff">Desconectar este dispositivo</button>' : ''}</div>
      <p class="small muted sync-status" style="margin-top:10px">${c.token ? (c.lastError ? '⚠️ ' + esc(c.lastError) : 'Última sincronización: ' + this.when(c.last)) : 'Sin conectar.'}</p>`;
    $('#syDev').onchange = async e => { this.cfg.device = e.target.value.trim() || this.guessDevice(); await this.saveCfg(); toast('Nombre guardado', 'ok'); };
    $('#syAuto').onchange = async e => { this.cfg.auto = e.target.checked; await this.saveCfg(); };
    $('#syGo').onclick = async () => {
      const tok = $('#syTok').value.trim();
      if (tok && !/^•+$/.test(tok)) { this.cfg.token = tok; this.cfg.gistId = ''; await this.saveCfg(); }
      if (!this.cfg.token) return toast('Pega primero el token de GitHub', 'bad');
      const b = $('#syGo'); b.disabled = true; b.textContent = 'Sincronizando…';
      await this.run(); this.renderSettings();
    };
    $('#syOff') && ($('#syOff').onclick = async () => {
      if (!await modal('Desconectar', '<p style="font-size:14px">Este dispositivo dejará de sincronizar. Tus datos siguen aquí y en la nube.</p>', [{ label: 'Cancelar', value: false }, { label: 'Desconectar', cls: 'danger', value: true }])) return;
      this.cfg.token = ''; this.cfg.gistId = ''; await this.saveCfg(); this.renderSettings();
    });
  },

  async init() {
    this.patchDB(); await this.loadCfg(); this.renderSettings();
    if (this.ready() && this.cfg.auto) setTimeout(() => this.run({ quiet: true }), 2500);
    setInterval(() => { if (this.ready() && this.cfg.auto && this._dirty) this.run({ quiet: true }); }, 5 * 60000);
    document.addEventListener('visibilitychange', () => {
      if (!this.ready() || !this.cfg.auto) return;
      if (document.visibilityState === 'hidden' && this._dirty) this.run({ quiet: true });
      if (document.visibilityState === 'visible' && Date.now() - this.cfg.last > 60000) this.run({ quiet: true });
    });
  }
};

/* =====================================================================
   REGISTRO DE SESIONES (en Progreso)
   ===================================================================== */
const Registro = {
  f: { period: '30', device: '', kind: '' },
  async rows() {
    const pid = State.profile.id;
    const temas = Object.fromEntries((await DB.byIndex('temas', 'profile', pid)).map(t => [t.id, (t.num ? t.num + '. ' : '') + t.title]));
    const sups = Object.fromEntries((await DB.byIndex('supuestos', 'profile', pid)).map(s => [s.id, s.title]));
    const out = [];
    for (const a of await DB.byIndex('attempts', 'profile', pid)) out.push({
      at: a.at, device: a.device || '—', kind: a.kind === 'supuesto' ? 'Supuesto' : 'Tema',
      item: a.itemTitle || temas[a.itemId] || sups[a.itemId] || '(eliminado)', act: a.label || '', parts: (a.apartados || []).join(' · '),
      min: a.durationSec ? +(a.durationSec / 60).toFixed(1) : null, score: a.score ?? null
    });
    for (const s of await DB.byIndex('sessions', 'profile', pid)) out.push({
      at: s.started, device: s.device || '—', kind: 'Oral', item: s.topic || s.modeName || 'Ensayo oral', act: s.modeName || 'Ensayo oral', parts: '',
      min: s.metrics?.durationMin ?? null, score: s.feedback?.global ?? null
    });
    return out.sort((a, b) => b.at - a.at);
  },
  filter(rows) {
    const f = this.f, from = f.period === 'all' ? 0 : Date.now() - (+f.period) * 86400000;
    return rows.filter(r => r.at >= from && (!f.device || r.device === f.device) && (!f.kind || r.kind === f.kind));
  },
  async render() {
    if (!State.profile) return;
    let box = $('#registroCard');
    if (!box) { const host = $('#studyStats'); if (!host) return; box = el('div', { class: 'card', id: 'registroCard' }); host.parentNode.insertBefore(box, host); }
    const all = await this.rows(); const rows = this.filter(all);
    const devices = [...new Set(all.map(r => r.device))].filter(Boolean);
    const totMin = rows.reduce((a, r) => a + (r.min || 0), 0);
    const days = new Set(rows.map(r => new Date(r.at).toDateString())).size;
    const byDev = {}; rows.forEach(r => byDev[r.device] = (byDev[r.device] || 0) + (r.min || 0));
    const fmt = t => new Date(t).toLocaleDateString('es-ES', { weekday: 'short', day: '2-digit', month: '2-digit' });
    const hr = t => new Date(t).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
    const f = this.f;
    box.innerHTML = `<div class="row between wrap"><h3>🗒 Registro de sesiones</h3><span class="small muted sync-status">${Sync.ready() ? 'Última sincronización: ' + Sync.when(Sync.cfg.last) : 'Solo este dispositivo · conecta la sincronización en Ajustes'}</span></div>
      <div class="row wrap" style="margin:10px 0">
        <select id="rgP" style="width:auto">${[['7', 'Últimos 7 días'], ['30', 'Últimos 30 días'], ['90', 'Últimos 3 meses'], ['all', 'Todo']].map(([v, l]) => `<option value="${v}" ${f.period === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
        <select id="rgD" style="width:auto"><option value="">Todos los dispositivos</option>${devices.map(d => `<option ${f.device === d ? 'selected' : ''}>${esc(d)}</option>`).join('')}</select>
        <select id="rgK" style="width:auto"><option value="">Todo</option>${['Tema', 'Supuesto', 'Oral'].map(k => `<option ${f.kind === k ? 'selected' : ''}>${k}</option>`).join('')}</select>
        <button class="btn sm" id="rgCsv">⬇️ Descargar (Excel/CSV)</button>
        ${Sync.ready() ? '<button class="btn sm" id="rgSync">🔄 Sincronizar</button>' : '<button class="btn sm ghost" id="rgCfg">☁️ Activar en varios dispositivos</button>'}
      </div>
      <div class="grid cols-4 tight" style="margin-bottom:10px">
        ${[['Sesiones', rows.length], ['Tiempo total', Math.floor(totMin / 60) + ' h ' + Math.round(totMin % 60) + ' min'], ['Días con estudio', days], ['Media por día', days ? Math.round(totMin / days) + ' min' : '—']].map(([l, n]) => `<div class="card stat" style="margin:0"><div class="n">${n}</div><div class="l">${l}</div></div>`).join('')}
      </div>
      ${Object.keys(byDev).length > 1 ? `<p class="small muted">Por dispositivo: ${Object.entries(byDev).map(([d, m]) => esc(d) + ' ' + Math.round(m) + ' min').join(' · ')}</p>` : ''}
      ${rows.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Día</th><th>Hora</th><th>Dispositivo</th><th>Tipo</th><th>Tema / supuesto</th><th>Actividad</th><th>Apartados</th><th>Min</th><th>Nota</th></tr></thead><tbody>
        ${rows.slice(0, 300).map(r => `<tr><td>${fmt(r.at)}</td><td>${hr(r.at)}</td><td>${esc(r.device)}</td><td>${r.kind}</td><td>${esc(r.item)}</td><td>${esc(r.act)}</td><td class="small">${esc(r.parts.slice(0, 120))}</td><td>${r.min != null ? Math.round(r.min) : ''}</td><td>${r.score != null ? (+r.score).toFixed(1) : ''}</td></tr>`).join('')}
      </tbody></table></div>${rows.length > 300 ? '<p class="small muted">Se muestran las 300 más recientes; la descarga las incluye todas.</p>' : ''}`
        : '<div class="empty">Aún no hay sesiones en este periodo. Cada vez que estudies, hagas huecos, recuerdes, simulacros, supuestos o ensayos orales, quedará apuntado aquí.</div>'}`;
    $('#rgP').onchange = e => { f.period = e.target.value; this.render(); };
    $('#rgD').onchange = e => { f.device = e.target.value; this.render(); };
    $('#rgK').onchange = e => { f.kind = e.target.value; this.render(); };
    $('#rgCsv').onclick = () => this.csv(rows);
    $('#rgSync') && ($('#rgSync').onclick = async () => { await Sync.run(); this.render(); });
    $('#rgCfg') && ($('#rgCfg').onclick = () => UI.go('ajustes'));
  },
  csv(rows) {
    const q = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
    const head = ['Fecha', 'Hora', 'Dispositivo', 'Tipo', 'Tema o supuesto', 'Actividad', 'Apartados', 'Minutos', 'Nota'];
    const lines = rows.map(r => { const d = new Date(r.at); return [d.toLocaleDateString('es-ES'), d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }), r.device, r.kind, r.item, r.act, r.parts, r.min != null ? String(Math.round(r.min)) : '', r.score != null ? String(r.score).replace('.', ',') : ''].map(q).join(';'); });
    const blob = new Blob(['﻿' + [head.map(q).join(';'), ...lines].join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = el('a', { href: URL.createObjectURL(blob), download: 'atril-registro-sesiones-' + new Date().toISOString().slice(0, 10) + '.csv' });
    document.body.appendChild(a); a.click(); a.remove();
  }
};

/* ---------- arranque: se engancha a la app sin tocar su flujo ---------- */
(function () {
  const css = document.createElement('style');
  css.textContent = `.tbl-wrap{overflow-x:auto;-webkit-overflow-scrolling:touch;border:1px solid var(--line);border-radius:10px}
  .tbl{width:100%;border-collapse:collapse;font-size:.88em;min-width:720px}
  .tbl th,.tbl td{padding:8px 10px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}
  .tbl th{position:sticky;top:0;background:var(--panel-2);font-weight:600}
  .tbl tr:nth-child(even) td{background:color-mix(in srgb,var(--panel-2) 45%,transparent)}`;
  document.head.appendChild(css);
  const go = UI.go.bind(UI);
  UI.go = function (view) { go(view); if (view === 'stats') Registro.render(); if (view === 'ajustes') Sync.renderSettings(); };
  const start = () => { const wait = setInterval(() => { if (State.profile) { clearInterval(wait); Sync.init().catch(e => console.warn(e)); } }, 200); };
  if (document.readyState === 'loading') window.addEventListener('DOMContentLoaded', start); else start();
})();
Object.assign(window, { Sync, Registro });
