/* ============================================================
   Contratos no painel do cliente: o cliente guarda um ou mais
   modelos de contrato (com marcas como {{CLIENT_NAME}}), preenche
   os dados de cada cliente final (à mão ou a partir da transcrição
   de um áudio, pela IA) e pode mudar qualquer cláusula do contrato
   antes de tirar o PDF. Mesma página de impressão do contrato do
   Samuel (servidor/contrato.js). Marca sem valor vira "[PREENCHER: ...]".

   Fica em /dados/contratos-cliente/<site>.json. Nada é apagado.
   Os textos dos contratos do cliente ficam só no volume de dados,
   nunca no repositório (o GitHub é público).
   ============================================================ */

import { promises as fs } from 'node:fs';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { RAIZ_DADOS } from './dados.js';
import { montar } from './contrato.js';
import { temChaveIa, pedirJsonIa } from './proposta-ia.js';

// Site do painel com contrato ligado: nome da empresa que aparece no topo do PDF.
const SITES = {
  'south-legacy': { empresa: 'South Legacy Construction LLC' },
};

// Os dados que o cliente preenche. O formulário mostra só os que o modelo usa.
export const CAMPOS = [
  ['DATE', 'Data do contrato'],
  ['CLIENT_NAME', 'Nome do cliente'],
  ['PROJECT_ADDRESS', 'Endereço da obra'],
  ['CLIENT_PHONE', 'Telefone'],
  ['CLIENT_EMAIL', 'E-mail'],
  ['PROJECT', 'Obra (ex.: bathroom remodeling)'],
  ['SCOPE', 'Escopo do serviço'],
  ['PRICE', 'Valor total'],
  ['DEPOSIT', 'Entrada (depósito)'],
  ['FINAL_PAYMENT', 'Pagamento final'],
  ['START_DATE', 'Início previsto'],
  ['END_DATE', 'Término previsto'],
];
const CHAVES = CAMPOS.map(([k]) => k);

// Ponto de partida até o cliente colar o contrato dele. Só estrutura.
export const MODELO_INICIAL = `SERVICE AGREEMENT

Date: {{DATE}}

CLIENT
{{CLIENT_NAME}}
Phone: {{CLIENT_PHONE}}
E-mail: {{CLIENT_EMAIL}}

CONTRACTOR
{{EMPRESA}}

1. PROJECT
1.1. Project address: {{PROJECT_ADDRESS}}
1.2. Scope of work:
{{SCOPE}}

2. PRICE
2.1. Total price: {{PRICE}}

3. TERMS
3.1. [PREENCHER: cole aqui as cláusulas do seu contrato]
`;

const PASTA = path.join(RAIZ_DADOS, 'contratos-cliente');
const arq = (site) => path.join(PASTA, site + '.json');
const corte = (s, n) => String(s ?? '').trim().slice(0, n);
const hoje = () => new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' });

export const temContrato = (site) => Boolean(SITES[site]);
export const empresa = (site) => SITES[site]?.empresa || '';
export const camposDoModelo = (texto) => CAMPOS.filter(([k]) => String(texto).includes(`{{${k}}}`));

async function ler(site) {
  let d;
  try { d = JSON.parse(await fs.readFile(arq(site), 'utf8')); } catch { d = { contratos: [] }; }
  // Versão de 23/12 guardava um modelo só, em `modelo`.
  if (!d.modelos) d.modelos = d.modelo ? [{ id: 'padrao', nome: 'Contract', texto: d.modelo }] : [];
  return d;
}
async function gravar(site, d) {
  await fs.mkdir(PASTA, { recursive: true });
  await fs.writeFile(arq(site) + '.tmp', JSON.stringify(d, null, 1), 'utf8');
  await fs.rename(arq(site) + '.tmp', arq(site));
}
// Uma gravação por vez: dois salvamentos juntos não perdem contrato.
let fila = Promise.resolve();
const naFila = (fn) => { const r = fila.then(fn, fn); fila = r.catch(() => {}); return r; };

const modelos = (d) => d.modelos.length ? d.modelos : [{ id: 'padrao', nome: 'Contract', texto: MODELO_INICIAL }];

export function preencher(modelo, campos, nomeEmpresa) {
  const c = { EMPRESA: nomeEmpresa };
  for (const [k, rotulo] of CAMPOS) c[k] = corte(campos?.[k], 20000) || (k === 'DATE' ? hoje() : `[PREENCHER: ${rotulo}]`);
  return montar(modelo || MODELO_INICIAL, c);
}

export async function listar(site) {
  if (!temContrato(site)) return null;
  const d = await ler(site);
  return { empresa: empresa(site), hoje: hoje(), ia: temChaveIa(), modelos: modelos(d), campos: CAMPOS, contratos: d.contratos.slice().sort((a, b) => b.atualizadoEm.localeCompare(a.atualizadoEm)) };
}

export const lerContrato = async (site, id) => (await ler(site)).contratos.find((c) => c.id === id) || null;

