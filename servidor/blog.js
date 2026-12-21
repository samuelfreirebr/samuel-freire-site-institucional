/* ============================================================
   Blog dos sites dos clientes: o cliente escreve no /cliente
   (título, subtítulo, tema, texto e fotos) e publica.

   Os posts ficam em /dados/blog/<site>/posts.json e as fotos em
   /dados/blog/<site>/img/. O site do cliente não roda aqui: o robô
   do GitHub dele lê os publicados em /b/<site>/posts.json (aberto,
   porque o post publicado já é público), monta as páginas no visual
   do site e sobe para a hospedagem. Ao publicar, o painel avisa o
   GitHub (precisa da variável GITHUB_TOKEN_BLOG); sem ela, o robô
   pega na próxima rodada de hora em hora.

   Nada é apagado: "Tirar do ar" só volta o post para rascunho.
   ============================================================ */

import { promises as fs } from 'node:fs';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { RAIZ_DADOS } from './dados.js';

// Site do painel (id das métricas) com blog ligado: repositório que monta o site.
const SITES = {
  'south-legacy': { repo: 'samuelfreirebr/south-legacy-site', url: 'https://southlegacyconstructionllc.com', temas: ['Bathrooms', 'Decks & Porches', 'Flooring', 'Kitchens', 'Our Process', 'Roofing'] },
};

const PASTA = path.join(RAIZ_DADOS, 'blog');
const BASE = (process.env.URL_PUBLICA || 'https://links.samuelfreire.com.br').replace(/\/$/, '');
export const LIMITE_FOTO = 15 * 1024 * 1024;   // 15 MB por foto (celular manda grande)
const MAX_FOTOS = 12;
const MIN_TEXTO = 300;   // letras: menos que isso o Google trata como página vazia
const FOTO_OK = /^image\/(jpeg|png|webp)$/;
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

export const temBlog = (site) => Boolean(SITES[site]);
export const temas = (site) => SITES[site]?.temas || [];

const corte = (s, n) => String(s ?? '').trim().slice(0, n);
const arqPosts = (site) => path.join(PASTA, site, 'posts.json');
export const pastaFotos = (site) => path.join(PASTA, site, 'img');
const lerPosts = async (site) => { try { return JSON.parse(await fs.readFile(arqPosts(site), 'utf8')); } catch { return []; } };
async function gravarPosts(site, posts) {
  const arq = arqPosts(site);
  await fs.mkdir(path.dirname(arq), { recursive: true });
  await fs.writeFile(arq + '.tmp', JSON.stringify(posts, null, 1), 'utf8');
  await fs.rename(arq + '.tmp', arq);
}
// Uma gravação por vez: dois salvamentos juntos não perdem post.
let fila = Promise.resolve();
const naFila = (fn) => { const r = fila.then(fn, fn); fila = r.catch(() => {}); return r; };

const paraSlug = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70).replace(/-+$/, '') || 'post';

export async function listar(site) {
  if (!temBlog(site)) return null;
  const posts = (await lerPosts(site)).filter((p) => !p.apagado);
  return { site, temas: temas(site), url: SITES[site].url, minimoTexto: MIN_TEXTO, imediato: Boolean(process.env.GITHUB_TOKEN_BLOG), posts: posts.sort((a, b) => (b.publicadoEm || b.criadoEm).localeCompare(a.publicadoEm || a.criadoEm)) };
}

/* Para o robô do site: os publicados, com o endereço completo das fotos,
   e os endereços dos que saíram do ar (o robô troca a página por um
   aviso que leva ao blog, porque a hospedagem não apaga arquivo). */
export async function publicados(site) {
  const todos = await lerPosts(site);
  return { fora: todos.filter((p) => p.slug && !p.publicado).map((p) => p.slug), posts: todos.filter((p) => p.publicado).map((p) => ({
    slug: p.slug, titulo: p.titulo, subtitulo: p.subtitulo, tema: p.tema, texto: p.texto,
    publicadoEm: p.publicadoEm, atualizadoEm: p.atualizadoEm,
    fotos: p.fotos.map((f) => `${BASE}/b/${site}/img/${f}`),
  })) };
}

// O que ainda falta para o post poder ir ao ar (vazio = pronto).
function falta(p) {
  return [
    !p.titulo && 'o título',
    p.texto.length < MIN_TEXTO && `mais ${MIN_TEXTO - p.texto.length} letras no texto`,
    !p.fotos.length && 'pelo menos uma foto',
  ].filter(Boolean);
}

function irAoAr(p, posts) {
  const f = falta(p);
  if (f.length) throw new Error('Para publicar, falta: ' + f.join(', ') + '.');
  if (!p.slug) {
    const usados = new Set(posts.map((x) => x.slug).filter(Boolean));
    let s = paraSlug(p.titulo), i = 2;
    while (usados.has(s)) s = `${paraSlug(p.titulo)}-${i++}`;
    p.slug = s;   // o endereço não muda mais, nem se o título mudar
  }
  if (!p.publicadoEm) p.publicadoEm = new Date().toISOString();
  p.publicado = true;
}

