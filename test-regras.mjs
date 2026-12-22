// Regras do projeto que uma máquina consegue verificar (ver CLAUDE.md). Se uma destas falhar de propósito
// (chave nova, uso novo da rede…), combinar primeiro com o Leston e atualizar a lista aqui e no CLAUDE.md.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import * as P from './src/project.js';
import * as S from './src/shapes.js';
import { buildPrompt } from './src/prompts.js';
import { segredosNoTexto, procurarSegredos } from './segredos.mjs';
import { motivo } from './.claude/hooks/git.mjs';

let fails = 0;
const ok = (c, m) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) fails++; };
const nenhum = (lista, m) => ok(!lista.length, lista.length ? `${m} → ${lista.join(', ')}` : m);
const ler = (f) => fs.readFileSync(f, 'utf8');
const src = Object.fromEntries(fs.readdirSync('src').map((f) => [f, ler('src/' + f)]));
const css = src['style.css'];
const semComentarios = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

// ---------- repositório público ----------
nenhum(procurarSegredos('.'), 'sem chaves nem tokens nos ficheiros');
const falso = 'gh' + 'p_' + 'a1B2'.repeat(9);
ok(segredosNoTexto(`x = "${falso}"`).length === 1 && segredosNoTexto('GITHUB_' + "TOKEN: '" + 'z9'.repeat(10) + "'").length === 1 && !segredosNoTexto('wrangler secret put GITHUB_TOKEN').length, 'a procura apanha um token e ignora só o nome');
const seguidos = execFileSync('git', ['ls-files'], { encoding: 'utf8' }).split('\n');
nenhum(seguidos.filter((f) => /(^|\/)(node_modules|dist|\.wrangler)\/|(^|\/)\.(env|dev\.vars)(\.|$)/.test(f)), 'node_modules, dist e ficheiros de segredos fora do git');

