// Hook do Claude Code (antes de cada comando): trava force-push, push para main, `git add -f`,
// e commits ou pushes com segredos à vista.
// É um aviso cedo, não a fechadura: `main` está protegido no próprio GitHub.
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const PROTEGIDOS = new Set(['main', 'master']);
const ANTES = new Set(['sudo', 'env', 'command', 'builtin', 'time', 'nice', 'nohup', 'exec', 'xargs', 'then', 'do', 'else', 'if', 'while', 'until', '!', '{', '&']);
const COM_VALOR = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--exec-path', '--config-env']);

/** Parte um comando em partes (por ; & | parênteses e linhas), cada uma em palavras. Respeita aspas. */
export function partir(cmd) {
  // o corpo de um heredoc é texto (ex.: mensagem de commit), não comandos
  const s = cmd.replace(/<<-?\s*(['"]?)([A-Za-z_]\w*)\1([^\n]*)\n[\s\S]*?\n[ \t]*\2(?=\s|\)|$)/g, '$3').replace(/\\\r?\n/g, ' ');
  const partes = [];
  let palavras = [], p = null;
  const fimPalavra = () => { if (p !== null) palavras.push(p); p = null; };
  const fimParte = () => { fimPalavra(); if (palavras.length) partes.push(palavras); palavras = []; };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "'" || c === '"') {
      p ??= '';
      for (i++; i < s.length && s[i] !== c; i++) {
        if (c === '"' && s[i] === '\\' && /["\\$`]/.test(s[i + 1] || '')) i++;
        p += s[i];
      }
    } else if (c === '\\' && i + 1 < s.length && /[\s"'\\;&|()]/.test(s[i + 1])) p = (p ?? '') + s[++i];
    else if (/[;&|()`\n]/.test(c)) fimParte();
    else if (/\s/.test(c)) fimPalavra();
    else p = (p ?? '') + c;
  }
  fimParte();
  return partes;
}

const temCurta = (a, letra) => /^-[A-Za-z]+$/.test(a) && a.includes(letra);

/** Motivo para travar o comando, ou null. `ramoAtual(dir)` diz o ramo em uso; `segredos(dir)` lista os segredos. */
export function motivo(cmd, { ramoAtual = () => '', segredos = () => [] } = {}) {
  for (const palavras of partir(cmd)) {
    let i = 0;
    while (i < palavras.length && (ANTES.has(palavras[i]) || /^\w+=/.test(palavras[i]))) i++;
    const prog = (palavras[i] || '').split(/[\\/]/).pop().replace(/\.exe$/i, '');
    if (/^(ba|z|da)?sh$|^(pwsh|powershell)$/i.test(prog)) {
      const k = palavras.findIndex((a, n) => n > i && (/^-[a-z]*c$/.test(a) || /^-command$/i.test(a)));
      const m = k > 0 && motivo(palavras[k + 1] || '', { ramoAtual, segredos });
      if (m) return m;
      continue;
    }
    if (prog !== 'git') continue;
    let dir = null;
    for (i++; i < palavras.length && palavras[i].startsWith('-'); i++) {
      if (palavras[i] === '-C') dir = palavras[i + 1];
      if (COM_VALOR.has(palavras[i])) i++;
    }
    const sub = palavras[i];
    const args = palavras.slice(i + 1);
    const fim = args.indexOf('--');
    const opcoes = (fim < 0 ? args : args.slice(0, fim)).filter((a) => a.startsWith('-'));

    if ((sub === 'add' || sub === 'stage') && opcoes.some((a) => /^--f/.test(a) || temCurta(a, 'f'))) {
      return 'git add -f está proibido neste projeto: o .gitignore existe para deixar esses ficheiros de fora.';
    }
    if (sub === 'push') {
      const livres = [];
      for (let k = 0; k < args.length; k++) {
        if (['-o', '--push-option', '--repo', '--receive-pack', '--exec'].includes(args[k])) k++;
        else if (!args[k].startsWith('-')) livres.push(args[k]);
      }
      const refs = livres.slice(1);
      if (opcoes.some((a) => /^--(forc|mir)/.test(a) || temCurta(a, 'f')) || refs.some((r) => r.startsWith('+'))) {
        return 'Force-push está proibido neste projeto. Se o push foi recusado, faz fetch e merge, ou usa um ramo novo.';
      }
      const atual = () => ramoAtual(dir);
      const destinos = refs.map((r) => (r.includes(':') ? r.split(':').pop() : r).replace(/^refs\/heads\//, '')).map((d) => (d === 'HEAD' || d === '@' ? atual() : d));
      const soEtiquetas = opcoes.includes('--tags') && !refs.length;
      if (!refs.length && !soEtiquetas) destinos.push(atual());
      if (destinos.some((d) => PROTEGIDOS.has(d)) || opcoes.some((a) => a === '--all' || a === '--branches')) {
        return 'Push direto para main está proibido: é o que o pai vê. Trabalha em dev e abre um pull request para main.';
      }
    }
    if (sub === 'commit' || sub === 'push') {
      const s = segredos(dir);
      if (s.length) return `Há segredos à vista (repositório público): ${s.join('; ')}. Tira-os antes de continuar.`;
    }
  }
  return null;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let txt = '';
  for await (const c of process.stdin) txt += c;
  const e = JSON.parse(txt);
  const cwd = e.cwd || process.cwd();
  const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  const { procurarSegredos } = await import(pathToFileURL(path.join(raiz, 'segredos.mjs')));
  const noDir = (d) => (d ? path.resolve(cwd, d) : cwd);
  const m = motivo(e.tool_input?.command || '', {
    ramoAtual: (d) => { try { return execFileSync('git', ['branch', '--show-current'], { cwd: noDir(d), encoding: 'utf8' }).trim(); } catch { return ''; } },
    segredos: (d) => { try { return procurarSegredos(execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd: noDir(d), encoding: 'utf8' }).trim()); } catch { return []; } },
  });
  if (m) console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: m } }));
}