// Modelo novo (sem `id`) ou o mesmo de novo. Nenhum modelo é apagado.
export function salvarModelo(site, dado) {
  return naFila(async () => {
    if (!temContrato(site)) throw new Error('O contrato não está ligado neste painel.');
    const texto = corte(dado?.texto, 100000), nome = corte(dado?.nome, 120) || 'Contract';
    if (!texto) throw new Error('O modelo está vazio.');
    const d = await ler(site);
    const id = !d.modelos.length && dado?.id === 'padrao' ? '' : dado?.id;   // o inicial vira modelo de verdade
    const antigo = id ? d.modelos.find((m) => m.id === id) : null;
    if (id && !antigo) throw new Error('Modelo não encontrado.');
    const m = antigo || { id: randomBytes(4).toString('hex') };
    Object.assign(m, { nome, texto });
    if (!antigo) d.modelos.push(m);
    delete d.modelo;
    await gravar(site, d);
    return { ok: true, id: m.id };
  });
}

// Novo ou o mesmo de novo (com `id`). `texto` é o contrato como o cliente
// deixou (pode ter mudado cláusulas); sem ele, monta do modelo.
export function salvar(site, dado) {
  return naFila(async () => {
    if (!temContrato(site)) throw new Error('O contrato não está ligado neste painel.');
    const d = await ler(site);
    const antigo = dado.id ? d.contratos.find((c) => c.id === dado.id) : null;
    if (dado.id && !antigo) throw new Error('Contrato não encontrado.');
    const campos = Object.fromEntries(CHAVES.map((k) => [k, corte(dado.campos?.[k], 20000)]));
    if (!campos.CLIENT_NAME) throw new Error('Escreva o nome do cliente.');
    const modelo = modelos(d).find((m) => m.id === dado.modelo) || modelos(d)[0];
    const agora = new Date().toISOString();
    const c = antigo || { id: randomBytes(5).toString('hex'), criadoEm: agora };
    const texto = corte(dado.texto, 100000) || preencher(modelo.texto, campos, empresa(site));
    Object.assign(c, { modelo: modelo.id, campos, texto, atualizadoEm: agora });
    if (!antigo) d.contratos.push(c);
    await gravar(site, d);
    return { ok: true, id: c.id, lacunas: (texto.match(/\[PREENCHER/g) || []).length };
  });
}

/* ---------- transcrição de áudio → campos (IA) ---------- */
const SISTEMA = `Você lê a transcrição de um áudio (ou anotação) de uma empresa de reformas nos Estados Unidos e tira os dados para preencher um contrato. Devolve só os campos do esquema.

- Escreva cada valor em inglês, no estilo de contrato de construção americano, mesmo que a transcrição esteja em português.
- Só o que estiver na transcrição. Nunca invente nome, telefone, e-mail, endereço, valor ou data. Campo que não aparece fica "" (vazio).
- Valores em dólar no formato "$12,500.00". Datas no formato "January 20, 2027".
- DEPOSIT e FINAL_PAYMENT: o que foi dito; se só foi dito o total e o contrato diz 50% de entrada, calcule a metade.
- PROJECT: o tipo de obra numa frase curta em minúsculas, ex.: "bathroom remodeling, kitchen renovation and flooring installation".
- SCOPE: o serviço descrito em linguagem de contrato, um item por linha começando com "• ", só o que foi dito.
- faltando: lista curta, em português, do que o contrato pede e não apareceu.`;

export async function lerTranscricao(site, { modelo, transcricao } = {}) {
  if (!temContrato(site)) throw new Error('O contrato não está ligado neste painel.');
  if (!temChaveIa()) throw new Error('A leitura por IA está desligada neste painel. Preencha os campos à mão.');
  const t = corte(transcricao, 60000);
  if (t.length < 20) throw new Error('Cole a transcrição do áudio (ou escreva os dados) antes.');
  const lista = modelos(await ler(site));
  const m = lista.find((x) => x.id === modelo) || lista[0];
  const usados = camposDoModelo(m.texto).map(([k]) => k);
  const esquema = {
    type: 'object', additionalProperties: false, required: [...usados, 'faltando'],
    properties: { ...Object.fromEntries(usados.map((k) => [k, { type: 'string' }])), faltando: { type: 'array', items: { type: 'string' } } },
  };
  const partes = [
    { type: 'input_text', text: `--- Modelo do contrato (as marcas {{...}} são os campos) ---\n${m.texto.slice(0, 8000)}` },
    { type: 'input_text', text: `--- Transcrição ---\n${t}` },
  ];
  const { ia } = await pedirJsonIa(partes, { sistema: SISTEMA, esquema, nome: 'campos_do_contrato', tokens: 3000 });
  return { campos: Object.fromEntries(usados.map((k) => [k, corte(ia?.[k], 20000)])), faltando: (ia?.faltando || []).map((f) => corte(f, 300)) };
}

/* node servidor/contratos-cliente.js  confere o preenchimento. */
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { strict: assert } = await import('node:assert');
  const t = preencher('', { CLIENT_NAME: 'John Doe', PRICE: '$ 12,000' }, 'ACME');
  assert.ok(t.includes('John Doe') && t.includes('$ 12,000') && t.includes('ACME'));
  assert.ok(t.includes('[PREENCHER: Telefone]') && !t.includes('[PREENCHER: Data'));
  assert.equal(preencher('Hi {{CLIENT_NAME}}', { CLIENT_NAME: 'Ana' }, 'X'), 'Hi Ana');
  assert.deepEqual(camposDoModelo('{{PRICE}} e {{CLIENT_NAME}}').map(([k]) => k), ['CLIENT_NAME', 'PRICE']);
  console.log('contratos-cliente.js: tudo certo');
}
