/* ============================================================
   Relatório quinzenal completo de um cliente.

   Junta numa folha A4 (mesmo desenho da fatura):
   - o que foi entregue no período (entregas e etapas dos projetos);
   - o que está em andamento e os próximos passos;
   - as métricas do site, quando o site é medido pelo painel.
   Embaixo, só na tela, a mensagem pronta para mandar e as tarefas
   internas do período (essas nunca saem no PDF).

   Nada é enviado: o Samuel abre, confere, salva o PDF e pede o envio.
   A chave do relatório é o id da ficha no CRM ou o código do site
   nas métricas; os dois se acham pelo nome.
   Endereço: /admin/relatorio/<chave>?inicio=AAAA-MM-DD&fim=AAAA-MM-DD&lingua=en
   ============================================================ */

import path from 'node:path';
import { promises as fs } from 'node:fs';
import { RAIZ_DADOS } from './dados.js';
import * as crm from './crm.js';
import * as metricas from './metricas.js';
import { pedirJsonIa, temChaveIa, semTravessao } from './proposta-ia.js';

const PASTA = path.join(RAIZ_DADOS, 'relatorios-clientes');   // <chave>-<fim>.json: texto da IA guardado
const hojeBr = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
const dataOk = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || '');
const menosDias = (dia, n) => new Date(Date.parse(dia + 'T12:00:00Z') - n * 864e5).toISOString().slice(0, 10);
const esc = (t) => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const chaveNome = (t) => String(t || '').replace(/\(.*?\)/g, '').normalize('NFD').replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
export const nomeLimpo = (t) => String(t || '').replace(/\s*\(.*?\)\s*/g, ' ').trim();

// ponytail: casa ficha e site pelo nome; se dois clientes tiverem nomes parecidos, pôr o código do site na ficha.
function mesmoNome(a, b) {
  const x = chaveNome(a), y = chaveNome(b);
  return x.length > 3 && y.length > 3 && (x.startsWith(y) || y.startsWith(x));
}

/* Quem entra no ciclo: todo site medido e toda ficha com projeto,
   recorrência ou assinatura (fora as encerradas e a da empresa). */
export async function listar() {
  const [fichas, sites] = await Promise.all([crm.listar(), metricas.listarSites()]);
  const lista = sites.map((s) => {
    const c = fichas.find((f) => !f.interno && mesmoNome(f.nome, s.nome));
    return { chave: c?.id || s.id, nome: s.nome, site: s.id, crm: c?.id || '' };
  });
  for (const c of fichas) {
    if (c.interno || c.etapa === 'encerrado' || lista.some((x) => x.crm === c.id)) continue;
    if ((c.projetos || []).length || ['recorrente', 'assinatura'].includes(c.etapa)) lista.push({ chave: c.id, nome: nomeLimpo(c.nome), site: '', crm: c.id });
  }
  return lista;
}

const noPeriodo = (iso, ini, fim) => { const d = String(iso || '').slice(0, 10); return d >= ini && d <= fim; };

/* Estado da etapa: "auto" segue as datas, igual ao painel do cliente (site/cliente/projeto.js). */
function estadoEtapa(e, hoje) {
  if (e.estado === 'feita') return 'feita';
  if (['andamento', 'aprovacao', 'ajustes'].includes(e.estado)) return 'andamento';
  if (e.estado === 'afazer') return 'proxima';
  if (e.fim && e.fim < hoje) return 'feita';
  if (e.inicio && e.inicio <= hoje) return 'andamento';
  return 'proxima';
}

