// Mapa: fotos de satélite com data conhecida (Esri World Imagery, arquivo Wayback) e, se houver
// token neste aparelho, o Mapbox. Nesta região as fotos gratuitas têm cerca de 1,2 m por ponto:
// o zoom é travado para não ampliar além do que a foto mostra. Desenhado com MapLibre.
const INICIO = [-60.67, 2.82]; // Roraima; ao abrir, o mapa vai para o terreno
const vazio = { type: 'FeatureCollection', features: [] };

// As cores saem dos tokens do design system.
const cor = (nome) => getComputedStyle(document.documentElement).getPropertyValue(nome).trim();

const esri = (versao) => ({
  tiles: [`https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/WMTS/1.0.0/default028mm/MapServer/tile/${versao}/{z}/{y}/{x}`],
  tileSize: 256, maxzoom: 17, attribution: 'Imagem: Esri, Vantor, Earthstar Geographics',
});

// Fotos disponíveis; a primeira é a que abre.
export function imagens(token) {
  return [
    { id: '2026', nome: 'Jan/2026', fonte: esri(63116) },
    { id: '2024', nome: 'Mar/2024', fonte: esri(22869) },
    ...(token ? [{
      id: 'mapbox', nome: 'Mapbox',
      fonte: {
        tiles: [`https://api.mapbox.com/styles/v1/mapbox/satellite-v9/tiles/512/{z}/{x}/{y}@2x?access_token=${encodeURIComponent(token)}`],
        tileSize: 512, maxzoom: 17, attribution: '<a href="https://www.mapbox.com/about/maps/">© Mapbox</a> © Maxar',
      },
    }] : []),
  ];
}

export async function criarMapa(elemento, token, { imagem, aoRecusarToken } = {}) {
  const lista = imagens(token);
  const fonteDe = (id) => (lista.find((i) => i.id === id) ?? lista[0]).fonte;
  const maplibregl = await import('./vendor/maplibre/maplibre-gl.mjs');
  const mapa = new maplibregl.Map({
    container: elemento,
    style: {
      version: 8,
      sources: { base: { type: 'raster', ...fonteDe(imagem) } },
      layers: [{ id: 'base', type: 'raster', source: 'base' }],
    },
    center: INICIO,
    zoom: 7,
    maxZoom: 17.5,
    attributionControl: { compact: true },
  });
  mapa.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
  mapa.addControl(new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true }, trackUserLocation: true }), 'top-right');
  mapa.addControl(new maplibregl.ScaleControl(), 'bottom-left');
  mapa.on('error', (e) => {
    if (token && [401, 403].includes(e.error?.status)) aoRecusarToken?.();
  });
  await new Promise((pronto) => mapa.once('style.load', pronto));

  for (const id of ['mata', 'terreno', 'rascunho']) mapa.addSource(id, { type: 'geojson', data: vazio });
  const vermelho = cor('--c-chart-late');
  const verde = cor('--c-chart-2');
  const azul = cor('--c-chart-1');
  mapa.addLayer({ id: 'mata', type: 'fill', source: 'mata', paint: { 'fill-color': verde, 'fill-opacity': 0.2 } });
  mapa.addLayer({ id: 'terreno', type: 'line', source: 'terreno', paint: { 'line-color': vermelho, 'line-width': 2.5 } });
  mapa.addLayer({ id: 'rascunho-linha', type: 'line', source: 'rascunho', paint: { 'line-color': azul, 'line-width': 2.5, 'line-dasharray': [2, 1] } });
  mapa.addLayer({
    id: 'rascunho-ponto', type: 'circle', source: 'rascunho', filter: ['==', ['geometry-type'], 'Point'],
    paint: { 'circle-radius': 5, 'circle-color': cor('--c-surface'), 'circle-stroke-color': azul, 'circle-stroke-width': 2 },
  });

  const geo = (id, geometria) => mapa.getSource(id).setData(geometria ? { type: 'Feature', geometry: geometria, properties: {} } : vazio);
  const marca = (classe, texto) => Object.assign(document.createElement('div'), { className: classe, textContent: texto });
  let rotulos = [];
  let alcas = [];
  return {
    imagem: (id) => {
      mapa.removeLayer('base');
      mapa.removeSource('base');
      mapa.addSource('base', { type: 'raster', ...fonteDe(id) });
      mapa.addLayer({ id: 'base', type: 'raster', source: 'base' }, 'mata');
    },
    mata: (geometria) => geo('mata', geometria),
    terreno: (geometria) => geo('terreno', geometria),
    rascunho: (pontos) => mapa.getSource('rascunho').setData({
      type: 'FeatureCollection',
      features: [
        ...(pontos.length > 1 ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: pontos } }] : []),
        ...pontos.map((p) => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: p } })),
      ],
    }),
    rotulos: (itens) => {
      rotulos.forEach((m) => m.remove());
      rotulos = itens.map((r) => new maplibregl.Marker({ element: marca(r.classe ?? 'rotulo', r.texto) }).setLngLat(r.ponto).addTo(mapa));
    },
    cantos: (pontos, aoArrastar) => {
      alcas.forEach((m) => m.remove());
      alcas = pontos.map((p, i) => {
        const m = new maplibregl.Marker({ element: marca('canto', String(i + 1)), draggable: true }).setLngLat(p).addTo(mapa);
        m.on('drag', () => aoArrastar(i, m.getLngLat().toArray()));
        return m;
      });
    },
    aoClicar: (fn) => mapa.on('click', (e) => fn([e.lngLat.lng, e.lngLat.lat])),
    enquadrar: ([oeste, sul, leste, norte]) => mapa.fitBounds([[oeste, sul], [leste, norte]], {
      padding: { top: 72, left: 28, right: 28, bottom: 56 }, maxZoom: 17, duration: 0,
    }),
    visao: () => ({ center: mapa.getCenter(), zoom: mapa.getZoom() }),
    ir: (visao) => mapa.jumpTo(visao),
    destruir: () => mapa.remove(),
  };
}
