/* ============================================================
   Passo a passo do painel ("Entenda como funciona o seu painel").
   Cada passo mostra a parte do painel de que fala, animada, e um
   texto curto. Abre sozinho na primeira visita; depois, pela faixa.
   Visual em cliente.css (.cl-tour, .tr-*).
   ============================================================ */

const $ = (s) => document.querySelector(s);
const VISTO = 'tour-painel-visto';

/* Pedaços de painel desenhados em HTML, com as mesmas cores do projeto. */
const fases = (atual) => `<div class="tr-fases">${['Antes', 'Fundar', 'Construir', 'Lançar', 'Depois'].map((f, i) =>
  `<span style="--cor:var(--fase-${i + 1});--i:${i}"${i < atual ? ' data-passou' : ''}${i === atual ? ' data-agora' : ''}><i></i>${f}</span>`).join('')}</div>`;

const barras = `<div class="tr-tempo">
  <div class="tr-linha"><span class="tr-barra" style="--x:2%;--w:22%;--c:var(--fase-2)"></span></div>
  <div class="tr-linha"><span class="tr-barra tr-barra--sua" style="--x:10%;--w:20%;--c:var(--fase-2)"></span><em>Sua parte</em></div>
  <div class="tr-linha"><span class="tr-barra" style="--x:28%;--w:30%;--c:var(--fase-3)"></span><em>Nosso trabalho</em></div>
  <div class="tr-linha"><span class="tr-barra" style="--x:52%;--w:28%;--c:var(--fase-3)"></span></div>
  <div class="tr-linha"><span class="tr-marco" style="--x:84%;--c:var(--fase-4)"></span><em class="tr-esq">Marco</em></div>
  <span class="tr-hoje"><b>Hoje</b></span>
</div>`;

const PASSOS = [
  {
    titulo: 'Seu projeto, sem precisar perguntar',
    texto: 'Aqui você vê, a qualquer hora, em que etapa o projeto está, o que vem depois e quando cada coisa fica pronta. O painel se atualiza sozinho, todos os dias.',
    arte: `<div class="tr-janela"><div class="tr-topo"><i></i><i></i><i></i></div>${fases(1)}<div class="tr-cards"><span></span><span class="tr-voce"></span><span><b class="tr-pct"></b></span></div></div>`,
  },
  {
    titulo: 'As fases do projeto',
    texto: 'O projeto anda em fases. A fase destacada é onde estamos agora; as anteriores já foram concluídas. Assim você sabe de longe quanto falta.',
    arte: `<div class="tr-palco">${fases(2)}<div class="tr-progresso"><i></i></div></div>`,
  },
  {
    titulo: 'A linha do tempo',
    texto: 'Cada barra é uma etapa, do início ao fim. A linha laranja "Hoje" anda sozinha a cada dia. Barra cheia é trabalho nosso; tracejada é a sua parte; o losango marca um momento importante, como o site no ar.',
    arte: `<div class="tr-palco">${barras}</div>`,
  },
  {
    titulo: 'O que está com você',
    texto: 'Quando algo depende de você (um material, uma resposta ou uma aprovação), aparece no quadro laranja "Com você". Enquanto ele estiver aberto, o prazo espera junto.',
    arte: `<div class="tr-palco"><div class="tr-quadro"><p>COM VOCÊ</p><span class="tr-item" style="--i:0"><b>Briefing respondido</b><small>até sexta</small></span><span class="tr-item" style="--i:1"><b>Logo e fotos</b><small>até segunda</small></span></div></div>`,
  },
  {
    titulo: 'Aprovações são definitivas',
    texto: 'Quando uma entrega fica pronta, ela chega aqui para você revisar com calma. Você pede ajustes numa lista única, com tudo o que quer mudar, ou aprova com a sua assinatura. Etapa aprovada é etapa concluída: depois disso, ela não muda mais.',
    serio: true,
    arte: `<div class="tr-palco"><div class="tr-doc"><span class="tr-doc__l" style="--w:70%"></span><span class="tr-doc__l" style="--w:90%"></span><span class="tr-doc__l" style="--w:55%"></span>
      <svg class="tr-assina" viewBox="0 0 220 60" aria-hidden="true"><path d="M8 42c18-26 30-30 26-8s10 14 22-6 14-10 12 6 20 6 34-14 18 0 24 4 40-4"/></svg>
      <span class="tr-carimbo">Aprovado</span></div></div>`,
  },
  {
    titulo: 'Seus documentos guardados',
    texto: 'O contrato e o comprovante de cada aprovação ficam guardados no painel, para você consultar quando quiser.',
    arte: `<div class="tr-palco"><div class="tr-docs"><p class="tr-docs__cab"><svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true"><path d="M2 4.5h4l1.5 1.5H14v6.5H2z"/></svg>Documentos <em>3</em></p>${[['Contrato assinado', 'PDF'], ['Aprovação: direção visual', 'Comprovante'], ['Aprovação: layout da Home', 'Comprovante']].map(([t, k], i) => `<span style="--i:${i}"><svg viewBox="0 0 16 20" width="18" height="22" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true"><path d="M2 1.5h8l4 4v13H2z"/><path d="M10 1.5v4h4M5 10h6M5 13.5h6"/></svg><b>${t}<small>${k}</small></b><em>Abrir</em></span>`).join('')}</div></div>`,
  },
];

