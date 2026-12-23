/* ============================================================
   Painel do cliente: entra com e-mail e senha (criados pelo
   Samuel no /admin/metricas) e vê os leads e os números do site.
   Tudo em português (pedido do Matheus, 24/11/2026).
   Com ?site=<id> ou ?crm=<id>, o Samuel logado vê o painel daquele
   cliente. Acesso ligado ao CRM mostra o projeto e os documentos;
   ligado a um site, os números e os pedidos.
   ============================================================ */

import { relatorio } from './relatorio.js?v=20261124b';
import { resumoDoProjeto, linhaDoTempo, listaDeEtapas } from './projeto.js?v=20261213b';
import { iniciarTour, abrirTour } from './tour.js?v=20261213c';
import { blogHtml, ligarBlog } from './blog.js?v=20261221c';
import { contratosHtml, ligarContratos } from './contratos.js?v=20261223b';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/* Ícones de traço fino, 16px, na cor do texto (mesmo desenho do painel do Samuel). */
const DESENHOS = {"cadeado": "M4.5 7V5a3.5 3.5 0 0 1 7 0v2 M3 7h10v7H3z", "olho": "M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z M8 9.8a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6z", "enviar": "M14 2 7 9 M14 2l-4.5 12-2.5-5-5-2.5z", "nota": "M3 3.5h10v7H8l-3 2.5v-2.5H3z", "editar": "M3 13l.8-3L11 2.8 13.2 5 6 12.2z M9.8 4 12 6.2", "voltar": "M13 8H3 M7 4 3 8l4 4", "abrir": "M9 3h4v4 M13 3 7 9 M11 9.5V13H3V5h3.5", "check": "M3 8.5l3.5 3.5L13 4.5", "projeto": "M2.5 4h4 M2.5 8h7 M2.5 12h11", "linha": "M2.5 4h5 M5 8h7 M8 12h5.5", "numeros": "M2.5 13.5h11 M4.5 11V8 M8 11V4.5 M11.5 11V6.5", "ajuda": "M8 2a6 6 0 1 0 0 12A6 6 0 0 0 8 2z M6.3 6.2a1.8 1.8 0 1 1 2.3 1.7c-.4.2-.6.5-.6.9v.4 M8 11.2h.01", "doc": "M4 1.5h5.5L12 4v10.5H4z M9.5 1.5V4H12 M6 8h4 M6 10.5h4", "ligar": "M5.5 2.5 3 3c-.3 4.9 5.1 10.3 10 10l.5-2.5-2.8-1.2-1.3 1.3a7 7 0 0 1-3-3l1.3-1.3z", "sms": "M2.5 3.5h11v7.5H7l-3 2.5V11H2.5z", "whatsapp": "M3 13l.8-2.6A5.5 5.5 0 1 1 5.7 12.3z M6.2 5.5c0 2.2 2 4.3 4.3 4.3l.6-1.1-1.3-.6-.6.6c-.9-.4-1.5-1-1.9-1.9l.6-.6-.6-1.3z", "email": "M2 3.5h12v9H2z M2.5 4l5.5 4.5L13.5 4", "pedidos": "M2 9.5 4 3h8l2 6.5V13H2z M2 9.5h3.5l1 1.5h3l1-1.5H14"};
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
const comprovantes = new Map();
const CHECK = '<svg class="cl-check" viewBox="0 0 52 52" aria-hidden="true"><circle class="cl-check__anel" cx="26" cy="26" r="23"/><path class="cl-check__tick" d="M15 27l8 8 15-17"/></svg>';
const ROTULO = { pendente: 'Esperando sua aprovação', aprovada: 'Etapa finalizada', ajustes: 'Ajustes em andamento' };

/* O site embutido dentro de uma "janela de navegador": bolinhas e endereço, para ela entender que é o site. */
const urlDoc = (e) => `/cliente/api/documento/${encodeURIComponent(e.docId)}${verCrm ? '?crm=' + encodeURIComponent(verCrm) : ''}`;
const verNaTela = (e) => e.tipo === 'link' || (e.tipo === 'arquivo' && /\.(pdf|jpe?g|png|webp|gif)$/i.test(e.docNome || ''));
function telaDoSite(e) {
  if (e.tipo === 'arquivo') return `<div class="cl-nav"><div class="cl-nav__barra"><span class="cl-nav__bolas"><i></i><i></i><i></i></span><span class="cl-nav__url">${ico('doc')}<span>${esc(e.docNome)}</span></span></div>
  <div class="cl-ent__tela cl-ent__tela--doc"><div class="cl-marca" hidden><p class="cl-marca__dica">Circule o que quer mudar</p><svg class="cl-marca__svg"></svg></div><div class="cl-doc" data-url="${esc(urlDoc(e))}" data-img="${/\.pdf$/i.test(e.docNome || '') ? '' : '1'}"></div></div></div>`;
  let end = e.url; try { const u = new URL(e.url); end = u.host + (u.pathname === '/' ? '' : u.pathname) + u.search; } catch {}
  return `<div class="cl-nav"><div class="cl-nav__barra"><span class="cl-nav__bolas"><i></i><i></i><i></i></span><span class="cl-nav__url">${ico('cadeado')}<span>${esc(end)}</span></span></div>
  <div class="cl-ent__tela"><div class="cl-marca" hidden><p class="cl-marca__dica">Circule o que quer mudar</p><svg class="cl-marca__svg"></svg></div><iframe src="${esc(e.url)}" title="${esc(e.titulo)}" loading="lazy" sandbox="allow-scripts allow-same-origin allow-forms"></iframe></div></div>`;
}

function corpoDaEntrega(e) {
  if (e.tipo === 'texto') return `<div class="cl-ent__papel">${esc(e.texto)}</div>`;
  if (e.tipo === 'arquivo') return `<a class="cl-ent__arquivo" href="/cliente/api/documento/${encodeURIComponent(e.docId)}${verCrm ? '?crm=' + encodeURIComponent(verCrm) : ''}" target="_blank" rel="noopener">${ico('doc')}<span><b>${esc(e.docNome || 'Arquivo')}</b><small>Toque para abrir e conferir</small></span><em>Abrir</em></a>`;
  return `${telaDoSite(e)}
    <p class="cl-ent__apoio"><a class="cl-btn" href="${esc(e.url)}" target="_blank" rel="noopener">${ico('abrir')}Abrir em outra aba</a><span>Em outra aba é só para visualizar. Para enviar seus ajustes, use os botões aqui no painel.</span></p>`;
}

const rodadasHtml = (e) => `<p class="cl-rodadas">${e.ajustesUsados} de ${e.rodadas} ajustes usados</p>`;

const pontosHtml = (itens) => itens?.length ? `<ol class="cl-ent__pontos">${itens.map((p, n) => `<li><b>Ponto ${n + 1}</b> ${p.trecho ? `<q>${esc(p.trecho)}</q> ` : ''}${p.parte ? `<small>${esc(p.parte)}</small> ` : ''}${p.novo ? '<b>Trocar por:</b> ' + esc(p.novo) : esc(p.texto)}${p.temArquivo ? ' <small>com arquivo</small>' : ''}</li>`).join('')}</ol>` : '';
const historicoHtml = (e) => {
  const itens = (e.historico || []).filter((h) => h.tipo !== 'aprovada');
  if (!itens.length) return '';
  let n = 0;
  return `<ol class="cl-ent__hist">${itens.map((h) => h.tipo === 'ajustes'
    ? `<li><b>Ajuste ${++n}</b><small>${diaBr(h.em)} · versão ${h.versao}</small>${h.comentario ? `<span>${esc(h.comentario)}</span>` : ''}${pontosHtml(h.itens)}</li>`
    : `<li class="nova"><b>Nova versão enviada</b><small>${diaBr(h.em)} · versão ${h.versao}</small></li>`).join('')}</ol>`;
};

