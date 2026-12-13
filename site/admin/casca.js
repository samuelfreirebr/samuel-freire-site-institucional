/* ============================================================
   Casca do painel: o menu lateral fixo que toda tela de /admin
   (e a prospecção) carrega, no estilo do studio-admin. Cada página
   continua com a própria barra do topo (.topo); a casca só põe o
   menu ao lado e um botão para abrir o menu no celular.

   O menu é fixo e a página só ganha um recuo à esquerda: assim a
   rolagem continua sendo a da página, como as telas esperam.
   ============================================================ */

import { ico } from './icones.js';

const MENU = [
  { titulo: 'Menu', itens: [
    { nome: 'Início', href: '/admin/', ico: 'inicio' },
    { nome: 'Visão geral', href: '/admin/crm/', ico: 'painel' },
    { nome: 'Tarefas', href: '/admin/crm/#tarefas', ico: 'tarefas', n: 'tarefas' },
    { nome: 'Calendário', href: '/admin/crm/#calendario', ico: 'calendario' },
    { nome: 'Leads', href: '/admin/crm/#leads', ico: 'leads', n: 'leads' },
    { nome: 'Clientes', href: '/admin/crm/#clientes', ico: 'clientes', tambem: '/admin/crm/cliente/' },
  ] },
  { titulo: 'Trabalho', itens: [
    { nome: 'Propostas', href: '/admin/propostas/', ico: 'proposta' },
    { nome: 'Formulários', href: '/admin/formularios/', ico: 'formulario', tambem: '/admin/perguntas/', n: 'formularios' },
    { nome: 'Contratos', href: '/admin/contratos/', ico: 'contrato' },
    { nome: 'Faturas', href: '/admin/faturas/', ico: 'fatura' },
  ] },
  { titulo: 'Outros', itens: [
    { nome: 'Editar site', href: '/admin/site/', ico: 'site' },
    { nome: 'Prospecção', href: '/prospeccao/', ico: 'prospeccao' },
    { nome: 'Métricas dos clientes', href: '/admin/metricas/', ico: 'situacao' },
    { nome: 'Cofre', href: '/admin/cofre/', ico: 'cofre' },
  ] },
];

// O item ativo é o do endereço atual; no CRM, a aba (#tarefas...) decide.
function ativo(item) {
  const [caminho, aba = ''] = item.href.split('#');
  if (item.tambem && location.pathname.startsWith(item.tambem)) return true;
  if (location.pathname !== caminho) return false;
  return caminho !== '/admin/crm/' || location.hash.slice(1) === aba;
}

