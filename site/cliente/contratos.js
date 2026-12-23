/* ============================================================
   Contratos no painel do cliente: lista, formulário com os dados
   do cliente final e o modelo do contrato (editável). O PDF sai da
   mesma página de impressão do contrato do Samuel.
   Usa o visual do Blog (mesmas classes) para não criar outro.
   ============================================================ */

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dia = (iso) => new Date(iso).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' });
// O Samuel vendo o painel dela leva o ?site= junto em toda chamada.
const rota = (r) => '/cliente/api/' + r + location.search;

let dados = null, recarregar = () => {};

const pdf = (id) => rota(`contratos/${id}/pdf`);

function itemHtml(c) {
  return `<li class="cl-post cl-post--sem-capa">
    <div class="cl-post__txt">
      <p class="cl-post__tit">${esc(c.campos.CLIENT_NAME)}</p>
      <p class="cl-post__meta">${esc(c.campos.PROJECT_ADDRESS || 'Sem endereço')} · ${dia(c.atualizadoEm)}</p>
    </div>
    <div class="cl-post__acoes">
      <a class="cl-btn cl-btn--leve" href="${esc(pdf(c.id))}" target="_blank" rel="noopener">Ver</a>
      <a class="cl-btn cl-btn--leve" href="${esc(pdf(c.id) + (location.search ? '&' : '?') + 'imprimir=1')}" target="_blank" rel="noopener">Salvar PDF</a>
      <button class="cl-btn cl-btn--leve" type="button" data-ct-editar="${esc(c.id)}">Editar</button>
    </div>
  </li>`;
}

export function contratosHtml(d) {
  dados = d;
  return `<section class="cl-bloco" id="contratos">
    <div class="cl-bloco__cab cl-ct-cab"><h2 class="cl-h2">Contratos ${d.contratos.length ? `<span>(${d.contratos.length})</span>` : ''}</h2>
      <div class="cl-blog-form__acoes"><button class="cl-btn cl-btn--leve" type="button" data-ct-modelo>Modelo</button><button class="cl-btn cl-btn--cheio" type="button" data-ct-novo>Novo contrato</button></div></div>
    <div id="ct-editor" hidden></div>
    <ul class="cl-posts" id="ct-lista">${d.contratos.length ? d.contratos.map(itemHtml).join('') : '<li class="cl-vazio">Nenhum contrato ainda. Toque em <b>Novo contrato</b>, preencha os dados do cliente e salve: o contrato sai pronto para salvar em PDF e mandar para assinar.</li>'}</ul>
  </section>`;
}

function formHtml(c) {
  return `<form class="cl-blog-form" data-ct-form novalidate>
    <h3 class="cl-blog-form__tit">${c ? 'Editar contrato' : 'Novo contrato'}</h3>
    <p class="cl-dica">Escreva em inglês, como no contrato. O que ficar em branco aparece marcado em laranja no PDF para completar.</p>
    ${dados.campos.map(([k, rotulo]) => k === 'SCOPE' || k === 'PAYMENT'
      ? `<label class="cl-campo">${esc(rotulo)}<textarea class="cl-ct-curto" name="${k}" rows="4" maxlength="2000">${esc(c?.campos[k])}</textarea></label>`
      : `<label class="cl-campo">${esc(rotulo)}<input name="${k}" maxlength="2000" value="${esc(c?.campos[k])}"></label>`).join('')}
    <p class="cl-erro" role="alert"></p>
    <div class="cl-blog-form__acoes">
      <button class="cl-btn cl-btn--cheio" type="submit">Salvar contrato</button>
      <button class="cl-btn cl-btn--leve" type="button" data-ct-fechar>Cancelar</button>
    </div>
  </form>`;
}

function modeloHtml() {
  return `<form class="cl-blog-form" data-ct-modelo-form novalidate>
    <h3 class="cl-blog-form__tit">Modelo do contrato</h3>
    <p class="cl-dica">Cole aqui o seu contrato e troque os dados do cliente pelas marcas abaixo. Cada contrato novo sai deste modelo. Os contratos já salvos só mudam se você editar e salvar de novo.</p>
    <p class="cl-blog-form__ajuda">${dados.campos.map(([k, r]) => `<b>{{${k}}}</b> ${esc(r)}`).join(' · ')} · <b>{{EMPRESA}}</b> nome da empresa · <b>{{DATE}}</b> data de hoje</p>
    <label class="cl-campo">Texto<textarea name="texto" rows="22" maxlength="100000">${esc(dados.modelo)}</textarea></label>
    <p class="cl-erro" role="alert"></p>
    <div class="cl-blog-form__acoes">
      <button class="cl-btn cl-btn--cheio" type="submit">Salvar modelo</button>
      <button class="cl-btn cl-btn--leve" type="button" data-ct-fechar>Cancelar</button>
    </div>
  </form>`;
}

function abrir(html) {
  const box = document.querySelector('#ct-editor');
  box.innerHTML = html; box.hidden = false;
  document.querySelector('#ct-lista').hidden = true;
  box.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function fechar() {
  document.querySelector('#ct-editor').hidden = true;
  document.querySelector('#ct-lista').hidden = false;
}

let editando = null;

async function enviar(form, url, metodo, corpo, aviso) {
  const erro = form.querySelector('.cl-erro'), botoes = form.querySelectorAll('button');
  erro.textContent = '';
  botoes.forEach((b) => { b.disabled = true; });
  try {
    const r = await fetch(url, { method: metodo, headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.erro || 'Não consegui salvar agora. Espere alguns segundos e tente de novo: o que você escreveu continua aqui.');
    fechar();
    recarregar(aviso(j));
  } catch (e) { erro.textContent = e.message; }
  finally { botoes.forEach((b) => { b.disabled = false; }); }
}

/* Liga os cliques da seção. `aoSalvar(mensagem)` recarrega o painel. */
export function ligarContratos(raiz, aoSalvar) {
  recarregar = aoSalvar;
  raiz.addEventListener('click', (e) => {
    if (!document.querySelector('#contratos')?.contains(e.target)) return;
    if (e.target.closest('[data-ct-novo]')) { editando = null; return abrir(formHtml(null)); }
    if (e.target.closest('[data-ct-modelo]')) return abrir(modeloHtml());
    const ed = e.target.closest('[data-ct-editar]');
    if (ed) { editando = dados.contratos.find((c) => c.id === ed.dataset.ctEditar); return abrir(formHtml(editando)); }
    if (e.target.closest('[data-ct-fechar]')) fechar();
  });
  raiz.addEventListener('submit', (e) => {
    const f = e.target;
    if (f.matches('[data-ct-form]')) {
      e.preventDefault();
      const campos = Object.fromEntries(dados.campos.map(([k]) => [k, f[k].value]));
      return enviar(f, rota('contratos'), 'POST', { id: editando?.id, campos },
        (j) => j.lacunas ? `Contrato salvo. Faltam ${j.lacunas} pontos marcados para completar.` : 'Contrato salvo. Toque em Salvar PDF para mandar.');
    }
    if (f.matches('[data-ct-modelo-form]')) {
      e.preventDefault();
      return enviar(f, rota('contratos/modelo'), 'PUT', { texto: f.texto.value }, () => 'Modelo salvo. Os próximos contratos saem dele.');
    }
  });
}
