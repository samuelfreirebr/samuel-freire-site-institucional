/* ============================================================
   O servidor do site.

   Faz o que a Cloudflare fazia (servir os arquivos, injetar o
   conteúdo editado, trancar o painel, guardar imagens) sem
   depender dela. Zero dependências: só o Node.

   Rotas:
     /                    site BR      (HTML do repositório + conteúdo salvo)
     /global              site global
     /propostas/<id>      proposta gerada pelo painel
     /faturas/<id>        fatura ou invoice (link com id sorteado)
     /perguntas/<link>    briefing que o cliente responde (link sorteado)
     /admin/entrar        tela de login (aberta)
     /admin/              hub do painel     · exige sessão
     /admin/site/         editor do site    · exige sessão
     /admin/propostas/    propostas         · exige sessão
     /admin/faturas/      faturas           · exige sessão
     /admin/cofre/        banco de links    · exige sessão (/cofre leva para lá)
     /admin/crm/          funil de clientes · exige sessão
     /contratos/<id>      contrato da proposta, para imprimir · exige sessão
     /prospeccao/ prospecção        · exige sessão
     /api/...             API do painel     · exige sessão (entrar/sair abertas)
     /api/reunioes/entrada  recebe transcrição do Meet · exige TOKEN_REUNIOES
     /api/... com x-token  o Claude, com TOKEN_CLAUDE: tudo menos apagar
     /api/prospeccao/...  API da prospecção · exige sessão (ver prospeccao.js)
     /img/...             imagens: repositório primeiro, volume depois
     /estado              diagnóstico, sem revelar valor nenhum
     /m.js                script de métricas que vai nos sites dos clientes (aberto)
     /m                   recebe as métricas desses sites (aberto, só site cadastrado)
     /admin/metricas/     relatório de cada site · exige sessão
     /l                   recebe os leads do formulário desses sites (aberto, só site cadastrado)
     /cliente/            painel do cliente: métricas e leads do site dele · login próprio (clientes.js)
   ============================================================ */

import http from 'node:http';
import path from 'node:path';
import { promises as fs, createReadStream } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

import { injetar } from './injetar.js';
import {
  liberado, temSenhaConfigurada, conferirCredenciais,
  criarSessao, cookieDeSessao, cookieDeSaida,
  bloqueado, registrarFalha, limparFalhas, iguais,
} from './seguranca.js';
import { lerCorpo, lerMultipart } from './multipart.js';
import { renderizarProposta, catalogoIcones } from './proposta-html.js';
import { renderizarFatura } from './fatura-html.js';
import { gerarContrato, renderizarContrato, MODELO_PADRAO } from './contrato.js';
import { gerarPerguntas, renderizarPerguntas, formularioVazio, BLOCOS_PRONTOS, comExemplos, MODELOS, TEXTO_ABERTURA } from './perguntas.js';
import { preencherComIa, temChaveIa, escolherModelo } from './proposta-ia.js';
import { transcrever, temChaveAudio, LIMITE_AUDIO } from './transcrever.js';
import { apiProspeccao, configuracao as configProspeccao } from './prospeccao.js';
import * as dados from './dados.js';
import * as cofre from './cofre.js';
import * as crm from './crm.js';
import * as clickup from './clickup.js';
import * as novidades from './novidades.js';
import * as push from './push.js';
import * as metricas from './metricas.js';
import * as clientes from './clientes.js';
import * as blog from './blog.js';
import * as contratosCliente from './contratos-cliente.js';
import * as relatorios from './relatorios.js';
import * as relatorioCliente from './relatorio-cliente.js';
import * as lembretes from './lembretes.js';
import * as cambio from './cambio.js';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
// A pasta site/ ao lado desta. No container, copiada para /app/site.
const SITE = process.env.PASTA_SITE || path.join(AQUI, '..', 'site');
const PORTA = Number(process.env.PORTA || 3000);

const LIMITE_IMAGEM = 6 * 1024 * 1024;        // 6 MB
const LIMITE_JSON = 2 * 1024 * 1024;          // textos do site inteiro cabem folgado
const TIPOS_IMAGEM = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'];

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.png': 'image/png', '.webp': 'image/webp', '.avif': 'image/avif',
  '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.mp4': 'video/mp4',
  '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8',
};

/* ---------- respostas curtas ---------- */

/* ---------- compressão ----------
   O servidor está numa rede lenta (poucos KB por segundo): mandar
   texto comprimido corta de 70% a 85% do que trafega. zlib é do Node. */
const aceitaGzip = (req) => /\bgzip\b/.test(req?.headers['accept-encoding'] || '');
const TEXTO = /^(text\/|application\/(json|javascript)|image\/svg)/;

function enviarCorpo(res, status, cabecalhos, corpo) {
  const buf = Buffer.isBuffer(corpo) ? corpo : Buffer.from(corpo);
  const h = { ...cabecalhos, vary: 'Accept-Encoding' };
  if (buf.length > 1024 && aceitaGzip(res.req) && TEXTO.test(h['content-type'] || '')) {
    const gz = gzipSync(buf);
    h['content-encoding'] = 'gzip';
    h['content-length'] = gz.length;
    res.writeHead(status, h);
    return res.end(gz);
  }
  h['content-length'] = buf.length;
  res.writeHead(status, h);
  res.end(buf);
}

const json = (res, dado, status = 200) => enviarCorpo(res, status, {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
}, JSON.stringify(dado));

/* Arquivo do disco com cache que confere: ETag pela data e tamanho,
   304 quando o navegador já tem igual, e o gzip guardado em memória
   (refeito só quando o arquivo muda). `cache` é o cache-control. */
const comprimidos = new Map();   // caminho -> { etag, gz }
async function enviarArquivo(req, res, arquivo, cache, extra = {}) {
  const st = await fs.stat(arquivo);
  const etag = `"${st.size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}"`;
  const tipo = MIME[path.extname(arquivo).toLowerCase()] || 'application/octet-stream';
  const h = { 'content-type': tipo, 'cache-control': cache, etag, vary: 'Accept-Encoding', ...extra };
  if (req.headers['if-none-match'] === etag) { res.writeHead(304, h); return res.end(); }
  if (TEXTO.test(tipo) && st.size > 1024 && st.size < 4 * 1024 * 1024 && aceitaGzip(req)) {
    let c = comprimidos.get(arquivo);
    if (c?.etag !== etag) { c = { etag, gz: gzipSync(await fs.readFile(arquivo)) }; comprimidos.set(arquivo, c); }
    res.writeHead(200, { ...h, 'content-encoding': 'gzip', 'content-length': c.gz.length });
    return res.end(c.gz);
  }
  res.writeHead(200, { ...h, 'content-length': st.size });
  createReadStream(arquivo).pipe(res);
}

// Painel: sempre confere (304 quando não mudou). Cache longo aqui prendia
// o navegador num script antigo sempre que alguém esquecia de subir o ?v=.
const cacheDoPainel = () => 'private, no-cache';

const texto = (res, msg, status = 200, extra = {}) => {
  res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', ...extra });
  res.end(msg);
};

/* ---------- arquivos ---------- */

/* O que pode ser servido, por primeiro trecho do caminho.

   Lista de permissão, não de bloqueio: rodando direto do
   repositório a raiz contém .git, functions/ e os arquivos de
   trabalho, e negar caso a caso é como se publica um .git sem
   perceber. O que não está aqui não existe para o mundo. */
const PUBLICAS = new Set([
  '', 'index.html', 'global', 'styles', 'js', 'fonts', 'img', 'video',
  'favicon.ico', 'favicon.png', 'robots.txt', 'sitemap.xml',
]);

const permitido = (caminho) => {
  const partes = caminho.split('/').filter(Boolean);
  // Nada de .git, .env, .DS_Store, em nenhum nível.
  if (partes.some((t) => t.startsWith('.'))) return false;
  return PUBLICAS.has(partes[0] || '');
};

// Impede que "..%2f.." saia da pasta do site.
function resolverSeguro(raiz, pedido) {
  const limpo = path.normalize(decodeURIComponent(pedido)).replace(/^(\.\.[/\\])+/, '');
  const destino = path.join(raiz, limpo);
  const rel = path.relative(raiz, destino);
  if (rel.startsWith('..') || path.isAbsolute(rel)) return null;
  return destino;
}

async function acharArquivo(caminho) {
  const alvo = resolverSeguro(SITE, caminho);
  if (!alvo) return null;
  // try_files: o arquivo, depois a pasta com index.html dentro.
  for (const tentativa of [alvo, path.join(alvo, 'index.html')]) {
    const st = await fs.stat(tentativa).catch(() => null);
    if (st?.isFile()) return tentativa;
  }
  return null;
}

function cabecalhosDe(arquivo) {
  const ext = path.extname(arquivo).toLowerCase();
  const h = { 'content-type': MIME[ext] || 'application/octet-stream' };
  // O HTML aponta para a versão dos assets (?v=) e muda quando o
  // painel salva: nunca pode ficar em cache. O resto muda de URL
  // a cada alteração, então pode ficar para sempre.
  h['cache-control'] = ext === '.html'
    ? 'no-cache, must-revalidate'
    : 'public, max-age=31536000, immutable';
  return h;
}

async function servirArquivo(res, arquivo, ehHtml) {
  const h = cabecalhosDe(arquivo);
  if (!ehHtml) return enviarArquivo(res.req, res, arquivo, h['cache-control']);
  const html = await fs.readFile(arquivo, 'utf8');
  enviarCorpo(res, 200, h, injetar(html, await dados.lerConteudo()));
}

/* ---------- API ---------- */

async function lerJson(req, res, limite = LIMITE_JSON) {
  let corpo;
  try { corpo = await lerCorpo(req, limite); }
  catch (e) { json(res, { erro: 'Conteúdo grande demais.' }, 413); return undefined; }
  try { return JSON.parse(corpo.toString('utf8') || '{}'); }
  catch (e) { json(res, { erro: 'JSON inválido.' }, 400); return undefined; }
}

