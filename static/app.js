// TrailCam Cut: mesma estrutura de telas do Editor Trail Cam (etapas no topo, cartões de Registros, player em janela, rodapé).
import { IDIOMAS, idioma, locale, carregaIdioma, t, tp, traduzPagina, trocaIdioma, porcento } from './i18n.js';
import * as IA from './ia.js';
import { guardado, guardaLocal } from './ia.js';
import { suspeita, instantes } from './ia-regra.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const S = { pasta: '', regs: [], etapa: 1, filtro: 'todos', p: -1, ini: null, ignorados: {}, editados: [], ferr: null, exportando: false, id: '', abrindo: false, parou: -1, fixo: -1, lista: new Set(), ficam: new Set(), espera: false, pelaIA: false, raiz: null, copias: null,
  base: '', interrompida: null, desfazer: [], foto: [], ponta: false, soTrecho: false, mais: false };

async function api(url, corpo) {
  const r = await fetch(url, corpo === undefined ? { headers: { 'X-Idioma': idioma() } }
    : { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Idioma': idioma() }, body: JSON.stringify(corpo) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.erro || r.status); e.dados = j; throw e; }
  return j;
}

const fx = (x) => (+x).toFixed(1);
const virgula = (x) => (idioma() === 'en' ? x : x.replace('.', ','));
const fmtT = (s) => { const d = Math.round(10 * Math.max(0, s || 0)), m = Math.floor(d / 600); return virgula(`${m}:${((d - m * 600) / 10).toFixed(1).padStart(4, '0')}`); };
// arredonda antes de separar: 59,7 s é "1 min 0 s", nunca "60 s" nem "1 min 60 s"
const fmtDur = (x) => { const s = Math.round(x), m = Math.round(s / 60); return s >= 3600 ? `${Math.floor(m / 60)} h ${m % 60} min` : s >= 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${s} s`; };
// com a mesma conta do Windows (1 MB = 1024 KB): a pessoa vê o mesmo número nas propriedades da pasta
const fmtMB = (b) => { const k = b >= 1000 * 2 ** 20 ? 3 : b >= 1000 * 1024 ? 2 : 1; return `${(b / 1024 ** k).toLocaleString(locale(), { maximumSignificantDigits: 3 })} ${(idioma() === 'fr' ? ['', 'Ko', 'Mo', 'Go'] : ['', 'KB', 'MB', 'GB'])[k]}`; };
// a câmera grava a hora local dela com "Z" no fim, como se fosse UTC: a hora é mostrada como está, sem converter o fuso (igual ao Editor)
const dataCam = (s) => new Date(String(s || '').slice(0, 19));
const fdt = (s) => {
  if (!s) return '';
  const d = dataCam(s); if (isNaN(d)) return '';
  const loc = locale();
  return d.toLocaleString(loc, { dateStyle: 'short', timeStyle: 'short' });
};
const fd = (s) => { const d = dataCam(s); return isNaN(d) ? '' : d.toLocaleDateString(locale(), { dateStyle: 'short' }); };
// sem data de gravação no arquivo, vale a data do próprio arquivo no Windows (e a dica diz isso)
const quando = (r) => r.quando || r.criado;
const dataDe = (r) => (r.criado ? fdt(r.criado) : `<span title="${t('data do arquivo (a câmera não gravou a data no vídeo)')}">${fdt(quando(r))}</span>`);
const chave = () => `triagem:${S.pasta}`;
let ultimoToast = null, somes = 0;
function toast(msg, tipo = 'info', ms = 4000) {
  if (tipo === 'troca' && ultimoToast && ultimoToast.isConnected) {   // desfazendo várias seguidas: um aviso só, e o tempo dele recomeça
    const el = ultimoToast; el.textContent = msg; lugarDosAvisos(); clearTimeout(somes); somes = setTimeout(() => el.remove(), ms); return;
  }
  const el = document.createElement('div'); el.className = 'toast ' + tipo; ultimoToast = tipo === 'troca' ? el : null; el.textContent = msg; $('#toasts').append(el); lugarDosAvisos();
  const s = setTimeout(() => el.remove(), ms); if (tipo === 'troca') somes = s;
}
// O aviso que não some sozinho, com o botão do que falta fazer (reunião de 30/12/2026): 5 segundos era pouco para quem lê devagar. Um por vez; sai com o ×, ao conferir ou ao trocar de tela.
function avisoFica(msg, nome, acao) {
  tiraAviso(); const el = document.createElement('div'); el.className = 'toast info fica'; el.id = 'avisoFica';
  el.innerHTML = `<span></span><button class="btn peq conf-ia" data-vai></button><button class="btn peq fantasma" data-sai title="${t('Fechar')}" aria-label="${t('Fechar')}">✕</button>`;
  $('span', el).textContent = msg; $('[data-vai]', el).textContent = nome; $('[data-vai]', el).onclick = () => { tiraAviso(); acao(); };
  $('[data-sai]', el).onclick = () => { tiraAviso(); ($('#player').classList.contains('on') ? $('#player .caixa') : $(`#reg${S.parou} .foto`))?.focus({ preventScroll: true }); };
  $('#toasts').append(el); lugarDosAvisos();
}
const tiraAviso = () => $('#avisoFica')?.remove();
// Os avisos rápidos aparecem na linha do rodapé, entre os contadores e o botão da direita, sem cobrir nenhum dos dois. Só o "Feito por" dá lugar enquanto
// isso (o canal continua no topo). Se não couber (janela estreita), ficam logo acima do rodapé.
function lugarDosAvisos() {
  const T = $('#toasts'), pe = $('.acoes .in').getBoundingClientRect(), prox = $('#btnProx'), r = document.createRange(); r.selectNodeContents($('#status'));
  const de = r.getBoundingClientRect().right + 16, ate = (prox.hidden ? pe.right - 24 : prox.getBoundingClientRect().left) - 14, cabe = ate - de >= ($('#avisoFica') ? 640 : 330);
  T.classList.toggle('no-pe', cabe); T.style.setProperty('--de', `${Math.round(de)}px`); T.style.setProperty('--ate', `${Math.round(innerWidth - ate)}px`); T.style.setProperty('--pe', `${Math.round(innerHeight - pe.top)}px`);
}

// ------------------------------------------------------------------ etapas e rodapé
const ETAPAS = () => [t('Pasta'), t('Registros'), t('Exportar')];
// "Sem decisão" não conta os descartados pela IA, que esperam a conferência e ficam fora dos cortes (IA.vazio).
const semDecisao = (r) => !r.decisao && !IA.vazio(r), foraDosCortes = (r) => r.decisao === 'descartar' || IA.vazio(r);
// "pessoa", "veiculo" ou "": a pasta separada deste vídeo, com a caixa "Pessoas e veículos separados" marcada em Exportar. Ele fica fora dos cortes e da sequência.
const querSeparar = () => $('#opSeparar').checked && !$('#opSeparar').disabled, separado = (r) => (querSeparar() && !foraDosCortes(r) ? IA.separa(r) : '');
const foraDaSequencia = (r) => !foraDosCortes(r) && !separado(r) && r.sequencia === false;
const contagens = () => ({ aproveitar: S.regs.filter((r) => r.decisao === 'aproveitar').length, descartar: S.regs.filter((r) => r.decisao === 'descartar').length,
  pendente: S.regs.filter(semDecisao).length, vazio: S.regs.filter(IA.vazio).length, todos: S.regs.length,
  fora: S.regs.filter(foraDaSequencia).length,
  ia: S.regs.filter((r) => IA.sugestao(r)).length, iabicho: S.regs.filter((r) => IA.estado(r) === 'achou').length, iagente: S.regs.filter((r) => IA.estado(r) === 'gente').length, iaduvida: S.regs.filter((r) => IA.estado(r) === 'duvida').length, iaerro: S.regs.filter((r) => IA.estado(r) === 'erro').length });
const bloqueio = (n) => (n < 2 ? '' : S.abrindo ? t('Lendo a pasta…') : !S.regs.length ? (S.editados.length ? t('Todos os vídeos desta pasta parecem já editados.') : t('Abra antes uma pasta com vídeos')) : '');

function desenhaEtapas() {
  $('#etapas').innerHTML = ETAPAS().map((nome, k) => {
    const n = k + 1, atual = n === S.etapa, pode = !S.exportando && !bloqueio(n), feita = n < S.etapa && !bloqueio(n);
    return `<button class="etapa ${atual ? 'atual' : ''} ${feita ? 'feita' : ''}" data-n="${n}" title="${nome}" ${pode || atual ? '' : 'disabled'}><span class="num">${feita ? '✓' : n}</span><span class="nome">${nome}</span></button>`;
  }).join('');
  $$('.etapa').forEach((b) => { b.onclick = () => vai(+b.dataset.n); });
}

// Quanto já foi decidido: "01/15 · 7%". O arredondamento é para baixo: 100% só quando não falta nenhum.
function mostraProgresso(el) {
  const n = S.regs.length, a = S.regs.filter((r) => r.decisao).length, p = n ? Math.floor(100 * a / n) : 0;
  el.textContent = `${t('Decididos')} ${String(a).padStart(String(n).length, '0')}/${n} · ${porcento(p)}`;
  el.title = a < n ? tp(n - a, 'Falta {n} vídeo', 'Faltam {n} vídeos') : t('Todos os vídeos já têm decisão');
  el.style.setProperty('--p', p + '%'); el.classList.toggle('tudo', n > 0 && a === n);
}
function desenhaRodape() {
  const n = S.etapa, c = contagens();
  $('#btnVoltar').style.visibility = n > 1 && !S.exportando ? 'visible' : 'hidden';
  $('#btnProx').hidden = n === 3;
  $('#btnProx').textContent = n === 1 ? t('Próximo →') : t('Exportar →');
  $('#btnProx').disabled = !!bloqueio(n + 1);
  $('#status').innerHTML = S.regs.length
    ? `<span class="selo prog" id="progresso"></span>${n === 3 ? '' : ` <span class="contas"><b>${tp(c.aproveitar, '{n} aproveitado', '{n} aproveitados')}</b> · ${tp(c.descartar, '{n} descartado', '{n} descartados')} · ${tp(c.pendente, '{n} sem decisão', '{n} sem decisão')}${c.vazio ? ' · ' + tp(c.vazio, '{n} descartado pela IA', '{n} descartados pela IA') : ''}</span>`}`   // em Exportar, os mesmos números já estão no alto
    : bloqueio(2);
  if ($('#progresso')) mostraProgresso($('#progresso'));
}

function vai(n) {
  const b = bloqueio(n); if (b) { toast(b, 'err'); return; }
  S.etapa = n; tiraAviso();
  $$('.tela').forEach((e) => e.classList.toggle('on', +e.dataset.tela === n));
  desenhaEtapas(); desenhaRodape();
  if (n === 1) { lembraPasta(); desenhaRecentes(); desenhaSubpastas(); }   // com o que já foi decidido e exportado até agora
  if (n === 2) desenhaRegistros();
  if (n === 3) desenhaExportar();
  IA.mostra(n);
  window.scrollTo(0, 0);
  if (n === 2) mostraParou();
}

// ------------------------------------------------------------------ 1 · pasta
async function diagnostico() {
  try { S.ferr = await api('/api/ferramentas'); } catch { S.ferr = {}; }
  const item = (n, v) => `<li><span class="ic ${v ? 'ok' : 'er'}">${v ? '✓' : '✕'}</span><span><b>${n}</b> <span class="mut small" data-sem-traducao>${esc(v || '')}</span>${v ? '' : ` <span class="err">${t('não encontrado: rode o instalador do programa de novo, que ele baixa o que falta')}</span>`}</span></li>`;
  const falta = !S.ferr.ffmpeg || !S.ferr.ffprobe;
  $('#diag').hidden = !falta;   // tudo certo: não mostra nada
  $('#diag').innerHTML = `<div class="tit"><h2>${t('Ferramentas')}</h2></div><ul class="checklist">${item('ffmpeg', S.ferr.ffmpeg)}${item('ffprobe', S.ferr.ffprobe)}</ul>`;
}

// "Esta pasta já foi exportada": quando, de que modo e o que foi gerado (histórico do triagem.json).
function textoExportacao(x) {
  const oque = [x.cortes && t('Cortes individuais'), x.sequencia_unica && t('Sequência única'), x.transicao && t('Sequência única com transição'), x.separados && t('Pessoas e veículos'), x.descartados && t('Descartados')].filter(Boolean).join(', ');
  return [fdt(x.quando), x.modo === 'reforcar' ? t('Cortar e reforçar o áudio') : x.modo === 'manter' ? t('Cortar e manter o áudio original') : '', oque,
    x.arquivos ? tp(x.arquivos, '{n} arquivo', '{n} arquivos') : '', x.avisos ? tp(x.avisos, '{n} aviso', '{n} avisos') : ''].filter(Boolean).join(' · ');
}
function avisoExportada() {
  const E = [...(S.exportacoes || [])].reverse(); if (!E.length) return '';
  return `<div class="painel ja-exportada" role="status"><b>✓ ${t('Esta pasta já foi exportada')}</b>
    <p><span class="mut">${t('Última vez:')}</span> <span data-sem-traducao>${esc(textoExportacao(E[0]))}</span></p>
    ${E.length > 1 ? `<details><summary>${tp(E.length - 1, 'Ver mais {n} exportação', 'Ver mais {n} exportações')}</summary><ul data-sem-traducao>${E.slice(1).map((x) => `<li>${esc(textoExportacao(x))}</li>`).join('')}</ul></details>` : ''}
    <p class="mut small">${t('Se exportar de novo, nada é substituído: os arquivos novos ganham "(2)" no nome.')}</p></div>`;
}

// Exportação que parou antes do fim (cancelada, disco desconectado, programa fechado): o que fazer agora.
function textoInterrompida() {
  const x = S.interrompida; if (!x || !x.prontos) return '';
  return `${t('A última exportação desta pasta parou antes do fim')} (${x.modo === 'reforcar' ? t('Cortar e reforçar o áudio') : t('Cortar e manter o áudio original')}). `
    + tp(x.prontos, '{n} arquivo já ficou pronto.', '{n} arquivos já ficaram prontos.');
}
const avisoParou = (id) => `<div class="ia-linha"><div><b>⚠ ${esc(textoInterrompida())}</b><p class="mut small">${t('Continuar usa as mesmas opções e aproveita o que já ficou pronto.')}</p></div><button class="btn prim" id="${id}">${t('Continuar de onde parou')}</button></div>`;
// Um clique refaz a exportação que parou, com o mesmo áudio e as mesmas opções: a pessoa não precisa lembrar quais eram.
async function continua() {
  const x = S.interrompida; if (!x || S.exportando || S.abrindo) return;
  await S.iaPronta;   // sem as respostas da IA, os descartados por ela sairiam nos cortes
  if (S.interrompida !== x || S.exportando || S.abrindo) return;
  marcaOpcoes(x); if (S.etapa !== 3) vai(3);
  exporta(x.modo);
}

// O triagem.json estava vazio ou pela metade (faltou energia, o cartão saiu no meio da gravação): a pessoa fica sabendo do que voltou e do que não voltou.
function avisoDanificadas() {
  return !S.danificadas ? '' : `<div class="painel interrompida" role="alert"><b>⚠ ${t('O arquivo com as suas marcas estava danificado.')}</b><p>${S.danificadas === 'recuperadas'
    ? t('O programa recuperou a última cópia boa. Confira os últimos vídeos que você marcou.')
    : t('Não havia uma cópia para recuperar, e esta pasta recomeça sem marcas. O arquivo danificado continua na pasta Registros.')}</p></div>`;
}

// Vídeo cortado no fim do arquivo (faltou bateria, a cópia do cartão parou): continua na lista, mas a pessoa fica sabendo, porque o cartão pode ter o inteiro.
function avisoIncompletos() {
  const L = S.regs.filter((r) => r.incompleto); if (!L.length) return '';
  return `<div class="painel interrompida" role="status"><b>⚠ ${tp(L.length, '{n} vídeo está incompleto', '{n} vídeos estão incompletos')}</b>
    <p>${t('A gravação ou a cópia parou antes do fim. O que dá para ler aparece na lista e pode ser usado. Se o cartão da câmera ainda tem o vídeo inteiro, copie de novo.')}</p>
    <p class="mut small" data-sem-traducao>${L.slice(0, 12).map((r) => esc(r.nome)).join(', ')}${L.length > 12 ? ` +${L.length - 12}` : ''}</p></div>`;
}

// Vídeos que já saíram de um programa de edição: ficam fora da lista, com o motivo e o botão para trazer de volta. Nada some sem aviso.
function avisoEditados() {
  const E = S.editados, V = S.regs.filter((r) => r.editado && r.manter && !mexido(r));
  const porque = (e) => (e.motivo === 'programa' ? t('feito num programa de edição de vídeo') + (e.programa ? ` (${e.programa})` : '') : t('mais de 2 minutos e diferente dos outros vídeos da pasta'));
  const volta = V.length ? `<div class="linha"><span>${tp(V.length, '{n} vídeo já editado está na lista porque você o trouxe de volta.', '{n} vídeos já editados estão na lista porque você os trouxe de volta.')}</span>
      <button class="btn peq" id="btnForaEditados">${t('Deixar de fora')}</button></div>` : '';
  if (!E.length) return V.length ? `<div class="painel editados" role="status">${volta}</div>` : '';
  return `<div class="painel editados" role="status"><b>${tp(E.length, '{n} vídeo já editado ficou de fora', '{n} vídeos já editados ficaram de fora')}</b>
    <p class="mut small">${S.regs.length ? '' : t('Todos os vídeos desta pasta parecem já editados.') + ' '}${tp(E.length, 'Ele não aparece na lista, a IA não o analisa e ele não entra na exportação. O arquivo continua na pasta, intacto.', 'Eles não aparecem na lista, a IA não os analisa e eles não entram na exportação. Os arquivos continuam na pasta, intactos.')}</p>
    <details${E.length < 5 || !S.regs.length ? ' open' : ''}><summary>${t('Ver a lista')}</summary><ul>${E.map((e, k) => `<li><span><b data-sem-traducao>${esc(e.nome)}</b> <span class="mut">${fmtDur(e.dur)} · ${esc(porque(e))}</span></span>
      <button class="btn peq" data-volta="${k}">${t('Trazer de volta')}</button></li>`).join('')}</ul></details>
    ${E.length > 1 ? `<button class="btn peq" id="btnVoltaTodos">${t('Trazer todos de volta')}</button>` : ''}${volta}</div>`;
}
// Trazer de volta (ou deixar de fora outra vez) fica guardado junto com as marcas; a pasta é relida, para tudo entrar na ordem certa.
async function manterEditados(lista, sim) {
  if (S.abrindo || S.exportando) return;
  guarda(lista.map((e) => ({ decisao: null, trechos: [], sequencia: true, ...e, manter: sim })));
  await abrePasta(S.pasta);
  if (sim && S.regs.length) toast(tp(lista.length, '{n} vídeo voltou para a lista', '{n} vídeos voltaram para a lista'), 'ok', 3000);
}

// As últimas pastas abertas, só neste navegador. A lista começa fechada: o nome da pasta pode dizer onde a câmera está, e a tela pode estar sendo gravada.
const RECENTES = 'triagem:recentes', recentes = () => (Array.isArray(guardado(RECENTES)) ? guardado(RECENTES) : []).filter((x) => x && typeof x.pasta === 'string' && Number.isInteger(x.n));
function lembraPasta() {
  if (!S.pasta || !S.regs.length) return;
  const x = { pasta: S.pasta, n: S.regs.length, feitos: S.regs.filter((r) => r.decisao).length, exportada: !!(S.exportacoes || []).length, quando: Date.now() };
  guardaLocal(RECENTES, [x, ...recentes().filter((y) => y.pasta !== S.pasta)].slice(0, 8));
}
function desenhaRecentes() {
  const T = recentes(), L = T.filter((x) => !S.regs.length || !mesmaPasta(x.pasta, S.pasta)), el = $('#recentes'); el.hidden = !L.length; if (el.hidden) return;   // a que está aberta não precisa aparecer
  el.open = !S.regs.length && guardado('triagem:recentesAberta') === true;   // com uma pasta aberta, fica à mão, mas fechada
  $('summary', el).textContent = `${t('Pastas abertas recentemente')} (${L.length})`;
  $('#listaRecentes').innerHTML = L.map((x, k) => `<li><span><b>${esc(x.pasta.split(/[\\/]/).filter(Boolean).at(-1) || x.pasta)}</b>
      <small class="mut" title="${esc(x.pasta)}">${[tp(x.n, '{n} registro', '{n} registros'), `${t('Decididos')} ${x.feitos}/${x.n}`, x.exportada ? '✓ ' + t('já exportada') : '', new Date(x.quando).toLocaleDateString(locale(), { dateStyle: 'short' })].filter(Boolean).join(' · ')}</small></span>
      <button class="btn peq" data-abre="${k}" aria-label="${t('Abrir')} · ${esc(x.pasta)}">${t('Abrir')}</button><button class="btn peq fantasma" data-tira="${k}" title="${t('Tirar da lista')}" aria-label="${t('Tirar da lista')} · ${esc(x.pasta)}">✕</button></li>`).join('');
  $$('[data-abre]', el).forEach((b) => { b.onclick = () => { $('#dir').value = L[+b.dataset.abre].pasta; abrePasta($('#dir').value); }; });
  $$('[data-tira]', el).forEach((b) => { b.onclick = () => { guardaLocal(RECENTES, T.filter((x) => x !== L[+b.dataset.tira])); desenhaRecentes(); }; });
}

// O programa abre uma pasta por vez. As outras com vídeos (dentro desta, ou vizinhas dela no mesmo cartão) aparecem num aviso, para nenhuma ser esquecida.
// Os nomes ficam fechados, como nas pastas recentes: eles podem dizer onde a câmera está.
const mesmaPasta = (a, b) => { const x = (p) => String(p || '').trim().replace(/^"|"$/g, '').replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase(); return x(a) === x(b); };
const jaFeita = (s) => !!s.feita || recentes().some((x) => x.exportada && mesmaPasta(x.pasta, s.caminho));
async function buscaSubpastas() {
  const aqui = S.pasta, r = S.raiz, dentro = r && (mesmaPasta(r.pasta, aqui) || r.subpastas.some((s) => mesmaPasta(s.caminho, aqui)));
  const j = await api('/api/subpastas', { dir: dentro ? r.pasta : aqui }).catch(() => null);
  if (S.pasta !== aqui || S.abrindo) return;   // já foi para outra
  S.raiz = j && Array.isArray(j.subpastas) ? j : null; desenhaSubpastas();
}
function desenhaSubpastas() {
  const el = $('#maisPastas'), r = S.raiz, naRaiz = r && mesmaPasta(r.pasta, S.pasta);
  const L = !r ? [] : [...(r.n && !naRaiz ? [{ nome: r.pasta.split(/[\\/]/).filter(Boolean).at(-1), caminho: r.pasta, n: r.n, feita: r.feita }] : []), ...r.subpastas].filter((s) => !mesmaPasta(s.caminho, S.pasta));
  el.hidden = !L.length; if (el.hidden) return;
  const v = tp(L.reduce((s, x) => s + x.n, 0), '{n} vídeo', '{n} vídeos'); el.open = guardado('triagem:subpastasAberta') === true;
  $('summary', el).innerHTML = `<b>${naRaiz ? tp(L.length, 'Há mais vídeos em {n} subpasta ({v})', 'Há mais vídeos em {n} subpastas ({v})', { v }) : tp(L.length, 'Há vídeos em mais {n} pasta junto desta ({v})', 'Há vídeos em mais {n} pastas junto desta ({v})', { v })}</b>
    <small class="mut">${t('Eles não entram nesta lista: o programa abre uma pasta por vez. Clique para escolher.')}${r.parcial ? ' ' + t('Pode haver mais: a busca parou depois de 15 segundos.') : ''}</small>`;
  $('#listaSubpastas').innerHTML = L.map((s, k) => `<li><span><b>${esc(s.nome)}</b><small class="mut">${tp(s.n, '{n} vídeo', '{n} vídeos')}${jaFeita(s) ? ' · ✓ ' + t('já exportada') : ''}</small></span><button class="btn peq" data-sub="${k}" aria-label="${t('Abrir')} · ${esc(s.nome)}">${t('Abrir')}</button></li>`).join('');
  $$('[data-sub]', el).forEach((b) => { b.onclick = () => { $('#dir').value = L[+b.dataset.sub].caminho; abrePasta($('#dir').value); }; });
}

// Seis fotos espalhadas pela pasta, sempre com a primeira e a última: mostram se é a pasta certa. A grade inteira fica em Registros.
const amostra = (R) => (R.length <= 6 ? R : [0, 1, 2, 3, 4, 5].map((k) => R[Math.round(k * (R.length - 1) / 5)]));
function mostraRegistro(i) {   // só leva até o quadro: não muda o "você parou aqui"
  if (!noFiltro(S.regs[i])) S.filtro = 'todos';
  vai(2); mostraParou(i); $(`#reg${i} .foto`).focus({ preventScroll: true });
}

// Cópias iguais (o mesmo arquivo com outro nome): conferir duas vezes é tempo perdido. O programa só avisa; quem descarta é a pessoa.
// Fica a que ela já aproveitou; senão, uma ainda sem decisão, a de nome mais curto ("IMG_1.MP4", e não "IMG_1 (1).MP4").
async function buscaCopias() {
  const id = S.id; S.copias = null;
  const j = await api('/api/copias', { id }).catch(() => null); if (!j || !Array.isArray(j.grupos) || S.id !== id || S.abrindo) return;
  S.copias = j; desenhaCopias(); const n = copias().length;
  if (n && S.etapa !== 1) toast(textoCopias(n) + '. ' + t('Veja na etapa Pasta.'), 'info', 7000);
}
function copias() {   // [[a cópia, a que fica]]
  const peso = (r) => (r.decisao === 'descartar' ? 2 : r.decisao || r.trechos.length ? 0 : 1);   // a descartada nunca é a que fica: senão o botão descartaria também a última
  return ((S.copias && S.copias.grupos) || []).flatMap((g) => {
    const [fica, ...resto] = g.map((nome) => S.regs.find((r) => r.nome === nome)).filter(Boolean).sort((a, b) => peso(a) - peso(b) || a.nome.length - b.nome.length || a.i - b.i);
    return resto.map((r) => [r, fica]);
  });
}
const textoCopias = (n) => tp(n, '{n} vídeo é cópia igual de outro desta pasta', '{n} vídeos são cópias iguais de outros desta pasta');
function desenhaCopias() {
  const el = $('#copias'); if (!el) return;
  const L = copias(), falta = L.filter(([r]) => !r.decisao && !r.trechos.length), aberta = !!$('details[open]', el);
  el.innerHTML = !L.length ? '' : `<div class="painel editados" role="status"><b>${textoCopias(L.length)}</b>
    <p class="mut small">${t('O conteúdo é o mesmo, só o nome muda. Não precisa conferir duas vezes: descarte a cópia e fique com o outro. Os arquivos continuam na pasta, intactos.')}${S.copias.parcial ? ' ' + t('Pode haver mais: a busca parou depois de 1 minuto.') : ''}</p>
    <details${aberta ? ' open' : ''}><summary>${t('Ver a lista')}</summary><ul data-sem-traducao>${L.map(([r, f]) => `<li><span><b>${esc(r.nome)}</b> <span class="mut">= ${esc(f.nome)}</span></span></li>`).join('')}</ul></details>
    ${falta.length ? `<button class="btn peq" id="btnCopias">${tp(falta.length, 'Descartar a cópia', 'Descartar as {n} cópias')}</button>` : `<p class="small">✓ ${t('Já decididas.')}</p>`}</div>`;
  if (falta.length) $('#btnCopias').onclick = () => {
    const ids = falta.map(([r]) => r.i); ids.forEach((i) => { S.regs[i].decisao = 'descartar'; }); registra(ids);
    toast(tp(ids.length, '{n} cópia descartada. Para voltar, use Desfazer em Registros.', '{n} cópias descartadas. Para voltar, use Desfazer em Registros.'), 'ok', 6000);
  };
}

function desenhaPastaInfo() {
  const R = S.regs, dur = R.reduce((s, r) => s + r.dur, 0), tam = R.reduce((s, r) => s + r.tamanho, 0);
  const fm = [...new Set(R.map((r) => `${r.w}×${r.h} · ${r.fps} fps`))];
  const dias = new Set(R.map((r) => (quando(r) || '').slice(0, 10)).filter(Boolean)).size;
  const sem = R.filter((r) => !r.audio);
  const ign = Object.entries(S.ignorados || {});
  const parou = textoInterrompida();
  $('#pastaInfo').innerHTML = `${avisoDanificadas()}${parou ? `<div class="painel interrompida" role="status">${avisoParou('btnContinuaPasta')}</div>` : ''}${avisoExportada()}<div class="resumo-pasta">
      <span class="selo amb">${tp(R.length, '{n} registro', '{n} registros')}</span>
      <span class="selo">${fmtDur(dur)}</span><span class="selo">${fmtMB(tam)}</span>
      ${R[0] && quando(R[0]) ? `<span class="selo">${fd(quando(R[0]))} → ${fd(quando(R.at(-1)))}${dias ? ' · ' + tp(dias, '{n} dia', '{n} dias') : ''}</span>` : ''}
      ${fm.map((f) => `<span class="selo" data-sem-traducao>${f}</span>`).join('')}
      ${sem.length ? `<span class="selo err">${tp(sem.length, '{n} sem áudio', '{n} sem áudio')}</span>` : ''}
    </div>
    ${ign.length ? `<div class="painel" style="border-color:var(--err)"><b>${tp(ign.length, '{n} arquivo ficou de fora', '{n} arquivos ficaram de fora')}</b>
      <ul class="checklist">${ign.map(([n, m]) => `<li><span class="ic er">✕</span><span><b data-sem-traducao>${esc(n)}</b> <span class="mut" data-sem-traducao>${esc(m)}</span></span></li>`).join('')}</ul></div>` : ''}
    ${avisoIncompletos()}${avisoEditados()}<div id="copias"></div>
    <div class="fila" data-total="${R.length}">${amostra(R).map((r) => `<button class="mini" data-i="${r.i}" title="${t('Ver este vídeo em Registros')}"><img loading="lazy" src="${fotoDe(r)}" alt="">
      <span class="b"><span class="n">${r.i + 1}</span> · <span data-sem-traducao>${esc(r.nome)}</span><br><span class="mut" data-sem-traducao>${dataDe(r)} · ${Math.round(r.dur)} s</span></span></button>`).join('')}</div>
    ${R.length > 6 ? `<p class="mut small">${t('Seis fotos, do começo ao fim da pasta. Todos os vídeos estão em Registros.')}</p>` : ''}`;
  if ($('#btnContinuaPasta')) $('#btnContinuaPasta').onclick = continua;
  $$('#pastaInfo .mini').forEach((b) => { b.onclick = () => mostraRegistro(+b.dataset.i); }); desenhaCopias();
  const E = S.editados;
  $$('#pastaInfo [data-volta]').forEach((b) => { b.onclick = () => manterEditados([E[+b.dataset.volta]], true); });
  if ($('#btnVoltaTodos')) $('#btnVoltaTodos').onclick = () => manterEditados(E, true);
  if ($('#btnForaEditados')) $('#btnForaEditados').onclick = () => manterEditados(S.regs.filter((r) => r.editado && r.manter && !mexido(r)), false);
}

function soTriagem(r, tamanho) {   // do que estava salvo entram só as marcas, nunca dados do vídeo
  if (!r || typeof r !== 'object' || (r.tam && r.tam !== tamanho)) return {};   // mesmo nome e outro tamanho: é outro vídeo (outro cartão na mesma letra)
  return { decisao: ['aproveitar', 'descartar'].includes(r.decisao) ? r.decisao : null, sequencia: r.sequencia !== false, semIA: r.semIA === true, manter: r.manter === true, viu: ['animal', 'pessoa', 'veiculo', 'nada'].includes(r.viu) ? r.viu : null,
    trechos: (Array.isArray(r.trechos) ? r.trechos : []).filter((x) => Array.isArray(x) && x.length === 2 && x.every(Number.isFinite)) };
}
// O destaque fica no próximo passo: "Abrir" quando o campo já tem uma pasta que ainda não está aberta (a última, ao ligar o programa); senão, "Procurar".
function destacaPasta() {
  const d = $('#dir').value.trim(), abrir = !!d && d !== S.pasta && $('#erroPasta').hidden;
  $('#btnAbrir').classList.toggle('prim', abrir); $('#btnProcurar').classList.toggle('prim', !abrir);
}
async function abrePasta(dir) {
  if (S.abrindo) return;   // Enter duas vezes, ou clique no botão com a pasta ainda sendo lida
  $('#erroPasta').hidden = true; $('#btnAbrir').disabled = true; $('#pastaInfo').innerHTML = '';
  const caixa = $('#subpastas'); caixa.innerHTML = ''; $('#maisPastas').hidden = true;
  const msg = $('#leitura'); msg.hidden = false; msg.textContent = t('Lendo a pasta…');
  S.abrindo = true; desenhaEtapas(); desenhaRodape();
  await gravaJa();   // as últimas marcas vão para a pasta DELAS antes de trocar
  const espia = setInterval(async () => {
    const l = await api('/api/leitura').catch(() => null);
    if (l && l.ativo) msg.textContent = t('Lendo os vídeos: {a} de {b}', { a: l.feito, b: l.total });
  }, 400);
  try {
    const j = await api('/api/abrir', { dir }), outra = j.pasta !== S.pasta;
    S.pasta = j.pasta; S.id = j.id || ''; S.ignorados = j.ignorados || {}; $('#dir').value = j.pasta;
    const lembrada = guardado(chaveSaida());   // a pessoa já tinha escolhido outra pasta para salvar (ex.: cartão protegido)
    if (lembrada && lembrada.base && lembrada.de === assinaturaPasta(j.arquivos) && lembrada.base !== j.base) Object.assign(j, await api('/api/saida', { pasta: j.pasta, base: lembrada.base }).catch(() => ({})));
    S.base = j.base || j.pasta; S.exportacoes = j.exportacoes || []; S.interrompida = j.interrompida || null; S.modo = '';
    if (outra) { opcoesPadrao(); $('#prog').hidden = $('#progFim').hidden = true; }   // o "Finalizado" e os tamanhos eram da outra pasta: a pessoa podia achar que esta já foi feita e apagar os originais dela. A mesma pasta aberta de novo mantém o que a pessoa marcou
    // vale o triagem.json da pasta (Registros\\triagem.json); sem ele, o que ficou guardado no navegador; por cima, o que não deu para gravar na pasta
    const doNavegador = guardado(chave()) || {}, falta = guardado(chaveFalta()) || {};
    // o arquivo estava danificado: a cópia recuperada pode não ter as últimas marcas, e o navegador completa
    const daPasta = j.salvo || {}, salvo = { ...(j.marcas || !Object.keys(daPasta).length ? doNavegador : {}), ...daPasta, ...falta };
    // marcas que só este navegador conhece (pasta protegida) também seguram um vídeo já editado na lista
    const segura = (j.editados || []).filter((e) => marcado({ decisao: null, trechos: [], ...soTriagem(salvo[e.nome], e.tamanho) })).map((e) => e.nome);
    if (segura.length) { const k = await api('/api/abrir', { dir: S.pasta, manter: segura }); j.arquivos = k.arquivos; j.editados = k.editados; S.id = k.id; }
    S.editados = j.editados || []; S.copias = null;
    S.regs = j.arquivos.map((a) => ({ ...a, decisao: null, trechos: [], sequencia: true, ...soTriagem(salvo[a.nome], a.tamanho) }));
    S.p = -1; S.ini = null; S.fixo = -1; S.ficam.clear(); tiraAviso(); S.desfazer = []; S.foto = S.regs.map(retrato); $('#avisoOutra').hidden = true;
    avisaAbas({ abriu: S.id, pasta: S.pasta });
    S.parou = S.regs.findIndex((r) => r.nome === leParou());
    S.danificadas = !j.marcas ? '' : S.regs.some(marcado) ? 'recuperadas' : 'perdidas';
    try { localStorage.setItem('ultimaPasta', j.pasta); } catch { /* sem storage */ }
    lembraPasta();
    desenhaPastaInfo();
    const soAqui = S.regs.filter((r) => marcado(r) && (falta[r.nome] || !daPasta[r.nome]));
    if (soAqui.length) guarda(soAqui);   // passa o que estava só no navegador para o triagem.json
    buscaCopias(); buscaSubpastas();   // não espera: num cartão lento, a lista de vídeos aparece antes
    S.iaPronta = IA.abriu(j.ia, j.ajustes);   // não espera: a lista aparece na hora, e a busca (se a pessoa quiser) corre por fora
  } catch (e) {
    $('#erroPasta').textContent = e.message; $('#erroPasta').hidden = false;
    const subs = (e.dados && e.dados.subpastas) || []; if (subs.length) S.raiz = { pasta: dir, subpastas: subs };   // a lista continua à mão depois de abrir a primeira
    subs.forEach((s) => {
      const b = document.createElement('button'); b.className = 'btn'; b.textContent = `${s.nome} (${s.n})${jaFeita(s) ? ' · ✓ ' + t('já exportada') : ''}`;
      b.onclick = () => { $('#dir').value = s.caminho; abrePasta(s.caminho); };
      caixa.appendChild(b);
    });
  }
  S.abrindo = false; clearInterval(espia); msg.hidden = true; $('#btnAbrir').disabled = false; destacaPasta(); desenhaRecentes(); comSequencia();
  desenhaEtapas(); desenhaRodape();
}

// ------------------------------------------------------------------ 2 · registros (cartões)
let temporizador = null, porGravar = null, gravando = Promise.resolve(), denovo = null;
// Grava já o que está esperando, sempre na pasta em que foi marcado (e não na que estiver aberta agora).
function gravaJa(saindo = false) {
  clearTimeout(temporizador);
  const p = porGravar; porGravar = null;
  if (!p) return gravando;
  if (!saindo) {
    // as que não puderam ser gravadas antes vão junto; uma gravação de cada vez, para uma antiga nunca passar por cima de uma nova
    gravando = gravando.then(() => { p.mudou = { ...faltaram(p.pasta), ...p.mudou }; return api('/api/triagem', p); })
      .then((j) => {
        if (!j.ok) { naoGravou(p, j.erro); return; }
        guardaLocal(chaveFalta(p.pasta), null);
        if (p.pasta === S.pasta) $('#avisoSalvar').hidden = true;
      })
      .catch((e) => naoGravou(p, e instanceof TypeError ? '' : e.message));
    return gravando;
  }
  if (guardado(chaveFalta(p.pasta))) guardaLocal(chaveFalta(p.pasta), { ...guardado(chaveFalta(p.pasta)), ...p.mudou });   // ao reabrir, vale a mais nova
  return fetch('/api/triagem', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', 'X-Idioma': idioma() }, body: JSON.stringify(p) }).catch(() => {});
}
// As que ficaram só no navegador; outro cartão com os mesmos nomes de arquivo não recebe as marcas deste.
function faltaram(pasta) {
  const falta = guardado(chaveFalta(pasta)) || {};
  return pasta !== S.pasta ? falta : Object.fromEntries(Object.entries(falta).filter(([nome, m]) => S.regs.some((r) => r.nome === nome && (!m.tam || m.tam === r.tamanho))));
}
// Não deu para gravar na pasta (cartão com a trava de proteção, disco desconectado, arquivo preso em outro programa): as marcas ficam no
// navegador, a página avisa e tenta de novo sozinha, daqui a pouco e ao reabrir a pasta.
function naoGravou(p, motivo) {
  guardaLocal(chaveFalta(p.pasta), { ...(guardado(chaveFalta(p.pasta)) || {}), ...p.mudou });
  clearTimeout(denovo);
  denovo = setTimeout(() => { if (p.pasta === S.pasta && guardado(chaveFalta())) { porGravar = porGravar || { pasta: S.pasta, mudou: {} }; gravaJa(); } }, 10000);
  if (!motivo || p.pasta !== S.pasta) return;   // sem resposta do programa: o aviso é outro (o TrailCam Cut foi fechado)
  $('#avisoSalvarTexto').textContent = t('Suas marcas não estão sendo salvas na pasta, só neste navegador.') + ' ' + motivo;
  $('#avisoSalvar').hidden = false;
}
const mexido = (r) => !!(r.decisao || r.trechos.length || r.sequencia === false || r.semIA || r.viu);
const marcado = (r) => mexido(r) || !!r.manter;   // manter: vídeo já editado que a pessoa trouxe de volta
const marcas = (r) => ({ decisao: r.decisao, trechos: r.trechos, sequencia: r.sequencia !== false, semIA: !!r.semIA, manter: !!r.manter, viu: r.viu || null, tam: r.tamanho });   // viu: a pessoa corrigiu o que a IA encontrou
const retrato = (r) => JSON.stringify([r.decisao, r.trechos, r.sequencia !== false, !!r.semIA, r.viu || null]);
const chaveFalta = (pasta = S.pasta) => `triagem:falta:${pasta}`, chaveSaida = () => `triagem:saida:${S.pasta}`;
const assinaturaPasta = (L) => (L[0] ? `${L[0].nome}|${L[0].tamanho}|${L.length}` : '');
// Grava só os vídeos que mudaram: outra aba aberta na mesma pasta não perde as marcas dela.
function guarda(mexidos) {
  const o = guardado(chave()) || {}, m = {};
  mexidos.forEach((r) => { m[r.nome] = marcas(r); if (marcado(r)) o[r.nome] = m[r.nome]; else delete o[r.nome]; });
  guardaLocal(chave(), o);
  avisaAbas({ id: S.id, mudou: m }); lembraPasta();
  // também grava o triagem.json na pasta Registros (nome no idioma da tela); um pouco depois da última marcação
  clearTimeout(temporizador);
  porGravar = { pasta: S.pasta, mudou: { ...(porGravar && porGravar.pasta === S.pasta ? porGravar.mudou : {}), ...m } };
  temporizador = setTimeout(() => gravaJa(), 700);
}
// Duas abas do TrailCam Cut: na mesma pasta, as marcas aparecem nas duas; se a outra abrir outra pasta, esta avisa (o programa trabalha com uma por vez).
const abas = 'BroadcastChannel' in window ? new BroadcastChannel('trailcut') : null;
const avisaAbas = (m) => { if (abas) abas.postMessage(m); };
if (abas) {
  abas.onmessage = ({ data: d }) => {
    if (!S.regs.length || !d) return;
    if (d.abriu) $('#avisoOutra').hidden = d.abriu === S.id;
    else if (d.id === S.id && d.ia) IA.deOutraAba(d.ia, d.repete);
    else if (d.id === S.id && d.mudou) {
      S.regs.forEach((r) => {
        if (!d.mudou[r.nome]) return;
        Object.assign(r, soTriagem(d.mudou[r.nome], r.tamanho)); S.foto[r.i] = retrato(r); atualiza(r.i);
      });
      redesenha();
    }
  };
}
// "Você parou aqui": o último vídeo aberto ou editado fica destacado na grade (guardado por pasta, vale ao reabrir o programa).
const chaveParou = () => `triagem:parou:${S.pasta}`;
function leParou() { try { return localStorage.getItem(chaveParou()); } catch { return null; } }
function marcaParou(i) {
  if (confAberta()) return;   // conferir os descartados pela IA não muda o lugar da pessoa na lista: quem ainda não começou começa do primeiro
  const antes = S.parou; S.parou = i;
  try { localStorage.setItem(chaveParou(), S.regs[i].nome); } catch { /* sem storage */ }
  [antes, i].forEach((k) => { const c = $('#reg' + k); if (c) c.classList.toggle('parou', k === i); });
}
function mostraParou(i = S.parou) {
  const c = $('#reg' + i); if (!c || c.hidden) return;
  c.scrollIntoView({ block: 'center' });
  requestAnimationFrame(() => c.scrollIntoView({ block: 'center' }));   // os cartões de cima só ganham a altura certa depois do 1º desenho
}
const focaParou = () => { const f = $('#semVideo').hidden ? $(`#reg${S.parou} .foto`) : $('#btnVerTodos'); if (f) f.focus({ preventScroll: true }); };
const durTrechos = (r) => (r.trechos.length ? r.trechos.reduce((s, [a, b]) => s + b - a, 0) : r.dur);

// A foto de cada vídeo na lista: o instante em que a IA viu melhor o animal. Sem a IA, ou se ela não achou nada, um ponto fixo do vídeo.
const fotoFixa = (r) => `media/mini/${r.i}.jpg`;
function fotoDe(r) {
  const s = r.semFoto ? null : IA.melhorFoto(r);
  return s === null ? fotoFixa(r) : `media/foto/${r.i}-melhor-${s.toFixed(1)}.jpg`;
}
function trocaFoto(r) {   // a IA terminou este vídeo, ou os ajustes dela mudaram
  const u = fotoDe(r);
  $$(`#reg${r.i} .foto img, #pastaInfo .mini[data-i="${r.i}"] img`).forEach((x) => { if (x.getAttribute('src') !== u) x.src = u; });
}
document.addEventListener('error', (e) => {   // a foto da IA não saiu (arquivo com defeito no fim, por exemplo): volta a de sempre
  const q = e.target.matches?.('.reg .foto img, #pastaInfo .mini img') && e.target.closest('[data-i]'), r = q && S.regs[+q.dataset.i];
  if (r && !r.semFoto && e.target.getAttribute('src') === fotoDe(r) && fotoDe(r) !== fotoFixa(r)) { r.semFoto = true; trocaFoto(r); }
}, true);

function selos(r) {
  const s = [], ia = IA.estado(r);   // só o que não aparece em outro lugar do quadro (a duração do vídeo e a decisão já estão embaixo)
  if (ia) s.push(`<span class="selo ia ia-${ia}">${IA.nome(r)}</span>`);
  if (r.trechos.length && !foraDosCortes(r)) s.push(`<span class="selo amb">✂ ${fx(durTrechos(r))} s${r.trechos.length > 1 ? ` · ${tp(r.trechos.length, '{n} trecho', '{n} trechos')}` : ''}</span>`);
  if (foraDaSequencia(r)) s.push(`<span class="selo amb">${t('Fora da sequência')}</span>`);
  const sep = separado(r); if (sep) s.push(`<span class="selo amb">${sep === 'pessoa' ? t('Pasta de pessoas') : t('Pasta de veículos')}</span>`);
  if (!r.audio) s.push(`<span class="selo">${t('sem áudio')}</span>`);
  if (r.incompleto) s.push(`<span class="selo amb" title="${t('A gravação ou a cópia parou antes do fim.')}">${t('incompleto')}</span>`);
  return s.join('');
}

const porQueVazio = (r) => (IA.repetido(r) ? t('Só viu algo que se repete no mesmo lugar em muitos vídeos, como folha ou galho.') : IA.vento(r) ? t('O que ela viu se mexe junto com o resto da cena, como folha no vento.') : t('Não achou animal, pessoa nem veículo.'));
function linhasTrechos(r) {
  if (r.decisao === 'descartar') return '';
  const sg = IA.sugestao(r);
  if (sg) {   // ainda não é decisão da pessoa: confirma com um clique (ou C) ou escreve outro número, e aí vira marca dela
    return `<div class="sugestao${sg.duvida ? ' duv' : ''}"><b>${t(sg.duvida ? 'IA em dúvida: {o}' : 'Sugestão da IA: {o}', { o: IA.tipos(r) })}</b>${sg.duvida ? `<p>${t('O que ela viu é fraco ou passou rápido demais. Olhe com atenção.')}</p>` : ''}<div class="trecho-linha">
      <input type="number" class="campo" data-f="sa" aria-label="${t('Início do trecho, em segundos')}" step="0.1" min="0" max="${fx(r.dur)}" value="${fx(sg.a)}"><span>→</span>
      <input type="number" class="campo" data-f="sb" aria-label="${t('Fim do trecho, em segundos')}" step="0.1" min="0" max="${fx(r.dur)}" value="${fx(sg.b)}"><span>s</span>
      <button class="btn peq fantasma" data-act="mais" title="${t('+ outro trecho deste vídeo')}">${t('+ Trecho')}</button></div></div>`;   // confirmar é o próprio Aproveitar, em azul
  }
  if (IA.vazio(r)) return `<div class="sugestao"><b>${t('Descartado pela IA')}</b><div class="trecho-linha"><p>${porQueVazio(r)}</p>
      <button class="btn peq" data-act="tembicho">${t('Tem animal')}</button></div></div>`;
  if (!r.trechos.length) return `<div class="vazio-trecho">${t('Vídeo inteiro')}</div>`;
  const varios = r.trechos.length > 1;
  return r.trechos.map(([a, b], j) => `<div class="trecho-linha"><span class="tn">${varios ? `T${j + 1}` : t('Trecho')}</span>
      <input type="number" class="campo" data-f="a" aria-label="${t('Início do trecho, em segundos')}" data-j="${j}" step="0.1" min="0" max="${fx(r.dur)}" value="${fx(a)}"><span>→</span>
      <input type="number" class="campo" data-f="b" aria-label="${t('Fim do trecho, em segundos')}" data-j="${j}" step="0.1" min="0" max="${fx(r.dur)}" value="${fx(b)}"><span>s</span>
      <button class="btn peq fantasma" data-act="apaga" data-j="${j}" title="${t('apagar este trecho')}">🗑</button></div>`).join('')
    + outroTrecho();
}
const outroTrecho = () => `<div class="trecho-linha"><button class="btn peq fantasma" data-act="mais">${t('+ outro trecho deste vídeo')}</button></div>`;

function cartao(r) {
  return `<div class="reg" id="reg${r.i}" data-i="${r.i}">
    <div class="foto" data-act="play" role="button" tabindex="0" aria-label="${r.i + 1} · ${esc(r.nome)} · ${t('▶ Assistir e marcar').replace('▶ ', '')}">
      <img loading="lazy" src="${fotoDe(r)}" alt=""><div class="cima"><span class="num">${r.i + 1}</span><span class="aqui">${t('Você parou aqui')}</span></div><div class="tags"></div>
      <div class="play"><span>${t('▶ Assistir e marcar')}</span></div></div>
    <div class="corpo">
      <div class="meta"><span><b data-sem-traducao>${esc(r.nome)}</b> · <span data-sem-traducao>${dataDe(r)} · ${Math.round(r.dur)} s</span></span></div>
      <div class="decide"><button class="btn" data-act="aprov">${t('Aproveitar')}</button><button class="btn" data-act="desc">${t('Descartar')}</button></div>
      <div class="cortes"></div>
      <div class="linha-ref"><label class="chk small"><input type="checkbox" data-f="seq"> ${t('Entra na sequência única')}</label></div>
    </div></div>`;
}

function atualiza(i) {
  const r = S.regs[i], c = $('#reg' + i); trocaFoto(r); if (!c) return;
  const vazio = IA.vazio(r);
  c.classList.toggle('sug', !!IA.sugestao(r)); c.classList.toggle('duv', !!IA.sugestao(r)?.duvida); c.classList.toggle('vazio', vazio);
  c.classList.toggle('exc', r.decisao === 'descartar');
  c.classList.toggle('falta', !r.decisao && !vazio); c.classList.toggle('apr', r.decisao === 'aproveitar');
  c.classList.toggle('parou', i === S.parou);
  $('[data-act=aprov]', c).classList.toggle('on-ok', r.decisao === 'aproveitar');
  $('[data-act=desc]', c).classList.toggle('on-ruim', r.decisao === 'descartar');
  $('[data-act=aprov]', c).setAttribute('aria-pressed', r.decisao === 'aproveitar'); $('[data-act=desc]', c).setAttribute('aria-pressed', r.decisao === 'descartar');
  // um botão por ação: com sugestão, Aproveitar usa o trecho dela; no descartado pela IA, Descartar confirma. O azul diz o que a IA propôs
  $('[data-act=aprov]', c).classList.toggle('conf-ia', !!IA.sugestao(r)); $('[data-act=desc]', c).classList.toggle('conf-ia', vazio);
  $('[data-act=aprov]', c).title = IA.sugestao(r) ? t('Usar o trecho sugerido pela IA') : ''; $('[data-act=desc]', c).title = vazio ? t('Confirmar o descarte') : '';
  const sq = $('[data-f=seq]', c); sq.checked = r.sequencia !== false; sq.closest('.linha-ref').style.display = foraDosCortes(r) || separado(r) ? 'none' : '';
  const cortes = $('.cortes', c); if (!cortes.contains(document.activeElement)) cortes.innerHTML = linhasTrechos(r);
  $('.tags', c).innerHTML = selos(r);
}

// A caixa "Entra na sequência única", a tecla S e o filtro só aparecem para quem usa a sequência (marcada em Exportar, ou com algum vídeo já fora dela).
const usaSequencia = () => querSequencia() || S.regs.some((r) => r.sequencia === false);
const comSequencia = () => document.body.classList.toggle('com-seq', usaSequencia());
function desenhaFiltros() {
  const c = contagens(); comSequencia();   // os quatro de sempre primeiro: não mudam de lugar quando aparecem os da IA
  const f = [['todos', t('Todos')], ['pendente', t('Sem decisão')], ['aproveitar', t('Aproveitados')], ['descartar', t('Descartados')], ['fora', t('Fora da sequência')]];
  if (S.regs.some((r) => r.ia)) f.splice(4, 0, ['iabicho', t('IA: animal')], ['iagente', t('IA: pessoa ou veículo')], ['iaduvida', t('IA: dúvida')], ['vazio', t('Descartados pela IA')], ...(c.iaerro ? [['iaerro', t('IA: não analisado')]] : []));
  if (!f.some(([k]) => k === S.filtro)) S.filtro = 'todos';
  const caixa = $('#filtros'), chaves = f.map(([k]) => k).join();
  if (caixa.dataset.chaves !== chaves) {   // os botões ficam os mesmos e só o texto muda: com a IA trabalhando, um clique no meio não se perde
    caixa.dataset.chaves = chaves; caixa.innerHTML = f.map(([k]) => `<button class="filtro" data-k="${k}"></button>`).join('');
    $$('.filtro', caixa).forEach((b) => { b.onclick = () => { S.filtro = b.dataset.k; S.fixo = -1; S.ficam.clear(); desenhaFiltros(); aplicaFiltro(); }; });
  }
  f.forEach(([k, nome]) => {
    const b = $(`[data-k=${k}]`, caixa); b.textContent = `${nome} · ${c[k]}`;
    b.hidden = !c[k] && S.filtro !== k && !['todos', 'pendente', 'aproveitar', 'descartar'].includes(k);   // os que não têm nenhum vídeo só ocupariam lugar
    b.classList.toggle('on', S.filtro === k); b.setAttribute('aria-pressed', S.filtro === k);
  });
}
const FILTROS = {
  todos: () => true, pendente: semDecisao, vazio: IA.vazio, fora: foraDaSequencia,
  iabicho: (r) => IA.estado(r) === 'achou', iagente: (r) => IA.estado(r) === 'gente', iaduvida: (r) => IA.estado(r) === 'duvida', iaerro: (r) => IA.estado(r) === 'erro',
};
const noFiltro = (r) => (FILTROS[S.filtro] ? FILTROS[S.filtro](r) : r.decisao === S.filtro);
// Na janela do vídeo: os do filtro na hora em que ela abriu (o que a pessoa decide sai do filtro, mas continua a um ↑ de distância) e os que entraram nele depois.
const naLista = (r) => S.lista.has(r.i) || noFiltro(r);
// O que falta decidir. Os descartados pela IA ficam para a conferência, a não ser para quem escolheu o filtro deles.
const porDecidir = (r) => semDecisao(r) || (S.filtro === 'vazio' && IA.vazio(r));
// A IA nunca mexe na lista que a pessoa está olhando (reunião de 30/12/2026): os quadros andavam sozinhos, e o clique podia cair no vídeo vizinho. O que deixou de ser do
// filtro fica no lugar, com o selo novo, até a pessoa decidir ou clicar num filtro; o que entraria antes de outro espera o mouse sair da lista.
const aVista = (r) => noFiltro(r) || (S.ficam.has(r.i) && !r.decisao);
function aplicaFiltro(daIa = false) {
  const L = S.regs.map((r) => [r, $('#reg' + r.i)]).filter(([, c]) => c), olhando = daIa && S.etapa === 2;
  if (olhando) L.forEach(([r, c]) => { if (!c.hidden && !r.decisao && !noFiltro(r)) S.ficam.add(r.i); });
  // "Você parou aqui" segura o quadro à vista só enquanto o filtro ainda tem outros vídeos: sozinho e já decidido, parecia que ainda faltava marcar (30/12/2026)
  if (!daIa && S.regs[S.fixo] && !aVista(S.regs[S.fixo]) && (S.fixo !== S.parou || !S.regs.some(aVista))) S.fixo = -1;
  const ult = olhando && $('#registros').matches(':hover') ? L.findLastIndex(([, c]) => !c.hidden) : -1; S.espera = false;
  L.forEach(([r, c], k) => { const sim = r.i === S.fixo || aVista(r); if (sim && c.hidden && k < ult) S.espera = true; else c.hidden = !sim; });
  const foco = $('#registros').contains(document.activeElement), nada = !!L.length && L.every(([, c]) => c.hidden);
  $('#semVideo').hidden = !nada; if (nada && foco) $('#btnVerTodos').focus({ preventScroll: true });   // o teclado não se perde com o quadro que saiu
}

const tamanhoGuardado = () => { try { const x = localStorage.getItem('tamanhoQuadros'); if (['p', 'm', 'g'].includes(x)) return x; } catch { /* sem storage */ } return 'm'; };
function usaTamanho(x) {
  $('#registros').dataset.tam = x;
  $$('#tamanho button').forEach((b) => { b.classList.toggle('on', b.dataset.tam === x); b.setAttribute('aria-pressed', b.dataset.tam === x); });
}
function desenhaRegistros() {
  usaTamanho(tamanhoGuardado()); S.ficam.clear();
  $('#registros').innerHTML = S.regs.map(cartao).join('');
  S.regs.forEach((r) => atualiza(r.i));
  desenhaFiltros(); aplicaFiltro();
}

function mudou(i) { marcaParou(i); registra([i]); }
// Guarda na pasta e na lista do Desfazer. Vários vídeos decididos de uma vez são um passo só: um Desfazer volta todos.
function registra(ids) {
  S.mais = false;
  const g = ids.map((i) => [i, S.foto[i]]).filter(([i, antes]) => retrato(S.regs[i]) !== antes);
  if (g.length) S.desfazer.push(g);
  ids.forEach((i) => { S.foto[i] = retrato(S.regs[i]); });
  ids.forEach((i) => IA.oferece(S.regs[i])); guarda(ids.map((i) => S.regs[i])); ids.forEach((i) => atualiza(i)); redesenha();
}
function redesenha() {
  desenhaFiltros(); aplicaFiltro(); desenhaRodape(); ligaDesfazer(); desenhaCopias(); if (!S.regs.some(IA.vazio)) tiraAviso();
  if ($('#player').classList.contains('on')) desenhaPlayer();
  if (S.etapa === 3) desenhaExportar();
  if (confAberta()) desenhaConf();
  IA.desenha();
}
const ligaDesfazer = () => $$('.desfazer').forEach((b) => { b.disabled = !S.desfazer.length && S.ini === null; });
// Desfaz a última mudança (decisão, trecho, Limpar marcas...) e mostra o vídeo em que ela aconteceu. Uma por vez, até a primeira.
function desfaz() {
  if (S.ini !== null) { S.ini = null; desenhaPlayer(); return; }   // só o início estava marcado: é ele que sai, e a decisão anterior fica
  const u = S.desfazer.pop(); if (!u) return;
  u.forEach(([i, antes]) => {
    const r = S.regs[i], c = $(`#reg${i} .cortes`); [r.decisao, r.trechos, r.sequencia, r.semIA, r.viu] = JSON.parse(antes); S.foto[i] = antes; if (c) c.innerHTML = '';
  });
  const i = u[0][0], ids = u.map(([k]) => k), player = $('#player').classList.contains('on');
  if (confAberta() && !player) { CF.topo = true; registra(ids); CF.topo = false; }
  else {
    if (player && !ids.includes(S.p)) abrePlayer(i);
    S.fixo = i; marcaParou(i); registra(ids);
    if (!player) mostraParou();
  }
  toast(ids.length > 1 ? tp(ids.length, 'Desfeito: {n} vídeo', 'Desfeito: {n} vídeos') : t('Desfeito: {n}', { n: S.regs[i].nome }), 'troca', 2500);
}

// Confirma a sugestão da IA: vira uma marca da pessoa, igual às feitas à mão (e o Desfazer desfaz).
function confirma(i) {
  const r = S.regs[i], s = r && IA.sugestao(r);
  if (s) marcaTrecho(r, s.a, s.b); else if (IA.vazio(r)) { limpaCortes(i); decide(i, 'descartar'); } else return false;   // descartado pela IA: vira descarte da pessoa
  return true;
}
const limpaCortes = (i) => { const c = $(`#reg${i} .cortes`); if (c) c.innerHTML = ''; };   // o botão clicado fica com o foco ali e atualiza() não redesenharia
// "Tem animal": a pessoa viu algo que a IA perdeu. O vídeo volta para os sem decisão, sem nada da IA (o mesmo que Limpar marcas).
function temBicho(i, sim = true) { limpaCortes(i); S.regs[i].semIA = sim; S.regs[i].viu = sim ? 'animal' : null; registra([i]); }
// A pessoa diz o que aparece no vídeo, na janela dele. "Nada" tira o trecho que a IA sugeriu; algo que ela não viu devolve o vídeo aos sem decisão.
// O que a pessoa já decidiu não muda.
function corrige(i, x) {
  const r = S.regs[i], achou = IA.encontrou(r); if (!achou) return;
  r.viu = x; if (!r.decisao && !r.trechos.length) r.semIA = x !== achou && (x === 'nada' || achou === 'nada');
  limpaCortes(i); mudou(i);
}
function marcaTrecho(r, a, b) {   // trecho único; do começo ao fim = vídeo inteiro, que é só copiado
  r.trechos = a < 0.05 && b > r.dur - 0.05 ? [] : [[a, Math.min(b, r.dur)]]; r.decisao = 'aproveitar'; S.ini = null;
  const c = $(`#reg${r.i} .cortes`); if (c) c.innerHTML = '';
  mudou(r.i);
}

function decide(i, d) {
  const r = S.regs[i]; if (!r) return;
  r.decisao = d; mudou(i);
}
// Aproveitar, na lista (botão e tecla A) e na janela do vídeo: com sugestão da IA, vale o trecho sugerido; sem ela, ou se a IA descartou, o vídeo inteiro.
function aproveita(i) { if (IA.vazio(S.regs[i]) || !confirma(i)) decide(i, 'aproveitar'); }
// Clicar de novo no botão que já está escolhido desfaz a escolha. O trecho que tinha vindo da IA volta a ser só sugestão.
function alterna(i, d) {
  const r = S.regs[i], T = r.trechos;
  if (r.decisao !== d) { if (d === 'aproveitar') aproveita(i); else decide(i, d); return; }
  r.decisao = null; r.trechos = [];
  const s = IA.sugestao(r); if (T.length && !(s && T.length === 1 && T[0][0] === s.a && T[0][1] === s.b)) r.trechos = T;
  limpaCortes(i); mudou(i);
}

// Teclado na grade: muda o quadro destacado, sem abrir o vídeo.
function moveDestaque(passo) {
  const ids = S.regs.map((r) => r.i).filter((i) => { const c = $('#reg' + i); return c && !c.hidden; }); if (!ids.length) return;
  const k = ids.indexOf(S.parou), i = k < 0 ? ids[0] : ids[Math.min(ids.length - 1, Math.max(0, k + passo))];
  marcaParou(i); S.fixo = i; aplicaFiltro();
  mostraParou(); focaParou();
}
function teclaNaGrade(e, k) {
  if (S.etapa !== 2) return;
  if (k === 'arrowleft' || k === 'arrowright') { e.preventDefault(); moveDestaque(k === 'arrowleft' ? -1 : 1); return; }
  const c = $('#reg' + S.parou), r = c && !c.hidden ? S.regs[S.parou] : null;
  if (k === ' ' && e.target.matches('.foto')) k = 'enter';   // a foto é um botão: Espaço também abre
  if (!['a', 'd', 's', 'c', 'enter'].includes(k) || (k === 'enter' && e.target.closest('button,a,input'))) return;
  if (!r) { moveDestaque(0); return; }   // nada destacado ainda: a 1ª tecla só mostra onde está, sem decidir nada
  e.preventDefault(); S.fixo = r.i;   // com filtro ligado, o quadro não some logo depois da decisão
  if (k === 'enter') abrePlayer(r.i);
  else if (k === 'c') { if (!confirma(r.i)) semSugestao(r); }
  else if (k === 's') { if (!usaSequencia()) toast(t('Para usar a sequência única, marque-a na tela Exportar.')); else if (!foraDosCortes(r) && !separado(r)) { r.sequencia = r.sequencia === false; mudou(r.i); } }
  else if (k === 'a') aproveita(r.i); else decide(r.i, 'descartar');
}
const semSugestao = (r) => { if (document.body.classList.contains('tem-ia')) toast(r.decisao ? t('Este vídeo já tem uma decisão sua.') : t('Não há sugestão da IA para confirmar neste vídeo.'), 'troca', 2500); };
function ligaRegistros() {
  $$('#tamanho button').forEach((b) => { b.onclick = () => { try { localStorage.setItem('tamanhoQuadros', b.dataset.tam); } catch { /* sem storage */ } usaTamanho(b.dataset.tam); mostraParou(); }; });
  const R = $('#registros'); $('#btnVerTodos').onclick = () => { const b = $('#filtros [data-k=todos]'); b.click(); b.focus({ preventScroll: true }); mostraParou(); };
  R.addEventListener('mouseleave', () => { if (S.espera) aplicaFiltro(); });
  R.addEventListener('focusin', (e) => {   // andando com Tab: o quadro destacado é sempre o que está em foco
    const c = e.target.closest('.reg'); if (c && +c.dataset.i !== S.parou && e.target.matches(':focus-visible')) marcaParou(+c.dataset.i);
  });
  R.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const i = +b.closest('.reg').dataset.i, r = S.regs[i], j = +b.dataset.j;
    if (b.dataset.act === 'play') abrePlayer(i);
    else if (b.dataset.act === 'mais') { abrePlayer(i); maisTrecho(); }
    else if (b.dataset.act === 'aprov') alterna(i, 'aproveitar');
    else if (b.dataset.act === 'desc') alterna(i, 'descartar');
    else if (b.dataset.act === 'tembicho') { marcaParou(i); temBicho(i); }
    else if (b.dataset.act === 'apaga') {
      r.trechos.splice(j, 1);
      b.blur();   // o botão clicado fica com o foco dentro de .cortes e atualiza() não redesenharia a lista
      $('.cortes', b.closest('.reg')).innerHTML = '';
      mudou(i);
    }
  });
  R.addEventListener('change', (e) => {
    const f = e.target.dataset.f; if (!f) return;
    const i = +e.target.closest('.reg').dataset.i, r = S.regs[i];
    if (f === 'sa' || f === 'sb') {   // ajustou a sugestão pelos números: vira marca da pessoa
      const s = IA.sugestao(r); if (!s) return;
      const v = Math.min(r.dur, Math.max(0, +e.target.value || 0)), a = f === 'sa' ? v : s.a, b = f === 'sb' ? v : s.b;
      if (b - a < 0.2) { toast(t('O fim precisa vir depois do início.'), 'err'); e.target.value = fx(f === 'sa' ? s.a : s.b); return; }
      marcaTrecho(r, a, b); return;
    }
    if (f === 'seq') r.sequencia = e.target.checked;
    else if (f === 'a' || f === 'b') {
      const j = +e.target.dataset.j, v = Math.min(r.dur, Math.max(0, +e.target.value || 0));
      r.trechos[j][f === 'a' ? 0 : 1] = v;
      if (r.trechos[j][1] - r.trechos[j][0] < 0.2) { toast(t('O fim precisa vir depois do início.'), 'err');
        r.trechos[j][1] = Math.min(r.dur, r.trechos[j][0] + 0.5); r.trechos[j][0] = Math.max(0, Math.min(r.trechos[j][0], r.trechos[j][1] - 0.5)); }   // no fim do vídeo, recua o início
      r.trechos.sort((x, y) => x[0] - y[0]);
      $('.cortes', e.target.closest('.reg')).innerHTML = '';
    }
    if (!r.decisao && (f === 'a' || f === 'b')) r.decisao = 'aproveitar';
    mudou(i);
  });
}

// ------------------------------------------------------------------ player em janela
const rp = () => S.regs[S.p];
// Com o player aberto, o resto da página fica fora do alcance do teclado e do leitor de tela.
const travaFundo = (sim) => $$('.topo, main, .acoes, #avisoVersao').forEach((x) => { x.inert = sim; });
function abrePlayer(i, comeco = 0) {
  const jaAberto = $('#player').classList.contains('on');
  if (!jaAberto) { S.lista = new Set(S.regs.filter(aVista).map((r) => r.i).concat(i)); S.pelaIA = ['iabicho', 'iagente', 'iaduvida'].includes(S.filtro) ? 1 : 0; }
  S.p = i; S.ini = null; S.mais = false; S.comeco = comeco; marcaParou(i); IA.frente(i);   // ainda não analisado: a IA olha este antes dos outros
  const v = $('#vv');
  $('#player').classList.add('on'); mostraAjuda(false); mostraViu(false, false);
  v.poster = fotoDe(rp());
  carregaVideo(i); fotosDaTira(rp());
  desenhaPlayer();
  if (!jaAberto) { travaFundo(true); $('#conf').inert = true; $('#player .caixa').focus({ preventScroll: true }); }
}
// As fotos da tira: duas de cada vez, para o vídeo não esperar por elas. Enquanto não chegam (ou se não chegarem), a tira é escura e funciona igual.
let tira = 0;
function fotosDaTira(r) {
  const vez = ++tira, el = $('#tlFotos'), F = instantes(r.dur, null, innerWidth < 760 ? 6 : 12); let k = 0;
  $$('img', el).forEach((x) => { x.onload = x.onerror = null; x.removeAttribute('src'); });   // as que faltavam do vídeo anterior não atrasam as deste
  el.innerHTML = F.map(() => '<img alt="" draggable="false">').join('');
  const I = $$('img', el), proxima = () => {
    if (vez !== tira || k >= F.length) return;
    const f = F[k], x = I[k++]; x.onload = () => { x.classList.add('ok'); proxima(); }; x.onerror = proxima;
    x.src = `media/foto/${r.i}-${Math.min(Math.floor(f.t), Math.floor(r.dur) - 1)}.jpg`;
  };
  setTimeout(() => { proxima(); proxima(); }, 250);   // quem passa depressa pelos vídeos não faz o PC tirar fotos à toa
}
// O navegador não toca AVI, MTS e alguns MOV: o programa prepara uma cópia leve, só para assistir (os cortes saem sempre do original).
async function carregaVideo(i) {
  const r = S.regs[i], v = $('#vv');
  $('#erroVideo').hidden = true; $('#preparando').hidden = !r.leve;
  if (!r.leve) { v.src = `media/${i}.mp4`; v.load(); v.play().catch(() => {}); return; }
  v.removeAttribute('src'); v.load();
  const j = await api(`/api/leve?i=${i}&p=${S.id}`).catch((e) => ({ erro: e.message }));
  if (S.p !== i || !$('#player').classList.contains('on')) return;   // já foi para outro vídeo
  $('#preparando').hidden = true;
  if (!j.ok) { $('#erroVideo').hidden = false; if (j.erro) toast(j.erro, 'err', 8000); return; }
  v.src = `media/${i}.mp4&leve=1`; v.load(); v.play().catch(() => {});
  const n = S.regs[vizinho(1)]; if (n && n.leve) api(`/api/leve?i=${n.i}&p=${S.id}`).catch(() => {});   // já deixa a próxima pronta
}
function naoTocou() {
  const r = rp(); if (!r || !$('#vv').getAttribute('src')) return;
  if (r.leve) { $('#erroVideo').hidden = false; return; }   // nem a cópia leve tocou
  r.leve = true; carregaVideo(r.i);
}
function marcaPelosNumeros() {   // último recurso: os campos de início e fim aparecem no quadro do vídeo
  const r = rp(); if (!r) return;
  if (!r.trechos.length) addTrecho(0, r.dur);
  fechaPlayer(); if (confAberta()) { fechaConf(); marcaParou(r.i); S.fixo = r.i; if (S.etapa !== 2) vai(2); else aplicaFiltro(); }
  if ($(`#reg${r.i}`).hidden) { S.filtro = 'todos'; S.ficam.clear(); desenhaFiltros(); aplicaFiltro(); mostraParou(); }   // era o último do filtro: o quadro dele tem de aparecer
  const c = $(`#reg${r.i} [data-f=a]`); if (c) { c.focus(); c.select(); }
}
function fechaPlayer() {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  tira++; $('#player').classList.remove('on'); $('#vv').pause(); S.ini = null; S.mais = false; ligaDesfazer(); $('#conf').inert = false;
  if (confAberta()) { desenhaConf(); poeAtual(S.p, 'nearest'); ($(`#conf${S.p} .foto-c`) || $('#conf .caixa')).focus({ preventScroll: true }); return; }   // veio da conferência: volta para ela
  travaFundo(false);
  S.fixo = S.parou; aplicaFiltro();   // mesmo com um filtro ligado, o quadro onde a pessoa parou continua à vista (até trocar o filtro)
  mostraParou(); focaParou();
}

// Com um início marcado, a pessoa já está escolhendo o trecho dela: a sugestão some da janela na hora. Se ela limpar o início ou trocar de vídeo
// sem marcar o fim, a sugestão volta: nada foi decidido.
const sugestaoVista = (r) => (S.ini === null ? IA.sugestao(r) : null);
// O que está marcado agora, e de quem é: da IA ('ia'), da pessoa ('meu'), de um vídeo descartado ('fora') ou nada ('').
function naTira(r) {
  const s = sugestaoVista(r);
  if (s) return [[[s.a, s.b]], 'ia'];
  if (r.decisao === 'descartar') return [r.trechos, 'fora'];
  if (r.trechos.length) return [r.trechos, 'meu'];
  return r.decisao === 'aproveitar' && S.ini === null ? [[[0, r.dur]], 'meu'] : [[], ''];
}
const inteiro = (r, L) => !L.length || (L.length === 1 && L[0][0] < 0.05 && L[0][1] > r.dur - 0.05);
const fmtS = (x) => `${virgula(fx(x)).replace(/[.,]0$/, '')} s`;
function desenhaPlayer() {
  const r = rp(); if (!r) return;
  const [L, de] = naTira(r), vazio = IA.vazio(r) && S.ini === null, todo = inteiro(r, L), espera = S.ini !== null, ia = espera ? '' : IA.estado(r);
  $('#vtitle').textContent = `${r.i + 1} · ${r.nome}`; $('#vdata').innerHTML = dataDe(r);
  $('#vtitle').title = `${r.w}×${r.h} · ${r.fps} fps · ${r.vcodec.toUpperCase()}${r.audio ? '' : ' · ' + t('sem áudio')}`;
  $('#tTotal').textContent = fmtT(r.dur); mostraProgresso($('#vprog')); ligaDesfazer(); $('#vdesfaz').textContent = oQueDesfaz();
  $('#btnAnterior').disabled = vizinho(-1) < 0; $('#btnSeguinte').disabled = vizinho(1) < 0; $('#btnSom').disabled = !r.audio; mostraToca();
  // a tira: o que fica de fora do trecho escurece
  const pontas = `<i class="ponta" data-q="0" title="${t('Arraste para ajustar')}"></i><i class="ponta" data-q="1" title="${t('Arraste para ajustar')}"></i>`;
  if (!S.ponta) {
    $('#tlSegs').innerHTML = L.map(([a, b], k) => `<div class="sel ${de}" data-k="${k}" style="left:${100 * a / r.dur}%;width:${100 * (b - a) / r.dur}%">${pontas}</div>`).join('');
    escurece(r, L, de === 'fora');   // o descartado pela IA fica claro: a pessoa ainda precisa olhar
  }
  // no meio: o que está marcado
  const tempos = ([a, b]) => `<span class="t" data-sem-traducao><b>${fmtT(a)} → ${fmtT(b)}</b> &nbsp;${fmtS(b - a)}</span>`, frase = (x) => `<span class="mut">${x}</span>`;
  // o que a IA viu é um botão: abre a escolha para corrigir. Enquanto o trecho é dela, fica na linha do meio; depois da decisão, ao lado do nome do vídeo
  const viu = (x) => (x ? `<button class="chip ia viu-b" id="btnViu" aria-haspopup="true" aria-expanded="false" title="${t('Corrigir o que a IA viu')}"><span>${x}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1-4.500L16.500 4l3.500 3.500L8.500 19z"/></svg></button>` : '');
  $('#chips').innerHTML = espera ? `<span class="chip">${t('Seu trecho')}</span> <span class="t" id="dica"><b data-sem-traducao>${fmtT(S.ini)}</b> → ${t('agora marque o fim')}</span>`
    : S.mais ? `<span class="chip">✓ ${tp(L.length, '{n} trecho', '{n} trechos')}</span> <span class="t" id="dica">${t('Marque o início do outro trecho')}</span>`
    : de === 'fora' ? `<span class="chip err">✕ ${t('Descartado')}</span> ${frase(t('Não vai para os cortes.'))}`
    : vazio ? `${viu(IA.nome(r))} ${frase(IA.repetido(r) ? t('lugar repetido') : porQueVazio(r))}`
    : de === 'ia' ? `${viu(IA.nome(r))} ${tempos(L[0])}`
    : L.length > 1 ? `<span class="chip">✓ ${tp(L.length, '{n} trecho', '{n} trechos')}</span> ` + L.map(([a, b], k) => `<span class="chip um"><span data-sem-traducao>${fmtT(a)} → ${fmtT(b)}</span><button data-k="${k}" title="${t('Remover este trecho')}" aria-label="${t('Remover este trecho')}">×</button></span>`).join(' ')
    : L.length ? `<span class="chip">✓ ${todo ? t('Vídeo inteiro') : t('Seu trecho')}</span> ${tempos(L[0])}`
    : ['analisando', 'erro'].includes(ia) ? `<span class="chip ia">${IA.nome(r)}</span>` : frase(t('Nada marcado: vai o vídeo inteiro.'));
  $('#viuNome').innerHTML = !espera && !vazio && de !== 'ia' ? viu(IA.rotulo(r)) : '';
  if ($('#btnViu')) $('#btnViu').onclick = () => mostraViu($('#viuM').hidden);
  $$('#chips .chip.um button').forEach((b) => { b.onclick = () => { r.trechos.splice(+b.dataset.k, 1); mudou(r.i); }; });
  // embaixo: o botão da direita faz sempre a mesma coisa (aprova e vai para o próximo); só o nome diz o que ele vai usar
  $('#btnFim').classList.toggle('vez', espera); $('#btnIni').classList.toggle('vez', S.mais); $('#btnMais').disabled = espera || S.mais || vazio || de === 'fora' || todo;
  $('#btnLimpar').disabled = !espera && !r.trechos.length && !r.decisao && !r.viu && !IA.sugestao(r) && !IA.vazio(r);   // nada para limpar
  $('#btnDesc').classList.toggle('on', r.decisao === 'descartar'); $('#btnDesc').setAttribute('aria-pressed', r.decisao === 'descartar');
  const u = $('#btnUsar'), azul = !espera && (vazio || de === 'ia'); u.classList.toggle('conf-ia', azul); u.classList.toggle('prim', !azul && !espera); u.classList.toggle('falta', espera); u.setAttribute('aria-disabled', espera);
  $('#usarNome').textContent = espera ? t('Falta marcar o fim') : vazio ? t('Confirmar o descarte') : L.length > 1 ? t('Usar estes trechos') : todo ? t('Usar o vídeo inteiro') : t('Usar este trecho');
  $('#usarDepois').textContent = espera ? '' : confAberta() ? t('e voltar para a conferência') : proximoPendente(S.p) >= 0 ? t('e ir para o próximo') : '';
  $('#btnInteiro').classList.toggle('fica', vazio); $('#btnInteiro .kbd').textContent = vazio ? 'A' : 'V';   // descartado pela IA: quem viu um bicho acha aqui como ficar com ele
  pendente();
}
// Mostra na tira só o que está nos trechos; sem trecho nenhum, tudo à vista. Vídeo descartado: tudo escuro.
function escurece(r, L, tudo = false) {
  const p = (x) => `${(100 * x / r.dur).toFixed(2)}%`, claro = 'transparent', escuro = 'var(--tira-fora)';
  $('#tlFora').style.background = tudo ? escuro : !L.length ? 'none'
    : `linear-gradient(90deg, ${L.flatMap(([a, b], k) => [`${escuro} ${p(k ? L[k - 1][1] : 0)} ${p(a)}`, `${claro} ${p(a)} ${p(b)}`]).join(', ')}, ${escuro} ${p(L.at(-1)[1])})`;
}
function oQueDesfaz() {   // o que o Desfazer vai desfazer: "IMG_0003 descartado"
  if (S.ini !== null) return t('início marcado');
  const u = S.desfazer.at(-1); if (!u) return '';
  if (u.length > 1) return tp(u.length, '{n} vídeo', '{n} vídeos');
  const [i, antes] = u[0], r = S.regs[i], v = r.nome.replace(/\.[^.]+$/, ''), mudou_ = JSON.parse(antes)[0] !== r.decisao;
  return mudou_ && r.decisao === 'descartar' ? t('{v} descartado', { v }) : mudou_ && r.decisao ? t('{v} aproveitado', { v }) : t('{v} alterado', { v });
}
function pendente() {
  const r = rp(), v = $('#vv'), box = $('#tlPend'); if (!r) return;
  if (S.ini === null) { box.hidden = true; return; }
  box.hidden = false; box.style.left = `${100 * S.ini / r.dur}%`; box.style.width = `${Math.max(0, 100 * (v.currentTime - S.ini) / r.dur)}%`;
}
function marcaIni() { S.ini = $('#vv').currentTime; S.mais = false; desenhaPlayer(); }
// "+ Trecho": fica com o que já está marcado (o trecho da IA vira da pessoa) e espera o início do outro. Marcar o início direto, sem este botão, troca o da IA.
function maisTrecho() {
  const r = rp(); if (!r || $('#btnMais').disabled) return;
  const s = IA.sugestao(r); if (s) marcaTrecho(r, s.a, s.b);
  S.mais = true; desenhaPlayer();
}
function marcaFim() {
  const r = rp(); if (!r) return;
  const b = $('#vv').currentTime;
  if (S.mais) { toast(t('Marque o início do outro trecho'), 'troca', 2500); return; }   // senão, mudaria o fim do trecho que já está pronto
  let a = S.ini, k = -1;
  if (a === null) {
    // sem início marcado: remarca o fim do trecho que começa antes deste ponto (o último deles); sem trecho, vale desde o começo
    r.trechos.forEach((tr, n) => { if (tr[0] < b - 0.2) k = n; });
    const sg = IA.sugestao(r);
    a = k >= 0 ? r.trechos[k][0] : sg && sg.a < b - 0.2 ? sg.a : 0;   // com sugestão da IA, só o fim dela muda
  }
  if (b - a < 0.2) { toast(t('O fim precisa vir depois do início.'), 'troca', 2500); return; }
  if (k >= 0) r.trechos.splice(k, 1);
  addTrecho(a, b);
}
function addTrecho(a, b) {
  const r = rp(); if (!r) return;
  r.trechos.push([Math.max(0, a), Math.min(r.dur, b)]);
  r.trechos.sort((x, y) => x[0] - y[0]);
  const m = [];
  for (const tr of r.trechos) { const u = m[m.length - 1]; if (u && tr[0] <= u[1]) u[1] = Math.max(u[1], tr[1]); else m.push([...tr]); }
  r.trechos = m; S.ini = null; r.decisao = 'aproveitar';   // marcar um trecho já é querer o vídeo, mesmo que ele estivesse descartado
  mudou(r.i);
}
function vaiRegistro(i) { if (i >= 0 && i < S.regs.length) abrePlayer(i); }
// O vídeo antes ou depois deste (-1 = não há). Vindo da conferência, só os que estão nela; com um filtro ligado, só os dele.
function vizinho(passo) {
  if (confAberta()) return CF.ids[CF.ids.indexOf(S.p) + passo] ?? -1;
  let k = S.p + passo; while (S.regs[k] && !naLista(S.regs[k])) k += passo;
  return S.regs[k] ? k : -1;
}
// Confirmou ou decidiu: vai sozinho para o próximo vídeo sem decisão; se não falta nenhum, fica neste.
// Os descartados pela IA ficam para a conferência, que mostra todos juntos. Com um filtro ligado, termina os dele e só então passa para os
// outros, com aviso e já sem o filtro (as dúvidas por último). Nos filtros do que já foi decidido, para no fim e diz quantos faltam.
// Quem confere o que a IA achou (S.pelaIA) com a busca ainda no meio vê as dúvidas ANTES dos vídeos que ela não olhou: senão podia parar sem chegar nelas.
function segue() {
  if (confAberta()) { fechaPlayer(); return; }
  const n = proximoPendente(S.p), k = contagens().vazio, fora = S.regs.filter(semDecisao).length;
  if (n >= 0) {
    const r = S.regs[n], duv = IA.duvida(r), novo = S.pelaIA === 1 && !r.ia;   // novo: acabou o que ela achou, e este é o primeiro que ela ainda não olhou
    if (novo) { S.pelaIA = 2; toast(t('Agora, os vídeos que a IA ainda não olhou.'), 'info', 5000); }
    if (!naLista(r)) { S.filtro = 'todos'; S.lista = new Set(S.regs.map((x) => x.i)); desenhaFiltros(); aplicaFiltro(); if (!novo && (IA.duvida(S.regs[S.p]) || !duv)) toast(t('Este filtro acabou. Agora, os outros vídeos sem decisão.'), 'info', 5000); }
    if (duv && !IA.duvida(S.regs[S.p])) toast(S.pelaIA && S.regs.some((x) => semDecisao(x) && !x.ia) ? t('Agora, as dúvidas da IA. Olhe com atenção.') : t('Agora só faltam as dúvidas da IA. Olhe com atenção.'), 'info', 5000); vaiRegistro(n); }
  else if (fora) toast(tp(fora, 'Este filtro acabou. Fora dele, falta decidir {n} vídeo.', 'Este filtro acabou. Fora dele, falta decidir {n} vídeos.'), 'info', 5000);
  else if (k) avisoFica(tp(k, 'Agora só falta conferir {n} vídeo descartado pela IA.', 'Agora só falta conferir os {n} vídeos descartados pela IA.'), t('Conferir agora'), () => { if ($('#player').classList.contains('on')) fechaPlayer(); abreConf(); });
  else toast(t('Todos os vídeos já têm decisão'), 'ok');
}
// O botão grande (e as teclas C e A): aprova o que está na tela e vai para o próximo. No vídeo descartado pela IA, C confirma o descarte e A fica com o vídeo.
function usa(fica = false) {
  const r = rp(); if (!r) return;
  if (S.ini !== null) { toast(t('Início em {t}. Agora marque o fim.', { t: fmtT(S.ini) }), 'troca', 2500); return; }
  if (fica) aproveita(r.i); else if (!confirma(r.i)) decide(r.i, 'aproveitar');
  segue();
}
function descarta() { S.ini = null; decide(S.p, 'descartar'); segue(); }

// ---- assistir
const vaiPara = (s) => {   // a pessoa foi para outro ponto: se for fora do trecho, "Só o trecho" se desliga
  const r = rp(), v = $('#vv'); if (!r) return;
  if (S.soTrecho && !naTira(r)[0].some(([a, b]) => s >= a - 0.1 && s <= b + 0.1)) repete(false);
  v.currentTime = Math.min(v.duration || 1e9, Math.max(0, s));
};
function tocaPara() { const v = $('#vv'); if (v.paused) v.play().catch(() => {}); else v.pause(); }
function mostraToca() {
  const v = $('#vv'); $('#btnToca').classList.toggle('tocando', !v.paused); $('#btnSom').classList.toggle('mudo', v.muted);
  $('#btnRepete').setAttribute('aria-pressed', S.soTrecho); $$('[data-vel]').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.vel === v.playbackRate));
}
function velocidade(x) { const v = $('#vv'); v.defaultPlaybackRate = v.playbackRate = x; mostraToca(); lembraAssistir({ vel: x }); }   // vale também para os próximos vídeos
// A velocidade e o "Só o trecho" que a pessoa escolheu valem também depois de fechar o programa. O que se desliga sozinho não muda a escolha.
const ASSISTIR = 'triagem:assistir', lembraAssistir = (x) => guardaLocal(ASSISTIR, { ...guardado(ASSISTIR), ...x });
function trocaRepete() { repete(!S.soTrecho); lembraAssistir({ trecho: S.soTrecho }); }
// "Só o trecho": toca do começo ao fim do trecho e repete (com vários, um depois do outro). Fica ligado de um vídeo para o outro.
function repete(sim) { S.soTrecho = sim; mostraToca(); if (sim) { const v = $('#vv'); volta(true); if (v.paused) v.play().catch(() => {}); } }
function volta(ja = false) {
  const r = rp(), v = $('#vv'); if (!r || !S.soTrecho || S.ini !== null || S.mais || S.ponta || v.seeking || (v.paused && !ja)) return;
  const L = naTira(r)[0], s = v.currentTime; if (!L.length || L.some(([a, b]) => s >= a - 0.1 && s < b - 0.04)) return;
  v.currentTime = (L.find(([a]) => a > s) || L[0])[0];
}
function mostraViu(sim, foca = true) {   // "O que aparece neste vídeo?": abre junto do botão, em qualquer largura de janela
  const m = $('#viuM'), b = $('#btnViu'), r = rp(); if (m.hidden && !sim) return;
  m.hidden = !sim || !b; b?.setAttribute('aria-expanded', !m.hidden);
  if (m.hidden) { if (foca) (b || $('#player .caixa')).focus({ preventScroll: true }); return; }
  const c = $('#player .caixa').getBoundingClientRect(), q = b.getBoundingClientRect(), agora = r.viu || IA.encontrou(r);
  const noAlto = !!b.closest('#viuNome');   // ao lado do nome, abre para baixo
  m.style.top = noAlto ? `${q.bottom - c.top + 8}px` : 'auto'; m.style.bottom = noAlto ? 'auto' : `${c.bottom - q.top + 8}px`; m.style.left = `${Math.max(8, Math.min(c.width - m.offsetWidth - 8, q.left + q.width / 2 - c.left - m.offsetWidth / 2))}px`;
  $$('button', m).forEach((x) => x.setAttribute('aria-pressed', x.dataset.viu === agora));
  ($('[aria-pressed=true]', m) || $('button', m)).focus({ preventScroll: true });
}
function mostraAjuda(sim) { $('#ajudaM').hidden = !sim; $('#btnAjuda').setAttribute('aria-expanded', sim); }
function proximoPendente(de) {   // os do filtro ligado e, acabando, os de fora dele (-1 = não falta nenhum)
  const n = pendenteEm(de, (r) => porDecidir(r) && naLista(r));
  return n >= 0 || ['aproveitar', 'descartar', 'fora'].includes(S.filtro) ? n : pendenteEm(de, semDecisao);
}
function pendenteEm(de, serve) {   // primeiro os do mesmo grupo: as dúvidas da IA vêm depois de todos os outros, ou todas juntas para quem começou por elas. Vindo do que a IA achou, os que ela não olhou são os últimos
  const n = S.regs.length, grupo = S.regs[de] ? IA.duvida(S.regs[de]) : false; let melhor = -1, nota = 3;
  for (let k = 1; k <= n && nota; k++) {
    const i = (de + k) % n, r = S.regs[i]; if (i === de || !serve(r)) continue;
    const x = S.pelaIA && !r.ia ? 2 : IA.duvida(r) === grupo ? 0 : 1; if (x < nota) { melhor = i; nota = x; }
  }
  return melhor;
}

