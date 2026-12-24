// node servidor/cambio.teste.js : confere quando o alerta de câmbio avisa
import assert from 'node:assert/strict';
process.env.PASTA_DADOS ||= '/tmp';
const { decidir } = await import('./cambio.js');
const antes = [5.5, 5.6, 5.7];
assert.deepEqual(decidir('USD', 5.6, 0.3, antes), [], 'no meio, sem aviso');
assert.equal(decidir('USD', 5.4, 0, antes)[0].direcao, 'baixa');
assert.equal(decidir('USD', 5.4, 0, antes)[0].titulo, '📉 Dólar em baixa: R$ 5,40');
assert.equal(decidir('EUR', 5.8, 0, antes)[0].direcao, 'alta');
assert.equal(decidir('USD', 5.5, 0, antes).length, 0, 'igual ao mínimo não repete');
assert.equal(decidir('USD', 5.6, 2.1, antes)[0].texto, 'Subiu 2,1% hoje. Caro para comprar agora.');
assert.equal(decidir('USD', 5.6, -2, antes)[0].direcao, 'baixa');
assert.equal(decidir('USD', 5.6, 0, antes, { acima: 5.55 })[0].texto, 'Acima do seu corte de R$ 5,55. Caro para comprar agora.');
assert.equal(decidir('USD', 5.6, 0, [], {}).length, 0, 'sem histórico, sem aviso');
console.log('cambio ok');
