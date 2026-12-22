// Corre no fim de `npm run build`: a saída é um único ficheiro que não vai buscar nada à internet.
import fs from 'node:fs';
import path from 'node:path';

/** Coisas que o HTML iria buscar fora do ficheiro. */
export function recursosExternos(html) {
  // o JS embutido fica de fora das etiquetas: "src=" dentro dele é texto do código
  const semJs = html.replace(/(<script\b[^>]*>)[\s\S]*?<\/script>/gi, '$1</script>');
  return [
    ...(semJs.match(/<link\b[^>]*>/gi) || []),
    ...(semJs.match(/<(?:script|img|iframe|source|video|audio|embed)\b[^>]*\bsrc=["']?(?!data:)[^>]*>/gi) || []),
    ...(html.match(/@import\b[^;]{0,80};/g) || []),
    ...(html.match(/url\(\s*["']?(?:https?:)?\/\/[^)]{0,80}\)/g) || []),
    ...(html.match(/\bsrc=\\?["'](?:https?:)?\/\/[^"']{0,80}/g) || []),
  ];
}

if (process.argv[1] && path.basename(process.argv[1]) === 'verificar-dist.mjs') {
  const erros = [];
  const ficheiros = fs.readdirSync('dist');
  if (ficheiros.join() !== 'index.html') erros.push('dist/ tem de ter só index.html, e tem: ' + ficheiros.join(', '));
  const html = fs.readFileSync('dist/index.html', 'utf8');
  for (const x of recursosExternos(html)) erros.push('recurso de fora do ficheiro: ' + x.slice(0, 120));
  if ((html.match(/src:url\(data:font\/woff2;base64,/g) || []).length < 4) erros.push('faltam fontes embutidas');
  if (/\/\*(?:FONTS|CSS|JS)\*\//.test(html)) erros.push('ficou um marcador do template por preencher');
  if (/api\.anthropic\.com|sk-ant-/.test(html)) erros.push('a página não pode falar com a API do Claude nem ter a chave');
  for (const e of erros) console.error('✗ ' + e);
  if (erros.length) process.exit(1);
  console.log('✓ um só ficheiro, sem recursos de fora');
}
