// Medição: área, mata, área livre, lados e envio por link.
import { criarMapa, imagens } from './mapa.js';
import { medir, distancia, paraKml } from './medidas.js';
import { paraLink, doLink } from './link.js';
import { $, el, icone, ler, gravar, num, poligono } from './ui.js';

const metros = (m) => `${Math.round(m).toLocaleString('pt-BR')} m`;
const copia = (o) => JSON.parse(JSON.stringify(o));
const dataBr = (iso) => iso.split('-').reverse().join('/');

const MODOS = {
  terreno: 'Toque em cada canto do terreno.',
  mata: 'Contorne a mata, canto por canto.',
  livre: 'Contorne a área livre, canto por canto.',
  regua: 'Toque nos pontos para medir.',
  editar: 'Arraste os cantos até as cercas.',
};

const estado = {
  terreno: [], // cantos, sem repetir o primeiro
  frente: 0, // índice do lado da frente
  marcas: [], // { tipo: 'mata' | 'livre', geometria }
  cobertura: null, // null = lendo a imagem
  modo: null,
  pontos: [],
  mapa: null,
};

/* ---------- terreno ---------- */

const temTerreno = () => estado.terreno.length > 2;

const menorLado = (pontos) => {
  const { lados } = medir(pontos);
  return lados.reduce((menor, l, i) => (l.metros < lados[menor].metros ? i : menor), 0);
};

