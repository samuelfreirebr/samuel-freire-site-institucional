/* ============================================================
   CRM: em que pé está cada cliente e cada tarefa. Só o painel
   enxerga, e o Claude, pela chave TOKEN_CLAUDE (ver servidor.js).

   Tudo num arquivo só (/dados/crm.json), como o Cofre: são dezenas
   de clientes, e o quadro, a central de tarefas e os filtros rodam
   no navegador.

   Tarefa da empresa, sem cliente, mora num registro marcado como
   "interno", que não aparece no funil nem na lista de clientes.

   Cliente que sai pode ir para "Encerrado" ou ser apagado pelo Samuel
   no painel. Tarefa feita vai para "Feita". A linha do tempo só cresce.
   ============================================================ */

import { promises as fs } from 'node:fs';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { RAIZ_DADOS } from './dados.js';
import { pedirJsonIa, temChaveIa, prepararAnexos, semTravessao, lerZip } from './proposta-ia.js';

const ARQ = path.join(RAIZ_DADOS, 'crm.json');

export const ETAPAS = [
  // Até "Falta assinar ou pagar" ainda é lead; de "Fechado" em diante é cliente.
  { id: 'lead', nome: 'Lead' },
  { id: 'proposta', nome: 'Proposta enviada' },
  { id: 'followup', nome: 'Follow-up' },
  { id: 'assinatura', nome: 'Falta assinar ou pagar' },
  { id: 'fechado', nome: 'Fechado, sem começar' },
  { id: 'andamento', nome: 'Em produção' },
  { id: 'entregue', nome: 'Entregue' },
  { id: 'encerrado', nome: 'Encerrado' },
  { id: 'recorrente', nome: 'Recorrente ativo' },
];
export const ESTADOS_ATIVIDADE = ['afazer', 'andamento', 'aguardando', 'feita'];
export const PRIORIDADES = ['urgente', 'alta', 'normal', 'baixa'];
export const ORIGENS = ['whatsapp', 'instagram', 'indicacao', 'prospeccao', 'site', 'outro'];
export const ESTADOS_PROJETO = ['proximo', 'andamento', 'pausado', 'entregue'];
export const ESTADOS_CLAUDE = ['', 'fila', 'trabalhando', 'precisa', 'feita'];
const MAX_LINHA = 500;   // por cliente: anos de histórico