let i = 0;

function mostrar() {
  const p = PASSOS[i], ultimo = i === PASSOS.length - 1;
  const tour = $('#tour');
  tour.classList.toggle('cl-tour--serio', Boolean(p.serio));
  tour.classList.toggle('cl-tour--primeiro', i === 0);
  $('#tour-passo').textContent = `Passo ${i + 1} de ${PASSOS.length}`;
  $('#tour-titulo').textContent = p.titulo;
  $('#tour-txt').textContent = p.texto;
  // Troca a arte do zero, para a animação começar de novo a cada passo.
  $('#tour-arte').innerHTML = p.arte;
  $('#tour-pontos').innerHTML = PASSOS.map((_, j) => `<li${j === i ? ' data-agora' : ''}${j < i ? ' data-passou' : ''}></li>`).join('');
  $('#tour-acoes').innerHTML = ultimo
    ? `<button class="cl-btn" type="button" data-tour="voltar">Voltar</button><button class="cl-btn cl-btn--cheio" type="button" data-tour="fechar">Entendi tudo</button>`
    : `${i ? '<button class="cl-btn" type="button" data-tour="voltar">Voltar</button>' : '<span></span>'}<button class="cl-btn cl-btn--cheio" type="button" data-tour="seguir">${i ? 'Entendi, continuar' : 'Começar'}</button>`;
  $('#tour-acoes .cl-btn--cheio').focus();
}

export function abrirTour() {
  i = 0;
  mostrar();
  $('#tour').showModal();
}

/* Liga a faixa e os botões. Na primeira visita deste aparelho, abre sozinho. */
export function iniciarTour({ primeiraVez = true } = {}) {
  const faixa = $('#abrir-tour');
  faixa.hidden = false;
  if (faixa.dataset.ligado) return;
  faixa.dataset.ligado = '1';
  faixa.addEventListener('click', abrirTour);
  $('#tour').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tour]');
    if (e.target === $('#tour')) return $('#tour').close();   // clique fora fecha
    if (!b) return;
    const acao = b.dataset.tour;
    if (acao === 'seguir') { i++; mostrar(); }
    if (acao === 'voltar') { i--; mostrar(); }
    if (acao === 'rever') { i = 0; mostrar(); }
    if (acao === 'fechar') $('#tour').close();
  });
  $('#tour').addEventListener('close', () => { try { localStorage.setItem(VISTO, '1'); } catch {} });
  let visto = true;
  try { visto = Boolean(localStorage.getItem(VISTO)); } catch {}
  if (primeiraVez && !visto) setTimeout(abrirTour, 600);
}
