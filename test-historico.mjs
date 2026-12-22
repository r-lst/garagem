import * as H from './src/historico.js';
import { chaveDoLink, paraFicheiros } from './src/sync.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) fails++; };

// pedido → projeto
let r = H.registarPedido([], { modo: 'madeira', texto: 'uma bancada para a oficina', pedido: 'P1' }, 1000);
let L = r.lista;
const id1 = r.id;
ok(L.length === 1 && L[0].estado === 'pedido', 'pedido registado');
r = H.registarPedido(L, { id: id1, modo: 'madeira', texto: 'uma bancada de 1,2 m', pedido: 'P1b' }, 1100);
L = r.lista;
ok(L.length === 1 && L[0].texto === 'uma bancada de 1,2 m' && r.id === id1, 'mudar o pedido atualiza o mesmo');
r = H.registarPedido(L, { modo: 'plano', texto: 'pintar cadeiras', pedido: 'P2' }, 1200);
L = r.lista;
const spec = { nome: 'Bancada', pecas: [{ tipo: 'tabua' }] };
r = H.registarProjeto(L, spec, 1300);
L = r.lista;
ok(r.id === id1 && L.find((e) => e.id === id1).estado === 'projeto', 'projeto liga ao pedido de madeira');
ok(H.titulo(L.find((e) => e.id === id1)) === 'Bancada', 'título passa a ser o nome do projeto');
r = H.registarProjeto(L, spec, 1400);
ok(r.lista.length === L.length && r.id === id1, 'desenhar outra vez não repete');
r = H.registarProjeto(L, { nome: 'Estante', pecas: [] }, 1500);
L = r.lista;
ok(r.novo && L.length === 3, 'projeto sem pedido à espera cria entrada nova');
ok(H.titulo({ texto: '', modo: 'plano' }, { plano: 'Plano de trabalho' }) === 'Plano de trabalho', 'título sem texto usa o tipo');
ok(H.titulo({ texto: 'a'.repeat(30) + ' ' + 'b'.repeat(40) }).endsWith('…'), 'título comprido é cortado');

// apagar e juntar
const A = H.apagar(L, id1, 2000);
ok(H.ordenados(A).length === 2 && A.find((e) => e.id === id1).apagado, 'apagar deixa marca');
const J = H.juntar(L, A);
ok(H.ordenados(J).length === 2, 'apagado não volta ao juntar');
ok(H.iguais(H.juntar(A, L), J), 'juntar não depende da ordem');

// limite
let M = [];
for (let i = 0; i < H.MAX + 5; i++) M = H.registarPedido(M, { modo: 'outro', texto: 'p' + i, pedido: '' }, 10 + i).lista;
ok(H.ordenados(M).length === H.MAX && H.ordenados(M)[0].texto === 'p' + (H.MAX + 4), `limite de ${H.MAX}, ficam os mais recentes`);

// guardar / carregar
const mem = { d: {}, getItem(k) { return this.d[k] ?? null; }, setItem(k, v) { this.d[k] = v; } };
H.guardar(mem, L);
ok(H.carregar(mem).length === L.length, 'guardar e carregar');
mem.d[H.CHAVE] = 'lixo{';
ok(H.carregar(mem).length === 0, 'dados estragados dão lista vazia');

// cópia em ficheiro
const copia = JSON.stringify(H.exportar({ perfil: { impressora: 'K1' }, historico: L }));
const imp = H.importar(copia);
ok(imp.perfil.impressora === 'K1' && imp.historico.length === L.length, 'exportar e importar');
let msg = '';
try { H.importar('{"x":1}'); } catch (e) { msg = e.message; }
ok(msg === 'Este ficheiro não é uma cópia da Garagem.', 'erro: ' + msg);

// reparações
let R = H.registarPedido([], { modo: 'reparacao', texto: 'torneira pinga', pedido: 'PR', area: 'Canalização' }, 5000).lista;
const idR = R[0].id;
ok(H.MODOS_HIST.includes('reparacao') && R[0].area === 'Canalização' && R[0].estado === 'pedido', 'reparação entra no histórico com a área');
R = H.guardarResposta(R, idR, '  1. Causas: vedante gasto  ', 5100);
ok(R[0].resposta === '1. Causas: vedante gasto' && R[0].atualizado === 5100, 'guardar a resposta do Claude');
R = H.marcarResolvida(R, idR, true, 5200);
ok(R[0].estado === 'resolvida' && R[0].atualizado === 5200, 'marcar como resolvida');
ok(H.registarProjeto(R, { nome: 'X', pecas: [] }, 5300).novo, 'projeto de madeira não se liga a uma reparação');
ok(H.juntar(H.marcarResolvida(R, idR, false, 5400), R).find((e) => e.id === idR).estado === 'pedido', 'voltar a abrir ganha por ser mais recente');
ok(paraFicheiros(R)[`historico/${idR}.json`].resposta === '1. Causas: vedante gasto', 'a resposta vai na cópia online');

// link do telemóvel e ficheiros
ok(chaveDoLink('#k=abc123')?.chave === 'abc123' && chaveDoLink('#k=abc123').resto === '', 'chave no link #k=');
ok(chaveDoLink('#historico&k=abc')?.resto === 'historico', 'chave no link com separador');
ok(chaveDoLink('#historico') === null && chaveDoLink('') === null, 'link sem chave');
const F = paraFicheiros(H.apagar(L, L[2].id, 2100));
ok(F[`historico/${id1}.json`] && !('projeto' in F[`historico/${id1}.json`]) && F[`projetos/${id1}.json`].projeto.nome === 'Bancada', 'projeto vai em ficheiro à parte');
ok(F[`historico/${L[2].id}.json`].apagado && !F[`projetos/${L[2].id}.json`], 'apagado: só a marca');

// entradas antigas (antes de area, resposta e oficina): não alterar este exemplo
const ANTIGO = '[{"id":"velho001","criado":1000,"atualizado":1000,"modo":"madeira","estado":"pedido","texto":"banco","pedido":"P","nome":"","projeto":null},{"id":"velho002","criado":900,"atualizado":950,"modo":"madeira","estado":"projeto","texto":"","pedido":"","nome":"Mesa","projeto":{"nome":"Mesa","pecas":[]}},{"id":"velho003","atualizado":800,"apagado":true}]';
const V = H.carregar({ getItem: () => ANTIGO });
ok(H.ordenados(V).map((e) => H.titulo(e)).join() === 'banco,Mesa', 'entradas antigas: leem-se e têm título');
ok(H.marcarOficina(V, 'velho002', 'cortar', 'c|x', true, 2000)[1].oficina.cortar['c|x'] && H.guardarResposta(V, 'velho002', 'ok', 2000)[1].resposta === 'ok', 'entradas antigas: dá para riscar e guardar a resposta');
ok(H.juntar(V, V).length === 3 && Object.keys(paraFicheiros(V)).length === 4, 'entradas antigas: juntam-se e vão na cópia online');

console.log(fails ? `\n${fails} falha(s)` : '\nTudo OK');
process.exit(fails ? 1 : 0);