let fila = Promise.resolve();
const naFila = (fn) => { const r = fila.then(fn, fn); fila = r.catch(() => {}); return r; };
const novoId = () => randomBytes(6).toString('hex');
const corte = (v, max) => String(v ?? '').trim().slice(0, max);
const data = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : '';
const umDe = (lista, v, padrao) => (lista.includes(v) ? v : padrao);
const link = (v) => { const u = corte(v, 2000); return /^https?:\/\//i.test(u) ? u : ''; };
const idDe = (v) => corte(v, 20) || novoId();

export async function listar() {
  try { return JSON.parse(await fs.readFile(ARQ, 'utf8')); }
  catch (e) { return []; }
}

async function gravar(lista) {
  await fs.mkdir(RAIZ_DADOS, { recursive: true });
  await fs.writeFile(ARQ + '.tmp', JSON.stringify(lista, null, 2), 'utf8');
  await fs.rename(ARQ + '.tmp', ARQ);
}

/* Tarefa antiga tinha estado hoje/semana/backlog: o prazo já diz
   quando, então viram "a fazer". */
function limparAtividades(lista) {
  const agora = new Date().toISOString();
  return (Array.isArray(lista) ? lista : []).slice(0, 300).map((a) => {
    const estado = ESTADOS_ATIVIDADE.includes(a.estado) ? a.estado : 'afazer';
    return {
      id: idDe(a.id),
      titulo: corte(a.titulo, 300),
      descricao: corte(a.descricao, 4000),
      estado,
      prioridade: umDe(PRIORIDADES, a.prioridade, 'normal'),
      tipo: a.tipo === 'entrega' ? 'entrega' : 'tarefa',
      prazo: data(a.prazo),
      projeto: corte(a.projeto, 20),
      checklist: (Array.isArray(a.checklist) ? a.checklist : []).slice(0, 50)
        .map((i) => ({ texto: corte(i.texto, 300), feito: Boolean(i.feito) })).filter((i) => i.texto),
      etiquetas: [...new Set((Array.isArray(a.etiquetas) ? a.etiquetas : []).map((x) => corte(x, 30)).filter(Boolean))].slice(0, 8),
      responsavel: corte(a.responsavel, 60),
      claude: umDe(ESTADOS_CLAUDE, a.claude, ''),
      notaClaude: corte(a.notaClaude, 4000),
      origem: a.origem === 'claude' ? 'claude' : 'painel',
      criadaEm: a.criadaEm || agora,
      concluidaEm: estado === 'feita' ? (a.concluidaEm || agora) : '',
      atualizadaEm: a.atualizadaEm || agora,
    };
  }).filter((a) => a.titulo);
}

/* Etapas do projeto, na ordem da linha do tempo. quem: nós, o cliente
   ou marco (um dia só). aprova: a etapa termina com a aprovação do
   cliente. nota: texto que o cliente lê naquela etapa. */
export const QUEM_ETAPA = ['nos', 'cliente', 'marco'];
// "auto": o estado sai da data (site/cliente/projeto.js, estadoNaData).
export const ESTADOS_ETAPA = ['auto', 'afazer', 'andamento', 'aprovacao', 'ajustes', 'feita'];
function limparEtapas(lista) {
  return (Array.isArray(lista) ? lista : []).slice(0, 80).map((e) => {
    const inicio = data(e.inicio);
    const fim = data(e.fim) && (!inicio || data(e.fim) >= inicio) ? data(e.fim) : inicio;
    return {
      id: idDe(e.id), titulo: corte(e.titulo, 200), fase: corte(e.fase, 60),
      quem: umDe(QUEM_ETAPA, e.quem, 'nos'), aprova: Boolean(e.aprova),
      inicio, fim, estado: umDe(ESTADOS_ETAPA, e.estado, 'auto'), nota: corte(e.nota, 2000),
    };
  }).filter((e) => e.titulo);
}

/* Entregas para o cliente aprovar (site em teste, copy, arquivo). Cada
   uma nasce "pendente"; o cliente responde aprovada ou ajustes. */
export const ESTADOS_ENTREGA = ['pendente', 'aprovada', 'ajustes', 'rascunho'];   // rascunho: o cliente ainda não vê
export const TIPOS_ENTREGA = ['link', 'texto', 'arquivo'];
export const RODADAS_AJUSTE = 3;   // contrato, cláusula 1.3: 3 rodadas de revisão por entrega
/* Pontos de um pedido de ajuste: onde (região circulada no site, em
   frações do quadro, ou trecho do texto), o que mudar (escrito, ou falado e
   transcrito, com arquivo novo). O arquivo é o id de um documento. O áudio
   nunca é guardado: só o texto da transcrição. */
const frac = (v) => Math.max(0, Math.min(1, Number(v) || 0));
function limparItens(lista) {
  return (Array.isArray(lista) ? lista : []).slice(0, 300).map((i) => ({
    id: idDe(i.id),
    regiao: i.regiao && typeof i.regiao === 'object' ? { x: frac(i.regiao.x), y: frac(i.regiao.y), w: frac(i.regiao.w), h: frac(i.regiao.h), vw: Math.max(0, Math.min(5000, Number(i.regiao.vw) || 0)), vh: Math.max(0, Math.min(5000, Number(i.regiao.vh) || 0)) } : null,
    traco: Array.isArray(i.traco) ? i.traco.slice(0, 400).map((q) => [frac(q?.[0]), frac(q?.[1])]) : [], trecho: corte(i.trecho, 600), novo: corte(i.novo, 2000), parte: corte(i.parte, 200), texto: corte(i.texto, 2000),
    arquivo: corte(i.arquivo, 20),
  })).filter((i) => i.regiao || i.trecho || i.texto || i.arquivo);
}

function limparEntregas(lista) {
  return (Array.isArray(lista) ? lista : []).slice(0, 100).map((e) => ({
    id: idDe(e.id), titulo: corte(e.titulo, 200), tipo: umDe(TIPOS_ENTREGA, e.tipo, 'link'),
    url: link(e.url), texto: corte(e.texto, 60000), docId: corte(e.docId, 20),
    enviadaEm: e.enviadaEm || new Date().toISOString(), estado: umDe(ESTADOS_ENTREGA, e.estado, 'pendente'),
    comentario: corte(e.comentario, 2000), respondidaEm: e.respondidaEm || '',
    assinatura: e.assinatura ? { tipo: e.assinatura.tipo === 'desenho' ? 'desenho' : 'texto', nome: corte(e.assinatura.nome, 120), imagem: /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(e.assinatura.imagem || '') ? e.assinatura.imagem : '', em: e.assinatura.em || '' } : null,
    etapaId: corte(e.etapaId, 20),   // etapa que a aprovação finaliza (opcional)
    versao: Math.max(1, Math.min(50, Number(e.versao) || 1)),
    ajustesUsados: Math.max(0, Math.min(RODADAS_AJUSTE, Number(e.ajustesUsados) || 0)),
    historico: (Array.isArray(e.historico) ? e.historico : []).slice(-20).map((h) => ({ em: h.em || '', tipo: ['ajustes', 'aprovada', 'reenviada'].includes(h.tipo) ? h.tipo : 'ajustes', comentario: corte(h.comentario, 2000), versao: Math.max(1, Number(h.versao) || 1), itens: limparItens(h.itens) })),
  })).filter((e) => e.titulo);
}

/* ---------- documentos do cliente ----------
   Uma pasta por cliente (/dados/clientes/<id>). O nome guardado leva
   um carimbo na frente, então dois "contrato.pdf" não se atropelam. */
const PASTA_DOCS = path.join(RAIZ_DADOS, 'clientes');
const GUARDADO = /^[a-z0-9][a-z0-9.-]{0,120}$/;
const DOCS_OK = /\.(pdf|jpe?g|png|webp|gif|heic|docx?|xlsx?|pptx?|txt|md|csv|zip|mp3|m4a|ogg|opus|wav|webm|mp4|mov)$/i;
export const LIMITE_DOC = 25 * 1024 * 1024;

export function caminhoDoc(clienteId, guardado) {
  if (!/^[a-f0-9]{12}$/.test(clienteId) || !GUARDADO.test(guardado || '') || guardado.includes('..')) return null;
  return path.join(PASTA_DOCS, clienteId, guardado);
}

export function guardarDoc(clienteId, nomeOriginal, bytes, visivel = false, silencioso = false, semLimite = false) {
  return naFila(async () => {
    const lista = await listar();
    const c = lista.find((x) => x.id === clienteId);
    if (!c) throw new Error('Cliente não encontrado.');
    const nome = corte(String(nomeOriginal || 'arquivo').split(/[\\/]/).pop(), 200) || 'arquivo';
    if (!DOCS_OK.test(nome)) throw new Error('Tipo de arquivo não aceito. Mande PDF, imagem, documento, áudio, vídeo ou ZIP.');
    if (!semLimite && bytes.length > LIMITE_DOC) throw new Error('Arquivo de ' + (bytes.length / 1048576).toFixed(1) + ' MB. O limite é 25 MB.');
    const limpo = nome.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9.]+/g, '-').replace(/^[-.]+|-+$/g, '').slice(0, 90) || 'arquivo';
    const guardado = Date.now().toString(36) + '-' + limpo;
    await fs.mkdir(path.join(PASTA_DOCS, clienteId), { recursive: true });
    await fs.writeFile(caminhoDoc(clienteId, guardado), bytes);
    const doc = { id: novoId(), nome, guardado, tamanho: bytes.length, em: new Date().toISOString(), visivel: Boolean(visivel) };
    c.documentos = [...(c.documentos || []), doc];
    if (!silencioso) c.linha = [...(c.linha || []), { id: novoId(), data: doc.em, texto: `Documento guardado: ${nome}.`, origem: 'painel', tipo: 'evento' }].slice(-MAX_LINHA);
    c.atualizadoEm = doc.em;
    await gravar(lista);
    return silencioso ? doc : c;
  });
}