function decisaoHtml(e) {
  comprovantes.set(e.id, e);
  if (e.estado === 'aprovada') return `<div class="cl-ent__ok">${CHECK}<p><b>Etapa finalizada</b><small>Você aprovou em ${diaBr(e.respondidaEm)}${e.etapa ? ` · ${esc(e.etapa)}` : ''}. Está concluída e não volta para ajustes.</small></p></div>${e.assinatura ? `<button type="button" class="cl-btn cl-btn--suave cl-comp__abrir" data-comprovante="${esc(e.id)}">${ico('doc')}Ver comprovante de aprovação</button>` : ''}`;
  if (e.estado === 'ajustes') return `<div class="cl-ent__decisao"><p class="cl-ent__regra"><b>Aguardando a nova versão.</b> O Samuel recebeu seu pedido e vai refazer. Você será avisada aqui.</p>${rodadasHtml(e)}</div>`;
  const rest = e.rodadas - e.ajustesUsados, off = comoSamuel ? ' disabled' : '';
  return `<div class="cl-ent__decisao">
    <div class="cl-ent__barra" data-passo="inicio">
      <button type="button" class="cl-btn cl-btn--suave" data-ajustes${rest && !comoSamuel ? '' : ' disabled'}>${rest ? `Pedir ajustes<small>${rest} de ${e.rodadas} restantes</small>` : 'Sem ajustes restantes'}</button>
      <button type="button" class="cl-btn cl-btn--cheio" data-aprovar${off}>${ico('check')}Aprovar${e.etapa ? ' e finalizar' : ''}</button>
    </div>
    <p class="cl-ent__nota" data-passo="inicio">${comoSamuel ? 'Prévia do que o cliente vê. ' : ''}${e.etapa ? 'Aprovar finaliza a etapa “' + esc(e.etapa) + '”. Depois ela não volta para ajustes.' : 'Aprovar conclui esta entrega.'}</p>
    <div class="cl-ent__passo" data-passo="confirmar" hidden>
      <p><b>Confirmar a aprovação?</b> ${e.etapa ? 'A etapa fica finalizada' : 'A entrega fica concluída'} e não volta para ajustes.</p>
      <div class="cl-ent__acoes"><button type="button" class="cl-btn cl-btn--cheio" data-confirmar>Sim, aprovar</button><button type="button" class="cl-btn" data-voltar>Voltar</button></div>
    </div>
    <div class="cl-ent__passo cl-aj" data-passo="ajustes" hidden>
      <p class="cl-aj__ajuda">${{ link: 'Toque em <b>Marcar no site</b>: a tela trava, circule o que quer mudar e conte o ajuste.', texto: 'Selecione um trecho do texto acima para comentar. Para um recado geral, use <b>Comentário geral</b>.', arquivo: 'Use <b>Comentário geral</b> para contar o que precisa mudar. Você pode falar (vira texto) ou anexar um arquivo.' }[e.tipo]}</p>
      <div class="cl-ent__acoes">
        ${verNaTela(e) ? `<button type="button" class="cl-btn cl-btn--cheio" data-marcar>${MAIS}Marcar no site</button>` : ''}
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
    <span class="cl-ent__ico">${ico(e.tipo === 'link' ? 'projeto' : 'doc')}</span>
    <div class="cl-ent__tit"><h3>${esc(e.titulo)}</h3><span class="cl-ent__status" data-estado="${e.estado}">${ROTULO[e.estado]}${e.etapa ? ' · ' + esc(e.etapa) : ''}${e.versao > 1 ? ' · versão ' + e.versao : ''}</span></div>
  </header>
  ${e.estado === 'aprovada' ? `<details class="cl-ent__ver"><summary>${ico('olho')}Ver o que foi aprovado</summary>${corpo}</details>` : corpo}
  ${decisaoHtml(e)}
  ${historicoHtml(e)}
</article>`;
};
/* Tela de revisão da copy: o texto inteiro para ler, selecionar um trecho (Comentar ou Editar),
   observações finais no fim e um botão único embaixo (aprovar, ou enviar os ajustes). */
const PASSOS_TEXTO = `<ol class="cl-passos">
    <li><span class="cl-passos__ico"><svg viewBox="0 0 72 52" width="72" height="52" fill="none" aria-hidden="true"><defs><clipPath id="an-c1"><rect x="18" y="3" width="36" height="46" rx="5"/></clipPath></defs><rect x="18" y="3" width="36" height="46" rx="5" fill="#fff" stroke="currentColor" stroke-opacity=".25"/><g clip-path="url(#an-c1)"><g class="an-rola"><rect x="24" y="10" width="14" height="4" rx="2" fill="currentColor"/><rect x="24" y="19" width="22" height="3" rx="1.5" fill="currentColor" opacity=".25"/><rect x="24" y="26" width="20" height="3" rx="1.5" fill="currentColor" opacity=".25"/><rect x="24" y="33" width="22" height="3" rx="1.5" fill="currentColor" opacity=".25"/><rect x="24" y="44" width="14" height="4" rx="2" fill="currentColor"/><rect x="24" y="53" width="22" height="3" rx="1.5" fill="currentColor" opacity=".25"/><rect x="24" y="60" width="18" height="3" rx="1.5" fill="currentColor" opacity=".25"/><rect x="24" y="67" width="22" height="3" rx="1.5" fill="currentColor" opacity=".25"/></g></g><rect class="an-thumb" x="50" y="8" width="2" height="10" rx="1" fill="var(--brand)"/></svg></span><b>Veja com calma</b><small>Role a página e leia o texto inteiro antes de comentar.</small></li>
    <li><span class="cl-passos__ico"><svg viewBox="0 0 72 52" width="72" height="52" fill="none" aria-hidden="true"><rect x="6" y="2" width="60" height="30" rx="6" fill="#fff" stroke="currentColor" stroke-opacity=".25"/><rect x="12" y="8" width="46" height="3" rx="1.5" fill="currentColor" opacity=".25"/><rect class="an-sel" x="12" y="14" width="34" height="6" rx="2" fill="var(--brand)" opacity=".4"/><rect x="12" y="15.5" width="34" height="3" rx="1.5" fill="currentColor" opacity=".25"/><rect x="12" y="25" width="28" height="3" rx="1.5" fill="currentColor" opacity=".25"/><g class="an-barra"><rect x="4" y="35" width="64" height="15" rx="7.5" fill="#141517"/><rect class="an-pick" x="5.5" y="36.5" width="30" height="12" rx="6" fill="var(--brand)"/><text x="20.5" y="44.8" font-size="5.4" font-weight="700" fill="#fff" text-anchor="middle" font-family="Manrope,system-ui,sans-serif">Comentar</text><rect x="37" y="39.5" width=".8" height="7" fill="#fff" opacity=".4"/><text x="52.5" y="44.8" font-size="5.4" font-weight="700" fill="#fff" text-anchor="middle" font-family="Manrope,system-ui,sans-serif">Editar</text></g><path class="an-dedo" d="M0 0l0 11 3.2-2.8 2.4 5 2.6-1.2-2.4-4.8 4.2-.2z" fill="#141517" stroke="#fff" stroke-width="1.2" stroke-linejoin="round"/></svg></span><b>Selecione</b><small>Com o dedo ou o mouse, marque um trecho e escolha <b>Comentar</b> ou <b>Editar</b>.</small></li>
    <li><span class="cl-passos__ico"><svg viewBox="0 0 72 52" width="72" height="52" fill="none" aria-hidden="true"><rect x="6" y="2" width="60" height="30" rx="6" fill="#fff" stroke="currentColor" stroke-opacity=".25"/><rect class="an-d1" x="12" y="8" width="46" height="3" rx="1.5" fill="currentColor" opacity=".35"/><rect class="an-d2" x="12" y="15" width="38" height="3" rx="1.5" fill="currentColor" opacity=".35"/><rect class="an-d3" x="12" y="22" width="22" height="3" rx="1.5" fill="currentColor" opacity=".35"/><g class="an-env"><rect x="34" y="36" width="34" height="14" rx="7" fill="var(--brand)"/><text x="51" y="45.4" font-size="6.2" font-weight="700" fill="#fff" text-anchor="middle" font-family="Manrope,system-ui,sans-serif">Concluir</text></g><g class="an-ok"><circle cx="16" cy="43" r="7" fill="#1F9D63"/><path d="M12.5 43l2.5 2.5 4.5-5" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></g><path class="an-dedo2" d="M0 0l0 11 3.2-2.8 2.4 5 2.6-1.2-2.4-4.8 4.2-.2z" fill="#141517" stroke="#fff" stroke-width="1.2" stroke-linejoin="round"/></svg></span><b>Escreva</b><small>Digite o que quer mudar e clique em <b>Concluir</b> para enviar.</small></li>
  </ol>`;