const lerLocal = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const gravarLocal = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
const saudacao = () => { const h = new Date().getHours(); return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'; };

function montar() {
  const nav = document.createElement('aside');
  nav.className = 'casca';
  nav.setAttribute('aria-label', 'Menu do painel');
  const fechados = new Set((lerLocal('casca-fechados') || '').split(',').filter(Boolean));
  nav.innerHTML = `
    <div class="casca__cab">
      <a class="casca__marca" href="/admin/"><img src="/img/favicon.png" alt=""><span><b>Samuel <i>Freire</i></b><small data-ico="cadeado">Painel interno <em>Admin</em></small></span></a>
      <button class="casca__recolher" type="button" data-recolher aria-label="Recolher o menu" title="Recolher o menu"></button>
      <button class="casca__x" type="button" aria-label="Fechar o menu" title="Fechar o menu"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
    </div>
    <div class="casca__ola">
      <p class="casca__trilha"><a href="/admin/">Painel</a><span data-trilha></span></p>
      <p class="casca__boas">${saudacao()},<br>Samuel <span aria-hidden="true">👋</span></p>
    </div>
    <nav class="casca__nav">${MENU.map((g) => `
      <div class="casca__grupo"${fechados.has(g.titulo) ? ' data-fechado' : ''}>
        <button class="casca__titulo" type="button" data-grupo="${g.titulo}" aria-expanded="${!fechados.has(g.titulo)}">${g.titulo}</button>
        <div class="casca__itens">${g.itens.map((i) => `<a class="casca__item" href="${i.href}" data-ico="${i.ico}" title="${i.nome}"><span>${i.nome}</span>${i.n ? `<b class="casca__n" data-n="${i.n}" hidden></b>` : ''}</a>`).join('')}</div>
      </div>`).join('')}
    </nav>
    <div class="casca__eu">
      <img src="/img/favicon.png" alt="">
      <span><b>Samuel Freire</b><small>samuelfreire.com.br</small></span>
      <button class="casca__mais" type="button" popovertarget="casca-menu" aria-label="Mais opções" title="Mais opções"></button>
      <div class="casca__menu" id="casca-menu" popover>
        <button class="casca__item" type="button" data-avisos hidden title="Avisos no celular"><span>Avisos no celular</span></button>
        <a class="casca__item" href="/" target="_blank" rel="noopener" data-ico="externo"><span>Ver o site</span></a>
        <button class="casca__item" type="button" data-sair data-ico="sair"><span>Sair</span></button>
      </div>
    </div>`;
  nav.querySelectorAll('[data-ico]').forEach((el) => el.prepend(ico(el.dataset.ico)));
  nav.querySelector('[data-recolher]').append(ico('recolher'));
  nav.querySelector('.casca__mais').append(ico('pontos'));
  nav.querySelectorAll('.casca__titulo').forEach((b) => b.append(ico('chevron')));
  document.body.prepend(nav);
  document.body.classList.add('com-casca');

  // Grupos abrem e fecham pelo título (MENU, TRABALHO, OUTROS). Fica guardado.
  nav.querySelectorAll('[data-grupo]').forEach((b) => b.addEventListener('click', () => {
    const g = b.closest('.casca__grupo'), fechar = !g.hasAttribute('data-fechado');
    g.toggleAttribute('data-fechado', fechar);
    b.setAttribute('aria-expanded', String(!fechar));
    if (fechar) fechados.add(b.dataset.grupo); else fechados.delete(b.dataset.grupo);
    gravarLocal('casca-fechados', [...fechados].join(','));
  }));

  // Recolher: o menu fica só com os ícones. A escolha fica guardada neste navegador.
  document.body.classList.toggle('casca-recolhida', lerLocal('casca-recolhida') === '1');
  nav.querySelector('[data-recolher]').onclick = () => {
    const agora = !document.body.classList.contains('casca-recolhida');
    document.body.classList.toggle('casca-recolhida', agora);
    gravarLocal('casca-recolhida', agora ? '1' : '0');
    document.activeElement?.blur();   // sem foco preso, o menu recolhe assim que o mouse sai
  };

  const marcar = () => {
    let atual = null;
    nav.querySelectorAll('.casca__nav .casca__item').forEach((a) => {
      const item = MENU.flatMap((g) => g.itens).find((i) => i.href === a.getAttribute('href'));
      const sim = ativo(item);
      a.toggleAttribute('aria-current', sim);
      if (sim) atual = item;
    });
    // Trilha: Painel › página. A ficha do cliente leva o nome dele, que a página põe no #topo-nome.
    const nome = document.querySelector('#topo-nome')?.textContent;
    nav.querySelector('[data-trilha]').textContent = atual ? ` › ${atual.nome}${nome && atual.tambem ? ' › ' + nome : ''}` : '';
  };
  marcar();
  addEventListener('hashchange', marcar);
  const tn = document.querySelector('#topo-nome');
  if (tn) new MutationObserver(marcar).observe(tn, { childList: true, characterData: true, subtree: true });

  nav.querySelector('[data-sair]').onclick = async () => {
    await fetch('/api/sair', { method: 'POST' });
    location.replace('/admin/entrar');
  };

  montarTopo();
  pilulaDoMenu(nav);
  ligarNotificacoes();
  agruparAcoes();
  avisosNoCelular(nav.querySelector('[data-avisos]'));
  contadores(nav);
  nav.addEventListener('click', (e) => { if (e.target.closest('a')) document.body.classList.remove('casca-aberta'); });
  nav.querySelector('.casca__x').onclick = () => document.body.classList.remove('casca-aberta');
  // Clique fora do menu (na área escurecida) fecha.
  document.addEventListener('click', (e) => { if (!e.target.closest('.casca, .casca__abrir')) document.body.classList.remove('casca-aberta'); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') document.body.classList.remove('casca-aberta'); });
}

/* Barra de cima, fixa: botão do menu (celular), a busca em
   formato de pílula, colada à esquerda, e, na ponta, o sino. */
function montarTopo() {
  const topo = document.querySelector('.topo');
  if (!topo) return;
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'casca__abrir';
  b.setAttribute('aria-label', 'Abrir o menu');
  b.append(ico('menu'));
  b.onclick = () => document.body.classList.toggle('casca-aberta');
  topo.prepend(b);
  if (!topo.querySelector('.crm-buscar')) buscaEmTodaTela(topo);
  const busca = topo.querySelector('.crm-buscar');
  if (busca) {
    busca.innerHTML = '';
    busca.append(ico('busca'));
    busca.insertAdjacentHTML('beforeend', '<span>Buscar em todo o painel…</span><kbd>Ctrl K</kbd>');
    topo.querySelector('h1')?.after(busca);   // a busca vem logo depois do título, no meio
  }
}

/* Bolinhas laranja do menu: tarefas atrasadas ou de hoje, leads para
   falar e formulários sem resposta. */
async function contadores(nav) {
  const hoje = new Date().toLocaleDateString('en-CA');
  const [crm, forms] = await Promise.all([buscar('/api/crm'), buscar('/api/formularios')]);
  const clientes = (crm?.clientes || []).filter((c) => c.etapa !== 'encerrado');
  const n = {
    tarefas: clientes.flatMap((c) => c.atividades || []).filter((t) => t.estado !== 'feita' && t.prazo && t.prazo <= hoje).length,
    leads: clientes.filter((c) => !c.interno && ['lead', 'proposta', 'followup', 'assinatura'].includes(c.etapa) && c.proximoContato && c.proximoContato <= hoje).length,
    formularios: (forms?.formularios || []).filter((f) => !f.respondidoEm).length,
  };
  nav.querySelectorAll('[data-n]').forEach((b) => {
    const v = n[b.dataset.n] || 0;
    b.hidden = !v;
    b.textContent = v > 9 ? '9+' : v;
  });
}

/* ---------- Notificações ----------
   O sino conta o que aconteceu desde a última vez que foi aberto neste
   navegador: proposta vista, formulário aberto ou respondido. Ao abrir,
   mostra isso, as visitas do site e as tarefas atrasadas, de hoje e de
   amanhã (do painel e do ClickUp). */
const NOTIF_TXT = {
  'proposta-aberta': (n) => `${n} abriu a proposta`,
  'proposta-voltou': (n) => `${n} voltou a ver a proposta`,
  'formulario-aberta': (n) => `${n} abriu o formulário`,
  'formulario-voltou': (n) => `${n} voltou ao formulário`,
  'formulario-respondido': (n) => `${n} respondeu o formulário`,
};
const lerVisto = () => { try { return localStorage.getItem('notif-visto') || ''; } catch (e) { return ''; } };
const escH = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const diaLocal = (soma = 0) => new Date(Date.now() + soma * 864e5).toLocaleDateString('en-CA');
function haQuanto(iso) {
  const min = Math.round((Date.now() - new Date(iso)) / 60000);
  if (min < 60) return min <= 1 ? 'agora' : `há ${min} min`;
  if (min < 1440) return `há ${Math.round(min / 60)} h`;
  return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}
const buscar = (u) => fetch(u).then((r) => (r.ok ? r.json() : null)).catch(() => null);

function linhaEvento(e, visto) {
  return `<li${e.quando > visto ? ' class="novo"' : ''}><a href="${escH(e.link)}"><b>${escH((NOTIF_TXT[e.tipo] || ((x) => x))(e.titulo))}</b><small>${haQuanto(e.quando)}</small></a></li>`;
}

/* Sino na barra do topo: bolinha com o número do que é novo. Clicar
   abre uma janelinha logo abaixo; clicar fora fecha (popover nativo). */
function ligarNotificacoes() {
  const topo = document.querySelector('.topo');
  if (!topo) return;
  const sino = document.createElement('button');
  sino.type = 'button';
  sino.className = 'sino';
  sino.setAttribute('aria-label', 'Notificações');
  sino.title = 'Notificações';
  sino.setAttribute('popovertarget', 'notif');
  sino.append(ico('sino'));
  sino.insertAdjacentHTML('beforeend', '<b class="sino__n" hidden></b>');
  topo.append(sino);
  const n = sino.querySelector('.sino__n');

  const caixa = document.createElement('div');
  caixa.id = 'notif';
  caixa.className = 'notif';
  caixa.popover = 'auto';
  caixa.setAttribute('aria-label', 'Notificações');
  document.body.append(caixa);

  const contar = (d) => {
    const visto = lerVisto(), novos = (d?.eventos || []).filter((e) => e.quando > visto);
    n.hidden = !novos.length; n.textContent = novos.length > 9 ? '9+' : novos.length;
    return novos;
  };

  // Ao entrar só acende a bolinha do sino; a janela abre apenas no clique.
  buscar('/api/novidades').then(contar);

  // A janelinha abre logo abaixo do sino, mesmo quando a barra do topo quebra em duas linhas.
  caixa.addEventListener('beforetoggle', (ev) => { if (ev.newState === 'open') caixa.style.top = sino.getBoundingClientRect().bottom + 8 + 'px'; });
  caixa.addEventListener('toggle', async (ev) => {
    if (ev.newState !== 'open') return;
    caixa.innerHTML = '<header class="notif__topo"><b>Notificações</b></header><p class="vazio">Carregando…</p>';
    const [nov, crm, cu] = await Promise.all([buscar('/api/novidades'), buscar('/api/crm'), buscar('/api/clickup')]);
    const visto = lerVisto(), hoje = diaLocal(), amanha = diaLocal(1);
    const tarefas = [
      ...(crm?.clientes || []).filter((c) => c.etapa !== 'encerrado').flatMap((c) => (c.atividades || [])
        .filter((t) => t.estado !== 'feita' && t.prazo).map((t) => ({ titulo: t.titulo, prazo: t.prazo, quem: c.interno ? 'Empresa' : c.nome, link: c.interno ? '/admin/crm/#tarefas' : `/admin/crm/cliente/#${c.id}&tarefas` }))),
      ...(cu?.tarefas || []).filter((t) => t.estado !== 'feita' && t.prazo).map((t) => ({ titulo: t.titulo, prazo: t.prazo, quem: `${t.cliente} (ClickUp)`, link: t.url })),
    ].filter((t) => t.prazo <= amanha).sort((a, b) => a.prazo.localeCompare(b.prazo));
    const grupo = (nome, lista, classe = '') => lista.length ? `<section class="notif__grupo"><h3 class="${classe}">${nome} <span>${lista.length}</span></h3><ul>${lista.map((t) => `<li><a href="${escH(t.link)}"${t.link.startsWith('http') ? ' target="_blank" rel="noopener"' : ''}><b>${escH(t.titulo)}</b><small>${escH(t.quem)}</small></a></li>`).join('')}</ul></section>` : '';
    const eventos = (nov?.eventos || []).slice(0, 20), v = nov?.visitas;
    caixa.innerHTML = `<header class="notif__topo"><b>Notificações</b>${v ? `<a href="/admin/crm/" class="notif__visitas"><b>${v.hoje}</b> visita${v.hoje === 1 ? '' : 's'} hoje · ${v.semana} em 7 dias</a>` : ''}</header>
      <div class="notif__corpo">
        <section class="notif__grupo"><h3>Novidades</h3>
          ${eventos.length ? `<ul>${eventos.map((e) => linhaEvento(e, visto)).join('')}</ul>` : '<p class="vazio">Quando um cliente abrir uma proposta ou responder um formulário, aparece aqui.</p>'}
        </section>
        ${grupo('Atrasadas', tarefas.filter((t) => t.prazo < hoje), 'atraso')}
        ${grupo('Para hoje', tarefas.filter((t) => t.prazo === hoje))}
        ${grupo('Para amanhã', tarefas.filter((t) => t.prazo === amanha))}
      </div>`;
    try { localStorage.setItem('notif-visto', new Date().toISOString()); } catch (e) {}
    contar(nov);
  });
}

/* ---------- Avisos no celular ----------
   Notificação do próprio painel (servidor/push.js): liga e desliga por
   aparelho. No iPhone só funciona com o painel aberto pelo ícone da tela
   de início (iOS 16.4 ou mais novo). */
async function avisosNoCelular(botao) {
  const suporta = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const iphone = /iPhone|iPad/.test(navigator.userAgent);
  if (!suporta && !iphone) return;
  botao.hidden = false;
  const reg = suporta ? await navigator.serviceWorker.register('/admin/sw.js', { scope: '/admin/' }).then(() => navigator.serviceWorker.ready).catch(() => null) : null;
  const sub = reg ? await reg.pushManager.getSubscription() : null;
  const ligado = !!sub && Notification.permission === 'granted';
  botao.querySelector('svg')?.remove();
  botao.prepend(ico(ligado ? 'sino' : 'sinoDesligado'));
  botao.querySelector('span').textContent = ligado ? 'Avisos no celular: ligados' : 'Avisos no celular: desligados';
  botao.setAttribute('aria-pressed', String(ligado));
  botao.title = ligado ? 'Tocar desliga os avisos neste aparelho' : 'Tocar liga os avisos neste aparelho';
  botao.onclick = async () => {
    if (!suporta || !reg) {
      const instalado = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
      return alert(instalado ? 'Este iPhone não aceita avisos de app instalado. Atualize para o iOS 16.4 ou mais novo.' : 'Para receber avisos, abra o painel pelo ícone da tela de início (no Safari: Compartilhar, Adicionar à Tela de Início).');
    }
    if (Notification.permission === 'denied') return alert('Os avisos estão bloqueados. Libere em Ajustes, Notificações, Painel.');
    const api = (u, corpo) => fetch(u, { method: corpo ? 'POST' : 'GET', headers: corpo ? { 'content-type': 'application/json' } : {}, body: corpo ? JSON.stringify(corpo) : undefined })
      .then(async (r) => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.erro || 'O servidor não respondeu.'); return d; });
    botao.disabled = true;
    try {
      if (ligado) {
        await api('/api/push/sair', { endpoint: sub.endpoint });
        await sub.unsubscribe();
      } else {
        if (await Notification.requestPermission() !== 'granted') return;
        const { chave } = await api('/api/push/chave');
        const bytes = Uint8Array.from(atob(chave.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
        const nova = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes });
        await api('/api/push/inscrever', nova.toJSON());
        await api('/api/push/teste', {});   // confirma com um aviso
      }
    } catch (e) { alert('Não deu: ' + e.message); }
    finally { botao.disabled = false; avisosNoCelular(botao); }
  };
}

/* Clicar fora de uma janela aberta (no fundo escuro) fecha a janela.
   Vale para todo <dialog> do painel: prévia lateral, tarefa, cadastro. */
document.addEventListener('click', (e) => {
  const d = e.target;
  if (!(d instanceof HTMLDialogElement) || !d.open) return;
  const r = d.getBoundingClientRect();
  const fora = e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  if (fora) d.close();
});

/* ============================================================
   Design system (sistema.css): o comportamento que vale para
   todas as telas do painel.
   ============================================================ */
const semMovimento = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* Busca (Ctrl K) também nas telas que não são do CRM: o botão em
   pílula carrega os clientes só quando é usado. */
function buscaEmTodaTela(topo) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'mini crm-buscar';
  const h1 = topo.querySelector('h1');
  if (h1) h1.after(b); else topo.prepend(b);
  let abrir = null;
  const usar = async () => {
    if (!abrir) {
      const c = await import('/admin/crm/comum.js?v=20261113c');
      const { clientes } = await c.carregarCrm();
      abrir = c.ligarBusca(() => clientes);
    }
    abrir();
  };
  b.onclick = usar;
  addEventListener('keydown', (e) => {
    if (abrir || !(e.key === 'k' && (e.metaKey || e.ctrlKey))) return;
    e.preventDefault(); usar();
  });
}

