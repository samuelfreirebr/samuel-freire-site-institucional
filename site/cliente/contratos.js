/* ============================================================
   Contratos no painel do cliente: lista, formulário com os dados
   do cliente final (à mão ou lidos da transcrição de um áudio), o
   texto do contrato (qualquer cláusula pode mudar) e os modelos.
   O PDF sai da mesma página de impressão do contrato do Samuel.
   Usa o visual do Blog (mesmas classes) para não criar outro.
   ============================================================ */

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dia = (iso) => new Date(iso).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' });
// O Samuel vendo o painel dela leva o ?site= junto em toda chamada.
const rota = (r) => '/cliente/api/' + r + location.search;

let dados = null, recarregar = () => {};

const pdf = (id) => rota(`contratos/${id}/pdf`);
const modeloDe = (id) => dados.modelos.find((m) => m.id === id) || dados.modelos[0];
const LONGOS = ['SCOPE'];

// Mesmo preenchimento do servidor (servidor/contratos-cliente.js), para o texto ir mudando enquanto ela digita.
function montarTexto(modelo, f) {
  const rotulo = Object.fromEntries(dados.campos);
  return modelo.replace(/\{\{([A-Z_]+)\}\}/g, (m, k) => k === 'EMPRESA' ? dados.empresa
    : (f[k] || '').trim() || (k === 'DATE' ? dados.hoje : rotulo[k] ? `[PREENCHER: ${rotulo[k]}]` : m));
}

function itemHtml(c) {
  const nomeModelo = dados.modelos.find((m) => m.id === c.modelo)?.nome;
  return `<li class="cl-post cl-post--sem-capa">
    <div class="cl-post__txt">
      <p class="cl-post__tit">${esc(c.campos.CLIENT_NAME)}</p>
      <p class="cl-post__meta">${nomeModelo ? esc(nomeModelo) + ' · ' : ''}${esc(c.campos.PROJECT_ADDRESS || 'Sem endereço')} · ${dia(c.atualizadoEm)}</p>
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
      <div class="cl-blog-form__acoes"><button class="cl-btn cl-btn--leve" type="button" data-ct-modelo>Modelos</button><button class="cl-btn cl-btn--cheio" type="button" data-ct-novo>Novo contrato</button></div></div>
    <div id="ct-editor" hidden></div>
    <ul class="cl-posts" id="ct-lista">${d.contratos.length ? d.contratos.map(itemHtml).join('') : '<li class="cl-vazio">Nenhum contrato ainda. Toque em <b>Novo contrato</b>, escolha o modelo e preencha os dados do cliente (ou cole a transcrição do áudio): o contrato sai pronto para salvar em PDF e mandar para assinar.</li>'}</ul>
  </section>`;
}

function formHtml(c) {
  const m = modeloDe(c?.modelo);
  return `<form class="cl-blog-form" data-ct-form novalidate>
    <h3 class="cl-blog-form__tit">${c ? 'Editar contrato' : 'Novo contrato'}</h3>
    <label class="cl-campo">Modelo<select name="modelo">${dados.modelos.map((x) => `<option value="${esc(x.id)}"${x.id === m.id ? ' selected' : ''}>${esc(x.nome)}</option>`).join('')}</select></label>
    <details class="cl-ct-audio"${c ? '' : ' open'}>
      <summary>Preencher com a transcrição de um áudio</summary>
      ${dados.ia ? `<p class="cl-dica">Cole a transcrição do áudio (ou escreva os dados do jeito que falaria) ou carregue o arquivo de texto. Os campos abaixo se preenchem sozinhos; confira antes de salvar.</p>
      <label class="cl-campo">Transcrição<textarea class="cl-ct-curto" name="transcricao" rows="5" maxlength="60000"></textarea></label>
      <div class="cl-blog-form__acoes">
        <label class="cl-btn cl-btn--leve">Carregar arquivo<input type="file" accept=".txt,.md,.srt,.vtt,text/plain" data-ct-arquivo hidden></label>
        <button class="cl-btn cl-btn--cheio" type="button" data-ct-ler>Preencher campos</button>
      </div>
      <p class="cl-dica" data-ct-faltando hidden></p>` : '<p class="cl-dica">A leitura de transcrição está desligada neste painel. Preencha os campos à mão.</p>'}
    </details>
    <p class="cl-dica">Escreva em inglês, como no contrato. O que ficar em branco aparece marcado em laranja no PDF para completar.</p>
    ${dados.campos.map(([k, rotulo]) => `<label class="cl-campo" data-ct-campo="${k}">${esc(rotulo)}${LONGOS.includes(k)
      ? `<textarea class="cl-ct-curto" name="${k}" rows="5" maxlength="20000">${esc(c?.campos[k])}</textarea>`
      : `<input name="${k}" maxlength="2000" value="${esc(c?.campos[k])}"${k === 'DATE' ? ` placeholder="${esc(dados.hoje)}"` : ''}>`}</label>`).join('')}
    <label class="cl-campo">Texto do contrato <span class="cl-blog-form__ajuda">Aqui você muda qualquer cláusula só deste contrato. Ele acompanha os campos até você mexer nele.</span><textarea name="texto" rows="22" maxlength="100000">${esc(c?.texto)}</textarea></label>
    <div class="cl-blog-form__acoes"><button class="cl-btn cl-btn--leve" type="button" data-ct-remontar>Montar o texto de novo com os campos</button></div>
    <p class="cl-erro" role="alert"></p>
    <div class="cl-blog-form__acoes">
      <button class="cl-btn cl-btn--cheio" type="submit">Salvar contrato</button>
      <button class="cl-btn cl-btn--leve" type="button" data-ct-fechar>Cancelar</button>
    </div>
  </form>`;
}

