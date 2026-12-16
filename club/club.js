/* PÍCALE · Sistema del club: datos de canchas y llamadas compartidas por
   panel.html (administrador), control.html (marcador desde el celular) y pantalla.html (TV de cancha). */
(function () {
  var API = 'https://api.picalereplay.com';
  var CLUBS = {
    somos: {
      id: 'somos', name: 'Somos Pádel', playtomic: true, logo: '/assets/somos_logo_blanco.png',
      // Logos de evento en las pantallas (quitar o vaciar cuando termine el evento)
      eventLogos: ['/assets/trakas_logo.png'],
      courts: [
        { n: 1, uuid: '6bc0621c-f99a-4e1f-8971-d70155ea3383', key: '2111bf2250a5751d', qr: 'dTRFPHuDmWLG' },
        { n: 2, uuid: 'e1dc778e-831f-4fa4-bc86-d6a31a7de1d1', key: 'e6835934e7a68e22', qr: 'y5haqZf7tRTT' },
        { n: 3, uuid: 'fc8bbc6d-e21b-466d-92e6-a2beefe6bd38', key: 'c776bfbbe6618fe4', qr: '8V5stFgzgXuy' },
        { n: 4, uuid: '2d54ad6f-895f-4f6c-b985-95b431fe03b3', key: 'f132a6e907de3361', qr: 'Bwh6HxggVccv' },
        { n: 5, uuid: '28b6283d-dacf-428d-a3fb-fc0015d5f6aa', key: 'e4df4f9f11a4b00d', qr: 'uyDY5UDMf95q' },
        { n: 6, uuid: '519bbd5d-b2f5-4a84-a257-6d327bebf9a8', key: 'e1f8c1f9fa4ea04f', qr: 'PUcLyRzmzCgY' },
        { n: 7, uuid: '28d80e5a-9f47-4bf8-a8e9-7d1dd0cfb512', key: '872566c01554f2e7', qr: 'yikn26FUMPBw' },
        { n: 8, uuid: '35c16c54-f31e-4397-922b-044722d06524', key: '410266125aa0e463', qr: 'kV4wSHcYNABd' }
      ]
    },
    cuatro: {
      id: 'cuatro', name: 'Cuatro Pádel Sur', playtomic: false, logo: '/assets/cuatro_logo.png',     // Playtomic de Cuatro: siguiente etapa
      courts: [{ n: 1, uuid: 'c4c4c4c4-c4c4-c4c4-c4c4-c4c4c4c4c4c4', key: 'c4f9a17e2d8b5048', qr: 'fl3xtNyZhO83' }]
    }
  };

  function q(name, def) { return new URLSearchParams(location.search).get(name) || def; }
  function json(url, opt, ms) {
    var ctl = window.AbortController ? new AbortController() : null;
    var t = ctl && setTimeout(function () { ctl.abort(); }, ms || 10000);
    return fetch(url, Object.assign({ cache: 'no-store', signal: ctl && ctl.signal }, opt || {}))
      .then(function (r) { clearTimeout(t); if (!r.ok) { var e = new Error('HTTP ' + r.status); e.status = r.status; throw e; } return r.json(); });
  }
  function post(url, body) {
    return json(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  }

  var P = window.PICALE_CLUB = {
    API: API, CLUBS: CLUBS, q: q,
    club: function () { return CLUBS[q('club', 'somos')] || CLUBS.somos; },
    court: function (club, n) { return club.courts.filter(function (c) { return c.n === +n; })[0] || club.courts[0]; },
    hls: function (c) { return API + '/hls/' + c.key + '/index.m3u8'; },

    // ── Playtomic (solo Somos por ahora) ──
    // Playtomic puede tardar (el servidor consulta a Playtomic en ese momento): 30 s, y un reintento
    today: function () {
      var u = API + '/api/v1/playtomic/today';
      return json(u, null, 30000).catch(function () { return json(u, null, 30000); })
        .then(function (d) {
          // Si el servidor solo manda la lista "bookings", se agrupa por cancha aquí
          if (d && !d.by_court && Array.isArray(d.bookings)) {
            d.by_court = {};
            d.bookings.forEach(function (b) { var k = String(b.court_num); (d.by_court[k] = d.by_court[k] || []).push(b); });
          }
          if (!d || !d.by_court) throw new Error('respuesta sin reservas: ' + JSON.stringify(d).slice(0, 120));
          // Playtomic manda las horas en UTC: se pasan a la hora de Monterrey (UTC-6)
          Object.keys(d.by_court).forEach(function (k) {
            d.by_court[k].forEach(function (b) {
              if (b._loc) return;
              b.start = P.aLocal(b.start); b.end = P.aLocal(b.end); b._loc = 1;
            });
          });
          return d;
        });
    },
    courtNow: function (n) { return json(API + '/api/v1/playtomic/court/' + n + '/now'); },
    bookingsFor: function (today, n) { return ((today && today.by_court) || {})[String(n)] || []; },
    // En curso = la hora actual está entre el inicio y el fin. No se confía solo en status:
    // Playtomic a veces marca IN_PROGRESS una reserva que empieza más tarde.
    live: function (arr) {
      var now = P.localIso(), t = P._t;
      return arr.filter(function (b) { return t(b.start) && t(b.start) <= now && (!t(b.end) || t(b.end) > now) && !/CANCEL/i.test(b.status || ''); })
        .sort(function (a, b) { return t(a.start) > t(b.start) ? -1 : 1; })[0] || null;
    },
    _t: function (iso) { return String(iso || '').replace('Z', '').slice(0, 19); },
    upcoming: function (arr) {
      var now = P.localIso(), st = function (b) { return P._t(b.start); };
      return arr.filter(function (b) { return st(b) > now && !/CANCEL/i.test(b.status || ''); })
        .sort(function (a, b) { return st(a) < st(b) ? -1 : 1; });
    },
    // Tipo de reserva para pantallas y marcador: clase · americana · reta · torneo · partido
    cat: function (b) {
      if (!b) return null;
      var txt = [b.display_type, b.booking_type, b.activity_name, b.activity_type, b.name, b.title].filter(Boolean).join(' ');
      if (/american/i.test(txt)) return 'americana';
      if (b.display_type === 'clase' || /clase|lesson|class|academ|entren|clinic/i.test(txt)) return 'clase';
      if (/reta|mixer|open\s*match|partido\s*abierto/i.test(txt)) return 'reta';
      if (b.booking_type === 'TOURNAMENT' || b.display_type === 'torneo' || /torneo|tournament|liga|league/i.test(txt)) return 'reta';
      return 'partido';
    },
    isClass: function (b) { return P.cat(b) === 'clase'; },
    // Lo que se juega con marcador: partidos y reservas normales
    isMatch: function (b) { return P.cat(b) === 'partido'; },
    kind: function (b) {
      if (!b) return 'Libre';
      var c = P.cat(b);
      if (c === 'clase') return 'Clase';
      if (c === 'americana') return 'Americana';
      if (c === 'reta') return /reta/i.test(b.activity_name || '') ? 'Reta' : (b.display_type === 'torneo' || /torneo|tournament/i.test(b.activity_name || '') ? 'Torneo' : 'Reta');
      return ({ partido: 'Partido', reserva: 'Reserva' })[b.display_type] || 'Partido';
    },
    teams: function (b) {
      // Quita los lugares vacíos que manda Playtomic ("Participante 1", "Jugador 2")
      var ok = function (x) { x = typeof x === 'string' ? x : (x && (x.name || x.full_name)) || ''; return x && !/^(participante|jugador)\s*\d+$/i.test(x.trim()) ? x : null; };
      var clean = function (a) { return (a || []).map(ok).filter(Boolean); };
      var L = clean(b && b.team_left), R = clean(b && b.team_right);
      if (!L.length && !R.length && b && b.participants) { var p = clean(b.participants); L = p.slice(0, 2); R = p.slice(2, 4); }
      return { L: L, R: R };
    },
    // Hora actual de Monterrey (las reservas ya se pasaron de UTC a esta hora en today())
    localIso: function () {
      var d = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Monterrey' }));
      var z = function (x) { return String(x).padStart(2, '0'); };
      return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()) + 'T' + z(d.getHours()) + ':' + z(d.getMinutes()) + ':' + z(d.getSeconds());
    },
    // "2026-12-16T01:00:00" (UTC) → "2026-12-15T19:00:00" (Monterrey). Si ya trae zona, se respeta.
    aLocal: function (iso) {
      if (!iso) return iso;
      var s = String(iso), con = /(Z|[+-]\d\d:?\d\d)$/.test(s) ? s : s + 'Z', t = new Date(con);
      if (isNaN(t)) return iso;
      var d = new Date(t.toLocaleString('en-US', { timeZone: 'America/Monterrey' }));
      var z = function (x) { return String(x).padStart(2, '0'); };
      return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()) + 'T' + z(d.getHours()) + ':' + z(d.getMinutes()) + ':' + z(d.getSeconds());
    },
    hhmm: function (iso) { return iso ? String(iso).substring(11, 16) : '--:--'; },

    // ── Marcador ──
    active: function (c) {
      return json(API + '/api/v1/score/court/' + c.uuid + '/active')
        .then(function (d) { return d && d.match_id ? d.match_id : null; })
        .catch(function (e) { if (e.status === 404) return null; throw e; });
    },
    // El motor guarda cada set como [izq, der] o {left, right}: se aceptan los dos
    setL: function (x) { return Array.isArray(x) ? x[0] : x && x.left; },
    setR: function (x) { return Array.isArray(x) ? x[1] : x && x.right; },
    match: function (id) { return json(API + '/api/v1/score/' + id); },
    create: function (club, c, f) {
      return post(API + '/api/v1/score/', {
        court_id: c.uuid, court_name: 'Cancha ' + c.n, club_name: club.name,
        left_p1: f.l1 || 'Jugador 1', left_p2: f.l2 || '', right_p1: f.r1 || 'Jugador 3', right_p2: f.r2 || '',
        current_server: f.server || 'left', // el API guarda scoring_mode tal cual; el motor lee el "+stb" como super tie break en el 3er set
        scoring_mode: (f.mode || 'traditional') + (f.stb ? '+stb' : '')
      });
    },
    event: function (id, type, source) { return post(API + '/api/v1/score/' + id + '/event', { type: type, source: source || 'celular' }); },
    // Tiempo real: WebSocket + respaldo consultando cada 2 s (si el socket no manda nada,
    // la página igual se actualiza sola, sin recargar)
    socket: function (id, onState) {
      var ws, closed = false, last = '';
      function push(st) {
        if (!st || typeof st !== 'object') return;
        var k = JSON.stringify(st);
        if (k === last) return;
        last = k; onState(st);
      }
      function pick(m) {
        if (!m || typeof m !== 'object') return null;
        if (m.state) return m.state;
        if (m.data && m.data.state) return m.data.state;
        if (m.data && m.data.pts_left !== undefined) return m.data;
        if (m.pts_left !== undefined) return m;
        return null;
      }
      function open() {
        try { ws = new WebSocket('wss://api.picalereplay.com/api/v1/score/' + id + '/ws'); } catch (e) { return; }
        ws.onmessage = function (e) { try { push(pick(JSON.parse(e.data))); } catch (x) {} };
        ws.onclose = function () { if (!closed) setTimeout(open, 2000); };
      }
      open();
      var poll = setInterval(function () {
        if (closed || document.hidden) return;
        P.match(id).then(function (d) { push(pick(d)); }).catch(function () {});
      }, 2000);
      return { close: function () { closed = true; clearInterval(poll); try { ws.close(); } catch (e) {} } };
    },

    // ── Transmisión: ¿llegan pedazos nuevos? (compara la secuencia en dos lecturas) ──
    _seq: {},
    stream: function (c) {
      return fetch(P.hls(c) + '?t=' + Date.now(), { cache: 'no-store' }).then(function (r) {
        if (!r.ok) return 'off';
        return r.text().then(function (t) {
          var m = /MEDIA-SEQUENCE:(\d+)/.exec(t); if (!m) return 'off';
          var prev = P._seq[c.key]; P._seq[c.key] = +m[1];
          return prev === undefined ? 'on?' : (+m[1] > prev ? 'on' : 'stuck');
        });
      }).catch(function () { return 'off'; });
    },
    // ── Botón: último clip ──
    lastClip: function (c) {
      return json(API + '/api/v1/clips/?court_id=' + c.uuid + '&limit=1')
        .then(function (d) { return (d.clips || [])[0] || null; });
    },
    ago: function (ts) {
      if (!ts) return '—';
      var t = typeof ts === 'number' ? ts * 1000 : Date.parse(ts);
      var s = (Date.now() - t) / 1000;
      if (s < 90) return 'hace un momento';
      if (s < 3600) return 'hace ' + Math.round(s / 60) + ' min';
      if (s < 86400) return 'hace ' + Math.round(s / 3600) + ' h';
      return 'hace ' + Math.round(s / 86400) + ' d';
    },
    esc: function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); }
  };

  // ── Acceso con cuenta PÍCALE ──
  // nivel 'usuario': cualquier cuenta (marcador). nivel 'admin': administrador del club o de PÍCALE (panel).
  // La sesión es la misma de PÍCALE AI (picalereplay.com/ai), guardada en este navegador.
  P.token = function () { try { return localStorage.getItem('picale_token'); } catch (e) { return null; } };
  P.salir = function () { try { localStorage.removeItem('picale_token'); localStorage.removeItem('picale_user'); } catch (e) {} location.reload(); };
  P.gate = function (nivel) {
    if (/[?&]app=1/.test(location.search)) return;   // dentro de la app PÍCALE ya entraron con su cuenta
    var cl = P.club(), aqui = location.pathname + location.search, tgt = '';
    // Dentro de la página de la cancha (iframe): al entrar regresa a esa página
    try { if (window.top !== window) { aqui = window.top.location.pathname + window.top.location.search; tgt = ' target="_top"'; } } catch (e) {}
    var box = document.createElement('div');
    box.id = 'gate';
    box.setAttribute('style', 'position:fixed;inset:0;z-index:999;background:#0A0A0A;display:flex;align-items:flex-start;justify-content:center;padding:48px 24px 24px;overflow:auto');
    var show = function (html) { box.innerHTML = '<div style="max-width:420px;width:100%;text-align:center">' +
      '<div class="logo" style="font-size:34px">PÍCALE<span>.</span></div>' +
      '<div class="sub" style="margin:4px 0 26px">' + P.esc(cl.name) + '</div>' + html + '</div>'; };
    var login = function (msg) {
      var v = encodeURIComponent(aqui);
      show('<h2 style="font-family:var(--display);font-size:30px;letter-spacing:1px;margin:0 0 8px">' + msg + '</h2>' +
        '<p class="sub" style="margin:0 0 22px">Entra con tu cuenta PÍCALE. Si no tienes, créala gratis en un minuto.</p>' +
        '<a class="btn" style="display:flex;justify-content:center;margin-bottom:10px" href="/ai/?volver=' + v + '#/login"' + tgt + '>ENTRAR</a>' +
        '<a class="btn ghost" style="display:flex;justify-content:center" href="/ai/?registro=1&volver=' + v + '#/login"' + tgt + '>CREAR CUENTA</a>');
    };
    document.body.appendChild(box);
    show('<p class="sub">Revisando tu cuenta…</p>');
    var t = P.token();
    if (!t) return login(nivel === 'admin' ? 'Panel del club' : 'Para mover el marcador');
    var H = { headers: { Authorization: 'Bearer ' + t } };
    return json(API + (nivel === 'admin' ? '/ai/me/roles' : '/api/v1/auth/me'), H).then(function (r) {
      if (nivel === 'admin' && !(r.is_admin || (r.clubs || []).some(function (c) { return c.club_id === cl.id; }))) {
        show('<h2 style="font-family:var(--display);font-size:30px;margin:0 0 8px">Sin acceso a este club</h2>' +
          '<p class="sub" style="margin:0 0 22px">Tu cuenta no es administradora de ' + P.esc(cl.name) + '. Pide a PÍCALE que te dé acceso.</p>' +
          '<button class="btn ghost" style="width:100%" onclick="PICALE_CLUB.salir()">Entrar con otra cuenta</button>');
        return;
      }
      box.remove();
    }).catch(function (e) {
      if (e && (e.status === 401 || e.status === 403)) { try { localStorage.removeItem('picale_token'); } catch (x) {} return login('Tu sesión expiró'); }
      box.remove();   // sin conexión con el servidor: no bloquea el marcador
    });
  };
})();
