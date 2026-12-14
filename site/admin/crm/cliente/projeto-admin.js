/* Aba Projeto da ficha: cria o projeto a partir de um modelo, edita
   as etapas, libera para o cliente e cria o acesso dele ao /cliente.
   A prévia usa o mesmo desenho do painel do cliente (/cliente/projeto.js).
   Também cuida dos arquivos guardados do cliente (aba Documentos). */

import { ico } from '../../icones.js';
import { MODELOS, distribuir, maisUteis, iso, somar, dataBr, resumoDoProjeto, linhaDoTempo, QUEM, ESCOLHAS, concluir } from '/cliente/projeto.js?v=20261213b';

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const opcoes = (mapa, atual) => Object.entries(mapa).map(([k, v]) => `<option value="${k}"${k === atual ? ' selected' : ''}>${esc(v)}</option>`).join('');
const tamanho = (b) => b > 1048576 ? (b / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';

let ctx, escolhido = '', criando = false, acesso, editando = null;   // editando: id da etapa aberta na janela

/* ctx: { cliente: () => c, salvar(dado), guardar(salvo), avisar(texto, tipo) } */
export function iniciarProjeto(contexto) {
  ctx = contexto;
  document.body.insertAdjacentHTML('beforeend', JANELA);
  ligar();
  ligarJanela();
  buscarAcesso();
}

const projetos = () => ctx.cliente().projetos || [];
const atual = () => projetos().find((p) => p.id === escolhido) || projetos().find((p) => p.etapas?.length) || projetos()[0];

async function salvarProjeto(p) {
  const lista = projetos().map((x) => (x.id === p.id ? p : x));
  await ctx.salvar({ projetos: lista });
}

/* ---------- desenho ---------- */

export function desenharProjeto() {
  const c = ctx.cliente(), p = atual();
  desenharDocs();
  if (!p || criando) { $('#projeto').innerHTML = formNovo(c); return previsaoDoPrazo($('#pa-novo')); }
  escolhido = p.id;
  const hoje = iso(new Date());
  $('#projeto').innerHTML = entregasHtml(c, p) + `
    <article class="crm-card-box pa-previa">
      <div class="crm-box__topo">
        <h3>Linha do tempo</h3>
        <div class="crm-cab__acoes">${p.visivel ? '' : '<span class="fc-estado">Escondido do cliente</span>'}<button class="mini mini--ativo" type="button" data-pa="etapa">Adicionar etapa</button></div>
      </div>
      <p class="fc-dica">Arraste a barra para mudar as datas; puxe as pontas para encompridar ou encurtar; clique para editar. O andamento segue a data sozinho: só mexa no estado quando atrasar, for para aprovação ou ajuste.</p>
      ${resumoDoProjeto(p, { hoje })}
      ${linhaDoTempo(p, { hoje, editavel: true })}
    </article>

    <article class="crm-card-box">
      <div class="crm-box__topo"><h3>Etapas</h3></div>
      <p class="fc-dica">Terminou uma etapa? Escolha o dia e aperte Finalizar. Se terminou antes ou depois do previsto, as próximas etapas e o prazo andam junto.</p>
      <ol class="pa-checar">${checklist(p, hoje)}</ol>
    </article>

    <article class="crm-card-box">
      <div class="crm-box__topo">
        <h3>${projetos().length > 1 ? `<select id="pa-escolher" aria-label="Projeto">${projetos().map((x) => `<option value="${x.id}"${x.id === p.id ? ' selected' : ''}>${esc(x.nome)}</option>`).join('')}</select>` : esc(p.nome)}</h3>
        <div class="crm-cab__acoes">
          <a class="mini" href="/cliente/?crm=${c.id}" target="_blank" rel="noopener">Ver como o cliente</a>
          <button class="mini" type="button" data-pa="novo">Novo projeto</button>
        </div>
      </div>
      <form class="pa-dados" id="pa-dados">
        <label><span>Nome do projeto</span><input type="text" name="nome" value="${esc(p.nome)}" maxlength="200" required></label>
        <label><span>Início</span><input type="date" name="inicio" value="${p.inicio}"></label>
        <label><span>Entrega da 1ª versão</span><input type="date" name="prazo" value="${p.prazo}"></label>
        <label class="pa-dados__largo"><span>Aviso no topo para o cliente</span><textarea name="aviso" rows="2" maxlength="1000" placeholder="Ex.: o prazo de 40 dias úteis conta a partir do pagamento e dos materiais completos.">${esc(p.aviso)}</textarea></label>
        <label class="crm-check pa-dados__largo"><input type="checkbox" name="visivel"${p.visivel ? ' checked' : ''}> O cliente vê este projeto no painel dele</label>
      </form>
    </article>

    <article class="crm-card-box">
      <div class="crm-box__topo"><h3>Acesso do cliente</h3><span class="fc-dica">${acesso ? `Criado em ${new Date(acesso.criadoEm).toLocaleDateString('pt-BR')}${acesso.ativo ? '' : ' · desligado'}` : 'Ainda sem acesso'}</span></div>
      <form class="pa-acesso" id="pa-acesso">
        <label><span>E-mail</span><input type="text" inputmode="email" name="email" value="${esc(acesso?.email || emailDo(c))}" required></label>
        <label><span>${acesso ? 'Nova senha (vazio mantém)' : 'Senha'}</span><input type="text" name="senha" minlength="6" autocomplete="off" placeholder="Mínimo 6 caracteres"${acesso ? '' : ' required'}></label>
        ${acesso ? `<label class="crm-check"><input type="checkbox" name="ativo"${acesso.ativo ? ' checked' : ''}> Ativo</label>` : ''}
        <button class="mini mini--ativo" type="submit">${acesso ? 'Salvar acesso' : 'Criar acesso'}</button>
      </form>
      <p class="fc-dica">O cliente entra em <b>${location.origin}/cliente/</b>. Ao salvar com senha, uma mensagem com o acesso fica copiada para mandar no WhatsApp.</p>
    </article>

    </article>`;
}

function checklist(p, hoje) {
  return [...p.etapas].filter((e) => e.inicio).sort((a, b) => a.inicio.localeCompare(b.inicio)).map((e) => {
    const feita = e.estado === 'feita';
    const datas = feita ? `Concluída em ${dataBr(e.fim)}` : e.inicio === e.fim ? dataBr(e.inicio) : `${dataBr(e.inicio)} a ${dataBr(e.fim)}`;
    return `<li data-check="${esc(e.id)}"${feita ? ' class="pa-feita"' : ''}>
      <span class="pa-checar__tit"><b>${esc(e.titulo)}</b><small>${datas}</small></span>
      ${feita ? '<button class="mini" type="button" data-reabrir>Reabrir</button>'
        : `<input type="date" value="${hoje}" aria-label="Dia em que terminou" data-dia><button class="mini mini--ativo" type="button" data-finalizar>Finalizar</button>`}
    </li>`;
  }).join('');
}

const emailDo = (c) => (String(c.contato || '').match(/[^\s·,;]+@[^\s·,;]+\.[a-z]{2,}/i) || [''])[0];

function formNovo(c) {
  const hoje = iso(new Date());
  return `<article class="crm-card-box fc-largura">
    <h3>Novo projeto</h3>
    <p class="fc-dica">O modelo cria as etapas e distribui as datas entre o início e a entrega, em dias úteis. Depois é só ajustar.</p>
    <form class="pa-dados" id="pa-novo">
      <label><span>Nome do projeto</span><input type="text" name="nome" value="${esc(c.servico || 'Projeto')}" maxlength="200" required></label>
      <label><span>Modelo</span><select name="modelo">${Object.entries(MODELOS).map(([k, m]) => `<option value="${k}">${esc(m.nome)}</option>`).join('')}<option value="">Em branco</option></select></label>
      <label><span>Início</span><input type="date" name="inicio" value="${hoje}" required></label>
      <label><span>Dias úteis do contrato</span><input type="number" name="uteis" min="1" max="400" value="30"></label>
      <label><span>Entrega da 1ª versão</span><input type="date" name="prazo" required></label>
      <div class="pa-dados__largo crm-cab__acoes">
        <button class="mini mini--ativo" type="submit">Criar projeto</button>
        ${projetos().length ? '<button class="mini" type="button" data-pa="cancelar">Cancelar</button>' : ''}
      </div>
    </form>
  </article>`;
}

/* ---------- janela de edição da etapa ---------- */

const JANELA = `<dialog id="pa-jan" class="pa-jan" aria-labelledby="pa-jan-tit">
  <form method="dialog" id="pa-jan-form">
    <header class="modal__topo"><b id="pa-jan-tit">Etapa</b><button class="mini" type="button" data-fechar>Fechar</button></header>
    <div class="modal__corpo pa-jan__corpo">
      <label><span>Etapa</span><input type="text" name="titulo" maxlength="200" required></label>
      <div class="linha linha--2">
        <label><span>Fase</span><input type="text" name="fase" list="pa-fases" maxlength="60"></label>
        <label><span>Estado</span><select name="estado">${opcoes(ESCOLHAS, 'auto')}</select></label>
      </div>
      <fieldset class="pa-quem"><legend>De quem é</legend>${Object.entries(QUEM).map(([k, v]) => `<label><input type="radio" name="quem" value="${k}"> ${esc(v === 'Sua parte' ? 'Do cliente' : v)}</label>`).join('')}</fieldset>
      <div class="linha linha--2">
        <label><span>Início</span><input type="date" name="inicio" required></label>
        <label><span>Fim</span><input type="date" name="fim"></label>
      </div>
      <label class="crm-check"><input type="checkbox" name="aprova"> Termina com a aprovação do cliente</label>
      <label><span>Nota para o cliente</span><textarea name="nota" rows="3" maxlength="2000" placeholder="O que o cliente precisa saber nesta etapa (opcional)"></textarea></label>
      <datalist id="pa-fases"></datalist>
      <div class="pa-jan__acoes">
        <button class="mini mini--perigo" type="button" data-tirar>Tirar etapa</button>
        <button class="mini mini--ativo" type="submit">Salvar</button>
      </div>
    </div>
  </form>
</dialog>`;

function abrirEtapa(id) {
  const p = atual(), e = p.etapas.find((x) => x.id === id);
  if (!e) return;
  editando = id;
  const f = $('#pa-jan-form').elements;
  for (const k of ['titulo', 'fase', 'inicio', 'fim', 'nota']) f[k].value = e[k] || '';
  f.estado.value = e.estado || 'auto';
  f.quem.value = e.quem;
  f.aprova.checked = Boolean(e.aprova);
  $('#pa-fases').innerHTML = [...new Set(p.etapas.map((x) => x.fase).filter(Boolean))].map((x) => `<option value="${esc(x)}">`).join('');
  $('#pa-jan').showModal();
}

function ligarJanela() {
  const jan = $('#pa-jan');
  jan.querySelector('[data-fechar]').onclick = () => jan.close();
  $('#pa-jan-form').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const f = ev.target.elements, p = structuredClone(atual()), e = p.etapas.find((x) => x.id === editando);
    Object.assign(e, { titulo: f.titulo.value.trim(), fase: f.fase.value.trim(), estado: f.estado.value, quem: f.quem.value, aprova: f.aprova.checked, nota: f.nota.value.trim(), inicio: f.inicio.value, fim: f.fim.value < f.inicio.value ? f.inicio.value : f.fim.value });
    if (e.quem === 'marco') e.fim = e.inicio;
    salvarProjeto(p).then(() => jan.close()).catch(erro);
  });
  jan.querySelector('[data-tirar]').onclick = () => {
    const p = structuredClone(atual()), e = p.etapas.find((x) => x.id === editando);
    if (!confirm(`Tirar a etapa "${e.titulo}"?`)) return;
    p.etapas = p.etapas.filter((x) => x.id !== editando);
    salvarProjeto(p).then(() => jan.close()).catch(erro);
  };
}