export function apagarDoc(clienteId, docId) {
  return naFila(async () => {
    const lista = await listar();
    const c = lista.find((x) => x.id === clienteId);
    const doc = c?.documentos?.find((d) => d.id === docId);
    if (!doc) throw new Error('Documento não encontrado.');
    c.documentos = c.documentos.filter((d) => d.id !== docId);
    await gravar(lista);
    await fs.rm(caminhoDoc(clienteId, doc.guardado), { force: true });
    return c;
  });
}

/* O que o cliente vê no /cliente: só os projetos marcados como
   visíveis e os documentos liberados. Nada de notas, valor, tarefas
   ou linha do tempo interna. */
export function visaoDoCliente(c, previa = false) {
  return {
    nome: c.nome,
    foto: c.foto || '',
    cor: c.corMarca || '',
    projetos: (c.projetos || []).filter((p) => p.visivel && p.etapas?.length).map((p) => ({
      id: p.id, nome: p.nome, inicio: p.inicio, prazo: p.prazo, aviso: p.aviso,
      etapas: p.etapas.map(({ id, titulo, fase, quem, aprova, inicio, fim, estado, nota }) => ({ id, titulo, fase, quem, aprova, inicio, fim, estado, nota })),
      entregas: (p.entregas || []).filter((e) => previa || e.estado !== 'rascunho').map((e) => (e.estado === 'rascunho' ? { ...e, estado: 'pendente', titulo: 'Rascunho (só você vê): ' + e.titulo } : e)).map(({ id, titulo, tipo, url, texto, docId, enviadaEm, estado, comentario, respondidaEm, etapaId, versao, ajustesUsados, assinatura, historico }) => ({ id, titulo, tipo, url, texto, docId, enviadaEm, estado, comentario, respondidaEm, etapaId, versao: versao || 1, ajustesUsados: ajustesUsados || 0, assinatura: assinatura ? { tipo: assinatura.tipo, nome: assinatura.nome, imagem: assinatura.imagem, em: assinatura.em } : null, historico: (historico || []).map((h) => ({ ...h, itens: (h.itens || []).map((i) => ({ id: i.id, regiao: i.regiao, trecho: i.trecho, novo: i.novo, parte: i.parte, texto: i.texto, temArquivo: Boolean(i.arquivo) })) })), rodadas: RODADAS_AJUSTE, etapa: p.etapas.find((x) => x.id === etapaId)?.titulo || '', docNome: c.documentos?.find((d) => d.id === docId)?.nome || '' })),
    })),
    documentos: (c.documentos || []).filter((d) => previa || d.visivel).map(({ id, nome, tamanho, em }) => ({ id, nome, tamanho, em })),
  };
}

function limpar(d) {
  const nome = corte(d.nome, 160);
  if (!nome) throw new Error('Dê um nome ao cliente.');
  return {
    nome,
    interno: Boolean(d.interno),
    etapa: ETAPAS.some((e) => e.id === d.etapa) ? d.etapa : 'lead',
    servico: corte(d.servico, 300),
    proximoPasso: corte(d.proximoPasso, 500),
    contato: corte(d.contato, 300),
    notas: corte(d.notas, 8000),
    // Lead: de onde veio, quando falar de novo e, se não fechou, por quê.
    origemLead: umDe(ORIGENS, d.origemLead, ''),
    proximoContato: data(d.proximoContato),
    motivoPerda: corte(d.motivoPerda, 500),
    tipo: ['recorrente', 'pontual'].includes(d.tipo) ? d.tipo : '',
    // Valor e moeda continuam guardados, mas o CRM não mostra dinheiro.
    valor: d.valor === '' || d.valor == null || !(Number(d.valor) >= 0) ? null : Math.round(Number(d.valor) * 100) / 100,
    moeda: /^[A-Z]{3}$/.test(d.moeda || '') ? d.moeda : 'BRL',
    inicio: data(d.inicio),
    fim: data(d.fim),
    atividades: limparAtividades(d.atividades),
    projetos: (Array.isArray(d.projetos) ? d.projetos : []).slice(0, 50).map((p) => ({
      id: idDe(p.id), nome: corte(p.nome, 200), estado: umDe(ESTADOS_PROJETO, p.estado, 'proximo'),
      inicio: data(p.inicio), prazo: data(p.prazo), descricao: corte(p.descricao, 2000),
      // Projeto com etapas é o que o cliente acompanha no /cliente, se visivel.
      visivel: Boolean(p.visivel),
      aviso: corte(p.aviso, 1000),   // texto do topo para o cliente (ex.: como o prazo conta)
      etapas: limparEtapas(p.etapas),
      entregas: limparEntregas(p.entregas),
    })).filter((p) => p.nome),
    // Arquivos guardados no servidor (contrato assinado, briefing). O
    // arquivo sobe por /api/crm/<id>/documentos; aqui fica só a lista.
    documentos: (Array.isArray(d.documentos) ? d.documentos : []).slice(0, 200).map((x) => ({
      id: idDe(x.id), nome: corte(x.nome, 200), guardado: GUARDADO.test(x.guardado || '') ? x.guardado : '',
      tamanho: Math.max(0, Number(x.tamanho) || 0), em: x.em || new Date().toISOString(), visivel: Boolean(x.visivel),
    })).filter((x) => x.nome && x.guardado),
    // Propostas do painel ligadas a este cliente (id da proposta = id do briefing e do contrato).
    propostas: [...new Set((Array.isArray(d.propostas) ? d.propostas : []).map((x) => corte(x, 61)).filter((x) => /^[a-z0-9][a-z0-9-]{1,60}$/.test(x)))].slice(0, 30),
    drive: link(d.drive),   // pasta do Drive com os materiais do cliente
    // Foto ou logo do cliente, já reduzida pelo navegador (círculo do painel). Só imagem em base64, até ~120 KB.
    corMarca: /^#[0-9a-fA-F]{6}$/.test(d.corMarca || '') ? d.corMarca : '',   // cor da marca do cliente: destaque da copy
    foto: /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+\/=]+$/.test(d.foto || '') && d.foto.length < 120000 ? d.foto : '',
    materiais: (Array.isArray(d.materiais) ? d.materiais : []).slice(0, 100).map((m) => ({
      id: idDe(m.id), nome: corte(m.nome, 200), estado: m.estado === 'recebido' ? 'recebido' : 'falta', link: link(m.link),
    })).filter((m) => m.nome),
  };
}