/* Login e saída ficam fora da tranca: são a porta dela. */
async function apiAberta(req, res, rota) {
  if (rota === 'entrar' && req.method === 'POST') {
    const seg = bloqueado(req);
    if (seg) return json(res, { erro: `Muitas tentativas. Espere ${Math.ceil(seg / 60)} min.` }, 429);
    if (!temSenhaConfigurada()) {
      return json(res, { erro: 'Painel sem senha configurada. Defina SENHA_PAINEL na stack.' }, 503);
    }
    const dado = await lerJson(req, res, 4096);
    if (!dado) return;
    if (!conferirCredenciais(dado.usuario, dado.senha)) {
      registrarFalha(req);
      return json(res, { erro: 'Usuário ou senha incorretos.' }, 401);
    }
    limparFalhas(req);
    res.setHeader('set-cookie', cookieDeSessao(req, criarSessao()));
    return json(res, { ok: true });
  }
  if (rota === 'sair' && req.method === 'POST') {
    res.setHeader('set-cookie', cookieDeSaida());
    return json(res, { ok: true });
  }
  /* Entrada de transcrições: quem bate aqui é o script da conta
     Google, que não tem sessão. A chave é o TOKEN_REUNIOES da stack,
     no cabeçalho x-token. Só grava; ler continua atrás do login. */
  if (rota === 'reunioes/entrada' && req.method === 'POST') {
    const token = process.env.TOKEN_REUNIOES || '';
    if (!token) return json(res, { erro: 'Defina TOKEN_REUNIOES na stack para receber transcrições.' }, 503);
    const seg = bloqueado(req);
    if (seg) return json(res, { erro: 'Muitas tentativas. Espere um pouco.' }, 429);
    if (!iguais(String(req.headers['x-token'] || ''), token)) {
      registrarFalha(req);
      return json(res, { erro: 'Token incorreto.' }, 401);
    }
    const dado = await lerJson(req, res);
    if (!dado) return;
    try {
      const r = await dados.gravarReuniao(dado);
      return json(res, { ok: true, id: r.id, repetida: Boolean(r.repetida) });
    } catch (e) { return json(res, { erro: e.message }, 400); }
  }
  return false;   // não é rota aberta
}

/* O Claude usa a API do painel inteira com o TOKEN_CLAUDE da stack no
   cabeçalho x-token, no lugar da sessão. Pode ler, criar e editar;
   apagar, nunca: DELETE com a chave é recusado e continua sendo só do
   Samuel, logado. Devolve true quando a chave vale. */
function chaveDoClaude(req, res) {
  const token = process.env.TOKEN_CLAUDE || '';
  if (!token) { json(res, { erro: 'Defina TOKEN_CLAUDE na stack para o Claude usar o painel.' }, 503); return false; }
  const seg = bloqueado(req);
  if (seg) { json(res, { erro: 'Muitas tentativas. Espere um pouco.' }, 429); return false; }
  if (!iguais(String(req.headers['x-token']), token)) {
    registrarFalha(req);
    json(res, { erro: 'Token incorreto.' }, 401);
    return false;
  }
  if (req.method === 'DELETE') { json(res, { erro: 'Apagar não é permitido com a chave do Claude. Só o Samuel apaga, pelo painel.' }, 403); return false; }
  return true;
}

/* Devolve um documento do cliente. PDF e imagem abrem na tela; o
   resto baixa, para nenhum arquivo virar página servida no domínio. */
