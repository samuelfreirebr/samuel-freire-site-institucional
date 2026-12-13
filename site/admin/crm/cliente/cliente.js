/* Ficha do cliente em página própria: /admin/crm/cliente/#<id>
   (ou #<id>&<aba> para abrir direto numa aba). Tudo salva na hora;
   os dados de cadastro, pelo "Editar dados". */

import { ico } from '../../icones.js';
import {
  $, $$, esc, avisar, salvarCliente, anotar, carregarCrm, normalizar, documentos, mesmoCliente, NOMES, LEADS,
  dataCurta, quando, prazoTexto, iniciais, selo, whatsapp, abertas, atrasadas, proximaTarefa,
  diasNaEtapa, situacaoLead, ordenarTarefas, linhaTarefa, tarefasClickup, ligarLista, abrirTarefa, ligarBusca, copiar, salvarTarefa,
} from '../comum.js?v=20261113c';
import { iniciarProjeto, desenharProjeto } from './projeto-admin.js?v=20261213a';

const [id, abaInicial] = decodeURIComponent(location.hash.slice(1)).split('&');
let c = null, todos = [], etapas = [], origens = [], docs = { propostas: [], formularios: [] };
const CAMPOS = ['nome', 'servico', 'contato', 'origemLead', 'proximoContato', 'motivoPerda', 'tipo'];
// Materiais que quase todo cliente manda. Clique para pôr na lista.
const SUGESTOES = ['Logo em alta', 'Fotos', 'Textos', 'Acesso ao domínio', 'Acesso à hospedagem', 'Identidade visual', 'Depoimentos', 'Redes sociais'];

function guardar(salvo) {
  c = normalizar(salvo);
  const i = todos.findIndex((x) => x.id === c.id);
  if (i >= 0) todos[i] = c;
  desenhar();
}
const salvar = async (dado) => guardar(await salvarCliente({ id: c.id, ...dado }));
const tarefasDaqui = () => ordenarTarefas((c.atividades || []).map((t) => ({ ...t, cliente: c })));
const nova = (extra = {}) => abrirTarefa({ cliente: c, clientes: todos, aoSalvar: guardar, ...extra });

/* ---------- cabeçalho ---------- */

/* Foto ou logo do cliente: reduz no navegador (círculo de 256 px) e guarda na ficha. */
function ligarFoto() {
  const campo = $('#foto-arq');
  $('#trocar-foto').addEventListener('click', () => campo.click());
  campo.addEventListener('change', async () => {
    const f = campo.files[0]; campo.value = '';
    if (!f) return;
    try {
      const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = URL.createObjectURL(f); });
      const k = document.createElement('canvas'); k.width = k.height = 256;
      const x = k.getContext('2d'), lado = Math.min(img.width, img.height);
      x.drawImage(img, (img.width - lado) / 2, (img.height - lado) / 2, lado, lado, 0, 0, 256, 256);
      let foto = k.toDataURL('image/png');
      if (foto.length > 110000) foto = k.toDataURL('image/webp', .85);
      if (foto.length > 110000) return avisar('A imagem ficou pesada. Use uma mais simples.', 'erro');
      await salvar({ foto });
      avisar('Foto atualizada.');
    } catch { avisar('Não consegui ler essa imagem.', 'erro'); }
  });
}