const PASSOS_SITE = `<ol class="cl-passos">
    <li><span class="cl-passos__ico"><svg viewBox="0 0 72 52" width="72" height="52" fill="none" aria-hidden="true"><defs><clipPath id="an-c2"><rect x="8" y="12" width="56" height="36" rx="0"/></clipPath></defs><rect x="6" y="4" width="60" height="46" rx="6" fill="#fff" stroke="currentColor" stroke-opacity=".25"/><circle cx="12" cy="9" r="1.6" fill="currentColor" opacity=".3"/><circle cx="17.5" cy="9" r="1.6" fill="currentColor" opacity=".3"/><circle cx="23" cy="9" r="1.6" fill="currentColor" opacity=".3"/><g clip-path="url(#an-c2)"><g class="an-rola"><rect x="12" y="16" width="48" height="14" rx="3" fill="currentColor" opacity=".18"/><rect x="12" y="34" width="22" height="3" rx="1.5" fill="currentColor" opacity=".3"/><rect x="12" y="40" width="30" height="3" rx="1.5" fill="currentColor" opacity=".3"/><rect x="12" y="50" width="48" height="14" rx="3" fill="var(--brand)" opacity=".25"/><rect x="12" y="68" width="30" height="3" rx="1.5" fill="currentColor" opacity=".3"/></g></g></svg></span><b>Navegue com calma</b><small>Role o site como faria normalmente. Botões de contato ficam desativados.</small></li>
    <li><span class="cl-passos__ico"><svg viewBox="0 0 72 52" width="72" height="52" fill="none" aria-hidden="true"><rect x="6" y="2" width="60" height="32" rx="6" fill="#fff" stroke="currentColor" stroke-opacity=".25"/><rect x="12" y="8" width="26" height="3" rx="1.5" fill="currentColor" opacity=".3"/><rect x="12" y="14" width="46" height="12" rx="3" fill="currentColor" opacity=".18"/><ellipse class="an-cir" cx="35" cy="20" rx="26" ry="9.5" pathLength="1" stroke="#E5322D" stroke-width="2" stroke-linecap="round"/><g class="an-barra"><rect x="12" y="37" width="48" height="13" rx="6.5" fill="#141517"/><rect class="an-pick" x="13.5" y="38.5" width="45" height="10" rx="5" fill="var(--brand)"/><text x="36" y="45.2" font-size="5.6" font-weight="700" fill="#fff" text-anchor="middle" font-family="Manrope,system-ui,sans-serif">Comentar</text></g><path class="an-dedo3" d="M0 0l0 11 3.2-2.8 2.4 5 2.6-1.2-2.4-4.8 4.2-.2z" fill="#141517" stroke="#fff" stroke-width="1.2" stroke-linejoin="round"/></svg></span><b>Circule a parte</b><small>Toque em <b>Circular uma parte</b>, desenhe em volta do que quer mudar e escolha <b>Comentar</b>.</small></li>
    <li><span class="cl-passos__ico"><svg viewBox="0 0 72 52" width="72" height="52" fill="none" aria-hidden="true"><rect x="6" y="2" width="60" height="30" rx="6" fill="#fff" stroke="currentColor" stroke-opacity=".25"/><rect class="an-d1" x="12" y="8" width="46" height="3" rx="1.5" fill="currentColor" opacity=".35"/><rect class="an-d2" x="12" y="15" width="38" height="3" rx="1.5" fill="currentColor" opacity=".35"/><rect class="an-d3" x="12" y="22" width="22" height="3" rx="1.5" fill="currentColor" opacity=".35"/><g class="an-env"><rect x="34" y="36" width="34" height="14" rx="7" fill="var(--brand)"/><text x="51" y="45.4" font-size="6.2" font-weight="700" fill="#fff" text-anchor="middle" font-family="Manrope,system-ui,sans-serif">Concluir</text></g><g class="an-ok"><circle cx="16" cy="43" r="7" fill="#1F9D63"/><path d="M12.5 43l2.5 2.5 4.5-5" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></g><path class="an-dedo2" d="M0 0l0 11 3.2-2.8 2.4 5 2.6-1.2-2.4-4.8 4.2-.2z" fill="#141517" stroke="#fff" stroke-width="1.2" stroke-linejoin="round"/></svg></span><b>Escreva</b><small>Digite o que quer mudar e clique em <b>Concluir</b> para enviar.</small></li>
  </ol>`;
const rodapeRevisao = (e, quem) => `<div class="cl-obs"><button type="button" class="cl-btn" data-obs-abrir>${ico('nota')}Adicionar observações finais</button>
  <div class="cl-obs__campo" hidden><label class="cl-copia__final"><span>Observações finais</span><textarea data-obs rows="3" maxlength="2000" placeholder="${quem === 'site' ? 'Algo sobre o site inteiro? Ex.: cores, ordem das seções, o que faltou.' : 'Algo sobre a copy inteira? Ex.: tom de voz, ordem das seções, o que faltou.'}"></textarea></label>
  <div class="cl-obs__arqs"><label class="cl-btn">${CLIPE}<span>Adicionar arquivos</span><input type="file" multiple hidden data-obs-arq></label><ul class="cl-obs__lista"></ul></div></div></div>
  <div class="cl-aj" data-passo="ajustes"><h4 class="cl-copia__lista-tit" data-lista-tit hidden>Seus ajustes</h4><ol class="cl-aj__lista"></ol></div>
  <div class="cl-ent__decisao cl-copia__barra">
    <span class="cl-copia__cont" data-cont></span>
    <button type="button" class="cl-btn cl-btn--suave" data-aprovar-copia>${ico('check')}${quem === 'site' ? (e.tipo === 'arquivo' ? 'Aprovar o arquivo' : 'Aprovar o site') : 'Aprovar a copy'}</button>
    <button type="button" class="cl-btn cl-btn--cheio" data-enviar-ajustes disabled>Enviar ajustes</button>
    <small class="cl-copia__rod">${e.rodadas - e.ajustesUsados} de ${e.rodadas} rodadas de ajuste restantes</small>
  </div>`;
const cabRevisao = (e, icone) => `<header class="cl-ent__cab">
    <span class="cl-ent__ico">${ico(icone)}</span>
    <div class="cl-ent__tit"><h3>${esc(e.titulo)}</h3><span class="cl-ent__status" data-estado="pendente">${ROTULO.pendente}${e.etapa ? ' · ' + esc(e.etapa) : ''}${e.versao > 1 ? ' · versão ' + e.versao : ''}</span></div>
  </header>`;