/* ---------- arrastar na linha do tempo ----------
   Barra: arrasta inteira (muda início e fim juntos). Pontas: muda só um
   lado. Marco: arrasta o dia. Soltar sem mexer abre a janela. */
function ligarArrastar(raiz) {
  raiz.addEventListener('pointerdown', (ev) => {
    const alvo = ev.target.closest('.pj-grade--editavel .pj-barra, .pj-grade--editavel .pj-marco');
    if (!alvo || ev.button !== 0) return;
    const li = alvo.closest('[data-id]'), trilho = li.parentElement;
    const pxDia = trilho.getBoundingClientRect().width / Number(li.closest('.pj-grade').dataset.dias);
    const lado = ev.target.dataset.lado || 'tudo';
    const e = atual().etapas.find((x) => x.id === li.dataset.id);
    const x0 = ev.clientX, larg0 = alvo.getBoundingClientRect().width, small = li.querySelector('.pj-rotulo small');
    let d = 0, mexeu = false;
    alvo.setPointerCapture(ev.pointerId);
    li.classList.add('pj-arrastando');
    const novas = () => {
      if (lado === 'ini') return { inicio: somar(e.inicio, Math.min(d, Math.max(0, (Date.parse(e.fim) - Date.parse(e.inicio)) / 864e5))), fim: e.fim };
      if (lado === 'fim') return { inicio: e.inicio, fim: somar(e.fim, Math.max(d, -((Date.parse(e.fim) - Date.parse(e.inicio)) / 864e5))) };
      return { inicio: somar(e.inicio, d), fim: somar(e.fim, d) };
    };
    const mover = (m) => {
      d = Math.round((m.clientX - x0) / pxDia);
      if (Math.abs(m.clientX - x0) > 3) mexeu = true;
      const n = novas(), dIni = (Date.parse(n.inicio) - Date.parse(e.inicio)) / 864e5, dFim = (Date.parse(n.fim) - Date.parse(e.fim)) / 864e5;
      alvo.style.translate = `${dIni * pxDia}px -50%`;
      if (alvo.classList.contains('pj-barra')) alvo.style.width = `${larg0 + (dFim - dIni) * pxDia}px`;
      small.textContent = n.inicio === n.fim ? dataBr(n.inicio) : `${dataBr(n.inicio)} a ${dataBr(n.fim)}`;
    };
    const soltar = () => {
      alvo.removeEventListener('pointermove', mover);
      li.classList.remove('pj-arrastando');
      if (!mexeu) return abrirEtapa(e.id);
      if (!d) return desenharProjeto();
      const p = structuredClone(atual());
      Object.assign(p.etapas.find((x) => x.id === e.id), novas());
      salvarProjeto(p).catch(erro);
    };
    alvo.addEventListener('pointermove', mover);
    alvo.addEventListener('pointerup', soltar, { once: true });
    alvo.addEventListener('pointercancel', () => desenharProjeto(), { once: true });
  });
  // O nome da etapa também abre a janela.
  raiz.addEventListener('click', (ev) => {
    const r = ev.target.closest('.pj-grade--editavel .pj-rotulo');
    if (r) abrirEtapa(r.closest('[data-id]').dataset.id);
  });
}