function ligaPlayer() {
  const g = guardado(ASSISTIR) || {}; S.soTrecho = g.trecho === true; if ([1, 2, 4].includes(g.vel)) $('#vv').defaultPlaybackRate = $('#vv').playbackRate = g.vel; mostraToca();
  const tl = $('#tl'), v = $('#vv');
  let ini = null, x0 = 0, ponta = null;   // ponta: a borda de um trecho (ou da sugestão) sendo arrastada
  const pos = (e) => { const b = tl.getBoundingClientRect(); return Math.min(1, Math.max(0, (e.clientX - b.left) / b.width)); };
  const move = (p) => {
    const r = rp(), s = p.t * r.dur, outra = p.par[1 - p.q]; p.par[p.q] = p.q ? Math.min(r.dur, Math.max(outra + 0.2, s)) : Math.max(0, Math.min(outra - 0.2, s));
    p.el.style.left = `${100 * p.par[0] / r.dur}%`; p.el.style.width = `${100 * (p.par[1] - p.par[0]) / r.dur}%`; v.currentTime = p.par[p.q];
    if (p.L.length === 1) escurece(r, [p.par]); const c = $('#chips .t'); if (c) c.innerHTML = `<b>${fmtT(p.par[0])} → ${fmtT(p.par[1])}</b> &nbsp;${fmtS(p.par[1] - p.par[0])}`;
  };
  const solta = () => {
    const p = ponta, r = rp(); ponta = null; S.ponta = false; if (!p || !r) return;
    if (!p.andou) { desenhaPlayer(); return; }
    if (p.L.length === 1) marcaTrecho(r, ...p.par); else { r.trechos.splice(p.k, 1); addTrecho(...p.par); }
  };
  tl.onpointerdown = (e) => {
    const h = e.target.closest('.ponta'), r = rp();
    if (h && r) {
      const el = h.parentElement, k = +el.dataset.k, L = naTira(r)[0], par = L[k]; if (!par) return;
      ponta = { el, k, L, q: +h.dataset.q, par: [...par], x: e.clientX, andou: false }; S.ponta = true; v.pause(); tl.setPointerCapture(e.pointerId); return;
    }
    ini = pos(e); x0 = e.clientX; tl.setPointerCapture(e.pointerId); };
  tl.onpointercancel = () => { ini = null; tl.classList.remove('marcando'); if (ponta) { ponta.andou = false; solta(); } else desenhaPlayer(); };
  tl.onpointermove = (e) => {
    if (ponta) { if (Math.abs(e.clientX - ponta.x) > 2) ponta.andou = true; if (ponta.andou) { ponta.t = pos(e); move(ponta); } return; }
    if (ini === null) return;
    const r = rp(), p = pos(e), box = $('#tlPend');
    box.hidden = false; box.style.left = `${100 * Math.min(ini, p)}%`; box.style.width = `${100 * Math.abs(p - ini)}%`;
    if (r && Math.abs(e.clientX - x0) > 6) { v.currentTime = p * r.dur; tl.classList.add('marcando'); escurece(r, [[Math.min(ini, p) * r.dur, Math.max(ini, p) * r.dur]]); }   // marcando com o mouse: a sugestão some também
  };
  tl.onpointerup = (e) => {
    tl.classList.remove('marcando');
    if (ponta) { solta(); return; }
    if (ini === null) return;
    const r = rp(), p = pos(e), a = ini; ini = null;
    if (!r) return;
    if (Math.abs(e.clientX - x0) <= 6) { vaiPara(p * r.dur); desenhaPlayer(); return; }
    addTrecho(Math.min(a, p) * r.dur, Math.max(a, p) * r.dur);
  };
  // a agulha anda junto com a imagem enquanto toca; parado, só quando o ponto muda
  let quadro = 0;
  const anda = () => {
    const r = rp(); if (!r) return;
    volta(); $('#tlph').style.left = `${Math.min(100, 100 * v.currentTime / r.dur)}%`; $('#tAtual').textContent = fmtT(Math.min(v.currentTime, r.dur)); pendente();
  }, corre = () => { anda(); quadro = v.paused ? 0 : requestAnimationFrame(corre); };
  ['timeupdate', 'seeking', 'emptied'].forEach((x) => v.addEventListener(x, anda));
  v.addEventListener('play', () => { mostraToca(); if (!quadro) quadro = requestAnimationFrame(corre); });
  ['pause', 'volumechange', 'ratechange'].forEach((x) => v.addEventListener(x, mostraToca));
  v.addEventListener('ended', () => { const r = rp(); if (!r || !S.soTrecho || S.ini !== null || S.mais) return; v.currentTime = (naTira(r)[0][0] || [0])[0]; v.play().catch(() => {}); });
  v.onclick = () => { if (!v.controls) tocaPara(); };
  v.ondblclick = () => { if (!v.controls) cheia(); };
  const cheia = () => { v.requestFullscreen?.().catch(() => {}); };
  document.addEventListener('fullscreenchange', () => { v.controls = document.fullscreenElement === v; });   // na tela cheia, os controles do próprio navegador (tempo, volume, sair)
  $('#btnToca').onclick = tocaPara; $('#btnCheia').onclick = cheia; $('#btnSom').onclick = () => { v.muted = !v.muted; };
  $('#btnRepete').onclick = trocaRepete; $$('[data-vel]').forEach((b) => { b.onclick = () => velocidade(+b.dataset.vel); });
  $('#btnAjuda').onclick = () => mostraAjuda($('#ajudaM').hidden);
  $('#player').addEventListener('pointerdown', (e) => { if (!e.target.closest('#ajudaM, #btnAjuda')) mostraAjuda(false); if (!e.target.closest('#viuM, #btnViu')) mostraViu(false, false); });
  $$('#viuM button').forEach((b) => { b.onclick = () => { corrige(S.p, b.dataset.viu); mostraViu(false); }; });
  v.addEventListener('error', naoTocou);
  v.addEventListener('loadedmetadata', () => { if (S.comeco && v.videoWidth) { v.currentTime = S.comeco; S.comeco = 0; } else volta(true); if (!v.videoWidth) naoTocou(); });   // só o som toca (ex.: MOV antigo): tela preta sem aviso
  $('#btnNumeros').onclick = marcaPelosNumeros;
  $('#btnFechar').onclick = fechaPlayer;
  $('#btnAnterior').onclick = () => vaiRegistro(vizinho(-1)); $('#btnSeguinte').onclick = () => vaiRegistro(vizinho(1));
  $('#player').addEventListener('mousedown', (e) => { if (e.target === $('#player')) fechaPlayer(); });
  $('#btnIni').onclick = marcaIni; $('#btnFim').onclick = marcaFim; $('#btnMais').onclick = maisTrecho;
  $('#btnInteiro').onclick = (e) => { if (!$('#btnInteiro').matches('.fica')) marcaInteiro(); else if (e.detail < 2) usa(true); };
  $('#btnLimpar').onclick = () => {   // volta ao começo: primeiro as marcas e a decisão da pessoa; depois, a sugestão da IA, que não volta (só com Desfazer)
    const r = rp(); if (!r) return;
    if (S.ini !== null) { S.ini = null; desenhaPlayer(); return; }
    if ((IA.sugestao(r) || IA.vazio(r)) && !r.viu) r.semIA = true;
    r.trechos = []; r.decisao = r.viu = null; mudou(r.i);
  };
  // o 2º clique de um clique duplo decidiria o vídeo seguinte sem a pessoa ver
  $('#btnUsar').onclick = (e) => { if (e.detail < 2) usa(); }; $('#btnDesc').onclick = (e) => { if (e.detail < 2) descarta(); };
}
function marcaInteiro() { const r = rp(); if (r) marcaTrecho(r, 0, r.dur); }