const textos = new Map();   // id da entrega -> texto original
const copiaHtml = (e) => {
  textos.set(e.id, e.texto || ''); comprovantes.set(e.id, e);
  return `<article class="cl-cartao cl-entrega cl-copia" data-entrega="${esc(e.id)}" data-estado="pendente">
  ${cabRevisao(e, 'doc')}
  ${PASSOS_TEXTO}
  <div class="cl-folha"><div class="cl-folha__topo"><span>${ico('nota')}Copy</span><span>${esc(e.titulo)}</span></div>
  <div class="cl-ent__papel cl-copia__texto" data-texto></div></div>
  ${rodapeRevisao(e, 'copy')}
</article>`;
};
/* Revisão do site: navega no site embutido (sem clicar em contato), circula em vermelho e comenta. */
const siteHtml = (e) => {
  comprovantes.set(e.id, e);
  return `<article class="cl-cartao cl-entrega cl-copia cl-site" data-entrega="${esc(e.id)}" data-estado="pendente">
  ${cabRevisao(e, 'projeto')}
  ${e.tipo === 'arquivo' ? PASSOS_SITE.replace('Navegue com calma', 'Veja com calma').replace('Role o site como faria normalmente. Botões de contato ficam desativados.', 'Role o arquivo e leia com calma, página por página.') : PASSOS_SITE}
  <div class="cl-site__barra">
    <div class="cl-modo" role="group" aria-label="Modo"><button type="button" data-modo="navegar" aria-pressed="true">${ico('olho')}Navegar</button><button type="button" data-modo="circular" aria-pressed="false">${ico('editar')}Circular uma parte</button></div>
    <a class="cl-site__fora" href="${esc(e.tipo === 'arquivo' ? urlDoc(e) : e.url)}" target="_blank" rel="noopener">${ico('abrir')}Abrir em outra aba</a>
  </div>
  ${telaDoSite(e)}
  <p class="cl-site__aviso">${ico('cadeado')}<span>${e.tipo === 'arquivo' ? 'Role o arquivo até a parte que quer mudar, toque em <b>Circular uma parte</b> e desenhe em volta. Os ajustes são sempre enviados por esta tela.' : 'Aqui os botões de contato (ligar, WhatsApp, e-mail) ficam desativados, mas formulários por etapas funcionam. Para abrir o site inteiro, use <b>Abrir em outra aba</b>. Os ajustes são sempre enviados por esta tela.'}</span></p>
  ${rodapeRevisao(e, 'site')}
</article>`;
};
const revisarUrl = (id) => `/cliente/?revisar=${encodeURIComponent(id)}${verCrm ? '&crm=' + encodeURIComponent(verCrm) : ''}`;
const ANALISAR = { link: 'Analisar o site', texto: 'Analisar a copy', arquivo: 'Analisar o arquivo' };
const NOTA_RESUMO = { pendente: 'Abre numa tela só para analisar, aprovar ou pedir ajustes.', ajustes: 'O Samuel está refazendo. Você será avisada aqui.', aprovada: '' };
const resumoHtml = (e) => `<a class="cl-cartao cl-entrega cl-entrega--resumo" data-estado="${e.estado}" href="${revisarUrl(e.id)}" target="_blank" rel="noopener">
  <span class="cl-ent__ico">${ico(e.tipo === 'link' ? 'projeto' : 'doc')}</span>
  <span class="cl-ent__tit"><h3>${esc(e.titulo)}</h3><span class="cl-ent__status" data-estado="${e.estado}">${ROTULO[e.estado]}${e.versao > 1 ? ' · versão ' + e.versao : ''}</span></span>
  <span class="cl-ent__ir">${e.estado === 'pendente' ? '<b>Analisar</b>' : ''}${ico('abrir')}</span>
</a>`;
const entregasDe = (p) => [...(p.entregas || [])].sort((a, b) => (a.estado === 'pendente' ? 0 : 1) - (b.estado === 'pendente' ? 0 : 1) || b.enviadaEm.localeCompare(a.enviadaEm));

const projetoHtml = (p, sozinho, i) => `<section class="cl-projeto" id="${i ? 'projeto-' + i : 'projeto'}">
  ${sozinho ? '' : `<h2 class="cl-projeto__nome">${esc(p.nome)}</h2>`}
  ${p.entregas?.length ? `<div class="cl-entregas" id="${i ? 'aprovar-' + i : 'aprovar'}">
    <header class="cl-entregas__intro"><h2>Para aprovar</h2><p>Abra cada entrega para analisar. <b>Etapa aprovada é etapa finalizada.</b></p></header>
    ${entregasDe(p).map(resumoHtml).join('')}</div>` : ''}
  ${resumoDoProjeto(p)}
  <article class="cl-cartao" id="${i ? 'linha-' + i : 'linha'}">
    ${cab('projeto', 'Linha do tempo', `<span class="cl-pilula">${p.prazo ? 'Entrega da 1ª versão: ' + new Date(p.prazo + 'T12:00').toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' }).replace('.', '') : 'Etapas'}</span>`)}
    ${linhaDoTempo(p)}${listaDeEtapas(p)}
  </article>
</section>`;

const documentosHtml = (docs) => `<section class="cl-cartao" id="docs">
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
  if (d.cliente?.cor) document.documentElement.style.setProperty('--cl-destaque', d.cliente.cor);
  $('#eu-ini').innerHTML = d.cliente?.foto ? `<img src="${esc(d.cliente.foto)}" alt="">` : '';
  if (!d.cliente?.foto) $('#eu-ini').textContent = quem.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toUpperCase();
  $('#eu-email').textContent = d.email || (comoSamuel ? 'Visto pelo Samuel' : '');
  $('#trilha').textContent = temProjeto ? 'Projeto' : 'Site';
  const itens = [
    temProjeto && ['#projeto', 'projeto', 'Projeto'],
    pendentes && ['#' + idAprovar, 'doc', `Para aprovar (${pendentes})`],
    temProjeto && ['#linha', 'linha', 'Linha do tempo'],
    d.cliente?.documentos?.length && ['#docs', 'doc', 'Documentos'],
    d.site && ['#numeros', 'numeros', 'Números do site'],
    d.site && ['#pedidos', 'pedidos', 'Pedidos'],
    d.blog && ['#blog', 'editar', 'Blog'],
    d.contratos && ['#contratos', 'doc', 'Contratos'],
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
  const revisar = busca.get('revisar');
  document.body.classList.toggle('cl-revisando', Boolean(revisar));
  if (temProjeto && !revisar) iniciarTour({ primeiraVez: !comoSamuel });
  if (revisar) {
    const e = projetos.flatMap((p) => p.entregas || []).find((x) => x.id === revisar);
    const vt = $('#voltar-topo'); vt.href = '/cliente/' + (verCrm ? '?crm=' + encodeURIComponent(verCrm) : ''); vt.innerHTML = ico('voltar') + '<span>Voltar ao painel</span>'; vt.hidden = false;
    $('#relatorio').innerHTML = (e ? (e.estado === 'pendente' && e.tipo === 'texto' ? copiaHtml(e) : e.estado === 'pendente' && verNaTela(e) ? siteHtml(e) : entregaHtml(e)) : '<p class="cl-vazio">Esta entrega não está mais disponível.</p>');
    const copia = $('#relatorio .cl-copia'); if (copia) atualizarCopia(copia);
    document.querySelectorAll('#relatorio .cl-doc').forEach((d) => import('/js/pdf-paginas.js?v=20261214a').then((m) => m.mostrarPdf(d, d.dataset.url, Boolean(d.dataset.img))));
    const cartaoRev = $('#relatorio .cl-entrega[data-entrega]'); if (cartaoRev && e?.estado === 'pendente') restaurarRascunho(cartaoRev);
    return;
  }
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
  const blog = d.blog ? blogHtml(d.blog, verSite || d.blog.site, false) : '';
  $('#relatorio').innerHTML = antes + `<div id="numeros"></div>` + relatorio(d, { lingua: 'pt', comparar: dias !== 'max', depois: pedidos + blog + (d.contratos ? contratosHtml(d.contratos) : '') });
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

ligarBlog($('#relatorio'), async (msg) => { await carregar(); document.querySelector('#blog')?.scrollIntoView({ block: 'start' }); if (msg) mostrarAviso(msg); });
function mostrarAviso(msg, secao = '#blog') { const p = document.createElement('p'); p.className = 'cl-dica cl-blog-aviso'; p.textContent = msg; document.querySelector(secao + ' .cl-bloco__cab')?.after(p); setTimeout(() => p.remove(), 8000); }
ligarContratos($('#relatorio'), async (msg) => { await carregar(); document.querySelector('#contratos')?.scrollIntoView({ block: 'start' }); if (msg) mostrarAviso(msg, '#contratos'); });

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
async function responder(cartao, estado, assinatura) {
  cartao.querySelectorAll('button').forEach((b) => { b.disabled = true; });
  try {
    await api('entrega/' + encodeURIComponent(cartao.dataset.entrega), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ estado, assinatura }) });
    // Pequena celebração antes de redesenhar: o cartão vira "etapa finalizada".
    cartao.dataset.estado = 'aprovada';
    cartao.querySelector('.cl-ent__decisao').innerHTML = `<div class="cl-ent__ok cl-ent__ok--novo">${CHECK}<p><b>Etapa finalizada</b><small>Aprovação registrada. Obrigado!</small></p></div>`;
    await new Promise((r) => setTimeout(r, matchMedia('(prefers-reduced-motion: reduce)').matches ? 300 : 1900));
    await carregar();
  } catch (err) { alert('Não deu para enviar: ' + err.message); cartao.querySelectorAll('button').forEach((b) => { b.disabled = false; }); }
}
const passo = (cartao, qual) => cartao.querySelectorAll('[data-passo]').forEach((x) => { x.hidden = x.dataset.passo !== qual; });