export async function montar(chave, { inicio, fim, lingua } = {}) {
  const hoje = hojeBr();
  fim = dataOk(fim) && fim <= hoje ? fim : hoje;
  inicio = dataOk(inicio) && inicio <= fim ? inicio : menosDias(fim, 14);
  const [fichas, sites] = await Promise.all([crm.listar(), metricas.listarSites()]);
  let c = fichas.find((f) => f.id === chave && !f.interno);
  let s = sites.find((x) => x.id === chave);
  if (!c && !s) return null;
  if (c && !s) s = sites.find((x) => mesmoNome(c.nome, x.nome));
  if (s && !c) c = fichas.find((f) => !f.interno && mesmoNome(f.nome, s.nome));

  const entregues = [], andamento = [], proximos = [];
  for (const p of c?.projetos || []) {
    if (p.visivel === false) continue;
    for (const e of p.entregas || []) {
      if (e.estado !== 'rascunho' && noPeriodo(e.enviadaEm, inicio, fim)) entregues.push({ titulo: e.titulo, nota: e.estado === 'aprovada' ? 'aprovada' : e.estado === 'ajustes' ? 'ajustes' : 'enviada', projeto: p.nome });
    }
    for (const e of p.etapas || []) {
      if (e.quem === 'marco') continue;
      const est = estadoEtapa(e, hoje);
      if (est === 'feita' && noPeriodo(e.fim, inicio, fim) && !entregues.some((x) => x.titulo === e.titulo)) entregues.push({ titulo: e.titulo, nota: 'concluida', projeto: p.nome, pelaData: e.estado !== 'feita' });
      else if (est === 'andamento') andamento.push({ titulo: e.titulo, projeto: p.nome, quem: e.quem });
      else if (est === 'proxima' && proximos.length < 5 && p.estado !== 'entregue') proximos.push({ titulo: e.titulo, projeto: p.nome, quando: e.inicio, quem: e.quem });
    }
  }
  const ativ = (c?.atividades || []).filter((a) => a.tipo !== 'evento');
  const interno = {
    feitas: ativ.filter((a) => a.estado === 'feita' && noPeriodo(a.concluidaEm, inicio, fim)).map((a) => a.titulo),
    abertas: ativ.filter((a) => a.estado === 'andamento' || a.estado === 'aguardando').map((a) => a.titulo),
    proximoPasso: c?.proximoPasso || '',
  };
  let site = null;
  if (s) {
    const r = await metricas.resumo(s.id, 15, { inicio, fim });
    site = { id: s.id, nome: s.nome, dominio: s.dominios[0], atual: r.atual, anterior: r.anterior };
  }
  const en = lingua === 'en';
  const nome = nomeLimpo(s?.nome || c?.nome);
  const base = { chave: c?.id || s.id, nome, inicio, fim, lingua: en ? 'en' : 'pt', entregues, andamento, proximos, site, interno };
  const guardado = await lerTexto(base.chave, fim, base.lingua);
  return { ...base, texto: guardado || { mensagem: mensagemSimples(base), ia: false } };
}

const dm = (d) => d.slice(8, 10) + '/' + d.slice(5, 7);
const periodo = (r) => (r.lingua === 'en' ? `${dataLonga(r.inicio, 'en')} to ${dataLonga(r.fim, 'en')}` : `${dm(r.inicio)} a ${dm(r.fim)}`);
const listaTxt = (l) => l.map((x) => x.titulo).join(', ');

export function mensagemSimples(r) {
  const en = r.lingua === 'en', a = r.site?.atual;
  const linhas = [en ? `Hi, ${r.nome}! Here is your update for ${periodo(r)}.` : `Olá, ${r.nome}! Segue o resumo da quinzena (${dm(r.inicio)} a ${dm(r.fim)}).`];
  if (r.entregues.length) linhas.push((en ? 'Delivered: ' : 'Entregamos: ') + listaTxt(r.entregues) + '.');
  if (r.andamento.length) linhas.push((en ? 'In progress: ' : 'Em andamento: ') + listaTxt(r.andamento) + '.');
  if (r.proximos.length) linhas.push((en ? 'Next steps: ' : 'Próximos passos: ') + listaTxt(r.proximos.slice(0, 3)) + '.');
  if (a?.visitas) linhas.push(en
    ? `Your website: ${a.visitas} visits from ${a.visitantes} people and ${a.contatos} contacts (calls, WhatsApp, email and form).`
    : `No site: ${a.visitas} visitas de ${a.visitantes} pessoas e ${a.contatos} contatos (ligações, WhatsApp, e-mail e formulário).`);
  linhas.push(en ? 'The full report is in the attached PDF. Any questions, just let me know.' : 'O relatório completo vai no PDF. Qualquer dúvida, me chama.');
  return linhas.join('\n\n');
}