function ligaTeclado() {
  document.addEventListener('keydown', (e) => {
    const aberto = $('#player').classList.contains('on');
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z' && (aberto || confAberta() || S.etapa === 2) && !e.target.closest?.('input[type=text],input[type=number]')) { e.preventDefault(); desfaz(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey || !e.target.closest || e.target.closest('input[type=text],input[type=number],select')) return;
    const v = $('#vv'), k = e.key.toLowerCase();
    if (k === 'escape' && aberto) { if (document.fullscreenElement) return; if (!$('#viuM').hidden) mostraViu(false); else if ($('#ajudaM').hidden) fechaPlayer(); else mostraAjuda(false); return; }
    if (!aberto && confAberta()) { teclaNaConf(e, k); return; }
    if (!aberto) { teclaNaGrade(e, k); return; }
    if (k === ' ') {
      if (e.target.closest('button,input')?.matches(':focus-visible')) return;   // chegou nele com Tab: Espaço aciona o botão
      e.preventDefault(); tocaPara(); }
    else if (k === 'i') marcaIni();
    else if (k === 'o') marcaFim();
    else if (k === 'm') maisTrecho();
    else if (k === 'v') marcaInteiro();
    else if (k === 'r') trocaRepete();
    else if (k === '1' || k === '2' || k === '4') velocidade(+k);
    else if (k === '?') mostraAjuda($('#ajudaM').hidden);
    else if (e.repeat && 'acd'.includes(k)) return;   // tecla presa: um vídeo só
    else if (k === 'c' || k === 'a') usa(k === 'a');
    else if (k === 'd') descarta();
    else if (k === 'arrowleft') { e.preventDefault(); vaiPara(v.currentTime - (e.shiftKey ? 0.1 : 1)); }
    else if (k === 'arrowright') { e.preventDefault(); vaiPara(v.currentTime + (e.shiftKey ? 0.1 : 1)); }
    else if (k === 'arrowup') { e.preventDefault(); vaiRegistro(vizinho(-1)); }
    else if (k === 'arrowdown') { e.preventDefault(); vaiRegistro(vizinho(1)); }
  });
}

