/* =====================================================================
   Atril · GOOGLE DRIVE (v2.12) — abrir tus archivos de Drive en Atril
   - Navegas por tu Drive (Mi unidad, Recientes, Destacados, Compartidos
     conmigo y buscador) y eliges archivos: PDF, Word, Documentos de Google,
     Presentaciones, Hojas de cálculo, texto e imágenes.
   - Se usan en: Temario (texto del tema), Supuestos (extraer de un
     documento) y Biblioteca (añadir varios a la vez).
   - Solo LECTURA (drive.readonly): Atril nunca cambia ni borra nada en Drive.
   - Necesita un «ID de cliente de OAuth» de Google (gratis, una vez):
     Ajustes → Google Drive. El ID no es secreto; la sesión dura 1 hora y
     se renueva sola al volver a usar Drive.
   ===================================================================== */
const Drive = {
  SCOPE: 'https://www.googleapis.com/auth/drive.readonly',
  API: 'https://www.googleapis.com/drive/v3',
  token: null, exp: 0, _gis: null,
  EXPORT: {
    'application/vnd.google-apps.document': ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', '.docx'],
    'application/vnd.google-apps.presentation': ['application/vnd.openxmlformats-officedocument.presentationml.presentation', '.pptx'],
    'application/vnd.google-apps.spreadsheet': ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '.xlsx']
  },
  FOLDER: 'application/vnd.google-apps.folder',

  clientId() { return ((State.settings || {}).driveClientId || (window.ATRIL_CONFIG || {}).driveClientId || '').trim(); },
  ready() { return !!this.clientId(); },
  connected() { return !!this.token && Date.now() < this.exp - 60000; },

  /* ---------- Sesión con Google ---------- */
  loadGIS() {
    if (window.google?.accounts?.oauth2) return Promise.resolve();
    if (this._gis) return this._gis;
    this._gis = new Promise((ok, ko) => {
      const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
      s.onload = () => ok(); s.onerror = () => { this._gis = null; ko(new Error('No se pudo cargar el inicio de sesión de Google. Revisa la conexión.')); };
      document.head.appendChild(s);
    });
    return this._gis;
  },
  async auth(force) {
    if (!force && this.connected()) return this.token;
    if (!this.ready()) { await this.setupHelp(); throw new Error('Falta el ID de cliente de Google (Ajustes → Google Drive).'); }
    await this.loadGIS();
    return new Promise((ok, ko) => {
      const c = google.accounts.oauth2.initTokenClient({
        client_id: this.clientId(), scope: this.SCOPE,
        callback: r => {
          if (r.error) return ko(new Error('Google no ha dado permiso: ' + (r.error_description || r.error)));
          this.token = r.access_token; this.exp = Date.now() + (+r.expires_in || 3600) * 1000;
          State.settings.driveLinked = true; State.saveSettings(); this.status(); ok(this.token);
        },
        error_callback: e => ko(new Error(e?.type === 'popup_closed' ? 'Has cerrado la ventana de Google sin conectar.' : e?.type === 'popup_failed_to_open' ? 'El navegador ha bloqueado la ventana de Google. Permite las ventanas emergentes para Atril.' : 'No se pudo conectar con Google.'))
      });
      c.requestAccessToken({ prompt: State.settings.driveLinked && !force ? '' : 'consent' });
    });
  },
  disconnect() {
    try { if (this.token && window.google?.accounts?.oauth2) google.accounts.oauth2.revoke(this.token, () => {}); } catch (e) {}
    this.token = null; this.exp = 0; State.settings.driveLinked = false; State.saveSettings(); this.status(); toast('Drive desconectado');
  },
  async get(path, params = {}, raw = false) {
    await this.auth();
    const u = new URL(this.API + path); Object.entries(params).forEach(([k, v]) => u.searchParams.set(k, v));
    let r = await fetch(u, { headers: { Authorization: 'Bearer ' + this.token } });
    if (r.status === 401) { this.token = null; await this.auth(); r = await fetch(u, { headers: { Authorization: 'Bearer ' + this.token } }); }
    if (!r.ok) { let m = ''; try { m = (await r.json()).error?.message || ''; } catch (e) {} throw new Error('Drive ha respondido ' + r.status + (m ? ': ' + m : '')); }
    return raw ? r : r.json();
  },

  /* ---------- Archivos ---------- */
  async list({ folder, q, mode }) {
    const parts = ['trashed = false'];
    if (q) parts.push(`name contains '${q.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`);
    else if (mode === 'recent') parts.push(`mimeType != '${this.FOLDER}'`);
    else if (mode === 'starred') parts.push('starred = true');
    else if (mode === 'shared') parts.push('sharedWithMe = true');
    else parts.push(`'${folder || 'root'}' in parents`);
    const r = await this.get('/files', {
      q: parts.join(' and '), pageSize: 100, supportsAllDrives: 'true', includeItemsFromAllDrives: 'true',
      orderBy: mode === 'recent' ? 'viewedByMeTime desc' : 'folder,name',
      fields: 'files(id,name,mimeType,size,modifiedTime,iconLink)'
    });
    return r.files || [];
  },
  usable(f) {
    if (f.mimeType === this.FOLDER || this.EXPORT[f.mimeType]) return true;
    return /\.(pdf|docx?|pptx|xlsx?|txt|md|csv|html?|epub|png|jpe?g|webp)$/i.test(f.name) || /^(application\/pdf|image\/|text\/)/.test(f.mimeType);
  },
  icon(f) {
    if (f.mimeType === this.FOLDER) return '📁';
    if (/pdf/.test(f.mimeType)) return '📕';
    if (/document|word/.test(f.mimeType)) return '📘';
    if (/presentation/.test(f.mimeType)) return '📙';
    if (/spreadsheet|sheet|excel/.test(f.mimeType)) return '📗';
    if (/^image\//.test(f.mimeType)) return '🖼';
    return '📄';
  },
  // Descarga un archivo como File (los de Google se convierten a Word/PowerPoint/Excel)
  async download(f) {
    const ex = this.EXPORT[f.mimeType];
    const r = ex ? await this.get('/files/' + f.id + '/export', { mimeType: ex[0] }, true) : await this.get('/files/' + f.id, { alt: 'media', supportsAllDrives: 'true' }, true);
    const blob = await r.blob();
    const name = ex && !f.name.toLowerCase().endsWith(ex[1]) ? f.name + ex[1] : f.name;
    return new File([blob], name, { type: ex ? ex[0] : (f.mimeType || blob.type) });
  },

  /* ---------- Explorador ---------- */
  // Devuelve una lista de File (vacía si se cancela)
  async pick({ multiple = false, title = 'Elegir de Google Drive' } = {}) {
    try { await this.auth(); } catch (e) { if (this.ready()) toast(e.message, 'bad'); return []; }
    const st = { mode: 'mine', path: [{ id: 'root', name: 'Mi unidad' }], q: '', files: [], sel: new Map(), loading: false };
    const html = `<div style="display:grid;gap:10px;font-size:14px;min-width:min(560px,82vw)">
        <div class="seg" id="dvTabs"><button data-m="mine" class="on">Mi unidad</button><button data-m="recent">Recientes</button><button data-m="starred">⭐</button><button data-m="shared">Compartidos</button></div>
        <input id="dvQ" placeholder="🔎 Buscar en todo tu Drive (por ejemplo, tema 34)"/>
        <div id="dvPath" class="small muted"></div>
        <div id="dvList" style="max-height:48vh;overflow:auto;display:grid;gap:4px"></div>
        <p class="small muted" id="dvSel" style="margin:0"></p></div>`;
    const p = modal(title, html, [{ label: 'Cancelar', value: false }, { label: multiple ? 'Añadir los elegidos' : 'Abrir', cls: 'primary', value: true }]);
    const paintPath = () => {
      $('#dvPath').innerHTML = st.q ? 'Resultados de «' + esc(st.q) + '»' : st.mode !== 'mine' ? '' :
        st.path.map((x, i) => `<a href="#" data-crumb="${i}" style="color:inherit">${esc(x.name)}</a>`).join(' › ');
      $$('#dvPath [data-crumb]').forEach(a => a.onclick = e => { e.preventDefault(); st.path = st.path.slice(0, +a.dataset.crumb + 1); load(); });
    };
    const paint = () => {
      const box = $('#dvList'); if (!box) return;
      if (st.loading) { box.innerHTML = '<p class="muted">Cargando…</p>'; return; }
      const files = st.files.filter(f => this.usable(f));
      box.innerHTML = files.length ? files.map(f => {
        const folder = f.mimeType === this.FOLDER; const on = st.sel.has(f.id);
        return `<button class="btn ghost" data-f="${f.id}" style="justify-content:flex-start;text-align:left;white-space:normal;${on ? 'outline:2px solid var(--brass,#d9a441)' : ''}">
          <span style="font-size:18px;margin-right:8px">${on ? '✅' : this.icon(f)}</span><span style="flex:1">${esc(f.name)}<br><small class="muted">${folder ? 'Carpeta' : (f.modifiedTime ? new Date(f.modifiedTime).toLocaleDateString('es-ES') : '')}${f.size ? ' · ' + Math.max(1, Math.round(f.size / 1024)) + ' KB' : ''}</small></span></button>`;
      }).join('') : '<p class="muted">No hay archivos que Atril pueda leer aquí.</p>';
      $$('#dvList [data-f]').forEach(b => b.onclick = () => {
        const f = st.files.find(x => x.id === b.dataset.f);
        if (f.mimeType === this.FOLDER) { st.q = ''; $('#dvQ').value = ''; st.mode = 'mine'; $$('#dvTabs button').forEach(x => x.classList.toggle('on', x.dataset.m === 'mine')); st.path.push({ id: f.id, name: f.name }); return load(); }
        if (!multiple) st.sel.clear();
        st.sel.has(f.id) ? st.sel.delete(f.id) : st.sel.set(f.id, f); paint();
        $('#dvSel').textContent = st.sel.size ? 'Elegidos: ' + [...st.sel.values()].map(x => x.name).join(' · ') : '';
      });
    };
    const load = async () => {
      st.loading = true; paint(); paintPath();
      try { st.files = await this.list({ folder: st.path[st.path.length - 1].id, q: st.q, mode: st.mode }); }
      catch (e) { st.files = []; toast(e.message, 'bad'); }
      st.loading = false; paint();
    };
    $$('#dvTabs button').forEach(b => b.onclick = () => { st.mode = b.dataset.m; st.q = ''; $('#dvQ').value = ''; if (st.mode === 'mine') st.path = st.path.slice(0, 1); $$('#dvTabs button').forEach(x => x.classList.toggle('on', x === b)); load(); });
    $('#dvQ').oninput = e => { clearTimeout(this._t); this._t = setTimeout(() => { st.q = e.target.value.trim(); load(); }, 400); };
    load();
    if (!await p || !st.sel.size) return [];
    const out = [];
    for (const f of st.sel.values()) {
      toast('Descargando ' + f.name + ' de Drive…');
      try { out.push(await this.download(f)); } catch (e) { toast('No se pudo descargar ' + f.name + ': ' + e.message, 'bad'); }
    }
    return out;
  },

  /* ---------- Ajustes ---------- */
  status() {
    const s = $('#driveStatus'); if (!s) return;
    s.innerHTML = !this.ready() ? '⚪ Sin configurar: falta el ID de cliente.' : this.connected() ? '🟢 Conectado a tu Drive (solo lectura).' : State.settings.driveLinked ? '🟡 Configurado. Se conectará cuando abras un archivo de Drive.' : '⚪ Configurado, aún sin conectar.';
    const d = $('#driveOff'); if (d) d.style.display = this.connected() || State.settings.driveLinked ? '' : 'none';
  },
  async setupHelp() {
    const origin = location.origin;
    await modal('Conectar Atril con Google Drive (una sola vez)', `<div style="font-size:14px;display:grid;gap:8px">
      <p style="margin:0">Google pide que cada app tenga su propio «ID de cliente». Es gratis y se hace una vez (unos 10 minutos, mejor desde el ordenador):</p>
      <ol style="margin:0 0 0 18px;display:grid;gap:6px">
        <li>Entra en <b>console.cloud.google.com</b> con tu cuenta de Gmail y crea un proyecto llamado <b>Atril</b>.</li>
        <li>Menú → <b>APIs y servicios → Biblioteca</b> → busca <b>Google Drive API</b> → <b>Habilitar</b>.</li>
        <li><b>Pantalla de consentimiento de OAuth</b> (o «Google Auth Platform»): tipo <b>Externo</b>, nombre Atril, tu correo. En <b>Usuarios de prueba</b> (o «Público») añade tu Gmail.</li>
        <li><b>Credenciales → Crear credenciales → ID de cliente de OAuth</b> → tipo <b>Aplicación web</b>. En <b>Orígenes de JavaScript autorizados</b> pega: <code>${esc(origin)}</code></li>
        <li>Copia el <b>ID de cliente</b> (termina en <code>.apps.googleusercontent.com</code>) y pégalo en <b>Ajustes → Google Drive</b>.</li>
      </ol>
      <p class="hint" style="margin:0">La primera vez Google avisará de que la app «no está verificada»: es normal porque es tuya. Pulsa «Continuar». Atril solo puede <b>leer</b> tu Drive; no cambia ni borra nada.</p></div>`,
      [{ label: 'Entendido', cls: 'primary', value: true }]);
  },
  bindSettings() {
    const i = $('#driveClientId'); if (!i) return;
    i.value = this.clientId();
    i.onchange = () => { State.settings.driveClientId = i.value.trim(); State.settings.driveLinked = false; this.token = null; State.saveSettings(); this.status(); toast('ID de cliente guardado', 'ok'); };
    $('#driveConnect').onclick = async () => { try { await this.auth(true); toast('Drive conectado ✓', 'ok'); } catch (e) { toast(e.message, 'bad'); } };
    $('#driveHelp').onclick = () => this.setupHelp();
    $('#driveOff').onclick = () => this.disconnect();
    $('#driveOrigin') && ($('#driveOrigin').textContent = location.origin);
    this.status();
  }
};

// Botón «Añadir desde Drive» en la Biblioteca
(() => {
  const b = $('#driveLib'); if (!b) return;
  b.onclick = async e => {
    e.stopPropagation();
    if (!State.profile) return toast('Crea un perfil primero', 'bad');
    const files = await Drive.pick({ multiple: true, title: 'Añadir a la Biblioteca desde Drive' });
    if (files.length) UI.handleFiles(files);
  };
})();
// Ajustes de Drive: cuando se muestra la pantalla
(() => { const go = UI.go.bind(UI); UI.go = v => { go(v); if (v === 'ajustes') Drive.bindSettings(); }; })();
// Precarga el inicio de sesión de Google para que la ventana no la bloquee el navegador
setTimeout(() => { try { if (Drive.ready()) Drive.loadGIS().catch(() => {}); } catch (e) {} }, 3000);