/* Botões da lista: publicar, tirar do ar (volta a rascunho) e apagar.
   Apagar some do painel e tira do site, mas o post fica guardado no
   arquivo (marcado como apagado), para dar para recuperar se foi engano. */
export function mudar(site, id, acao) {
  return naFila(async () => {
    if (!temBlog(site)) throw new Error('O blog não está ligado neste painel.');
    const posts = await lerPosts(site);
    const p = posts.find((x) => x.id === id && !x.apagado);
    if (!p) throw new Error('Post não encontrado.');
    const estavaNoAr = p.publicado;
    if (acao === 'publicar') irAoAr(p, posts);
    else if (acao === 'tirar') p.publicado = false;
    else if (acao === 'apagar') { p.publicado = false; p.apagado = true; p.apagadoEm = new Date().toISOString(); }
    else throw new Error('Ação inválida.');
    p.atualizadoEm = new Date().toISOString();
    await gravarPosts(site, posts);
    if (estavaNoAr || p.publicado) avisarGithub(site);
    return p;
  });
}

export function caminhoFoto(site, nome) {
  if (!temBlog(site) || !/^[a-z0-9]+-\d+\.(jpg|png|webp)$/.test(nome)) return null;
  return path.join(pastaFotos(site), nome);
}

/* Salva um post novo ou editado. `dado`: { id?, titulo, subtitulo, tema,
   texto, manter: [fotos que continuam, na ordem], publicar: true|false }.
   `fotos`: arquivos novos, entram depois das mantidas. A 1ª foto é a capa. */
export function salvar(site, dado, fotos) {
  return naFila(async () => {
    if (!temBlog(site)) throw new Error('O blog não está ligado neste painel.');
    const posts = await lerPosts(site);
    const antigo = dado.id ? posts.find((p) => p.id === dado.id) : null;
    if (dado.id && !antigo) throw new Error('Post não encontrado.');
    if (antigo?.apagado) throw new Error('Este post foi apagado.');
    const p = antigo || { id: randomBytes(5).toString('hex'), criadoEm: new Date().toISOString(), fotos: [], publicado: false };
    p.titulo = corte(dado.titulo, 140);
    p.subtitulo = corte(dado.subtitulo, 300);
    p.tema = temas(site).includes(dado.tema) ? dado.tema : temas(site)[0];
    p.texto = corte(dado.texto, 40000);
    if (!p.titulo) throw new Error('Escreva o título.');

    const novas = fotos.filter((f) => f.bytes?.length);
    for (const f of novas) {
      if (!FOTO_OK.test(f.tipo || '')) throw new Error(`"${f.nome}" não é foto JPG, PNG ou WEBP.`);
      if (f.bytes.length > LIMITE_FOTO) throw new Error(`"${f.nome}" passa de 15 MB.`);
    }
    const manter = (Array.isArray(dado.manter) ? dado.manter : []).filter((f) => p.fotos.includes(f));
    if (manter.length + novas.length > MAX_FOTOS) throw new Error(`No máximo ${MAX_FOTOS} fotos por post.`);
    await fs.mkdir(pastaFotos(site), { recursive: true });
    const gravadas = [];
    for (const [n, f] of novas.entries()) {
      const nome = `${p.id}${Date.now().toString(36)}-${n}.${EXT[f.tipo]}`;
      await fs.writeFile(path.join(pastaFotos(site), nome), f.bytes);
      gravadas.push(nome);
    }
    p.fotos = [...manter, ...gravadas];   // a foto tirada da lista fica no disco: nada é apagado

    const mudouNoAr = p.publicado || Boolean(dado.publicar);
    if (dado.publicar) irAoAr(p, posts);
    else p.publicado = false;
    p.atualizadoEm = new Date().toISOString();
    if (!antigo) posts.push(p);
    await gravarPosts(site, posts);
    if (mudouNoAr) avisarGithub(site);
    return p;
  });
}

/* Avisa o robô do site para montar de novo. Sem a chave, o robô roda
   sozinho a cada 6 horas e o post entra na próxima rodada. */
async function avisarGithub(site) {
  const chave = process.env.GITHUB_TOKEN_BLOG;
  if (!chave) return;
  try {
    const r = await fetch(`https://api.github.com/repos/${SITES[site].repo}/dispatches`, {
      method: 'POST',
      headers: { authorization: `Bearer ${chave}`, accept: 'application/vnd.github+json', 'content-type': 'application/json', 'user-agent': 'painel-samuel-freire' },
      body: JSON.stringify({ event_type: 'blog' }),
    });
    if (!r.ok) console.error('[blog] GitHub respondeu', r.status);
  } catch (e) { console.error('[blog]', e.message); }
}