// ------------------------------------------------------------------ conferência dos descartados pela IA
// Cada vídeo aparece em 6 fotos, os duvidosos primeiro. O botão de baixo confirma vários de uma vez, mas só aqueles em que a pessoa teve todas as fotos
// na tela, já carregadas: nenhum vídeo é descartado sem ter sido mostrado.
// Pelo teclado: Espaço, ↓ ou Page Down vai ao próximo, ↑ ou Page Up volta e T marca "Tem animal", sempre no vídeo atual (o do número azul).
const CF = { ids: [], vistos: new Set(), olho: null, atual: -1 };
const confAberta = () => $('#conf').classList.contains('on');
function abreConf() {
  CF.de = document.activeElement === document.body ? null : document.activeElement; tiraAviso(); zeraConf(); travaFundo(true); $('#conf').classList.add('on');
  CF.olho = new IntersectionObserver((L) => {
    L.forEach((e) => {   // a foto quase inteira à vista (ou, em tela muito baixa, ocupando a lista toda)
      e.target.naTela = e.isIntersecting && (e.intersectionRatio >= 0.9 || e.intersectionRect.height >= 0.9 * e.rootBounds.height); viu(e.target);
    });
    peConf();
  }, { root: $('#confLista'), threshold: [0.25, 0.5, 0.75, 0.9, 1] });
  desenhaConf(); $('#confLista').scrollTop = 0; $('#conf .caixa').focus({ preventScroll: true }); poeAtual(CF.ids[0]);
}
function zeraConf() { CF.olho?.disconnect(); CF.olho = null; CF.ids = []; CF.atual = -1; CF.vistos.clear(); $('#confLista').innerHTML = ''; }
function fechaConf() { $('#conf').classList.remove('on'); zeraConf(); travaFundo(false); const de = CF.de?.isConnected ? CF.de : $('[data-ia=conferir]'); if (de) de.focus({ preventScroll: true }); else focaParou(); }
// O vídeo vale como visto quando todas as fotos dele já apareceram; se quase nenhuma saiu, não dá para conferir por aqui: só abrindo o vídeo.
function viu(f) {
  if (f.vista || !f.naTela || !f.chegou) return;
  f.vista = true; const F = $$('.foto-c', f.parentElement);
  if (F.every((x) => x.vista) && F.filter((x) => !x.classList.contains('sem')).length >= F.length / 2) CF.vistos.add(+f.parentElement.dataset.i);
}
// O vídeo atual. As fotos dos dois seguintes já vêm vindo: quem aperta Espaço não espera por elas.
function poeAtual(i, rola = '') {
  if (i === undefined || !$('#conf' + i)) return;
  $('.conf-v.atual')?.classList.remove('atual'); CF.atual = i; const c = $('#conf' + i), k = CF.ids.indexOf(i); c.classList.add('atual'); if (rola) c.scrollIntoView({ block: rola });
  CF.ids.slice(k, k + 3).forEach((j) => $$('img[loading=lazy]', $('#conf' + j)).forEach((x) => { x.loading = 'eager'; }));
}
function naVista(i) {   // quanto do vídeo está à vista na lista, de 0 a 1
  const a = $('#conf' + i)?.getBoundingClientRect(), b = $('#confLista').getBoundingClientRect(); if (!a) return 0;
  return Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)) / Math.min(a.height, b.height);
}
function ajustaAtual() {   // a pessoa rolou com o mouse, ou o vídeo saiu da lista: o atual passa a ser o que mais aparece
  if (!CF.ids.length || naVista(CF.atual) >= 0.5) return;
  poeAtual(CF.ids.map((i) => [i, naVista(i)]).reduce((x, y) => (y[1] > x[1] ? y : x))[0]);
}
function andaConf(passo) {
  ajustaAtual(); const i = CF.ids[CF.ids.indexOf(CF.atual) + passo]; if (i !== undefined || passo < 0) { poeAtual(i, 'start'); return; }
  const falta = CF.ids.find((x) => IA.vazio(S.regs[x]) && !CF.vistos.has(x));   // acabou a lista: volta ao primeiro que passou sem as fotos terem chegado
  if (falta !== undefined) poeAtual(falta, 'start'); else if (loteConf().length) toast(t('Todos vistos. Agora é só confirmar no botão de baixo.'), 'ok', 4000);
}
function teclaNaConf(e, k) {
  if (k === 'escape') { fechaConf(); return; }
  const passo = { ' ': 1, arrowdown: 1, pagedown: 1, arrowup: -1, pageup: -1 }[k]; if (!passo && k !== 't') return;
  if (k === ' ' && e.target.closest('button')?.matches(':focus-visible')) return;   // chegou nele com Tab: Espaço aciona o botão
  e.preventDefault(); if (e.repeat) return;   // tecla presa: um vídeo por toque
  if (passo) { andaConf(passo); return; }
  ajustaAtual(); const b = $(`#conf${CF.atual} [data-act=tembicho]`); if (b && !b.hidden) temBicho(CF.atual, b.getAttribute('aria-pressed') !== 'true');
}
function linhaConf(r, s) {
  return `<section class="conf-v" id="conf${r.i}" data-i="${r.i}"><div class="conf-t"><span class="num">${r.i + 1}</span><span class="conf-nome"><b data-sem-traducao>${esc(r.nome)}</b> · <span data-sem-traducao>${dataDe(r)} · ${Math.round(r.dur)} s</span></span>
      <span class="selo ia" data-e data-duvida="${s?.duvida ? 1 : ''}"></span><button class="btn peq" data-act="tembicho" aria-label="${t('Tem animal')} · ${esc(r.nome)}">${t('Tem animal')} <span class="kbd">T</span></button></div>
    <div class="tira" data-i="${r.i}">${instantes(r.dur, s, 6, r.ia.mov).map((f, k) => `<button class="foto-c${f.duvida ? ' duvida' : ''}" data-t="${f.t.toFixed(1)}" ${k ? 'tabindex="-1"' : ''}
      title="${t('Assistir a partir daqui')}" aria-label="${t('Assistir a partir daqui')} · ${fmtT(f.t)}"><img loading="lazy" src="media/foto/${r.i}-${Math.min(Math.floor(f.t), Math.floor(r.dur) - 1)}.jpg" alt=""><i>${
      f.duvida ? t('dúvida') + ' · ' : ''}${fmtT(f.t).slice(0, -2)}</i></button>`).join('')}</div></section>`;
}
function desenhaConf() {
  const L = $('#confLista'), novos = S.regs.filter((r) => IA.vazio(r) && !CF.ids.includes(r.i)).map((r) => [r, suspeita(r.ia)]).sort(([a, x], [b, y]) => (y ? y.f : 0) - (x ? x.f : 0) || a.i - b.i);
  $('#confNada')?.remove();
  if (CF.topo) novos.reverse();   // os que o Desfazer trouxe de volta aparecem em cima, na ordem de antes
  novos.forEach(([r, s]) => {   // a IA pode achar mais enquanto a pessoa confere: entram no fim, sem mexer no que está na tela
    CF.ids[CF.topo ? 'unshift' : 'push'](r.i); L.insertAdjacentHTML(CF.topo ? 'afterbegin' : 'beforeend', linhaConf(r, s)); 
    $$('.foto-c', L[CF.topo ? 'firstElementChild' : 'lastElementChild']).forEach((f) => {
      const x = $('img', f), chegou = () => { f.chegou = true; viu(f); peConf(); };
      x.onload = chegou; x.onerror = () => { f.classList.add('sem'); chegou(); }; CF.olho.observe(f);
    });
  });
  if (CF.topo && novos.length) { L.scrollTop = 0; poeAtual(CF.ids[0]); }
  CF.ids.forEach((i) => {
    const r = S.regs[i], c = $('#conf' + i), e = $('[data-e]', c), b = $('[data-act]', c), vazio = IA.vazio(r), volta = !vazio && !r.decisao;
    e.textContent = vazio ? (e.dataset.duvida ? t('A IA ficou em dúvida: olhe bem') : t('Descartado pela IA') + (IA.repetido(r) ? ' · ' + t('lugar repetido') : '')) : volta ? t('Volta para os sem decisão') : r.decisao === 'descartar' ? t('Descartado') : t('Aproveitado');
    e.classList.toggle('amb', vazio && !!e.dataset.duvida); e.classList.toggle('ok', volta || r.decisao === 'aproveitar');
    c.classList.toggle('fora', !vazio); b.hidden = !vazio && !(volta && r.semIA); b.setAttribute('aria-pressed', volta);
  });
  if (!CF.ids.length) L.innerHTML = `<p id="confNada">${IA.faltam() ? t('Tudo conferido até aqui. A IA ainda está olhando os outros vídeos.') : t('Tudo conferido.')}</p>`;
  peConf();
}
// As sugestões da IA que faltam conferir: a tela Registros só com elas, já na primeira. As dúvidas vêm por último, ou primeiro para quem pediu por elas.
function confereSugestoes(duvidas = false) {
  const L = S.regs.filter((x) => IA.sugestao(x)), r = L.find((x) => IA.duvida(x) === duvidas) || L[0]; if (S.etapa !== 2) vai(2); if (!r) return;
  S.filtro = { achou: 'iabicho', duvida: 'iaduvida' }[IA.estado(r)] || 'iagente'; S.fixo = -1; S.ficam.clear(); marcaParou(r.i); desenhaFiltros(); aplicaFiltro(); mostraParou(); abrePlayer(r.i);   // já no vídeo: é nele que se confere
}
const loteConf = () => CF.ids.filter((i) => CF.vistos.has(i) && IA.vazio(S.regs[i]));
function peConf() {
  const n = loteConf().length, total = CF.ids.filter((i) => IA.vazio(S.regs[i])).length, b = $('#btnConfirmaLote');
  $('#confVistos').textContent = total ? t('Vistos {n} de {t}', { n, t: total }) : ''; $('#btnProxConf').hidden = !CF.ids.length;
  b.disabled = !n; b.hidden = !total;
  b.textContent = !n ? t('Olhe as fotos para confirmar') : n === total ? tp(n, 'Está certo, descartar {n} vídeo', 'Está certo, descartar os {n} vídeos') : tp(n, 'Está certo, descartar {n} já visto', 'Está certo, descartar os {n} já vistos');
  $('#confFalta').textContent = total > n && n ? tp(total - n, 'Falta ver {n} vídeo: role a lista.', 'Faltam ver {n} vídeos: role a lista.') : '';
}
function confirmaLote() {
  const ids = loteConf(); if (!ids.length) return;
  ids.forEach((i) => { limpaCortes(i); S.regs[i].decisao = 'descartar'; });
  CF.ids.filter((i) => !IA.vazio(S.regs[i])).forEach((i) => { const c = $('#conf' + i); $$('.foto-c', c).forEach((f) => CF.olho.unobserve(f)); c.remove(); CF.vistos.delete(i); });   // saem da lista, e os próximos sobem
  CF.ids = CF.ids.filter((i) => IA.vazio(S.regs[i]));
  registra(ids); $('#conf .caixa').focus({ preventScroll: true }); ajustaAtual();
  toast(tp(ids.length, '{n} vídeo descartado. Ctrl Z desfaz.', '{n} vídeos descartados. Ctrl Z desfaz.'), 'ok', 5000);
}
function ligaConf() {
  $('#btnFecharConf').onclick = fechaConf; $('#btnConferirEx').onclick = $('#btnConferirFim').onclick = abreConf;
  $('#btnConfirmaLote').onclick = (e) => { if (e.detail < 2) confirmaLote(); };   // o 2º clique de um clique duplo pegaria os que acabaram de subir
  $('#conf').addEventListener('mousedown', (e) => { if (e.target === $('#conf')) fechaConf(); });
  $('#btnProxConf').onclick = () => andaConf(1);
  let espera = 0; $('#confLista').addEventListener('scroll', () => { espera ||= requestAnimationFrame(() => { espera = 0; ajustaAtual(); }); }, { passive: true });
  $('#confLista').addEventListener('click', (e) => {
    const f = e.target.closest('.foto-c'), b = e.target.closest('[data-act=tembicho]'), i = +(e.target.closest('.conf-v')?.dataset.i ?? -1); if (i >= 0) poeAtual(i);
    if (f) abrePlayer(i, Math.max(0, +f.dataset.t - 1)); else if (b) temBicho(i, b.getAttribute('aria-pressed') !== 'true');
  });
}