function desenharCabecalho() {
  document.title = `${c.nome} | CRM Samuel Freire`;
  $('#topo-nome').textContent = c.nome;
  $('#avatar').innerHTML = c.foto ? `<img src="${esc(c.foto)}" alt="">` : esc(iniciais(c.nome));
  $('#nome').innerHTML = esc(c.nome) + selo(c);
  const zap = whatsapp(c);
  $('#whats').hidden = !zap;
  if (zap) $('#whats').href = zap;
  $('#ver-cliente').href = `/cliente/?crm=${c.id}`;
  $('#servico').textContent = [c.servico || 'Sem serviço na ficha', c.contato].filter(Boolean).join(' · ');
  $('#etapa').value = c.etapa;
  $('#ficha').dataset.etapa = c.etapa;

  const lead = LEADS.includes(c.etapa), s = situacaoLead(c), prox = proximaTarefa(c);
  const faltam = c.materiais.filter((m) => m.estado === 'falta').length, atraso = atrasadas(c).length;
  const dias = diasNaEtapa(c);
  const parte = (txt, icone, alerta = false, classe = '') => `<span class="fc-chip${alerta ? ' fc-chip--alerta' : ''}${classe ? ' ' + classe : ''}">${ico(icone).outerHTML}${txt}</span>`;
  $('#meta').innerHTML = [
    parte(`<b>${esc(etapas.find((e) => e.id === c.etapa)?.nome || '')}</b> há ${dias} dia${dias === 1 ? '' : 's'}`, 'situacao', false, 'fc-chip--etapa'),
    lead ? parte(c.proximoContato ? `Follow-up ${esc(prazoTexto(c.proximoContato))}` : 'Sem follow-up marcado', 'calendario', Boolean(s?.alerta))
      : parte(prox ? `Próxima: ${esc(prox.titulo)}${prox.prazo ? ' (' + esc(prazoTexto(prox.prazo)) + ')' : ''}` : 'Sem tarefa aberta', 'tarefas'),
    atraso ? parte(`${atraso} atrasada${atraso > 1 ? 's' : ''}`, 'bandeira', true) : '',
    !lead && faltam ? parte(`${faltam} material${faltam > 1 ? 'is' : ''} faltando`, 'caixa', true) : '',
  ].filter(Boolean).join('');

  const contar = (sel, n) => { $(sel).textContent = n || ''; };
  contar('#n-tarefas', abertas(c).length);
  contar('#n-materiais', c.materiais.filter((m) => m.estado === 'falta').length && `${c.materiais.filter((m) => m.estado === 'falta').length} faltando`);
}

/* ---------- Resumo ---------- */

function desenharResumo() {
  const forms = docs.formularios.filter((f) => mesmoCliente(c.nome, f.cliente || f.titulo));
  const falta = [
    ...atrasadas(c).map((a) => ({ txt: a.titulo, apoio: `Atrasada desde ${dataCurta(a.prazo)}`, alerta: true })),
    ...(situacaoLead(c)?.alerta ? [{ txt: 'Falar com o lead', apoio: situacaoLead(c).texto, alerta: true }] : []),
    ...c.materiais.filter((m) => m.estado === 'falta').map((m) => ({ txt: `Material: ${m.nome}`, apoio: 'Ainda não chegou' })),
    ...forms.filter((f) => !f.respondidoEm).map((f) => ({ txt: 'Briefing sem resposta', apoio: f.titulo || 'Formulário enviado' })),
  ];
  $('#falta').innerHTML = falta.slice(0, 8).map((f) => `<li><span class="fc-falta${f.alerta ? ' atraso' : ''}">
      <span class="crm-lista__txt"><b>${esc(f.txt)}</b><small>${esc(f.apoio || '')}</small></span></span></li>`).join('')
    ;
  $('#falta').closest('article').hidden = !falta.length;
}

/* ---------- Tarefas ---------- */

function desenharTarefas() {
  const feitas = $('#ver-feitas').checked;
  $('#tarefas').innerHTML = tarefasDaqui().filter((t) => feitas || t.estado !== 'feita').map((t) => linhaTarefa(t, { mostrarCliente: false })).join('')
    || '<li class="vazio">Nenhuma tarefa. Use "Nova tarefa".</li>';
}

/* ---------- ClickUp (só leitura) ---------- */

let clickup = [];
async function buscarClickup() {
  clickup = await tarefasClickup(todos);
  desenharResumo();
  desenharClickup();
}

const doClickup = () => clickup.filter((t) => t.cliente.id === c.id);

function desenharClickup() {
  const daqui = doClickup().sort((a, b) => (a.prazo || '9999').localeCompare(b.prazo || '9999'));
  for (const caixa of $$('[data-clickup]')) {
    caixa.hidden = !daqui.length;
    caixa.querySelector('.fc-cu-n').textContent = daqui.length;
  }
  $('#clickup').innerHTML = daqui.map((t) => linhaTarefa(t, { mostrarCliente: false })).join('');
}

/* ---------- Materiais ---------- */