function limites(pontos) {
  const xs = pontos.map((p) => p[0]);
  const ys = pontos.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

const medicaoAtual = () => copia({
  terreno: estado.terreno, frente: estado.frente, marcas: estado.marcas,
});
const guardar = () => gravar('medicao', medicaoAtual());

function carregar(m) {
  estado.terreno = m?.terreno ?? [];
  estado.frente = m?.frente ?? (temTerreno() ? menorLado(estado.terreno) : 0);
  estado.marcas = (m?.marcas ?? []).filter((x) => x.tipo === 'mata' || x.tipo === 'livre');
}

let versaoCobertura = 0;
async function recalcular() {
  const versao = ++versaoCobertura;
  estado.cobertura = null;
  desenhar();
  if (!temTerreno()) return;
  let resultado;
  try {
    const { cobertura } = await import('./cobertura.js');
    resultado = await cobertura(poligono(estado.terreno), estado.marcas);
  } catch (erro) {
    resultado = { erro: navigator.onLine ? erro.message : 'Sem internet.' };
  }
  if (versao !== versaoCobertura) return;
  estado.cobertura = resultado;
  desenhar();
}

/* ---------- tela ---------- */

function desenhar() {
  desenharMapa();
  desenharResultado();
  desenharMarcas();
  desenharEnvio();
}

function desenharMapa() {
  const mapa = estado.mapa;
  if (!mapa) return;
  const rascunhando = estado.modo !== null && estado.modo !== 'editar';
  mapa.mata(estado.modo === 'editar' ? null : estado.cobertura?.mata ?? null);
  const contorno = estado.modo === 'editar' ? estado.pontos : estado.terreno;
  mapa.terreno(contorno.length > 2 ? poligono(contorno) : null);
  mapa.rascunho(rascunhando ? estado.pontos : []);
  desenharRotulos();
}

function desenharRotulos() {
  const pontos = estado.modo ? estado.pontos : estado.terreno;
  let rotulos = [];
  if (pontos.length > 1) {
    const { lados } = medir(pontos);
    const visiveis = estado.modo === 'regua' ? lados.slice(0, pontos.length - 1) : lados;
    // Contornos com muitos pontos ficam sem rótulo por trecho.
    if (visiveis.length <= 16) rotulos = visiveis.map((l) => ({ ponto: l.meio, texto: metros(l.metros) }));
    if (!estado.modo && pontos.length <= 16) {
      rotulos.push(...pontos.map((p, i) => ({ ponto: p, texto: String(i + 1), classe: 'numero' })));
    }
  }
  estado.mapa?.rotulos(rotulos);
}

// A seta mostra para que lado do mapa a divisa está virada.
const SETAS = { norte: 'i-cima', sul: 'i-baixo', leste: 'i-direita', oeste: 'i-esquerda' };

function nomeDoLado(lados, i) {
  if (i === estado.frente) return 'Frente';
  const opostos = { norte: 'sul', sul: 'norte', leste: 'oeste', oeste: 'leste' };
  return lados[i].face === opostos[lados[estado.frente].face] ? 'Fundo' : `Lateral ${lados[i].face}`;
}

const cartao = (rotulo, valor, detalhe, simbolo) => el('div', { className: 'e-card e-kpi' },
  el('span', { className: 'e-kpi__label' }, icone(simbolo), rotulo),
  valor === null ? el('span', { className: 'e-skel valor' }) : el('span', { className: 'e-kpi__value', textContent: valor }),
  detalhe ? el('span', { className: 'e-kpi__delta', textContent: detalhe }) : null);

function desenharResultado() {
  const vazio = !temTerreno();
  document.querySelectorAll('[data-com-terreno]').forEach((x) => { x.hidden = vazio; });
  if (vazio) {
    $('#resultado').replaceChildren(el('div', { className: 'e-callout', textContent: 'Nenhum terreno ainda. Abra o link que você recebeu ou toque em Desenhar terreno.' }));
    $('#nota').parentElement.hidden = true;
    return;
  }
  const m = medir(estado.terreno);
  const total = m.area_m2 / 10_000;
  const c = estado.cobertura;
  const pct = (ha) => (total ? Math.round((ha / total) * 100) : 0);

  const parte = (rotulo, campo, simbolo) => {
    if (!c) return cartao(rotulo, null, 'lendo a imagem…', simbolo);
    if (c.erro) return cartao(rotulo, '—', '', simbolo);
    return cartao(rotulo, `${num(c[campo])} ha`, `${pct(c[campo])}%`, simbolo);
  };

  const cartaoTotal = cartao('Área total', `${num(total)} ha`, `${Math.round(m.area_m2).toLocaleString('pt-BR')} m² · contorno de ${metros(m.perimetro_m)}`, 'i-total');
  cartaoTotal.classList.add('total');

  const barra = c && !c.erro ? el('div', { className: 'e-meter', role: 'img', ariaLabel: `${pct(c.mata_ha)}% de mata` },
    el('div', { className: 'e-meter__fill verde', style: `width:${pct(c.mata_ha)}%` })) : null;

  const erro = c?.erro ? el('div', { className: 'e-callout e-callout--bad', role: 'alert' },
    el('span', { textContent: `Não consegui ler a mata. ${c.erro}`, style: 'flex:1' }),
    el('button', { type: 'button', className: 'e-btn e-btn--secondary e-btn--sm', onclick: recalcular }, icone('i-recarregar'), 'Tentar de novo')) : null;

  const lados = m.lados.length <= 16
    ? m.lados.map((l, i) => el('button', {
      type: 'button', className: 'lado', ariaPressed: String(i === estado.frente), title: 'Marcar como frente',
      onclick: () => { estado.frente = i; guardar(); desenharResultado(); },
    }, el('span', {}, icone(SETAS[l.face]), `${nomeDoLado(m.lados, i)} · ${l.de} a ${l.ate}`), el('span', { textContent: metros(l.metros) })))
    : [el('p', { className: 'lado', textContent: `Contorno de ${metros(m.perimetro_m)}` })];

  $('#resultado').replaceChildren(...[
    cartaoTotal,
    el('div', { className: 'duas' }, parte('Mata', 'mata_ha', 'i-mata'), parte('Área livre', 'livre_ha', 'i-livre')),
    barra,
    erro,
    el('div', { className: 'e-card' },
      el('div', { className: 'e-card__head' }, el('h2', { className: 'e-card__title' }, icone('i-regua'), 'Lados')),
      ...lados),
  ].filter(Boolean));

  $('#nota').parentElement.hidden = false;
  const imagem = c?.imagem ? `Mata lida da imagem de satélite de ${dataBr(c.imagem)}. ` : '';
  $('#nota').textContent = `${imagem}Toque num lado para marcá-lo como frente. Medida feita pela foto: cada canto pode estar alguns metros fora.`;
}

function desenharMarcas() {
  $('#marcas').replaceChildren(...estado.marcas.map((m, i) => {
    const rotulo = `${m.tipo === 'mata' ? 'Mata' : 'Livre'} marcada · ${num(medir(m.geometria.coordinates[0]).area_m2 / 10_000)} ha`;
    const apagar = el('button', {
      type: 'button', className: 'e-iconbtn', ariaLabel: `Apagar ${rotulo}`,
      onclick: () => { estado.marcas.splice(i, 1); guardar(); recalcular(); },
    }, icone('i-apagar'));
    return el('li', { className: 'e-card' }, el('span', {}, icone(m.tipo === 'mata' ? 'i-mata' : 'i-livre'), rotulo), apagar);
  }));
}

/* ---------- envio ---------- */

const base = () => `${window.location.origin}${window.location.pathname}`;

function resumo() {
  const m = medir(estado.terreno);
  const c = estado.cobertura;
  const nomes = m.lados.length <= 16 ? m.lados.map((l, i) => `${nomeDoLado(m.lados, i)}: ${metros(l.metros)}`) : [];
  return [
    'Sítio RR (medida não oficial)',
    `Área total: ${num(m.area_m2 / 10_000)} ha`,
    c && !c.erro ? `Mata: ${num(c.mata_ha)} ha · Livre: ${num(c.livre_ha)} ha` : null,
    ...nomes,
  ].filter(Boolean).join('\n');
}

function avisarEnvio(texto) {
  $('#aviso-envio').textContent = texto;
  $('#aviso-envio').hidden = !texto;
}

async function enviar() {
  const url = paraLink(medicaoAtual(), base());
  const texto = resumo();
  const local = ['localhost', '127.0.0.1'].includes(window.location.hostname)
    ? ' Este link só abre neste computador até o app ser publicado.' : '';
  try {
    if (navigator.share && !local) {
      await navigator.share({ title: 'Sítio RR', text: texto, url });
      return avisarEnvio('');
    }
    await navigator.clipboard.writeText(`${texto}\n${url}`);
    return avisarEnvio(`Medidas e link copiados. Cole na conversa.${local}`);
  } catch (erro) {
    if (erro.name === 'AbortError') return undefined;
    return window.prompt('Copie o link:', url);
  }
}

function baixarKml() {
  const arquivo = new Blob([paraKml(estado.terreno, 'Sítio RR')], { type: 'application/vnd.google-earth.kml+xml' });
  const a = el('a', { href: URL.createObjectURL(arquivo), download: 'sitio-rr.kml' });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// "Fixa" é a medição de referência: a que veio no link ou a salva neste computador.
function desenharEnvio() {
  const fixa = ler('medicao-fixa', null);
  const mudou = Boolean(fixa?.terreno) && (fixa.terreno.length !== estado.terreno.length
    || fixa.terreno.some((p, i) => distancia(p, estado.terreno[i]) > 0.5)
    || (fixa.marcas?.length ?? 0) !== estado.marcas.length);
  $('#voltar').hidden = !mudou;
}

function voltarFixa() {
  const fixa = ler('medicao-fixa', null);
  if (!fixa) return;
  sairDoModo();
  carregar(fixa);
  guardar();
  recalcular();
  enquadrarTerreno();
}

// Abre a medição que veio no link; ela passa a ser a fixa deste aparelho.
// O link continua na barra de endereço: assim ele não se perde ao copiar o endereço
// ou ao passar do navegador do WhatsApp para o Chrome.
function abrirLink() {
  const recebida = doLink(window.location.hash);
  if (!recebida) return false;
  gravar('medicao-fixa', recebida);
  // Recarregar a mesma página não desfaz o que a pessoa ajustou depois.
  if (ler('link-aberto', '') === window.location.hash && ler('medicao', null)?.terreno?.length) return false;
  gravar('link-aberto', window.location.hash);
  carregar(recebida);
  guardar();
  return true;
}

/* ---------- modos: desenhar, medir, marcar, ajustar ---------- */

function textoDaBarra() {
  const { modo, pontos } = estado;
  let texto = MODOS[modo];
  if (modo === 'regua' && pontos.length > 1) {
    const total = medir(pontos).lados.slice(0, pontos.length - 1).reduce((s, l) => s + l.metros, 0);
    texto = `Distância: ${metros(total)}`;
  } else if (modo !== 'regua' && pontos.length > 2) {
    texto = `${texto} ${num(medir(pontos).area_m2 / 10_000)} ha`;
  }
  $('#barra span').textContent = texto;
}

function atualizarRascunho() {
  textoDaBarra();
  estado.mapa?.rascunho(estado.pontos);
  desenharRotulos();
}

function sairDoModo() {
  estado.modo = null;
  estado.pontos = [];
  estado.mapa?.cantos([], null);
  $('#barra').hidden = true;
  $('#imagens').hidden = false;
  desenharMapa();
}

function arrastarCanto(i, p) {
  estado.pontos[i] = p;
  estado.mapa.terreno(poligono(estado.pontos));
  desenharRotulos();
  textoDaBarra();
}

function entrarNoModo(modo) {
  sairDoModo();
  estado.modo = modo;
  if (modo === 'editar') estado.pontos = estado.terreno.map((p) => [...p]);
  $('#barra').hidden = false;
  $('#desfazer').hidden = modo === 'editar';
  $('#concluir span').textContent = modo === 'regua' ? 'Fechar' : 'Concluir';
  textoDaBarra();
  desenharMapa();
  if (modo === 'editar') {
    enquadrarTerreno();
    estado.mapa?.cantos(estado.pontos, arrastarCanto);
  }
}

function concluir() {
  const { modo, pontos } = estado;
  if (modo === 'regua') return sairDoModo();
  if (pontos.length < 3) {
    $('#barra span').textContent = 'Marque pelo menos 3 cantos.';
    return undefined;
  }
  const cantos = pontos.map((p) => [...p]);
  sairDoModo();
  if (modo === 'terreno') {
    carregar({ terreno: cantos });
  } else if (modo === 'editar') {
    estado.terreno = cantos;
  } else {
    estado.marcas.push({ tipo: modo, geometria: poligono(cantos) });
  }
  guardar();
  return recalcular();
}

/* ---------- mapa e início ---------- */

const token = () => ler('mapbox', '');

function enquadrarTerreno() {
  if (temTerreno()) estado.mapa?.enquadrar(limites(estado.terreno));
}

function desenharImagens() {
  const lista = imagens(token());
  const atual = lista.some((i) => i.id === ler('imagem', '')) ? ler('imagem', '') : lista[0].id;
  $('#imagens').replaceChildren(...lista.map((i) => el('button', {
    type: 'button', className: 'e-chip', textContent: i.nome, ariaPressed: String(i.id === atual),
    onclick: () => {
      gravar('imagem', i.id);
      estado.mapa?.imagem(i.id);
      desenharImagens();
    },
  })));
}

async function abrirMapa() {
  const visao = estado.mapa?.visao();
  estado.mapa?.destruir();
  estado.mapa = null;
  const novo = await criarMapa($('#mapa'), token(), {
    imagem: ler('imagem', ''),
    // Token recusado: descarta e segue com as outras fotos.
    aoRecusarToken: () => {
      if (!token()) return;
      gravar('mapbox', '');
      gravar('imagem', '');
      abrirMapa();
    },
  });
  estado.mapa = novo;
  novo.aoClicar((p) => {
    if (!estado.modo || estado.modo === 'editar') return;
    estado.pontos.push(p);
    atualizarRascunho();
  });
  desenharImagens();
  desenharMapa();
  if (visao) novo.ir(visao);
  else enquadrarTerreno();
}

function ligarEventos() {
  document.querySelectorAll('[data-modo]').forEach((b) => b.addEventListener('click', () => entrarNoModo(b.dataset.modo)));
  $('#concluir').addEventListener('click', concluir);
  $('#cancelar').addEventListener('click', sairDoModo);
  $('#desfazer').addEventListener('click', () => { estado.pontos.pop(); atualizarRascunho(); });
  $('#enviar').addEventListener('click', enviar);
  $('#kml').addEventListener('click', baixarKml);
  $('#voltar').addEventListener('click', voltarFixa);
  window.addEventListener('hashchange', () => {
    sairDoModo();
    if (!abrirLink()) return;
    recalcular();
    enquadrarTerreno();
  });
}

async function iniciar() {
  ligarEventos();
  if (!abrirLink()) {
    // No computador de quem montou, a medição fixa vem de um arquivo local (não é publicado).
    if (['localhost', '127.0.0.1'].includes(window.location.hostname)) {
      const arquivo = await fetch('terreno-inicial.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
      if (arquivo) gravar('medicao-fixa', arquivo);
    }
    carregar(ler('medicao', null) ?? ler('medicao-fixa', null));
  }
  recalcular();
  await abrirMapa();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}

iniciar();
