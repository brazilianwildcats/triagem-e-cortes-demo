// Trailcut: mesma estrutura de telas do Editor Trail Cam (etapas no topo, cartões de Registros, player em janela, rodapé).
import { IDIOMAS, idioma, locale, carregaIdioma, t, tp, traduzPagina, trocaIdioma } from './i18n.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const S = { pasta: '', regs: [], etapa: 1, filtro: 'todos', p: -1, ini: null, ignorados: {}, ferr: null, exportando: false, id: '', abrindo: false, parou: -1, fixo: -1,
  base: '', interrompida: null, desfazer: [], foto: [] };

async function api(url, corpo) {
  const r = await fetch(url, corpo === undefined ? { headers: { 'X-Idioma': idioma() } }
    : { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Idioma': idioma() }, body: JSON.stringify(corpo) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.erro || r.status); e.dados = j; throw e; }
  return j;
}

const fx = (x) => (+x).toFixed(1);
const fmtT = (s) => { s = Math.max(0, s || 0); const m = Math.floor(s / 60); return `${m}:${(s - m * 60).toFixed(1).padStart(4, '0')}`; };
const fmtDur = (s) => (s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min` : s >= 60 ? `${Math.floor(s / 60)} min ${Math.round(s % 60)} s` : `${Math.round(s)} s`);
const fmtMB = (b) => (b > 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.round(b / 1e6)} MB`);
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
const guardado = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
const guardaLocal = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch { /* sem storage */ } };
let ultimoToast = null;
function toast(msg, tipo = 'info', ms = 4000) {
  if (tipo === 'troca' && ultimoToast && ultimoToast.isConnected) { ultimoToast.textContent = msg; return; }   // desfazendo várias seguidas: um aviso só
  const el = document.createElement('div'); el.className = 'toast ' + tipo; ultimoToast = tipo === 'troca' ? el : null; el.textContent = msg; $('#toasts').append(el); setTimeout(() => el.remove(), ms);
}

// ------------------------------------------------------------------ etapas e rodapé
const ETAPAS = () => [t('Pasta'), t('Registros'), t('Exportar')];
const contagens = () => ({ aproveitar: S.regs.filter((r) => r.decisao === 'aproveitar').length, descartar: S.regs.filter((r) => r.decisao === 'descartar').length,
  pendente: S.regs.filter((r) => !r.decisao).length, todos: S.regs.length,
  fora: S.regs.filter((r) => r.decisao !== 'descartar' && r.sequencia === false).length });
const bloqueio = (n) => (n < 2 ? '' : S.abrindo ? t('Lendo a pasta…') : !S.regs.length ? t('Abra antes uma pasta com vídeos') : '');

function desenhaEtapas() {
  $('#etapas').innerHTML = ETAPAS().map((nome, k) => {
    const n = k + 1, atual = n === S.etapa, pode = !S.exportando && !bloqueio(n), feita = n < S.etapa && !bloqueio(n);
    return `<button class="etapa ${atual ? 'atual' : ''} ${feita ? 'feita' : ''}" data-n="${n}" title="${nome}" ${pode || atual ? '' : 'disabled'}><span class="num">${feita ? '✓' : n}</span><span class="nome">${nome}</span></button>`;
  }).join('');
  $$('.etapa').forEach((b) => { b.onclick = () => vai(+b.dataset.n); });
}

function desenhaRodape() {
  const n = S.etapa, c = contagens();
  $('#btnVoltar').style.visibility = n > 1 && !S.exportando ? 'visible' : 'hidden';
  $('#btnProx').hidden = n === 3;
  $('#btnProx').textContent = n === 1 ? t('Próximo →') : t('Exportar →');
  $('#btnProx').disabled = !!bloqueio(n + 1);
  $('#status').innerHTML = S.regs.length
    ? `<b>${tp(c.aproveitar, '{n} aproveitado', '{n} aproveitados')}</b> · ${tp(c.descartar, '{n} descartado', '{n} descartados')} · ${tp(c.pendente, '{n} sem decisão', '{n} sem decisão')}`
    : bloqueio(2);
}

function vai(n) {
  const b = bloqueio(n); if (b) { toast(b, 'err'); return; }
  S.etapa = n;
  $$('.tela').forEach((e) => e.classList.toggle('on', +e.dataset.tela === n));
  desenhaEtapas(); desenhaRodape();
  if (n === 2) desenhaRegistros();
  if (n === 3) desenhaExportar();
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
  const oque = [x.cortes && t('Cortes individuais'), x.sequencia_unica && t('Sequência única'), x.descartados && t('Descartados')].filter(Boolean).join(', ');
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
    + tp(x.prontos, '{n} arquivo já ficou pronto.', '{n} arquivos já ficaram prontos.') + ' ' + t('Exporte de novo do mesmo jeito para continuar de onde parou.');
}

function desenhaPastaInfo() {
  const R = S.regs, dur = R.reduce((s, r) => s + r.dur, 0), tam = R.reduce((s, r) => s + r.tamanho, 0);
  const fm = [...new Set(R.map((r) => `${r.w}×${r.h} · ${r.fps} fps`))];
  const dias = new Set(R.map((r) => (quando(r) || '').slice(0, 10)).filter(Boolean)).size;
  const sem = R.filter((r) => !r.audio);
  const ign = Object.entries(S.ignorados || {});
  const parou = textoInterrompida();
  $('#pastaInfo').innerHTML = `${parou ? `<div class="painel interrompida" role="status"><b>${esc(parou)}</b></div>` : ''}${avisoExportada()}<div class="resumo-pasta">
      <span class="selo amb">${tp(R.length, '{n} registro', '{n} registros')}</span>
      <span class="selo">${fmtDur(dur)}</span><span class="selo">${fmtMB(tam)}</span>
      ${R[0] && quando(R[0]) ? `<span class="selo">${fd(quando(R[0]))} → ${fd(quando(R.at(-1)))}${dias ? ' · ' + tp(dias, '{n} dia', '{n} dias') : ''}</span>` : ''}
      ${fm.map((f) => `<span class="selo" data-sem-traducao>${f}</span>`).join('')}
      ${sem.length ? `<span class="selo err">${tp(sem.length, '{n} sem áudio', '{n} sem áudio')}</span>` : ''}
    </div>
    ${ign.length ? `<div class="painel" style="border-color:var(--err)"><b>${tp(ign.length, '{n} arquivo ficou de fora', '{n} arquivos ficaram de fora')}</b>
      <ul class="checklist">${ign.map(([n, m]) => `<li><span class="ic er">✕</span><span><b data-sem-traducao>${esc(n)}</b> <span class="mut" data-sem-traducao>${esc(m)}</span></span></li>`).join('')}</ul></div>` : ''}
    <div class="miniaturas">${R.map((r) => `<div class="mini" data-i="${r.i}"><img loading="lazy" src="media/mini/${r.i}.jpg" alt="">
      <div class="b"><span class="n">${r.i + 1}</span> · <span data-sem-traducao>${esc(r.nome)}</span><br><span class="mut" data-sem-traducao>${dataDe(r)} · ${Math.round(r.dur)} s</span></div></div>`).join('')}</div>`;
}

function soTriagem(r, tamanho) {   // do que estava salvo entram só as marcas, nunca dados do vídeo
  if (!r || typeof r !== 'object' || (r.tam && r.tam !== tamanho)) return {};   // mesmo nome e outro tamanho: é outro vídeo (outro cartão na mesma letra)
  return { decisao: ['aproveitar', 'descartar'].includes(r.decisao) ? r.decisao : null, sequencia: r.sequencia !== false,
    trechos: (Array.isArray(r.trechos) ? r.trechos : []).filter((x) => Array.isArray(x) && x.length === 2 && x.every(Number.isFinite)) };
}
async function abrePasta(dir) {
  $('#erroPasta').hidden = true; $('#btnAbrir').disabled = true; $('#pastaInfo').innerHTML = '';
  const caixa = $('#subpastas'); caixa.innerHTML = '';
  const msg = $('#leitura'); msg.hidden = false; msg.textContent = t('Lendo a pasta…');
  S.abrindo = true; desenhaEtapas(); desenhaRodape();
  await gravaJa();   // as últimas marcas vão para a pasta DELAS antes de trocar
  const espia = setInterval(async () => {
    const l = await api('/api/leitura').catch(() => null);
    if (l && l.ativo) msg.textContent = t('Lendo os vídeos: {a} de {b}', { a: l.feito, b: l.total });
  }, 400);
  try {
    const j = await api('/api/abrir', { dir });
    S.pasta = j.pasta; S.id = j.id || ''; S.ignorados = j.ignorados || {}; $('#dir').value = j.pasta;
    const lembrada = guardado(chaveSaida());   // a pessoa já tinha escolhido outra pasta para salvar (ex.: cartão protegido)
    if (lembrada && lembrada.base && lembrada.de === assinaturaPasta(j.arquivos) && lembrada.base !== j.base) Object.assign(j, await api('/api/saida', { pasta: j.pasta, base: lembrada.base }).catch(() => ({})));
    S.base = j.base || j.pasta; S.exportacoes = j.exportacoes || []; S.interrompida = j.interrompida || null;
    // vale o triagem.json da pasta (Registros\\triagem.json); sem ele, o que ficou guardado no navegador; por cima, o que não deu para gravar na pasta
    const doNavegador = guardado(chave()) || {}, falta = guardado(chaveFalta()) || {};
    const salvo = { ...(Object.keys(j.salvo || {}).length ? j.salvo : doNavegador), ...falta };
    S.regs = j.arquivos.map((a) => ({ ...a, decisao: null, trechos: [], sequencia: true, ...soTriagem(salvo[a.nome], a.tamanho) }));
    S.p = -1; S.ini = null; S.fixo = -1; S.desfazer = []; S.foto = S.regs.map(retrato); $('#avisoOutra').hidden = true;
    avisaAbas({ abriu: S.id, pasta: S.pasta });
    S.parou = S.regs.findIndex((r) => r.nome === leParou());
    try { localStorage.setItem('ultimaPasta', j.pasta); } catch { /* sem storage */ }
    desenhaPastaInfo();
    const soAqui = S.regs.filter((r) => marcado(r) && (falta[r.nome] || !Object.keys(j.salvo || {}).length));
    if (soAqui.length) guarda(soAqui);   // passa o que estava só no navegador para o triagem.json
  } catch (e) {
    $('#erroPasta').textContent = e.message; $('#erroPasta').hidden = false;
    ((e.dados && e.dados.subpastas) || []).forEach((s) => {
      const b = document.createElement('button'); b.className = 'btn'; b.textContent = `${s.nome} (${s.n})`;
      b.onclick = () => { $('#dir').value = s.caminho; abrePasta(s.caminho); };
      caixa.appendChild(b);
    });
  }
  S.abrindo = false; clearInterval(espia); msg.hidden = true; $('#btnAbrir').disabled = false;
  desenhaEtapas(); desenhaRodape();
}

// ------------------------------------------------------------------ 2 · registros (cartões)
let temporizador = null, porGravar = null;
// Grava já o que está esperando, sempre na pasta em que foi marcado (e não na que estiver aberta agora).
function gravaJa(saindo = false) {
  clearTimeout(temporizador);
  const p = porGravar; porGravar = null;
  if (!p) return Promise.resolve();
  if (!saindo) {
    return api('/api/triagem', p).then((j) => { if (j.ok) { guardaLocal(chaveFalta(p.pasta), null); if (p.pasta === S.pasta) $('#avisoSalvar').hidden = true; } else naoGravou(p, j.erro); })
      .catch((e) => naoGravou(p, e instanceof TypeError ? '' : e.message));
  }
  return fetch('/api/triagem', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', 'X-Idioma': idioma() }, body: JSON.stringify(p) }).catch(() => {});
}
// Não deu para gravar na pasta (cartão com a trava de proteção, disco desconectado): as marcas ficam no navegador, a página avisa e, ao
// reabrir a pasta, tenta de novo.
function naoGravou(p, motivo) {
  guardaLocal(chaveFalta(p.pasta), { ...(guardado(chaveFalta(p.pasta)) || {}), ...p.mudou });
  if (!motivo || p.pasta !== S.pasta) return;   // sem resposta do programa: o aviso é outro (o Trailcut foi fechado)
  $('#avisoSalvarTexto').textContent = t('Suas marcas não estão sendo salvas na pasta, só neste navegador.') + ' ' + motivo;
  $('#avisoSalvar').hidden = false;
}
const marcado = (r) => !!(r.decisao || r.trechos.length || r.sequencia === false);
const marcas = (r) => ({ decisao: r.decisao, trechos: r.trechos, sequencia: r.sequencia !== false, tam: r.tamanho });
const retrato = (r) => JSON.stringify([r.decisao, r.trechos, r.sequencia !== false]);
const chaveFalta = (pasta = S.pasta) => `triagem:falta:${pasta}`, chaveSaida = () => `triagem:saida:${S.pasta}`;
const assinaturaPasta = (L) => (L[0] ? `${L[0].nome}|${L[0].tamanho}|${L.length}` : '');
// Grava só os vídeos que mudaram: outra aba aberta na mesma pasta não perde as marcas dela.
function guarda(mexidos) {
  const o = guardado(chave()) || {}, m = {};
  mexidos.forEach((r) => { m[r.nome] = marcas(r); if (marcado(r)) o[r.nome] = m[r.nome]; else delete o[r.nome]; });
  guardaLocal(chave(), o);
  avisaAbas({ id: S.id, mudou: m });
  // também grava o triagem.json na pasta Registros (nome no idioma da tela); um pouco depois da última marcação
  clearTimeout(temporizador);
  porGravar = { pasta: S.pasta, mudou: { ...(porGravar && porGravar.pasta === S.pasta ? porGravar.mudou : {}), ...m } };
  temporizador = setTimeout(() => gravaJa(), 700);
}
// Duas abas do Trailcut: na mesma pasta, as marcas aparecem nas duas; se a outra abrir outra pasta, esta avisa (o programa trabalha com uma por vez).
const abas = 'BroadcastChannel' in window ? new BroadcastChannel('trailcut') : null;
const avisaAbas = (m) => { if (abas) abas.postMessage(m); };
if (abas) {
  abas.onmessage = ({ data: d }) => {
    if (!S.regs.length || !d) return;
    if (d.abriu) $('#avisoOutra').hidden = d.abriu === S.id;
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
  const antes = S.parou; S.parou = i;
  try { localStorage.setItem(chaveParou(), S.regs[i].nome); } catch { /* sem storage */ }
  [antes, i].forEach((k) => { const c = $('#reg' + k); if (c) c.classList.toggle('parou', k === i); });
}
function mostraParou() {
  const c = $('#reg' + S.parou); if (!c || c.hidden) return;
  c.scrollIntoView({ block: 'center' });
  requestAnimationFrame(() => c.scrollIntoView({ block: 'center' }));   // os cartões de cima só ganham a altura certa depois do 1º desenho
}
const focaParou = () => { const f = $(`#reg${S.parou} .foto`); if (f) f.focus({ preventScroll: true }); };
const durTrechos = (r) => (r.trechos.length ? r.trechos.reduce((s, [a, b]) => s + b - a, 0) : r.dur);

function selos(r) {
  const s = [];   // só o que não aparece em outro lugar do quadro (a duração do vídeo e a decisão já estão embaixo)
  if (r.trechos.length && r.decisao !== 'descartar') s.push(`<span class="selo amb">✂ ${fx(durTrechos(r))} s${r.trechos.length > 1 ? ` · ${tp(r.trechos.length, '{n} trecho', '{n} trechos')}` : ''}</span>`);
  if (r.decisao !== 'descartar' && r.sequencia === false) s.push(`<span class="selo amb">${t('Fora da sequência')}</span>`);
  if (!r.audio) s.push(`<span class="selo">${t('sem áudio')}</span>`);
  return s.join('');
}

function linhasTrechos(r) {
  if (r.decisao === 'descartar') return '';
  if (!r.trechos.length) return `<div class="vazio-trecho">${t('Vídeo inteiro')}</div>`;
  const varios = r.trechos.length > 1;
  return r.trechos.map(([a, b], j) => `<div class="trecho-linha"><span class="tn">${varios ? `T${j + 1}` : t('Trecho')}</span>
      <input type="number" class="campo" data-f="a" aria-label="${t('Início do trecho, em segundos')}" data-j="${j}" step="0.1" min="0" max="${fx(r.dur)}" value="${fx(a)}"><span>→</span>
      <input type="number" class="campo" data-f="b" aria-label="${t('Fim do trecho, em segundos')}" data-j="${j}" step="0.1" min="0" max="${fx(r.dur)}" value="${fx(b)}"><span>s</span>
      <button class="btn peq fantasma" data-act="apaga" data-j="${j}" title="${t('apagar este trecho')}">🗑</button></div>`).join('')
    + `<div class="trecho-linha"><button class="btn peq fantasma" data-act="play">${t('+ outro trecho deste vídeo')}</button></div>`;
}

function cartao(r) {
  return `<div class="reg" id="reg${r.i}" data-i="${r.i}">
    <div class="foto" data-act="play" role="button" tabindex="0" aria-label="${r.i + 1} · ${esc(r.nome)} · ${t('▶ Assistir e marcar').replace('▶ ', '')}"><img loading="lazy" src="media/mini/${r.i}.jpg" alt=""><div class="cima"><span class="num">${r.i + 1}</span><span class="aqui">${t('Você parou aqui')}</span></div><div class="tags"></div>
      <div class="play"><span>${t('▶ Assistir e marcar')}</span></div></div>
    <div class="corpo">
      <div class="meta"><span><b data-sem-traducao>${esc(r.nome)}</b> · <span data-sem-traducao>${dataDe(r)} · ${Math.round(r.dur)} s</span></span></div>
      <div class="decide"><button class="btn" data-act="aprov">${t('Aproveitar')}</button><button class="btn" data-act="desc">${t('Descartar')}</button></div>
      <div class="cortes"></div>
      <div class="linha-ref"><label class="chk small"><input type="checkbox" data-f="seq"> ${t('Entra na sequência única')}</label></div>
    </div></div>`;
}

function atualiza(i) {
  const r = S.regs[i], c = $('#reg' + i); if (!c) return;
  c.classList.toggle('exc', r.decisao === 'descartar');
  c.classList.toggle('falta', !r.decisao); c.classList.toggle('apr', r.decisao === 'aproveitar');
  c.classList.toggle('parou', i === S.parou);
  $('[data-act=aprov]', c).classList.toggle('on-ok', r.decisao === 'aproveitar');
  $('[data-act=desc]', c).classList.toggle('on-ruim', r.decisao === 'descartar');
  $('[data-act=aprov]', c).setAttribute('aria-pressed', r.decisao === 'aproveitar'); $('[data-act=desc]', c).setAttribute('aria-pressed', r.decisao === 'descartar');
  const sq = $('[data-f=seq]', c); sq.checked = r.sequencia !== false; sq.closest('.linha-ref').style.display = r.decisao === 'descartar' ? 'none' : '';
  const cortes = $('.cortes', c); if (!cortes.contains(document.activeElement)) cortes.innerHTML = linhasTrechos(r);
  $('.tags', c).innerHTML = selos(r);
}

function desenhaFiltros() {
  const c = contagens();
  const f = [['todos', t('Todos')], ['pendente', t('Sem decisão')], ['aproveitar', t('Aproveitar')], ['descartar', t('Descartar')], ['fora', t('Fora da sequência')]];
  $('#filtros').innerHTML = f.map(([k, nome]) => `<button class="filtro ${S.filtro === k ? 'on' : ''}" aria-pressed="${S.filtro === k}" data-k="${k}">${nome} · ${c[k]}</button>`).join('');
  $$('#filtros .filtro').forEach((b) => { b.onclick = () => { S.filtro = b.dataset.k; S.fixo = -1; desenhaFiltros(); aplicaFiltro(); }; });
}
function aplicaFiltro() {
  S.regs.forEach((r) => { const c = $('#reg' + r.i); if (c) c.hidden = !(S.filtro === 'todos' || r.i === S.fixo || (S.filtro === 'pendente' ? !r.decisao : S.filtro === 'fora' ? (r.decisao !== 'descartar' && r.sequencia === false) : r.decisao === S.filtro)); });
}

const tamanhoGuardado = () => { try { const x = localStorage.getItem('tamanhoQuadros'); if (['p', 'm', 'g'].includes(x)) return x; } catch { /* sem storage */ } return 'm'; };
function usaTamanho(x) {
  $('#registros').dataset.tam = x;
  $$('#tamanho button').forEach((b) => { b.classList.toggle('on', b.dataset.tam === x); b.setAttribute('aria-pressed', b.dataset.tam === x); });
}
function desenhaRegistros() {
  usaTamanho(tamanhoGuardado());
  $('#registros').innerHTML = S.regs.map(cartao).join('');
  S.regs.forEach((r) => atualiza(r.i));
  desenhaFiltros(); aplicaFiltro();
}

function mudou(i) { marcaParou(i); const r = S.regs[i], x = retrato(r);
  if (x !== S.foto[i]) { S.desfazer.push([i, S.foto[i]]); S.foto[i] = x; }   // guarda como estava antes, para o Desfazer
  guarda([r]); atualiza(i); redesenha(); }
function redesenha() {
  desenhaFiltros(); aplicaFiltro(); desenhaRodape(); $$('.desfazer').forEach((b) => { b.disabled = !S.desfazer.length; });
  if ($('#player').classList.contains('on')) desenhaPlayer();
  if (S.etapa === 3) desenhaExportar();
}
// Desfaz a última mudança (decisão, trecho, Limpar marcas...) e mostra o vídeo em que ela aconteceu. Uma por vez, até a primeira.
function desfaz() {
  const u = S.desfazer.pop(); if (!u) return;
  const [i, antes] = u, r = S.regs[i];
  [r.decisao, r.trechos, r.sequencia] = JSON.parse(antes); S.foto[i] = antes; S.ini = null;
  const c = $(`#reg${i} .cortes`); if (c) c.innerHTML = '';
  if ($('#player').classList.contains('on') && S.p !== i) abrePlayer(i);
  S.fixo = i; mudou(i);
  if (!$('#player').classList.contains('on')) mostraParou();
  toast(t('Desfeito: {n}', { n: r.nome }), 'troca', 2500);
}

function decide(i, d, alterna = false) {
  const r = S.regs[i]; if (!r) return;
  r.decisao = alterna && r.decisao === d ? null : d;
  mudou(i);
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
  if (!['a', 'd', 's', 'enter'].includes(k) || (k === 'enter' && e.target.closest('button,a,input'))) return;
  if (!r) { moveDestaque(0); return; }   // nada destacado ainda: a 1ª tecla só mostra onde está, sem decidir nada
  e.preventDefault(); S.fixo = r.i;   // com filtro ligado, o quadro não some logo depois da decisão
  if (k === 'enter') abrePlayer(r.i);
  else if (k === 's') { if (r.decisao !== 'descartar') { r.sequencia = r.sequencia === false; mudou(r.i); } }
  else decide(r.i, k === 'a' ? 'aproveitar' : 'descartar');
}
function ligaRegistros() {
  $$('#tamanho button').forEach((b) => { b.onclick = () => { try { localStorage.setItem('tamanhoQuadros', b.dataset.tam); } catch { /* sem storage */ } usaTamanho(b.dataset.tam); mostraParou(); }; });
  const R = $('#registros');
  R.addEventListener('focusin', (e) => {   // andando com Tab: o quadro destacado é sempre o que está em foco
    const c = e.target.closest('.reg'); if (c && +c.dataset.i !== S.parou && e.target.matches(':focus-visible')) marcaParou(+c.dataset.i);
  });
  R.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const i = +b.closest('.reg').dataset.i, r = S.regs[i], j = +b.dataset.j;
    if (b.dataset.act === 'play') abrePlayer(i);
    else if (b.dataset.act === 'aprov') decide(i, 'aproveitar', true);
    else if (b.dataset.act === 'desc') decide(i, 'descartar', true);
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
function abrePlayer(i) {
  const jaAberto = $('#player').classList.contains('on');
  S.p = i; S.ini = null; marcaParou(i);
  const r = rp(), v = $('#vv');
  $('#player').classList.add('on');
  v.poster = `/api/mini?i=${i}&p=${S.id}`;
  carregaVideo(i);
  desenhaPlayer();
  if (!jaAberto) { travaFundo(true); $('#player .caixa').focus({ preventScroll: true }); }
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
  const n = S.regs[i + 1]; if (n && n.leve) api(`/api/leve?i=${n.i}&p=${S.id}`).catch(() => {});   // já deixa a próxima pronta
}
function naoTocou() {
  const r = rp(); if (!r || !$('#vv').getAttribute('src')) return;
  if (r.leve) { $('#erroVideo').hidden = false; return; }   // nem a cópia leve tocou
  r.leve = true; carregaVideo(r.i);
}
function marcaPelosNumeros() {   // último recurso: os campos de início e fim aparecem no quadro do vídeo
  const r = rp(); if (!r) return;
  if (!r.trechos.length) addTrecho(0, r.dur);
  fechaPlayer();
  const c = $(`#reg${r.i} [data-f=a]`); if (c) { c.focus(); c.select(); }
}
function fechaPlayer() {
  travaFundo(false); $('#player').classList.remove('on'); $('#vv').pause(); S.ini = null;
  S.fixo = S.parou; aplicaFiltro();   // mesmo com um filtro ligado, o quadro onde a pessoa parou continua à vista (até trocar o filtro)
  mostraParou(); focaParou();
}

function desenhaPlayer() {
  const r = rp(); if (!r) return;
  $('#vtitle').textContent = `${r.i + 1} · ${r.nome}`;
  $('#vinfo').textContent = `${r.w}×${r.h} · ${r.fps} fps · ${r.vcodec.toUpperCase()}${r.audio ? '' : ' · ' + t('sem áudio')}`;
  $('#tTotal').textContent = fmtT(r.dur);
  $('#btnAnterior').disabled = S.p <= 0; $('#btnSeguinte').disabled = S.p >= S.regs.length - 1;
  $('#tlSegs').innerHTML = r.trechos.map(([a, b]) => `<div class="sel" style="left:${100 * a / r.dur}%;width:${100 * (b - a) / r.dur}%"></div>`).join('');
  $('#chips').innerHTML = r.trechos.length ? r.trechos.map(([a, b], k) => `<span class="chip"><span data-sem-traducao>${fmtT(a)} → ${fmtT(b)}</span><button data-k="${k}" title="${t('Remover este trecho')}">×</button></span>`).join('')
    : `<span class="mut small">${r.decisao === 'descartar' ? t('Vídeo descartado: não vai para os cortes.') : t('Sem marcação: o vídeo inteiro será aproveitado.')}</span>`;
  $$('#chips button').forEach((b) => { b.onclick = () => { r.trechos.splice(+b.dataset.k, 1); mudou(r.i); }; });
  $('#btnAprov').classList.toggle('on', r.decisao === 'aproveitar'); $('#btnDesc').classList.toggle('on', r.decisao === 'descartar');
  $('#btnAprov').setAttribute('aria-pressed', r.decisao === 'aproveitar'); $('#btnDesc').setAttribute('aria-pressed', r.decisao === 'descartar');
  $('#chkSeq').checked = r.sequencia !== false; $('#chkSeq').closest('label').style.display = r.decisao === 'descartar' ? 'none' : '';
  pendente();
}
function pendente() {
  const r = rp(), v = $('#vv'), box = $('#tlPend'); if (!r) return;
  $('#dica').textContent = S.ini === null ? '' : t('Início em {t}. Agora marque o fim.', { t: fmtT(S.ini) });
  if (S.ini === null) { box.hidden = true; return; }
  box.hidden = false; box.style.left = `${100 * S.ini / r.dur}%`; box.style.width = `${Math.max(0, 100 * (v.currentTime - S.ini) / r.dur)}%`;
}
function marcaIni() { S.ini = $('#vv').currentTime; pendente(); }
function marcaFim() {
  const r = rp(); if (!r) return;
  const b = $('#vv').currentTime;
  let a = S.ini, k = -1;
  if (a === null) {
    // sem início marcado: remarca o fim do trecho que começa antes deste ponto (o último deles); sem trecho, vale desde o começo
    r.trechos.forEach((tr, n) => { if (tr[0] < b - 0.2) k = n; });
    a = k >= 0 ? r.trechos[k][0] : 0;
  }
  if (b - a < 0.2) { $('#dica').textContent = t('O fim precisa vir depois do início.'); return; }
  if (k >= 0) r.trechos.splice(k, 1);
  addTrecho(a, b);
}
function addTrecho(a, b) {
  const r = rp(); if (!r) return;
  r.trechos.push([Math.max(0, a), Math.min(r.dur, b)]);
  r.trechos.sort((x, y) => x[0] - y[0]);
  const m = [];
  for (const tr of r.trechos) { const u = m[m.length - 1]; if (u && tr[0] <= u[1]) u[1] = Math.max(u[1], tr[1]); else m.push([...tr]); }
  r.trechos = m; S.ini = null;
  if (!r.decisao) r.decisao = 'aproveitar';
  mudou(r.i);
}
function vaiRegistro(i) { if (i >= 0 && i < S.regs.length) abrePlayer(i); }
function proximoPendente(de) {
  const n = S.regs.length;
  for (let k = 1; k <= n; k++) { const i = (de + k) % n; if (!S.regs[i].decisao) return i; }
  return Math.min(de + 1, n - 1);
}

function ligaPlayer() {
  const tl = $('#tl'), v = $('#vv');
  let ini = null, x0 = 0;
  const pos = (e) => { const b = tl.getBoundingClientRect(); return Math.min(1, Math.max(0, (e.clientX - b.left) / b.width)); };
  tl.onpointerdown = (e) => { ini = pos(e); x0 = e.clientX; tl.setPointerCapture(e.pointerId); };
  tl.onpointermove = (e) => {
    if (ini === null) return;
    const r = rp(), p = pos(e), box = $('#tlPend');
    box.hidden = false; box.style.left = `${100 * Math.min(ini, p)}%`; box.style.width = `${100 * Math.abs(p - ini)}%`;
    if (r && Math.abs(e.clientX - x0) > 6) v.currentTime = p * r.dur;
  };
  tl.onpointerup = (e) => {
    if (ini === null) return;
    const r = rp(), p = pos(e), a = ini; ini = null;
    if (!r) return;
    if (Math.abs(e.clientX - x0) <= 6) { v.currentTime = p * r.dur; pendente(); return; }
    addTrecho(Math.min(a, p) * r.dur, Math.max(a, p) * r.dur);
  };
  v.addEventListener('timeupdate', () => {
    const r = rp(); if (!r) return;
    $('#tlph').style.left = `${100 * v.currentTime / r.dur}%`; $('#tAtual').textContent = fmtT(v.currentTime); pendente();
  });
  v.addEventListener('error', naoTocou);
  v.addEventListener('loadedmetadata', () => { if (!v.videoWidth) naoTocou(); });   // só o som toca (ex.: MOV antigo): tela preta sem aviso
  $('#btnNumeros').onclick = marcaPelosNumeros;
  $('#btnFechar').onclick = fechaPlayer;
  $('#btnAnterior').onclick = () => vaiRegistro(S.p - 1); $('#btnSeguinte').onclick = () => vaiRegistro(S.p + 1);
  $('#player').addEventListener('mousedown', (e) => { if (e.target === $('#player')) fechaPlayer(); });
  $('#btnIni').onclick = marcaIni; $('#btnFim').onclick = marcaFim;
  $('#btnLimpar').onclick = () => { const r = rp(); if (r) { r.trechos = []; S.ini = null; mudou(r.i); } };
  $('#btnAprov').onclick = () => decide(S.p, 'aproveitar', true); $('#btnDesc').onclick = () => decide(S.p, 'descartar', true);
  $('#chkSeq').onchange = () => { const r = rp(); if (r) { r.sequencia = $('#chkSeq').checked; mudou(r.i); } };
}

function ligaTeclado() {
  document.addEventListener('keydown', (e) => {
    const aberto = $('#player').classList.contains('on');
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z' && (aberto || S.etapa === 2) && !e.target.closest?.('input[type=text],input[type=number]')) { e.preventDefault(); desfaz(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey || !e.target.closest || e.target.closest('input[type=text],input[type=number],select')) return;
    const v = $('#vv'), k = e.key.toLowerCase();
    if (k === 'escape' && aberto) { fechaPlayer(); return; }
    if (!aberto) { teclaNaGrade(e, k); return; }
    if (k === ' ') {
      if (e.target.closest('button,input')?.matches(':focus-visible')) return;   // chegou nele com Tab: Espaço aciona o botão
      e.preventDefault(); v.paused ? v.play() : v.pause(); }
    else if (k === 'i') marcaIni();
    else if (k === 'o') marcaFim();
    else if (k === 's') { const r = rp(); if (r && r.decisao !== 'descartar') { r.sequencia = r.sequencia === false; mudou(r.i); } }
    else if (k === 'a' || k === 'd') { decide(S.p, k === 'a' ? 'aproveitar' : 'descartar'); const n = proximoPendente(S.p); if (n !== S.p && S.regs[n] && !S.regs[n].decisao) vaiRegistro(n); }
    else if (k === 'arrowleft') { e.preventDefault(); v.currentTime = Math.max(0, v.currentTime - (e.shiftKey ? 0.1 : 1)); }
    else if (k === 'arrowright') { e.preventDefault(); v.currentTime = Math.min(v.duration || 1e9, v.currentTime + (e.shiftKey ? 0.1 : 1)); }
    else if (k === 'arrowup') { e.preventDefault(); vaiRegistro(S.p - 1); }
    else if (k === 'arrowdown') { e.preventDefault(); vaiRegistro(S.p + 1); }
  });
}

// ------------------------------------------------------------------ 3 · exportar
const nomesPastas = () => ({ desc: t('1 Descartados (para excluir)'), c: t('2 Cortes'), cr: t('3 Cortes com áudio reforçado'), s: t('4 Sequência única'), sr: t('5 Sequência única com áudio reforçado') });
const opcoes = () => ({ cortes: $('#opCortes').checked, juntar: $('#opJuntar').checked, descartados: $('#opDesc').checked });

const ICONE_PASTA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4.6l2 2.5h8.4A1.5 1.5 0 0 1 21 9v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18z"/></svg>';
// As pastas que saem com as opções marcadas e quantos vídeos vão em cada uma. O áudio só é escolhido no botão, por isso os dois nomes possíveis.
function desenhaPastas() {
  const n = nomesPastas(), o = opcoes(), conta = (f) => S.regs.filter(f).length, L = [];
  const desc = o.descartados ? conta((r) => r.decisao === 'descartar') : 0;
  const cortes = o.cortes ? conta((r) => r.decisao !== 'descartar') : 0;
  const seq = o.juntar && S.regs.some((r) => r.decisao !== 'descartar' && r.sequencia !== false) ? 1 : 0;
  if (desc) L.push([[n.desc], desc]);
  if (cortes) L.push([[n.c, n.cr], cortes]);
  if (seq) L.push([[n.s, n.sr], seq]);
  $('#listaPastas').innerHTML = L.map(([nomes, q]) => `<li>${ICONE_PASTA}<span>${nomes.map((x) => `<b>${esc(x)}</b>`).join(` ${esc(t('ou'))} `)}</span><i>${esc(tp(q, '{n} vídeo', '{n} vídeos'))}</i></li>`).join('')
    || `<li class="mut">${esc(t('Nenhuma pasta, com estas opções.'))}</li>`;
}

// Esta exportação faria algum arquivo? (a mesma conta do servidor)
const geraAlgo = () => { const o = opcoes(); return S.regs.some((r) => (r.decisao === 'descartar' ? o.descartados : o.cortes || (o.juntar && r.sequencia !== false))); };
async function mudaSaida() {
  const b = $('#btnSaida'); b.disabled = true;
  try {
    const j = await api('/api/saida', { pasta: S.pasta, escolher: true });
    if (j.ok) {
      S.base = j.base; S.exportacoes = j.exportacoes || []; S.interrompida = j.interrompida || null;
      guardaLocal(chaveSaida(), { base: j.base, de: assinaturaPasta(S.regs) });
      const m = S.regs.filter(marcado); if (m.length) guarda(m);   // as marcas vão junto para a pasta nova
      await gravaJa();
      $('#avisoSalvar').hidden = true; desenhaPastaInfo(); if (S.etapa === 3) desenhaExportar();
      toast(t('Agora tudo é salvo em: {p}', { p: j.base }), 'ok', 6000);
    }
  } catch (e) { toast(e.message, 'err', 8000); }
  b.disabled = S.exportando;
}

function desenhaExportar() {
  const c = contagens(), aprov = S.regs.filter((r) => r.decisao === 'aproveitar');
  const trechos = aprov.reduce((s, r) => s + Math.max(1, r.trechos.length), 0), dur = aprov.reduce((s, r) => s + durTrechos(r), 0);
  $('#exNumeros').innerHTML = [[c.aproveitar, t('Aproveitar')], [trechos, t('trechos a cortar')], [fmtDur(dur), t('duração dos cortes')], [c.descartar, t('Descartar')]]
    .map(([n, rot]) => `<div class="numero"><b data-sem-traducao>${n}</b><span>${rot}</span></div>`).join('');
  const avisos = [], ult = (S.exportacoes || []).at(-1);
  if (S.interrompida && !S.exportando) avisos.push('⚠ ' + textoInterrompida());
  if (ult && !S.exportando) avisos.push('✓ ' + t('Esta pasta já foi exportada') + ': ' + textoExportacao(ult));
  const pSeq = opcoes().juntar ? S.regs.filter((r) => !r.decisao && r.sequencia !== false).length : 0;
  if (pSeq && pSeq === c.pendente && opcoes().cortes) avisos.push(tp(pSeq, '{n} registro sem decisão vai inteiro para os cortes e para a sequência única (com o áudio reforçado, se você escolher reforçar).', '{n} registros sem decisão vão inteiros para os cortes e para a sequência única (com o áudio reforçado, se você escolher reforçar).'));
  else if (c.pendente && opcoes().cortes) avisos.push(tp(c.pendente, '{n} registro sem decisão vai inteiro para a pasta de cortes (com o áudio reforçado, se você escolher reforçar).', '{n} registros sem decisão vão inteiros para a pasta de cortes (com o áudio reforçado, se você escolher reforçar).'));
  if (pSeq && !(pSeq === c.pendente && opcoes().cortes)) avisos.push(tp(pSeq, '{n} registro sem decisão entra na sequência única, porque a caixa dele está marcada.', '{n} registros sem decisão entram na sequência única, porque a caixa deles está marcada.'));
  if (c.fora && !opcoes().cortes) avisos.push(tp(c.fora, '{n} registro fora da sequência única não será exportado, porque os cortes individuais estão desligados.', '{n} registros fora da sequência única não serão exportados, porque os cortes individuais estão desligados.'));
  else if (c.fora && opcoes().juntar) avisos.push(tp(c.fora, '{n} registro fica fora da sequência única (vai só para os cortes).', '{n} registros ficam fora da sequência única (vão só para os cortes).'));
  const soDesc = !c.aproveitar && c.descartar > 0;
  if (soDesc && opcoes().descartados && !(c.pendente && (opcoes().cortes || pSeq))) avisos.push(t('Nenhum registro aproveitado: só os descartados serão copiados.'));
  $('#exAviso').innerHTML = avisos.map((a) => `<div>${esc(a)}</div>`).join('');
  desenhaPastas();
  $('#saidaOnde').textContent = `${(S.base || S.pasta).replace(/[\\/]+$/, '')}\\${t('Registros')}`;
  $('#btnSaida').disabled = S.exportando;
  const nada = !geraAlgo();
  $('#btnReforcar').disabled = $('#btnManter').disabled = S.exportando || nada;
  $('#exMotivo').hidden = S.exportando || !nada;
}

let timer = null;
function mostraProg() {
  $('#prog').hidden = false; $('#progErro').hidden = true; $('#btnAbrirSaida').hidden = $('#conheca').hidden = true; $('#btnCancelar').hidden = false;
  poePct(0); $('#progTexto').textContent = t('Preparando');
}
const poePct = (n) => { $('#progBarra').style.width = `${n}%`; $('#progBarra').parentElement.setAttribute('aria-valuenow', n); };
const vaiAoProg = () => $('#prog').scrollIntoView({ block: 'center', behavior: 'smooth' });   // em tela baixa ele ficava escondido embaixo do rodapé
async function exporta(modo) {
  mostraProg();
  S.exportando = true; desenhaEtapas(); desenhaRodape(); desenhaExportar(); vaiAoProg();
  try {
    await api('/api/exportar', { modo, pasta: S.pasta, opcoes: opcoes(), registros: S.regs.map((r) => ({ i: r.i, decisao: r.decisao, trechos: r.trechos, sequencia: r.sequencia !== false })) });
  } catch (e) { $('#progErro').textContent = e.message; $('#progErro').hidden = false; $('#progTexto').textContent = t('Não exportado'); $('#btnCancelar').hidden = true;
    S.exportando = false; desenhaEtapas(); desenhaRodape(); desenhaExportar(); vaiAoProg(); return; }
  acompanha();
}
function acompanha() {
  clearInterval(timer);
  timer = setInterval(async () => {
    const j = await api('/api/andamento').catch(() => null); if (!j) return;
    poePct(j.pct || 0);
    $('#progTexto').textContent = `${j.fase || ''}${j.total ? `  (${j.feito}/${j.total})` : ''}`;
    if (j.status !== 'rodando') {
      clearInterval(timer); S.exportando = false;
      S.interrompida = j.status === 'pronto' || !j.prontos ? null : { modo: j.modo, prontos: j.prontos };
      if (j.exportacoes) S.exportacoes = j.exportacoes;
      desenhaPastaInfo(); $('#btnCancelar').hidden = true; desenhaEtapas(); desenhaRodape(); desenhaExportar();
      if (j.status === 'pronto') { $('#progTexto').textContent = tp(j.n_gerados, 'Pronto: {n} arquivo gerado na pasta Registros.', 'Pronto: {n} arquivos gerados na pasta Registros.'); $('#btnAbrirSaida').hidden = $('#conheca').hidden = false; toast(t('Exportação pronta'), 'ok');
        if ((j.avisos || []).length) { $('#progErro').innerHTML = esc(t('Atenção: {n} aviso(s) sobre arquivos que não saíram como pedido (veja o relatório):', { n: j.avisos.length })) + `<ul data-sem-traducao>${j.avisos.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>`; $('#progErro').hidden = false; } }
      else {   // parou antes do fim: o que já ficou pronto continua lá
        const ficou = j.prontos ? ' ' + tp(j.prontos, '{n} arquivo já ficou pronto.', '{n} arquivos já ficaram prontos.') + ' ' + t('Exporte de novo do mesmo jeito para continuar de onde parou.') : '';
        if (j.status === 'erro') { $('#progErro').textContent = j.erro + ficou; $('#progErro').hidden = false; } else $('#progTexto').textContent = t('Cancelado.') + ficou;
        $('#btnAbrirSaida').hidden = !j.prontos;
      }
    }
  }, 700);
}

// Página recarregada (ou idioma trocado) no meio de uma exportação: reabre a pasta dela e volta a mostrar o andamento e o Cancelar.
async function retomaExportacao() {
  const j = await api('/api/andamento').catch(() => null);
  if (!j || j.status !== 'rodando' || !j.pasta) return false;
  $('#dir').value = j.pasta;
  await abrePasta(j.pasta);
  if (!S.regs.length) return false;
  S.exportando = true; mostraProg(); vai(3); vaiAoProg(); acompanha();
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
function mostraVersao(j) {
  const el = $('#avisoVersao'), nov = (j.novidades || {})[idioma()] || (j.novidades || {}).pt || '';
  el.innerHTML = `<div><b>${esc(t('Nova versão {v} disponível', { v: j.versao }))}</b><p data-sem-traducao>${esc(nov)}</p></div>
    <div class="linha"><button class="btn prim" id="btnAtualiza">${t('Atualizar agora')}</button><button class="btn" id="btnNaoAtualiza">${t('Agora não')}</button></div>`;
  el.hidden = false;
  $('#btnNaoAtualiza').onclick = () => { el.hidden = true; V.dispensada = j.versao; };
  $('#btnAtualiza').onclick = async () => {
    V.atualizando = true; $('#btnAtualiza').disabled = true; $('#btnNaoAtualiza').disabled = true;
    try {
      await api('/api/atualizar', {}); $('#btnVersao').hidden = true;
      el.innerHTML = `<div><b>${t('Atualizando…')}</b><p>${t('Uma janela do instalador vai abrir e o programa reabre sozinho no fim. Pode fechar esta página.')}</p></div>`;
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
  $('#btnInicio').onclick = async (e) => {   // a tela inicial pode estar desligada (programa aberto pelo ícone do Trailcut): o servidor liga antes
    e.preventDefault(); const b = $('#btnInicio'); if (b.dataset.abrindo) return;
    b.dataset.abrindo = '1'; b.textContent = t('Abrindo…');
    try { location.href = (await api('/api/inicio', {})).url; }
    catch { toast(t('Não consegui abrir a tela inicial. Feche esta página, abra o Editor Trail Cam pelo ícone da área de trabalho e tente de novo.'), 'err', 9000); }
    b.textContent = t('Tela inicial'); delete b.dataset.abrindo;
  };
  $('#btnProcurar').onclick = async () => {
    try { const j = await api('/api/escolher-pasta', {}); if (j.dir) { $('#dir').value = j.dir; abrePasta(j.dir); } }
    catch (e) { $('#erroPasta').textContent = e.message; $('#erroPasta').hidden = false; }
  };
  $('#btnAbrir').onclick = () => abrePasta($('#dir').value);
  $('#dir').onkeydown = (e) => { if (e.key === 'Enter') abrePasta($('#dir').value); };
  $('#btnVoltar').onclick = () => vai(S.etapa - 1);
  $('#btnProx').onclick = () => vai(S.etapa + 1);
  ['#opCortes', '#opJuntar', '#opDesc'].forEach((s) => { $(s).onchange = desenhaExportar; });
  $('#btnReforcar').onclick = () => exporta('reforcar'); $('#btnManter').onclick = () => exporta('manter');
  $('#btnCancelar').onclick = () => api('/api/cancelar', {});
  $('#btnAbrirSaida').onclick = () => api('/api/abrir-saida', {});
  $('#btnSaida').onclick = mudaSaida; $('#btnSalvarOutra').onclick = mudaSaida;
  $('#btnReabre').onclick = async () => { const n = S.etapa; await abrePasta(S.pasta); if (S.regs.length) vai(n); };
  $$('.desfazer').forEach((b) => { b.onclick = desfaz; b.disabled = true; });
  ligaRegistros(); ligaPlayer(); ligaTeclado();
  window.addEventListener('pagehide', () => { gravaJa(true); });   // fechou ou recarregou logo depois de marcar: não perde a última marca
  let falhas = 0;   // avisa o servidor que a página continua aberta; se o terminal foi fechado, a página diz (2 falhas seguidas)
  setInterval(() => { api('/api/leitura').then(() => { falhas = 0; $('#avisoFechado').hidden = true; })
    .catch((e) => { if (e instanceof TypeError && !V.atualizando && ++falhas >= 2) $('#avisoFechado').hidden = false; }); }, 5000);
  vai(1);
  vigiaVersao();
  await diagnostico();
  const re = sessionStorage.getItem('reabrir') || '';
  sessionStorage.removeItem('reabrir');
  const ult = re || (() => { try { return localStorage.getItem('ultimaPasta') || ''; } catch { return ''; } })();
  if (ult) $('#dir').value = ult;
  if (await retomaExportacao()) return;
  if (re) abrePasta(re);
}
inicia();
