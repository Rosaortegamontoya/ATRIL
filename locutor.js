/* =====================================================================
   Atril · LOCUTOR (v2.6) — lectura en voz alta con voces, velocidad y prosodia
   - Voz del móvil: gratis y sin conexión. Se clasifican las voces en femeninas
     y masculinas; se añade entonación (títulos, preguntas, enumeraciones),
     pausas naturales y lectura correcta de normas y abreviaturas.
   - Voz IA (Gemini): voces naturales con estilo de lectura (docente, narradora…).
     Usa tu misma clave de Gemini. Guarda el audio para no gastar cuota al repetir.
   Sustituye el funcionamiento del «Lector» de estudio.js manteniendo su uso:
   Lector.read(texto, alTerminar) y Lector.stop().
   ===================================================================== */
const Locutor = {
  /* ---------- Catálogo de voces IA (Gemini TTS) ---------- */
  GEMINI_VOICES: {
    f: [['Kore', 'firme y clara'], ['Aoede', 'cercana y ligera'], ['Sulafat', 'cálida'], ['Leda', 'joven y viva'], ['Despina', 'suave y amable'], ['Vindemiatrix', 'serena'], ['Gacrux', 'madura'], ['Laomedeia', 'alegre']],
    m: [['Charon', 'explicativo, de profesor'], ['Orus', 'firme'], ['Iapetus', 'claro'], ['Puck', 'animado'], ['Achird', 'cercano'], ['Sadaltager', 'experto'], ['Algieba', 'suave'], ['Fenrir', 'enérgico']]
  },
  STYLES: {
    docente: ['👩‍🏫 Docente cercana', 'Lee como una profesora experta que explica a una opositora: entonación viva y variada, cálida, subrayando con la voz los conceptos clave, las normas y las cifras, con pausas naturales en comas y puntos.'],
    narradora: ['🎙 Narradora serena', 'Lee como una narradora de audiolibro: voz serena y envolvente, entonación natural y expresiva, pausas amplias entre ideas.'],
    motivadora: ['⚡ Con energía', 'Lee con energía y entusiasmo, como quien motiva a estudiar: ritmo dinámico, entonación muy expresiva y énfasis en las ideas importantes.'],
    tribunal: ['⚖️ Exposición ante tribunal', 'Lee como una opositora brillante exponiendo ante el tribunal: segura, formal, clara, con pausas estratégicas y énfasis en la normativa.']
  },
  PAUSES: { cortas: 0.6, normales: 1, largas: 1.7 },
  PITCH: { grave: 0.82, medio: 1, agudo: 1.12 },

  s() { return State.settings || {}; },
  rate() { return +(this.s().voiceRate || 1); },
  engine() { return this.s().ttsEngine === 'gemini' && this.s().apiKey && this.s().provider === 'gemini' ? 'gemini' : 'device'; },

  /* ---------- Voces del dispositivo, clasificadas ---------- */
  gender(v) {
    const n = (v.name + ' ' + (v.voiceURI || '')).toLowerCase();
    const code = n.match(/x-(e[a-z]{2})/);
    if (code) return { eea: 'f', eec: 'f', eed: 'm', eef: 'm' }[code[1]] || '';
    if (/\b(male|hombre|masculin)/.test(n) && !/female/.test(n)) return 'm';
    if (/(female|mujer|femenin)/.test(n)) return 'f';
    if (/(jorge|pablo|diego|juan|[aá]lvaro|enrique|miguel|ra[uú]l|sergio|andr[eé]s|arnau|carlos|antonio|dar[ií]o|tom[aá]s|alonso|gonzalo|jos[eé]|manuel|francisco|javier|jaime|gerardo|tristan|liam)/.test(n)) return 'm';
    if (/(m[oó]nica|paulina|helena|laura|elvira|luc[ií]a|conchita|sabina|dalia|ximena|elena|marisol|paloma|esperanza|lupe|pen[eé]lope|\bm[ií]a\b|in[eé]s|alba|carmen|isabel|marta|sara|teresa|abril|irene|estrella|triana|vera|\bana\b|google espa)/.test(n)) return 'f';
    return '';
  },
  deviceVoices() {
    // Solo voces de España (es-ES). Si el dispositivo no tiene ninguna, se usan las demás en español como último recurso.
    const es = (window.speechSynthesis ? speechSynthesis.getVoices() : []).filter(v => /^es/i.test(v.lang));
    const spain = es.filter(v => /^es[-_]ES/i.test(v.lang));
    const all = spain.length ? spain : es;
    all.sort((a, b) => (/es[-_]ES/i.test(b.lang) - /es[-_]ES/i.test(a.lang)) || (b.localService === false) - (a.localService === false) || a.name.localeCompare(b.name));
    return all.map(v => ({ v, g: this.gender(v) }));
  },
  pickDevice() {
    const list = this.deviceVoices(); const want = this.s().voiceName;
    return (list.find(x => x.v.name === want) || list.find(x => /es[-_]ES/i.test(x.v.lang)) || list[0] || {}).v || null;
  },

  /* ---------- Preparar el texto para que suene natural ---------- */
  normalize(t) {
    return (t || '')
      .replace(/\r/g, '')
      .replace(/^[^a-záéíóúñ\n]{12,}$/gm, l => !/[A-ZÁÉÍÓÚÑ]{4}/.test(l) ? l : l.split(/(\s+)/).map((w, i) => {
        const keep = /^[A-ZÁÉÍÓÚÑ]{2,5}$/.test(w) && !/^(LA|EL|EN|LOS|LAS|DEL|AL|CON|POR|SUS|UN|UNA|DE|Y|O|SU|QUE|LO|SE|ES|PARA)$/.test(w);
        return keep ? w : (i === 0 ? w.charAt(0) + w.slice(1).toLowerCase() : w.toLowerCase());
      }).join('').replace(/^(\d[\d.]*\s+)(\S)/, (m, a, b) => a + b.toUpperCase()))
      // líneas en MAYÚSCULAS (títulos): a minúsculas para que no las deletree
      .replace(/\b((?:19|20)\d{2})\s*[\/-]\s*((?:19|20)?\d{2})\b/g, '$1 $2')
      .replace(/\b(Ley|Ley Orgánica|LO|Real Decreto|RD|Decreto|D\.|Orden|Resolución|Instrucciones)\s+(\d+)\s*\/\s*(\d{4})/gi, (m, a, n, y) => a.replace(/^RD$/i, 'Real Decreto').replace(/^LO$/i, 'Ley Orgánica').replace(/^D\.$/i, 'Decreto') + ' ' + n + ' de ' + y)
      .replace(/(\d+)\s*\/\s*(\d{4})\b/g, '$1 de $2')
      .replace(/\barts?\.\s*/gi, m => /s/i.test(m[3]) ? 'artículos ' : 'artículo ')
      .replace(/\bapdo?s?\.\s*/gi, 'apartado ').replace(/\bpágs?\.\s*/gi, 'página ').replace(/\bcap\.\s*/gi, 'capítulo ')
      .replace(/\bn\.?\s?º\s*/gi, 'número ').replace(/\bnúm\.\s*/gi, 'número ')
      .replace(/\betc\.?/gi, 'etcétera').replace(/\bp\.\s?ej\.?/gi, 'por ejemplo').replace(/\bi\.\s?e\.?/gi, 'es decir').replace(/\bvs\.?\s/gi, 'frente a ')
      .replace(/\bEE\.?\s?UU\.?/g, 'Estados Unidos').replace(/\bCLM\b/g, 'Castilla-La Mancha').replace(/\bCC\.?\s?AA\.?/g, 'comunidades autónomas')
      .replace(/\bsig(s|tes)?\.\s*/gi, 'siguientes ').replace(/\baprox\.\s*/gi, 'aproximadamente ')
      .replace(/(\d)\s?%/g, '$1 por ciento').replace(/\s&\s/g, ' y ')
      .replace(/[→⇒➔►▶]/g, ', ').replace(/[“”«»"]/g, '').replace(/\*\*?|__|#{1,6}\s/g, '')
      .replace(/\s*\(\s*/g, ', ').replace(/\s*\)\s*([.,;:]?)/g, (m, p) => p || ', ')
      .replace(/\s*;\s*/g, '; ').replace(/,\s*,/g, ',').replace(/[ \t]+/g, ' ');
  },
  // Une las líneas cortadas por el PDF (una línea que sigue en minúscula es la misma frase)
  joinLines(t) {
    const out = [];
    for (const raw of t.split('\n')) {
      const l = raw.trim(); if (!l) { out.push(''); continue; }
      const prev = out.length ? out[out.length - 1] : '';
      if (prev && !/[.!?:;]$/.test(prev) && /^[a-záéíóúñü(,;]/.test(l)) out[out.length - 1] = prev + ' ' + l;
      else out.push(l);
    }
    return out.filter(Boolean);
  },
  // Divide en unidades con su tipo (título, viñeta, frase) para darles entonación y pausa propias
  units(text) {
    const out = [];
    const paras = this.joinLines(this.normalize(text));
    paras.forEach((p, pi) => {
      if (/^(\d+(\.\d+)*\.?|[IVX]+\.)\s/.test(p) && p.length < 110 && !/[.!?;:,]$/.test(p)) { out.push({ t: p.replace(/^(\d+(\.\d+)*)\.?\s/, 'Apartado $1. '), k: 'title', end: true }); return; }
      const bullet = /^([-–•▪·*]|\d{1,2}[)º]|[a-z][.)])\s+/i.test(p);
      p = p.replace(/^([-–•▪·*])\s+/, '');
      const title = !bullet && !/[.!?;:,]$/.test(p) && (/^(\d+(\.\d+)*\.?|[IVX]+\.)\s/.test(p) && p.length < 110 || p.length < 70 && p.split(' ').length <= 10);
      if (title) { out.push({ t: p.replace(/^(\d+(\.\d+)*)\.?\s/, 'Apartado $1. '), k: 'title', end: true }); return; }
      const sents = p.match(/[^.!?…]+[.!?…]+["')\]]*|[^.!?…]+$/g) || [p];
      sents.forEach((s, si) => {
        s = s.trim(); if (!s) return;
        // frases muy largas: se cortan en «;», «:» o comas, para respirar
        const parts = s.length > 190 ? s.split(/(?<=[;:])\s+|(?<=,)\s+(?=(?:que|y|pero|aunque|así|además|mientras|cuando|donde|porque|ya que|de modo|de forma|según|tal|lo que)\b)/i) : [s];
        const chunks = []; let acc = '';
        for (const x of parts) { if ((acc + ' ' + x).length > 200 && acc) { chunks.push(acc); acc = x; } else acc = acc ? acc + ' ' + x : x; }
        if (acc) chunks.push(acc);
        chunks.forEach((c, ci) => out.push({ t: c, k: bullet ? 'item' : /\?\s*$/.test(c) ? 'q' : /!\s*$/.test(c) ? 'ex' : 'sent', end: ci === chunks.length - 1 && si === sents.length - 1, clause: ci < chunks.length - 1 }));
      });
    });
    return out;
  },

  /* ---------- Reproducción ---------- */
  q: [], playing: false, onDone: null, _gen: 0, _audio: null, _timer: null,
  read(text, onDone) {
    this.stop(); try { Dictado.stop(); } catch (e) {}
    this.playing = true; this.onDone = onDone; const gen = ++this._gen;
    if (this.engine() === 'gemini') this._gemini(text, gen); else this._device(this.units(text), gen);
  },
  stop() {
    this.playing = false; this._gen++; this.q = [];
    clearTimeout(this._timer);
    try { speechSynthesis.cancel(); } catch (e) {}
    if (this._audio) { try { this._audio.pause(); } catch (e) {} this._audio = null; }
  },
  setRate(r) {
    this.s().voiceRate = +r; State.saveSettings();
    if (this._audio) this._audio.playbackRate = +r;     // voz IA: cambia al instante
  },
  _finish(gen) { if (gen !== this._gen) return; this.playing = false; this.onDone && this.onDone(); },

  // Voz del dispositivo con prosodia: entonación por tipo de frase, ligera variación y pausas
  _device(units, gen) {
    if (!window.speechSynthesis) { toast('Este navegador no puede leer en voz alta', 'bad'); return this._finish(gen); }
    const voice = this.pickDevice(); const basePitch = this.PITCH[this.s().voicePitch || 'medio'] || 1;
    const pm = this.PAUSES[this.s().voicePauses || 'normales'] || 1;
    let i = 0, alt = 0;
    const next = () => {
      if (gen !== this._gen || !this.playing) return;
      const u = units[i++]; if (!u) return this._finish(gen);
      const r = this.rate();
      const ut = new SpeechSynthesisUtterance(u.t); ut.lang = voice?.lang || 'es-ES'; if (voice) ut.voice = voice;
      alt = (alt + 1) % 3;
      const mood = { title: [0.9, 0.94], item: [1, 1.03], q: [1, 1.14], ex: [1.03, 1.1], sent: [1, [1, 1.05, 0.97][alt]] }[u.k];
      ut.rate = Math.max(0.5, Math.min(2, r * mood[0] * (0.98 + Math.random() * 0.04)));
      ut.pitch = Math.max(0.5, Math.min(1.6, basePitch * mood[1]));
      const pause = (u.k === 'title' ? 750 : u.clause ? 120 : u.end ? 600 : u.k === 'item' ? 380 : 260) * pm / Math.max(0.6, r);
      let done = false;
      const go = () => { if (done) return; done = true; this._timer = setTimeout(next, pause); };
      ut.onend = go; ut.onerror = go;
      speechSynthesis.speak(ut);
      // Seguro anti-bloqueo de Chrome con frases largas
      setTimeout(() => { if (!done && gen === this._gen && !speechSynthesis.speaking) go(); }, 15000 + u.t.length * 120);
    };
    next();
  },

  /* ---------- Voz IA (Gemini TTS) ---------- */
  _cache: new Map(),
  key(txt) { const s = this.s(); return 'tts:' + U.hash(['es-ES-2', s.geminiVoice || 'Kore', s.ttsStyle || 'docente', s.voicePauses || 'normales', txt].join('|')); },
  geminiChunks(text) {
    const paras = this.joinLines(this.normalize(text));
    const out = []; let acc = '';
    for (const p of paras) { if ((acc + '\n' + p).length > 1100 && acc) { out.push(acc); acc = p; } else acc = acc ? acc + '\n' + p : p; }
    if (acc) out.push(acc);
    return out.flatMap(c => c.length > 1600 ? (c.match(/[\s\S]{1,1400}(?:[.!?]\s|$)/g) || [c]) : [c]);
  },
  async _tts(txt) {
    const k = this.key(txt);
    if (this._cache.has(k)) return this._cache.get(k);
    try { const hit = await DB.get('kv', k); if (hit?.v) { this._cache.set(k, hit.v); return hit.v; } } catch (e) {}
    const s = this.s();
    const style = (this.STYLES[s.ttsStyle] || this.STYLES.docente)[1];
    const pace = { cortas: 'Ritmo ágil, pausas breves.', normales: 'Ritmo natural.', largas: 'Ritmo pausado, con pausas amplias entre ideas para facilitar la memorización.' }[s.voicePauses || 'normales'];
    const prompt = `${style} ${pace} Habla en español de España, con acento castellano peninsular (nunca latinoamericano): pronuncia la «z» y la «c» ante e/i como /θ/, distingue «s» y «z» y usa la entonación de España. Lee el siguiente texto completo, sin añadir ni omitir nada:\n\n${txt}`;
    const body = { contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: s.geminiVoice || 'Kore' } } } } };
    const models = [s.ttsModel, 'gemini-2.5-flash-preview-tts', 'gemini-2.5-flash-tts', 'gemini-2.5-pro-preview-tts'].filter((m, i, a) => m && a.indexOf(m) === i);
    let r, lastErr = '';
    for (const m of models) {
      for (let tryN = 0; tryN < 2; tryN++) {
        r = await Providers._gemini._post('models/' + m + ':generateContent', body, s);
        if (r.ok) { if (s.ttsModel !== m) { s.ttsModel = m; State.saveSettings(); } break; }
        lastErr = r.status + ': ' + (await r.text()).slice(0, 160);
        if (r.status === 503 || r.status === 500) { await new Promise(ok => setTimeout(ok, 1500)); continue; }
        break;
      }
      if (r.ok) break;
      if (r.status !== 404 && r.status !== 400) break;
    }
    if (!r || !r.ok) {
      // ¿Ha cambiado el nombre del modelo? Buscar uno de voz disponible
      if (r && (r.status === 404 || r.status === 400)) {
        try {
          const l = await fetch(Providers._gemini.base + 'models?pageSize=200', { headers: { 'x-goog-api-key': s.apiKey } });
          const name = ((await l.json()).models || []).map(m => m.name.replace('models/', '')).filter(n => /tts/.test(n)).sort((a, b) => /pro/.test(a) - /pro/.test(b))[0];
          if (name && !models.includes(name)) { s.ttsModel = name; State.saveSettings(); return this._tts(txt); }
        } catch (e) {}
      }
      throw new Error('Voz IA ' + lastErr);
    }
    const d = await r.json();
    const part = (d.candidates?.[0]?.content?.parts || []).find(p => p.inlineData?.data);
    if (!part) throw new Error('Voz IA: respuesta sin audio');
    const blob = this.wav(part.inlineData.data, part.inlineData.mimeType);
    this._cache.set(k, blob);
    try { await DB.put('kv', { k, v: blob }); this._remember(k); } catch (e) {}
    return blob;
  },
  // Mantiene como mucho 80 audios guardados (los más recientes)
  async _remember(k) {
    try {
      const idx = (await DB.get('kv', 'tts:index'))?.v || [];
      const n = [k, ...idx.filter(x => x !== k)]; const drop = n.splice(80);
      for (const x of drop) await DB.del('kv', x);
      await DB.put('kv', { k: 'tts:index', v: n });
    } catch (e) {}
  },
  // PCM 16 bits de Gemini → WAV reproducible
  wav(b64, mime = '') {
    const bin = atob(b64); const pcm = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) pcm[i] = bin.charCodeAt(i);
    if (/wav|mpeg|mp3|ogg/i.test(mime)) return new Blob([pcm], { type: mime });
    const rate = +((mime.match(/rate=(\d+)/) || [])[1] || 24000);
    const h = new DataView(new ArrayBuffer(44)); const w = (o, s) => [...s].forEach((c, i) => h.setUint8(o + i, c.charCodeAt(0)));
    w(0, 'RIFF'); h.setUint32(4, 36 + pcm.length, true); w(8, 'WAVE'); w(12, 'fmt '); h.setUint32(16, 16, true); h.setUint16(20, 1, true); h.setUint16(22, 1, true);
    h.setUint32(24, rate, true); h.setUint32(28, rate * 2, true); h.setUint16(32, 2, true); h.setUint16(34, 16, true); w(36, 'data'); h.setUint32(40, pcm.length, true);
    return new Blob([h.buffer, pcm], { type: 'audio/wav' });
  },
  async _gemini(text, gen) {
    const chunks = this.geminiChunks(text); if (!chunks.length) return this._finish(gen);
    const pend = []; const get = i => (pend[i] = pend[i] || this._tts(chunks[i]));
    const cached = this._cache.has(this.key(chunks[0]));
    if (!cached) toast('Preparando la voz IA…');
    for (let i = 0; i < chunks.length; i++) {
      if (gen !== this._gen) return;
      let blob;
      try { blob = await get(i); if (i + 1 < chunks.length) get(i + 1).catch(() => {}); }
      catch (e) {
        if (gen !== this._gen) return;
        console.warn(e);
        const quota = /429|quota|RESOURCE_EXHAUSTED/i.test(e.message);
        toast(quota ? 'Has llegado al límite gratuito de la voz IA por hoy. Sigo con la voz del móvil.' : 'La voz IA no responde ahora. Sigo con la voz del móvil.', 'bad');
        return this._device(this.units(chunks.slice(i).join('\n')), gen);
      }
      if (gen !== this._gen) return;
      await new Promise(res => {
        const a = new Audio(URL.createObjectURL(blob)); this._audio = a;
        a.preservesPitch = true; a.mozPreservesPitch = true; a.webkitPreservesPitch = true;
        a.playbackRate = this.rate();
        a.onended = a.onerror = () => { URL.revokeObjectURL(a.src); res(); };
        a.play().catch(() => res());
      });
      if (gen !== this._gen) return;
      await new Promise(ok => setTimeout(ok, 250 * (this.PAUSES[this.s().voicePauses || 'normales'] || 1)));
    }
    this._audio = null; this._finish(gen);
  },

  /* ---------- Panel de voz (desde Estudiar, Temario y Ajustes) ---------- */
  summary() {
    const s = this.s();
    if (this.engine() === 'gemini') return '✨ Voz IA · ' + (s.geminiVoice || 'Kore') + ' · ' + (this.STYLES[s.ttsStyle] || this.STYLES.docente)[0].replace(/^\S+\s/, '') + ' · ' + this.rate().toFixed(2).replace('.', ',') + '×';
    const v = this.pickDevice();
    return '📱 ' + (v ? v.name : 'Voz del sistema') + ' · ' + this.rate().toFixed(2).replace('.', ',') + '×';
  },
  panel(after) {
    const s = this.s(); const canAI = s.provider === 'gemini' && !!s.apiKey;
    const dev = this.deviceVoices();
    const grp = (g, label) => { const l = dev.filter(x => x.g === g); return l.length ? `<optgroup label="${label}">${l.map(x => `<option value="${esc(x.v.name)}">${esc(x.v.name.replace(/^(Microsoft|Google)\s+/, ''))}${x.v.localService === false ? ' (en línea)' : ''}</option>`).join('')}</optgroup>` : ''; };
    const nM = dev.filter(x => x.g === 'm').length, nF = dev.filter(x => x.g === 'f').length;
    const aiOpts = (g, label) => `<optgroup label="${label}">${this.GEMINI_VOICES[g].map(([n, d]) => `<option value="${n}">${n} — ${d}</option>`).join('')}</optgroup>`;
    const seg = (id, map, cur) => `<div class="seg" id="${id}">${Object.entries(map).map(([k, l]) => `<button data-k="${k}" class="${cur === k ? 'on' : ''}">${l}</button>`).join('')}</div>`;
    const html = `
      <div style="font-size:14px;display:grid;gap:14px">
        <div>${seg('lzEng', { device: '📱 Voz del móvil', gemini: '✨ Voz IA natural' }, this.engine())}
          <p class="hint" style="margin:6px 0 0">${canAI ? 'La voz IA suena mucho más humana y expresiva; usa tu clave de Gemini (tiene un límite diario gratuito) y guarda el audio para repetir sin gastar.' : 'Para la voz IA natural, configura Google Gemini con tu clave en Ajustes.'}</p></div>
        <div id="lzDev">
          <label class="small">Voz</label>
          <select id="lzVoice"><option value="">Voz por defecto</option>${grp('f', '👩 Femeninas')}${grp('m', '👨 Masculinas')}${grp('', '🔈 Otras')}</select>
          ${!nM ? '<p class="hint" style="margin:6px 0 0">Tu móvil no ofrece voces masculinas en español. Usa la <b>voz IA</b> o pon el tono en <b>Grave</b>. En Android puedes añadir más en Ajustes del móvil → «Salida de texto a voz» → Google → Español (España).</p>' : !nF ? '<p class="hint" style="margin:6px 0 0">Tu móvil no ofrece voces femeninas en español: prueba la voz IA.</p>' : ''}
          <label class="small" style="display:block;margin-top:10px">Tono</label>${seg('lzPitch', { grave: 'Grave', medio: 'Medio', agudo: 'Agudo' }, s.voicePitch || 'medio')}
        </div>
        <div id="lzAI">
          <label class="small">Voz IA</label>
          <select id="lzAIVoice">${aiOpts('f', '👩 Femeninas')}${aiOpts('m', '👨 Masculinas')}</select>
          <label class="small" style="display:block;margin-top:10px">Estilo de lectura</label>
          <select id="lzStyle">${Object.entries(this.STYLES).map(([k, [l]]) => `<option value="${k}">${l}</option>`).join('')}</select>
        </div>
        <div><label class="small">Velocidad: <b id="lzRateV"></b></label>
          <input type="range" id="lzRate" min="0.6" max="1.8" step="0.05" style="width:100%"/>
          <div class="row wrap" style="gap:6px">${[[0.8, '🐢 Lenta'], [1, 'Normal'], [1.2, 'Ágil'], [1.4, '🐇 Rápida']].map(([v, l]) => `<button class="btn sm" data-r="${v}">${l}</button>`).join('')}</div></div>
        <div><label class="small">Pausas entre frases</label> ${seg('lzPause', { cortas: 'Cortas', normales: 'Normales', largas: 'Largas' }, s.voicePauses || 'normales')}
          <p class="hint" style="margin:6px 0 0">Las pausas largas ayudan a fijar lo que escuchas en los días de más cansancio.</p></div>
        <button class="btn primary" id="lzTest">▶ Probar esta voz</button>
      </div>`;
    const p = modal('Voz y velocidad de lectura', html, [{ label: 'Listo', cls: 'primary', value: true }]);
    const save = () => { State.saveSettings(); const sm = $('#vozSummary'); if (sm) sm.textContent = this.summary(); };
    const show = () => { const g = this.engine() === 'gemini' || s.ttsEngine === 'gemini'; $('#lzDev').style.display = g ? 'none' : ''; $('#lzAI').style.display = g ? '' : 'none'; };
    const setR = v => { $('#lzRate').value = v; $('#lzRateV').textContent = (+v).toFixed(2).replace('.', ',') + '×'; this.setRate(v); save(); };
    $('#lzVoice').value = s.voiceName || ''; $('#lzAIVoice').value = s.geminiVoice || 'Kore'; $('#lzStyle').value = s.ttsStyle || 'docente';
    setR(this.rate()); show();
    $$('#lzEng button').forEach(b => b.onclick = () => {
      if (b.dataset.k === 'gemini' && !canAI) return toast('Primero configura Gemini con tu clave en Ajustes', 'bad');
      s.ttsEngine = b.dataset.k; $$('#lzEng button').forEach(x => x.classList.toggle('on', x === b)); this.stop(); show(); save();
    });
    const segBind = (id, key) => $$('#' + id + ' button').forEach(b => b.onclick = () => { s[key] = b.dataset.k; $$('#' + id + ' button').forEach(x => x.classList.toggle('on', x === b)); save(); });
    segBind('lzPitch', 'voicePitch'); segBind('lzPause', 'voicePauses');
    $('#lzVoice').onchange = e => { s.voiceName = e.target.value; save(); };
    $('#lzAIVoice').onchange = e => { s.geminiVoice = e.target.value; save(); };
    $('#lzStyle').onchange = e => { s.ttsStyle = e.target.value; save(); };
    $('#lzRate').oninput = e => setR(e.target.value);
    $$('[data-r]').forEach(b => b.onclick = () => setR(b.dataset.r));
    $('#lzTest').onclick = () => {
      if (this.playing) { this.stop(); $('#lzTest').textContent = '▶ Probar esta voz'; return; }
      $('#lzTest').textContent = '⏹ Parar';
      this.read('La atención a la diversidad.\nSegún la Ley Orgánica 3/2020, la orientación educativa es un derecho del alumnado. ¿Y qué implica esto para el centro? Implica planificar medidas de inclusión, coordinarse con las familias y evaluar el proceso.', () => { const b = $('#lzTest'); if (b) b.textContent = '▶ Probar esta voz'; });
    };
    p.then(() => { save(); after && after(); });
    return p;
  }
};

// Atril usa «Lector» en las pantallas de estudio: lo conectamos al nuevo locutor
Object.assign(Lector, {
  read: (t, cb) => Locutor.read(t, cb),
  stop: () => Locutor.stop(),
  _next() {}
});
Object.defineProperty(Lector, 'playing', { get: () => Locutor.playing, set: () => {}, configurable: true });

// La voz de los ensayos orales también respeta voz, tono y velocidad elegidos
if (typeof Voice !== 'undefined') {
  Voice.speak = function (text, onEnd) {
    try { speechSynthesis.cancel(); } catch (e) {}
    const u = new SpeechSynthesisUtterance(Locutor.normalize(text));
    const v = Locutor.pickDevice(); if (v) { u.voice = v; u.lang = v.lang; } else u.lang = 'es-ES';
    u.rate = Locutor.rate(); u.pitch = Locutor.PITCH[Locutor.s().voicePitch || 'medio'] || 1;
    u.onend = onEnd; speechSynthesis.speak(u);
  };
}
if (window.speechSynthesis) { speechSynthesis.getVoices(); speechSynthesis.addEventListener?.('voiceschanged', () => { const sm = $('#vozSummary'); if (sm && State.settings) sm.textContent = Locutor.summary(); }); }
