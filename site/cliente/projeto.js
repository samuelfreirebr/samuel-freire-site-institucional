/* ============================================================
   Projeto do cliente: linha do tempo, resumo de onde está e o
   modelo que distribui as etapas pelo prazo.

   O mesmo arquivo desenha a linha do tempo no /cliente e na aba
   Projeto da ficha do CRM: o Samuel vê exatamente o que o cliente vê.
   Só funções puras que devolvem HTML; o teste roda no Node
   (servidor/projeto.teste.js).
   ============================================================ */

export const QUEM = { nos: 'Nosso trabalho', cliente: 'Sua parte', marco: 'Marco' };
export const ESTADOS = { afazer: 'A fazer', andamento: 'Em produção', aprovacao: 'Esperando sua aprovação', ajustes: 'Em ajustes', feita: 'Concluída' };
// O que o Samuel escolhe na etapa. "auto" segue o calendário; o resto é exceção.
export const ESCOLHAS = { auto: 'Automático pela data', ...ESTADOS, afazer: 'A fazer (segurar)' };

/* Estado de verdade no dia: sem escolha manual, a data decide. Antes do
   início, a fazer; entre início e fim, em produção; depois, concluída. */
export function estadoNaData(e, hoje) {
  if (e.estado && e.estado !== 'auto') return e.estado;
  if (!e.inicio || hoje < e.inicio) return 'afazer';
  if (e.quem === 'marco' || hoje > e.fim) return 'feita';
  return 'andamento';
}
const noDia = (p, hoje) => ({ ...p, etapas: (p.etapas || []).map((e) => ({ ...e, estado: estadoNaData(e, hoje) })) });
// Dentro de cada fase, na ordem em que começam.
const daFase = (etapas, f) => etapas.filter((e) => (e.fase || 'Etapas') === f).sort((a, b) => (a.inicio || '9').localeCompare(b.inicio || '9'));

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- datas ---------- */

