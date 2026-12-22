// Procura chaves e tokens nos ficheiros que o git vê (seguidos, e novos que não estão no .gitignore).
// Usado por test-regras.mjs (npm test) e pelo hook .claude/hooks/git.mjs. Nunca mostra o valor encontrado.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const PADROES = [
  ['chave da Anthropic', /sk-ant-[\w-]{20,}/],
  ['token do GitHub', /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})/],
  ['chave da Google', /\bAIza[\w-]{30,}/],
  ['chave da AWS', /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/],
  ['chave privada', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['segredo do Worker com valor', /\b(?:GITHUB_TOKEN|PAI_KEY|ADMIN_KEY|GEMINI_API_KEY)['"]?\s*[:=]\s*['"][^'"\s]{12,}['"]/],
];

/** Nomes dos tipos de segredo que o texto tem. */
export const segredosNoTexto = (txt) => PADROES.filter(([, re]) => re.test(txt)).map(([nome]) => nome);

/** Devolve ["ficheiro: tipo de segredo", …]. */
export function procurarSegredos(dir) {
  const lista = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: dir, encoding: 'utf8' });
  const maus = [];
  for (const f of new Set(lista.split('\0').filter(Boolean))) {
    let txt;
    try { txt = fs.readFileSync(path.join(dir, f), 'utf8'); } catch { continue; } // apagado, mas ainda no índice
    for (const nome of segredosNoTexto(txt)) maus.push(`${f}: ${nome}`);
  }
  return maus;
}