async function servirDoc(res, clienteId, doc) {
  const alvo = crm.caminhoDoc(clienteId, doc.guardado);
  const st = alvo && await fs.stat(alvo).catch(() => null);
  if (!st?.isFile()) return texto(res, 'Arquivo não encontrado.', 404);
  const ext = path.extname(alvo).toLowerCase();
  const naTela = ['.pdf', '.jpg', '.jpeg', '.png', '.webp', '.gif'].includes(ext);
  const AUDIO = { '.webm': 'audio/webm', '.m4a': 'audio/mp4', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.opus': 'audio/ogg', '.wav': 'audio/wav' };
  res.writeHead(200, {
    'content-type': naTela ? (ext === '.pdf' ? 'application/pdf' : MIME[ext]) : AUDIO[ext] || 'application/octet-stream',
    'content-length': st.size,
    'content-disposition': (naTela ? 'inline' : 'attachment') + "; filename*=UTF-8''" + encodeURIComponent(doc.nome),
    'cache-control': 'private, max-age=600',
    'x-content-type-options': 'nosniff',
    'x-robots-tag': 'noindex, nofollow',
  });
  createReadStream(alvo).pipe(res);
}

/* CRM: GET lista, POST cria ou atualiza (só os campos enviados),
   POST crm/<id>/linha anota na linha do tempo, POST crm/<id>/tarefa
   grava uma tarefa só (só os campos enviados), DELETE crm/<id> apaga
   (só com sessão: a chave do Claude é barrada antes). */
async function apiCrm(req, res, rota, origem) {
  if (rota === 'crm') {
    if (req.method === 'GET') return json(res, { clientes: await crm.listar(), etapas: crm.ETAPAS, estados: crm.ESTADOS_ATIVIDADE, prioridades: crm.PRIORIDADES, origens: crm.ORIGENS, estadosProjeto: crm.ESTADOS_PROJETO });
    if (req.method === 'POST') {
      const dado = await lerJson(req, res, 262144);
      if (dado === undefined) return;
      try { return json(res, await crm.salvar(dado, origem)); }
      catch (e) { return json(res, { erro: e.message }, 400); }
    }
    return json(res, { erro: 'Método não aceito.' }, 405);
  }
  if (rota === 'crm/ia' && req.method === 'POST') {
    let corpo;
    try { corpo = await lerCorpo(req, 32 * 1024 * 1024); }
    catch (e) { return json(res, { erro: 'Os arquivos passam de 30 MB. Mande menos de uma vez.' }, 413); }
    const form = lerMultipart(corpo, req.headers['content-type']);
    if (!form) return json(res, { erro: 'Envio inválido.' }, 400);
    const d = await crm.lerComIa({ texto: form.campos.texto || '', arquivos: form.lista || [] });
    return json(res, d, d.erro ? (d.semChave ? 503 : 502) : 200);
  }
  if (rota === 'crm/copia-pdf' && req.method === 'POST') {
    let corpo;
    try { corpo = await lerCorpo(req, 32 * 1024 * 1024); }
    catch (e) { return json(res, { erro: 'O arquivo passa de 30 MB.' }, 413); }
    const form = lerMultipart(corpo, req.headers['content-type']);
    if (!form) return json(res, { erro: 'Envio inválido.' }, 400);
    const d = await crm.copiaDoPdf({ arquivos: form.lista || [] });
    return json(res, d, d.erro ? (d.semChave ? 503 : 502) : 200);
  }
  // Atualizar lead pela conversa: mesmo envio do cadastro pela IA, outra resposta.
  if (rota === 'crm/ia-atualizar' && req.method === 'POST') {
    let corpo;
    try { corpo = await lerCorpo(req, 32 * 1024 * 1024); }
    catch (e) { return json(res, { erro: 'Os arquivos passam de 30 MB. Mande menos de uma vez.' }, 413); }
    const form = lerMultipart(corpo, req.headers['content-type']);
    if (!form) return json(res, { erro: 'Envio inválido.' }, 400);
    const d = await crm.atualizarComIa({ texto: form.campos.texto || '', arquivos: form.lista || [] });
    return json(res, d, d.erro ? (d.semChave ? 503 : 502) : 200);
  }
  const apagar = rota.match(/^crm\/([a-f0-9]{12})$/);
  if (apagar && req.method === 'DELETE') {
    return (await crm.apagar(apagar[1])) ? json(res, { ok: true }) : json(res, { erro: 'Cliente não encontrado.' }, 404);
  }
  const t = rota.match(/^crm\/([a-f0-9]{12})\/tarefa$/);
  if (t && req.method === 'POST') {
    const dado = await lerJson(req, res, 65536);
    if (dado === undefined) return;
    try { return json(res, await crm.salvarTarefa(t[1], dado, origem)); }
    catch (e) { return json(res, { erro: e.message }, 400); }
  }
  // Entrega para o cliente aprovar: POST crm/<id>/entregas {projeto, titulo, tipo, url|texto|docId}.
  const en = rota.match(/^crm\/([a-f0-9]{12})\/entregas$/);
  if (en && req.method === 'POST') {
    const dado = await lerJson(req, res, 262144);
    if (dado === undefined) return;
    try { return json(res, await crm.enviarEntrega(en[1], String(dado.projeto || ''), dado, origem)); }
    catch (e) { return json(res, { erro: e.message }, 400); }
  }
  const pb = rota.match(/^crm\/([a-f0-9]{12})\/entregas\/([a-z0-9]{1,20})\/publicar$/);
  if (pb && req.method === 'POST') {
    try { return json(res, { cliente: await crm.publicarEntrega(pb[1], pb[2]) }); }
    catch (e) { return json(res, { erro: e.message }, 400); }
  }
  const ed = rota.match(/^crm\/([a-f0-9]{12})\/entregas\/([a-z0-9]{1,20})\/rascunho$/);
  if (ed && req.method === 'POST') {
    const dado = await lerJson(req, res, 262144);
    if (dado === undefined) return;
    try { return json(res, { cliente: await crm.editarRascunho(ed[1], ed[2], dado) }); }
    catch (e) { return json(res, { erro: e.message }, 400); }
  }
  const ap = rota.match(/^crm\/([a-f0-9]{12})\/entregas\/([a-z0-9]{1,20})$/);
  if (ap && req.method === 'DELETE') {
    try { return json(res, { cliente: await crm.apagarEntrega(ap[1], ap[2]) }); }
    catch (e) { return json(res, { erro: e.message }, 404); }
  }
  const re = rota.match(/^crm\/([a-f0-9]{12})\/entregas\/([a-z0-9]{1,20})\/reenviar$/);
  if (re && req.method === 'POST') {
    const dado = await lerJson(req, res, 262144);
    if (dado === undefined) return;
    try { return json(res, await crm.reenviarEntrega(re[1], re[2], dado, origem)); }
    catch (e) { return json(res, { erro: e.message }, 400); }
  }
  /* Documentos do cliente: sobem um por vez (multipart "arquivo",
     campo "visivel" = "1" se o cliente pode ver no /cliente). */
  const up = rota.match(/^crm\/([a-f0-9]{12})\/documentos$/);
  if (up && req.method === 'POST') {
    let corpo;
    try { corpo = await lerCorpo(req, crm.LIMITE_DOC + 65536); }
    catch (e) { return json(res, { erro: 'Arquivo acima do limite de 25 MB.' }, 413); }
    const form = lerMultipart(corpo, req.headers['content-type']);
    const arq = form?.arquivos?.arquivo;
    if (!arq) return json(res, { erro: 'Nenhum arquivo recebido.' }, 400);
    try { return json(res, await crm.guardarDoc(up[1], arq.nome, arq.bytes, form.campos.visivel === '1')); }
    catch (e) { return json(res, { erro: e.message }, 400); }
  }
  const dc = rota.match(/^crm\/([a-f0-9]{12})\/documento\/([a-z0-9]{1,20})$/);
  if (dc && req.method === 'GET') {
    const doc = (await crm.listar()).find((x) => x.id === dc[1])?.documentos?.find((d) => d.id === dc[2]);
    return doc ? servirDoc(res, dc[1], doc) : json(res, { erro: 'Documento não encontrado.' }, 404);
  }
  if (dc && req.method === 'DELETE') {
    try { return json(res, await crm.apagarDoc(dc[1], dc[2])); }
    catch (e) { return json(res, { erro: e.message }, 404); }
  }
  /* Acesso do cliente ao /cliente para acompanhar o projeto. */
  const ac = rota.match(/^crm\/([a-f0-9]{12})\/acesso$/);
  if (ac && req.method === 'GET') return json(res, { acesso: await clientes.acessoDoSite(ac[1], 'crm') });
  if (ac && req.method === 'POST') {
    const dado = await lerJson(req, res, 4096);
    if (dado === undefined) return;
    try { return json(res, { acesso: await clientes.salvarAcesso(ac[1], dado, 'crm') }); }
    catch (e) { return json(res, { erro: e.message }, 400); }
  }
  const m = rota.match(/^crm\/([a-f0-9]{12})\/linha$/);
  if (m && req.method === 'POST') {
    const dado = await lerJson(req, res, 16384);
    if (dado === undefined) return;
    try { return json(res, await crm.anotar(m[1], dado.texto, origem, dado.tipo)); }
    catch (e) { return json(res, { erro: e.message }, 400); }
  }
  return json(res, { erro: 'Rota do CRM não encontrada.' }, 404);
}

async function api(req, res, url) {
  const rota = url.pathname.replace(/^\/api\/?/, '');

  /* --- prospecção: vive em módulo próprio --- */
  if (rota === 'prospeccao' || rota.startsWith('prospeccao/')) {
    return apiProspeccao(req, res, url, rota.slice('prospeccao/'.length));
  }

  if (rota === 'crm' || rota.startsWith('crm/')) return apiCrm(req, res, rota, req.claude ? 'claude' : 'painel');

  /* --- novidades: visitas do site e o que os clientes fizeram --- */
  if (rota === 'novidades' && req.method === 'GET') return json(res, await novidades.resumo());

  /* --- avisos no celular (servidor/push.js): chave pública, ligar, desligar e teste --- */
  if (rota === 'push/chave' && req.method === 'GET') return json(res, { chave: await push.chavePublica() });
  if ((rota === 'push/inscrever' || rota === 'push/sair') && req.method === 'POST') {
    const dado = await lerJson(req, res, 8192);
    if (dado === undefined) return;
    try { return json(res, { aparelhos: rota === 'push/sair' ? await push.sair(String(dado.endpoint || '')) : await push.inscrever(dado) }); }
    catch (e) { return json(res, { erro: e.message }, 400); }
  }
  if (rota === 'push/teste' && req.method === 'POST') return json(res, await push.avisar({ titulo: 'Avisos ligados', texto: 'Propostas e briefings do painel vão chegar aqui.', url: '/admin/' }));
  if (rota === 'cambio/teste' && req.method === 'POST') return json(res, await cambio.teste());

  /* --- métricas dos sites dos clientes --- */
  if (rota === 'metricas') {
    if (req.method === 'GET') {
      if (url.searchParams.has('dias')) return json(res, { geral: await metricas.visaoGeral(url.searchParams.get('dias')) });
      return json(res, { sites: await metricas.listarSites() });
    }
    if (req.method === 'POST') {
      const dado = await lerJson(req, res, 8192);
      if (dado === undefined) return;
      try { return json(res, { site: await metricas.salvarSite(dado) }); }
      catch (e) { return json(res, { erro: e.message }, 400); }
    }
    return json(res, { erro: 'Método não aceito.' }, 405);
  }
  // Apagar leads (testes) do painel do cliente: vem antes do DELETE do site.
  const ml = rota.match(/^metricas\/([a-z0-9-]+)\/leads$/);
  if (ml && req.method === 'DELETE') {
    const dado = await lerJson(req, res, 65536);
    if (dado === undefined) return;
    return json(res, { apagados: await clientes.apagarLeads(ml[1], dado.ids) });
  }
  // Zerar os números do site (só o Samuel logado: DELETE com a chave do Claude volta 403).
  const mz = rota.match(/^metricas\/([a-z0-9-]+)\/numeros$/);
  if (mz && req.method === 'DELETE') {
    try { return json(res, { site: await metricas.zerar(mz[1]) }); }
    catch (e) { return json(res, { erro: e.message }, 404); }
  }
  if (rota.startsWith('metricas/') && req.method === 'DELETE') {
    try { await metricas.apagarSite(rota.slice('metricas/'.length)); return json(res, { ok: true }); }
    catch (e) { return json(res, { erro: e.message }, 404); }
  }
  const mt = rota.match(/^metricas\/([a-z0-9-]+)\/testes(?:\/([a-z0-9]+))?$/);
  if (mt && req.method === 'POST') {
    const dado = await lerJson(req, res, 4096);
    if (dado === undefined) return;
    try { return json(res, { site: mt[2] ? await metricas.mudarTeste(mt[1], mt[2], dado.ativo === true) : await metricas.novoTeste(mt[1], dado.nome) }); }
    catch (e) { return json(res, { erro: e.message }, 400); }
  }
  /* Acesso do cliente ao /cliente e os leads do site dele. */
  const ma = rota.match(/^metricas\/([a-z0-9-]+)\/(acesso|leads)$/);
  if (ma && ma[2] === 'leads' && req.method === 'GET') return json(res, { leads: await clientes.listarLeads(ma[1]) });
  if (ma && ma[2] === 'acesso') {
    if (req.method === 'GET') return json(res, { acesso: await clientes.acessoDoSite(ma[1]) });
    if (req.method === 'POST') {
      const dado = await lerJson(req, res, 4096);
      if (dado === undefined) return;
      try { return json(res, { acesso: await clientes.salvarAcesso(ma[1], dado) }); }
      catch (e) { return json(res, { erro: e.message }, 400); }
    }
  }
  /* Relatório quinzenal completo por cliente: lista, dados e texto pela IA (não envia nada). */
  if (rota === 'relatorios-clientes' && req.method === 'GET') return json(res, { clientes: await relatorioCliente.listar() });
  const mrc = rota.match(/^relatorio-cliente\/([a-z0-9-]+)$/);
  if (mrc && req.method === 'GET') {
    const r = await relatorioCliente.montar(mrc[1], Object.fromEntries(url.searchParams));
    return r ? json(res, r) : json(res, { erro: 'Cliente não encontrado.' }, 404);
  }
  if (mrc && req.method === 'POST') {
    const dado = await lerJson(req, res, 4096);
    if (dado === undefined) return;
    try { return json(res, await relatorioCliente.gerarTexto(mrc[1], dado || {})); }
    catch (e) { return json(res, { erro: e.message }, 400); }
  }
  // Gera agora as mensagens do ciclo quinzenal (normalmente roda sozinho no dia 15 e no fim do mês).
  if (rota === 'metricas-ciclo' && req.method === 'POST') {
    try { return json(res, await relatorios.rodarCiclo({ forcar: true })); }
    catch (e) { return json(res, { erro: e.message }, 500); }
  }
  if (rota.startsWith('metricas/') && req.method === 'GET') {
    const id = rota.slice('metricas/'.length);
    const r = await metricas.resumo(id, url.searchParams.get('dias'), { inicio: url.searchParams.get('inicio'), fim: url.searchParams.get('fim') });
    return r ? json(res, { ...r, mensagem: await relatorios.mensagemDe(id) }) : json(res, { erro: 'Site não encontrado.' }, 404);
  }

  /* --- ClickUp: tarefas abertas das áreas, só leitura --- */
  if (rota === 'clickup' && req.method === 'GET') {
    if (!clickup.ligado()) return json(res, { ligado: false, tarefas: [], erros: [] });
    return json(res, { ligado: true, ...(await clickup.tarefas({ renovar: url.searchParams.has('renovar') })) });
  }
  if (rota.startsWith('clickup/') && req.method === 'POST') {
    const dado = await lerJson(req, res, 4096);
    if (!dado) return;
    try { return json(res, { tarefa: await clickup.mudarStatus(rota.slice('clickup/'.length), String(dado.status || '')) }); }
    catch (e) { return json(res, { erro: e.message }, 400); }
  }

  /* --- cofre: links úteis, só do painel --- */
  if (rota === 'cofre') {
    if (req.method === 'GET') return json(res, { itens: await cofre.listar(), ia: cofre.temChaveCofre() });
    if (req.method === 'POST') {
      const dado = await lerJson(req, res, 262144);
      if (dado === undefined) return;
      try { return json(res, await cofre.salvar(dado)); }
      catch (e) { return json(res, { erro: e.message }, 400); }
    }
    return json(res, { erro: 'Método não aceito.' }, 405);
  }
  if (rota === 'cofre/ia' && req.method === 'POST') {
    const dado = await lerJson(req, res, 262144);
    if (dado === undefined) return;
    const d = dado.url ? await cofre.descrever(dado.url) : await cofre.descreverTexto(dado.texto);
    return json(res, d, d.erro ? (d.semChave ? 503 : 502) : 200);
  }
  if (rota === 'cofre/separar' && req.method === 'POST') {
    let corpo;
    try { corpo = await lerCorpo(req, 32 * 1024 * 1024); }
    catch (e) { return json(res, { erro: 'Os arquivos passam de 30 MB. Mande menos de uma vez.' }, 413); }
    const form = lerMultipart(corpo, req.headers['content-type']);
    if (!form) return json(res, { erro: 'Envio inválido.' }, 400);
    const d = await cofre.separar({ texto: form.campos.texto || '', arquivos: form.lista || [] });
    return json(res, d, d.erro ? (d.semChave ? 503 : 502) : 200);
  }
  if (rota.startsWith('cofre/') && req.method === 'DELETE') {
    return (await cofre.apagar(rota.slice('cofre/'.length))) ? json(res, { ok: true }) : json(res, { erro: 'Item não encontrado.' }, 404);
  }

  /* --- modelo de proposta: o que toda proposta nova já traz --- */
  if (rota === 'modelo-proposta') {
    if (req.method === 'GET') return json(res, await dados.lerModelo());
    if (req.method === 'PUT') {
      const dado = await lerJson(req, res);
      if (!dado) return;
      if (typeof dado !== 'object' || Array.isArray(dado)) return json(res, { erro: 'O modelo precisa ser um objeto.' }, 400);
      return json(res, await dados.gravarModelo(dado));
    }
    return json(res, { erro: 'Método não aceito.' }, 405);
  }

  /* --- textos e imagens do site --- */
  if (rota === 'conteudo') {
    if (req.method === 'GET') return json(res, await dados.lerConteudo());
    if (req.method === 'PUT') {
      let corpo;
      try { corpo = await lerCorpo(req, LIMITE_JSON); }
      catch (e) { return json(res, { erro: 'Conteúdo grande demais.' }, 413); }
      let dado;
      try { dado = JSON.parse(corpo.toString('utf8')); }
      catch (e) { return json(res, { erro: 'JSON inválido.' }, 400); }
      if (!dado || typeof dado !== 'object' || Array.isArray(dado)) {
        return json(res, { erro: 'O conteúdo precisa ser um objeto.' }, 400);
      }
      return json(res, await dados.gravarConteudo(dado));
    }
    return json(res, { erro: 'Método não aceito.' }, 405);
  }

  /* --- biblioteca de imagens --- */
  if (rota === 'imagens') {
    if (req.method === 'GET') return json(res, { imagens: await dados.listarImagens() });

    if (req.method === 'POST') {
      let corpo;
      try { corpo = await lerCorpo(req, LIMITE_IMAGEM + 65536); }
      catch (e) { return json(res, { erro: 'Imagem acima do limite de 6 MB.' }, 413); }

      const form = lerMultipart(corpo, req.headers['content-type']);
      const arq = form?.arquivos?.arquivo;
      const pasta = form?.campos?.pasta || 'geral';

      if (!arq) return json(res, { erro: 'Nenhum arquivo recebido.' }, 400);
      if (!TIPOS_IMAGEM.includes(arq.tipo)) {
        return json(res, { erro: `Formato ${arq.tipo || 'desconhecido'} não aceito. Use JPG, PNG, WebP ou AVIF.` }, 400);
      }
      if (arq.bytes.length > LIMITE_IMAGEM) {
        return json(res, { erro: `Imagem de ${(arq.bytes.length / 1048576).toFixed(1)} MB. O limite é 6 MB.` }, 400);
      }
      try {
        const salva = await dados.gravarImagem(pasta, arq.nome, arq.bytes);
        return json(res, { ok: true, ...salva });
      } catch (e) { return json(res, { erro: e.message }, 400); }
    }

    if (req.method === 'DELETE') {
      const chave = url.searchParams.get('chave');
      if (!chave) return json(res, { erro: 'Informe a chave da imagem.' }, 400);
      const foi = await dados.apagarImagem(chave);
      return foi ? json(res, { ok: true }) : json(res, { erro: 'Imagem não encontrada.' }, 404);
    }
    return json(res, { erro: 'Método não aceito.' }, 405);
  }

  /* --- editor de propostas: prévia ao vivo e ícones --- */
  // A prévia recebe a proposta ainda não salva e devolve a página,
  // montada pelo mesmo renderizador da página pública.
  if (rota === 'proposta-previa' && req.method === 'POST') {
    const p = await lerJson(req, res);
    if (!p) return;
    if (typeof p !== 'object' || Array.isArray(p)) return json(res, { erro: 'A proposta precisa ser um objeto.' }, 400);
    const html = renderizarProposta(comModelo(p, await dados.lerModelo()), { previa: true });
    return enviarCorpo(res, 200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }, html);
  }
  if (rota === 'proposta-icones' && req.method === 'GET') return json(res, catalogoIcones());

  // Preencher com IA: multipart com a proposta atual (campo "proposta",
  // JSON), o texto colado (campo "texto") e os anexos (campo "arquivos",
  // quantos forem). Devolve a proposta com só os campos permitidos
  // alterados e a lista do que mudou.
  if (rota === 'proposta-ia') {
    if (req.method === 'GET') return json(res, { ligada: temChaveIa(), modelo: temChaveIa() ? await escolherModelo() : null });
    if (req.method !== 'POST') return json(res, { erro: 'Método não aceito.' }, 405);
    let corpo;
    try { corpo = await lerCorpo(req, 32 * 1024 * 1024); }
    catch (e) { return json(res, { erro: 'Os anexos passam de 30 MB. Mande menos de uma vez.' }, 413); }
    const form = lerMultipart(corpo, req.headers['content-type']);
    if (!form) return json(res, { erro: 'Envio inválido.' }, 400);
    let proposta = {};
    try { proposta = JSON.parse(form.campos.proposta || '{}'); } catch (e) { return json(res, { erro: 'Proposta inválida.' }, 400); }
    const d = await preencherComIa({ proposta, texto: form.campos.texto || '', arquivos: form.lista || [] });
    return json(res, d, d.erro ? (temChaveIa() ? 502 : 503) : 200);
  }

  /* --- reuniões (transcrições do Meet) --- */
  if (rota === 'reunioes' && req.method === 'GET') {
    return json(res, { reunioes: await dados.listarReunioes(), ligada: Boolean(process.env.TOKEN_REUNIOES) });
  }
  if (rota.startsWith('reunioes/')) {
    const id = rota.slice('reunioes/'.length);
    if (req.method === 'GET') {
      const r = await dados.lerReuniao(id);
      return r ? json(res, r) : json(res, { erro: 'Reunião não encontrada.' }, 404);
    }
    if (req.method === 'DELETE') {
      return (await dados.apagarReuniao(id)) ? json(res, { ok: true }) : json(res, { erro: 'Reunião não encontrada.' }, 404);
    }
    return json(res, { erro: 'Método não aceito.' }, 405);
  }

  /* --- contratos: um por proposta, gerado do modelo e editável --- */
  if (rota === 'modelo-contrato') {
    if (req.method === 'GET') {
      const m = await dados.lerModeloContrato();
      return json(res, { texto: m.texto || MODELO_PADRAO, contaReais: m.contaReais || '', padrao: MODELO_PADRAO });
    }
    if (req.method === 'PUT') {
      const dado = await lerJson(req, res);
      if (!dado) return;
      return json(res, await dados.gravarModeloContrato(dado));
    }
    return json(res, { erro: 'Método não aceito.' }, 405);
  }
  /* --- formulário de perguntas: um por proposta --- */
  /* --- formulários: lista e criação --- */
  if (rota === 'formularios') {
    if (req.method === 'GET') return json(res, { formularios: await dados.listarFormularios() });
    if (req.method === 'POST') {
      const dado = await lerJson(req, res, 8192);
      if (!dado) return;
      let base = {};
      if (dado.proposta) {
        const proposta = await dados.lerProposta(String(dado.proposta));
        if (!proposta) return json(res, { erro: 'Proposta não encontrada.' }, 404);
        base = formularioVazio(proposta);
      } else {
        base = formularioVazio({});
        base.titulo = String(dado.titulo || '').trim().slice(0, 120) || 'Novo formulário';
      }
      try {
        const { f, criado } = await dados.criarFormulario({ proposta: dado.proposta ? String(dado.proposta) : null, base: { titulo: base.titulo, texto: base.texto, blocos: base.blocos } });
        return json(res, { ok: true, criado, id: f.id, link: f.link });
      } catch (e) { return json(res, { erro: e.message }, 400); }
    }
    return json(res, { erro: 'Método não aceito.' }, 405);
  }

  /* --- um formulário: tem o id da proposta ou "avulso-..." --- */
  if (rota.startsWith('formularios/')) {
    const [id, acao, envioId] = rota.slice('formularios/'.length).split('/');
    const existente = await dados.lerFormulario(id);
    const proposta = existente?.proposta ? await dados.lerProposta(existente.proposta) : (existente ? null : await dados.lerProposta(id));
    if (!existente && !proposta) return json(res, { erro: 'Formulário não encontrado.' }, 404);
    if (req.method === 'DELETE' && !acao) {
      return (await dados.apagarFormulario(id)) ? json(res, { ok: true }) : json(res, { erro: 'Formulário não encontrado.' }, 404);
    }
    if (acao === 'gerar' && req.method === 'POST') {
      if (!proposta) return json(res, { erro: 'Este formulário não está ligado a uma proposta, então a IA não tem o que ler. Use um dos modelos.' }, 400);
      const reuniao = proposta.reuniao ? await dados.lerReuniao(proposta.reuniao) : null;
      const g = await gerarPerguntas({
        proposta: comModelo(proposta, await dados.lerModelo()),
        transcricao: reuniao?.texto || '',
      });
      return json(res, await dados.gravarFormulario(id, { proposta: proposta.id, titulo: g.titulo, texto: g.texto, blocos: g.blocos, avisos: g.avisos, ia: g.ia, comReuniao: Boolean(reuniao) }));
    }
    if (acao === 'envios' && req.method === 'DELETE' && envioId) {
      const f = await dados.apagarEnvio(id, envioId);
      return f ? json(res, { ok: true }) : json(res, { erro: 'Formulário não encontrado.' }, 404);
    }
    if (acao) return json(res, { erro: 'Rota não existe.' }, 404);
    if (req.method === 'GET') {
      // Formulário que ainda não existe já chega com os blocos prontos:
      // dá para ligar o que o projeto pede e salvar sem passar pela IA.
      const f = await dados.lerFormulario(id);
      if (!f) return json(res, { id, proposta: id, novo: true, prontos: BLOCOS_PRONTOS, modelos: MODELOS, textoAbertura: TEXTO_ABERTURA, ...formularioVazio(proposta) });
      return json(res, { ...comExemplos(f), cliente: proposta?.cliente || '', prontos: BLOCOS_PRONTOS, modelos: MODELOS, textoAbertura: TEXTO_ABERTURA, anexos: await dados.listarAnexos(f.link) });
    }
    if (req.method === 'PUT') {
      const dado = await lerJson(req, res);
      if (!dado) return;
      if (!Array.isArray(dado.blocos)) return json(res, { erro: 'Blocos inválidos.' }, 400);
      // semRevisao: envia direto da última pergunta, sem a tela de conferir.
      // Só muda quando vem no pedido; o editor não manda e o valor fica.
      const salvo = await dados.gravarFormulario(id, { titulo: dado.titulo, texto: dado.texto, blocos: dado.blocos, ...(typeof dado.semRevisao === 'boolean' ? { semRevisao: dado.semRevisao } : {}) });
      return json(res, { ...salvo, anexos: await dados.listarAnexos(salvo.link) });
    }
    return json(res, { erro: 'Método não aceito.' }, 405);
  }

  if (rota.startsWith('contratos/')) {
    const [id, acao] = rota.slice('contratos/'.length).split('/');
    const proposta = await dados.lerProposta(id);
    if (!proposta) return json(res, { erro: 'Proposta não encontrada.' }, 404);
    // Gera a partir da proposta salva (com o modelo, como a página
    // pública) e da transcrição da reunião, se houver. Substitui o texto.
    if (acao === 'gerar' && req.method === 'POST') {
      // A tela de Contratos escolhe formulário, resposta e reunião;
      // campo ausente vale o que a proposta aponta, e "" é nenhum.
      const esc = await lerJson(req, res, 8192);
      if (!esc) return;
      const reuniao = await dados.lerReuniao(String(esc.reuniao ?? proposta.reuniao ?? ''));
      // O briefing já respondido traz CNPJ, endereço e razão social:
      // é o que sairia como [PREENCHER] no contrato.
      const form = await dados.lerFormulario(String(esc.formulario ?? id));
      const envio = esc.envio ? form?.envios?.find((e) => e.id === esc.envio) : null;
      const respostas = envio ? envio.respostas : (form?.respondidoEm ? form.respostas : null);
      const g = await gerarContrato({
        proposta: comModelo(proposta, await dados.lerModelo()),
        transcricao: reuniao?.texto || '',
        modelo: await dados.lerModeloContrato(),
        respostas,
        perguntas: form?.blocos,
      });
      return json(res, await dados.gravarContrato(id, { texto: g.texto, avisos: g.avisos, ia: g.modelo, comReuniao: Boolean(reuniao), comFormulario: Boolean(respostas) }));
    }
    if (acao) return json(res, { erro: 'Rota não existe.' }, 404);
    if (req.method === 'GET') return json(res, (await dados.lerContrato(id)) || { proposta: id, texto: '' });
    if (req.method === 'PUT') {
      const dado = await lerJson(req, res);
      if (!dado) return;
      return json(res, await dados.gravarContrato(id, { texto: String(dado.texto || '') }));
    }
    return json(res, { erro: 'Método não aceito.' }, 405);
  }

  /* --- faturas e invoices --- */
  if (rota === 'fatura-previa' && req.method === 'POST') {
    const f = await lerJson(req, res);
    if (!f) return;
    if (typeof f !== 'object' || Array.isArray(f)) return json(res, { erro: 'A fatura precisa ser um objeto.' }, 400);
    const html = renderizarFatura(f, { previa: true });
    return enviarCorpo(res, 200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }, html);
  }
  // O prestador e os dados de pagamento da última do mesmo tipo: a
  // fatura nova já nasce com eles, sem redigitar.
  if (rota === 'fatura-base' && req.method === 'GET') {
    const tipo = url.searchParams.get('tipo') === 'invoice' ? 'invoice' : 'fatura';
    const f = (await dados.ultimaFatura(tipo)) || (await dados.ultimaFatura());
    return json(res, { emissor: f?.emissor || null, pagamento: f?.tipo === tipo ? f.pagamento || null : null });
  }
  if (rota === 'faturas') {
    if (req.method === 'GET') return json(res, { faturas: await dados.listarFaturas() });
    if (req.method === 'POST' || req.method === 'PUT') {
      const f = await lerJson(req, res);
      if (!f) return;
      try {
        const salva = await dados.gravarFatura(f);
        return json(res, { ok: true, id: salva.id, url: '/faturas/' + salva.id, fatura: salva });
      } catch (e) { return json(res, { erro: e.message }, 400); }
    }
    return json(res, { erro: 'Método não aceito.' }, 405);
  }
  if (rota.startsWith('faturas/')) {
    const id = rota.slice('faturas/'.length);
    if (req.method === 'GET') {
      const f = await dados.lerFatura(id);
      return f ? json(res, f) : json(res, { erro: 'Fatura não encontrada.' }, 404);
    }
    if (req.method === 'DELETE') {
      const foi = await dados.apagarFatura(id);
      return foi ? json(res, { ok: true }) : json(res, { erro: 'Fatura não encontrada.' }, 404);
    }
    return json(res, { erro: 'Método não aceito.' }, 405);
  }

  /* --- propostas --- */
  if (rota === 'propostas') {
    if (req.method === 'GET') return json(res, { propostas: await dados.listarPropostas() });
    if (req.method === 'POST' || req.method === 'PUT') {
      let corpo;
      try { corpo = await lerCorpo(req, LIMITE_JSON); }
      catch (e) { return json(res, { erro: 'Proposta grande demais.' }, 413); }
      let p;
      try { p = JSON.parse(corpo.toString('utf8')); }
      catch (e) { return json(res, { erro: 'JSON inválido.' }, 400); }
      try {
        const salva = await dados.gravarProposta(p);
        return json(res, { ok: true, id: salva.id, url: '/propostas/' + salva.id, proposta: salva });
      } catch (e) { return json(res, { erro: e.message }, 400); }
    }
    return json(res, { erro: 'Método não aceito.' }, 405);
  }

  if (rota.startsWith('propostas/')) {
    const id = rota.slice('propostas/'.length);
    if (req.method === 'GET') {
      const p = await dados.lerProposta(id);
      return p ? json(res, p) : json(res, { erro: 'Proposta não encontrada.' }, 404);
    }
    if (req.method === 'DELETE') {
      const foi = await dados.apagarProposta(id);
      return foi ? json(res, { ok: true }) : json(res, { erro: 'Proposta não encontrada.' }, 404);
    }
    return json(res, { erro: 'Método não aceito.' }, 405);
  }

  return json(res, { erro: 'Rota não existe.' }, 404);
}