const DIA = 864e5;
const dt = (iso) => new Date(iso + 'T12:00:00Z');
export const iso = (d) => d.toISOString().slice(0, 10);
export const somar = (s, n) => iso(new Date(dt(s).getTime() + n * DIA));
const diasEntre = (a, b) => Math.round((dt(b) - dt(a)) / DIA);
// ponytail: só feriados nacionais de data fixa; Carnaval e Sexta-feira Santa ficam de fora.
const FERIADOS = ['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '11-20', '12-25'];
export const ehUtil = (s) => { const w = dt(s).getUTCDay(); return w !== 0 && w !== 6 && !FERIADOS.includes(s.slice(5)); };
/* n dias úteis depois de s (n = 0 devolve o próprio s, ou o próximo útil). */
export function maisUteis(s, n) {
  let d = s;
  while (!ehUtil(d)) d = somar(d, 1);
  for (let i = 0; i < n; i++) { d = somar(d, 1); while (!ehUtil(d)) d = somar(d, 1); }
  return d;
}
export function uteisEntre(a, b) {
  let n = 0;
  for (let d = a; d < b; d = somar(d, 1)) if (ehUtil(d)) n++;
  return n;
}
export const dataBr = (s, ano = false) => s ? dt(s).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', ...(ano ? { year: 'numeric' } : {}), timeZone: 'UTC' }).replace(/\./g, '') : '';

/* ---------- modelo ----------
   peso: dias úteis da etapa, esticados ou encolhidos para caber no
   prazo. junto: começa junto com a etapa de cima (em paralelo).
   corridos: dias corridos depois do prazo (suporte, blog), fora da conta. */
export const MODELOS = {
  site: {
    nome: 'Site',
    etapas: [
      { fase: 'Antes', titulo: 'Contrato assinado', quem: 'marco' },
      { fase: 'Antes', titulo: '1ª parcela paga', quem: 'marco' },
      { fase: 'Fundar', titulo: 'Briefing respondido', quem: 'cliente', peso: 2 },
      { fase: 'Fundar', titulo: 'Materiais: logo, fotos e acessos', quem: 'cliente', peso: 3, junto: true },
      { fase: 'Fundar', titulo: 'Direção visual', aprova: true, peso: 4 },
      { fase: 'Fundar', titulo: 'Copy das páginas', aprova: true, peso: 5, junto: true },
      { fase: 'Construir', titulo: 'Layout da Home', aprova: true, peso: 5 },
      { fase: 'Construir', titulo: 'Páginas internas', aprova: true, peso: 6 },
      { fase: 'Construir', titulo: 'Construção do blog', peso: 3, junto: true },
      { fase: 'Construir', titulo: 'Site no link de teste', aprova: true, peso: 5 },
      { fase: 'Construir', titulo: 'SEO e indexação no Google', peso: 3, junto: true },
      { fase: 'Construir', titulo: 'Medição: Analytics e conversões', peso: 2, junto: true },
      { fase: 'Construir', titulo: 'Otimização de velocidade', peso: 2, junto: true },
      { fase: 'Lançar', titulo: 'Site no ar', quem: 'marco' },
      { fase: 'Lançar', titulo: '2ª parcela', quem: 'marco' },
      { fase: 'Depois', titulo: 'Suporte', corridos: 60 },
    ],
  },
};

/* Distribui as etapas entre início e prazo, em dias úteis. Cada grupo
   (uma etapa e as "junto" logo abaixo) dura o maior peso do grupo. */
export function distribuir(etapas, inicio, prazo) {
  const grupos = [];
  for (const e of etapas) {
    if (e.quem === 'marco' || e.corridos) grupos.push([e]);
    else if (e.junto && grupos.at(-1)?.[0].peso) grupos.at(-1).push(e);
    else grupos.push([e]);
  }
  const total = grupos.reduce((s, g) => s + Math.max(...g.map((e) => e.peso || 0)), 0);
  const escala = total ? uteisEntre(inicio, prazo) / total : 1;
  let cursor = 0;
  const saida = [];
  for (const g of grupos) {
    const dur = Math.max(...g.map((e) => e.peso || 0));
    for (const e of g) {
      const { peso, junto, corridos, ...resto } = e;
      if (corridos) {
        saida.push({ ...resto, quem: e.quem || 'nos', inicio: prazo, fim: somar(prazo, corridos), estado: 'auto' });
      } else if (!peso) {
        // Marco: no começo (antes de qualquer etapa) ou no prazo (depois da última).
        const dia = cursor === 0 ? inicio : prazo;
        saida.push({ ...resto, quem: e.quem || 'marco', inicio: dia, fim: dia, estado: 'auto' });
      } else {
        const a = Math.round(cursor * escala), b = Math.max(a + 1, Math.round((cursor + peso) * escala));
        saida.push({ ...resto, quem: e.quem || 'nos', aprova: Boolean(e.aprova), inicio: maisUteis(inicio, a), fim: maisUteis(inicio, b - 1), estado: 'auto' });
      }
    }
    cursor += dur;
  }
  return saida;
}

/* ---------- onde o projeto está ---------- */

export function situacao(p, hoje = iso(new Date())) {
  const etapas = noDia(p, hoje).etapas;
  const feitas = etapas.filter((e) => e.estado === 'feita').length;
  const comVoce = etapas.filter((e) => e.estado === 'aprovacao' || (e.quem === 'cliente' && ['andamento', 'ajustes'].includes(e.estado)));
  const agora = etapas.filter((e) => ['andamento', 'aprovacao', 'ajustes'].includes(e.estado) && e.quem !== 'marco');
  const proxima = etapas.find((e) => e.estado === 'afazer' && e.quem !== 'marco' && e.quem !== 'cliente');
  const fases = [...new Set(etapas.map((e) => e.fase || 'Etapas'))];
  const faseAtual = (agora[0] || proxima || etapas.at(-1))?.fase || '';
  return { feitas, total: etapas.length, comVoce, agora, proxima, fases, faseAtual, hoje };
}

const estadoDe = (e) => e.quem === 'cliente' && e.estado === 'andamento' ? 'Com você' : e.estado === 'feita' && e.aprova ? 'Aprovada' : ESTADOS[e.estado] || '';

/* ---------- linha do tempo ----------
   Barras posicionadas em % entre o primeiro e o último dia. O que
   passa de 3 semanas depois do prazo (suporte, blog) é cortado na
   borda com "até <data>", para não espremer o resto. */
export function linhaDoTempo(p, { hoje = iso(new Date()), editavel = false } = {}) {
  const etapas = noDia(p, hoje).etapas.filter((e) => e.inicio);
  if (!etapas.length) return '<p class="pj-vazio">As etapas aparecem aqui assim que as datas forem definidas.</p>';
  // A régua começa no início do projeto; o que veio antes (contrato) fica encostado na borda.
  const primeiro = etapas.reduce((m, e) => (e.inicio < m ? e.inicio : m), etapas[0].inicio);
  const ini = p.inicio && p.inicio > primeiro ? p.inicio : primeiro;
  const ultimo = etapas.reduce((m, e) => (e.fim > m ? e.fim : m), etapas[0].fim);
  const fimJanela = p.prazo && somar(p.prazo, 21) < ultimo ? somar(p.prazo, 21) : ultimo;
  const fim = somar(fimJanela, 1);
  const total = Math.max(1, diasEntre(ini, fim));
  const pos = (s) => Math.min(100, Math.max(0, diasEntre(ini, s) / total * 100));

  // Uma marca por semana, começando na segunda-feira da primeira semana.
  const semanas = [];
  let seg = somar(ini, -((dt(ini).getUTCDay() + 6) % 7));
  for (let n = 1; seg < fim; n++, seg = somar(seg, 7)) {
    const d = seg < ini ? ini : seg;
    semanas.push(`<span style="left:${pos(d)}%"><b>S${n}</b>${dataBr(d)}</span>`);
  }

  const fases = [...new Set(etapas.map((e) => e.fase || 'Etapas'))];
  const cor = (f) => `var(--fase-${(fases.indexOf(f) % 6) + 1})`;
  const linhas = fases.map((f) => {
    return `<div class="pj-fase" style="--cor:${cor(f)}">
      <p class="pj-fase__nome"><i aria-hidden="true"></i>${esc(f)}</p>
      <ol class="pj-fase__etapas">${daFase(etapas, f).map((e) => {
        const a = pos(e.inicio), cortada = e.fim > fimJanela;
        const b = cortada ? 100 : pos(somar(e.fim, 1));
        const largura = Math.max(b - a, 1.2);
        const aDireita = a + largura < 62;   // rótulo depois da barra; perto do fim, antes
        const datas = e.inicio === e.fim ? dataBr(e.inicio) : `${dataBr(e.inicio)} a ${dataBr(e.fim, cortada)}`;
        const rotulo = `<span class="pj-rotulo">${esc(e.titulo)}${e.aprova ? ' <em class="pj-aprova" title="Termina com a sua aprovação">aprovação</em>' : ''}<small>${datas} · ${esc(estadoDe(e))}</small></span>`;
        const marca = e.quem === 'marco'
          ? `<span class="pj-marco" style="left:${a}%"></span>`
          : `<span class="pj-barra" style="left:${a}%;width:${largura}%">${e.estado === 'feita' ? '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7"/></svg>' : ''}${editavel ? '<i class="pj-puxar" data-lado="ini"></i><i class="pj-puxar" data-lado="fim"></i>' : ''}</span>`;
        return `<li class="pj-etapa${aDireita ? '' : ' pj-etapa--esq'}" data-id="${esc(e.id || '')}" data-quem="${e.quem}" data-estado="${e.estado}" style="--a:${a}%;--b:${a + largura}%">${marca}${rotulo}</li>`;
      }).join('')}</ol>
    </div>`;
  }).join('');

  const marcaHoje = hoje >= ini && hoje <= fimJanela ? `<span class="pj-hoje" style="left:${pos(hoje)}%"><b>Hoje</b></span>` : '';
  return `<div class="pj-tempo">
    <div class="pj-grade${editavel ? ' pj-grade--editavel' : ''}" data-dias="${total}"><div class="pj-semanas">${semanas.join('')}${marcaHoje}</div>${linhas}</div>
    <ul class="pj-legenda">
      <li data-quem="nos">${QUEM.nos}</li><li data-quem="cliente">${QUEM.cliente}</li>
      <li data-quem="marco">${QUEM.marco}</li><li data-estado="aprovacao">Esperando aprovação</li>
    </ul>
  </div>`;
}

/* Lista por fase: no celular, no lugar da linha do tempo. */
export function listaDeEtapas(p, { hoje = iso(new Date()) } = {}) {
  const etapas = noDia(p, hoje).etapas;
  const fases = [...new Set(etapas.map((e) => e.fase || 'Etapas'))];
  return `<div class="pj-lista">${fases.map((f, i) => `<section style="--cor:var(--fase-${(i % 6) + 1})">
    <h3 class="pj-fase__nome"><i aria-hidden="true"></i>${esc(f)}</h3>
    <ol>${daFase(etapas, f).map((e) => `<li data-quem="${e.quem}" data-estado="${e.estado}">
      <span class="pj-ponto" aria-hidden="true"></span>
      <span><b>${esc(e.titulo)}</b><small>${e.inicio ? (e.inicio === e.fim ? dataBr(e.inicio) : `${dataBr(e.inicio)} a ${dataBr(e.fim)}`) : 'Sem data'} · ${esc(estadoDe(e))}</small>${e.nota ? `<span class="pj-nota">${esc(e.nota)}</span>` : ''}</span>
    </li>`).join('')}</ol></section>`).join('')}</div>`;
}

/* Topo do projeto: em que fase está, o que está sendo feito agora, o
   que depende do cliente e quanto já foi. */
export function resumoDoProjeto(p, { hoje = iso(new Date()) } = {}) {
  const s = situacao(p, hoje);
  const pct = s.total ? Math.round(s.feitas / s.total * 100) : 0;
  const iAtual = s.fases.indexOf(s.faseAtual);
  const agora = s.agora.length ? s.agora : s.proxima ? [s.proxima] : [];
  const item = (e) => {
    const estado = estadoDe(e) === 'Com você' ? '' : estadoDe(e);
    return `<li data-estado="${e.estado}"><b>${esc(e.titulo)}</b><small>${[estado, e.fim && `até ${dataBr(e.fim)}`].filter(Boolean).join(' · ')}</small></li>`;
  };
  return `<div class="pj-resumo">
    <ol class="pj-fases" aria-label="Fases do projeto">${s.fases.map((f, i) => `<li${i < iAtual ? ' data-passou' : ''}${i === iAtual ? ' aria-current="step"' : ''} style="--cor:var(--fase-${(i % 6) + 1})"><i aria-hidden="true"></i>${esc(f)}</li>`).join('')}</ol>
    <div class="pj-cards">
      <section class="pj-card">
        <h3 class="pj-card__tit">${s.agora.length ? 'Sendo feito agora' : 'Próxima etapa'}</h3>
        <ul class="pj-mini">${agora.map(item).join('') || '<li><b>Tudo concluído</b></li>'}</ul>
      </section>
      <section class="pj-card${s.comVoce.length ? ' pj-card--voce' : ''}">
        <h3 class="pj-card__tit">Com você</h3>
        <ul class="pj-mini">${s.comVoce.map(item).join('') || '<li><b>Nada pendente com você</b><small>Quando algo depender de você, aparece aqui.</small></li>'}</ul>
      </section>
      <section class="pj-card">
        <h3 class="pj-card__tit">Andamento</h3>
        <p class="pj-num">${pct}<span>%</span></p>
        <div class="pj-barrinha" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${pct}%"></i></div>
        <small class="pj-apoio">${s.feitas} de ${s.total} etapas concluídas${p.prazo ? ` · 1ª versão prevista para ${dataBr(p.prazo, true)}` : ''}</small>
      </section>
    </div>
    ${p.aviso ? `<p class="pj-aviso">${esc(p.aviso)}</p>` : ''}
  </div>`;
}