/* ---------- documentos ---------- */

function desenharDocs() {
  const c = ctx.cliente(), docs = c.documentos || [];
  $('#n-arquivos').textContent = docs.length ? `(${docs.length})` : '';
  $('#docs').innerHTML = docs.map((d) => `<li data-doc="${d.id}">
      <a href="/api/crm/${c.id}/documento/${d.id}" target="_blank" rel="noopener"><b>${esc(d.nome)}</b><small>${new Date(d.em).toLocaleDateString('pt-BR')} · ${tamanho(d.tamanho)}</small></a>
      <label class="crm-check"><input type="checkbox" data-visivel${d.visivel ? ' checked' : ''}> Cliente vê</label>
      <button class="fc-ibtn" type="button" data-apagar-doc title="Apagar arquivo" aria-label="Apagar ${esc(d.nome)}">${ico('apagar').outerHTML}</button>
    </li>`).join('') || `<li class="vazio">${ico('caixa').outerHTML}<span>Nenhum arquivo guardado ainda.</span></li>`;
}

/* ---------- ações ---------- */

async function buscarAcesso() {
  const r = await fetch(`/api/crm/${ctx.cliente().id}/acesso`).then((x) => x.json()).catch(() => ({}));
  acesso = r.acesso || null;
  desenharProjeto();
}