// ------------------------------------------------------------------ 3 · exportar
const nomesPastas = () => ({ desc: t('1 Descartados (para excluir)'), c: t('2 Cortes'), cr: t('3 Cortes com áudio reforçado'), ia: t('6 Descartados pela IA (falta conferir)'), s: t('4 Sequência única'), sr: t('5 Sequência única com áudio reforçado'),
  p: t('7 Pessoas'), pr: t('7 Pessoas com áudio reforçado'), v: t('8 Veículos'), vr: t('8 Veículos com áudio reforçado') });
// Padrão de cada pasta aberta (pedido do usuário, 26/12/2026): cortes e descartados marcados; as duas sequências únicas e os separados, desmarcados. Só uma exportação que
// parou no meio com um deles volta com ele marcado, para continuar do mesmo jeito.
const opcoesPadrao = () => marcaOpcoes(S.interrompida || {});
function marcaOpcoes(x) { $('#opCortes').checked = x.cortes !== false; $('#opDesc').checked = x.descartados !== false; $('#opJuntar').checked = !!x.juntar; $('#opTransicao').checked = !!x.transicao; $('#opSeparar').checked = !!x.separar; IA.separar($('#opSeparar').checked); }
const opcoes = () => ({ cortes: $('#opCortes').checked, juntar: $('#opJuntar').checked, transicao: $('#opTransicao').checked, descartados: $('#opDesc').checked, separar: querSeparar() });
const querSequencia = () => $('#opJuntar').checked || $('#opTransicao').checked;   // a comum ou a com transição: as duas usam os mesmos vídeos