/* ---------- texto pela IA (só quando o Samuel pede ou o ciclo roda) ---------- */

const arqTexto = (chave, fim, lingua) => path.join(PASTA, `${chave.replace(/[^a-z0-9-]/gi, '')}-${fim}-${lingua}.json`);
async function lerTexto(chave, fim, lingua) {
  try { return JSON.parse(await fs.readFile(arqTexto(chave, fim, lingua), 'utf8')); } catch { return null; }
}

const SISTEMA = `Você escreve a mensagem de WhatsApp que o Samuel Freire (web designer) manda a cada 15 dias a um cliente, junto com o PDF do relatório da quinzena.
O cliente é dono de negócio e não é técnico. Escreva na língua pedida ("pt" = português do Brasil, "en" = inglês).
Regras: até 8 linhas, tom de conversa, direto, sem travessão, no máximo 1 emoji. Abra com saudação pelo nome do negócio.
Diga o que foi entregue, o que está em andamento e o próximo passo, com as palavras do cliente (nada de termo interno).
As "tarefas internas" servem só de contexto: nunca cite pagamento, nota fiscal, cobrança nem bastidor.
Se houver números do site, cite visitas e contatos e compare com o período anterior; nunca invente número; com zero visitas, não fale de métricas.
Feche com 1 recomendação prática. Não mencione IA nem relatório automático.
Devolva JSON com "mensagem" (texto pronto) e "analise" (1 a 2 frases só para o Samuel).`;
const ESQUEMA = { type: 'object', additionalProperties: false, required: ['mensagem', 'analise'], properties: { mensagem: { type: 'string' }, analise: { type: 'string' } } };

export async function gerarTexto(chave, faixa) {
  const r = await montar(chave, faixa);
  if (!r) throw new Error('Cliente não encontrado.');
  if (!temChaveIa()) throw new Error('A chave da IA não está ligada no servidor.');
  const a = r.site?.atual, b = r.site?.anterior;
  const dado = { lingua: r.lingua, negocio: r.nome, periodo: `${r.inicio} a ${r.fim}`, entregues: r.entregues, andamento: r.andamento, proximos: r.proximos,
    site: a ? { visitas: a.visitas, pessoas: a.visitantes, contatos: a.contatos, ligacoes: a.ligar, whatsapp: a.whatsapp, formularios: a.leads, anterior: { visitas: b.visitas, contatos: b.contatos } } : null,
    tarefasInternas: r.interno };
  const { ia } = await pedirJsonIa([{ type: 'input_text', text: JSON.stringify(dado) }], { sistema: SISTEMA, esquema: ESQUEMA, nome: 'mensagem_relatorio_cliente', tokens: 1200 });
  const texto = { mensagem: semTravessao(ia.mensagem), analise: semTravessao(ia.analise), ia: true, em: new Date().toISOString() };
  await fs.mkdir(PASTA, { recursive: true });
  await fs.writeFile(arqTexto(r.chave, r.fim, r.lingua), JSON.stringify(texto), 'utf8');
  return texto;
}

/* ---------- a página ---------- */

const T = {
  pt: { lang: 'pt-BR', titulo: 'Relatório', periodo: 'Período', cliente: 'Cliente', entregues: 'Entregue na quinzena', andamento: 'Em andamento', proximos: 'Próximos passos',
    site: 'Seu site', visitas: 'Visitas', pessoas: 'Pessoas', contatos: 'Contatos', ligar: 'Ligações', whats: 'WhatsApp', form: 'Formulários', antes: 'nos 15 dias anteriores',
    nada: 'Nada neste período.', voce: 'aguarda você', aprovada: 'aprovada', ajustes: 'em ajustes', enviada: 'enviada para aprovação', concluida: 'concluída',
    semVisita: 'A medição do site está começando; os números aparecem no próximo relatório.', assinatura: 'Web designer · marca e presença digital',
    imprimir: 'Salvar em PDF', dica: 'Na janela de impressão, escolha "Salvar como PDF".' },
  en: { lang: 'en', titulo: 'Report', periodo: 'Period', cliente: 'Client', entregues: 'Delivered', andamento: 'In progress', proximos: 'Next steps',
    site: 'Your website', visitas: 'Visits', pessoas: 'People', contatos: 'Contacts', ligar: 'Calls', whats: 'WhatsApp', form: 'Forms', antes: 'in the previous 15 days',
    nada: 'Nothing in this period.', voce: 'waiting on you', aprovada: 'approved', ajustes: 'in revision', enviada: 'sent for approval', concluida: 'done',
    semVisita: 'Website tracking is just starting; numbers will show in the next report.', assinatura: 'Web designer · brand and digital presence',
    imprimir: 'Save as PDF', dica: 'In the print window, choose "Save as PDF".' },
};

