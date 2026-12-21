/* ============================================================
   Blog no painel do cliente: lista dos posts e o editor.
   O cliente manda título, subtítulo, tema, texto e fotos; o robô
   do site monta a página no visual do blog e põe no ar.
   ============================================================ */

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dia = (iso) => new Date(iso).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' });
const tempo = () => (dados.imediato ? 'em cerca de um minuto' : 'em até 6 horas');
// O que falta para poder publicar (mesma regra do servidor).
const falta = (titulo, texto, nFotos) => [
  !titulo.trim() && 'o título',
  texto.trim().length < dados.minimoTexto && `mais ${dados.minimoTexto - texto.trim().length} letras no texto`,
  !nFotos && 'pelo menos uma foto',
].filter(Boolean);
const foto = (nome) => '/b/' + encodeURIComponent(siteAtual) + '/img/' + encodeURIComponent(nome);

let dados = null, siteAtual = '', recarregar = () => {}, somenteLeitura = false;

function itemHtml(p) {
  const noAr = p.publicado;
  return `<li class="cl-post">
    ${p.fotos[0] ? `<img class="cl-post__capa" src="${foto(p.fotos[0])}" alt="" loading="lazy">` : '<span class="cl-post__capa"></span>'}
    <div class="cl-post__txt">
      <p class="cl-post__tit">${esc(p.titulo)}</p>
      <p class="cl-post__meta"><span class="cl-post__estado${noAr ? ' cl-post__estado--ar' : ''}">${noAr ? 'No ar' : 'Rascunho'}</span>${esc(p.tema)} · ${dia(p.publicadoEm || p.criadoEm)}</p>
    </div>
    <div class="cl-post__acoes">
      ${noAr && p.slug ? `<a class="cl-btn cl-btn--leve" href="${esc(dados.url)}/blog/${esc(p.slug)}/" target="_blank" rel="noopener">Ver no site</a>` : ''}
      ${somenteLeitura ? '' : `<button class="cl-btn cl-btn--leve" type="button" data-editar="${esc(p.id)}">Editar</button>
      ${noAr ? `<button class="cl-btn cl-btn--leve" type="button" data-acao="tirar" data-id="${esc(p.id)}">Tirar do ar</button>`
        : `<button class="cl-btn cl-btn--leve" type="button" data-acao="publicar" data-id="${esc(p.id)}">Publicar</button>`}
      <button class="cl-btn cl-btn--leve cl-btn--perigo" type="button" data-acao="apagar" data-id="${esc(p.id)}">Apagar</button>`}
    </div>
  </li>`;
}

export function blogHtml(blog, site, leitura) {
  dados = blog; siteAtual = site || ''; somenteLeitura = leitura;
  return `<section class="cl-bloco" id="blog">
    <div class="cl-bloco__cab"><h2 class="cl-h2">Blog ${blog.posts.length ? `<span>(${blog.posts.length})</span>` : ''}</h2>${leitura ? '' : '<button class="cl-btn cl-btn--cheio" type="button" data-novo-post>Novo post</button>'}</div>
    <div id="blog-editor" hidden></div>
    <ul class="cl-posts">${blog.posts.length ? blog.posts.map(itemHtml).join('') : '<li class="cl-vazio">Nenhum post ainda. Toque em <b>Novo post</b>: você escreve, coloca as fotos e publica. O post entra no blog do site ${tempo()}.</li>'}</ul>
  </section>`;
}

/* ---------- editor ---------- */
let fotosMantidas = [], fotosNovas = [], editando = null;

