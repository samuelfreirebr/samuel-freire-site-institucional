/* ============================================================
   Painel do cliente: entra com e-mail e senha (criados pelo
   Samuel no /admin/metricas) e vê os leads e os números do site.
   Tudo em português (pedido do Matheus, 24/11/2026).
   Com ?site=<id> ou ?crm=<id>, o Samuel logado vê o painel daquele
   cliente. Acesso ligado ao CRM mostra o projeto e os documentos;
   ligado a um site, os números e os pedidos.
   ============================================================ */

import { relatorio } from './relatorio.js?v=20261124b';
import { resumoDoProjeto, linhaDoTempo, listaDeEtapas } from './projeto.js?v=20261203a';
import { iniciarTour, abrirTour } from './tour.js?v=20261202c';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/* Ícones de traço fino, 16px, na cor do texto (mesmo desenho do painel do Samuel). */
const DESENHOS = {"projeto": "M2.5 4h4 M2.5 8h7 M2.5 12h11", "linha": "M2.5 4h5 M5 8h7 M8 12h5.5", "numeros": "M2.5 13.5h11 M4.5 11V8 M8 11V4.5 M11.5 11V6.5", "ajuda": "M8 2a6 6 0 1 0 0 12A6 6 0 0 0 8 2z M6.3 6.2a1.8 1.8 0 1 1 2.3 1.7c-.4.2-.6.5-.6.9v.4 M8 11.2h.01", "doc": "M4 1.5h5.5L12 4v10.5H4z M9.5 1.5V4H12 M6 8h4 M6 10.5h4", "ligar": "M5.5 2.5 3 3c-.3 4.9 5.1 10.3 10 10l.5-2.5-2.8-1.2-1.3 1.3a7 7 0 0 1-3-3l1.3-1.3z", "sms": "M2.5 3.5h11v7.5H7l-3 2.5V11H2.5z", "whatsapp": "M3 13l.8-2.6A5.5 5.5 0 1 1 5.7 12.3z M6.2 5.5c0 2.2 2 4.3 4.3 4.3l.6-1.1-1.3-.6-.6.6c-.9-.4-1.5-1-1.9-1.9l.6-.6-.6-1.3z", "email": "M2 3.5h12v9H2z M2.5 4l5.5 4.5L13.5 4", "pedidos": "M2 9.5 4 3h8l2 6.5V13H2z M2 9.5h3.5l1 1.5h3l1-1.5H14"};
const ico = (n) => `<svg class="cl-ico" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${DESENHOS[n]}"/></svg>`;
let dias = 30;              // ou 'max': todo o histórico
const busca = new URLSearchParams(location.search);
const verSite = busca.get('site'), verCrm = busca.get('crm');
const comoSamuel = verSite || verCrm;
const daUrl = () => (verSite ? '&site=' + encodeURIComponent(verSite) : '') + (verCrm ? '&crm=' + encodeURIComponent(verCrm) : '');

async function api(rota, opcoes) {
  const r = await fetch('/cliente/api/' + rota, opcoes);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.erro || 'Algo deu errado.'); e.status = r.status; throw e; }
  return j;
}

function mostrar(qual) {
  $('#entrar').hidden = qual !== 'entrar';
  $('#painel').hidden = qual !== 'painel';
}

/* Telefone dos EUA com 10 dígitos ganha o 1 na frente para o WhatsApp. */
const digitos = (t) => String(t || '').replace(/\D/g, '');
const zap = (t) => { const d = digitos(t); return d.length === 10 ? '1' + d : d; };
const telefone = (t) => { const d = digitos(t).replace(/^1(?=\d{10}$)/, ''); return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : t; };

