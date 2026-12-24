/* ============================================================
   Alerta de câmbio no celular (avisos do painel, servidor/push.js).

   A cada 15 minutos lê o dólar e o euro em reais (AwesomeAPI, grátis,
   sem chave) e guarda o histórico de 30 dias no volume (cambio.json).
   Avisa quando a moeda:
   - fica no menor valor dos últimos 30 dias (baixa, boa para comprar);
   - fica no maior valor dos últimos 30 dias (alta);
   - varia 2% ou mais no dia;
   - passa de um valor de corte que o Samuel escolher (CORTES abaixo).
   No máximo 1 aviso por moeda e direção a cada 6 horas.
   ============================================================ */

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { RAIZ_DADOS } from './dados.js';
import * as push from './push.js';

/* Valores de corte em reais. null = desligado.
   Ex.: USD: { abaixo: 5.30, acima: 6.00 } avisa com dólar abaixo de R$ 5,30 ou acima de R$ 6,00. */
export const CORTES = {
  USD: { abaixo: null, acima: null },
  EUR: { abaixo: null, acima: null },
};
const VARIACAO_DIA = 2;          // % no dia
const DIAS = 30;
const INTERVALO = 6 * 3600e3;    // entre avisos da mesma moeda e direção
const NOMES = { USD: 'Dólar', EUR: 'Euro' };
const API = 'https://economia.awesomeapi.com.br/json';
const ARQ = join(RAIZ_DADOS, 'cambio.json');

export const reais = (v) => 'R$ ' + v.toFixed(2).replace('.', ',');

/* Decide o aviso de uma moeda. `antes` = valores dos 30 dias, sem o atual. */
export function decidir(moeda, valor, pct, antes, corte = {}) {
  const nome = NOMES[moeda];
  const motivos = { baixa: [], alta: [] };
  if (antes.length) {
    if (valor < Math.min(...antes)) motivos.baixa.push(`Menor valor dos últimos ${DIAS} dias.`);
    if (valor > Math.max(...antes)) motivos.alta.push(`Maior valor dos últimos ${DIAS} dias.`);
  }
  if (pct <= -VARIACAO_DIA) motivos.baixa.push(`Caiu ${Math.abs(pct).toFixed(1).replace('.', ',')}% hoje.`);
  if (pct >= VARIACAO_DIA) motivos.alta.push(`Subiu ${pct.toFixed(1).replace('.', ',')}% hoje.`);
  if (corte.abaixo != null && valor < corte.abaixo) motivos.baixa.push(`Abaixo do seu corte de ${reais(corte.abaixo)}.`);
  if (corte.acima != null && valor > corte.acima) motivos.alta.push(`Acima do seu corte de ${reais(corte.acima)}.`);
  return ['baixa', 'alta'].filter((d) => motivos[d].length).map((direcao) => ({
    direcao,
    titulo: direcao === 'baixa' ? `📉 ${nome} em baixa: ${reais(valor)}` : `📈 ${nome} em alta: ${reais(valor)}`,
    texto: motivos[direcao].join(' ') + (direcao === 'baixa' ? ' Bom momento para comprar.' : ' Caro para comprar agora.'),
  }));
}

async function lerEstado() { try { return JSON.parse(await readFile(ARQ, 'utf8')); } catch { return { historico: {}, avisos: {} }; } }
const gravar = (e) => mkdir(RAIZ_DADOS, { recursive: true }).then(() => writeFile(ARQ, JSON.stringify(e), 'utf8'));
const buscar = (caminho) => fetch(`${API}/${caminho}`, { signal: AbortSignal.timeout(15000) }).then((r) => { if (!r.ok) throw new Error('cotação ' + r.status); return r.json(); });

export async function cotacoes() {
  const d = await buscar('last/USD-BRL,EUR-BRL');
  return Object.keys(NOMES).map((m) => ({ moeda: m, valor: Number(d[m + 'BRL'].bid), pct: Number(d[m + 'BRL'].pctChange) }));
}

async function conferir() {
  const e = await lerEstado();
  const agora = Date.now();
  const primeira = !Object.keys(e.historico).length;
  for (const { moeda, valor, pct } of await cotacoes()) {
    let h = e.historico[moeda];
    if (!h?.length) {   // 1º uso: puxa os 30 dias da própria API para já comparar
      h = (await buscar(`daily/${moeda}-BRL/${DIAS}`)).map((x) => [Number(x.timestamp) * 1000, Number(x.bid)]);
    }
    h = h.filter(([t]) => t > agora - DIAS * 864e5);
    for (const a of decidir(moeda, valor, pct, h.map(([, v]) => v), CORTES[moeda])) {
      const chave = moeda + '-' + a.direcao;
      if (agora - (e.avisos[chave] || 0) < INTERVALO) continue;
      e.avisos[chave] = agora;
      await push.avisar({ titulo: a.titulo, texto: a.texto, url: '/admin/' });
    }
    h.push([agora, valor]);
    e.historico[moeda] = h;
  }
  await gravar(e);
  if (primeira) await teste();   // 1ª checagem no ar: confirma no celular que ligou
}

/* Aviso de teste com os valores de agora. */
export async function teste() {
  const c = await cotacoes();
  return push.avisar({
    titulo: '💱 Alerta de câmbio ligado',
    texto: c.map((x) => `${NOMES[x.moeda]} ${reais(x.valor)}`).join(' · ') + '. Aviso quando estiver baixo ou alto.',
    url: '/admin/',
  });
}

export function iniciar() {
  const vez = () => conferir().catch((err) => console.error('[cambio]', err.message));
  vez();
  setInterval(vez, 15 * 60 * 1000).unref();
}