function editorHtml(p) {
  return `<form class="cl-blog-form" novalidate>
    <h3 class="cl-blog-form__tit">${p ? 'Editar post' : 'Novo post'}</h3>
    <p class="cl-dica">Escreva em inglês, como o resto do site. O texto vai para o ar do jeito que você escrever.</p>
    <label class="cl-campo">Título<input name="titulo" maxlength="140" required value="${esc(p?.titulo)}" placeholder="Ex.: Our new kitchen project in Mount Pleasant"></label>
    <label class="cl-campo">Subtítulo<input name="subtitulo" maxlength="300" value="${esc(p?.subtitulo)}" placeholder="Uma frase que resume o post. Aparece embaixo do título e no Google."></label>
    <label class="cl-campo">Tema<select name="tema">${dados.temas.map((t) => `<option${t === p?.tema ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>
    <label class="cl-campo">Texto<textarea name="texto" rows="12" maxlength="40000" placeholder="Deixe uma linha em branco entre os parágrafos.">${esc(p?.texto)}</textarea>
      <small class="cl-blog-form__ajuda">Linha em branco separa parágrafos. Linha começando com <b>##</b> vira um subtítulo; com <b>-</b> vira item de lista.</small></label>
    <div class="cl-campo">Fotos <small class="cl-blog-form__ajuda">A primeira é a capa. As outras entram ao longo do texto. JPG, PNG ou WEBP, até 12 fotos.</small>
      <ul class="cl-fotos" id="blog-fotos"></ul>
      <label class="cl-btn cl-btn--leve cl-fotos__add">Adicionar fotos<input type="file" accept="image/jpeg,image/png,image/webp" multiple hidden></label>
    </div>
    <p class="cl-blog-form__falta" aria-live="polite"></p>
    <p class="cl-erro" role="alert"></p>
    <div class="cl-blog-form__acoes">
      <button class="cl-btn cl-btn--cheio" type="submit" data-publicar="1">${p?.publicado ? 'Atualizar no site' : 'Publicar'}</button>
      ${p?.publicado ? '<button class="cl-btn" type="submit" data-publicar="0">Salvar e tirar do ar</button>' : '<button class="cl-btn" type="submit" data-publicar="0">Salvar rascunho</button>'}
      <button class="cl-btn cl-btn--leve" type="button" data-cancelar>Cancelar</button>
    </div>
  </form>`;
}

// Mostra o que falta e só libera Publicar quando está tudo certo.
function conferir() {
  const f = document.querySelector('.cl-blog-form');
  if (!f) return;
  const lista = falta(f.titulo.value, f.texto.value, fotosMantidas.length + fotosNovas.length);
  const aviso = f.querySelector('.cl-blog-form__falta');
  aviso.innerHTML = lista.length
    ? `Para publicar, falta: <b>${lista.map(esc).join('</b>, <b>')}</b>. Enquanto isso, dá para salvar como rascunho.`
    : `Tudo certo. Pode publicar: o post entra no site ${tempo()}.`;
  aviso.classList.toggle('cl-blog-form__falta--ok', !lista.length);
  f.querySelector('[data-publicar="1"]').disabled = lista.length > 0;
}

function desenharFotos() {
  const ul = document.querySelector('#blog-fotos');
  const todas = [...fotosMantidas.map((n) => ({ src: foto(n), tipo: 'm', ref: n })), ...fotosNovas.map((f, i) => ({ src: f.url, tipo: 'n', ref: i }))];
  ul.innerHTML = todas.map((f, i) => `<li class="cl-foto">
    <img src="${esc(f.src)}" alt="">${i === 0 ? '<span class="cl-foto__capa">Capa</span>' : ''}
    <div class="cl-foto__acoes">${i ? `<button type="button" data-capa="${i}" title="Usar como capa">Capa</button>` : ''}<button type="button" data-tirar="${i}" title="Tirar esta foto" aria-label="Tirar esta foto">✕</button></div>
  </li>`).join('');
  conferir();
}

// Mover para a capa e tirar trabalham na lista combinada (mantidas + novas).
function combinada() { return [...fotosMantidas.map((n) => ({ m: n })), ...fotosNovas.map((f) => ({ n: f }))]; }
function separar(lista) { fotosMantidas = lista.filter((x) => x.m).map((x) => x.m); fotosNovas = lista.filter((x) => x.n).map((x) => x.n); }

function abrirEditor(p) {
  editando = p || null;
  fotosMantidas = [...(p?.fotos || [])]; fotosNovas = [];
  const box = document.querySelector('#blog-editor');
  box.innerHTML = editorHtml(p); box.hidden = false;
  document.querySelector('#blog .cl-posts').hidden = true;
  document.querySelector('[data-novo-post]').hidden = true;
  desenharFotos();
  box.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function fecharEditor() {
  fotosNovas.forEach((f) => URL.revokeObjectURL(f.url));
  document.querySelector('#blog-editor').hidden = true;
  document.querySelector('#blog .cl-posts').hidden = false;
  document.querySelector('[data-novo-post]').hidden = false;
}

async function enviar(form, publicar) {
  const erro = form.querySelector('.cl-erro'), botoes = form.querySelectorAll('button');
  erro.textContent = '';
  const fd = new FormData();
  fd.append('dados', JSON.stringify({
    id: editando?.id, titulo: form.titulo.value, subtitulo: form.subtitulo.value, tema: form.tema.value,
    texto: form.texto.value, manter: fotosMantidas, publicar,
  }));
  fotosNovas.forEach((f) => fd.append('foto', f.arquivo, f.arquivo.name));
  botoes.forEach((b) => { b.disabled = true; });
  try {
    const r = await fetch('/cliente/api/blog' + location.search, { method: 'POST', body: fd });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.erro || 'Não consegui salvar agora. Espere alguns segundos e tente de novo: o que você escreveu continua aqui.');
    fecharEditor();
    recarregar(publicar ? `Post publicado. Ele aparece no blog do site ${tempo()}.` : (editando?.publicado ? `Post tirado do ar. Ele sai do site ${tempo()}.` : 'Rascunho salvo.'));
  } catch (e) { erro.textContent = e.message; }
  finally { botoes.forEach((b) => { b.disabled = false; }); conferir(); }
}

const PERGUNTA = {
  tirar: 'Tirar este post do site? Ele volta para rascunho e você pode publicar de novo quando quiser.',
  apagar: 'Apagar este post? Ele sai do site e some desta lista.',
};
const FEITO = { publicar: () => `Post publicado. Ele aparece no blog do site ${tempo()}.`, tirar: () => `Post tirado do ar. Ele sai do site ${tempo()}.`, apagar: () => `Post apagado. Ele sai do site ${tempo()}.` };

async function acao(botao) {
  const { acao: qual, id } = botao.dataset;
  if (PERGUNTA[qual] && !confirm(PERGUNTA[qual])) return;
  botao.disabled = true;
  try {
    const r = await fetch(`/cliente/api/blog/${encodeURIComponent(id)}/${qual}` + location.search, { method: 'POST' });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.erro || 'Não consegui agora. Recarregue a página e tente de novo.');
    recarregar(FEITO[qual]());
  } catch (e) { alert(e.message); botao.disabled = false; }
}

/* Liga os cliques da seção. `aoSalvar(mensagem)` recarrega o painel. */
export function ligarBlog(raiz, aoSalvar) {
  recarregar = aoSalvar;
  raiz.addEventListener('click', (e) => {
    if (!document.querySelector('#blog')?.contains(e.target)) return;
    if (e.target.closest('[data-novo-post]')) return abrirEditor(null);
    const ed = e.target.closest('[data-editar]');
    if (ed) return abrirEditor(dados.posts.find((p) => p.id === ed.dataset.editar));
    if (e.target.closest('[data-cancelar]')) return fecharEditor();
    const ac = e.target.closest('[data-acao]');
    if (ac) return acao(ac);
    const tirar = e.target.closest('[data-tirar]'), capa = e.target.closest('[data-capa]');
    if (tirar || capa) {
      const lista = combinada(), i = Number((tirar || capa).dataset[tirar ? 'tirar' : 'capa']);
      const [item] = lista.splice(i, 1);
      if (capa) {
        // Foto nova não pode passar na frente das já guardadas (o servidor guarda as novas depois).
        if (item.n && lista.some((x) => x.m)) { lista.splice(i, 0, item); document.querySelector('#blog-editor .cl-erro').textContent = 'Para usar uma foto nova como capa, tire primeiro a capa atual (✕).'; return; }
        lista.unshift(item);
      } else if (item.n) URL.revokeObjectURL(item.n.url);
      separar(lista); desenharFotos();
    }
  });
  raiz.addEventListener('change', (e) => {
    if (!e.target.matches('#blog-editor input[type=file]')) return;
    const vagas = 12 - fotosMantidas.length - fotosNovas.length;
    [...e.target.files].slice(0, Math.max(0, vagas)).forEach((arquivo) => fotosNovas.push({ arquivo, url: URL.createObjectURL(arquivo) }));
    e.target.value = '';
    desenharFotos();
  });
  raiz.addEventListener('input', (e) => { if (e.target.closest('.cl-blog-form')) conferir(); });
  raiz.addEventListener('submit', (e) => {
    if (!e.target.matches('.cl-blog-form')) return;
    e.preventDefault();
    enviar(e.target, e.submitter?.dataset.publicar === '1');
  });
}