/* Seção que a proposta não tem vem do modelo. Assim uma seção nova
   (processo, ecossistema) aparece nas propostas já criadas sem
   reeditar cada uma. O que a proposta tem, ela manda. Objetos
   são completados campo a campo; listas e textos não se misturam. */
function comModelo(proposta, modelo) {
  if (!modelo || typeof modelo !== 'object') return proposta;
  const saida = { ...proposta };
  for (const [chave, padrao] of Object.entries(modelo)) {
    // O que está ligado ou desligado é de cada proposta. A nova copia
    // do modelo ao nascer; depois, misturar impediria religar uma parte
    // que o modelo desliga.
    if (chave === 'visivel') continue;
    const atual = saida[chave];
    if (atual === undefined || atual === null || atual === '') { saida[chave] = padrao; continue; }
    const objeto = (v) => v && typeof v === 'object' && !Array.isArray(v);
    if (objeto(atual) && objeto(padrao)) {
      const fusao = { ...atual };
      for (const [k, v] of Object.entries(padrao)) {
        if (fusao[k] === undefined || fusao[k] === null || fusao[k] === '') fusao[k] = v;
      }
      saida[chave] = fusao;
    }
  }
  return saida;
}

/* ---------- diagnóstico ---------- */

async function estado(res) {
  const ver = async (p) => Boolean(await fs.stat(p).catch(() => null));
  const conteudo = await dados.lerConteudo();
  json(res, {
    servidor: 'node',
    senhaConfigurada: temSenhaConfigurada(),
    pastaDados: dados.RAIZ_DADOS,
    dadosGravaveis: await podeGravar(),
    conteudoSalvo: Object.keys(conteudo).length > 0,
    propostas: (await dados.listarPropostas()).length,
    siteBr: await ver(path.join(SITE, 'index.html')),
    siteGlobal: await ver(path.join(SITE, 'global', 'index.html')),
    painel: await ver(path.join(SITE, 'admin', 'index.html')),
    prospeccao: {
      pagina: await ver(path.join(SITE, 'prospeccao', 'index.html')),
      mapas: configProspeccao().mapas,        // 'google' com chave, 'osm' sem
      ia: configProspeccao().ia,
      instagram: configProspeccao().instagram,
    },
    pronto: temSenhaConfigurada() && await podeGravar(),
  });
}