function quando(iso) {
  const d = new Date(iso);
  return d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' }) + ' · ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

function leadHtml(l) {
  const novo = Date.now() - Date.parse(l.em) < 864e5;
  const tel = digitos(l.telefone);
  const botoes = [
    tel && `<a class="cl-btn cl-btn--cheio" href="tel:+${zap(l.telefone)}">${ico('ligar')}Ligar</a>`,
    tel && `<a class="cl-btn" href="sms:+${zap(l.telefone)}">${ico('sms')}SMS</a>`,
    tel && `<a class="cl-btn" href="https://wa.me/${zap(l.telefone)}" target="_blank" rel="noopener">${ico('whatsapp')}WhatsApp</a>`,
    l.email && `<a class="cl-btn" href="mailto:${esc(l.email)}">${ico('email')}E-mail</a>`,
  ].filter(Boolean).join('');
  return `<li class="cl-lead">
    <div class="cl-lead__topo">
      <p class="cl-lead__nome">${verSite ? `<input type="checkbox" class="cl-marcar" value="${esc(l.id)}" aria-label="Selecionar ${esc(l.nome)}">` : ''}${esc(l.nome)}${novo ? ' <span class="cl-novo">Novo</span>' : ''}</p>
      <time class="cl-lead__quando" datetime="${esc(l.em)}">${quando(l.em)}</time>
    </div>
    <dl class="cl-lead__dados">
      ${l.telefone ? `<div><dt>Telefone</dt><dd>${esc(telefone(l.telefone))}</dd></div>` : ''}
      ${l.email ? `<div><dt>E-mail</dt><dd>${esc(l.email)}</dd></div>` : ''}
      ${l.cep ? `<div><dt>CEP</dt><dd>${esc(l.cep)}</dd></div>` : ''}
      ${l.servicos?.length ? `<div><dt>Serviço</dt><dd>${l.servicos.map((s) => `<span class="cl-chip">${esc(s)}</span>`).join(' ')}</dd></div>` : ''}
      ${l.mensagem ? `<div class="cl-lead__msg"><dt>Mensagem</dt><dd>${esc(l.mensagem)}</dd></div>` : ''}
    </dl>
    <div class="cl-lead__acoes">${botoes}</div>
  </li>`;
}

const tamanho = (b) => b > 1048576 ? (b / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';

/* Projeto: dois cartões no topo (onde está e andamento) e a linha do
   tempo num cartão grande, como o dashboard da referência. */
const cab = (icone, titulo, extra = '') => `<header class="cl-cab"><span class="cl-cab__ico">${ico(icone)}</span><h2>${titulo}</h2>${extra}</header>`;
/* Entregas para aprovar: o que o Samuel mandou (site em teste, texto,
   arquivo). Pendente tem a decisão (aprovar finaliza a etapa) e as
   rodadas de ajuste que restam; aprovada mostra a etapa finalizada. */
const diaBr = (iso) => new Date(iso).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' });
const MAIS = '<svg class="cl-ico" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M8 3v10M3 8h10"/></svg>';
const MIC = '<svg class="cl-ico" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="1.8" width="4" height="7.4" rx="2"/><path d="M3.5 7.5a4.5 4.5 0 0 0 9 0M8 12v2.2"/></svg>';
const CLIPE = '<svg class="cl-ico" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 7.5 8 12.5a3 3 0 0 1-4.2-4.2l5-5a2 2 0 0 1 2.8 2.8l-5 5a1 1 0 0 1-1.4-1.4L9.6 5"/></svg>';
const CHECK = '<svg class="cl-check" viewBox="0 0 52 52" aria-hidden="true"><circle class="cl-check__anel" cx="26" cy="26" r="23"/><path class="cl-check__tick" d="M15 27l8 8 15-17"/></svg>';
const ROTULO = { pendente: 'Esperando sua aprovação', aprovada: 'Etapa finalizada', ajustes: 'Ajustes em andamento' };

function corpoDaEntrega(e) {
  if (e.tipo === 'texto') return `<div class="cl-ent__papel">${esc(e.texto)}</div>`;
  if (e.tipo === 'arquivo') return `<a class="cl-ent__arquivo" href="/cliente/api/documento/${encodeURIComponent(e.docId)}${verCrm ? '?crm=' + encodeURIComponent(verCrm) : ''}" target="_blank" rel="noopener">${ico('doc')}<span><b>${esc(e.docNome || 'Arquivo')}</b><small>Toque para abrir e conferir</small></span><em>Abrir</em></a>`;
  return `<div class="cl-ent__tela"><div class="cl-marca" hidden><p class="cl-marca__dica">Circule o que quer mudar <button type="button" data-marca-cancelar>Cancelar</button></p><svg class="cl-marca__svg"></svg></div><iframe src="${esc(e.url)}" title="${esc(e.titulo)}" loading="lazy" sandbox="allow-scripts allow-same-origin allow-forms allow-popups"></iframe></div>
    <p class="cl-ent__apoio"><a class="cl-btn" href="${esc(e.url)}" target="_blank" rel="noopener">Abrir em outra aba</a><span>Se a prévia não carregar aqui, abra em outra aba.</span></p>`;
}

const rodadasHtml = (e) => {
  const rest = e.rodadas - e.ajustesUsados;
  return `<div class="cl-rod${rest ? '' : ' cl-rod--zerou'}">
    <div class="cl-rod__topo"><span>Rodadas de ajuste</span><b>${rest} de ${e.rodadas} disponíveis</b></div>
    <ol class="cl-rod__bolas" aria-hidden="true">${Array.from({ length: e.rodadas }, (_, n) => `<li class="${n < e.ajustesUsados ? 'usada' : 'livre'}">${n + 1}<small>${n < e.ajustesUsados ? 'usada' : 'livre'}</small></li>`).join('')}</ol>
    <p>${rest ? 'Cada pedido de ajuste que você envia usa uma rodada. Dentro de uma rodada, marque quantos pontos precisar. Aprovar não gasta rodada.' : 'As rodadas acabaram. Você ainda pode aprovar, ou falar com o Samuel para combinar novos ajustes.'}</p>
  </div>`;
};

const pontosHtml = (itens) => itens?.length ? `<ol class="cl-ent__pontos">${itens.map((p, n) => `<li><b>Ponto ${n + 1}</b> ${p.trecho ? `<q>${esc(p.trecho)}</q> ` : ''}${p.parte ? `<small>${esc(p.parte)}</small> ` : ''}${esc(p.texto)}${p.temArquivo ? ' <small>com arquivo</small>' : ''}</li>`).join('')}</ol>` : '';
const historicoHtml = (e) => {
  const itens = (e.historico || []).filter((h) => h.tipo !== 'aprovada');
  if (!itens.length) return '';
  let n = 0;
  return `<ol class="cl-ent__hist">${itens.map((h) => h.tipo === 'ajustes'
    ? `<li><b>Ajuste ${++n}</b><small>${diaBr(h.em)} · versão ${h.versao}</small>${h.comentario ? `<span>${esc(h.comentario)}</span>` : ''}${pontosHtml(h.itens)}</li>`
    : `<li class="nova"><b>Nova versão enviada</b><small>${diaBr(h.em)} · versão ${h.versao}</small></li>`).join('')}</ol>`;
};

function decisaoHtml(e) {
  if (e.estado === 'aprovada') return `<div class="cl-ent__ok">${CHECK}<p><b>Etapa finalizada</b><small>Você aprovou em ${diaBr(e.respondidaEm)}${e.etapa ? ` · ${esc(e.etapa)}` : ''}. Está concluída e não volta para ajustes.</small></p></div>`;
  if (e.estado === 'ajustes') return `<div class="cl-ent__decisao"><p class="cl-ent__regra"><b>Aguardando a nova versão.</b> O Samuel recebeu seu pedido e vai refazer. Você será avisada aqui.</p>${rodadasHtml(e)}</div>`;
  if (comoSamuel) return `<div class="cl-ent__decisao"><p class="cl-ent__regra">O cliente vê aqui os botões Aprovar e Pedir ajustes.</p>${rodadasHtml(e)}</div>`;
  const rest = e.rodadas - e.ajustesUsados;
  return `<div class="cl-ent__decisao">
    <p class="cl-ent__regra"><b>${e.etapa ? 'Aprovar finaliza a etapa “' + esc(e.etapa) + '”.' : 'Aprovar conclui esta entrega.'}</b> Depois de aprovada, ela não volta para ajustes.</p>
    ${rodadasHtml(e)}
    <div class="cl-ent__acoes" data-passo="inicio">
      <button type="button" class="cl-btn cl-btn--cheio" data-aprovar>${e.etapa ? 'Aprovar e finalizar a etapa' : 'Aprovar'}</button>
      <button type="button" class="cl-btn" data-ajustes${rest ? '' : ' disabled'}>Pedir ajustes${rest ? ` (restam ${rest})` : ''}</button>
    </div>
    <div class="cl-ent__passo" data-passo="confirmar" hidden>
      <p><b>Confirmar a aprovação?</b> ${e.etapa ? 'A etapa fica finalizada' : 'A entrega fica concluída'} e não volta para ajustes.</p>
      <div class="cl-ent__acoes"><button type="button" class="cl-btn cl-btn--cheio" data-confirmar>Sim, aprovar</button><button type="button" class="cl-btn" data-voltar>Voltar</button></div>
    </div>
    <div class="cl-ent__passo cl-aj" data-passo="ajustes" hidden>
      <p class="cl-aj__ajuda">${{ link: 'Toque em <b>Marcar no site</b>: a tela trava, circule o que quer mudar e conte o ajuste.', texto: 'Selecione um trecho do texto acima para comentar. Para um recado geral, use <b>Comentário geral</b>.', arquivo: 'Use <b>Comentário geral</b> para contar o que precisa mudar. Você pode falar (vira texto) ou anexar um arquivo.' }[e.tipo]}</p>
      <div class="cl-ent__acoes">
        ${e.tipo === 'link' ? `<button type="button" class="cl-btn cl-btn--cheio" data-marcar>${MAIS}Marcar no site</button>` : ''}
        <button type="button" class="cl-btn" data-comentar-geral>${MAIS}Comentário geral</button>
      </div>
      <ol class="cl-aj__lista"></ol>
      <p class="cl-ent__nota">Isto usa a rodada ${e.ajustesUsados + 1} de ${e.rodadas}. Todos os pontos abaixo vão juntos.</p>
      <div class="cl-ent__acoes"><button type="button" class="cl-btn cl-btn--cheio" data-enviar-ajustes disabled>Enviar pedido de ajuste</button><button type="button" class="cl-btn" data-voltar>Voltar</button></div>
    </div>
  </div>`;
}

const entregaHtml = (e) => {
  const corpo = corpoDaEntrega(e);
  return `<article class="cl-cartao cl-entrega" data-entrega="${esc(e.id)}" data-estado="${e.estado}">
  <header class="cl-ent__cab">
    <div><span class="cl-ent__rot">${e.etapa ? 'Etapa · ' + esc(e.etapa) : 'Entrega para aprovar'}${e.versao > 1 ? ' · versão ' + e.versao : ''}</span><h3>${esc(e.titulo)}</h3></div>
    <span class="cl-pilula" data-estado="${e.estado}">${ROTULO[e.estado]}</span>
  </header>
  ${e.estado === 'aprovada' ? `<details class="cl-ent__ver"><summary>Ver o que foi aprovado</summary>${corpo}</details>` : corpo}
  ${decisaoHtml(e)}
  ${historicoHtml(e)}
</article>`;
};
const entregasDe = (p) => [...(p.entregas || [])].sort((a, b) => (a.estado === 'pendente' ? 0 : 1) - (b.estado === 'pendente' ? 0 : 1) || b.enviadaEm.localeCompare(a.enviadaEm));

const projetoHtml = (p, sozinho, i) => `<section class="cl-projeto" id="${i ? 'projeto-' + i : 'projeto'}">
  ${sozinho ? '' : `<h2 class="cl-projeto__nome">${esc(p.nome)}</h2>`}
  ${p.entregas?.length ? `<div class="cl-entregas" id="${i ? 'aprovar-' + i : 'aprovar'}">
    <header class="cl-entregas__intro"><h2>Para aprovar</h2><p>Confira cada entrega. <b>Etapa aprovada é etapa finalizada.</b> Se algo precisar mudar, peça ajustes: você tem ${p.entregas[0].rodadas} rodadas por entrega.</p></header>
    ${entregasDe(p).map(entregaHtml).join('')}</div>` : ''}
  ${resumoDoProjeto(p)}
  <article class="cl-cartao" id="${i ? 'linha-' + i : 'linha'}">
    ${cab('projeto', 'Linha do tempo', `<span class="cl-pilula">${p.prazo ? 'Entrega da 1ª versão: ' + new Date(p.prazo + 'T12:00').toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' }).replace('.', '') : 'Etapas'}</span>`)}
    ${linhaDoTempo(p)}${listaDeEtapas(p)}
  </article>
</section>`;

const documentosHtml = (docs) => `<section class="cl-cartao cl-bloco" id="docs">
  ${cab('doc', `Documentos <span>(${docs.length})</span>`)}
  <ul class="cl-docs">${docs.map((x) => `<li><a href="/cliente/api/documento/${encodeURIComponent(x.id)}${verCrm ? '?crm=' + encodeURIComponent(verCrm) : ''}" target="_blank" rel="noopener">
    ${ico('doc')}<span><b>${esc(x.nome)}</b><small>${new Date(x.em).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' })} · ${tamanho(x.tamanho)}</small></span><em>Abrir</em></a></li>`).join('')}</ul>
</section>`;

/* Mesmo relatório do painel do Samuel (relatorio.js), com os pedidos
   logo depois dos números: é o que o cliente mais quer ver. O projeto,
   quando houver, vem antes de tudo. */
let transcricao = false;   // o servidor só liga o botão Falar se houver chave de transcrição
function render(d) {
  transcricao = Boolean(d.transcricao);
  const projetos = d.cliente?.projetos || [], temProjeto = projetos.length > 0;
  const pendentes = projetos.reduce((n, p) => n + (p.entregas || []).filter((e) => e.estado === 'pendente').length, 0);
  const iAprovar = projetos.findIndex((p) => (p.entregas || []).some((e) => e.estado === 'pendente'));
  const idAprovar = iAprovar > 0 ? 'aprovar-' + iAprovar : 'aprovar';
  // Menu lateral: saudação com o primeiro nome, atalhos para as partes da página e o rodapé com o acesso.
  const quem = d.cliente?.nome || d.site?.nome || '';
  $('#ola-nome').textContent = quem.split(/\s+/)[0] || 'tudo bem';
  $('#eu-nome').textContent = quem;
  $('#eu-ini').textContent = quem.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toUpperCase();
  $('#eu-email').textContent = d.email || (comoSamuel ? 'Visto pelo Samuel' : '');
  $('#trilha').textContent = temProjeto ? 'Projeto' : 'Site';
  const itens = [
    temProjeto && ['#projeto', 'projeto', 'Projeto'],
    pendentes && ['#' + idAprovar, 'doc', `Para aprovar (${pendentes})`],
    temProjeto && ['#linha', 'linha', 'Linha do tempo'],
    d.cliente?.documentos?.length && ['#docs', 'doc', 'Documentos'],
    d.site && ['#numeros', 'numeros', 'Números do site'],
    d.site && ['#pedidos', 'pedidos', 'Pedidos'],
    temProjeto && ['#tour', 'ajuda', 'Como funciona'],
  ].filter(Boolean);
  $('#menu').innerHTML = itens.map(([href, icone, nome], i) => `<a class="cl-item" href="${href}"${i ? '' : ' aria-current="true"'}>${ico(icone)}<span>${nome}</span></a>`).join('');
  $('#topo-tour').hidden = !temProjeto;
  // Um projeto só: o nome dele é o título da página.
  const nome = projetos.length === 1 ? projetos[0].nome : d.site?.nome || d.cliente?.nome || '';
  $('#nome-site').textContent = nome;
  $('#marca').textContent = temProjeto ? 'Seu projeto' : 'Painel do site';
  $('#email').textContent = d.email ? ' · ' + d.email : '';
  document.title = nome + (temProjeto ? ' | Seu projeto' : ' | Painel do site');
  $('.cl-barra').hidden = !d.site;   // período e avisos são do site
  $('#abrir-tour').hidden = !temProjeto;
  if (temProjeto) iniciarTour({ primeiraVez: !comoSamuel });
  const antes = projetos.map((p, i) => projetoHtml(p, projetos.length === 1, i)).join('') + (d.cliente?.documentos?.length ? documentosHtml(d.cliente.documentos) : '');
  if (!d.site) {
    $('#relatorio').innerHTML = antes || '<p class="cl-vazio">Seu projeto aparece aqui assim que for liberado.</p>';
    return;
  }
  // Pedidos do período escolhido, o mais novo primeiro.
  const desde = dias === 'max' ? 0 : Date.now() - dias * 864e5;
  const leads = d.leads.filter((l) => Date.parse(l.em) >= desde);
  const pedidos = `<section class="cl-bloco" id="pedidos">
    <div class="cl-bloco__cab"><h2 class="cl-h2">${ico('pedidos')}Pedidos ${leads.length ? `<span>(${leads.length})</span>` : ''}</h2>${verSite && leads.length ? '<button type="button" class="cl-btn cl-btn--leve" id="apagar-leads" hidden>Apagar</button>' : ''}</div>
    <ul class="cl-leads">${leads.length
      ? leads.map(leadHtml).join('')
      : `<li class="cl-vazio">${dias === 'max' ? 'Nenhum pedido ainda.' : `Nenhum pedido nos últimos ${dias} dias.`} Os pedidos de orçamento do seu site aparecem aqui.</li>`}</ul>
  </section>`;
  $('#relatorio').innerHTML = antes + `<div id="numeros"></div>` + relatorio(d, { lingua: 'pt', comparar: dias !== 'max', depois: pedidos });
}

async function carregar() {
  try {
    const d = await api('painel?dias=' + dias + daUrl());
    render(d);
    mostrar('painel');
    if (comoSamuel) { $('#aviso-samuel').hidden = false; $('#sair').hidden = true; return; }
    if (d.site) avisos();
  } catch (e) {
    if (e.status === 401 && comoSamuel) return location.assign('/admin/entrar?voltar=' + encodeURIComponent(location.pathname + location.search));
    if (e.status === 401) return mostrar('entrar');
    $('#relatorio').innerHTML = `<p class="cl-vazio">${esc(e.message)}</p>`;
  }
}

$('#form-entrar').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target, botao = f.querySelector('button');
  botao.disabled = true; $('#erro-entrar').textContent = '';
  try {
    await api('entrar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: f.email.value, senha: f.senha.value }) });
    f.reset();
    await carregar();
  } catch (err) { $('#erro-entrar').textContent = err.message; }
  finally { botao.disabled = false; }
});

$('#sair').addEventListener('click', async () => { await api('sair', { method: 'POST' }).catch(() => {}); mostrar('entrar'); });

$('#periodo').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  $('#periodo').querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  dias = b.dataset.dias === 'max' ? 'max' : Number(b.dataset.dias);
  carregar();
});

/* Notificações de lead novo neste aparelho (Web Push). No iPhone só
   funciona com o painel aberto pelo ícone da tela de início (iOS 16.4+). */
async function avisos() {
  const b = $('#avisos');
  const suporta = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const iphone = /iPhone|iPad/.test(navigator.userAgent);
  const instalado = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  $('#dica-iphone').hidden = !(iphone && !instalado);
  if (!suporta) { b.hidden = true; return; }
  const reg = await navigator.serviceWorker.register('/cliente/sw.js', { scope: '/cliente/' }).then(() => navigator.serviceWorker.ready).catch(() => null);
  if (!reg) { b.hidden = true; return; }
  const sub = await reg.pushManager.getSubscription();
  const ligado = !!sub && Notification.permission === 'granted';
  b.hidden = false;
  // Chave liga e desliga: o sino e o texto ficam, só a chave muda.
  b.setAttribute('aria-checked', String(ligado));
  b.title = ligado ? 'Notificações ligadas: toque para desligar neste aparelho' : 'Receba uma notificação neste aparelho a cada pedido novo';
  b.onclick = async () => {
    if (Notification.permission === 'denied') return alert('As notificações estão bloqueadas para este site. Libere nos ajustes do navegador ou do celular e tente de novo.');
    b.disabled = true;
    try {
      if (ligado) {
        await api('push/sair', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint }) });
        await sub.unsubscribe();
      } else {
        if (await Notification.requestPermission() !== 'granted') return;
        const { chave } = await api('push/chave');
        const bytes = Uint8Array.from(atob(chave.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
        const nova = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes });
        await api('push/inscrever', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(nova.toJSON()) });
      }
    } catch (e) { alert('Não deu para mudar as notificações: ' + e.message); }
    finally { b.disabled = false; avisos(); }
  };
}

/* Só o Samuel (?site=): marca os pedidos de teste e apaga. Some do
   painel do cliente e sai da contagem de pedidos. */
$('#relatorio').addEventListener('change', (e) => {
  if (!e.target.matches('.cl-marcar')) return;
  const n = document.querySelectorAll('.cl-marcar:checked').length, b = $('#apagar-leads');
  b.hidden = !n;
  b.textContent = n > 1 ? `Apagar ${n} pedidos` : 'Apagar pedido';
});
$('#relatorio').addEventListener('click', async (e) => {
  const b = e.target.closest('#apagar-leads'); if (!b) return;
  const ids = [...document.querySelectorAll('.cl-marcar:checked')].map((x) => x.value);
  if (!ids.length || !confirm(`Apagar ${ids.length > 1 ? ids.length + ' pedidos' : 'este pedido'} de vez? O cliente não vai mais ver.`)) return;
  b.disabled = true;
  try {
    const r = await fetch('/api/metricas/' + encodeURIComponent(verSite) + '/leads', { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ids }) });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).erro || 'Algo deu errado.');
    await carregar();
  } catch (err) { alert('Não deu para apagar: ' + err.message); b.disabled = false; }
});

/* ---------- Aprovar e pedir ajustes ---------- */
async function responder(cartao, estado) {
  cartao.querySelectorAll('button').forEach((b) => { b.disabled = true; });
  try {
    await api('entrega/' + encodeURIComponent(cartao.dataset.entrega), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ estado }) });
    // Pequena celebração antes de redesenhar: o cartão vira "etapa finalizada".
    cartao.dataset.estado = 'aprovada';
    cartao.querySelector('.cl-ent__decisao').innerHTML = `<div class="cl-ent__ok cl-ent__ok--novo">${CHECK}<p><b>Etapa finalizada</b><small>Aprovação registrada. Obrigado!</small></p></div>`;
    await new Promise((r) => setTimeout(r, matchMedia('(prefers-reduced-motion: reduce)').matches ? 300 : 1900));
    await carregar();
  } catch (err) { alert('Não deu para enviar: ' + err.message); cartao.querySelectorAll('button').forEach((b) => { b.disabled = false; }); }
}
const passo = (cartao, qual) => cartao.querySelectorAll('[data-passo]').forEach((x) => { x.hidden = x.dataset.passo !== qual; });

/* ---------- Pedido de ajuste: marcar no site, comentar trecho, áudio e arquivo ----------
   Um pedido = uma rodada, com quantos pontos ela quiser. Cada ponto tem a
   região circulada (ou o trecho do texto), o que mudar por escrito, por
   áudio ou com um arquivo novo. Os pontos ficam aqui até ela enviar. */
const rascunhos = new Map();   // id da entrega -> pontos ainda não enviados
const pontosDe = (cartao) => { const k = cartao.dataset.entrega; if (!rascunhos.has(k)) rascunhos.set(k, []); return rascunhos.get(k); };
// Enquanto ela está pedindo ajustes (pontos, marcação ou caixinha abertos), a página não se redesenha sozinha.
const temRascunho = () => [...rascunhos.values()].some((l) => l.length) || Boolean(document.querySelector('.cl-pop, .cl-marca:not([hidden]), [data-passo="ajustes"]:not([hidden])'));
const tempo = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const NS = 'http://www.w3.org/2000/svg';

function listaDePontos(cartao) {
  const l = pontosDe(cartao);
  cartao.querySelector('.cl-aj__lista').innerHTML = l.map((p, n) => `<li data-n="${n}"><span class="cl-aj__n">${n + 1}</span>
    <div><b>${p.trecho ? '“' + esc(p.trecho) + '”' : p.regiao ? 'Parte marcada no site' : 'Comentário geral'}</b>${p.texto ? `<span>${esc(p.texto)}</span>` : ''}
    <small>${[p.parte && esc(p.parte), p.arquivo && esc(p.arquivo.name)].filter(Boolean).join(' · ')}</small></div>
    <button type="button" class="cl-aj__x" data-remover-ponto>Remover</button></li>`).join('');
  const b = cartao.querySelector('[data-enviar-ajustes]');
  b.disabled = !l.length;
  b.textContent = l.length > 1 ? `Enviar pedido de ajuste (${l.length} pontos)` : 'Enviar pedido de ajuste';
}

/* Marcação no site: a tela trava, ela circula, a caixinha abre. */
function elipse(svg, r, rect, n, fraco) {
  const g = document.createElementNS(NS, 'g');
  g.setAttribute('class', 'cl-marca__ponto' + (fraco ? ' fraco' : ''));
  const cx = (r.x + r.w / 2) * rect.width, cy = (r.y + r.h / 2) * rect.height;
  g.innerHTML = `<ellipse cx="${cx}" cy="${cy}" rx="${Math.max(10, r.w * rect.width / 2)}" ry="${Math.max(10, r.h * rect.height / 2)}"/><circle cx="${r.x * rect.width}" cy="${r.y * rect.height}" r="11"/><text x="${r.x * rect.width}" y="${r.y * rect.height + 4}" text-anchor="middle">${n}</text>`;
  svg.append(g);
}
function abrirMarca(cartao) {
  const marca = cartao.querySelector('.cl-marca'); if (!marca) return;
  const svg = marca.querySelector('svg');
  marca.hidden = false;
  svg.replaceChildren();
  const rect = svg.getBoundingClientRect();
  pontosDe(cartao).forEach((p, n) => p.regiao && elipse(svg, p.regiao, rect, n + 1, true));
  cartao.querySelector('.cl-ent__tela').scrollIntoView({ block: 'center', behavior: 'smooth' });
}
const fecharMarca = (cartao) => { const m = cartao?.querySelector('.cl-marca'); if (m) m.hidden = true; };

let desenho = null;
$('#relatorio').addEventListener('pointerdown', (e) => {
  const svg = e.target.closest('.cl-marca__svg'); if (!svg || document.querySelector('.cl-pop')) return;
  e.preventDefault(); svg.setPointerCapture(e.pointerId);
  const r = svg.getBoundingClientRect(), linha = document.createElementNS(NS, 'polyline');
  linha.setAttribute('class', 'cl-marca__traco'); svg.append(linha);
  desenho = { svg, r, linha, id: e.pointerId, pts: [[e.clientX - r.left, e.clientY - r.top]] };
});
$('#relatorio').addEventListener('pointermove', (e) => {
  if (!desenho || e.pointerId !== desenho.id) return;
  desenho.pts.push([e.clientX - desenho.r.left, e.clientY - desenho.r.top]);
  desenho.linha.setAttribute('points', desenho.pts.map((p) => p.join(',')).join(' '));
});
$('#relatorio').addEventListener('pointerup', (e) => {
  if (!desenho || e.pointerId !== desenho.id) return;
  const { svg, r, linha, pts } = desenho; desenho = null;
  linha.remove();
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  let x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  if (x1 - x0 < 24 && y1 - y0 < 24) { const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2; x0 = cx - 34; x1 = cx + 34; y0 = cy - 34; y1 = cy + 34; }   // toque simples: círculo padrão
  x0 = Math.max(0, x0 - 6); y0 = Math.max(0, y0 - 6); x1 = Math.min(r.width, x1 + 6); y1 = Math.min(r.height, y1 + 6);
  const regiao = { x: x0 / r.width, y: y0 / r.height, w: (x1 - x0) / r.width, h: (y1 - y0) / r.height, vw: Math.round(r.width), vh: Math.round(r.height) };
  const cartao = svg.closest('.cl-entrega');
  elipse(svg, regiao, r, pontosDe(cartao).length + 1, false);
  abrirPop(cartao, { regiao });
});

/* A caixinha do ajuste: texto, áudio e arquivo, tudo no mesmo lugar. */
let pop = null;
function abrirPop(cartao, base) {
  fecharPop();
  const el = document.createElement('div');
  el.className = 'cl-pop'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Contar o ajuste');
  el.innerHTML = `<p class="cl-pop__tit">${base.trecho ? 'Trecho: <q>' + esc(base.trecho.length > 140 ? base.trecho.slice(0, 140) + '…' : base.trecho) + '</q>' : base.regiao ? 'Ajuste na parte marcada' : 'Comentário geral'}</p>
    <label>O que você quer mudar?<textarea rows="3" maxlength="2000" placeholder="${transcricao ? 'Escreva aqui, ou toque em Falar e conte o ajuste.' : 'Escreva aqui o que precisa mudar.'}"></textarea></label>
    ${base.regiao ? '<label>Em qual parte do site? <small>(opcional)</small><input type="text" name="parte" maxlength="200" placeholder="Ex.: topo da página inicial"></label>' : ''}
    <div class="cl-pop__midia">
      ${transcricao && navigator.mediaDevices ? `<button type="button" class="cl-btn" data-gravar>${MIC}<span>Falar o ajuste</span></button>` : ''}
      <label class="cl-btn">${CLIPE}<span>Anexar imagem ou arquivo</span><input type="file" hidden accept="image/*,.pdf,.doc,.docx,.txt"></label>
    </div>
    <div class="cl-pop__itens"></div>
    <div class="cl-ent__acoes"><button type="button" class="cl-btn cl-btn--cheio" data-pop-salvar>Salvar este ajuste</button><button type="button" class="cl-btn" data-pop-cancelar>Cancelar</button></div>`;
  document.body.append(el);
  pop = { el, cartao, base, arquivo: null, rec: null, relogio: 0, ocupado: false };
  el.querySelector('textarea').focus();
}
function fecharPop(ficaMarca) {
  if (!pop) return;
  pop.rec?.stop(); clearInterval(pop.relogio);
  pop.el.remove();
  if (!ficaMarca) fecharMarca(pop.cartao);
  pop = null;
}
function itensDoPop() {
  pop.el.querySelector('.cl-pop__itens').innerHTML = pop.arquivo ? `<div class="cl-pop__item"><span>${esc(pop.arquivo.name)}</span><button type="button" data-arquivo-tirar>Tirar arquivo</button></div>` : '';
}

/* Cada navegador grava num formato (webm no Chrome, mp4 no Safari). O áudio vira
   WAV mono a 16 kHz só para ser transcrito; quem fica é o texto, nunca o áudio. */
async function paraWav(blob) {
  const TAXA = 16000, ctx = new AudioContext();
  let bruto;
  try { bruto = await ctx.decodeAudioData(await blob.arrayBuffer()); } finally { ctx.close(); }
  const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(bruto.duration * TAXA)), TAXA);
  const fonte = off.createBufferSource();
  fonte.buffer = bruto; fonte.connect(off.destination); fonte.start();
  const pcm = (await off.startRendering()).getChannelData(0);
  const v = new DataView(new ArrayBuffer(44 + pcm.length * 2));
  const txt = (o, t) => { for (let k = 0; k < t.length; k++) v.setUint8(o + k, t.charCodeAt(k)); };
  txt(0, 'RIFF'); v.setUint32(4, 36 + pcm.length * 2, true); txt(8, 'WAVE');
  txt(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, TAXA, true); v.setUint32(28, TAXA * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  txt(36, 'data'); v.setUint32(40, pcm.length * 2, true);
  for (let k = 0; k < pcm.length; k++) v.setInt16(44 + k * 2, Math.max(-1, Math.min(1, pcm[k])) * 0x7fff, true);
  return new Blob([v], { type: 'audio/wav' });
}
async function transcrever(meu, blob) {
  const rotulo = meu.el.querySelector('[data-gravar] span'), botao = meu.el.querySelector('[data-gravar]');
  meu.ocupado = true; botao.disabled = true; rotulo.textContent = 'Transcrevendo…';
  try {
    const r = await fetch('/cliente/api/transcrever', { method: 'POST', headers: { 'content-type': 'audio/wav' }, body: await paraWav(blob) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.erro || 'Não consegui transcrever agora.');
    if (!j.texto) throw new Error('Não ouvi nenhuma fala. Tente de novo mais perto do microfone.');
    const campo = meu.el.querySelector('textarea');
    campo.value = (campo.value.trim() ? campo.value.trim() + '\n' : '') + j.texto;   // ela confere e corrige antes de salvar
    campo.focus();
  } catch (err) { alert(err.message); }
  meu.ocupado = false; botao.disabled = false; rotulo.textContent = 'Falar de novo';
}
async function gravar() {
  if (pop.rec) { pop.rec.stop(); return; }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const tipo = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find((t) => window.MediaRecorder && MediaRecorder.isTypeSupported(t)) || '';
    const rec = new MediaRecorder(stream, tipo ? { mimeType: tipo } : {}), partes = [], ini = Date.now(), meu = pop;
    rec.ondataavailable = (ev) => partes.push(ev.data);
    rec.onstop = () => {
      clearInterval(meu.relogio); stream.getTracks().forEach((t) => t.stop());
      meu.rec = null;
      meu.el.querySelector('[data-gravar]').classList.remove('gravando');
      if (pop === meu) transcrever(meu, new Blob(partes, { type: rec.mimeType || tipo || 'audio/webm' }));
    };
    pop.rec = rec; rec.start();
    pop.el.querySelector('[data-gravar]').classList.add('gravando');
    pop.el.querySelector('[data-gravar] span').textContent = 'Parar (0:00)';
    pop.relogio = setInterval(() => {
      const t = (Date.now() - ini) / 1000;
      if (pop === meu) meu.el.querySelector('[data-gravar] span').textContent = `Parar (${tempo(t)})`;
      if (t >= 180) rec.stop();   // até 3 minutos
    }, 500);
  } catch { alert('Não consegui usar o microfone. Libere o microfone no navegador ou escreva o ajuste.'); }
}
function salvarPonto() {
  if (pop.rec || pop.ocupado) return alert('Espere a gravação terminar de virar texto.');
  const texto = pop.el.querySelector('textarea').value.trim();
  if (!texto && !pop.arquivo) return alert('Escreva o ajuste, fale ou anexe um arquivo.');
  pontosDe(pop.cartao).push({ regiao: pop.base.regiao || null, trecho: pop.base.trecho || '', parte: pop.el.querySelector('[name=parte]')?.value.trim() || '', texto, arquivo: pop.arquivo });
  const cartao = pop.cartao;
  fecharPop();
  listaDePontos(cartao);
}
document.addEventListener('click', (e) => {
  if (!pop || !pop.el.contains(e.target)) return;
  if (e.target.closest('[data-gravar]')) gravar();
  if (e.target.closest('[data-arquivo-tirar]')) { pop.arquivo = null; itensDoPop(); }
  if (e.target.closest('[data-pop-salvar]')) salvarPonto();
  if (e.target.closest('[data-pop-cancelar]')) fecharPop();
});
document.addEventListener('change', (e) => {
  if (!pop || !e.target.matches('.cl-pop input[type=file]')) return;
  const f = e.target.files[0]; if (!f) return;
  if (f.size > 20 * 1048576) { e.target.value = ''; return alert('Esse arquivo passa de 20 MB. Mande um menor.'); }
  pop.arquivo = f; itensDoPop();
});
addEventListener('keydown', (e) => { if (e.key === 'Escape') fecharPop(); });

/* Comentar um trecho do texto: selecionou, aparece o botão. */
const botaoSel = document.createElement('button');
botaoSel.type = 'button'; botaoSel.className = 'cl-btn cl-btn--cheio cl-sel'; botaoSel.hidden = true; botaoSel.textContent = 'Comentar este trecho';
document.body.append(botaoSel);
let trechoSel = null;
document.addEventListener('selectionchange', () => {
  const s = getSelection(), papel = s.anchorNode?.parentElement?.closest('.cl-ent__papel');
  const cartao = papel?.closest('.cl-entrega');
  if (!papel || s.isCollapsed || !cartao?.querySelector('[data-passo="ajustes"]:not([hidden])') || !papel.contains(s.focusNode)) { botaoSel.hidden = true; return; }
  const r = s.getRangeAt(0).getBoundingClientRect();
  trechoSel = { cartao, trecho: s.toString().trim().slice(0, 600) };
  botaoSel.hidden = false;
  botaoSel.style.top = Math.min(innerHeight - 56, r.bottom + 8) + 'px';
  botaoSel.style.left = Math.max(8, Math.min(innerWidth - 190, r.left + r.width / 2 - 85)) + 'px';
});
botaoSel.addEventListener('pointerdown', (e) => e.preventDefault());
botaoSel.addEventListener('click', () => { if (!trechoSel) return; botaoSel.hidden = true; abrirPop(trechoSel.cartao, { trecho: trechoSel.trecho }); getSelection().removeAllRanges(); });

async function enviarAjustes(cartao) {
  const pts = pontosDe(cartao); if (!pts.length) return;
  const total = pts.reduce((n, p) => n + (p.arquivo?.size || 0), 0);
  if (total > 40 * 1048576) return alert('Os arquivos passam de 40 MB juntos. Tire alguns e mande de novo.');
  const fd = new FormData();
  fd.append('dados', JSON.stringify({ itens: pts.map(({ regiao, trecho, parte, texto }) => ({ regiao, trecho, parte, texto })) }));
  pts.forEach((p, n) => { if (p.arquivo) fd.append('arquivo-' + n, p.arquivo, p.arquivo.name); });
  cartao.querySelectorAll('button').forEach((b) => { b.disabled = true; });
  try {
    const r = await fetch('/cliente/api/entrega/' + encodeURIComponent(cartao.dataset.entrega) + '/ajustes', { method: 'POST', body: fd });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.erro || 'Algo deu errado.');
    rascunhos.delete(cartao.dataset.entrega);
    await carregar();
  } catch (err) { alert('Não deu para enviar: ' + err.message); cartao.querySelectorAll('button').forEach((b) => { b.disabled = false; }); listaDePontos(cartao); }
}

$('#relatorio').addEventListener('click', (e) => {
  const cartao = e.target.closest('.cl-entrega'); if (!cartao) return;
  if (e.target.closest('[data-ajustes]')) { passo(cartao, 'ajustes'); listaDePontos(cartao); }
  if (e.target.closest('[data-aprovar]')) passo(cartao, 'confirmar');
  if (e.target.closest('[data-voltar]')) passo(cartao, 'inicio');
  if (e.target.closest('[data-confirmar]')) responder(cartao, 'aprovada');
  if (e.target.closest('[data-marcar]')) abrirMarca(cartao);
  if (e.target.closest('[data-marca-cancelar]')) fecharMarca(cartao);
  if (e.target.closest('[data-comentar-geral]')) abrirPop(cartao, {});
  if (e.target.closest('[data-enviar-ajustes]')) enviarAjustes(cartao);
  const x = e.target.closest('[data-remover-ponto]');
  if (x) { pontosDe(cartao).splice(Number(x.closest('li').dataset.n), 1); listaDePontos(cartao); }
});

// Volta para a aba: busca de novo, para o lead novo aparecer sem recarregar.
document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('#painel').hidden && !temRascunho()) carregar(); });

carregar();

/* Menu lateral: "Como funciona" abre o passo a passo; os outros rolam
   até a parte. No celular o menu é gaveta, aberta pelo botão do topo. */
$('#menu').addEventListener('click', (e) => {
  const a = e.target.closest('a'); if (!a) return;
  document.body.classList.remove('cl-menu-aberto');
  $('#menu').querySelectorAll('a').forEach((x) => x.toggleAttribute('aria-current', x === a));
  if (a.getAttribute('href') === '#tour') { e.preventDefault(); abrirTour(); }
});
$('#topo-tour').addEventListener('click', abrirTour);
$('#abrir-menu').addEventListener('click', () => document.body.classList.toggle('cl-menu-aberto'));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') document.body.classList.remove('cl-menu-aberto'); });