/* Ações próprias de cada tela (Salvar, Editar modelo, abas...) ficam
   juntas numa faixa: no computador ela não existe para o layout
   (display: contents); no celular vira uma linha só que rola de lado. */
function agruparAcoes() {
  const topo = document.querySelector('.topo');
  if (!topo) return;
  const fixos = ['casca__abrir', 'crm-buscar', 'sino', 'topo__criar'];
  const soltos = [...topo.children].filter((e) => e.tagName !== 'H1' && !fixos.some((c) => e.classList.contains(c)));
  if (!soltos.length) return;
  const faixa = document.createElement('div');
  faixa.className = 'topo__acoes';
  soltos[0].before(faixa);
  faixa.append(...soltos);
  // Ações demais para a largura: a busca vira só a lupa (topo--cheio) e,
  // se ainda faltar espaço, a faixa rola de lado.
  // A barra é sempre uma linha só (pedido do Samuel): se nem assim couber,
  // a faixa rola de lado e some aos poucos na ponta (data-rola).
  const sobra = () => faixa.scrollWidth > faixa.clientWidth + 1;
  const medir = () => {
    topo.classList.remove('topo--cheio');
    if (sobra()) topo.classList.add('topo--cheio');
    faixa.toggleAttribute('data-rola', sobra());
  };
  new ResizeObserver(medir).observe(topo);
  new MutationObserver(medir).observe(faixa, { childList: true, subtree: true });
}

