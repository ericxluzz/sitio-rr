// A medição viaja dentro do próprio link, depois do "#". Essa parte do endereço
// não é enviada ao servidor que hospeda o app.
const MAX = 600;

const arredondar = ([lon, lat]) => [+lon.toFixed(7), +lat.toFixed(7)];
const ponto = (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90;
const anel = (a) => Array.isArray(a) && a.length >= 3 && a.length <= MAX && a.every(ponto);

export function paraLink({ terreno, frente, marcas }, base) {
  const dados = {
    v: 1,
    t: terreno.map(arredondar),
    f: frente,
    m: marcas.map((m) => [m.tipo, m.geometria.coordinates[0].map(arredondar)]),
  };
  const texto = btoa(JSON.stringify(dados)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
  return `${base}#m=${texto}`;
}

/** Lê o "#m=..." do endereço. Devolve null se não houver ou se vier estragado. */
export function doLink(hash) {
  if (!hash.startsWith('#m=') || hash.length > 40_000) return null;
  try {
    const d = JSON.parse(atob(hash.slice(3).replaceAll('-', '+').replaceAll('_', '/')));
    if (d.v !== 1 || !anel(d.t)) return null;
    return {
      terreno: d.t,
      frente: Number.isInteger(d.f) && d.f >= 0 && d.f < d.t.length ? d.f : undefined,
      marcas: (Array.isArray(d.m) ? d.m : []).slice(0, 40)
        .filter(([tipo, a]) => (tipo === 'mata' || tipo === 'livre') && anel(a))
        .map(([tipo, a]) => ({ tipo, geometria: { type: 'Polygon', coordinates: [a] } })),
    };
  } catch {
    return null;
  }
}