const dataLonga = (d, lang) => new Date(d + 'T12:00:00Z').toLocaleDateString(lang, { day: '2-digit', month: 'short', timeZone: 'UTC' });

function bloco(rotulo, itens, t, linha) {
  return `<section class="rel-bloco"><p class="fat-rot">${esc(rotulo)}</p>${itens.length
    ? `<ul class="rel-lista">${itens.map((i) => `<li>${linha(i)}</li>`).join('')}</ul>` : `<p class="rel-vazio">${esc(t.nada)}</p>`}</section>`;
}

function numero(rot, v, antes) {
  return `<div class="rel-num"><p class="rel-num__v">${esc(v)}</p><p class="rel-num__r">${esc(rot)}</p>${antes !== undefined ? `<p class="rel-num__a">${esc(antes)}</p>` : ''}</div>`;
}

export function renderizar(r) {
  const t = T[r.lingua], a = r.site?.atual, b = r.site?.anterior;
  const projetos = new Set([...r.entregues, ...r.andamento, ...r.proximos].map((x) => x.projeto)).size > 1;
  const nomeProj = (x) => (projetos ? `<span class="rel-proj">${esc(x.projeto)}</span>` : '');
  const outraLingua = r.lingua === 'en' ? 'pt' : 'en';
  const q = (extra) => `?inicio=${r.inicio}&fim=${r.fim}&lingua=${extra}`;
  return `<!doctype html>
<html lang="${t.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(`${t.titulo} ${r.nome} ${periodo(r)}`.replace(/\//g, '-'))}</title>
<meta name="robots" content="noindex, nofollow">
<link rel="stylesheet" href="/styles/tokens.css">
<link rel="stylesheet" href="/styles/base.css">
<link rel="stylesheet" href="/styles/fatura.css?v=f1">
<link rel="stylesheet" href="/styles/relatorio.css?v=r1">
<link rel="icon" href="/img/favicon.png">
</head>
<body class="fatura">

<div class="fat-barra">
  <a class="rel-link" href="/admin/relatorio/${encodeURIComponent(r.chave)}${q(outraLingua)}">${outraLingua === 'en' ? 'English' : 'Português'}</a>
  <p class="fat-barra__dica">${esc(t.dica)}</p>
  <button class="btn btn--brand fat-barra__btn" type="button" data-imprimir>${esc(t.imprimir)}</button>
</div>

<main class="fat-folha">
  <header class="fat-topo">
    <div><p class="fat-marca">Samuel<em>Freire</em></p><p class="fat-assinatura">${esc(t.assinatura)}</p></div>
    <div class="fat-titulo"><h1>${esc(t.titulo)}</h1><p>${esc(dataLonga(r.inicio, t.lang))} · ${esc(dataLonga(r.fim, t.lang))}</p></div>
  </header>

  <section class="fat-datas rel-cab">
    <div><p class="fat-rot">${esc(t.cliente)}</p><p class="fat-dado">${esc(r.nome)}</p></div>
    <div><p class="fat-rot">${esc(t.periodo)}</p><p class="fat-dado">${esc(periodo(r))}</p></div>
  </section>

  ${r.entregues.length || r.andamento.length || r.proximos.length ? `
  ${bloco(t.entregues, r.entregues, t, (x) => `${esc(x.titulo)}${nomeProj(x)}<span class="rel-nota">${esc(t[x.nota])}</span>`)}
  <div class="rel-duas">
    ${bloco(t.andamento, r.andamento, t, (x) => `${esc(x.titulo)}${nomeProj(x)}${x.quem === 'cliente' ? `<span class="rel-nota rel-nota--voce">${esc(t.voce)}</span>` : ''}`)}
    ${bloco(t.proximos, r.proximos, t, (x) => `${esc(x.titulo)}${nomeProj(x)}${x.quando ? `<span class="rel-nota">${esc(dataLonga(x.quando, t.lang))}</span>` : ''}`)}
  </div>` : ''}

  ${r.site ? `
  <section class="rel-bloco">
    <p class="fat-rot">${esc(t.site)} · ${esc(r.site.dominio)}</p>
    ${a.visitas ? `<div class="rel-nums">
      ${numero(t.visitas, a.visitas, b.visitas ? `${b.visitas} ${t.antes}` : undefined)}
      ${numero(t.pessoas, a.visitantes)}
      ${numero(t.contatos, a.contatos, b.visitas ? `${b.contatos} ${t.antes}` : undefined)}
    </div>
    <div class="rel-nums rel-nums--miudo">
      ${numero(t.ligar, a.ligar)}${numero(t.whats, a.whatsapp)}${numero(t.form, a.leads)}
    </div>` : `<p class="rel-vazio">${esc(t.semVisita)}</p>`}
  </section>` : ''}

  <footer class="fat-pe"><p>Samuel Freire · links.samuelfreire.com.br</p><p>${esc(periodo(r))}</p></footer>
</main>

<aside class="rel-interno">
  <p class="fat-rot">Só para você (não sai no PDF)</p>
  <h2>Mensagem para enviar</h2>
  <pre class="rel-msg">${esc(r.texto.mensagem)}</pre>
  ${r.texto.analise ? `<p class="rel-analise">${esc(r.texto.analise)}</p>` : ''}
  <div class="rel-acoes">
    <button class="btn btn--brand" type="button" data-copiar>Copiar mensagem</button>
    <button class="btn" type="button" data-ia>${r.texto.ia ? 'Escrever de novo com IA' : 'Escrever com IA'}</button>
  </div>
  <p class="rel-aviso" hidden></p>
  ${r.entregues.some((x) => x.pelaData) ? `<h3>Confira antes de enviar</h3><p>Estas etapas saem como concluídas só porque a data passou (estado automático): ${esc(r.entregues.filter((x) => x.pelaData).map((x) => x.titulo).join(', '))}. Se alguma não foi entregue, mude o estado no projeto do cliente.</p>` : ''}
  ${r.interno.feitas.length ? `<h3>Tarefas concluídas no período</h3><ul>${r.interno.feitas.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
  ${r.interno.abertas.length ? `<h3>Tarefas em andamento</h3><ul>${r.interno.abertas.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
  ${r.interno.proximoPasso ? `<h3>Próximo passo na ficha</h3><p>${esc(r.interno.proximoPasso)}</p>` : ''}
  <p class="rel-dica">Quem envia é a Secretária, quando você pedir. Este relatório não manda nada sozinho.</p>
</aside>

<script>
(function () {
  var chave = ${JSON.stringify(r.chave)}, faixa = ${JSON.stringify({ inicio: r.inicio, fim: r.fim, lingua: r.lingua })};
  var aviso = document.querySelector('.rel-aviso');
  document.addEventListener('click', function (e) {
    if (e.target.closest('[data-imprimir]')) { window.print(); return; }
    var c = e.target.closest('[data-copiar]');
    if (c && navigator.clipboard) navigator.clipboard.writeText(document.querySelector('.rel-msg').textContent).then(function () { c.textContent = 'Copiada'; setTimeout(function () { c.textContent = 'Copiar mensagem'; }, 1500); });
    var b = e.target.closest('[data-ia]');
    if (!b) return;
    b.disabled = true; b.textContent = 'Escrevendo...';
    fetch('/api/relatorio-cliente/' + encodeURIComponent(chave), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(faixa) })
      .then(function (r) { return r.json(); })
      .then(function (d) { if (d.erro) throw new Error(d.erro); location.reload(); })
      .catch(function (err) { aviso.hidden = false; aviso.textContent = err.message; b.disabled = false; b.textContent = 'Escrever com IA'; });
  });
})();
</script>
</body>
</html>`;
}
