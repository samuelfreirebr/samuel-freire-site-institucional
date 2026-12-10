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
const CHECK = '<svg class="cl-check" viewBox="0 0 52 52" aria-hidden="true"><circle class="cl-check__anel" cx="26" cy="26" r="23"/><path class="cl-check__tick" d="M15 27l8 8 15-17"/></svg>';
const ROTULO = { pendente: 'Esperando sua aprovação', aprovada: 'Etapa finalizada', ajustes: 'Ajustes em andamento' };

function corpoDaEntrega(e) {
  if (e.tipo === 'texto') return `<div class="cl-ent__papel">${esc(e.texto)}</div>`;
  if (e.tipo === 'arquivo') return `<a class="cl-ent__arquivo" href="/cliente/api/documento/${encodeURIComponent(e.docId)}${verCrm ? '?crm=' + encodeURIComponent(verCrm) : ''}" target="_blank" rel="noopener">${ico('doc')}<span><b>${esc(e.docNome || 'Arquivo')}</b><small>Toque para abrir e conferir</small></span><em>Abrir</em></a>`;
  return `<div class="cl-ent__tela"><iframe src="${esc(e.url)}" title="${esc(e.titulo)}" loading="lazy" sandbox="allow-scripts allow-same-origin allow-forms allow-popups"></iframe></div>
    <p class="cl-ent__apoio"><a class="cl-btn" href="${esc(e.url)}" target="_blank" rel="noopener">Abrir em outra aba</a><span>Se a prévia não carregar aqui, abra em outra aba.</span></p>`;
}

const rodadasHtml = (e) => {
  const rest = e.rodadas - e.ajustesUsados;
  return `<div class="cl-rodadas" role="img" aria-label="${e.ajustesUsados} de ${e.rodadas} rodadas de ajuste usadas">
    <span class="cl-rodadas__pts">${Array.from({ length: e.rodadas }, (_, n) => `<i${n < e.ajustesUsados ? ' class="usada"' : ''}></i>`).join('')}</span>
    <span class="cl-rodadas__txt"><b>Rodadas de ajuste: ${e.ajustesUsados} de ${e.rodadas} usadas</b><small>${rest ? `Restam ${rest}. Cada pedido de ajuste usa uma rodada.` : 'As rodadas acabaram. Você ainda pode aprovar ou falar com o Samuel.'}</small></span>
  </div>`;
};

const historicoHtml = (e) => {
  const itens = (e.historico || []).filter((h) => h.tipo !== 'aprovada');
  if (!itens.length) return '';
  let n = 0;
  return `<ol class="cl-ent__hist">${itens.map((h) => h.tipo === 'ajustes'
    ? `<li><b>Ajuste ${++n}</b><small>${diaBr(h.em)} · versão ${h.versao}</small><span>${esc(h.comentario)}</span></li>`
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
    <form class="cl-ent__passo" data-passo="ajustes" hidden>
      <label>O que precisa mudar?<textarea name="comentario" rows="4" maxlength="2000" required placeholder="Seja específica: o que, onde e como você quer."></textarea></label>
      <p class="cl-ent__nota">Isso usa a rodada ${e.ajustesUsados + 1} de ${e.rodadas}.</p>
      <div class="cl-ent__acoes"><button type="submit" class="cl-btn cl-btn--cheio">Enviar pedido de ajuste</button><button type="button" class="cl-btn" data-voltar>Voltar</button></div>
    </form>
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
function render(d) {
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

// Aprovar ou pedir ajustes numa entrega.
async function responder(cartao, estado, comentario = '') {
  cartao.querySelectorAll('button').forEach((b) => { b.disabled = true; });
  try {
    await api('entrega/' + encodeURIComponent(cartao.dataset.entrega), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ estado, comentario }) });
    if (estado === 'aprovada') {
      // Pequena celebração antes de redesenhar: o cartão vira "etapa finalizada".
      cartao.dataset.estado = 'aprovada';
      cartao.querySelector('.cl-ent__decisao').innerHTML = `<div class="cl-ent__ok cl-ent__ok--novo">${CHECK}<p><b>Etapa finalizada</b><small>Aprovação registrada. Obrigado!</small></p></div>`;
      await new Promise((r) => setTimeout(r, matchMedia('(prefers-reduced-motion: reduce)').matches ? 300 : 1900));
    }
    await carregar();
  } catch (err) { alert('Não deu para enviar: ' + err.message); cartao.querySelectorAll('button').forEach((b) => { b.disabled = false; }); }
}
const passo = (cartao, qual) => cartao.querySelectorAll('[data-passo]').forEach((x) => { x.hidden = x.dataset.passo !== qual; });
$('#relatorio').addEventListener('click', (e) => {
  const cartao = e.target.closest('.cl-entrega'); if (!cartao) return;
  if (e.target.closest('[data-ajustes]')) { passo(cartao, 'ajustes'); cartao.querySelector('textarea').focus(); }
  if (e.target.closest('[data-aprovar]')) passo(cartao, 'confirmar');
  if (e.target.closest('[data-voltar]')) passo(cartao, 'inicio');
  if (e.target.closest('[data-confirmar]')) responder(cartao, 'aprovada');
});
$('#relatorio').addEventListener('submit', (e) => {
  const cartao = e.target.closest('.cl-entrega'); if (!cartao) return;
  e.preventDefault();
  responder(cartao, 'ajustes', e.target.elements.comentario.value.trim());
});

// Volta para a aba: busca de novo, para o lead novo aparecer sem recarregar.
document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('#painel').hidden) carregar(); });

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