const ICONE_PASTA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4.6l2 2.5h8.4A1.5 1.5 0 0 1 21 9v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18z"/></svg>';
// As pastas que saem com as opções marcadas e quantos vídeos vão em cada uma. O áudio só é escolhido no botão, por isso os dois nomes possíveis.
function desenhaPastas() {
  const n = nomesPastas(), o = opcoes(), conta = (f) => S.regs.filter(f).length, L = [];
  const desc = o.descartados ? conta((r) => r.decisao === 'descartar') : 0;
  const cortes = o.cortes ? conta((r) => !foraDosCortes(r) && !separado(r)) : 0, ia = o.descartados ? conta(IA.vazio) : 0;
  const seq = S.regs.some((r) => !foraDosCortes(r) && !separado(r) && r.sequencia !== false) ? o.juntar + o.transicao : 0;
  if (desc) L.push([[n.desc], desc]);
  if (cortes) L.push([[n.c, n.cr], cortes]);
  if (seq) L.push([[n.s, n.sr], seq]);
  if (ia) L.push([[n.ia], ia]);
  const gente = conta((r) => separado(r) === 'pessoa'), carro = conta((r) => separado(r) === 'veiculo');
  if (gente) L.push([[n.p, n.pr], gente]);
  if (carro) L.push([[n.v, n.vr], carro]);
  $('#listaPastas').innerHTML = L.map(([nomes, q]) => `<li>${ICONE_PASTA}<span>${nomes.map((x) => `<b>${esc(x)}</b>`).join(` ${esc(t('ou'))} `)}</span><i>${esc(tp(q, '{n} vídeo', '{n} vídeos'))}</i></li>`).join('')
    || `<li class="mut">${esc(t('Nenhuma pasta, com estas opções.'))}</li>`;
}