function desenharMateriais() {
  const campo = $('#drive-form').elements.drive;
  if (document.activeElement !== campo) campo.value = c.drive || '';
  $('#drive-abrir').hidden = !c.drive;
  if (c.drive) $('#drive-abrir').href = c.drive;
  const falta = c.materiais.filter((m) => m.estado === 'falta').length;
  $('#mat-resumo').textContent = c.materiais.length ? (falta ? `${c.materiais.length - falta} de ${c.materiais.length} recebidos` : 'Tudo recebido') : 'Nada pedido ainda';
  $('#pedir-materiais').hidden = !falta;
  $('#materiais').innerHTML = c.materiais.map((m, i) => `<li data-i="${i}" data-estado="${m.estado}">
      <label class="fc-mat__check"><input type="checkbox" data-campo="recebido"${m.estado === 'recebido' ? ' checked' : ''}> <span>${esc(m.nome)}</span></label>
      ${m.estado === 'recebido' ? '' : '<span class="fc-mat__estado">Falta</span>'}
      <input type="text" data-campo="link" value="${esc(m.link)}" placeholder="Link do arquivo" aria-label="Link de ${esc(m.nome)}">
      ${m.link ? `<a class="fc-ibtn" href="${esc(m.link)}" target="_blank" rel="noopener" title="Abrir" aria-label="Abrir ${esc(m.nome)}">${ico('abrir').outerHTML}</a>` : ''}
    </li>`).join('');
  const tem = new Set(c.materiais.map((m) => m.nome.toLowerCase()));
  const faltam = SUGESTOES.filter((s) => !tem.has(s.toLowerCase()));
  $('#sugestoes').innerHTML = faltam.length ? '<span>Sugestões:</span>' + faltam.map((s) => `<button class="mini" type="button" data-sugestao="${esc(s)}">+ ${esc(s)}</button>`).join('') : '';
}

/* ---------- Documentos: proposta, briefing e contrato ----------
   Valem as propostas ligadas ao cliente (c.propostas) e, enquanto não
   houver ligação, as que têm o mesmo nome. O briefing e o contrato de
   uma proposta usam o mesmo id dela. */

const contratos = {};   // id da proposta -> contrato (busca uma vez por proposta)
const ligadas = () => {
  const ids = new Set(c.propostas || []);
  return docs.propostas.filter((p) => ids.has(p.id) || (!ids.size && mesmoCliente(c.nome, p.cliente)));
};
const FASE = { preparo: 'Em preparo', enviada: 'Enviada', aprovada: 'Aprovada', contrato: 'Contrato enviado', assinado: 'Contrato assinado', briefing: 'Briefing enviado', producao: 'Em produção', entregue: 'Entregue' };

async function buscarContratos() {
  await Promise.all(ligadas().filter((p) => !(p.id in contratos)).map((p) =>
    fetch(`/api/contratos/${encodeURIComponent(p.id)}`).then((r) => (r.ok ? r.json() : {})).then((k) => { contratos[p.id] = k; }).catch(() => { contratos[p.id] = {}; })));
  desenharBriefing();
}