// ---------- localStorage ----------
const CHAVES = ['garagem_historico', 'garagem_medidas', 'garagem_prefs', 'garagem_sync', 'garagem_temporizadores', 'oficina_perfil'];
const usadas = [...new Set(Object.values(src).flatMap((t) => [...t.matchAll(/['"`]((?:garagem|oficina)_[a-z_]+)['"`]/g)].map((m) => m[1])))].sort();
ok(usadas.join() === CHAVES.join(), `chaves do localStorage iguais às combinadas (${usadas.length})`);

// ---------- rede ----------
const REDE = ['descrever.js', 'sync.js'];
nenhum(Object.keys(src).filter((f) => !REDE.includes(f) && /\bfetch\b|XMLHttpRequest|sendBeacon|WebSocket|EventSource|\bimport\(/.test(semComentarios(src[f]))), 'só sync.js e descrever.js usam a rede');
const URLS = ['https://api-github-garagem-dados.rmleston.workers.dev', 'https://claude.ai/new'];
nenhum([...new Set(Object.values(src).flatMap((t) => t.match(/https?:\/\/[^\s"'`<>)]+/g) || []))].filter((u) => !URLS.includes(u)), 'sem endereços novos no código');
const rotas = REDE.flatMap((f) => [...src[f].matchAll(/'(\/[a-z]+)'/g)].map((m) => m[1]));
ok([...new Set(rotas)].sort().join() === '/descrever,/gravar,/ler,/lista', 'só as quatro rotas da tabela Rede');
nenhum(Object.keys(src).filter((f) => /serviceWorker|\bNotification\b|requestPermission|rel="manifest"/.test(src[f])), 'sem service worker nem notificações');

// ---------- estilo ----------
const icones = [...src['icons.js'].matchAll(/^ {2}([a-z]\w*): ?'/gm)].map((m) => m[1]);
const animados = new Set([...css.matchAll(/\.i-([a-z]\w*)/g)].map((m) => m[1]));
// ícones de botões e setas, que não aparecem em cartões: não precisam de animação
const SEM_ANIMACAO = ['inicio', 'copiar', 'abrir', 'seta', 'voltar', 'colar', 'imagem', 'explodir', 'desfazer', 'guardar', 'enquadrar', 'abrirficheiro', 'imprimir', 'apagar', 'mais', 'melhorpos', 'sol', 'lua', 'certo'];
ok(icones.length > 30, `ícones lidos (${icones.length})`);
nenhum(icones.filter((i) => !animados.has(i) && !SEM_ANIMACAO.includes(i)), 'cada ícone novo tem a sua regra .i-<nome> em style.css');
nenhum([...animados].filter((i) => !icones.includes(i)), 'nenhuma animação sem ícone');
const semImpressao = [];
let resto = semComentarios(css);
for (let i; (i = resto.search(/@media print\s*\{/)) >= 0;) { // tirar os blocos @media print
  semImpressao.push(resto.slice(0, i));
  let k = resto.indexOf('{', i) + 1;
  for (let n = 1; n && k < resto.length; k++) n += resto[k] === '{' ? 1 : resto[k] === '}' ? -1 : 0;
  resto = resto.slice(k);
}
const cssEcra = semImpressao.join('') + resto;
ok(cssEcra.length < css.length && !/a-imprimir/.test(cssEcra) && (cssEcra.match(/\.folha\b[^{]*\{[^}]*\}/g) || []).join() === '.folha { display: none; }', 'estilo da folha de cortes só dentro de @media print');
ok(!/(^|[\s,>+~}])nav\b[^{};]*\{/.test(cssEcra), 'menu de cima com #tabs, nunca "nav"');

// ---------- reparações: segurança só no pedido ----------
const rep = buildPrompt({ modo: 'reparacao', texto: 'x' });
ok(/Eletricidade:[^\n]*disjuntor/.test(rep) && /Gás[^\n]*técnico de gás[^\n]*Não dês instruções/.test(rep), 'o pedido de reparação lembra o disjuntor e recusa gás');
nenhum(['main.js', 'template.html'].filter((f) => /disjuntor|técnico de gás/i.test(src[f])), 'sem avisos de segurança na página');

// ---------- contrato: o que os pedidos ensinam, os leitores leem ----------
/** Os exemplos JSON completos do pedido, com números no lugar das letras. */
function exemplos(txt) {
  const r = [];
  for (let i = 0; i < txt.length; i++) {
    if (txt[i] !== '{') continue;
    let k = i, n = 0;
    do { n += txt[k] === '{' ? 1 : txt[k] === '}' ? -1 : 0; k++; } while (n && k < txt.length);
    const bruto = txt.slice(i, k);
    i = k - 1;
    if (bruto.includes('...')) continue;
    r.push(JSON.parse(bruto.replace('[X,Y,Z]', '[10,20,30]').replace(/\[r?x,r?y,r?z\]/g, '[0,0,0]').replace(/\[a,b\]/g, '[0,0]').replace(/:f\}/g, ':5}')));
  }
  return r;
}
const semErro = (f) => { try { f(); return null; } catch (e) { return e.message; } };
const formas = exemplos(buildPrompt({ modo: 'peca3d', texto: 'x' })).filter((e) => e.forma);
ok(formas.map((f) => f.forma).sort().join() === 'caixa,cilindro,cone,esfera', 'Peça 3D: o pedido mostra as quatro formas');
nenhum(formas.map((f) => semErro(() => S.buildSpec({ nome: 'x', operacoes: [f] }))).filter(Boolean), 'Peça 3D: shapes.js lê todos os exemplos do pedido');
const txtMadeira = buildPrompt({ modo: 'madeira', texto: 'x' });
const pecas = exemplos(txtMadeira).filter((e) => e.tipo);
ok([...new Set(pecas.map((p) => p.tipo))].sort().join() === 'parafuso,perfil,tabua,varao' && pecas.length === 5, 'madeira: o pedido mostra tábua, varão, perfil (2) e parafuso');
nenhum(pecas.map((p) => semErro(() => P.buildItems(P.parseProject({ nome: 'x', pecas: [p] })))).filter(Boolean), 'madeira: project.js lê todos os exemplos do pedido');
const opc = P.parseProject({ nome: 'x', pecas: [{ nome: 'p', tipo: 'perfil', orientacao: 'cima', espessura: 20, contorno: [[0, 0], [100, 0], [100, 100], [0, 100]], furos: [[50, 50, 10]], rotacao: [0, 0, 90], repetir: { vezes: 5, passo: [0, 80, 0] } }, ...['cavilha', 'dobradica'].map((tipo) => ({ tipo, posicao: [0, 0, 0], direcao: '-z' }))] }).pecas;
ok(opc[0].furos.length === 1 && opc[0].rotacao[2] === 90 && opc[0].vezes === 5 && opc[0].passo[1] === 80 && opc.length === 3, 'madeira: furos, rotação, repetir, cavilha e dobradiça');
nenhum(['"furos":', '"rotacao":', '"repetir":', '"vezes":', '"passo":', 'cavilha', 'dobradica'].filter((c) => !txtMadeira.includes(c)), 'madeira: o pedido ensina os campos opcionais');
const e1 = semErro(() => P.parseProject({ pecas: [{ tipo: 'tabua', medidas: [1, 1, 1] }, { nome: 'perna', tipo: 'tabua', posicao: [0, 0, 0] }] }));
ok(/Peça 2 \(perna\)/.test(e1) && /"medidas"/.test(e1), `erro de madeira diz a peça e o campo (${e1})`);
const e2 = semErro(() => S.buildSpec({ operacoes: [{ op: 'add', forma: 'cilindro', diametro: 5 }] }));
ok(/Operação 1/.test(e2) && /"altura"/.test(e2), `erro de Peça 3D diz a operação e o campo (${e2})`);

// ---------- hook do Claude Code (.claude/hooks/git.mjs) ----------
const em = (ramo) => ({ ramoAtual: () => ramo });
const TRAVA = [
  'git push --force origin dev', 'git push origin dev --force', 'git push -f', 'git push -uf origin dev', 'git push --force-with-lease origin x', 'git push origin +dev',
  'git -C . push origin dev --force', 'npm test && git push -f origin dev', 'FOO=1 git push --force', "bash -c 'git push -f'", 'echo "a" | git push --force',
  'git push origin main', 'git push origin HEAD:main', 'git push origin dev:refs/heads/main', 'git push origin --delete main', 'git push --all origin',
  'git add -f dist/index.html', 'git add --force x', 'git add -Af', 'git commit -m "x" && git push origin main',
];
nenhum(TRAVA.filter((c) => !motivo(c, em('dev'))), `hook: trava ${TRAVA.length} formas de force-push, push para main e add -f`);
const PASSA = [
  'git push', 'git push -u origin dev', 'git push origin HEAD', 'git push origin main-novo', 'git push --follow-tags origin dev', 'git push origin v1.0.0', 'git add -A', 'git add -- -f', 'git status',
  'git commit -m "nunca usar git push --force; nem git add -f"', "git commit -m \"$(cat <<'EOF'\ngit push --force origin main\nEOF\n)\"", 'grep -rn "git push -f" .', 'git fetch origin main', 'rm -f x', 'git log main..dev',
];
nenhum(PASSA.filter((c) => motivo(c, em('dev'))), `hook: deixa passar ${PASSA.length} comandos normais`);
ok(motivo('git push', em('main')) && motivo('git push origin HEAD', em('main')) && motivo('git push -u origin', em('main')) && !motivo('git push --tags', em('main')), 'hook: em main, trava o push sem ramo indicado; etiquetas passam');
ok(/segredos/.test(motivo('git commit -m x', { segredos: () => ['a.js: token'] })) && !motivo('git status', { segredos: () => ['a.js: token'] }), 'hook: trava o commit com segredos');

console.log(fails ? `\n${fails} falha(s)` : '\nTudo OK');
process.exit(fails ? 1 : 0);