async function podeGravar() {
  try {
    await dados.preparar();
    const t = path.join(dados.RAIZ_DADOS, '.escrita-teste');
    await fs.writeFile(t, 'ok');
    await fs.unlink(t);
    return true;
  } catch (e) { return false; }
}

/* ---------- roteador ---------- */

const servidor = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://local');
    let caminho = url.pathname;

    /* O domínio principal e o www só redirecionam para o links.: em
       11/2026 o Google marcou samuelfreire.com.br como "enganoso"
       porque as telas de senha do painel abriam nele. 308 mantém o
       método (um POST no /l continua POST). */
    const host = (req.headers.host || '').toLowerCase().split(':')[0];
    if (host === 'samuelfreire.com.br' || host === 'www.samuelfreire.com.br') {
      res.writeHead(308, { location: 'https://links.samuelfreire.com.br' + caminho + url.search, 'cache-control': 'public, max-age=3600' });
      return res.end();
    }

    if (caminho === '/estado') return estado(res);

    /* --- Métricas dos sites dos clientes: abertas, porque quem chama
       é o site do cliente. O /m só grava evento de site cadastrado,
       vindo de um domínio dele (ver metricas.js). --- */
    if (caminho === '/m.js') {
      return enviarCorpo(res, 200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'public, max-age=3600', 'access-control-allow-origin': '*' }, metricas.SCRIPT);
    }
    if (caminho === '/m') {
      const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type', 'cache-control': 'no-store' };
      if (req.method === 'POST') {
        const corpo = await lerCorpo(req, 2048).catch(() => null);
        if (corpo) await metricas.registrar(req, corpo.toString('utf8')).catch(() => false);
      }
      res.writeHead(204, cors);
      return res.end();
    }

    /* --- Leads do formulário dos sites dos clientes: aberto, como o /m.
       O site manda texto puro (sem preflight de CORS). --- */
    if (caminho === '/l') {
      const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type' };
      if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
      if (req.method !== 'POST') return json(res, { erro: 'Método não aceito.' }, 405);
      const corpo = await lerCorpo(req, 16384).catch(() => null);
      const erro = corpo ? await clientes.registrarLead(req, corpo.toString('utf8')) : 'Pedido grande demais.';
      return enviarCorpo(res, erro ? 400 : 200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...cors }, JSON.stringify(erro ? { erro } : { ok: true }));
    }

    /* --- Blog dos sites dos clientes: aberto, só o que já está publicado.
       O robô do GitHub do site lê daqui para montar as páginas. --- */
    const bl = caminho.match(/^\/b\/([a-z0-9-]{1,40})\/(posts\.json|img\/([^/]+))$/);
    if (bl && req.method === 'GET') {
      if (!blog.temBlog(bl[1])) return texto(res, 'Não encontrado.', 404);
      if (bl[2] === 'posts.json') return json(res, await blog.publicados(bl[1]));
      const foto = blog.caminhoFoto(bl[1], bl[3]);
      if (!foto || !(await fs.stat(foto).catch(() => null))) return texto(res, 'Imagem não encontrada.', 404);
      return enviarArquivo(req, res, foto, 'public, max-age=31536000, immutable', { 'x-robots-tag': 'noindex' });
    }

    /* --- Painel do cliente: login próprio, só o site dele --- */
    if (caminho === '/cliente') {
      res.writeHead(308, { location: '/cliente/', 'cache-control': 'no-store' });
      return res.end();
    }
    if (caminho.startsWith('/cliente/api/')) {
      const rota = caminho.slice('/cliente/api/'.length);
      if (rota === 'entrar' && req.method === 'POST') {
        const seg = bloqueado(req);
        if (seg) return json(res, { erro: `Muitas tentativas. Espere ${Math.ceil(seg / 60)} min.` }, 429);
        const dado = await lerJson(req, res, 4096);
        if (!dado) return;
        const a = await clientes.conferir(dado.email, dado.senha);
        if (!a) { registrarFalha(req); return json(res, { erro: 'E-mail ou senha errados.' }, 401); }
        limparFalhas(req);
        res.setHeader('set-cookie', clientes.cookieDeSessao(req, clientes.criarSessao(a)));
        return json(res, { ok: true });
      }
      if (rota === 'sair' && req.method === 'POST') {
        res.setHeader('set-cookie', clientes.cookieDeSaida());
        return json(res, { ok: true });
      }
      /* Samuel logado no painel vê o painel de qualquer cliente (?site=
         ou ?crm=), só leitura: sem sessão de cliente, os avisos não funcionam. */
      const verSite = url.searchParams.get('site'), verCrm = url.searchParams.get('crm');
      let a;
      if (verSite || verCrm) {
        if (!liberado(req)) {
          if (!req.headers['x-token']) return json(res, { erro: 'Entre no painel para ver o painel do cliente.' }, 401);
          if (!chaveDoClaude(req, res)) return;
        }
        a = { site: verSite || '', crm: verCrm || '', email: '', previa: true };
      } else {
        a = await clientes.sessao(req);
        if (!a) return json(res, { erro: 'Entre com seu e-mail e senha.' }, 401);
      }
      if (rota === 'painel' && req.method === 'GET') {
        const d = await clientes.painel(a, url.searchParams.get('dias'));
        return d ? json(res, { ...d, blog: a.site ? await blog.listar(a.site) : null, contratos: a.site ? await contratosCliente.listar(a.site) : null, transcricao: temChaveAudio() }) : json(res, { erro: 'Nada para mostrar neste painel.' }, 404);
      }
      // Documento que o Samuel liberou para o cliente ver.
      const doc = rota.match(/^documento\/([a-z0-9]{1,20})$/);
      if (doc && req.method === 'GET' && a.crm) {
        const d = (await crm.listar()).find((x) => x.id === a.crm)?.documentos?.find((x) => x.id === doc[1] && (x.visivel || a.previa));
        return d ? servirDoc(res, a.crm, d) : texto(res, 'Documento não encontrado.', 404);
      }
      /* Post do blog (o cliente, ou o Samuel vendo o painel dele): multipart, campo "dados" (JSON) e as fotos novas
         em "foto" (várias, na ordem). Publicar ou tirar do ar é o mesmo envio. */
      if (rota === 'blog' && req.method === 'POST') {
        if (!blog.temBlog(a.site)) return json(res, { erro: 'O blog não está ligado neste painel.' }, 400);
        let corpo;
        try { corpo = await lerCorpo(req, 13 * blog.LIMITE_FOTO); }
        catch (e) { return json(res, { erro: 'As fotos passam do limite. Mande menos fotos por vez.' }, 413); }
        const form = lerMultipart(corpo, req.headers['content-type']);
        let dado;
        try { dado = JSON.parse(form?.campos?.dados || ''); } catch { return json(res, { erro: 'Envio inválido.' }, 400); }
        try { return json(res, await blog.salvar(a.site, dado, form.lista.filter((f) => f.campo === 'foto'))); }
        catch (e) { return json(res, { erro: e.message }, 400); }
      }
      const bm = rota.match(/^blog\/([a-f0-9]{10})\/(publicar|tirar|apagar)$/);
      if (bm && req.method === 'POST') {
        try { return json(res, await blog.mudar(a.site, bm[1], bm[2])); }
        catch (e) { return json(res, { erro: e.message }, 400); }
      }
      /* Contratos do cliente (ele, ou o Samuel vendo o painel dele): o modelo,
         cada contrato preenchido e a página para salvar em PDF. */
      if (rota === 'contratos/modelo' && req.method === 'PUT') {
        const dado = await lerJson(req, res, 200000);
        if (dado === undefined) return;
        try { return json(res, await contratosCliente.salvarModelo(a.site, dado)); }
        catch (e) { return json(res, { erro: e.message }, 400); }
      }
      if (rota === 'contratos/transcricao' && req.method === 'POST') {
        const dado = await lerJson(req, res, 200000);
        if (dado === undefined) return;
        try { return json(res, await contratosCliente.lerTranscricao(a.site, dado)); }
        catch (e) { console.error('[contrato-ia]', e.message); return json(res, { erro: e.message }, 400); }
      }
      if (rota === 'contratos' && req.method === 'POST') {
        const dado = await lerJson(req, res, 250000);
        if (dado === undefined) return;
        try { return json(res, await contratosCliente.salvar(a.site, dado)); }
        catch (e) { return json(res, { erro: e.message }, 400); }
      }
      const cp = rota.match(/^contratos\/([a-f0-9]{10})\/pdf$/);
      if (cp && req.method === 'GET') {
        const c = contratosCliente.temContrato(a.site) ? await contratosCliente.lerContrato(a.site, cp[1]) : null;
        if (!c) return texto(res, 'Contrato não encontrado.', 404);
        const html = renderizarContrato(c.texto, { titulo: 'Contract ' + c.campos.CLIENT_NAME, marca: contratosCliente.empresa(a.site), imprimir: url.searchParams.get('imprimir') === '1' });
        return enviarCorpo(res, 200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow' }, html);
      }
      if (verSite || verCrm) return json(res, { erro: 'Só leitura.' }, 403);
      // O cliente responde uma entrega: aprovada, ou ajustes com o que mudar.
      /* Áudio do ajuste: chega o WAV, volta só o texto. O áudio não fica
         guardado em lugar nenhum (mesmo caminho do briefing). */
      if (rota === 'transcrever' && req.method === 'POST') {
        if (!temChaveAudio()) return json(res, { erro: 'A transcrição por áudio está desligada. Escreva o ajuste.' }, 503);
        let wav;
        try { wav = await lerCorpo(req, LIMITE_AUDIO); }
        catch (e) { return json(res, { erro: 'Áudio longo demais. Grave até 5 minutos por vez.' }, 413); }
        if (wav.length < 44 || wav.toString('ascii', 0, 4) !== 'RIFF') return json(res, { erro: 'Áudio inválido.' }, 400);
        try { return json(res, { texto: await transcrever(wav) }); }
        catch (e) { console.error('[audio]', e.message); return json(res, { erro: 'Não consegui transcrever agora. Tente de novo ou escreva o ajuste.' }, 502); }
      }
      /* Pedido de ajuste completo: pontos marcados, com áudio e arquivo novo.
         multipart: campo "dados" (JSON) e arquivos "arquivo-<n>". */
      const aj = rota.match(/^entrega\/([a-z0-9]{1,20})\/ajustes$/);
      if (aj && req.method === 'POST' && a.crm) {
        let corpo;
        try { corpo = await lerCorpo(req, 600 * 1024 * 1024); }
        catch (e) { return json(res, { erro: 'Os arquivos passam de 590 MB. Mande em duas vezes.' }, 413); }
        const form = lerMultipart(corpo, req.headers['content-type']);
        let dado;
        try { dado = JSON.parse(form?.campos?.dados || ''); } catch { return json(res, { erro: 'Envio inválido.' }, 400); }
        try {
          const e = await crm.podeAjustar(a.crm, aj[1]);
          const itens = [];
          for (const [n, item] of (Array.isArray(dado.itens) ? dado.itens : []).slice(0, 300).entries()) {
            const novo = { ...item, arquivo: '' };
            const arq = form.arquivos[`arquivo-${n}`];
            if (arq?.bytes?.length) novo.arquivo = (await crm.guardarDoc(a.crm, `Ajuste ${e.titulo} - ${arq.nome || 'arquivo'}`, arq.bytes, false, true, true)).id;
            itens.push(novo);
          }
          const { cliente, entrega } = await crm.responderEntrega(a.crm, aj[1], 'ajustes', dado.comentario, itens);
          push.avisar({ titulo: '✏️ Ajustes pedidos', texto: `${cliente.nome}: ${entrega.titulo}`.slice(0, 300), url: `/admin/crm/cliente/#${cliente.id}` }).catch(() => {});
          return json(res, { ok: true });
        } catch (e) { return json(res, { erro: e.message }, 400); }
      }
      const resp = rota.match(/^entrega\/([a-z0-9]{1,20})$/);
      if (resp && req.method === 'POST' && a.crm) {
        const dado = await lerJson(req, res, 200000);
        if (dado === undefined) return;
        try {
          const { cliente, entrega } = await crm.responderEntrega(a.crm, resp[1], dado.estado, dado.comentario, [], dado.assinatura);
          push.avisar({ titulo: entrega.estado === 'aprovada' ? '✅ Entrega aprovada' : '✏️ Ajustes pedidos', texto: `${cliente.nome}: ${entrega.titulo}`.slice(0, 300), url: `/admin/crm/cliente/#${cliente.id}` }).catch(() => {});
          return json(res, { ok: true });
        } catch (e) { return json(res, { erro: e.message }, 400); }
      }
      if (rota.startsWith('push/') && !a.site) return json(res, { erro: 'Os avisos são dos pedidos do site, que ainda não está ligado a este painel.' }, 400);
      /* Notificações no celular do cliente (Web Push, só do site dele). */
      if (rota === 'push/chave' && req.method === 'GET') return json(res, { chave: await push.chavePublica() });
      if ((rota === 'push/inscrever' || rota === 'push/sair') && req.method === 'POST') {
        const dado = await lerJson(req, res, 8192);
        if (dado === undefined) return;
        try {
          if (rota === 'push/sair') return json(res, { aparelhos: await push.sair(String(dado.endpoint || ''), a.site) });
          await push.inscrever(dado, a.site);
          return json(res, await push.avisar({ titulo: 'Avisos ligados', texto: 'Os pedidos de orçamento do seu site vão chegar aqui.', url: '/cliente/' }, a.site));
        } catch (e) { return json(res, { erro: e.message }, 400); }
      }
      return json(res, { erro: 'Não encontrado.' }, 404);
    }
    if (caminho.startsWith('/cliente/')) {
      const arq = await acharArquivo(caminho);
      if (!arq) return texto(res, 'Página não encontrada.', 404);
      return enviarArquivo(req, res, arq, cacheDoPainel(), { 'x-robots-tag': 'noindex, nofollow' });
    }

    /* --- API --- */
    if (caminho.startsWith('/api/')) {
      const rota = caminho.replace(/^\/api\/?/, '');
      const aberta = await apiAberta(req, res, rota);
      if (aberta !== false) return;
      if (req.headers['x-token'] !== undefined) {
        if (!chaveDoClaude(req, res)) return;
        req.claude = true;
        return api(req, res, url);
      }
      if (!liberado(req)) return json(res, { erro: 'Faça login para continuar.', entrar: '/admin/entrar' }, 401);
      return api(req, res, url);
    }

    /* --- /cofre: endereço curto do Cofre. ?link= já guarda o link
       (é o que o favorito "Guardar no Cofre" manda). O login continua
       valendo: quem não entrou cai na tela de entrar. --- */
    if (caminho === '/cofre' || caminho === '/cofre/') {
      res.writeHead(302, { location: '/admin/cofre/' + url.search, 'cache-control': 'no-store' });
      return res.end();
    }

    /* --- Painel --- */
    if (caminho === '/admin' || caminho.startsWith('/admin/')) {
      /* Pastas precisam da barra final: sem ela o navegador resolve
         './editor.js' como /editor.js e a página abre morta. */
      if (/^\/admin(\/site|\/propostas|\/faturas|\/cofre|\/crm|\/metricas)?$/.test(caminho)) {
        res.writeHead(308, { location: caminho + '/' + url.search, 'cache-control': 'no-store' });
        return res.end();
      }

      /* Relatório quinzenal do cliente: página montada no servidor, com a mesma tranca. */
      const mrel = caminho.match(/^\/admin\/relatorio\/([a-z0-9-]+)\/?$/);
      if (mrel) {
        if (!liberado(req)) { res.writeHead(302, { location: '/admin/entrar?voltar=' + encodeURIComponent(caminho + url.search), 'cache-control': 'no-store' }); return res.end(); }
        const r = await relatorioCliente.montar(mrel[1], Object.fromEntries(url.searchParams));
        if (!r) return texto(res, 'Cliente não encontrado.', 404);
        return enviarCorpo(res, 200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow' }, relatorioCliente.renderizar(r));
      }

      const ehLogin = caminho === '/admin/entrar' || caminho === '/admin/entrar/';
      const arq = await acharArquivo(ehLogin ? '/admin/entrar.html' : caminho);
      if (!arq) return texto(res, 'Não encontrado.', 404);

      // A tela de login é a única coisa aberta sob /admin. O resto,
      // sem sessão, volta para ela, e a API responde 401 em JSON.
      // O manifesto e o service worker dos avisos no celular também ficam abertos:
      // o iPhone busca os dois sem a sessão ao instalar o painel na tela de início.
      const aberto = ehLogin || caminho === '/admin/manifest.json' || caminho === '/admin/sw.js';
      if (!aberto && !liberado(req)) {
        if (path.extname(arq) === '.html') {
          res.writeHead(302, { location: '/admin/entrar?voltar=' + encodeURIComponent(caminho), 'cache-control': 'no-store' });
          return res.end();
        }
        return texto(res, 'Faça login.', 401);
      }

      return enviarArquivo(req, res, arq, cacheDoPainel(), { 'x-robots-tag': 'noindex, nofollow' });
    }

    /* --- Prospecção: mesma tranca do painel, pasta própria --- */
    if (caminho === '/prospeccao' || caminho.startsWith('/prospeccao/')) {
      if (caminho === '/prospeccao') {
        res.writeHead(308, { location: '/prospeccao/' + url.search, 'cache-control': 'no-store' });
        return res.end();
      }
      const arq = await acharArquivo(caminho);
      if (!arq) return texto(res, 'Não encontrado.', 404);
      if (!liberado(req)) {
        if (path.extname(arq) === '.html') {
          res.writeHead(302, { location: '/admin/entrar?voltar=' + encodeURIComponent('/prospeccao/'), 'cache-control': 'no-store' });
          return res.end();
        }
        return texto(res, 'Faça login.', 401);
      }
      return enviarArquivo(req, res, arq, cacheDoPainel(), { 'x-robots-tag': 'noindex, nofollow' });
    }

    /* Propostas: página pública, gerada do JSON. */
    if (caminho.startsWith('/propostas/')) {
      let id = caminho.slice('/propostas/'.length).replace(/\/$/, '');
      /* /propostas/<id>/zap?u=<link do WhatsApp>: o cliente clicou para
         conversar. Avisa e segue para o WhatsApp (só wa.me ou whatsapp.com). */
      const zap = id.endsWith('/zap');
      if (zap) id = id.slice(0, -4);
      const p = await dados.lerProposta(id);
      if (!p) return texto(res, 'Proposta não encontrada.', 404);
      if (p.publicada === false && !liberado(req)) return texto(res, 'Proposta não encontrada.', 404);
      if (zap) {
        const destino = url.searchParams.get('u') || '';
        if (!/^https:\/\/(wa\.me|api\.whatsapp\.com)\//.test(destino)) return texto(res, 'Link inválido.', 400);
        if (!liberado(req)) novidades.registrar('proposta-whatsapp', id, p.cliente || id, '/admin/propostas/#' + id).catch(() => {});
        res.writeHead(302, { location: destino, 'cache-control': 'no-store' });
        return res.end();
      }
      if (!liberado(req)) novidades.abriu(req, 'proposta', id, p.cliente || id, '/admin/propostas/#' + id).catch(() => {});
      const html = renderizarProposta(comModelo(p, await dados.lerModelo()))
        /* os botões de WhatsApp passam por /zap para avisar o Samuel (a prévia do painel não muda) */
        .replace(/href="(https:\/\/(?:wa\.me|api\.whatsapp\.com)\/[^"]*)"/g, (_, u) => `href="/propostas/${encodeURIComponent(id)}/zap?u=${encodeURIComponent(u.replace(/&amp;/g, '&'))}"`);
      return enviarCorpo(res, 200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache, must-revalidate', 'x-robots-tag': 'noindex, nofollow' }, html);
    }

    /* Contrato: a página para imprimir em PDF. Só com login: quem
       assina recebe o PDF pelo ZapSign, não este endereço. */
    if (caminho.startsWith('/contratos/')) {
      if (!liberado(req)) {
        res.writeHead(302, { location: '/admin/entrar?voltar=' + encodeURIComponent(caminho + url.search), 'cache-control': 'no-store' });
        return res.end();
      }
      const id = caminho.slice('/contratos/'.length).replace(/\/$/, '');
      const c = await dados.lerContrato(id);
      if (!c?.texto) return texto(res, 'Contrato não encontrado.', 404);
      const p = await dados.lerProposta(id);
      const html = renderizarContrato(c.texto, {
        titulo: 'Contrato ' + (p?.cliente || id),
        cliente: p?.cliente || '',
        data: c.atualizadoEm ? new Date(c.atualizadoEm).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' }) : '',
        imprimir: url.searchParams.get('imprimir') === '1',
      });
      return enviarCorpo(res, 200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow' }, html);
    }

    /* Perguntas: página aberta, pelo link sorteado. O cliente não tem
       login; o endereço é a credencial, como na fatura. */
    if (caminho.startsWith('/perguntas/')) {
      const [link, sub, anexo] = caminho.slice('/perguntas/'.length).replace(/\/$/, '').split('/');
      const f = await dados.formularioPeloLink(link);
      if (!f) return texto(res, 'Formulário não encontrado.', 404);

      /* Arquivos do cliente: logo, manual da marca, fotos. Sobem um
         a um enquanto ele responde, e voltam pelo mesmo link. */
      if (sub === 'arquivos' && req.method === 'POST') {
        let corpo;
        try { corpo = await lerCorpo(req, dados.LIMITE_ANEXO + 65536); }
        catch (e) { return json(res, { erro: 'Arquivo acima do limite de 20 MB.' }, 413); }
        const form = lerMultipart(corpo, req.headers['content-type']);
        const arq = form?.arquivos?.arquivo;
        if (!arq) return json(res, { erro: 'Nenhum arquivo recebido.' }, 400);
        try { return json(res, { ok: true, ...(await dados.gravarAnexo(link, arq.nome, arq.bytes)) }); }
        catch (e) { return json(res, { erro: e.message }, 400); }
      }

      /* Devolve o arquivo. Imagem abre na tela; o resto baixa, para
         nenhum arquivo de fora virar página servida no domínio. */
      if (sub === 'arquivo' && req.method === 'GET') {
        const alvo = dados.caminhoAnexo(link, anexo);
        const st = alvo && await fs.stat(alvo).catch(() => null);
        if (!st?.isFile()) return texto(res, 'Arquivo não encontrado.', 404);
        const ext = path.extname(alvo).toLowerCase();
        const imagem = ['.jpg', '.jpeg', '.png', '.webp', '.avif', '.gif'].includes(ext);
        res.writeHead(200, {
          'content-type': imagem ? MIME[ext] : 'application/octet-stream',
          'content-length': st.size,
          'content-disposition': (imagem ? 'inline' : 'attachment') + '; filename="' + anexo.replace(/"/g, '') + '"',
          'cache-control': 'private, max-age=600',
          'x-content-type-options': 'nosniff',
          'x-robots-tag': 'noindex, nofollow',
        });
        return createReadStream(alvo).pipe(res);
      }

      /* Resposta por áudio: chega o WAV de uma pergunta, volta o texto.
         Nada fica gravado; o texto só vale quando o cliente envia. */
      if (sub === 'audio' && req.method === 'POST') {
        if (!temChaveAudio()) return json(res, { erro: 'A resposta por áudio está desligada.' }, 503);
        const existe = (f.blocos || []).some((b) => (b.perguntas || []).some((p) => p.id === url.searchParams.get('pergunta') && p.tipo === 'longo'));
        if (!existe) return json(res, { erro: 'Pergunta não encontrada.' }, 400);
        let wav;
        try { wav = await lerCorpo(req, LIMITE_AUDIO); }
        catch (e) { return json(res, { erro: 'Áudio longo demais. Grave até 5 minutos por vez.' }, 413); }
        if (wav.length < 44 || wav.toString('ascii', 0, 4) !== 'RIFF') return json(res, { erro: 'Áudio inválido.' }, 400);
        try { return json(res, { texto: await transcrever(wav) }); }
        catch (e) { console.error('[audio]', e.message); return json(res, { erro: 'Não consegui transcrever agora. Tente de novo ou escreva a resposta.' }, 502); }
      }

      if (sub) return texto(res, 'Página não encontrada.', 404);

      if (req.method === 'POST') {
        const d = await lerJson(req, res, 512 * 1024);
        if (!d) return;
        if (!d.respostas || typeof d.respostas !== 'object' || Array.isArray(d.respostas)) {
          return json(res, { erro: 'Respostas inválidas.' }, 400);
        }
        // Só as perguntas do formulário entram, com tamanho limitado:
        // o corpo vem de fora e ninguém guarda o que não perguntou.
        const validas = new Set((f.blocos || []).flatMap((b) => (b.perguntas || []).map((q) => q.id)));
        const limpas = {};
        for (const [k, v] of Object.entries(d.respostas)) {
          if (validas.has(k)) limpas[k] = String(v ?? '').slice(0, 4000);
        }
        try { await dados.salvarEnvio(link, { envio: d.envio, respostas: limpas, concluir: d.concluir === true }); }
        catch (e) { return json(res, { erro: e.message }, 400); }
        if (d.concluir === true) novidades.registrar('formulario-respondido', f.id, f.cliente?.nome || f.titulo || 'Formulário', '/admin/perguntas/#' + f.id).catch(() => {});
        return json(res, { ok: true });
      }

      if (!liberado(req)) novidades.abriu(req, 'formulario', f.id, f.cliente?.nome || f.titulo || 'Formulário', '/admin/perguntas/#' + f.id).catch(() => {});
      const html = renderizarPerguntas(comExemplos(f));
      return enviarCorpo(res, 200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow', 'referrer-policy': 'no-referrer' }, html);
    }

    /* Faturas: página pública pelo link sorteado. ?imprimir=1 abre
       a janela de impressão sozinha (o botão "PDF" do painel). */
    if (caminho.startsWith('/faturas/')) {
      const id = caminho.slice('/faturas/'.length).replace(/\/$/, '');
      const f = await dados.lerFatura(id);
      if (!f) return texto(res, 'Fatura não encontrada.', 404);
      const html = renderizarFatura(f, { imprimir: url.searchParams.get('imprimir') === '1' });
      return enviarCorpo(res, 200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow', 'referrer-policy': 'no-referrer' }, html);
    }

    /* Imagens: o repositório vence, o volume completa. Assim o
       painel nunca sobrescreve o que está versionado no git. */
    if (caminho.startsWith('/img/')) {
      if (!permitido(caminho)) return texto(res, 'Imagem não encontrada.', 404);
      const doRepo = await acharArquivo(caminho);
      if (doRepo) return servirArquivo(res, doRepo, false);

      const doVolume = resolverSeguro(dados.PASTA_IMAGENS, caminho.slice('/img/'.length));
      const st = doVolume && await fs.stat(doVolume).catch(() => null);
      if (st?.isFile()) {
        res.writeHead(200, {
          'content-type': MIME[path.extname(doVolume).toLowerCase()] || 'application/octet-stream',
          'content-length': st.size,
          'cache-control': 'public, max-age=31536000, immutable',
        });
        return createReadStream(doVolume).pipe(res);
      }
      return texto(res, 'Imagem não encontrada.', 404);
    }

    /* Desvio por país. Só funciona atrás da Cloudflare em modo
       proxy, que é quem manda o CF-IPCountry. Sem o cabeçalho,
       nada acontece, e ninguém fica preso na versão errada. */
    if (caminho === '/' && process.env.ROTEAR_POR_PAIS !== '0') {
      const pais = req.headers['cf-ipcountry'];
      if (pais && pais !== 'BR' && pais !== 'XX' && pais !== 'T1') caminho = '/global/';
    }

    const arq = permitido(caminho) ? await acharArquivo(caminho) : null;
    if (!arq) {
      /* Endereço de página que não existe (os antigos do WordPress,
         como /sobre ou /contato) vai para a página inicial. Arquivo
         que falta (imagem, css) e caminho com ponto (.env, .git)
         continuam 404. */
      const ext = path.extname(caminho).toLowerCase();
      const escondido = caminho.split('/').some((t) => t.startsWith('.'));
      if (!escondido && (req.method === 'GET' || req.method === 'HEAD') && (!ext || ext === '.php' || ext === '.html')) {
        res.writeHead(301, { location: '/' });
        return res.end();
      }
      return texto(res, 'Página não encontrada.', 404);
    }
    const pagina = path.extname(arq).toLowerCase() === '.html';
    if (pagina && req.method === 'GET' && !liberado(req)) novidades.contarVisita(req).catch(() => {});
    return servirArquivo(res, arq, pagina);

  } catch (e) {
    console.error('erro na requisição:', e);
    if (!res.headersSent) texto(res, 'Erro interno.', 500);
    else res.end();
  }
});

await dados.preparar().catch((e) => console.error('não consegui preparar a pasta de dados:', e.message));
const plantadas = await dados.semear().catch(() => []);
if (plantadas.length) console.log('propostas instaladas:', plantadas.join(', '));

servidor.listen(PORTA, () => {
  relatorios.ligar();
  cambio.iniciar();   // alerta do dólar e do euro no celular (servidor/cambio.js)
  // lembretes.iniciar();   // desligado em 17/12/2026 a pedido do Samuel (lista das 8h e das 14h no celular)
  console.log(`site em http://localhost:${PORTA}`);
  console.log(`arquivos:  ${SITE}`);
  console.log(`dados:     ${dados.RAIZ_DADOS}`);
  if (!temSenhaConfigurada()) {
    console.warn('ATENÇÃO: SENHA_PAINEL não definida: /admin e /api estão trancados para todos.');
  }
});