function desenharBriefing() {
  const props = ligadas();
  const ids = new Set(c.propostas || []);
  const forms = docs.formularios.filter((f) => props.some((p) => p.id === f.proposta || p.id === f.id) || (!props.length && mesmoCliente(c.nome, f.cliente || f.titulo)));
  const estado = (ok, sim, nao) => `<span class="fc-estado${ok ? ' ok' : ''}">${ok ? sim : nao}</span>`;
  const cartao = (p) => {
    const f = forms.find((x) => x.proposta === p.id || x.id === p.id);
    const k = contratos[p.id];
    const temContrato = Boolean(k?.texto);
    return `<article class="crm-card-box fc-prop">
      <header class="fc-bloco__cab">
        <span class="fc-ico">${ico('proposta').outerHTML}</span>
        <div class="fc-bloco__tit"><h3>Contrato e briefing</h3><p class="fc-dica">${esc(p.cliente || p.titulo || '')}${p.titulo && p.cliente ? ' · ' + esc(p.titulo) : ''}</p></div>
        ${p.fase ? `<span class="crm-etapa" data-etapa="${p.fase === 'aprovada' || p.fase === 'assinado' ? 'andamento' : 'proposta'}">${FASE[p.fase] || p.fase}</span>` : ''}
      </header>
      <ol class="fc-trilha">
        <li>${estado(p.publicada, 'Proposta no ar', 'Proposta em rascunho')}
          <span><a class="mini" href="/admin/propostas/#${encodeURIComponent(p.id)}" target="_blank" rel="noopener">Editar</a>${p.publicada ? `<a class="mini" href="/propostas/${encodeURIComponent(p.id)}" target="_blank" rel="noopener">Ver</a>` : ''}</span></li>
        <li>${f ? estado(f.respondidoEm, `Briefing respondido ${quando(f.respondidoEm || '')}`, f.parciais ? 'Briefing começado' : 'Briefing sem resposta') : estado(false, '', 'Sem briefing')}
          <span>${f ? `<button class="mini" type="button" data-copiar-link="${esc(f.link)}">Copiar link</button><a class="mini" href="/admin/formularios/" target="_blank" rel="noopener">Respostas</a>` : '<a class="mini" href="/admin/formularios/" target="_blank" rel="noopener">Criar</a>'}</span></li>
        <li>${k === undefined ? '<span class="fc-estado">Contrato…</span>' : estado(temContrato, 'Contrato gerado', 'Sem contrato')}
          <span>${temContrato ? `<a class="mini" href="/contratos/${encodeURIComponent(p.id)}" target="_blank" rel="noopener">Abrir</a>` : '<a class="mini" href="/admin/contratos/" target="_blank" rel="noopener">Gerar</a>'}</span></li>
      </ol>
      ${ids.has(p.id) ? `<button class="fc-desligar" type="button" data-desligar="${esc(p.id)}">Desligar esta proposta</button>` : '<p class="fc-dica">Ligada pelo nome. <button class="fc-desligar" type="button" data-ligar="' + esc(p.id) + '">Confirmar ligação</button></p>'}
    </article>`;
  };
  const livres = docs.propostas.filter((p) => !props.includes(p));
  const escolher = `<div class="fc-add"><select id="ligar-proposta" aria-label="Proposta para ligar"><option value="">${livres.length ? 'Escolha a proposta' : 'Nenhuma proposta disponível'}</option>${livres.map((p) => `<option value="${esc(p.id)}">${esc(p.cliente || p.id)}: ${esc((p.titulo || '').replace(/\s+/g, ' ').slice(0, 50))}</option>`).join('')}</select>
      <button class="mini mini--ativo" type="button" data-ligar-escolhida><span class="mini__ico">${ico('elo').outerHTML}</span>Ligar</button></div>`;
  $('#briefing').innerHTML = props.map(cartao).join('') + (props.length
    ? `<details class="crm-card-box fc-ligar fc-mais"><summary>Ligar outra proposta</summary>${escolher}</details>`
    : `<article class="crm-card-box fc-bloco fc-ligar">
      <header class="fc-bloco__cab">
        <span class="fc-ico">${ico('proposta').outerHTML}</span>
        <div class="fc-bloco__tit"><h3>Contrato e briefing</h3><p class="fc-dica">Ligue a proposta deste cliente. O briefing e o contrato vêm junto.</p></div>
      </header>${escolher}</article>`);
}

/* ---------- Notas e linha do tempo ---------- */

const itemLinha = (l) => `<li data-origem="${l.origem}" data-tipo="${l.tipo || 'evento'}">
    <time datetime="${l.data}">${new Date(l.data).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}${l.origem === 'claude' ? ' · Claude' : ''}${l.tipo === 'nota' ? ' · Nota' : ''}</time>
    <span>${esc(l.texto)}</span></li>`;

function desenharNotas() {
  $('#linha').innerHTML = [...(c.linha || [])].reverse().map(itemLinha).join('')
    + (c.notas ? `<li data-tipo="nota"><time>Anotação antiga da ficha</time><span>${esc(c.notas)}</span></li>` : '');
}

function desenhar() { desenharProjeto(); desenharCabecalho(); desenharResumo(); desenharTarefas(); desenharMateriais(); desenharBriefing(); desenharNotas(); desenharClickup(); }

/* ---------- ações ---------- */

const ABAS_ANTIGAS = { resumo: 'projeto', tarefas: 'projeto', materiais: 'arquivos', briefing: 'arquivos', notas: 'historico', linha: 'historico' };
function irPara(aba) {
  aba = ABAS_ANTIGAS[aba] || aba;
  if (!$(`[data-painel="${aba}"]`)) aba = 'projeto';
  $$('[data-aba]').forEach((x) => x.setAttribute('aria-selected', String(x.dataset.aba === aba)));
  $$('[data-painel]').forEach((p) => { p.hidden = p.dataset.painel !== aba; });
  history.replaceState(null, '', `#${c.id}${aba === 'projeto' ? '' : '&' + aba}`);
}