/* Pílula preta do menu: desliza até o item da tela atual (no CRM,
   trocar de aba mostra o movimento). */
function pilulaDoMenu(nav) {
  const pilulas = [...nav.querySelectorAll('.casca__nav .casca__itens')].map((g) => {
    const p = document.createElement('span');
    p.className = 'casca__pilula';
    p.dataset.semAnim = '';
    g.prepend(p);
    return p;
  });
  const posicionar = () => pilulas.forEach((p) => {
    const item = p.parentElement.querySelector('.casca__item[aria-current]');
    p.hidden = !item;
    if (item) Object.assign(p.style, { width: item.offsetWidth + 'px', transform: `translate(${item.offsetLeft}px, ${item.offsetTop}px)` });
  });
  posicionar();
  requestAnimationFrame(() => pilulas.forEach((p) => delete p.dataset.semAnim));
  addEventListener('hashchange', posicionar);
  new ResizeObserver(posicionar).observe(nav);
}

/* Dica preta: passar o mouse em qualquer coisa com title ou data-dica
   mostra o detalhe numa caixinha preta com bico. Quando o texto da dica
   é o mesmo que já está escrito no elemento, não aparece. */
function ligarDicas() {
  const caixa = document.createElement('div');
  caixa.className = 'ds-dica';
  caixa.setAttribute('role', 'tooltip');
  document.body.append(caixa);
  let alvo = null, espera = 0;
  const esconder = () => { clearTimeout(espera); alvo = null; delete caixa.dataset.on; };
  const mostrar = (el) => {
    const txt = el.dataset.dica || el.dataset.dicaTitulo || '';
    if (!txt || txt.trim() === el.textContent.trim()) return;
    const [cab, ...resto] = txt.split('\n');
    caixa.innerHTML = resto.length ? `<b>${escH(cab)}</b>${escH(resto.join('\n'))}` : escH(cab);
    const r = el.getBoundingClientRect(), c = caixa.getBoundingClientRect();
    const x = Math.min(Math.max(r.left + r.width / 2 - c.width / 2, 8), innerWidth - c.width - 8);
    const embaixo = r.top - c.height - 12 < 8;
    caixa.toggleAttribute('data-baixo', embaixo);
    caixa.style.left = x + 'px';
    caixa.style.top = (embaixo ? r.bottom + 12 : r.top - c.height - 12) + 'px';
    caixa.style.setProperty('--bico', Math.min(Math.max(r.left + r.width / 2 - x, 14), c.width - 14) + 'px');
    caixa.dataset.on = '';
  };
  document.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse') return;   // no toque a dica ficaria presa na tela
    const el = e.target.closest?.('[data-dica], [title]');
    if (!el || el === alvo || el.closest('dialog.busca')) return;
    if (el.hasAttribute('title')) { el.dataset.dicaTitulo = el.title; el.removeAttribute('title'); }   // sem a dica nativa do navegador
    esconder();
    alvo = el;
    espera = setTimeout(() => alvo === el && mostrar(el), 120);
  });
  document.addEventListener('pointerout', (e) => { if (alvo && !alvo.contains(e.relatedTarget)) esconder(); });
  addEventListener('scroll', esconder, true);
  addEventListener('pointerdown', esconder);
}

