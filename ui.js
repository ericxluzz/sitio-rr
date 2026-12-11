// Pequenas peças usadas pela tela.
export const $ = (s) => document.querySelector(s);

// Todo texto entra como texto, nunca como HTML.
export function el(tag, props = {}, ...filhos) {
  const no = Object.assign(document.createElement(tag), props);
  no.append(...filhos.filter((f) => f !== null && f !== undefined));
  return no;
}

export function icone(id) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  const uso = document.createElementNS(ns, 'use');
  uso.setAttribute('href', `#${id}`);
  svg.append(uso);
  svg.dataset.i = id;
  return svg;
}

export const ler = (chave, padrao) => {
  try { return JSON.parse(localStorage.getItem(chave)) ?? padrao; } catch { return padrao; }
};
export const gravar = (chave, valor) => {
  try {
    localStorage.setItem(chave, JSON.stringify(valor));
    return true;
  } catch {
    return false;
  }
};
export const num = (n) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
export const poligono = (pontos) => ({ type: 'Polygon', coordinates: [[...pontos, pontos[0]]] });
