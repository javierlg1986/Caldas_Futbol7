// Descifra en el navegador los ficheros de la vista 3D con la clave de la sesión y responde a /static y /api/3d.
// Sin clave no pide ni entrega ningún dato: solo deja pasar la puerta de acceso.
const BASE = '/Caldas_Futbol7/';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

// ---------------------------------------------------------------- sesión y descifrado
const leeClave = () => new Promise((ok, mal) => { const r = indexedDB.open('visor-acceso', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('s'); r.onerror = () => mal(r.error);
  r.onsuccess = () => { const q = r.result.transaction('s').objectStore('s').get('clave'); q.onsuccess = () => { r.result.close(); ok(q.result); }; q.onerror = () => mal(q.error); }; });
async function clave() { const s = await leeClave().catch(() => null); return s && s.hasta > Date.now() ? s.k : null; }
async function abre(f, k, cache) {
  let r = null;   // tres intentos: Pages falla a veces con muchas descargas a la vez
  for (let i = 0; i < 3 && !(r && r.ok); i++) { if (i) await new Promise(s => setTimeout(s, 600 * i)); r = await fetch(BASE + 'd/' + f, {cache: i ? 'reload' : cache || 'default'}).catch(() => null); }
  if (!r || !r.ok) throw new Error('No se pudo descargar un fichero de datos');
  const b = new Uint8Array(await r.arrayBuffer());
  const c = await crypto.subtle.decrypt({name: 'AES-GCM', iv: b.subarray(0, 12)}, k, b.subarray(12));
  return new Response(new Blob([c]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
let IDX = null;
const indice = (k, nuevo) => { if (!IDX || nuevo) { const p = abre('indice', k, 'no-cache').then(b => JSON.parse(new TextDecoder().decode(b))); IDX = p; p.catch(() => { if (IDX === p) IDX = null; }); } return IDX; };

async function responde(req, u) {
  const k = await clave();
  if (req.mode === 'navigate') {
    const salir = u.searchParams.has('salir'), r = u.pathname.slice(BASE.length);
    if (k && !salir && (r === '' || r === 'index.html')) try { const I = await indice(k, true), e = I[u.searchParams.has('licencias') ? '/static/realista/LICENCIAS.md' : u.searchParams.get('version') === 'realista' ? 'pagina:realista' : 'pagina']; return new Response(await abre(e.f, k), {headers: {'Content-Type': e.ct}}); }
      catch (e) { if (e.name !== 'OperationError') return new Response('No se pudo cargar la vista 3D. Comprueba la conexión y recarga la página.', {status: 502, headers: {'Content-Type': 'text/plain; charset=utf-8'}}); }   // OperationError: cambió la contraseña
    if (salir) IDX = null;
    return fetch(BASE + 'index.html', {cache: 'no-cache'});
  }
  const falla = (c, m) => new Response(JSON.stringify({error: m}), {status: c, headers: {'Content-Type': 'application/json'}});
  if (!k) return falla(401, 'La sesión ha caducado: recarga la página');
  try { const e = (await indice(k))[decodeURIComponent(u.pathname)]; return e ? new Response(await abre(e.f, k), {headers: {'Content-Type': e.ct}}) : falla(404, 'No disponible en la versión web'); }
  catch (e) { return falla(500, e.message); }
}
self.addEventListener('fetch', ev => {
  const u = new URL(ev.request.url); if (u.origin !== self.location.origin) return;
  if (ev.request.mode === 'navigate' || u.pathname.startsWith('/api/') || u.pathname.startsWith('/static/')) ev.respondWith(responde(ev.request, u));
});