/* Números contam do zero até o valor quando a tela carrega
   (só nos primeiros segundos: depois, filtro e busca mudam na hora). */
const NUMEROS = '.crm-kpi__valor, .hm-grande, .hm-mini > b, .hm-medidor__n, .nv-numeros b, .mt-card__num, .kpi b, .g-anel b';
function contarNumeros() {
  if (semMovimento) return;
  const fim = performance.now() + 4000, feitos = new WeakSet(), escrevendo = new WeakSet();
  const contar = (el) => {
    if (feitos.has(el) || escrevendo.has(el) || el.children.length) return;
    const m = el.textContent.trim().match(/^(\D*?)(\d{1,3}(?:\.\d{3})*|\d+)(\D*)$/);
    if (!m) return;
    const alvo = Number(m[2].replace(/\./g, ''));
    if (!alvo) return;
    feitos.add(el);
    const t0 = performance.now(), dur = 900;
    const passo = (t) => {
      const p = Math.min((t - t0) / dur, 1), v = Math.round(alvo * (1 - Math.pow(1 - p, 4)));
      escrevendo.add(el);
      el.textContent = m[1] + v.toLocaleString('pt-BR') + m[3];
      queueMicrotask(() => escrevendo.delete(el));
      if (p < 1) requestAnimationFrame(passo);
    };
    requestAnimationFrame(passo);
  };
  const olhar = (no) => {
    if (no.nodeType === 3) no = no.parentElement;
    if (!(no instanceof Element)) return;
    if (no.matches(NUMEROS)) contar(no);
    no.querySelectorAll(NUMEROS).forEach(contar);
  };
  const obs = new MutationObserver((lista) => {
    if (performance.now() > fim) return obs.disconnect();
    lista.forEach((m) => { olhar(m.target); m.addedNodes.forEach(olhar); });
  });
  obs.observe(document.body, { childList: true, subtree: true, characterData: true });
  olhar(document.body);
}

ligarDicas();
contarNumeros();

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', montar); else montar();