// Esta exportação faria algum arquivo? (a mesma conta do servidor)
const geraAlgo = () => { const o = opcoes(); return S.regs.some((r) => (foraDosCortes(r) ? o.descartados : o.cortes || separado(r) || (querSequencia() && r.sequencia !== false))); };
async function mudaSaida() {
  const b = $('#btnSaida'); b.disabled = true;
  try {
    const j = await api('/api/saida', { pasta: S.pasta, escolher: true });
    if (j.ok) {
      S.base = j.base; S.exportacoes = j.exportacoes || []; S.interrompida = j.interrompida || null;
      guardaLocal(chaveSaida(), { base: j.base, de: assinaturaPasta(S.regs) });
      const m = S.regs.filter(marcado); if (m.length) guarda(m);   // as marcas vão junto para a pasta nova
      await gravaJa(); await IA.reenvia();
      $('#avisoSalvar').hidden = true; desenhaPastaInfo(); if (S.etapa === 3) desenhaExportar();
      toast(t('Agora tudo é salvo em: {p}', { p: j.base }), 'ok', 6000);
    }
  } catch (e) { toast(e.message, 'err', 8000); }
  b.disabled = S.exportando;
}

function desenhaExportar() {
  $('#opSeparar').disabled = !IA.paraSeparar().pode;   // antes das contas: apagada, ela não vale
  const c = contagens(), aprov = S.regs.filter((r) => r.decisao === 'aproveitar');
  const trechos = aprov.reduce((s, r) => s + Math.max(1, r.trechos.length), 0), dur = aprov.reduce((s, r) => s + durTrechos(r), 0);
  $('#exNumeros').innerHTML = [[c.aproveitar, tp(c.aproveitar, 'aproveitado', 'aproveitados')], [trechos, tp(trechos, 'trecho a cortar', 'trechos a cortar')], [fmtDur(dur), t('duração dos cortes')], [c.descartar, tp(c.descartar, 'descartado', 'descartados')], [c.pendente, t('sem decisão'), c.pendente > 0]]
    .map(([n, rot, falta]) => `<div class="numero${falta ? ' falta' : ''}"><b data-sem-traducao>${n}</b><span>${rot}</span></div>`).join('');
  const avisos = [], ult = (S.exportacoes || []).at(-1);
  const parou = !S.exportando && !!textoInterrompida(), noProg = !$('#prog').hidden;   // um botão só: junto do andamento, se ele está na tela
  $('#exParou').hidden = !parou || noProg; $('#exParou').innerHTML = parou && !noProg ? avisoParou('btnContinuaEx') : ''; if (parou && !noProg) $('#btnContinuaEx').onclick = continua;
  $('#btnContinuar').hidden = !parou || !noProg;
  if (ult && !S.exportando) avisos.push('✓ ' + t('Esta pasta já foi exportada') + ': ' + textoExportacao(ult));
  const pend = S.regs.filter((r) => semDecisao(r) && !separado(r)), nPend = pend.length, pSeq = querSequencia() ? pend.filter((r) => r.sequencia !== false).length : 0, nSep = S.regs.filter(separado).length;
  if (pSeq && pSeq === nPend && opcoes().cortes) avisos.push(tp(pSeq, '{n} registro sem decisão vai inteiro para os cortes e para a sequência única (com o áudio reforçado, se você escolher reforçar).', '{n} registros sem decisão vão inteiros para os cortes e para a sequência única (com o áudio reforçado, se você escolher reforçar).'));
  else if (nPend && opcoes().cortes) avisos.push(tp(nPend, '{n} registro sem decisão vai inteiro para a pasta de cortes (com o áudio reforçado, se você escolher reforçar).', '{n} registros sem decisão vão inteiros para a pasta de cortes (com o áudio reforçado, se você escolher reforçar).'));
  if (pSeq && !(pSeq === nPend && opcoes().cortes)) avisos.push(tp(pSeq, '{n} registro sem decisão entra na sequência única, porque a caixa dele está marcada.', '{n} registros sem decisão entram na sequência única, porque a caixa deles está marcada.'));
  if (c.fora && !opcoes().cortes) avisos.push(tp(c.fora, '{n} registro fora da sequência única não será exportado, porque os cortes individuais estão desligados.', '{n} registros fora da sequência única não serão exportados, porque os cortes individuais estão desligados.'));
  else if (c.fora && querSequencia()) avisos.push(tp(c.fora, '{n} registro fica fora da sequência única (vai só para os cortes).', '{n} registros ficam fora da sequência única (vão só para os cortes).'));
  if (nSep) avisos.push(tp(nSep, '{n} vídeo com pessoa ou veículo, sem animal, vai para a pasta separada e fica fora dos cortes e da sequência única.', '{n} vídeos com pessoa ou veículo, sem animal, vão para as pastas separadas e ficam fora dos cortes e da sequência única.'));
  desenhaSeparar(nSep, avisos);
  const soDesc = !c.aproveitar && c.descartar > 0 && !nSep, naFila = IA.faltam();
  if (querSequencia() && !c.fora) avisos.push(t('Para tirar um vídeo da sequência única, desmarque a caixa no quadro dele, em Registros.'));
  $('#exSugestoes').hidden = !c.ia || S.exportando;
  $('#exSugestoesTexto').innerHTML = `<b>${tp(c.ia, 'Falta conferir {n} sugestão da IA', 'Falta conferir {n} sugestões da IA')}</b><p class="mut small">${tp(c.ia, 'Sem a sua confirmação, ela não vale: o vídeo vai inteiro, como os outros sem decisão.', 'Sem a sua confirmação, elas não valem: os vídeos vão inteiros, como os outros sem decisão.')}</p>`;
  if (naFila) avisos.unshift('⚠ ' + tp(naFila, 'A IA ainda não olhou {n} vídeo sem decisão.', 'A IA ainda não olhou {n} vídeos sem decisão.'));
  if (soDesc && opcoes().descartados && !(nPend && (opcoes().cortes || pSeq))) avisos.push(t('Nenhum registro aproveitado: só os descartados serão copiados.'));
  $('#exAviso').innerHTML = avisos.map((a) => `<div>${esc(a)}</div>`).join('');
  desenhaPastas(); mostraFalta();
  $('#exVazios').hidden = !c.vazio || S.exportando;   // dá para exportar sem conferir: eles vão para uma pasta só deles, nunca para a dos que podem ser excluídos
  $('#exVaziosTexto').innerHTML = `<b>${tp(c.vazio, 'Falta conferir {n} vídeo descartado pela IA', 'Falta conferir {n} vídeos descartados pela IA')}</b><p class="mut small">${opcoes().descartados
    ? tp(c.vazio, 'Se exportar assim, ele fica fora dos cortes e vai para uma pasta separada, para você conferir depois.', 'Se exportar assim, eles ficam fora dos cortes e vão para uma pasta separada, para você conferir depois.')
    : tp(c.vazio, 'Se exportar assim, ele não sai em nenhuma pasta. O original continua no lugar.', 'Se exportar assim, eles não saem em nenhuma pasta. Os originais continuam no lugar.')}</p>`;
  $('#saidaOnde').textContent = `${(S.base || S.pasta).replace(/[\\/]+$/, '')}\\${t('Registros')}`;
  $('#btnSaida').disabled = S.exportando;
  const nada = !geraAlgo();
  [['#btnReforcar', 'reforcar'], ['#btnManter', 'manter']].forEach(([id, modo]) => {   // iguais até a pessoa escolher; o escolhido fica destacado, também depois de pronto
    const b = $(id); b.disabled = S.exportando || nada; b.classList.toggle('on', S.modo === modo); b.setAttribute('aria-pressed', S.modo === modo);
  });
  $('#exMotivo').hidden = S.exportando || !nada;
}

// A caixa "Pessoas e veículos separados": quem diz o que aparece em cada vídeo é a IA. Sem ela, a caixa fica apagada e diz por quê; vídeo que ela não olhou fica nos cortes.
function desenhaSeparar(nSep, avisos) {
  const x = IA.paraSeparar(), quer = querSeparar(), n = quer && !S.exportando ? x.faltam : 0;
  $('#opSepararTexto').textContent = x.pode ? t('pastas próprias para os vídeos sem animal') : t('precisa da detecção automática (IA), que não está instalada');
  if (quer && !nSep && !n) avisos.push(t('Nenhum vídeo só com pessoa ou veículo: não há o que separar.'));
  $('#exSeparar').hidden = !n; $('#btnOlhar').hidden = !x.comeca; if (!n) return;
  $('#exSepararTexto').innerHTML = `<b>${x.olhando ? tp(n, 'A IA está olhando: falta {n} vídeo', 'A IA está olhando: faltam {n} vídeos') : tp(n, 'A IA ainda não olhou {n} vídeo', 'A IA ainda não olhou {n} vídeos')}</b><p class="mut small">${t('Vídeo que ela não olhou fica nos cortes, mesmo com uma pessoa ou um veículo.')}</p>`;
}