/* Comprovante: documento com os dados da aprovação e a assinatura; dá para imprimir ou salvar em PDF. */
function abrirComprovante(e) {
  const a = e.assinatura, d = document.createElement('dialog');
  const quando = new Date(a.em || e.respondidaEm);
  d.className = 'cl-comp';
  d.innerHTML = `<article class="cl-comp__doc">
    <header><span class="cl-comp__selo">${ico('check')}</span><div><small>Samuel Freire</small><h3>Comprovante de aprovação</h3></div></header>
    <dl>
      <div><dt>Projeto</dt><dd>${esc($('#nome-site').textContent)}</dd></div>
      <div><dt>Entrega aprovada</dt><dd>${esc(e.titulo)}${e.versao > 1 ? ' (versão ' + e.versao + ')' : ''}</dd></div>
      ${e.etapa ? `<div><dt>Etapa finalizada</dt><dd>${esc(e.etapa)}</dd></div>` : ''}
      <div><dt>Data e hora</dt><dd>${quando.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' })} às ${quando.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</dd></div>
      <div><dt>Protocolo</dt><dd>${esc(e.id.toUpperCase())}</dd></div>
    </dl>
    <p>Declaro que analisei esta entrega e a aprovo. Com esta assinatura a etapa fica finalizada e não volta para ajustes.</p>
    <div class="cl-comp__ass">${a.tipo === 'desenho' && a.imagem ? `<img alt="Assinatura" src="${a.imagem}">` : `<span>${esc(a.nome)}</span>`}<small>${a.nome ? esc(a.nome) + ' · ' : ''}Assinado eletronicamente</small></div>
  </article>
  <div class="cl-ent__acoes"><button type="button" class="cl-btn cl-btn--cheio" data-imprimir>${ico('doc')}Salvar ou imprimir</button><button type="button" class="cl-btn" data-fechar>Fechar</button></div>`;
  document.body.append(d); d.showModal();
  d.addEventListener('click', (ev) => {
    if (ev.target.closest('[data-imprimir]')) { document.body.classList.add('cl-imprimindo'); print(); document.body.classList.remove('cl-imprimindo'); }
    if (ev.target.closest('[data-fechar]') || ev.target === d) { d.close(); d.remove(); }
  });
}
$('#relatorio').addEventListener('click', (ev) => { const b = ev.target.closest('[data-comprovante]'); if (b) abrirComprovante(comprovantes.get(b.dataset.comprovante)); });

/* ---------- Assinatura: aprovar = assinar (digitando o nome ou desenhando) ---------- */
function abrirAssinatura(cartao) {
  const d = document.createElement('dialog');
  d.className = 'cl-assina';
  d.innerHTML = `<form method="dialog">
    <span class="cl-assina__selo">${ico('check')}</span>
    <h3>Aprovar e finalizar a etapa</h3>
    <p>Ao assinar, <b>esta etapa fica aprovada e finalizada</b>. Ela não volta para ajustes e seguimos para a próxima etapa do projeto.</p>
    <div class="cl-assina__abas" role="tablist"><button type="button" data-aba="texto" aria-selected="true">Digitar</button><button type="button" data-aba="desenho" aria-selected="false">Desenhar</button></div>
    <div data-pane="texto"><input type="text" name="nome" maxlength="120" placeholder="Seu nome completo" autocomplete="name"><div class="cl-assina__previa" data-previa>Seu nome</div></div>
    <div data-pane="desenho" hidden><canvas width="520" height="180"></canvas><button type="button" class="cl-assina__limpar" data-limpar>Limpar</button></div>
    <div class="cl-ent__acoes"><button type="button" class="cl-btn cl-btn--cheio" data-assinar>${ico('check')}Assinar e aprovar</button><button type="button" class="cl-btn" data-cancelar>Cancelar</button></div>
  </form>`;
  document.body.append(d); d.showModal();
  const nome = d.querySelector('[name=nome]'), cv = d.querySelector('canvas'), g = cv.getContext('2d');
  g.lineWidth = 3; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = '#141517';
  let aba = 'texto', riscou = false, pen = null;
  nome.addEventListener('input', () => { d.querySelector('[data-previa]').textContent = nome.value || 'Seu nome'; });
  const ponto = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height]; };
  cv.addEventListener('pointerdown', (e) => { e.preventDefault(); cv.setPointerCapture(e.pointerId); pen = ponto(e); g.beginPath(); g.moveTo(...pen); g.lineTo(pen[0] + .1, pen[1]); g.stroke(); riscou = true; });
  cv.addEventListener('pointermove', (e) => { if (!pen) return; const p = ponto(e); g.beginPath(); g.moveTo(...pen); g.lineTo(...p); g.stroke(); pen = p; });
  cv.addEventListener('pointerup', () => { pen = null; });
  d.addEventListener('click', async (e) => {
    const ab = e.target.closest('[data-aba]');
    if (ab) { aba = ab.dataset.aba; d.querySelectorAll('[data-aba]').forEach((x) => x.setAttribute('aria-selected', x === ab)); d.querySelectorAll('[data-pane]').forEach((x) => { x.hidden = x.dataset.pane !== aba; }); return; }
    if (e.target.closest('[data-limpar]')) { g.clearRect(0, 0, cv.width, cv.height); riscou = false; }
    if (e.target.closest('[data-cancelar]') || e.target === d) { d.close(); d.remove(); }
    if (e.target.closest('[data-assinar]')) {
      const ass = aba === 'desenho' ? (riscou ? { tipo: 'desenho', nome: nome.value.trim(), imagem: cv.toDataURL('image/png') } : null) : (nome.value.trim() ? { tipo: 'texto', nome: nome.value.trim() } : null);
      if (!ass) return alert(aba === 'desenho' ? 'Desenhe sua assinatura no quadro.' : 'Digite seu nome para assinar.');
      d.close(); d.remove();
      responder(cartao, 'aprovada', ass);
    }
  });
  nome.focus();
}

/* ---------- Pedido de ajuste: marcar no site, comentar trecho, áudio e arquivo ----------
   Um pedido = uma rodada, com quantos pontos ela quiser. Cada ponto tem a
   região circulada (ou o trecho do texto), o que mudar por escrito, por
   áudio ou com um arquivo novo. Os pontos ficam aqui até ela enviar. */