const erro = (e) => ctx.avisar(e.message, 'erro');

/* ---------- Entregas para aprovação ----------
   O que o Samuel manda para o cliente aprovar (site em teste, copy,
   arquivo). O cliente responde no /cliente: aprovar ou pedir ajustes. */

const ESTADO_ENTREGA = { pendente: 'Esperando resposta', aprovada: 'Aprovada', ajustes: 'Pediu ajustes' };
const RODADAS = 3;   // cláusula 1.3 do contrato: 3 rodadas de ajuste por entrega
const etapaNome = (p, id) => p.etapas.find((x) => x.id === id)?.titulo || '';
const TIPO_ENTREGA = { link: 'Site ou link', texto: 'Texto (copy)', arquivo: 'Arquivo' };

const arquivoDoc = (c, id) => `/api/crm/${c.id}/documento/${encodeURIComponent(id)}`;
function pontosPedido(c, e, h) {
  return `<ol class="pa-pontos">${(h.itens || []).map((i, k) => `<li>
      <span class="pa-pontos__txt">${i.trecho ? `<q>${esc(i.trecho)}</q> ` : ''}${i.parte ? `<small>${esc(i.parte)}</small> ` : ''}${i.novo ? `<b>Trocar por:</b> ${esc(i.novo)}` : esc(i.texto)}</span>
      ${i.arquivo ? `<a class="mini" href="${arquivoDoc(c, i.arquivo)}" target="_blank" rel="noopener">Arquivo dela</a>` : ''}
      ${i.regiao && (e.tipo === 'link' || e.tipo === 'arquivo') ? `<button class="mini" type="button" data-ver-marca="${esc(e.id)}|${esc(h.em)}|${k}">Onde circulou</button>` : ''}</li>`).join('') || `<li><span class="pa-pontos__txt">${esc(h.comentario)}</span></li>`}</ol>`;
}
function ajustesHtml(c, e) {
  const rodadas = (e.historico || []).filter((h) => h.tipo === 'ajustes');
  if (!rodadas.length) return '';
  const ultima = rodadas.at(-1), antes = rodadas.slice(0, -1);
  const atual = e.estado === 'ajustes';
  return `${atual ? `<div class="pa-pedido"><b>O que ela pediu</b>${pontosPedido(c, e, ultima)}<button class="mini mini--ativo" type="button" data-reenviar="${esc(e.id)}">Reenviar nova versão</button></div>` : ''}
    ${(atual ? antes : rodadas).length ? `<details class="pa-antes"><summary>Rodadas anteriores (${(atual ? antes : rodadas).length})</summary>${(atual ? antes : rodadas).map((h, n) => `<p><b>Rodada ${n + 1}</b> · ${new Date(h.em).toLocaleDateString('pt-BR')}</p>${pontosPedido(c, e, h)}`).join('')}</details>` : ''}`;
}