function modeloHtml(id) {
  const m = id === 'novo' ? { id: '', nome: '', texto: '' } : modeloDe(id);
  return `<form class="cl-blog-form" data-ct-modelo-form novalidate>
    <h3 class="cl-blog-form__tit">Modelos de contrato</h3>
    <label class="cl-campo">Qual modelo<select name="qual" data-ct-qual>${dados.modelos.map((x) => `<option value="${esc(x.id)}"${x.id === m.id ? ' selected' : ''}>${esc(x.nome)}</option>`).join('')}<option value="novo"${m.id ? '' : ' selected'}>+ Novo modelo</option></select></label>
    <p class="cl-dica">Cada contrato novo sai do modelo escolhido. Troque os dados do cliente pelas marcas abaixo. Os contratos já salvos não mudam.</p>
    <p class="cl-blog-form__ajuda">${dados.campos.map(([k, r]) => `<b>{{${k}}}</b> ${esc(r)}`).join(' · ')} · <b>{{EMPRESA}}</b> nome da empresa</p>
    <label class="cl-campo">Nome do modelo<input name="nome" maxlength="120" value="${esc(m.nome)}"></label>
    <label class="cl-campo">Texto<textarea name="texto" rows="22" maxlength="100000">${esc(m.texto)}</textarea></label>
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

let editando = null, mexeuNoTexto = false;

// Mostra só os campos que o modelo usa e, se ela não mexeu no texto, remonta.
function atualizar(f, forcar) {
  const m = modeloDe(f.modelo.value);
  f.querySelectorAll('[data-ct-campo]').forEach((l) => { l.hidden = !m.texto.includes(`{{${l.dataset.ctCampo}}}`); });
  if (forcar) mexeuNoTexto = false;
  if (!mexeuNoTexto) f.texto.value = montarTexto(m.texto, Object.fromEntries(dados.campos.map(([k]) => [k, f[k].value])));
}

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

async function lerTranscricao(f, botao) {
  const erro = f.querySelector('.cl-erro'), aviso = f.querySelector('[data-ct-faltando]');
  erro.textContent = ''; aviso.hidden = true;
  botao.disabled = true; botao.textContent = 'Lendo…';
  try {
    const r = await fetch(rota('contratos/transcricao'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ modelo: f.modelo.value, transcricao: f.transcricao.value }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.erro || 'Não consegui ler agora. Tente de novo em alguns segundos.');
    for (const [k, v] of Object.entries(j.campos)) if (v && f[k]) f[k].value = v;
    atualizar(f, true);
    if (j.faltando?.length) { aviso.textContent = 'Não apareceu no áudio: ' + j.faltando.join('; ') + '.'; aviso.hidden = false; }
  } catch (e) { erro.textContent = e.message; }
  finally { botao.disabled = false; botao.textContent = 'Preencher campos'; }
}

/* Liga os cliques da seção. `aoSalvar(mensagem)` recarrega o painel. */
export function ligarContratos(raiz, aoSalvar) {
  recarregar = aoSalvar;
  raiz.addEventListener('click', (e) => {
    if (!document.querySelector('#contratos')?.contains(e.target)) return;
    const f = e.target.closest('form');
    if (e.target.closest('[data-ct-novo]') || e.target.closest('[data-ct-editar]')) {
      const ed = e.target.closest('[data-ct-editar]');
      editando = ed ? dados.contratos.find((c) => c.id === ed.dataset.ctEditar) : null;
      mexeuNoTexto = Boolean(editando);
      abrir(formHtml(editando));
      return atualizar(document.querySelector('[data-ct-form]'));
    }
    if (e.target.closest('[data-ct-modelo]')) return abrir(modeloHtml());
    if (e.target.closest('[data-ct-remontar]')) return atualizar(f, true);
    if (e.target.closest('[data-ct-ler]')) return lerTranscricao(f, e.target.closest('[data-ct-ler]'));
    if (e.target.closest('[data-ct-fechar]')) fechar();
  });
  raiz.addEventListener('input', (e) => {
    const f = e.target.closest('[data-ct-form]');
    if (!f || e.target.name === 'transcricao') return;
    if (e.target.name === 'texto') { mexeuNoTexto = true; return; }
    atualizar(f);
  });
  raiz.addEventListener('change', async (e) => {
    const f = e.target.closest('[data-ct-form]');
    if (f && e.target.name === 'modelo') return atualizar(f, true);
    if (e.target.matches('[data-ct-qual]')) return abrir(modeloHtml(e.target.value));
    if (f && e.target.matches('[data-ct-arquivo]')) {
      const arq = e.target.files[0];
      if (arq) f.transcricao.value = (await arq.text()).slice(0, 60000);
    }
  });
  raiz.addEventListener('submit', (e) => {
    const f = e.target;
    if (f.matches('[data-ct-form]')) {
      e.preventDefault();
      const campos = Object.fromEntries(dados.campos.map(([k]) => [k, f[k].value]));
      return enviar(f, rota('contratos'), 'POST', { id: editando?.id, modelo: f.modelo.value, campos, texto: f.texto.value },
        (j) => j.lacunas ? `Contrato salvo. Faltam ${j.lacunas} pontos marcados para completar.` : 'Contrato salvo. Toque em Salvar PDF para mandar.');
    }
    if (f.matches('[data-ct-modelo-form]')) {
      e.preventDefault();
      const id = f.qual.value === 'novo' ? '' : f.qual.value;
      return enviar(f, rota('contratos/modelo'), 'PUT', { id, nome: f.nome.value, texto: f.texto.value }, () => 'Modelo salvo. Os próximos contratos podem sair dele.');
    }
  });
}