const rascunhos = new Map();   // id da entrega -> pontos ainda não enviados
const pontosDe = (cartao) => { const k = cartao.dataset.entrega; if (!rascunhos.has(k)) rascunhos.set(k, []); return rascunhos.get(k); };
// Enquanto ela está pedindo ajustes (pontos, marcação ou caixinha abertos), a página não se redesenha sozinha.
const temRascunho = () => [...rascunhos.values()].some((l) => l.length) || Boolean(document.querySelector('.cl-pop, .cl-marca:not([hidden]), [data-passo="ajustes"]:not([hidden])'));
/* Rascunho guardado no aparelho: se ela sair, voltar, fechar o navegador ou o servidor cair, os ajustes continuam aqui. */
const CHAVE = (id) => 'cl-rascunho-' + id;
const lerArq = (f) => new Promise((ok) => { if (!f || f.size > 1048576) return ok(null); const r = new FileReader(); r.onload = () => ok({ name: f.name, type: f.type, data: r.result }); r.onerror = () => ok(null); r.readAsDataURL(f); });
async function guardarRascunho(cartao) {
  const id = cartao.dataset.entrega, pts = pontosDe(cartao), obs = cartao.querySelector('[data-obs]')?.value || '';
  if (!pts.length && !obs.trim()) { try { localStorage.removeItem(CHAVE(id)); } catch {} return; }
  const itens = [];
  for (const p of pts) itens.push({ regiao: p.regiao, traco: p.traco, trecho: p.trecho, novo: p.novo || '', parte: p.parte, texto: p.texto, arquivo: await lerArq(p.arquivo) });
  try { localStorage.setItem(CHAVE(id), JSON.stringify({ itens, obs, em: Date.now() })); } catch {}
}
async function restaurarRascunho(cartao) {
  let r; try { r = JSON.parse(localStorage.getItem(CHAVE(cartao.dataset.entrega)) || 'null'); } catch {}
  if (!r || pontosDe(cartao).length) return;
  for (const i of r.itens || []) {
    let arquivo = null;
    if (i.arquivo) { try { const b = await (await fetch(i.arquivo.data)).blob(); arquivo = new File([b], i.arquivo.name, { type: i.arquivo.type }); } catch {} }
    pontosDe(cartao).push({ regiao: i.regiao, traco: i.traco, trecho: i.trecho, novo: i.novo, parte: i.parte, texto: i.texto, arquivo });
  }
  const obs = cartao.querySelector('[data-obs]'); if (obs && r.obs) { obs.value = r.obs; abrirObs(cartao); }
  if (!cartao.classList.contains('cl-copia') && pontosDe(cartao).length) passo(cartao, 'ajustes');
  listaDePontos(cartao);
}
const tempo = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const NS = 'http://www.w3.org/2000/svg';

function listaDePontos(cartao) {
  const l = pontosDe(cartao);
  cartao.querySelector('.cl-aj__lista').innerHTML = l.map((p, n) => `<li data-n="${n}"><span class="cl-aj__n">${n + 1}</span>
    <div><b>${p.trecho ? '“' + esc(p.trecho.length > 160 ? p.trecho.slice(0, 160) + '…' : p.trecho) + '”' : p.regiao ? 'Parte marcada no site' : 'Comentário geral'}</b>${p.novo ? `<span><em>Trocar por:</em> ${esc(p.novo)}</span>` : p.texto ? `<span>${esc(p.texto)}</span>` : ''}
    ${p.arquivo?.type?.startsWith('image/') ? `<img class="cl-aj__img" alt="" src="${URL.createObjectURL(p.arquivo)}">` : ''}<small>${[p.parte && esc(p.parte), p.arquivo && esc(p.arquivo.name)].filter(Boolean).join(' · ')}</small></div>
    <button type="button" class="cl-aj__x" data-remover-ponto>Remover</button></li>`).join('');
  guardarRascunho(cartao);
  if (cartao.classList.contains('cl-copia')) return atualizarCopia(cartao);
  const b = cartao.querySelector('[data-enviar-ajustes]');
  b.disabled = !l.length;
  b.textContent = l.length > 1 ? `Enviar pedido de ajuste (${l.length} pontos)` : 'Enviar pedido de ajuste';
}