function verMarca(chave) {
  const [eid, em, k] = chave.split('|');
  const e = atual().entregas.find((x) => x.id === eid), item = e?.historico.find((h) => h.em === em)?.itens[Number(k)];
  if (!item?.regiao) return;
  const r = item.regiao, vw = r.vw || 1000, vh = r.vh || 600;
  const dlg = $('#pa-marca') || document.body.appendChild(Object.assign(document.createElement('dialog'), { id: 'pa-marca' }));
  const disp = Math.min(innerWidth * 0.86, 1100), fator = Math.min(1, disp / vw);
  dlg.innerHTML = `<header class="pa-marca__topo"><b>Onde ela circulou</b><button class="mini" type="button" data-fechar-marca>Fechar</button></header>
    <p class="fc-dica">${item.parte ? 'Ela disse: ' + esc(item.parte) + '. ' : ''}Se ela rolou a página antes de circular, a marca fica mais acima ou abaixo do que aparece aqui.</p>
    <div class="pa-marca__quadro" style="width:${vw * fator}px;${e.tipo === 'arquivo' ? '' : `height:${vh * fator}px`}">
      ${e.tipo === 'arquivo' ? '<div class="cl-doc"></div>' : `<iframe src="${esc(e.url)}" title="Site" style="width:${vw}px;height:${vh}px;transform:scale(${fator})"></iframe>`}
      ${item.traco?.length > 1 ? `<svg viewBox="0 0 1 1" preserveAspectRatio="none" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none"><polyline points="${item.traco.map((q) => q.join(',')).join(' ')}" fill="none" stroke="#E5322D" stroke-width="4" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round"/></svg>` : `<i style="left:${r.x * 100}%;top:${r.y * 100}%;width:${r.w * 100}%;height:${r.h * 100}%"></i>`}
    </div>`;
  dlg.querySelector('[data-fechar-marca]').onclick = () => dlg.close();
  dlg.showModal();
  if (e.tipo === 'arquivo') import('/js/pdf-paginas.js?v=20261214a').then((m) => m.mostrarPdf(dlg.querySelector('.cl-doc'), arquivoDoc(ctx.cliente(), e.docId), !/\.pdf$/i.test(ctx.cliente().documentos?.find((d) => d.id === e.docId)?.nome || '')));
}

const ORDEM_ENTREGA = { rascunho: 0, ajustes: 1, pendente: 2, aprovada: 3 };
const CHIP_ENTREGA = { rascunho: 'Rascunho', ajustes: 'Pediu ajustes', pendente: 'Esperando ela', aprovada: 'Aprovada' };

function entregasHtml(c, p) {
  const docs = c.documentos || [];
  const lista = [...(p.entregas || [])].sort((a, b) => ORDEM_ENTREGA[a.estado] - ORDEM_ENTREGA[b.estado] || b.enviadaEm.localeCompare(a.enviadaEm)).map((e) => `<li data-estado="${e.estado}">
      <div class="pa-aprov__cab"><b>${esc(e.titulo)}</b><span class="pa-chip" data-estado="${e.estado}">${CHIP_ENTREGA[e.estado]}</span><button class="fc-ibtn" type="button" data-apagar-entrega="${esc(e.id)}" title="Tirar da aprovação" aria-label="Tirar ${esc(e.titulo)} da aprovação">${ico('apagar').outerHTML}</button></div>
      <small>${esc(TIPO_ENTREGA[e.tipo])} · versão ${e.versao || 1} · ajustes usados: ${e.ajustesUsados || 0} de ${RODADAS}${e.estado === 'aprovada' && e.etapaId ? ' · etapa finalizada' : ''}${e.assinatura ? ` · assinado por ${esc(e.assinatura.nome || 'desenho')}` : ''}</small>
      ${e.estado === 'rascunho' ? `<div class="pa-rascunho"><span>Só você vê. Ela ainda não recebeu.</span><a class="mini" href="/cliente/?crm=${c.id}&revisar=${esc(e.id)}" target="_blank" rel="noopener">Ver como ela vê</a>${e.tipo === 'texto' ? `<button class="mini" type="button" data-editar-rascunho="${esc(e.id)}">Editar texto</button>` : ''}<button class="mini mini--ativo" type="button" data-publicar-entrega="${esc(e.id)}">Enviar para ela</button></div>` : ''}
      ${e.estado === 'pendente' && e.tipo === 'texto' ? `<div class="pa-rascunho"><span>Ela ainda não respondeu: dá para corrigir o texto.</span><button class="mini" type="button" data-editar-rascunho="${esc(e.id)}">Editar texto</button></div>` : ''}
      ${ajustesHtml(c, e)}</li>`).join('');
  return `<article class="crm-card-box">
    <div class="crm-box__topo"><h3>Aprovações</h3><button class="mini mini--ativo" type="button" data-abrir-envio${envioAberto ? ' hidden' : ''}>${ico('enviar').outerHTML}Enviar para aprovação</button></div>
    <form class="pa-envio" id="pa-entrega"${envioAberto ? '' : ' hidden'}>
      <label class="pa-campo"><span>1. Qual etapa da linha do tempo?</span>
        <select name="etapaId" required><option value="">Escolha a etapa</option>${p.etapas.filter((x) => x.quem !== 'marco').map((x) => `<option value="${esc(x.id)}">${esc(x.titulo)}</option>`).join('')}</select></label>
      <fieldset class="pa-campo pa-tipos"><legend>2. O que você vai enviar?</legend>
        <div class="pa-tipos__op">${Object.entries(TIPO_ENTREGA).map(([k, v]) => `<label><input type="radio" name="tipo" value="${k}"${k === 'link' ? ' checked' : ''}><span>${v}</span></label>`).join('')}</div>
      </fieldset>
      <label class="pa-campo" data-so="link"><span>3. Link do site</span><input type="url" name="url" maxlength="2000" placeholder="https://"></label>
      <div class="pa-campo" data-so="arquivo" hidden><span>3. Arquivo (PDF ou imagem)</span>
        <input type="file" name="arq" accept=".pdf,image/*,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.zip">
        ${docs.length ? `<label class="pa-campo"><span>Ou use um que já está guardado</span><select name="docId"><option value="">Escolher um guardado</option>${docs.map((d) => `<option value="${esc(d.id)}">${esc(d.nome)}</option>`).join('')}</select></label>` : '<input type="hidden" name="docId" value="">'}
      </div>
      <label class="pa-campo" data-so="texto" hidden><span>3. Texto (copy)</span><textarea name="texto" rows="6" maxlength="60000" placeholder="Cole a copy aqui ou arraste o arquivo para cá (PDF, Word ou texto)"></textarea>
        <span class="pa-copia-pdf"><input type="file" name="copiaPdf" accept=".pdf,.docx,.txt,.md,image/*" hidden><button class="mini" type="button" data-copia-pdf>${ico('doc').outerHTML}Escolher arquivo da copy</button><small class="fc-dica" data-copia-estado></small></span></label>
      <input type="hidden" name="titulo" value="">
      <input type="hidden" name="reenviar" value="">
      <input type="hidden" name="editarRascunho" value="">
      <div class="pa-envio__rodape">
        <button class="pa-enviar" type="submit" value="enviar">Enviar para aprovação</button>
        <button class="mini" type="submit" value="rascunho">Salvar como rascunho</button>
        <button class="mini" type="button" data-cancelar-reenvio hidden>Cancelar reenvio</button>
        <button class="mini" type="button" data-fechar-envio>Fechar</button>
        <p class="fc-dica">Ela vê no painel dela e aprova ou pede ajustes (3 rodadas). Aprovar finaliza a etapa.${p.visivel ? '' : ' <b>Este projeto está escondido dela: marque "O cliente vê este projeto" mais abaixo.</b>'}</p>
      </div>
    </form>
    ${lista ? `<ul class="pa-aprovs">${lista}</ul>` : ''}
  </article>`;
}

function mostrarCampo(f) {
  f.querySelectorAll('[data-so]').forEach((x) => { x.hidden = x.dataset.so !== f.tipo.value; });
}
let envioAberto = false;
function abrirEnvio(f, abrir) {
  envioAberto = abrir;
  f.hidden = !abrir;
  f.closest('article').querySelector('[data-abrir-envio]').hidden = abrir;
  if (abrir) f.etapaId.focus();
}
function modoEntrega(f, e) {
  // e: entrega a reenviar (tipo e etapa travados) ou null para uma nova.
  f.reenviar.value = e?.id || '';
  f.titulo.value = e?.titulo || '';
  f.tipo.value = e?.tipo || 'link'; f.querySelector('.pa-tipos').disabled = Boolean(e); f.etapaId.disabled = Boolean(e);
  f.url.value = ''; f.texto.value = e?.tipo === 'texto' ? e.texto : '';
  mostrarCampo(f);
  f.querySelector('.pa-enviar').textContent = e ? `Reenviar versão ${(e.versao || 1) + 1}` : 'Enviar para aprovação';
  f.querySelector('[data-cancelar-reenvio]').hidden = !e;
  f.editarRascunho.value = ''; f.querySelector('[value=rascunho]').hidden = false;
}

function ligarEntregas(raiz) {
  raiz.addEventListener('change', (e) => {
    const f = e.target.form;
    if (f?.id !== 'pa-entrega' || e.target.name !== 'tipo') return;
    mostrarCampo(f);
  });
  raiz.addEventListener('click', async (e) => {
    const f = $('#pa-entrega');
    if (e.target.closest('[data-abrir-envio]')) { modoEntrega(f, null); return abrirEnvio(f, true); }
    if (e.target.closest('[data-fechar-envio]')) { modoEntrega(f, null); return abrirEnvio(f, false); }
    if (e.target.closest('[data-cancelar-reenvio]')) return modoEntrega(f, null);
    const er = e.target.closest('[data-editar-rascunho]');
    if (er) {
      const en = atual().entregas.find((x) => x.id === er.dataset.editarRascunho);
      modoEntrega(f, null);
      f.editarRascunho.value = en.id; f.tipo.value = 'texto'; f.querySelector('.pa-tipos').disabled = true; f.etapaId.disabled = true;
      f.texto.value = en.texto || ''; f.titulo.value = en.titulo;
      mostrarCampo(f); abrirEnvio(f, true);
      f.querySelector('.pa-enviar').textContent = en.estado === 'rascunho' ? 'Salvar texto do rascunho' : 'Salvar texto';
      f.querySelector('[value=rascunho]').hidden = true;
      f.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    const pu = e.target.closest('[data-publicar-entrega]');
    if (pu) {
      const r = await fetch(`/api/crm/${ctx.cliente().id}/entregas/${pu.dataset.publicarEntrega}/publicar`, { method: 'POST' });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) return erro(new Error(j.erro || 'Não deu para enviar.'));
      ctx.guardar(j.cliente); ctx.avisar('Enviada. Ela já vê no painel dela.');
      return;
    }
    const ap = e.target.closest('[data-apagar-entrega]');
    if (ap) {
      const en = atual().entregas.find((x) => x.id === ap.dataset.apagarEntrega);
      if (!confirm(`Tirar "${en?.titulo}" da aprovação? Ela deixa de ver no painel dela.${en?.estado === 'aprovada' ? ' Esta já foi aprovada.' : ''}`)) return;
      const r = await fetch(`/api/crm/${ctx.cliente().id}/entregas/${en.id}`, { method: 'DELETE' });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) return erro(new Error(j.erro || 'Não deu para apagar.'));
      ctx.guardar(j.cliente); ctx.avisar('Entrega retirada da aprovação.');
      return;
    }
    const vm = e.target.closest('[data-ver-marca]');
    if (vm) return verMarca(vm.dataset.verMarca);
    const b = e.target.closest('[data-reenviar]');
    if (!b) return;
    modoEntrega(f, atual().entregas.find((x) => x.id === b.dataset.reenviar));
    abrirEnvio(f, true);
    f.scrollIntoView({ behavior: 'smooth', block: 'center' });
    (f.tipo.value === 'texto' ? f.texto : f.url).focus();
  });
  raiz.addEventListener('click', (e) => { const b = e.target.closest('[data-copia-pdf]'); if (b) b.previousElementSibling.click(); });
  // Copy pronta em arquivo: .txt e .md leem aqui mesmo; PDF, Word e imagem passam pela IA.
  async function trazerCopia(f, arq) {
    const est = f.querySelector('[data-copia-estado]');
    if (!arq) return;
    est.textContent = `Lendo ${arq.name}…`;
    try {
      let texto;
      if (/\.(txt|md)$/i.test(arq.name)) texto = await arq.text();
      else {
        const fd = new FormData(); fd.append('arquivo', arq, arq.name);
        const r = await fetch('/api/crm/copia-pdf', { method: 'POST', body: fd });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.erro || 'Não deu para ler o arquivo.');
        texto = j.texto;
      }
      f.texto.value = texto.trim().slice(0, 60000);
      est.textContent = texto.length > 60000 ? 'O texto passa de 60.000 letras: veio só o começo. Divida em duas aprovações.' : 'Texto trazido. Confira abaixo antes de enviar.';
    } catch (err) { est.textContent = ''; erro(err); }
  }
  raiz.addEventListener('change', async (e) => {
    if (e.target.name !== 'copiaPdf') return;
    await trazerCopia(e.target.form, e.target.files[0]);
    e.target.value = '';
  });
  // Arrastar o arquivo para a caixa da copy (sem isso o navegador abria o arquivo e perdia o formulário).
  raiz.addEventListener('dragover', (e) => { if (e.target.closest('[data-so=texto]')) { e.preventDefault(); e.target.closest('[data-so=texto]').classList.add('pa-solta'); } });
  raiz.addEventListener('dragleave', (e) => e.target.closest('[data-so=texto]')?.classList.remove('pa-solta'));
  raiz.addEventListener('drop', (e) => {
    const z = e.target.closest('[data-so=texto]'); if (!z) return;
    e.preventDefault(); z.classList.remove('pa-solta');
    trazerCopia(z.closest('form'), e.dataTransfer.files[0]);
  });
  raiz.addEventListener('submit', async (e) => {
    if (e.target.id !== 'pa-entrega') return;
    e.preventDefault();
    const f = e.target.elements, c = ctx.cliente(), p = atual(), reenvio = f.reenviar.value;
    if (f.editarRascunho.value) {
      try {
        const r = await fetch(`/api/crm/${c.id}/entregas/${f.editarRascunho.value}/rascunho`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ texto: f.texto.value }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.erro || 'Não deu para salvar.');
        envioAberto = false; ctx.guardar(j.cliente); ctx.avisar('Texto salvo.');
      } catch (err) { erro(err); }
      return;
    }
    const corpo = { projeto: p.id, titulo: f.titulo.value.trim(), tipo: f.tipo.value, etapaId: f.etapaId.value, url: f.url.value.trim(), texto: f.texto.value, docId: f.docId.value, rascunho: e.submitter?.value === 'rascunho' };
    try {
      const arq = f.tipo.value === 'arquivo' && f.arq.files[0];
      if (arq) {
        ctx.avisar(`Guardando ${arq.name}…`);
        const fd = new FormData();
        fd.append('arquivo', arq, arq.name); fd.append('visivel', '1');
        const u = await fetch(`/api/crm/${c.id}/documentos`, { method: 'POST', body: fd });
        const uj = await u.json().catch(() => ({}));
        if (!u.ok) throw new Error(uj.erro || 'Não deu para guardar o arquivo.');
        const antes = new Set((c.documentos || []).map((d) => d.id));
        corpo.docId = (uj.documentos || []).find((d) => !antes.has(d.id))?.id || '';
        ctx.guardar(uj);
      }
      const r = await fetch(`/api/crm/${c.id}/entregas${reenvio ? '/' + reenvio + '/reenviar' : ''}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.erro || 'Não deu para enviar.');
      envioAberto = false;
      ctx.guardar(j.cliente);
      ctx.avisar(p.visivel ? 'Enviada. O cliente já vê no painel dele.' : 'Enviada, mas o projeto está escondido do cliente. Libere para ele ver.');
    } catch (err) { erro(err); }
  });
}