function ligar() {
  ligarFoto();
  $$('main [data-ico]').forEach((e) => e.replaceChildren(ico(e.dataset.ico)));
  $$('[data-aba]').forEach((b) => b.addEventListener('click', () => irPara(b.dataset.aba)));
  $('#ficha').addEventListener('click', (e) => {
    const ir = e.target.closest('[data-ir]');
    if (ir) irPara(ir.dataset.ir);
    if (e.target.closest('[data-nova-tarefa]')) nova();
  });

  $('#etapa').addEventListener('change', (e) => salvar({ etapa: e.target.value }).then(() => avisar('Etapa atualizada.')).catch((err) => avisar(err.message, 'erro')));
  ligarLista($('#tarefas'), { achar: () => c, aoSalvar: guardar, clientes: () => todos });
  $('#ver-feitas').addEventListener('change', desenharTarefas);

  // Pasta do Drive com os materiais do cliente.
  $('#drive-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = e.target.elements.drive.value.trim();
    if (v && !/^https?:\/\//i.test(v)) return avisar('O link precisa começar com https://.', 'erro');
    salvar({ drive: v }).then(() => avisar(v ? 'Pasta do Drive salva.' : 'Pasta do Drive tirada.')).catch((err) => avisar(err.message, 'erro'));
  });

  // Materiais: marcar recebido e colar o link salvam na hora.
  $('#materiais').addEventListener('change', (e) => {
    const li = e.target.closest('li[data-i]');
    if (!li) return;
    const materiais = structuredClone(c.materiais), m = materiais[li.dataset.i];
    if (e.target.dataset.campo === 'recebido') m.estado = e.target.checked ? 'recebido' : 'falta';
    if (e.target.dataset.campo === 'link') {
      const v = e.target.value.trim();
      if (v && !/^https?:\/\//i.test(v)) return avisar('O link precisa começar com http:// ou https://.', 'erro');
      m.link = v;
    }
    salvar({ materiais }).catch((err) => avisar(err.message, 'erro'));
  });
  const addMaterial = (nome, link = '') => salvar({ materiais: [...c.materiais, { nome, link, estado: 'falta' }] }).catch((err) => avisar(err.message, 'erro'));
  $('#sugestoes').addEventListener('click', (e) => { const b = e.target.closest('[data-sugestao]'); if (b) addMaterial(b.dataset.sugestao); });
  $('#add-material').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target.elements;
    if (f.link.value.trim() && !/^https?:\/\//i.test(f.link.value.trim())) return avisar('O link precisa começar com http:// ou https://.', 'erro');
    await addMaterial(f.nome.value.trim(), f.link.value.trim());
    e.target.reset();
  });
  $('#pedir-materiais').addEventListener('click', () => {
    const faltam = c.materiais.filter((m) => m.estado === 'falta');
    if (!faltam.length) return avisar('Nada faltando na lista de materiais.');
    const primeiro = (c.contato || '').split(/[,·-]/)[0].trim();
    copiar(`Oi${primeiro ? ', ' + primeiro : ''}! Para seguir com o projeto, ainda preciso de:\n\n${faltam.map((m) => `• ${m.nome}`).join('\n')}\n\nPode mandar por aqui mesmo ou numa pasta do Drive. Obrigado!`,
      'Mensagem copiada. Cole no WhatsApp do cliente.');
  });

  // Põe na fila do Claude do Mac: ele lê a conversa do WhatsApp e baixa o que serve para o projeto.
  $('#examinar-materiais').addEventListener('click', async () => {
    const aberta = (c.atividades || []).find((a) => a.etiquetas?.includes('materiais-whatsapp') && a.estado !== 'feita' && ['fila', 'trabalhando'].includes(a.claude));
    if (aberta) return avisar('Esse pedido já está com o Claude.');
    try {
      guardar(await salvarTarefa(c, {
        titulo: 'Examinar e baixar materiais do WhatsApp', prioridade: 'alta', claude: 'fila', etiquetas: ['materiais-whatsapp'],
        descricao: 'Ler toda a conversa do WhatsApp com este cliente, decidir o que serve para o projeto (fotos, logos, prints, documentos, áudios, links, dados do negócio) e baixar tudo em 02-MATERIAIS na pasta do cliente. Passo a passo no texto da fila do Claude.',
      }));
      avisar('Na fila do Claude. Ele começa em até 1 minuto e deixa o resultado na tarefa.');
    } catch (err) { avisar(err.message, 'erro'); }
  });

  $('#briefing').addEventListener('click', (e) => {
    const b = e.target.closest('[data-copiar-link]');
    if (b) copiar(`${location.origin}/perguntas/${b.dataset.copiarLink}`, 'Link do briefing copiado.');
    // Ligar e desligar propostas: só mexe na lista do cliente, nunca na proposta.
    const atual = new Set(c.propostas || []);
    const ligar = (id) => { atual.add(id); return salvar({ propostas: [...atual] }).then(buscarContratos); };
    if (e.target.closest('[data-ligar]')) ligar(e.target.closest('[data-ligar]').dataset.ligar).catch((err) => avisar(err.message, 'erro'));
    if (e.target.closest('[data-ligar-escolhida]')) {
      const id = $('#ligar-proposta').value;
      if (id) ligar(id).then(() => avisar('Proposta ligada.')).catch((err) => avisar(err.message, 'erro'));
    }
    const d = e.target.closest('[data-desligar]');
    if (d) { atual.delete(d.dataset.desligar); salvar({ propostas: [...atual] }).catch((err) => avisar(err.message, 'erro')); }
  });

  $('#add-nota').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      guardar(await anotar(c.id, e.target.elements.texto.value.trim(), 'nota'));
      e.target.reset();
      avisar('Nota guardada.');
    } catch (err) { avisar(err.message, 'erro'); }
  });
}