/* Copy: o texto ganha as marcas dos trechos já comentados; o rodapé troca entre aprovar e enviar. */
const arqsObs = (cartao) => (cartao._arqsObs ||= []);
const temObs = (cartao) => Boolean(cartao.querySelector('[data-obs]')?.value.trim() || arqsObs(cartao).length);
function listaArqsObs(cartao) {
  cartao.querySelector('.cl-obs__lista').innerHTML = arqsObs(cartao).map((f, n) => `<li><span>${esc(f.name)}</span><button type="button" data-obs-tirar="${n}">Tirar</button></li>`).join('');
  atualizarCopia(cartao);
}
function atualizarCopia(cartao) {
  const l = pontosDe(cartao), obs = temObs(cartao), total = l.length + (obs ? 1 : 0);
  const alvo = cartao.querySelector('[data-texto]');
  const t = textos.get(cartao.dataset.entrega) || '';
  // Marcas de destaque (**) não aparecem na tela: busca o trecho no texto sem elas e volta para as posições originais.
  const plano = []; let tp = '';
  for (let i = 0; i < t.length; i++) { if (t[i] === '*' && t[i + 1] === '*') { i++; continue; } plano.push(i); tp += t[i]; }
  const marcas = [];
  l.forEach((p, n) => { const k = p.trecho ? tp.indexOf(p.trecho) : -1; if (k >= 0) marcas.push({ i: plano[k], f: plano[k + p.trecho.length - 1] + 1, n }); });
  const pedaco = (de, ate) => {   // texto de..ate com as marcas que caem nele
    let h = '', pos = de;
    for (const m of marcas.filter((m) => m.f > de && m.i < ate).sort((x, y) => x.i - y.i)) {
      const i = Math.max(m.i, pos), f = Math.min(m.f, ate); if (f <= i) continue;
      h += esc(t.slice(pos, i)) + `<mark data-n="${m.n}" tabindex="0" role="button" title="Ver este ajuste">${esc(t.slice(i, f))}${m.f <= ate ? `<sup>${m.n + 1}</sup>` : ''}</mark>`; pos = f;
    }
    h += esc(t.slice(pos, ate));
    let on = false;
    h = h.replace(/\*\*/g, () => ((on = !on) ? '<b class="cl-g">' : '</b>'));
    return on ? h + '</b>' : h;
  };
  /* Linhas com sinal no começo ganham o desenho do PDF: # página, ## seção, ### item, > rótulo (onde fica no site),
     ^ título do site, ~ nota. **destaque** vira a frase em cor da marca. */
  const TAGS = { '#': ['h2', 'cl-copia__h cl-copia__h--pag'], '##': ['h3', 'cl-copia__h cl-copia__h--sec'], '###': ['h4', 'cl-copia__h cl-copia__h--item'], '>': ['p', 'cl-rot'], '^': ['p', 'cl-tit'], '~': ['p', 'cl-nota'] };
  let html = '';
  for (const b of t.matchAll(/[^\n]+(?:\n[^\n]+)*/g)) {
    const txt = b[0], s = b.index, h = /^(#{1,3}|>|\^|~)\s+/.exec(txt);
    const caps = !h && !txt.includes('\n') && txt.length <= 60 && txt === txt.toUpperCase() && /[A-ZÀ-Ú]/.test(txt) && !/[.!?:]$/.test(txt);
    if (h) { const [tag, cls] = TAGS[h[1]]; html += `<${tag} class="${cls}">${pedaco(s + h[0].length, s + txt.length)}</${tag}>`; }
    else if (caps) html += `<h2 class="cl-copia__h">${pedaco(s, s + txt.length)}</h2>`;
    else html += `<p>${pedaco(s, s + txt.length)}</p>`;
  }
  if (alvo) alvo.innerHTML = html;
  cartao.querySelector('[data-lista-tit]').hidden = !l.length;
  cartao.querySelector('[data-cont]').textContent = total ? `${total} ${total > 1 ? 'ajustes marcados' : 'ajuste marcado'}` : 'Nenhum ajuste marcado';
  cartao.querySelector('[data-aprovar-copia]').hidden = total > 0;
  const b = cartao.querySelector('[data-enviar-ajustes]');
  b.hidden = !total; b.disabled = !total;
  b.innerHTML = ico('enviar') + (total > 1 ? `Enviar ${total} ajustes` : 'Enviar ajuste');
}

/* Marcação no site: a tela trava, ela circula, a caixinha abre. */
function elipse(svg, r, rect, n, fraco, traco) {
  const g = document.createElementNS(NS, 'g');
  g.setAttribute('class', 'cl-marca__ponto' + (fraco ? ' fraco' : ''));
  const bx = r.x * rect.width, by = r.y * rect.height;
  if (traco?.length > 1) {   // o desenho exato, do jeito que ela fez
    const pts = traco.map((q) => [q[0] * rect.width, q[1] * rect.height].map((v) => v.toFixed(1)).join(',')).join(' ');
    g.innerHTML = `<polyline class="cl-marca__traco" points="${pts}"/><circle cx="${traco[0][0] * rect.width}" cy="${traco[0][1] * rect.height}" r="11"/><text x="${traco[0][0] * rect.width}" y="${traco[0][1] * rect.height + 4}" text-anchor="middle">${n}</text>`;
  } else {
    const cx = (r.x + r.w / 2) * rect.width, cy = (r.y + r.h / 2) * rect.height;
    g.innerHTML = `<ellipse cx="${cx}" cy="${cy}" rx="${Math.max(10, r.w * rect.width / 2)}" ry="${Math.max(10, r.h * rect.height / 2)}"/><circle cx="${bx}" cy="${by}" r="11"/><text x="${bx}" y="${by + 4}" text-anchor="middle">${n}</text>`;
  }
  svg.append(g);
}
function abrirMarca(cartao) {
  const marca = cartao.querySelector('.cl-marca'); if (!marca) return;
  const svg = marca.querySelector('svg');
  marca.hidden = false;
  svg.replaceChildren();
  const rect = svg.getBoundingClientRect();
  pontosDe(cartao).forEach((p, n) => p.regiao && elipse(svg, p.regiao, rect, n + 1, true, p.traco));
  modoSite(cartao, 'circular');
  cartao.querySelector('.cl-ent__tela').scrollIntoView({ block: 'center', behavior: 'smooth' });
}
const fecharMarca = (cartao) => { const m = cartao?.querySelector('.cl-marca'); if (m) m.hidden = true; modoSite(cartao, 'navegar'); };
function modoSite(cartao, modo) { cartao?.querySelectorAll('[data-modo]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.modo === modo)); }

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
  const toque = x1 - x0 < 24 && y1 - y0 < 24;   // toque simples: círculo padrão
  if (toque) { const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2; x0 = cx - 34; x1 = cx + 34; y0 = cy - 34; y1 = cy + 34; }
  x0 = Math.max(0, x0 - 6); y0 = Math.max(0, y0 - 6); x1 = Math.min(r.width, x1 + 6); y1 = Math.min(r.height, y1 + 6);
  const regiao = { x: x0 / r.width, y: y0 / r.height, w: (x1 - x0) / r.width, h: (y1 - y0) / r.height, vw: Math.round(r.width), vh: Math.round(r.height) };
  // o traço exato (até 400 pontos, em fração da tela)
  const passo = Math.max(1, Math.ceil(pts.length / 400));
  const traco = toque ? null : pts.filter((_, k) => k % passo === 0 || k === pts.length - 1).map((p) => [+(Math.min(1, Math.max(0, p[0] / r.width))).toFixed(4), +(Math.min(1, Math.max(0, p[1] / r.height))).toFixed(4)]);
  const cartao = svg.closest('.cl-entrega');
  elipse(svg, regiao, r, pontosDe(cartao).length + 1, false, traco);
  abrirPop(cartao, { regiao, traco });
});

/* A caixinha do ajuste: texto, áudio e arquivo, tudo no mesmo lugar. */
let pop = null;
function abrirPop(cartao, base) {
  fecharPop();
  const el = document.createElement('div');
  el.className = 'cl-pop'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Contar o ajuste');
  const editar = base.modo === 'editar';
  el.innerHTML = `<p class="cl-pop__tit">${editar ? 'Editar este trecho' : base.trecho ? 'Comentar este trecho' : base.regiao ? 'Ajuste na parte marcada' : 'Comentário geral'}</p>
    ${base.trecho && !editar ? '<q class="cl-pop__trecho">' + esc(base.trecho.length > 160 ? base.trecho.slice(0, 160) + '…' : base.trecho) + '</q>' : ''}
    <label>${editar ? 'Escreva como deve ficar' : 'O que você quer mudar?'}<textarea rows="3" maxlength="2000" placeholder="${transcricao && !editar ? 'Escreva aqui o seu comentário, ou toque em Falar.' : 'Escreva aqui o seu comentário'}">${editar ? esc(base.trecho) : ''}</textarea></label>
    <div class="cl-pop__itens"></div>
    <div class="cl-pop__rodape">
      <div class="cl-pop__midia">
        ${transcricao && navigator.mediaDevices && !editar ? `<button type="button" class="cl-btn" data-gravar>${MIC}<span>Falar</span></button>` : ''}
        <label class="cl-btn">${CLIPE}<span>Anexar imagem</span><input type="file" hidden accept="image/*,.pdf"></label>
      </div>
      <div class="cl-ent__acoes"><button type="button" class="cl-btn cl-btn--cheio" data-pop-salvar>Salvar</button><button type="button" class="cl-btn" data-pop-cancelar>Cancelar</button></div>
    </div>`;;
  document.body.append(el);
  pop = { el, cartao, base, arquivo: null, rec: null, relogio: 0, ocupado: false };
  const ta = el.querySelector('textarea'); ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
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
  if (pop.base.modo === 'editar') {
    if (!texto || texto === pop.base.trecho.trim()) return alert('Altere o texto para salvar a edição.');
    pontosDe(pop.cartao).push({ regiao: null, trecho: pop.base.trecho, novo: texto, parte: '', texto: '', arquivo: pop.arquivo });
    const cartao = pop.cartao; fecharPop(); return listaDePontos(cartao);
  }
  if (!texto && !pop.arquivo) return alert('Escreva o ajuste, fale ou anexe um arquivo.');
  pontosDe(pop.cartao).push({ regiao: pop.base.regiao || null, traco: pop.base.traco || null, trecho: pop.base.trecho || '', parte: pop.el.querySelector('[name=parte]')?.value.trim() || '', texto, arquivo: pop.arquivo });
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
function abrirObs(cartao) { cartao.querySelector('.cl-obs__campo').hidden = false; cartao.querySelector('[data-obs-abrir]').hidden = true; }
$('#relatorio').addEventListener('change', (e) => {
  if (!e.target.matches('[data-obs-arq]')) return;
  const k = e.target.closest('.cl-copia'); arqsObs(k).push(...e.target.files); e.target.value = ''; listaArqsObs(k);
});
document.addEventListener('change', (e) => {
  if (!pop || !e.target.matches('.cl-pop input[type=file]')) return;
  const f = e.target.files[0]; if (!f) return;
  pop.arquivo = f; itensDoPop();
});
addEventListener('keydown', (e) => { if (e.key === 'Escape') fecharPop(); });

/* Tocou num trecho marcado: mostra o ajuste, com opção de remover. */
let ver = null;
const fecharVer = () => { ver?.remove(); ver = null; };
function abrirVer(m) {
  fecharVer();
  const cartao = m.closest('.cl-entrega'), n = Number(m.dataset.n), p = pontosDe(cartao)[n]; if (!p) return;
  const r = m.getBoundingClientRect();
  ver = document.createElement('div'); ver.className = 'cl-ver';
  ver.innerHTML = `<p class="cl-ver__tit"><span class="cl-aj__n">${n + 1}</span>${p.novo ? 'Edição' : 'Comentário'}</p>
    <p class="cl-ver__txt">${p.novo ? '<em>Trocar por:</em> ' + esc(p.novo) : esc(p.texto)}</p>
    ${p.arquivo?.type?.startsWith('image/') ? `<img class="cl-aj__img" alt="" src="${URL.createObjectURL(p.arquivo)}">` : ''}
    <div class="cl-ent__acoes"><button type="button" class="cl-btn cl-btn--suave" data-ver-remover>Remover</button><button type="button" class="cl-btn" data-ver-fechar>Fechar</button></div>`;
  document.body.append(ver);
  const h = ver.offsetHeight, w = ver.offsetWidth;
  ver.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px';
  ver.style.top = (r.bottom + h + 16 < innerHeight ? r.bottom + 8 : Math.max(8, r.top - h - 8)) + 'px';
  ver.dataset.n = n; ver._cartao = cartao;
}
document.addEventListener('click', (e) => {
  const m = e.target.closest('.cl-copia mark[data-n]');
  if (m) { abrirVer(m); return; }
  if (!ver) return;
  if (e.target.closest('[data-ver-remover]')) { const c = ver._cartao; pontosDe(c).splice(Number(ver.dataset.n), 1); fecharVer(); listaDePontos(c); return; }
  if (e.target.closest('[data-ver-fechar]') || !ver.contains(e.target)) fecharVer();
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') fecharVer(); if (e.key === 'Enter' && e.target.matches?.('.cl-copia mark[data-n]')) abrirVer(e.target); });

/* Selecionou um trecho: aparece a barrinha com Comentar e Editar. */
const barraSel = document.createElement('div');
barraSel.className = 'cl-selbar'; barraSel.hidden = true;
barraSel.innerHTML = `<button type="button" data-sel="comentar">${ico('nota')}Comentar</button><button type="button" data-sel="editar">${ico('editar')}Editar</button>`;
document.body.append(barraSel);
let trechoSel = null;
document.addEventListener('selectionchange', () => {
  const s = getSelection(), papel = s.anchorNode?.parentElement?.closest('.cl-ent__papel');
  const cartao = papel?.closest('.cl-entrega');
  if (!papel || s.isCollapsed || !cartao?.querySelector('[data-passo="ajustes"]:not([hidden])') || !papel.contains(s.focusNode)) { barraSel.hidden = true; return; }
  const r = s.getRangeAt(0).getBoundingClientRect();
  trechoSel = { cartao, trecho: s.toString().trim().slice(0, 600) };
  barraSel.hidden = false;
  const alto = r.top > 70;
  barraSel.style.top = (alto ? r.top - 50 : Math.min(innerHeight - 56, r.bottom + 10)) + 'px';
  barraSel.style.left = Math.max(8, Math.min(innerWidth - 220, r.left + r.width / 2 - 100)) + 'px';
});
barraSel.addEventListener('pointerdown', (e) => e.preventDefault());
barraSel.addEventListener('click', (e) => {
  const b = e.target.closest('[data-sel]'); if (!b || !trechoSel) return;
  barraSel.hidden = true;
  abrirPop(trechoSel.cartao, { trecho: trechoSel.trecho, modo: b.dataset.sel });
  getSelection().removeAllRanges();
});

/* Antes de mandar: confirmar uma vez, ciente de que fecha a rodada. */
function confirmarEnvio(cartao) {
  const e = comprovantes.get(cartao.dataset.entrega) || {}, rodada = (e.ajustesUsados || 0) + 1, total = e.rodadas || 3, resta = total - rodada;
  const n = pontosDe(cartao).length + (temObs(cartao) ? 1 : 0);
  const d = document.createElement('dialog'); d.className = 'cl-assina';
  d.innerHTML = `<form method="dialog">
    <span class="cl-assina__selo cl-assina__selo--aviso">${ico('enviar')}</span>
    <h3>Enviar o pedido de ajuste?</h3>
    <p>Você tem certeza? Ao enviar, <b>${rodada === 1 ? 'a 1ª rodada' : 'a ' + rodada + 'ª rodada'} de ajustes é concluída</b> com ${n} ${n === 1 ? 'ajuste' : 'ajustes'}. Depois de enviado, não dá para mudar. ${resta > 0 ? `Ainda restam ${resta} ${resta === 1 ? 'rodada' : 'rodadas'}.` : '<b>Esta é a última rodada.</b>'}</p>
    <div class="cl-ent__acoes"><button type="button" class="cl-btn cl-btn--cheio" data-sim>${ico('enviar')}Sim, enviar</button><button type="button" class="cl-btn" data-nao>Voltar e revisar</button></div>
  </form>`;
  document.body.append(d); d.showModal();
  d.addEventListener('click', (ev) => {
    if (ev.target.closest('[data-nao]') || ev.target === d) { d.close(); d.remove(); }
    if (ev.target.closest('[data-sim]')) { d.close(); d.remove(); enviarAjustes(cartao); }
  });
}

async function enviarAjustes(cartao) {
  const obs = cartao.querySelector('[data-obs]')?.value.trim(), fa = arqsObs(cartao);
  const extras = obs || fa.length ? (fa.length ? fa : [null]).map((f, k) => ({ regiao: null, trecho: '', parte: 'Observações finais', texto: k ? '' : (obs || ''), arquivo: f })) : [];
  const pts = [...pontosDe(cartao), ...extras];
  if (!pts.length) return;
  const total = pts.reduce((n, p) => n + (p.arquivo?.size || 0), 0);
  if (total > 550 * 1048576) return alert('Os arquivos passam de 550 MB juntos. Mande em duas vezes.');
  const fd = new FormData();
  fd.append('dados', JSON.stringify({ itens: pts.map(({ regiao, traco, trecho, parte, texto, novo }) => ({ regiao, traco, trecho, parte, texto, novo })) }));
  pts.forEach((p, n) => { if (p.arquivo) fd.append('arquivo-' + n, p.arquivo, p.arquivo.name); });
  cartao.querySelectorAll('button').forEach((b) => { b.disabled = true; });
  try {
    const r = await fetch('/cliente/api/entrega/' + encodeURIComponent(cartao.dataset.entrega) + '/ajustes', { method: 'POST', body: fd });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.erro || 'Algo deu errado.');
    rascunhos.delete(cartao.dataset.entrega);
    try { localStorage.removeItem(CHAVE(cartao.dataset.entrega)); } catch {}
    await carregar();
  } catch (err) { alert('Não deu para enviar: ' + err.message); cartao.querySelectorAll('button').forEach((b) => { b.disabled = false; }); listaDePontos(cartao); }
}

$('#relatorio').addEventListener('click', (e) => {
  const cartao = e.target.closest('.cl-entrega'); if (!cartao) return;
  if (e.target.closest('[data-ajustes]')) { passo(cartao, 'ajustes'); listaDePontos(cartao); }
  if (e.target.closest('[data-aprovar]')) passo(cartao, 'confirmar');
  if (e.target.closest('[data-aprovar-copia]')) abrirAssinatura(cartao);
  if (e.target.closest('[data-voltar]')) passo(cartao, 'inicio');
  if (e.target.closest('[data-confirmar]')) abrirAssinatura(cartao);
  if (e.target.closest('[data-marcar]')) abrirMarca(cartao);
  const md = e.target.closest('[data-modo]'); if (md) { if (md.dataset.modo === 'circular') abrirMarca(cartao); else fecharMarca(cartao); }
  if (e.target.closest('[data-marca-cancelar]')) fecharMarca(cartao);
  if (e.target.closest('[data-comentar-geral]')) abrirPop(cartao, {});
  if (e.target.closest('[data-obs-abrir]')) { abrirObs(cartao); cartao.querySelector('[data-obs]').focus(); }
  const ot = e.target.closest('[data-obs-tirar]'); if (ot) { arqsObs(cartao).splice(Number(ot.dataset.obsTirar), 1); listaArqsObs(cartao); }
  if (e.target.closest('[data-enviar-ajustes]')) confirmarEnvio(cartao);
  const x = e.target.closest('[data-remover-ponto]');
  if (x) { pontosDe(cartao).splice(Number(x.closest('li').dataset.n), 1); listaDePontos(cartao); }
});

$('#relatorio').addEventListener('input', (e) => { if (e.target.matches('[data-obs]')) { const k = e.target.closest('.cl-copia'); atualizarCopia(k); guardarRascunho(k); } });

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
$('#fechar-menu').addEventListener('click', () => document.body.classList.remove('cl-menu-aberto'));
document.addEventListener('click', (e) => { if (document.body.classList.contains('cl-menu-aberto') && !e.target.closest('.cl-lado, #abrir-menu')) document.body.classList.remove('cl-menu-aberto'); });
