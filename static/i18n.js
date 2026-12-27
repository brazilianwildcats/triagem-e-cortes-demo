// Idioma da página: o que a pessoa escolheu no seletor; sem escolha, o do navegador; se o programa não tiver nenhum deles, inglês (22/12/2026).
// O texto em PORTUGUÊS é a chave: t('Abrir') -> 'Open'. Valores variáveis entram como {nome}:
//   t('{n} registros', { n: 4 }) -> '4 records'.  Tradução em static/idiomas/<idioma>.json ({"pt": "en"}).
// Chave que falta no arquivo: fica em português (nunca quebra).
// O servidor usa o mesmo arquivo (i18n.py) para as mensagens de erro e avisos: a página manda o cabeçalho X-Idioma.
export const IDIOMAS = { pt: 'Português', en: 'English', de: 'Deutsch', es: 'Español', fr: 'Français' };
export function doNavegador() {   // o primeiro da lista de preferências do navegador que o programa tem ('pt-BR' -> 'pt')
  try {
    for (const x of navigator.languages?.length ? navigator.languages : [navigator.language]) {
      const l = String(x || '').toLowerCase().split('-')[0];
      if (Object.hasOwn(IDIOMAS, l)) return l;
    }
  } catch { /* navegador não diz */ }
  return 'en';
}
let IDIOMA = doNavegador();
let DIC = {};

try { const x = localStorage.getItem('idioma'); if (x && Object.hasOwn(IDIOMAS, x)) IDIOMA = x; } catch { /* sem localStorage */ }

export const idioma = () => IDIOMA;
export const locale = () => ({ en: 'en-US', de: 'de-DE', es: 'es-ES', fr: 'fr-FR' }[IDIOMA] || 'pt-BR');

export async function carregaIdioma() {
  if (IDIOMA === 'pt') { DIC = {}; return; }
  try { DIC = await fetch(`static/idiomas/${IDIOMA}.json`, { cache: 'no-store' }).then((r) => r.json()); }
  catch { DIC = {}; }
  document.documentElement.lang = IDIOMA === 'pt' ? 'pt-BR' : IDIOMA;
}

const norm = (s) => s.replace(/\s+/g, ' ').trim();

export function t(s, v) {
  let x = IDIOMA !== 'pt' ? DIC[s] ?? DIC[norm(s)] ?? s : s;
  if (v) x = x.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m));
  return x;
}

// plural simples: tp(n, '{n} registro', '{n} registros'). Em francês, zero é singular ("0 vidéo").
export const tp = (n, um, varios, v = {}) => t(n === 1 || (n === 0 && IDIOMA === 'fr') ? um : varios, { n, ...v });
// "87%" (em francês, "87 %", com espaço que não quebra a linha)
export const porcento = (x) => `${x}${IDIOMA === 'fr' ? '\u00a0' : ''}%`;

// Textos fixos do index.html: elementos com data-i18n trocam o innerHTML inteiro (chave = innerHTML normalizado);
// fora deles, cada pedaço de texto solto e os atributos placeholder/title/aria-label são traduzidos pela própria frase.
export function traduzPagina(root = document.body) {
  if (IDIOMA === 'pt') return;
  root.querySelectorAll('[data-i18n]').forEach((el) => {
    const k = norm(el.innerHTML);
    if (DIC[k]) el.innerHTML = DIC[k];
  });
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.parentElement && !n.parentElement.closest('[data-i18n],script,style,[data-sem-traducao]') && /[A-Za-zÀ-ú]/.test(n.nodeValue)
      ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT),
  });
  const nos = []; while (w.nextNode()) nos.push(w.currentNode);
  for (const n of nos) {
    const k = norm(n.nodeValue);
    if (DIC[k]) n.nodeValue = n.nodeValue.match(/^\s*/)[0] + DIC[k] + n.nodeValue.match(/\s*$/)[0];
  }
  root.querySelectorAll('[placeholder],[title],[aria-label]').forEach((el) => {
    for (const a of ['placeholder', 'title', 'aria-label']) {
      const v = el.getAttribute(a); if (v && DIC[norm(v)]) el.setAttribute(a, DIC[norm(v)]);
    }
  });
}

// troca de idioma: guarda a escolha e recarrega a página (o andamento já está salvo; a pasta reabre sozinha)
export function trocaIdioma(novo, dir) {
  try {
    localStorage.setItem('idioma', novo);
    if (dir) sessionStorage.setItem('reabrir', dir);
  } catch { /* sem storage */ }
  location.reload();
}
