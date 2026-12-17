/*
 * TikTok – Quitar reposts en masa
 * https://github.com/franciscoovc/tiktok-quitar-reposts
 * Basado en ideas de bkovalev841-source/tiktok-unrepost (MIT).
 *
 * USO:
 *   1. Entra a tu perfil de TikTok en la PC → pestaña "Reposts" (o "Publicaciones compartidas").
 *   2. Abre la consola (Ctrl+Shift+J), pega todo y Enter.
 *   3. "1 · Escanear" → "3 · Quitar seleccionados" (prueba primero con 2 o 3).
 *
 * Solo marca "quitado" cuando TikTok confirma delete_video_status = 1.
 * El progreso se guarda en el navegador: si se detiene, vuelve a pegar el script y presiona Continuar.
 * Úsalo bajo tu propio riesgo: no está afiliado a TikTok.
 */
(() => {
  "use strict";
  if (window.__tqrLoaded) { alert("El script ya está cargado. Recarga la página (F5) para reiniciarlo."); return; }
  if (!/(^|\.)tiktok\.com$/.test(location.hostname)) { alert("Ejecútalo en tiktok.com"); return; }
  window.__tqrLoaded = true;

  const CFG = {
    delayEntre: 3000,    // ms entre cada repost (+0–50% aleatorio)
    pausaCada: 25,       // cada N quitados...
    pausaLarga: 60000,   // ...espera esto (ms)
    fallosSeguidos: 3,   // si TikTok "acepta" pero no quita N veces seguidas, se detiene
  };

  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const getCookie = n => { const m = document.cookie.match(new RegExp("(?:^|;\\s*)" + n + "=([^;]*)")); return m ? decodeURIComponent(m[1]) : ""; };
  const parse = t => { try { return JSON.parse(t); } catch { return null; } };

  // ── Datos de la página (secUid, uid, etc.) ─────────────────────────────────
  const rehidratar = () => parse(document.getElementById("__UNIVERSAL_DATA_FOR_REHYDRATION__")?.textContent || "") || {};
  function buscar(o, pred, d = 0, out = []) {
    if (!o || typeof o !== "object" || d > 12) return out;
    if (pred(o)) out.push(o);
    for (const k in o) buscar(o[k], pred, d + 1, out);
    return out;
  }
  function miPerfil() {
    const handle = (location.pathname.match(/^\/@([^/?#]+)/) || [])[1] || "";
    const datos = rehidratar();
    const usuarios = buscar(datos, o => typeof o.secUid === "string" && o.secUid.length > 20);
    const u = usuarios.find(x => x.uniqueId === handle) || usuarios[0] || {};
    const ctx = datos.__DEFAULT_SCOPE__?.["webapp.app-context"] || {};
    return { handle, secUid: u.secUid || "", uid: ctx.user?.uid || u.id || handle, ctx };
  }

  // ── Parámetros comunes: se copian de una petición real que TikTok ya hizo ──
  // Así llevan tu device_id, odinId, verifyFp, región, idioma… igual que TikTok.
  function paramsBase() {
    const urls = performance.getEntriesByType("resource").map(e => e.name)
      .filter(u => /^https:\/\/www\.tiktok\.com\/api\//.test(u) && /[?&]aid=1988/.test(u) && /[?&]device_id=/.test(u));
    const p = urls.length ? new URL(urls[urls.length - 1]).searchParams : new URLSearchParams();
    for (const k of ["X-Bogus", "X-Gnarly", "_signature", "item_id", "secUid", "count", "cursor", "itemID", "id"]) p.delete(k);
    const def = {
      aid: "1988", app_name: "tiktok_web", channel: "tiktok_web", device_platform: "web_pc",
      app_language: document.documentElement.lang || navigator.language, browser_language: navigator.language,
      browser_name: "Mozilla", browser_online: "true", browser_platform: navigator.platform,
      browser_version: navigator.appVersion, cookie_enabled: "true", focus_state: "true", from_page: "user",
      is_fullscreen: "false", is_page_visible: "true", os: "windows", screen_height: String(screen.height),
      screen_width: String(screen.width), tz_name: Intl.DateTimeFormat().resolvedOptions().timeZone,
      user_is_login: "true", verifyFp: getCookie("s_v_web_id"),
    };
    for (const [k, v] of Object.entries(def)) if (!p.has(k) && v) p.set(k, v);
    const ms = getCookie("msToken"); if (ms) p.set("msToken", ms);
    return p;
  }
  const firmar = url => {
    try { const s = window.byted_acrawler?.frontierSign?.({ url }); if (s) for (const k in s) url += `&${encodeURIComponent(k)}=${encodeURIComponent(s[k])}`; } catch {}
    return url;
  };

  // ── Estado y guardado ──────────────────────────────────────────────────────
  const perfil = miPerfil();
  const KEY = `tqr_items_${perfil.uid}`;
  const S = { items: new Map(), corriendo: false, detener: false };
  const guardar = () => { try { localStorage.setItem(KEY, JSON.stringify([...S.items.values()])); } catch {} };
  try { for (const it of JSON.parse(localStorage.getItem(KEY) || "[]")) { if (it.estado === "bloqueado" || it.estado === "no aplicado") it.estado = "pendiente"; S.items.set(it.id, it); } } catch {}
  const pendientes = () => [...S.items.values()].filter(i => i.estado !== "quitado");
  const agregar = (id, extra = {}) => { if (!/^\d{6,}$/.test(id) || S.items.has(id)) return false; S.items.set(id, { id, sel: true, estado: "pendiente", ...extra }); return true; };

  // ── 1 · Escanear ───────────────────────────────────────────────────────────
  async function escanearApi() {
    if (!perfil.secUid) return 0;
    let cursor = "0", nuevos = 0, paginas = 0;
    while (!S.detener && paginas < 200) {
      const q = paramsBase(); q.set("secUid", perfil.secUid); q.set("count", "30"); q.set("cursor", cursor);
      const plain = "https://www.tiktok.com/api/repost/item_list/?" + q.toString();
      let j = null;
      for (const url of [firmar(plain), plain]) {
        try { j = parse(await (await fetch(url, { credentials: "include" })).text()); } catch {}
        if (j && (j.itemList || j.item_list)) break;
      }
      const lista = (j && (j.itemList || j.item_list)) || [];
      for (const it of lista) {
        const id = String(it.id || it.itemId || "");
        if (agregar(id, { autor: it.author?.uniqueId || "", tipo: it.imagePost ? "foto" : "video", desc: (it.desc || "").slice(0, 60) })) nuevos++;
      }
      paginas++;
      log(`Escaneando (API)… ${S.items.size} encontrados`); render();
      if (!j || !j.hasMore || !lista.length) break;
      cursor = String(j.cursor || Number(cursor) + 30);
      await sleep(500);
    }
    return nuevos;
  }
  async function escanearCuadricula() {
    let nuevos = 0, quietos = 0;
    while (quietos < 6 && !S.detener) {
      const antes = S.items.size;
      document.querySelectorAll('a[href*="/video/"], a[href*="/photo/"]').forEach(a => {
        const m = (a.getAttribute("href") || "").match(/\/@([^/]+)\/(video|photo)\/(\d{6,})/);
        if (m && m[1] !== perfil.handle && agregar(m[3], { autor: m[1], tipo: m[2] === "photo" ? "foto" : "video" })) nuevos++;
      });
      quietos = S.items.size === antes ? quietos + 1 : 0;
      window.scrollBy(0, innerHeight * 0.9);
      log(`Escaneando (página)… ${S.items.size} encontrados`); render();
      await sleep(900);
    }
    window.scrollTo(0, 0);
    return nuevos;
  }
  async function escanear() {
    if (!/\/@[^/]+/.test(location.pathname)) { alert("Abre tu perfil de TikTok (pestaña Reposts) y vuelve a intentar."); return; }
    S.corriendo = true; S.detener = false; render();
    let n = await escanearApi(), fuente = "API";
    if (!n && !S.items.size) { fuente = "página"; n = await escanearCuadricula(); }
    S.corriendo = false; S.detener = false; guardar();
    log(`Fuente: ${fuente}. Nuevos: ${n}. En la lista: ${S.items.size} (${pendientes().length} pendientes).`);
    render();
  }

  // ── 3 · Quitar ─────────────────────────────────────────────────────────────
  async function quitarUno(it) {
    const q = paramsBase(); q.set("item_id", it.id);
    const r = await fetch("https://www.tiktok.com/tiktok/v1/upvote/delete?" + q.toString(), {
      method: "POST", credentials: "include", headers: { "content-type": "application/x-www-form-urlencoded" },
    });
    const j = parse(await r.text());
    if (!j) return r.status === 429 ? "bloqueado" : "error";
    if (j.status_code === 8) return "sesión";
    if (r.status === 429 || [10000, 10101, 10201].includes(j.status_code) || /limit|frequent|too many/i.test(j.status_msg || "")) return "bloqueado";
    if (j.status_code !== 0) { console.warn("[TQR] Error", it.id, j); return "error"; }
    if (j.delete_result?.delete_video_status === 1) return "quitado";
    console.warn("[TQR] TikTok aceptó pero NO quitó", it.id, j);
    return "no aplicado";
  }

  async function quitarSeleccionados() {
    const lista = [...S.items.values()].filter(i => i.sel && i.estado !== "quitado");
    if (!lista.length) { alert("No hay reposts seleccionados."); return; }
    if (!confirm(`¿Quitar ${lista.length} repost(s)? Los videos originales no se borran.`)) return;
    S.corriendo = true; S.detener = false; render();
    let hechos = 0, sinAplicar = 0, msg = "";
    for (const it of lista) {
      if (S.detener) { msg = "⏹ Detenido. Tu progreso está guardado."; break; }
      let est; try { est = await quitarUno(it); } catch (e) { console.warn(e); est = "error"; }
      it.estado = est; guardar(); render();
      if (est === "sesión") { msg = "Tu sesión expiró. Inicia sesión otra vez en TikTok y vuelve a correr el script."; it.estado = "pendiente"; break; }
      if (est === "bloqueado") { msg = "⛔ TikTok limitó las acciones. Progreso guardado: vuelve en unas horas."; break; }
      if (est === "no aplicado") {
        if (++sinAplicar >= CFG.fallosSeguidos) { msg = `TikTok respondió OK pero no quitó ${sinAplicar} seguidos. Me detuve para no gastar acciones. Revisa la consola ([TQR]).`; break; }
      } else sinAplicar = 0;
      if (est === "quitado") hechos++;
      log(`Quitados: ${hechos}/${lista.length}`);
      if (hechos && est === "quitado" && hechos % CFG.pausaCada === 0) { log(`Quitados: ${hechos}/${lista.length} · pausa de ${CFG.pausaLarga / 1000}s…`); await sleep(CFG.pausaLarga); }
      else await sleep(CFG.delayEntre * (1 + Math.random() * 0.5));
    }
    S.corriendo = false; S.detener = false; render();
    log(msg || `Listo. Quitados: ${hechos}. Pendientes: ${pendientes().length}. Recarga (F5) para ver los cambios.`);
  }

  // ── Interfaz ───────────────────────────────────────────────────────────────
  const raiz = document.createElement("div");
  raiz.innerHTML = `
  <style>
    #tqr{position:fixed;top:12px;right:12px;width:390px;max-height:88vh;z-index:2147483647;background:#111;color:#eee;
      font:13px system-ui,sans-serif;border-radius:12px;box-shadow:0 8px 30px #0008;display:flex;flex-direction:column;overflow:hidden}
    #tqr header{padding:10px 12px;background:#222;display:flex;justify-content:space-between;align-items:center;font-weight:600}
    #tqr .bar{display:flex;gap:6px;flex-wrap:wrap;padding:8px 12px 2px}
    #tqr button{background:#fe2c55;color:#fff;border:0;border-radius:8px;padding:6px 10px;cursor:pointer;font-size:12px}
    #tqr button:disabled{opacity:.4;cursor:default}
    #tqr button.sec{background:#333}
    #tqr #tqr-res{padding:6px 12px 0;color:#aaa;font-size:12px}
    #tqr #tqr-log{padding:4px 12px 8px;color:#25f4ee;min-height:18px}
    #tqr ul{list-style:none;margin:0;padding:0 6px 10px;overflow:auto;flex:1}
    #tqr li{display:flex;align-items:center;gap:8px;padding:4px 6px;border-radius:6px}
    #tqr li:hover{background:#1c1c1c}
    #tqr li a{color:#eee;flex:1;text-decoration:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    #tqr .st{font-size:11px;padding:2px 6px;border-radius:10px;background:#333;flex:none}
    #tqr .st.quitado{background:#1e6e3a}#tqr .st.error,#tqr .st.no.aplicado{background:#8a2a2a}#tqr .st.bloqueado{background:#a86b00}
  </style>
  <div id="tqr">
    <header><span>Quitar reposts · TikTok</span><button class="sec" id="tqr-x">✕</button></header>
    <div class="bar"><button id="tqr-1">1 · Escanear</button><button id="tqr-3">3 · Quitar seleccionados</button></div>
    <div class="bar"><button class="sec" id="tqr-all">Marcar todo</button><button class="sec" id="tqr-none">Desmarcar</button>
      <button class="sec" id="tqr-stop">Detener</button><button class="sec" id="tqr-reset">Borrar guardado</button></div>
    <div id="tqr-res"></div><div id="tqr-log"></div><ul id="tqr-lista"></ul>
  </div>`;
  document.body.appendChild(raiz);
  const $ = id => raiz.querySelector("#" + id);
  const log = m => { $("tqr-log").textContent = m; console.log("[TQR]", m); };

  let pend = false;
  const render = () => { if (!pend) { pend = true; requestAnimationFrame(() => { pend = false; dibujar(); }); } };
  function dibujar() {
    const total = S.items.size, quitados = total - pendientes().length;
    $("tqr-1").disabled = $("tqr-3").disabled = $("tqr-reset").disabled = S.corriendo;
    if (!total) $("tqr-3").disabled = true;
    $("tqr-3").textContent = quitados && pendientes().length ? "3 · Continuar" : "3 · Quitar seleccionados";
    $("tqr-stop").disabled = !S.corriendo;
    $("tqr-res").textContent = total ? `En la lista: ${total} · quitados: ${quitados} · pendientes: ${total - quitados}` : "";
    const ul = $("tqr-lista"), frag = document.createDocumentFragment();
    ul.innerHTML = "";
    for (const it of S.items.values()) {
      const li = document.createElement("li");
      const url = `https://www.tiktok.com/@${it.autor || "_"}/${it.tipo === "foto" ? "photo" : "video"}/${it.id}`;
      li.innerHTML = `<input type="checkbox" ${it.sel ? "checked" : ""} ${it.estado === "quitado" ? "disabled" : ""}>
        <a href="${url}" target="_blank" title="${(it.desc || "").replace(/"/g, "&quot;")}">${it.tipo === "foto" ? "🖼️" : "🎬"} ${it.autor && !/^\d+$/.test(it.autor) ? "@" + it.autor : "Post " + it.id}</a>
        <span class="st ${it.estado}">${it.estado}</span>`;
      li.querySelector("input").onchange = e => { it.sel = e.target.checked; guardar(); };
      frag.appendChild(li);
    }
    ul.appendChild(frag);
  }

  $("tqr-1").onclick = escanear;
  $("tqr-3").onclick = quitarSeleccionados;
  $("tqr-all").onclick = () => { S.items.forEach(i => (i.sel = true)); guardar(); render(); };
  $("tqr-none").onclick = () => { S.items.forEach(i => (i.sel = false)); guardar(); render(); };
  $("tqr-stop").onclick = () => { S.detener = true; };
  $("tqr-reset").onclick = () => { if (confirm("¿Borrar la lista guardada? (No toca tu cuenta)")) { localStorage.removeItem(KEY); S.items.clear(); log("Lista borrada."); render(); } };
  $("tqr-x").onclick = () => raiz.remove();

  log(S.items.size ? `Restauré tu progreso: ${pendientes().length} pendiente(s) de ${S.items.size}.` : 'Abre la pestaña "Reposts" de tu perfil y presiona "1 · Escanear".');
  if (!perfil.secUid) console.warn("[TQR] No encontré tu secUid; se usará la cuadrícula de la página.");
  render();
})();