const editarClique = () => {
  if (!c) return;
  const f = $('#form').elements;
  for (const k of CAMPOS) f[k].value = c[k] ?? '';
  $('#ed-lead').hidden = !LEADS.includes(c.etapa);
  $('#jan').showModal();
};
document.addEventListener('click', (e) => { if (e.target.closest('#editar')) editarClique(); });
$('#jan [data-fechar]').onclick = () => $('#jan').close();
$('#apagar').onclick = async () => {
  if (!c || !confirm(`Apagar ${c.nome} do CRM? Não dá para desfazer.`)) return;
  const r = await fetch(`/api/crm/${c.id}`, { method: 'DELETE' });
  if (!r.ok) return avisar((await r.json().catch(() => ({}))).erro || 'Não deu para apagar.', 'erro');
  location.replace('/admin/crm/#clientes');
};
$('#form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target.elements, dado = {};
  for (const k of CAMPOS) dado[k] = f[k].value;
  try { await salvar(dado); $('#jan').close(); avisar('Dados salvos.'); }
  catch (err) { avisar(err.message, 'erro'); }
});

async function carregar() {
  const [d, ds] = await Promise.all([carregarCrm(), documentos()]);
  todos = d.clientes; etapas = d.etapas; origens = d.origens || []; docs = ds;
  const achado = todos.find((x) => x.id === id);
  if (!achado) {
    $('#ficha').innerHTML = '<p class="vazio">Cliente não encontrado. <a href="/admin/crm/#clientes">Voltar para a lista</a>.</p>';
    return;
  }
  const primeira = !c;
  c = achado;
  if (primeira) {
    $('#ficha').replaceChildren($('#modelo').content.cloneNode(true));
    $('#etapa').innerHTML = etapas.map((e) => `<option value="${e.id}">${esc(e.nome)}</option>`).join('');
    $('#f-origem').innerHTML = '<option value="">Não informada</option>' + origens.map((o) => `<option value="${o}">${NOMES.origem[o] || o}</option>`).join('');
    iniciarProjeto({ cliente: () => c, salvar, guardar, avisar });
    ligar();
    irPara(abaInicial || 'projeto');
  }
  desenhar();
  buscarContratos();
  buscarClickup();
}

$('#buscar').onclick = ligarBusca(() => todos);
carregar().catch((e) => { $('#ficha').innerHTML = `<p class="vazio">${esc(e.message)}</p>`; });
// O Claude pode ter mexido enquanto a aba estava em segundo plano.
let ultimaCarga = Date.now();   // no máximo uma recarga por minuto
addEventListener('focus', () => {
  if (!c || document.querySelector('dialog[open]') || document.activeElement?.matches('input, textarea') || Date.now() - ultimaCarga < 60000) return;
  ultimaCarga = Date.now();
  carregar().catch(() => {});
});
addEventListener('hashchange', () => { if (decodeURIComponent(location.hash.slice(1)).split('&')[0] !== c?.id) location.reload(); });