function ligar() {
  const raiz = $('#projeto');
  ligarEntregas(raiz);
  raiz.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-pa]');
    if (!b) return;
    if (b.dataset.pa === 'novo') { criando = true; return desenharProjeto(); }
    if (b.dataset.pa === 'cancelar') { criando = false; return desenharProjeto(); }
    const p = structuredClone(atual());
    if (b.dataset.pa === 'etapa') {
      const ult = p.etapas.filter((x) => x.quem !== 'marco').at(-1), ini = iso(new Date()) > p.inicio ? iso(new Date()) : p.inicio;
      p.etapas.push({ fase: ult?.fase || 'Etapas', titulo: 'Nova etapa', quem: 'nos', inicio: ini, fim: somar(ini, 4), estado: 'auto' });
      await salvarProjeto(p).catch(erro);
      return abrirEtapa(atual().etapas.at(-1).id);
    }
  });
  ligarArrastar(raiz);

  // Finalizar com o dia real (as próximas etapas andam junto) ou reabrir.
  raiz.addEventListener('click', (ev) => {
    const li = ev.target.closest('[data-check]');
    if (!li || !ev.target.matches('[data-finalizar], [data-reabrir]')) return;
    const p = structuredClone(atual()), id = li.dataset.check;
    if (ev.target.matches('[data-reabrir]')) {
      p.etapas.find((x) => x.id === id).estado = 'andamento';
      return salvarProjeto(p).catch(erro);
    }
    const dia = li.querySelector('[data-dia]').value;
    if (!dia) return ctx.avisar('Escolha o dia em que a etapa terminou.', 'erro');
    const d = concluir(p, id, dia), n = Math.abs(d);
    salvarProjeto(p).then(() => ctx.avisar(d ? `Etapa concluída. As próximas etapas e o prazo andaram ${n} dia${n > 1 ? 's' : ''} para ${d < 0 ? 'trás' : 'frente'}.` : 'Etapa concluída.')).catch(erro);
  });

  raiz.addEventListener('change', (e) => {
    if (e.target.id === 'pa-escolher') { escolhido = e.target.value; return desenharProjeto(); }
    if (e.target.form?.id === 'pa-novo') return previsaoDoPrazo(e.target.form);
    const p = structuredClone(atual());
    if (e.target.form?.id === 'pa-dados') {
      const f = e.target.form.elements;
      Object.assign(p, { nome: f.nome.value.trim() || p.nome, inicio: f.inicio.value, prazo: f.prazo.value, aviso: f.aviso.value.trim(), visivel: f.visivel.checked });
      return salvarProjeto(p).then(() => e.target.name === 'visivel' && ctx.avisar(p.visivel ? 'O cliente já vê o projeto.' : 'Projeto escondido do cliente.')).catch(erro);
    }
  });

  raiz.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target.elements;
    if (e.target.id === 'pa-novo') {
      const modelo = MODELOS[f.modelo.value];
      const novo = { nome: f.nome.value.trim(), estado: 'andamento', inicio: f.inicio.value, prazo: f.prazo.value, visivel: false, aviso: '',
        etapas: modelo ? distribuir(modelo.etapas, f.inicio.value, f.prazo.value) : [] };
      try {
        await ctx.salvar({ projetos: [...projetos(), novo] });
        criando = false;
        escolhido = projetos().at(-1)?.id || '';
        desenharProjeto();
        ctx.avisar('Projeto criado. Ajuste as etapas e libere para o cliente.');
      } catch (err) { erro(err); }
    }
    if (e.target.id === 'pa-acesso') {
      const dado = { email: f.email.value.trim(), senha: f.senha.value, ativo: f.ativo ? f.ativo.checked : true };
      const r = await fetch(`/api/crm/${ctx.cliente().id}/acesso`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(dado) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) return ctx.avisar(j.erro || 'Não deu para salvar o acesso.', 'erro');
      acesso = j.acesso;
      desenharProjeto();
      if (dado.senha) {
        const msg = `Seu painel do projeto já está no ar. Lá você acompanha cada etapa, os prazos e faz as aprovações.\n\n${location.origin}/cliente/\nE-mail: ${dado.email}\nSenha: ${dado.senha}`;
        await navigator.clipboard.writeText(msg).catch(() => {});
        ctx.avisar('Acesso salvo. Mensagem com o acesso copiada.');
      } else ctx.avisar('Acesso salvo.');
    }
  });

  // Arquivos: sobem um por vez; cada resposta já traz a ficha atualizada.
  $('#subir-docs').addEventListener('change', async (e) => {
    for (const arq of e.target.files) {
      const fd = new FormData();
      fd.append('arquivo', arq, arq.name);
      ctx.avisar(`Guardando ${arq.name}…`);
      const r = await fetch(`/api/crm/${ctx.cliente().id}/documentos`, { method: 'POST', body: fd });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { ctx.avisar(`${arq.name}: ${j.erro || 'não deu para guardar.'}`, 'erro'); continue; }
      ctx.guardar(j);
    }
    e.target.value = '';
    ctx.avisar('Arquivos guardados.');
  });
  $('#docs').addEventListener('change', (e) => {
    const li = e.target.closest('[data-doc]');
    if (!li || !e.target.matches('[data-visivel]')) return;
    const documentos = ctx.cliente().documentos.map((d) => (d.id === li.dataset.doc ? { ...d, visivel: e.target.checked } : d));
    ctx.salvar({ documentos }).catch(erro);
  });
  $('#docs').addEventListener('click', async (e) => {
    const li = e.target.closest('[data-doc]');
    if (!li || !e.target.matches('[data-apagar-doc]')) return;
    const d = ctx.cliente().documentos.find((x) => x.id === li.dataset.doc);
    if (!confirm(`Apagar "${d.nome}" de vez? O arquivo sai do servidor.`)) return;
    const r = await fetch(`/api/crm/${ctx.cliente().id}/documento/${d.id}`, { method: 'DELETE' });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return ctx.avisar(j.erro || 'Não deu para apagar.', 'erro');
    ctx.guardar(j);
  });
}

/* Dias úteis do contrato -> data de entrega (o dia do início conta). */
function previsaoDoPrazo(form) {
  const f = form.elements;
  if (f.inicio.value && Number(f.uteis.value) > 0) f.prazo.value = maisUteis(f.inicio.value, Number(f.uteis.value) - 1);
}