/* Sem id (e sem cliente com o mesmo nome) cria; com id, mistura só os
   campos enviados. Assim o Claude manda {id, etapa} e o resto fica.
   Mudança de etapa e tarefa concluída entram sozinhas na linha do
   tempo; a data em que entrou na etapa conta os "dias na etapa". */
export const salvar = (dado, origem = 'painel') => naFila(() => salvarAgora(dado, origem));

async function salvarAgora(dado, origem) {
  const lista = await listar();
  const agora = new Date().toISOString();
  let i = dado.id ? lista.findIndex((x) => x.id === dado.id) : -1;
  if (dado.id && i < 0) throw new Error('Cliente não encontrado.');
  if (i < 0 && dado.nome) i = lista.findIndex((x) => x.nome.toLowerCase() === corte(dado.nome, 160).toLowerCase());
  const antigo = i >= 0 ? lista[i] : null;
  const item = limpar({ ...antigo, ...dado });
  if (item.etapa === 'recorrente') item.tipo = 'recorrente';   // etapa de cliente fixo: a etiqueta vem junto
  const linha = antigo?.linha ? [...antigo.linha] : [];
  const anota = (texto) => linha.push({ id: novoId(), data: agora, texto, origem, tipo: 'evento' });
  let etapaDesde = antigo?.etapaDesde || antigo?.criadoEm || agora;
  if (!antigo) anota(item.interno ? 'Tarefas da empresa criadas no CRM.' : 'Cliente criado no CRM.');
  else if (antigo.etapa !== item.etapa) {
    anota(`Etapa: ${ETAPAS.find((e) => e.id === item.etapa).nome}.`);
    etapaDesde = agora;
  }
  const antes = new Map((antigo?.atividades || []).map((a) => [a.id, a]));
  for (const a of item.atividades) {
    const velha = antes.get(a.id);
    if (a.estado === 'feita' && velha && velha.estado !== 'feita') anota(`Concluída: ${a.titulo}.`);
    if (a.claude === 'fila' && velha?.claude !== 'fila') anota(`Enviada para o Claude: ${a.titulo}.`);
    if (a.claude === 'precisa' && velha?.claude !== 'precisa') anota(`O Claude precisa de você: ${a.titulo}.`);
  }
  const salvo = { ...antigo, ...item, id: antigo?.id || novoId(), etapaDesde, linha: linha.slice(-MAX_LINHA), criadoEm: antigo?.criadoEm || agora, atualizadoEm: agora };
  if (i >= 0) lista[i] = salvo; else lista.unshift(salvo);
  await gravar(lista);
  return salvo;
}

/* Uma tarefa só: mistura os campos enviados na tarefa que está gravada
   agora. Duas pessoas mexendo em tarefas diferentes do mesmo cliente
   não apagam o trabalho uma da outra. Sem id na lista, cria. */
export function salvarTarefa(clienteId, tarefa, origem = 'painel') {
  return naFila(async () => {
    const c = (await listar()).find((x) => x.id === clienteId);
    if (!c) throw new Error('Cliente não encontrado.');
    const atividades = [...(c.atividades || [])];
    const i = tarefa.id ? atividades.findIndex((a) => a.id === tarefa.id) : -1;
    const nova = { ...(i >= 0 ? atividades[i] : { origem }), ...tarefa, atualizadaEm: new Date().toISOString() };
    if (i >= 0) atividades[i] = nova; else atividades.push(nova);
    return salvarAgora({ id: clienteId, atividades }, origem);
  });
}

// tipo "nota" é anotação escrita (aba Notas); "evento" é o que aconteceu.
export function anotar(id, texto, origem = 'painel', tipo = 'evento') {
  return naFila(async () => {
    const t = corte(texto, 4000);
    if (!t) throw new Error('Escreva o que aconteceu.');
    const lista = await listar();
    const c = lista.find((x) => x.id === id);
    if (!c) throw new Error('Cliente não encontrado.');
    const agora = new Date().toISOString();
    c.linha = [...(c.linha || []), { id: novoId(), data: agora, texto: t, origem, tipo: tipo === 'nota' ? 'nota' : 'evento' }].slice(-MAX_LINHA);
    c.atualizadoEm = agora;
    await gravar(lista);
    return c;
  });
}

/* Manda uma entrega para o cliente aprovar. Arquivo: escolhe um dos
   documentos guardados e ele passa a ficar visível para o cliente. */
export function enviarEntrega(clienteId, projetoId, dado, origem = 'painel') {
  return naFila(async () => {
    const lista = await listar();
    const c = lista.find((x) => x.id === clienteId);
    const p = c?.projetos?.find((x) => x.id === projetoId);
    if (!p) throw new Error('Projeto não encontrado.');
    const tipo = umDe(TIPOS_ENTREGA, dado.tipo, 'link');
    const etapaLigada = p.etapas.find((x) => x.id === dado.etapaId);
    const titulo = corte(dado.titulo, 200) || etapaLigada?.titulo || '';
    if (!titulo) throw new Error('Escolha a etapa ou dê um nome à entrega.');
    if (tipo === 'link' && !link(dado.url)) throw new Error('O link precisa começar com http:// ou https://.');
    if (tipo === 'texto' && !corte(dado.texto, 60000)) throw new Error('Escreva o texto que ela vai aprovar.');
    const doc = tipo === 'arquivo' ? c.documentos?.find((d) => d.id === dado.docId) : null;
    if (tipo === 'arquivo' && !doc) throw new Error('Escolha um arquivo guardado deste cliente.');
    const rascunho = Boolean(dado.rascunho);
    if (doc && !rascunho) doc.visivel = true;
    const etapa = p.etapas.find((x) => x.id === dado.etapaId);
    if (etapa && !rascunho) etapa.estado = 'aprovacao';
    const agora = new Date().toISOString();
    const entrega = limparEntregas([{ ...dado, titulo, tipo, id: novoId(), etapaId: etapa?.id || '', enviadaEm: agora, estado: rascunho ? 'rascunho' : 'pendente', comentario: '', respondidaEm: '', versao: 1, ajustesUsados: 0, historico: [] }])[0];
    p.entregas = [...(p.entregas || []), entrega];
    c.linha = [...(c.linha || []), { id: novoId(), data: agora, texto: rascunho ? `Rascunho de aprovação criado: ${titulo}.` : `Entrega enviada para aprovação: ${titulo}.`, origem, tipo: 'evento' }].slice(-MAX_LINHA);
    c.atualizadoEm = agora;
    await gravar(lista);
    return { cliente: c, entrega };
  });
}