let ronda = 0;   // só a última espera vale: a anterior para sozinha
function mostraProg() {
  $('#prog').hidden = false; $('#progErro').hidden = $('#progFim').hidden = $('#progFeita').hidden = $('#economia').hidden = $('#faltaFim').hidden = true; $('#btnAbrirSaida').hidden = $('#btnRelatorio').hidden = $('#btnOutraPasta').hidden = $('#conheca').hidden = true; $('#btnCancelar').hidden = false;
  poePct(0); $('#progTexto').textContent = t('Preparando');
}
const poePct = (n) => { $('#progBarra').style.width = `${n}%`; $('#progBarra').parentElement.setAttribute('aria-valuenow', n); };
const vaiAoProg = () => $('#prog').scrollIntoView({ block: 'center', behavior: 'smooth' });   // em tela baixa ele ficava escondido embaixo do rodapé
// Embaixo da barra, quando acaba: como o áudio saiu e se a pasta dos vídeos ganhou o aviso de pasta feita.
function mostraFim(j) {
  const x = j.nova || {}, f = $('#progFeita');
  $('#progFim').textContent = '✓ ' + (!x.cortes && !x.sequencia_unica && !x.transicao && !x.separados ? t('Finalizado: só os descartados foram copiados') : j.modo === 'reforcar' ? t('Finalizado com o áudio reforçado') : t('Finalizado com o áudio original, sem reforço'));
  f.textContent = j.feita ? t('A pasta dos vídeos ganhou o arquivo "{n}", para você saber que ela já foi feita.', { n: j.feita }) : t('Não deu para deixar o aviso de pasta feita junto dos vídeos: a pasta não aceita gravação.');
  $('#progFim').hidden = f.hidden = false; S.soOriginal = j.tamanhos && (j.tamanhos.cortes[0] || j.tamanhos.sequencia[0] || j.tamanhos.separados[0]) ? j.tamanhos.so_original[0] : 0;
  mostraFalta(); mostraEconomia(j.tamanhos, j.resumo); $('#btnRelatorio').hidden = !j.relatorio;
}
// Logo abaixo do "Finalizado", antes da economia: o que a pessoa precisa saber antes de apagar os originais. Some quando ela termina de conferir.
function mostraFalta() {
  const n = S.regs.filter(IA.vazio).length, q = S.soOriginal || 0, linha = (x) => `<b>⚠ ${x}</b>`; $('#faltaFim').hidden = S.exportando || $('#progFim').hidden || !(n || q);
  $('#faltaFimTexto').innerHTML = (n ? linha(tp(n, 'Falta conferir {n} vídeo descartado pela IA antes de apagar.', 'Falta conferir {n} vídeos descartados pela IA antes de apagar.')) : '')
    + (q ? linha(tp(q, '{n} vídeo ficou fora desta exportação e não tem corte pronto: guarde o original dele.', '{n} vídeos ficaram fora desta exportação e não têm corte pronto: guarde os originais deles.')) : '');
  $('#btnConferirFim').hidden = !n;
}
// O resumo do fim, em três faixas (desenho 4, escolhido pelo usuário): o espaço, os acertos da IA e de onde veio cada corte. As mesmas contas vão para o
// começo do relatorio.txt (resumo_em_texto, no servidor). As da IA só contam o que a pessoa conferiu; sem a IA, ficam o espaço e os cortes.
function faixaIA({ ia, fora }) {
  const L = [['animal', t('Com animal')], ['pessoa', t('Com pessoa')], ['veiculo', t('Com veículo')], ['nada', t('Sem animal')]].map(([k, nome]) => [k, nome, ...ia[k]]).filter(([, , n]) => n);
  const n = L.reduce((s, x) => s + x[2], 0), certos = L.reduce((s, x) => s + x[3], 0); if (!n) return '';
  const f = [fora.seu && tp(fora.seu, '{n} com animal que você descartou', '{n} com animal que você descartou'), fora.falta && tp(fora.falta, '{n} sem a sua conferência', '{n} sem a sua conferência'),
    fora.sem && tp(fora.sem, '{n} sem a análise da IA', '{n} sem a análise da IA')].filter(Boolean);
  return `<div class="eco-n ia"><b>${porcento(Math.floor(100 * certos / n))}</b><span>${t('de acerto da IA')}</span><small>${tp(n, '{c} de {n} vídeo', '{c} de {n} vídeos', { c: certos })}</small></div>
    <div class="eco-d"><dl class="eco-l">${L.map(([k, nome, x, c]) => `<div class="eco-r eco-a-${k}"><dt>${nome}</dt><dd class="eco-b partes" aria-hidden="true">${c ? `<i class="certo" style="flex:${c}"></i>` : ''}${x > c ? `<i class="errado" style="flex:${x - c}"></i>` : ''}</dd>
      <dd class="eco-t">${tp(x, '<b>{c} de {n}</b> certo', '<b>{c} de {n}</b> certos', { c })}</dd></div>`).join('')}</dl>${f.length ? `<p class="eco-fora">${t('Fora desta conta: {l}.', { l: f.join(', ') })}</p>` : ''}</div>`;
}
function faixaCortes({ cortes: c, sequencia }) {
  const n = c.ia + c.ajuste + c.mao + c.inteiros; if (!n) return '';
  const L = [['ia', c.ia, tp(c.ia, '{n} com o trecho da IA sem mexer', '{n} com o trecho da IA sem mexer')], ['ajuste', c.ajuste, tp(c.ajuste, '{n} ajustado por você', '{n} ajustados por você')],
    ['mao', c.mao, tp(c.mao, '{n} feito à mão', '{n} feitos à mão')], ['inteiros', c.inteiros, tp(c.inteiros, '{n} inteiro, sem decisão', '{n} inteiros, sem decisão')]].filter(([, x]) => x);
  return `<div class="eco-n tot"><b>${n}</b><span>${sequencia ? tp(n, 'vídeo na sequência única', 'vídeos na sequência única') : tp(n, 'corte pronto', 'cortes prontos')}</span></div>
    <div class="eco-d"><div class="eco-b partes alta" aria-hidden="true">${L.map(([k, x]) => `<i class="${k}" style="flex:${x}"></i>`).join('')}</div>
      <ul class="eco-leg">${L.map(([k, , texto]) => `<li><i class="${k}"></i>${texto}</li>`).join('')}</ul></div>`;
}
// Quanto espaço a pessoa economiza: a pasta original ao lado do que ficou nos cortes e do que foi descartado, em barras na mesma escala.
function mostraEconomia(x, y) {
  const el = $('#economia'); el.hidden = !x || !x.original || !x.original[1]; if (el.hidden) return;
  const total = x.original[1], menos = total - x.fica, pct = Math.floor(100 * menos / total), soSeq = !x.cortes[0] && x.sequencia[0], maior = Math.max(total, x.cortes[1], x.sequencia[1], x.anteriores[1], x.separados[1]), sep = x.separados[0];
  const linhas = [['original', t('Pasta original'), x.original], ['cortes', t('Cortes'), x.cortes], ['seq', t('Sequência única'), x.sequencia], ['sep', t('Pessoas e veículos'), x.separados], ['antes', t('Cortes anteriores'), x.anteriores], ['desc', t('Descartados'), x.descartados],
    ['ia', t('Descartados pela IA'), x.ia], ['resto', t('Sem corte pronto'), x.so_original]].filter(([, , [n]]) => n);
  const [frase, detalhe] = pct > 0 ? [t('menos espaço'), t('{t} de economia', { t: fmtMB(menos) })]
    : [t('sem economia'), menos < -total / 100 ? t('os cortes ocupam {t} a mais que a pasta original', { t: fmtMB(-menos) }) : t('os cortes ocupam o mesmo que a pasta original')];
  const titulo = `<b>${porcento(Math.max(0, pct))}</b><span>${frase}</span><small>${detalhe}</small>`;
  const nota = pct <= 0 ? t('Nada foi apagado: os originais continuam no lugar.') : !x.cortes[0] && !soSeq && !sep ? t('Essa é a economia se você apagar os descartados da pasta original. Por enquanto nada foi apagado: os originais continuam no lugar.')
    : x.so_original[0] ? t('A economia já conta com guardar os originais sem corte pronto. Por enquanto nada foi apagado: os originais continuam no lugar.')
    : soSeq && sep ? t('Essa é a economia se você guardar a sequência única e os outros cortes prontos e apagar o resto. Por enquanto nada foi apagado: os originais continuam no lugar.')
    : sep ? t('Essa é a economia se você guardar os cortes, com os de pessoas e veículos, e apagar o resto. Por enquanto nada foi apagado: os originais continuam no lugar.')
    : soSeq && x.anteriores[0] ? t('Essa é a economia se você guardar a sequência única e os cortes anteriores e apagar o resto. Por enquanto nada foi apagado: os originais continuam no lugar.')
    : soSeq ? t('Essa é a economia se você guardar só a sequência única e apagar o resto. Por enquanto nada foi apagado: os originais continuam no lugar.')
      : t('Essa é a economia se você guardar só os cortes e apagar o resto. Por enquanto nada foi apagado: os originais continuam no lugar.');
  el.innerHTML = `<div class="eco-n${pct > 0 ? '' : ' zero'}">${titulo}</div>
    <dl class="eco-l">${linhas.map(([k, nome, [n, b]]) => `<div class="eco-r eco-${k}"><dt>${nome}<small>${tp(n, '{n} vídeo', '{n} vídeos')}</small></dt><dd class="eco-b" aria-hidden="true"><i style="width:${Math.max(1, 100 * b / maior).toFixed(1)}%"></i></dd><dd class="eco-t">${fmtMB(b)}</dd></div>`).join('')}</dl>
    ${[y && faixaIA(y), y && faixaCortes(y)].filter(Boolean).map((f) => `<hr>${f}`).join('')}<p class="eco-nota">${nota}</p>`;
}
async function exporta(modo) {
  S.modo = modo; mostraProg();
  S.exportando = true; IA.trava(true); desenhaEtapas(); desenhaRodape(); desenhaExportar(); vaiAoProg();
  try {
    await api('/api/exportar', { modo, pasta: S.pasta, opcoes: opcoes(), registros: S.regs.map((r) => ({ i: r.i, decisao: IA.vazio(r) ? 'ia' : r.decisao, trechos: r.trechos, sequencia: r.sequencia !== false, ...(separado(r) ? { separa: separado(r) } : {}), ...IA.conta(r) })) });
  } catch (e) { $('#progErro').textContent = e.message; $('#progErro').hidden = false; $('#progTexto').textContent = t('Não exportado'); $('#btnCancelar').hidden = true;
    S.exportando = false; S.modo = ''; IA.trava(false); desenhaEtapas(); desenhaRodape(); desenhaExportar(); vaiAoProg(); return; }
  acompanha();
}
async function acompanha() {
  const esta = ++ronda;
  for (;;) {
    await new Promise((f) => { setTimeout(f, 700); });
    const j = await api('/api/andamento').catch(() => null); if (esta !== ronda) return;
    if (!j) continue;
    if (j.status === 'parado') return void voltou();   // o programa foi fechado no meio e já está aberto de novo
    poePct(j.pct || 0);
    $('#progTexto').textContent = `${j.fase || ''}${j.total ? `  (${j.feito}/${j.total})` : ''}`;
    if (j.status !== 'rodando') {
      S.exportando = false; IA.trava(false);
      S.interrompida = j.status === 'pronto' || !j.prontos ? null : { modo: j.modo, prontos: j.prontos, ...j.opcoes };
      if (j.exportacoes) { S.exportacoes = j.exportacoes; lembraPasta(); }
      desenhaPastaInfo(); $('#btnCancelar').hidden = true; desenhaEtapas(); desenhaRodape(); desenhaExportar();
      if (j.status === 'pronto') { mostraFim(j); $('#progTexto').textContent = tp(j.n_gerados, 'Pronto: {n} arquivo gerado na pasta Registros.', 'Pronto: {n} arquivos gerados na pasta Registros.'); $('#btnAbrirSaida').hidden = $('#btnOutraPasta').hidden = $('#conheca').hidden = false; toast(t('Exportação pronta'), 'ok');
        if ((j.avisos || []).length) { $('#progErro').innerHTML = esc(t('Atenção: {n} aviso(s) sobre arquivos que não saíram como pedido (veja o relatório):', { n: j.avisos.length })) + `<ul data-sem-traducao>${j.avisos.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>`; $('#progErro').hidden = false; } }
      else {   // parou antes do fim: o que já ficou pronto continua lá
        const ficou = j.prontos ? ' ' + tp(j.prontos, '{n} arquivo já ficou pronto.', '{n} arquivos já ficaram prontos.') : '';
        if (j.status === 'erro') { $('#progErro').textContent = j.erro + ficou; $('#progErro').hidden = false; } else $('#progTexto').textContent = t('Cancelado.') + ficou;
        $('#btnAbrirSaida').hidden = !j.prontos;
      }
      if (S.etapa === 3) $('#prog').scrollIntoView({ block: 'nearest', behavior: 'smooth' });   // o quadro cresceu: mostra até o botão de abrir a pasta
      return;
    }
  }
}
// O programa foi fechado e aberto de novo com esta página aberta: ele não sabe mais qual era a pasta (nada carregaria), então a página abre de novo a dela.
async function voltou() {
  if (S.abrindo || !S.regs.length) return;
  const n = S.etapa, exportava = S.exportando; ronda++; S.exportando = false; IA.trava(false);
  if ($('#player').classList.contains('on')) fechaPlayer();
  if (confAberta()) fechaConf();
  await abrePasta(S.pasta); if (!S.regs.length) return;
  vai(n); $('#avisoFechado').hidden = true;
  if (!exportava) return;
  $('#prog').hidden = false; $('#btnCancelar').hidden = true; $('#btnAbrirSaida').hidden = !S.interrompida?.prontos;
  $('#progTexto').textContent = t('O programa foi fechado antes de a exportação terminar.')
    + ' ' + (S.interrompida?.prontos ? tp(S.interrompida.prontos, '{n} arquivo já ficou pronto.', '{n} arquivos já ficaram prontos.') : t('Exporte de novo.')); desenhaExportar();
}

// Página recarregada (ou idioma trocado) no meio de uma exportação: reabre a pasta dela e volta a mostrar o andamento e o Cancelar.
async function retomaExportacao() {
  const j = await api('/api/andamento').catch(() => null);
  if (!j || j.status !== 'rodando' || !j.pasta) return false;
  $('#dir').value = j.pasta;
  await abrePasta(j.pasta);
  if (!S.regs.length) return false;
  S.exportando = true; S.modo = j.modo; IA.trava(true); mostraProg(); vai(3); vaiAoProg(); acompanha();
  return true;
}

// ------------------------------------------------------------------ versão nova (só no programa instalado separado)
// Versão nova: pergunta ao abrir e, com a página aberta, a cada 6 h (sem internet, de novo em 30 min). "Agora não" fecha o quadro, mas o
// botão "Atualizar" continua no topo; o quadro volta ao abrir o programa de novo ou quando sair outra versão.
const V = { proxima: 0, dispensada: '', atualizando: false };
async function verificaVersao() {
  if (V.atualizando) return;
  V.proxima = Date.now() + 6 * 3600e3;
  const j = await api('/api/versao').catch(() => ({ falhou: true }));
  if (j.marca) $('.marca small').textContent = j.marca;   // programa local: a versão no lugar do nome do Editor
  if (j.falhou) V.proxima = Date.now() + 30 * 60e3;
  if (!j.nova || V.atualizando) return;
  $('#btnVersao').hidden = false; $('#btnVersao').onclick = () => { mostraVersao(j); window.scrollTo(0, 0); };
  if (j.versao !== V.dispensada) mostraVersao(j);
}
function vigiaVersao() {
  const v = () => { if (Date.now() >= V.proxima) verificaVersao(); };
  setInterval(v, 10 * 60e3); document.addEventListener('visibilitychange', () => { if (!document.hidden) v(); });   // também ao voltar para a aba
  verificaVersao();
}
function mostraAtualizando() {
  V.atualizando = true; $('#btnVersao').hidden = true;
  const el = $('#avisoVersao'); el.hidden = false; window.scrollTo(0, 0);
  el.innerHTML = `<div><b>${t('Atualizando…')}</b><p>${t('Uma janela do instalador vai abrir e o programa reabre sozinho no fim. Pode fechar esta página.')}</p></div>`;
}
function mostraVersao(j) {
  const el = $('#avisoVersao'), N = j.novidades || {}, nov = N[idioma()] || N.en || N.pt || '';
  el.innerHTML = `<div><b>${esc(t('Nova versão {v} disponível', { v: j.versao }))}</b><p data-sem-traducao>${esc(nov)}</p></div>
    <div class="linha"><button class="btn prim" id="btnAtualiza">${t('Atualizar agora')}</button><button class="btn" id="btnNaoAtualiza">${t('Agora não')}</button></div>`;
  el.hidden = false;
  $('#btnNaoAtualiza').onclick = () => { el.hidden = true; V.dispensada = j.versao; };
  $('#btnAtualiza').onclick = async () => {
    V.atualizando = true; $('#btnAtualiza').disabled = true; $('#btnNaoAtualiza').disabled = true;
    try {
      await api('/api/atualizar', {}); mostraAtualizando();
    } catch (e) { V.atualizando = false; toast(e.message, 'err', 8000); $('#btnAtualiza').disabled = false; $('#btnNaoAtualiza').disabled = false; }
  };
}

// ------------------------------------------------------------------ início
async function inicia() {
  const q = new URLSearchParams(location.search).get('idioma');
  if (q && IDIOMAS[q]) { try { localStorage.setItem('idioma', q); } catch { /* sem storage */ } location.replace(location.pathname); return; }
  await carregaIdioma();
  const bt = $('#btnTema'), dica = () => {   // o ícone mostra o tema para onde o clique leva: lua = escuro, sol = claro
    const x = document.documentElement.dataset.tema === 'escuro' ? t('Mudar para o tema claro') : t('Mudar para o tema escuro');
    bt.title = x; bt.setAttribute('aria-label', x);
  };
  bt.onclick = () => { window.trocaTema(); dica(); }; dica();
  const sel = $('#idioma');
  sel.innerHTML = Object.entries(IDIOMAS).map(([k, v]) => `<option value="${k}" ${k === idioma() ? 'selected' : ''}>${v}</option>`).join('');
  sel.onchange = () => trocaIdioma(sel.value, S.pasta);
  traduzPagina();
  $('#btnProcurar').onclick = async () => {
    try { const j = await api('/api/escolher-pasta', {}); if (j.dir) { $('#dir').value = j.dir; abrePasta(j.dir); } }
    catch (e) { $('#erroPasta').textContent = e.message; $('#erroPasta').hidden = false; }
  };
  $('#btnAbrir').onclick = () => abrePasta($('#dir').value);
  $('#dir').oninput = () => { $('#erroPasta').hidden = true; destacaPasta(); };
  $('#dir').onkeydown = (e) => { if (e.key === 'Enter') abrePasta($('#dir').value); };
  $('#btnVoltar').onclick = () => vai(S.etapa - 1);
  $('#btnProx').onclick = () => vai(S.etapa + 1);
  ['#opCortes', '#opJuntar', '#opTransicao', '#opDesc'].forEach((s) => { $(s).onchange = desenhaExportar; });
  $('#opSeparar').onchange = () => { IA.separar($('#opSeparar').checked); S.regs.forEach((r) => atualiza(r.i)); desenhaExportar(); };
  $('#btnConferirSug').onclick = () => confereSugestoes(); $('#btnOlhar').onclick = () => { IA.procura(); desenhaExportar(); };
  $('#maisPastas').ontoggle = () => { if (!$('#maisPastas').hidden) guardaLocal('triagem:subpastasAberta', $('#maisPastas').open); };
  $('#recentes').ontoggle = () => { if (!$('#recentes').hidden && !S.regs.length) guardaLocal('triagem:recentesAberta', $('#recentes').open); };
  document.addEventListener('click', (e) => { const a = $('.atalhos-reg'); if (a.open && !a.contains(e.target)) a.open = false; });
  $('#btnReforcar').onclick = () => exporta('reforcar'); $('#btnManter').onclick = () => exporta('manter');
  $('#btnContinuar').onclick = continua;
  $('#btnCancelar').onclick = () => api('/api/cancelar', {});
  $('#btnAbrirSaida').onclick = () => api('/api/abrir-saida', {});
  $('#btnRelatorio').onclick = () => api('/api/abrir-relatorio', {}).catch((e) => toast(e.message, 'err'));
  $('#btnOutraPasta').onclick = () => { vai(1); $('#btnProcurar').focus(); };
  $('#btnSaida').onclick = mudaSaida; $('#btnSalvarOutra').onclick = mudaSaida;
  $$('.desfazer').forEach((b) => { b.onclick = desfaz; b.disabled = true; });
  const reabre = async () => { const n = S.etapa; await abrePasta(S.pasta); if (S.regs.length) vai(n); };
  // o vídeo aberto, ou o quadro com o mouse ou o foco em cima
  const mexendo = (i) => (i === S.p && $('#player').classList.contains('on')) || !!$(`#reg${i}`)?.matches(':hover, :focus-within');
  IA.inicia({ S, api, mexendo, toast, fmtDur, fmtMB, avisaAbas, reabre, foto: trocaFoto, atualiza: (i, tudo) => { if (tudo) { const c = $(`#reg${i} .cortes`); if (c) c.innerHTML = ''; } atualiza(i); if (i === S.p && $('#player').classList.contains('on')) desenhaPlayer(); },
    redesenha: (daIa) => { desenhaFiltros(); aplicaFiltro(daIa === true); desenhaRodape(); if (S.etapa === 3) desenhaExportar(); if (confAberta()) desenhaConf(); }, confere: abreConf, confereSug: confereSugestoes, instala: async () => { await api('/api/atualizar', { ia: true }); mostraAtualizando(); } });
  ligaRegistros(); ligaPlayer(); ligaConf(); ligaTeclado();
  window.addEventListener('resize', () => { if ($('#toasts .toast')) lugarDosAvisos(); });
  window.addEventListener('pagehide', () => { gravaJa(true); });   // fechou ou recarregou logo depois de marcar: não perde a última marca
  $('#btnReabre').onclick = reabre;
  let falhas = 0;   // avisa o servidor que a página continua aberta; se o terminal foi fechado, a página diz (2 falhas seguidas)
  setInterval(() => { api('/api/leitura').then((l) => { falhas = 0; $('#avisoFechado').hidden = true; if (l.id === '') voltou(); })
    .catch((e) => { if (e instanceof TypeError && !V.atualizando && ++falhas >= 2) $('#avisoFechado').hidden = false; }); }, 5000);
  vai(1);
  vigiaVersao();
  desenhaRecentes();
  await diagnostico();
  const re = sessionStorage.getItem('reabrir') || '';
  sessionStorage.removeItem('reabrir');
  const ult = re || (() => { try { return localStorage.getItem('ultimaPasta') || ''; } catch { return ''; } })();
  if (ult) $('#dir').value = ult;
  destacaPasta();
  if (await retomaExportacao()) return;
  if (re) abrePasta(re);
}
inicia();
