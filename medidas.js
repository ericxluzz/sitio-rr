// Medidas de um polígono: lados, perímetro, área e direção.
// Cálculo em plano local sobre o elipsoide da Terra (WGS84, o mesmo do SIRGAS2000 na prática),
// o mesmo princípio do georreferenciamento rural. A precisão final depende dos cantos marcados.
const A = 6_378_137;
const E2 = 0.00669437999014;
const RAD = Math.PI / 180;

// Converte longitude/latitude em metros, usando a curvatura da Terra na latitude do lugar.
function plano(pontos) {
  const [lon0] = pontos[0];
  const lat0 = pontos.reduce((s, p) => s + p[1], 0) / pontos.length;
  const w = 1 - E2 * Math.sin(lat0 * RAD) ** 2;
  const kx = RAD * (A / Math.sqrt(w)) * Math.cos(lat0 * RAD);
  const ky = RAD * ((A * (1 - E2)) / w ** 1.5);
  return ([lon, lat]) => [(lon - lon0) * kx, (lat - lat0) * ky];
}

const dobroDaArea = (xy) => xy.reduce((s, [x, y], i) => {
  const [x2, y2] = xy[(i + 1) % xy.length];
  return s + x * y2 - x2 * y;
}, 0);

/** Área em m² de um Polygon ou MultiPolygon (descontando buracos). */
export function areaM2(geometria) {
  if (!geometria) return 0;
  const poligonos = geometria.type === 'Polygon' ? [geometria.coordinates] : geometria.coordinates;
  const paraXY = plano(poligonos[0][0]);
  return poligonos.reduce((total, aneis) => total + aneis.reduce((s, anel, i) => {
    const a = Math.abs(dobroDaArea(anel.map(paraXY))) / 2;
    return s + (i ? -a : a);
  }, 0), 0);
}

export function distancia(a, b) {
  const paraXY = plano([a, b]);
  const [x1, y1] = paraXY(a);
  const [x2, y2] = paraXY(b);
  return Math.hypot(x2 - x1, y2 - y1);
}

export function abrirAnel(anel) {
  const fechado = anel.length > 1 && String(anel[0]) === String(anel.at(-1));
  return fechado ? anel.slice(0, -1) : [...anel];
}

export function medir(anel) {
  const cantos = abrirAnel(anel);
  const n = cantos.length;
  if (n < 2) return { cantos, lados: [], area_m2: 0, perimetro_m: 0 };
  const xy = cantos.map(plano(cantos));
  const cx = xy.reduce((s, p) => s + p[0], 0) / n;
  const cy = xy.reduce((s, p) => s + p[1], 0) / n;

  const lados = [];
  const total = n > 2 ? n : n - 1; // com 2 pontos há só uma linha
  for (let i = 0; i < total; i++) {
    const j = (i + 1) % n;
    const [x1, y1] = xy[i];
    const [x2, y2] = xy[j];
    // Para que lado do terreno esta divisa está virada.
    const dx = (x1 + x2) / 2 - cx;
    const dy = (y1 + y2) / 2 - cy;
    const face = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'leste' : 'oeste') : (dy > 0 ? 'norte' : 'sul');
    lados.push({
      de: i + 1,
      ate: j + 1,
      metros: Math.hypot(x2 - x1, y2 - y1),
      face,
      azimute: (Math.atan2(x2 - x1, y2 - y1) / RAD + 360) % 360,
      meio: [(cantos[i][0] + cantos[j][0]) / 2, (cantos[i][1] + cantos[j][1]) / 2],
    });
  }
  return {
    cantos,
    lados,
    area_m2: n > 2 ? Math.abs(dobroDaArea(xy)) / 2 : 0,
    perimetro_m: lados.reduce((s, l) => s + l.metros, 0),
  };
}

export function paraKml(anel, nome) {
  const cantos = abrirAnel(anel);
  const texto = nome.replace(/[<>&]/g, ' ');
  const pontos = [...cantos, cantos[0]].map(([x, y]) => `${x},${y},0`).join(' ');
  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document><Placemark><name>${texto}</name>
<Polygon><outerBoundaryIs><LinearRing><coordinates>${pontos}</coordinates></LinearRing></outerBoundaryIs></Polygon>
</Placemark></Document></kml>
`;
}