/* Rascunho vira envio de verdade: o cliente passa a ver e a etapa fica em aprovação. */
export function publicarEntrega(clienteId, entregaId) {
  return naFila(async () => {
    const lista = await listar();
    const c = lista.find((x) => x.id === clienteId);
    const p = c?.projetos?.find((x) => (x.entregas || []).some((e) => e.id === entregaId));
    const e = p?.entregas.find((x) => x.id === entregaId);
    if (!e || e.estado !== 'rascunho') throw new Error('Rascunho não encontrado.');
    const agora = new Date().toISOString();
    e.estado = 'pendente'; e.enviadaEm = agora;
    const doc = e.tipo === 'arquivo' ? c.documentos?.find((d) => d.id === e.docId) : null;
    if (doc) doc.visivel = true;
    const etapa = p.etapas.find((x) => x.id === e.etapaId);
    if (etapa) etapa.estado = 'aprovacao';
    c.linha = [...(c.linha || []), { id: novoId(), data: agora, texto: `Entrega enviada para aprovação: ${e.titulo}.`, origem: 'painel', tipo: 'evento' }].slice(-MAX_LINHA);
    c.atualizadoEm = agora;
    await gravar(lista);
    return c;
  });
}

/* Rascunho, ou entrega que ela ainda não respondeu, pode mudar de texto ou de título. */
export function editarRascunho(clienteId, entregaId, dado) {
  return naFila(async () => {
    const lista = await listar();
    const c = lista.find((x) => x.id === clienteId);
    const e = c?.projetos?.flatMap((p) => p.entregas || []).find((x) => x.id === entregaId);
    if (!e || !['rascunho', 'pendente'].includes(e.estado)) throw new Error('Só dá para editar rascunho ou entrega que ela ainda não respondeu.');
    if (e.tipo === 'texto' && corte(dado.texto, 60000)) e.texto = corte(dado.texto, 60000);
    if (corte(dado.titulo, 200)) e.titulo = corte(dado.titulo, 200);
    c.atualizadoEm = new Date().toISOString();
    await gravar(lista);
    return c;
  });
}

/* Tira uma entrega da aprovação. Se era a única esperando aquela etapa, a etapa
   volta ao normal. O arquivo guardado continua na ficha. */
export function apagarEntrega(clienteId, entregaId) {
  return naFila(async () => {
    const lista = await listar();
    const c = lista.find((x) => x.id === clienteId);
    const p = c?.projetos?.find((x) => (x.entregas || []).some((e) => e.id === entregaId));
    const e = p?.entregas.find((x) => x.id === entregaId);
    if (!e) throw new Error('Entrega não encontrada.');
    p.entregas = p.entregas.filter((x) => x.id !== entregaId);
    const etapa = p.etapas.find((x) => x.id === e.etapaId);
    if (etapa?.estado === 'aprovacao' && e.estado !== 'aprovada' && !p.entregas.some((x) => x.etapaId === etapa.id && x.estado !== 'aprovada')) etapa.estado = 'auto';
    const agora = new Date().toISOString();
    c.linha = [...(c.linha || []), { id: novoId(), data: agora, texto: `Entrega tirada da aprovação: ${e.titulo}.`, origem: 'painel', tipo: 'evento' }].slice(-MAX_LINHA);
    c.atualizadoEm = agora;
    await gravar(lista);
    return c;
  });
}

/* O cliente aprova ou pede ajustes. Aprovar finaliza a etapa ligada à
   entrega e não volta atrás. Ajustes gastam uma das 3 rodadas. */
export function responderEntrega(clienteId, entregaId, estado, comentario, itens = [], assinatura = null) {
  return naFila(async () => {
    if (!['aprovada', 'ajustes'].includes(estado)) throw new Error('Resposta inválida.');
    const nota = corte(comentario, 2000);
    const pontos = limparItens(itens);
    let ass = null;
    if (estado === 'aprovada') {
      const nome = corte(assinatura?.nome, 120), img = String(assinatura?.imagem || '');
      if (assinatura?.tipo === 'desenho' && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(img) && img.length < 150000) ass = { tipo: 'desenho', nome, imagem: img };
      else if (nome) ass = { tipo: 'texto', nome, imagem: '' };
      else throw new Error('Assine para aprovar.');
    }
    if (estado === 'ajustes' && !nota && !pontos.length) throw new Error('Conte o que precisa mudar.');
    const lista = await listar();
    const c = lista.find((x) => x.id === clienteId);
    const p = c?.projetos?.find((x) => (x.entregas || []).some((y) => y.id === entregaId));
    const e = p?.entregas.find((x) => x.id === entregaId);
    if (!e) throw new Error('Entrega não encontrada.');
    if (e.estado !== 'pendente') throw new Error('Essa entrega já foi respondida.');
    e.ajustesUsados ||= 0; e.versao ||= 1;   // entregas gravadas antes das rodadas
    if (estado === 'ajustes' && e.ajustesUsados >= RODADAS_AJUSTE) throw new Error(`As ${RODADAS_AJUSTE} rodadas de ajustes desta entrega já foram usadas. Fale com o Samuel.`);
    const agora = new Date().toISOString();
    if (estado === 'ajustes') e.ajustesUsados += 1;
    e.historico = [...(e.historico || []), { em: agora, tipo: estado, comentario: nota, versao: e.versao, itens: pontos }];
    Object.assign(e, { estado, comentario: nota, respondidaEm: agora });
    if (ass) e.assinatura = { ...ass, em: agora };
    const etapa = p.etapas.find((x) => x.id === e.etapaId);
    if (etapa) etapa.estado = estado === 'aprovada' ? 'feita' : 'ajustes';
    const texto = estado === 'aprovada' ? `Cliente aprovou: ${e.titulo}.${etapa ? ' Etapa finalizada.' : ''}` : `Cliente pediu ajustes em ${e.titulo} (rodada ${e.ajustesUsados} de ${RODADAS_AJUSTE}, ${pontos.length} ponto${pontos.length === 1 ? '' : 's'}): ${nota || pontos[0]?.texto || 'veja os pontos marcados'}`;
    c.linha = [...(c.linha || []), { id: novoId(), data: agora, texto: corte(texto, 4000), origem: 'cliente', tipo: 'evento' }].slice(-MAX_LINHA);
    c.atualizadoEm = agora;
    await gravar(lista);
    return { cliente: c, entrega: e };
  });
}

