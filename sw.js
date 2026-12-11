// Guarda o próprio app para abrir com internet fraca. Fotos de satélite não são guardadas aqui.
const CACHE = 'sitio-rr-v15';
const ARQUIVOS = [
  './', 'app.js', 'mapa.js', 'medidas.js', 'ui.js', 'link.js', 'cobertura.js',
  'ds/fonts.css', 'ds/colors.css', 'ds/radius.css', 'ds/spacing.css', 'ds/typography.css', 'ds/sizes.css',
  'ds/borders.css', 'ds/motion.css', 'ds/base.css', 'ds/components.css',
  'estilo.css', 'manifest.webmanifest', 'icone.svg', 'icone-192.png',
  'vendor/maplibre/maplibre-gl.css', 'vendor/maplibre/maplibre-gl.mjs', 'vendor/maplibre/maplibre-gl-worker.mjs',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((nomes) => Promise.all(nomes.filter((n) => n !== CACHE).map((n) => caches.delete(n))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  // Rede primeiro; o cache só entra quando não há conexão.
  e.respondWith(fetch(e.request)
    .then((r) => {
      if (r.ok) {
        const copia = r.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copia));
      }
      return r;
    })
    .catch(() => caches.match(e.request).then((r) => r ?? Response.error())));
});
