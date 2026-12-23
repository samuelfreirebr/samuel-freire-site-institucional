/* ============================================================
   Contratos no painel do cliente: o cliente guarda o modelo do
   contrato dele (com marcas como {{CLIENT_NAME}}), preenche os dados
   de cada cliente final e tira o PDF. Mesmo montador e mesma página
   de impressão do contrato do Samuel (servidor/contrato.js), sem IA:
   marca sem valor vira "[PREENCHER: ...]".

   Fica em /dados/contratos-cliente/<site>.json. Nada é apagado.
   Começa com a South Legacy (teste, 23/12/2026).
   ============================================================ */

import { promises as fs } from 'node:fs';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { RAIZ_DADOS } from './dados.js';
import { montar } from './contrato.js';

// Site do painel com contrato ligado: nome da empresa que aparece no topo do PDF.
const SITES = {
  'south-legacy': { empresa: 'South Legacy Construction LLC' },
};

// Os dados que o cliente preenche em cada contrato. A marca vai no modelo.
export const CAMPOS = [
  ['CLIENT_NAME', 'Nome do cliente'],
  ['CLIENT_PHONE', 'Telefone'],
  ['CLIENT_EMAIL', 'E-mail'],
  ['PROJECT_ADDRESS', 'Endereço da obra'],
  ['SCOPE', 'Serviço contratado'],
  ['PRICE', 'Valor total'],
  ['PAYMENT', 'Forma de pagamento'],
  ['START_DATE', 'Início previsto'],
  ['DURATION', 'Prazo da obra'],
];

// Ponto de partida até o cliente colar o contrato dele. Só estrutura,
// nenhuma cláusula jurídica: quem escreve as cláusulas é o cliente.
export const MODELO_INICIAL = `CONSTRUCTION SERVICES AGREEMENT

CLIENT
{{CLIENT_NAME}}
Phone: {{CLIENT_PHONE}}
E-mail: {{CLIENT_EMAIL}}

CONTRACTOR
{{EMPRESA}}

1. PROJECT
1.1. Project address: {{PROJECT_ADDRESS}}
1.2. Scope of work: {{SCOPE}}

2. PRICE AND PAYMENT
2.1. Total price: {{PRICE}}
2.2. Payment terms: {{PAYMENT}}

3. SCHEDULE
3.1. Estimated start date: {{START_DATE}}
3.2. Estimated duration: {{DURATION}}

4. TERMS
4.1. [PREENCHER: cole aqui as cláusulas do seu contrato atual]

Date: {{DATE}}

CLIENT
____________________________________
{{CLIENT_NAME}}

CONTRACTOR
____________________________________
{{EMPRESA}}
`;

const PASTA = path.join(RAIZ_DADOS, 'contratos-cliente');
const arq = (site) => path.join(PASTA, site + '.json');
const corte = (s, n) => String(s ?? '').trim().slice(0, n);

export const temContrato = (site) => Boolean(SITES[site]);
export const empresa = (site) => SITES[site]?.empresa || '';

async function ler(site) {
  try { return JSON.parse(await fs.readFile(arq(site), 'utf8')); } catch { return { modelo: '', contratos: [] }; }
}
async function gravar(site, d) {
  await fs.mkdir(PASTA, { recursive: true });
  await fs.writeFile(arq(site) + '.tmp', JSON.stringify(d, null, 1), 'utf8');
  await fs.rename(arq(site) + '.tmp', arq(site));
}
// Uma gravação por vez: dois salvamentos juntos não perdem contrato.
let fila = Promise.resolve();
const naFila = (fn) => { const r = fila.then(fn, fn); fila = r.catch(() => {}); return r; };

export function preencher(modelo, campos, nomeEmpresa) {
  const c = { EMPRESA: nomeEmpresa, DATE: new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' }) };
  for (const [k, rotulo] of CAMPOS) c[k] = corte(campos?.[k], 2000) || `[PREENCHER: ${rotulo}]`;
  return montar(modelo || MODELO_INICIAL, c);
}

export async function listar(site) {
  if (!temContrato(site)) return null;
  const d = await ler(site);
  return { modelo: d.modelo || MODELO_INICIAL, campos: CAMPOS, contratos: d.contratos.slice().sort((a, b) => b.atualizadoEm.localeCompare(a.atualizadoEm)) };
}

export const lerContrato = async (site, id) => (await ler(site)).contratos.find((c) => c.id === id) || null;

export function salvarModelo(site, texto) {
  return naFila(async () => {
    if (!temContrato(site)) throw new Error('O contrato não está ligado neste painel.');
    const t = corte(texto, 100000);
    if (!t) throw new Error('O modelo está vazio.');
    const d = await ler(site);
    d.modelo = t;
    await gravar(site, d);
    return { ok: true };
  });
}

// Novo ou o mesmo de novo (com `id`): monta o texto do modelo atual.
export function salvar(site, dado) {
  return naFila(async () => {
    if (!temContrato(site)) throw new Error('O contrato não está ligado neste painel.');
    const d = await ler(site);
    const antigo = dado.id ? d.contratos.find((c) => c.id === dado.id) : null;
    if (dado.id && !antigo) throw new Error('Contrato não encontrado.');
    const campos = Object.fromEntries(CAMPOS.map(([k]) => [k, corte(dado.campos?.[k], 2000)]));
    if (!campos.CLIENT_NAME) throw new Error('Escreva o nome do cliente.');
    const agora = new Date().toISOString();
    const c = antigo || { id: randomBytes(5).toString('hex'), criadoEm: agora };
    Object.assign(c, { campos, texto: preencher(d.modelo, campos, empresa(site)), atualizadoEm: agora });
    if (!antigo) d.contratos.push(c);
    await gravar(site, d);
    return { ok: true, id: c.id, lacunas: (c.texto.match(/\[PREENCHER/g) || []).length };
  });
}

/* node servidor/contratos-cliente.js  confere o preenchimento. */
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { strict: assert } = await import('node:assert');
  const t = preencher('', { CLIENT_NAME: 'John Doe', PRICE: '$ 12,000' }, 'ACME');
  assert.ok(t.includes('John Doe') && t.includes('$ 12,000') && t.includes('ACME'));
  assert.ok(t.includes('[PREENCHER: Telefone]'));
  assert.equal(preencher('Hi {{CLIENT_NAME}}', { CLIENT_NAME: 'Ana' }, 'X'), 'Hi Ana');
  console.log('contratos-cliente.js: tudo certo');
}