/* Antes de guardar arquivos do pedido de ajuste: ainda tem rodada? */
export async function podeAjustar(clienteId, entregaId) {
  const c = (await listar()).find((x) => x.id === clienteId);
  const e = c?.projetos?.flatMap((p) => p.entregas || []).find((x) => x.id === entregaId);
  if (!e) throw new Error('Entrega não encontrada.');
  if (e.estado !== 'pendente') throw new Error('Essa entrega já foi respondida.');
  if ((e.ajustesUsados || 0) >= RODADAS_AJUSTE) throw new Error(`As ${RODADAS_AJUSTE} rodadas de ajustes desta entrega já foram usadas. Fale com o Samuel.`);
  return e;
}

/* O Samuel refez o trabalho: a mesma entrega volta para aprovação, na
   versão seguinte. Pode trocar o link, o texto ou o arquivo. */
export function reenviarEntrega(clienteId, entregaId, dado, origem = 'painel') {
  return naFila(async () => {
    const lista = await listar();
    const c = lista.find((x) => x.id === clienteId);
    const p = c?.projetos?.find((x) => (x.entregas || []).some((y) => y.id === entregaId));
    const e = p?.entregas.find((x) => x.id === entregaId);
    if (!e) throw new Error('Entrega não encontrada.');
    if (e.estado !== 'ajustes') throw new Error('Só dá para reenviar uma entrega em que o cliente pediu ajustes.');
    e.ajustesUsados ||= 0; e.versao ||= 1;
    if (e.tipo === 'link' && dado.url) { if (!link(dado.url)) throw new Error('O link precisa começar com http:// ou https://.'); e.url = link(dado.url); }
    if (e.tipo === 'texto' && corte(dado.texto, 60000)) e.texto = corte(dado.texto, 60000);
    if (e.tipo === 'arquivo' && dado.docId) {
      const doc = c.documentos?.find((d) => d.id === dado.docId);
      if (!doc) throw new Error('Escolha um arquivo guardado deste cliente.');
      doc.visivel = true; e.docId = doc.id;
    }
    const agora = new Date().toISOString();
    e.versao += 1; e.estado = 'pendente'; e.enviadaEm = agora; e.respondidaEm = ''; e.comentario = '';
    e.historico = [...(e.historico || []), { em: agora, tipo: 'reenviada', comentario: '', versao: e.versao }];
    const etapa = p.etapas.find((x) => x.id === e.etapaId);
    if (etapa) etapa.estado = 'aprovacao';
    c.linha = [...(c.linha || []), { id: novoId(), data: agora, texto: `Entrega reenviada para aprovação (versão ${e.versao}): ${e.titulo}.`, origem, tipo: 'evento' }].slice(-MAX_LINHA);
    c.atualizadoEm = agora;
    await gravar(lista);
    return { cliente: c, entrega: e };
  });
}

/* Apagar é do Samuel, logado no painel (a chave do Claude não apaga:
   o servidor recusa DELETE com ela antes de chegar aqui). */
export function apagar(id) {
  return naFila(async () => {
    const lista = await listar();
    const resto = lista.filter((x) => x.id !== id);
    if (resto.length === lista.length) return false;
    await gravar(resto);
    return true;
  });
}

/* ---------- Cadastro pela IA ----------
   O Samuel solta o que tiver (conversa do WhatsApp, print, PDF,
   proposta, foto do cartão) e a IA devolve a ficha preenchida. Nada é
   gravado aqui: a tela mostra o resultado no formulário para ele
   conferir e só então salva. */

const ESQUEMA_CADASTRO = {
  type: 'object', additionalProperties: false,
  required: ['nome', 'etapa', 'servico', 'contato', 'origemLead', 'proximoContato', 'proximoPasso', 'tipo', 'nota', 'tarefas'],
  properties: {
    nome: { type: 'string' },
    etapa: { type: 'string', enum: ETAPAS.map((e) => e.id) },
    servico: { type: 'string' },
    contato: { type: 'string' },
    origemLead: { type: 'string', enum: ['', ...ORIGENS] },
    proximoContato: { type: 'string' },
    proximoPasso: { type: 'string' },
    tipo: { type: 'string', enum: ['', 'recorrente', 'pontual'] },
    nota: { type: 'string' },
    tarefas: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['titulo', 'prazo'], properties: { titulo: { type: 'string' }, prazo: { type: 'string' } } } },
  },
};

const sistemaCadastro = (hoje) => `Você cadastra clientes e leads no CRM do Samuel Freire, web designer (sites, landing pages, criativos, identidade visual, sistemas) que atende o Brasil e negócios locais nos EUA.
Leia o material (conversa, print, documento, proposta, cartão) e devolva a ficha. Hoje é ${hoje}.
Regras:
- nome: nome da empresa; se não houver, o da pessoa. Sem inventar.
- etapa: lead (só conversa ou interesse), proposta (proposta enviada), fechado (aceitou, ainda não começou), andamento (projeto sendo feito), recorrente (cliente fixo com contrato mensal ativo), entregue (projeto entregue), encerrado (não fechou ou acabou).
- servico: o que quer ou contratou, até 12 palavras.
- contato: pessoa, telefone/WhatsApp e e-mail que aparecerem, separados por " · ". Nunca senha nem dado bancário.
- origemLead: whatsapp, instagram, indicacao, prospeccao, site, outro, ou vazio se não der para saber.
- proximoContato: AAAA-MM-DD só se o material disser quando falar de novo; senão vazio.
- proximoPasso: a próxima ação do Samuel, curta.
- tipo: recorrente (mensal, contrato contínuo), pontual (projeto com fim) ou vazio.
- nota: o que importa saber, em até 5 linhas: contexto, dores, prazos, valores citados, país e cidade, Instagram e site.
- tarefas: só o que o material pede de concreto para o Samuel fazer, com prazo AAAA-MM-DD ou vazio.
Português do Brasil, sem travessão. Campo sem informação fica vazio.`;

