/* node servidor/projeto.teste.js: confere a conta de dias úteis e a
   distribuição do modelo pelo prazo (site/cliente/projeto.js). */
import assert from 'node:assert/strict';
import { maisUteis, uteisEntre, distribuir, MODELOS, situacao, linhaDoTempo, estadoNaData, concluir } from '../site/cliente/projeto.js';

assert.equal(maisUteis('2026-12-03', 0), '2026-12-03');
assert.equal(maisUteis('2026-12-05', 0), '2026-12-07');           // sábado vira segunda
assert.equal(maisUteis('2026-12-24', 1), '2026-12-28');           // pula o Natal e o fim de semana
assert.equal(uteisEntre('2026-12-07', '2026-12-14'), 5);
// 40 dias úteis a partir de 03/12/2026, sem 25/12 e 01/01.
assert.equal(maisUteis('2026-12-03', 40), '2027-02-01');

const e = distribuir(MODELOS.site.etapas, '2026-12-03', '2027-01-29');
assert.equal(e[0].inicio, '2026-12-03');                           // marco do começo
assert.equal(e.find((x) => x.titulo === 'Site no ar').inicio, '2027-01-29');
assert.ok(e.filter((x) => x.quem !== 'marco' && x.titulo !== 'Suporte').every((x) => x.fim < '2027-01-29' && x.inicio <= x.fim));
const dir = e.find((x) => x.titulo === 'Direção visual'), copy = e.find((x) => x.titulo === 'Copy das páginas');
assert.equal(dir.inicio, copy.inicio);                             // "junto" começa junto
assert.ok(e.find((x) => x.titulo === 'Layout da Home').inicio > copy.inicio);
assert.equal(e.at(-1).fim, '2027-03-30');                          // suporte: 60 dias corridos

// Estado pela data: em 04/12 os marcos do começo já passaram e o briefing e os materiais estão com o cliente.
const s = situacao({ etapas: e }, '2026-12-04');
assert.equal(s.feitas, 2);
assert.equal(s.comVoce.length, 2);
assert.equal(estadoNaData(dir, '2026-12-09'), 'afazer');
assert.equal(estadoNaData(dir, '2026-12-10'), 'andamento');
assert.equal(estadoNaData(dir, '2026-12-18'), 'feita');
assert.equal(estadoNaData({ ...dir, estado: 'ajustes' }, '2026-12-30'), 'ajustes');   // escolha manual vence a data
assert.ok(linhaDoTempo({ prazo: '2027-01-29', etapas: e }, { hoje: '2026-12-10' }).includes('pj-hoje'));
// Concluir: briefing feito 1 dia antes puxa para trás o que vem depois e o prazo; o que já foi feito fica.
const pc = { prazo: '2027-01-20', etapas: [
  { id: 'a', inicio: '2026-12-01', fim: '2026-12-01', estado: 'feita' },
  { id: 'b', inicio: '2026-12-03', fim: '2026-12-05', estado: 'auto' },
  { id: 'c', inicio: '2026-12-03', fim: '2026-12-06', estado: 'auto' },
  { id: 'd', inicio: '2026-12-06', fim: '2026-12-10', estado: 'auto' },
] };
assert.equal(concluir(pc, 'b', '2026-12-04'), -1);
assert.deepEqual(pc.etapas.map((x) => [x.inicio, x.fim, x.estado]), [
  ['2026-12-01', '2026-12-01', 'feita'], ['2026-12-03', '2026-12-04', 'feita'],
  ['2026-12-03', '2026-12-06', 'auto'], ['2026-12-05', '2026-12-09', 'auto']]);
assert.equal(pc.prazo, '2027-01-19');
assert.equal(concluir(pc, 'c', '2026-12-08'), 2);                  // atrasou: empurra para frente
assert.deepEqual([pc.etapas[3].inicio, pc.prazo], ['2026-12-07', '2027-01-21']);
console.log('projeto: tudo certo');