export async function lerComIa({ texto, arquivos }) {
  if (!temChaveIa()) return { erro: 'A leitura pela IA precisa da OPENROUTER_API_KEY na stack.', semChave: true };
  const t = String(texto || '').trim();
  if (!t && !(arquivos || []).length) return { erro: 'Cole um texto ou escolha um arquivo.' };
  let anexos;
  try { anexos = prepararAnexos(arquivos || []); }
  catch (e) { return { erro: e.message }; }
  const partes = [];
  if (t) partes.push({ type: 'input_text', text: '--- Material colado ---\n' + t.slice(0, 60000) });
  partes.push(...anexos.partes);
  if (!partes.length) return { erro: 'Nenhum arquivo pôde ser lido. Use texto, imagem, PDF, DOCX ou ZIP.', lidos: anexos.lidos };
  let ia;
  try { ({ ia } = await pedirJsonIa(partes, { sistema: sistemaCadastro(new Date().toISOString().slice(0, 10)), esquema: ESQUEMA_CADASTRO, nome: 'ficha_do_cliente', tokens: 4000 })); }
  catch (e) { return { erro: 'A IA não respondeu: ' + e.message, lidos: anexos.lidos }; }
  const limpo = (v, max) => semTravessao(corte(v, max));
  return {
    lidos: anexos.lidos,
    ficha: {
      nome: limpo(ia.nome, 160), etapa: ETAPAS.some((e) => e.id === ia.etapa) ? ia.etapa : 'lead',
      servico: limpo(ia.servico, 300), contato: limpo(ia.contato, 300), origemLead: umDe(ORIGENS, ia.origemLead, ''),
      proximoContato: data(ia.proximoContato), proximoPasso: limpo(ia.proximoPasso, 500),
      tipo: ['recorrente', 'pontual'].includes(ia.tipo) ? ia.tipo : '', nota: semTravessao(String(ia.nota || '').slice(0, 4000)).trim(),
      tarefas: (Array.isArray(ia.tarefas) ? ia.tarefas : []).slice(0, 10).map((x) => ({ titulo: limpo(x.titulo, 300), prazo: data(x.prazo) })).filter((x) => x.titulo),
    },
  };
}

/* Copy que já está pronta em PDF: a IA só transcreve o texto inteiro, na ordem,
   com as quebras de linha e os títulos como estão (caixa alta continua alta). */
export async function copiaDoPdf({ arquivos }) {
  if (!temChaveIa()) return { erro: 'A leitura do PDF precisa da OPENROUTER_API_KEY na stack.', semChave: true };
  let anexos;
  try { anexos = prepararAnexos(arquivos || []); }
  catch (e) { return { erro: e.message }; }
  if (!anexos.partes.length) return { erro: 'Nenhum PDF pôde ser lido. Use PDF, Word ou imagem.' };
  const sistema = 'Você transcreve uma copy (texto de marketing) de um arquivo. Devolva o texto COMPLETO, na ordem original, sem resumir, sem corrigir e sem comentar. Mantenha as quebras de linha e os parágrafos. Mantenha os títulos e subtítulos exatamente como estão, em caixa alta quando estiverem em caixa alta. Itens de lista começam com "• ". Não use markdown, asteriscos nem travessão novo. Ignore marcadores técnicos do arquivo, como "<PARSED TEXT FOR PAGE>" ou "<IMAGE FOR PAGE>": não os copie.';
  let ia;
  try { ({ ia } = await pedirJsonIa(anexos.partes, { sistema, esquema: { type: 'object', additionalProperties: false, required: ['texto'], properties: { texto: { type: 'string' } } }, nome: 'copy_transcrita', tokens: 16000 })); }
  catch (e) { return { erro: 'A IA não respondeu: ' + e.message }; }
  return { texto: String(ia.texto || '').replace(/^.*<\s*(?:PARSED TEXT|IMAGE)[^>]*>.*$/gim, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, 60000) };
}

/* ---------- Atualizar lead pela conversa ----------
   O Samuel solta a conversa exportada do WhatsApp (.txt ou .zip),
   um print, ou dita o que aconteceu. A IA acha o lead na lista e
   propõe etapa, próximo passo, data do follow-up, a nota da linha do
   tempo e o Mapa de Preço. Nada é gravado aqui: a tela mostra para
   ele conferir e salvar. */

const LIMITE_CONVERSA = 40000;
const hojeSp = (d = new Date()) => d.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });   // AAAA-MM-DD no horário do Samuel   // caracteres do fim da conversa (o mais recente é o que importa)

/* Conversa exportada do WhatsApp: do ZIP só entra o texto (fotos,
   áudios e figurinhas ficam de fora), e do texto só o fim.
   ponytail: mídia do ZIP é ignorada; mandar o print solto se importar. */
export function soConversa(arquivos) {
  const fim = (bytes) => bytes.toString('utf8').slice(-LIMITE_CONVERSA);
  return (arquivos || []).flatMap((a) => {
    const nome = String(a.nome || '');
    if (/\.zip$/i.test(nome)) {
      return lerZip(a.bytes).filter((e) => /\.txt$/i.test(e.nome))
        .map((e) => ({ nome: e.nome.split('/').pop(), tipo: 'text/plain', bytes: Buffer.from(fim(e.bytes)) }));
    }
    if (/\.txt$/i.test(nome)) return [{ ...a, bytes: Buffer.from(fim(a.bytes)) }];
    return [a];
  });
}

const ESQUEMA_ATUALIZAR = {
  type: 'object', additionalProperties: false,
  required: ['id', 'nome', 'contato', 'etapa', 'servico', 'origemLead', 'proximoContato', 'proximoPasso', 'resumo', 'mapaPreco', 'motivoPerda'],
  properties: {
    id: { type: 'string' }, nome: { type: 'string' }, contato: { type: 'string' },
    etapa: { type: 'string', enum: ETAPAS.map((e) => e.id) },
    servico: { type: 'string' }, origemLead: { type: 'string', enum: ['', ...ORIGENS] },
    proximoContato: { type: 'string' }, proximoPasso: { type: 'string' },
    resumo: { type: 'string' }, mapaPreco: { type: 'string' }, motivoPerda: { type: 'string' },
  },
};

const sistemaAtualizar = (hoje, semana) => `Você mantém o CRM de leads do Samuel Freire, web designer (sites, landing pages, criativos, identidade visual, sistemas) que atende o Brasil e negócios locais nos EUA.
Recebe uma conversa (WhatsApp exportado, print, e-mail) ou um recado ditado pelo Samuel, e a lista de clientes e leads do CRM. Hoje é ${hoje} (${semana}).
Devolva a atualização de UM lead:
- id: o id do lead da lista que é dono da conversa (confira pelo telefone, nome da pessoa ou da empresa). Vazio se for alguém que não está na lista (lead novo).
- nome: o nome que está na lista; se for novo, o nome da empresa, ou o da pessoa.
- contato: só se o material trouxer telefone, e-mail ou pessoa que a ficha ainda não tem; formato "pessoa · telefone · e-mail". Senão vazio.
- etapa: lead (conversa ou interesse), proposta (proposta enviada), followup (proposta enviada e o Samuel está cobrando resposta), assinatura (aceitou, falta assinar ou pagar), fechado (assinou ou pagou), encerrado (disse que não ou sumiu de vez). Nunca volte uma etapa sem motivo claro; na dúvida, mantenha a da lista.
- servico: o que quer, até 12 palavras; vazio se a ficha já diz e nada mudou.
- origemLead: só para lead novo (whatsapp, instagram, indicacao, prospeccao, site, outro); senão vazio.
- proximoContato: AAAA-MM-DD do dia em que o Samuel deve falar de novo. Converta datas relativas a partir de hoje ("amanhã", "segunda", "semana que vem"). Se o lead prometeu algo para um dia, o dia seguinte a esse. Se a última mensagem é do Samuel e está sem resposta, 2 dias úteis depois dela. Se a última mensagem é do lead e pede resposta do Samuel, hoje. Encerrado: vazio.
- proximoPasso: a próxima ação do Samuel, curta (ex.: "Cobrar as fotos e o logo").
- resumo: o que aconteceu de novo nesta conversa, em 1 a 3 linhas, com a data das mensagens. É o que vai para a linha do tempo.
- mapaPreco: só se a conversa trouxer algo comercial. Texto com estas linhas, cada uma preenchida só com o que aparece no material e "⚠️ não apareceu" no resto:
Tamanho do negócio:
Potencial de receita (inclui recorrência):
Modelo de atendimento:
Estágio do negócio:
Valor que espera receber:
Disposição a pagar:
Nunca invente preço, valor ou número. Sem nada comercial, vazio.
- motivoPerda: só se encerrado, o porquê em poucas palavras.
Português do Brasil, sem travessão. Nunca senha nem dado bancário.`;

export async function atualizarComIa({ texto, arquivos }) {
  if (!temChaveIa()) return { erro: 'A leitura pela IA precisa da OPENROUTER_API_KEY na stack.', semChave: true };
  const t = String(texto || '').trim();
  if (!t && !(arquivos || []).length) return { erro: 'Cole a conversa, dite o recado ou escolha um arquivo.' };
  let anexos;
  try { anexos = prepararAnexos(soConversa(arquivos)); }
  catch (e) { return { erro: e.message }; }
  const lista = (await listar()).filter((c) => !c.interno);
  const linhaDe = (c) => [c.id, c.nome, c.etapa, c.contato, c.servico, c.proximoPasso, c.proximoContato].map((v) => String(v || '').replace(/[|\n]/g, ' ')).join(' | ');
  const partes = [
    { type: 'input_text', text: '--- Clientes e leads do CRM (id | nome | etapa | contato | serviço | próximo passo | falar em) ---\n' + lista.map(linhaDe).join('\n') },
  ];
  if (t) partes.push({ type: 'input_text', text: '--- Material colado ou ditado ---\n' + t.slice(-LIMITE_CONVERSA) });
  partes.push(...anexos.partes);
  if (partes.length < 2) return { erro: 'Nenhum arquivo pôde ser lido. Use texto, imagem, PDF ou o ZIP exportado do WhatsApp.', lidos: anexos.lidos };
  const agora = new Date();
  const hoje = hojeSp(agora);
  const semana = agora.toLocaleDateString('pt-BR', { weekday: 'long', timeZone: 'America/Sao_Paulo' });
  let ia;
  try { ({ ia } = await pedirJsonIa(partes, { sistema: sistemaAtualizar(hoje, semana), esquema: ESQUEMA_ATUALIZAR, nome: 'atualizacao_do_lead', tokens: 3000 })); }
  catch (e) { return { erro: 'A IA não respondeu: ' + e.message, lidos: anexos.lidos }; }
  return { lidos: anexos.lidos, atualizacao: limparAtualizacao(ia, lista) };
}

// O que a IA devolveu, só nos campos e formatos aceitos. id fora da lista vira lead novo.
export function limparAtualizacao(ia, lista) {
  const l = (v, max) => semTravessao(corte(v, max));
  const dono = lista.find((c) => c.id === ia.id);
  return {
    id: dono ? dono.id : '',
    nome: dono ? dono.nome : l(ia.nome, 160),
    contato: l(ia.contato, 300),
    etapa: ETAPAS.some((e) => e.id === ia.etapa) ? ia.etapa : (dono?.etapa || 'lead'),
    servico: l(ia.servico, 300),
    origemLead: dono ? '' : umDe(ORIGENS, ia.origemLead, ''),
    proximoContato: ia.etapa === 'encerrado' ? '' : data(ia.proximoContato),
    proximoPasso: l(ia.proximoPasso, 500),
    resumo: semTravessao(corte(ia.resumo, 1000)),
    mapaPreco: semTravessao(corte(ia.mapaPreco, 2000)),
    motivoPerda: ia.etapa === 'encerrado' ? l(ia.motivoPerda, 500) : '',
  };
}
