// Detecção de animais, pessoas e veículos (opcional): a fila, o painel e os ajustes. A IA sugere um trecho por vídeo e separa como "descartado pela IA" o vídeo em que
// não achou nada. As duas coisas só valem depois que a pessoa confirma: a IA nunca decide sozinha e nunca muda o que a pessoa marcou. As contas ficam em ia-regra.js e o modelo roda em ia-trabalho.js, tudo neste computador.
import { t, tp } from './i18n.js';
import { NIVEIS, PADRAO, RITMO, TIPOS, sugere, sugerido, daIa, paraGuardar, leuTudo } from './ia-regra.js';

const $ = (s) => document.querySelector(s);
export const guardado = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
export const guardaLocal = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch { /* sem storage */ } };

export const cfg = { ...PADRAO };
const E = { tem: false, pode: false, bytes: 0, estado: '', w: null, abrindo: null, motor: '', placa: null, atual: -1, frente: -1, feitos: 0, tent: {}, falhas: 0, semPlaca: false,
  sinal: 0, solta: null, trava: false, ritmo: null, lenta: false, medindo: false, versao: 0, motivo: '', separar: false };
let P = null;   // o que a página empresta: { S, api, atualiza, foto, redesenha, avisaAbas, toast, fmtDur, fmtMB, reabre }

const chavePausa = () => `triagem:iapausa:${P.S.pasta}`, chaveFalta = (pasta) => `triagem:ia:${pasta}`;
const livre = (r) => !r.decisao && !r.trechos.length && !r.semIA;   // o que a pessoa já decidiu não precisa da IA (semIA: ela tirou a sugestão com Limpar marcas)
// com "Pessoas e veículos separados" marcado, ela olha também os que a pessoa já aproveitou: só para saber a pasta, sem mudar a decisão
const pendentes = () => P.S.regs.filter((r) => !r.ia && (livre(r) || (E.separar && r.decisao !== 'descartar' && !r.semIA)));

// ------------------------------------------------------------------ o que a página pergunta
function achado(r) {
  if (!r || !r.ia) return null;
  if (r.ia.v !== E.versao) { r.ia.v = E.versao; r.ia.s = sugere(r.ia, r.dur, cfg); }
  return r.ia.s;
}
export const sugestao = (r) => (r && livre(r) ? achado(r) : null);
// o instante em que o animal aparece melhor, para a foto do quadro. Continua valendo depois que a pessoa decide: a foto não pode mudar por causa disso
export const melhorFoto = (r) => achado(r)?.foto ?? null;
// "pessoa" ou "veiculo": em que pasta separada este vídeo iria. Só quando a IA não viu nenhum animal nele. Continua valendo depois que a pessoa decide; se ela
// tirou a sugestão deste vídeo (semIA), a IA errou, e ele segue com os outros. A correção da pessoa vale mais que a IA.
export function separa(r) {
  if (r?.viu) return ['pessoa', 'veiculo'].includes(r.viu) ? r.viu : '';
  const s = r && !r.semIA ? achado(r) : null;
  return !s || s.tipos.includes('animal') ? '' : s.tipos.includes('pessoa') ? 'pessoa' : 'veiculo';
}
// Para a caixa "Pessoas e veículos separados": dá para usar? quantos a IA ainda não olhou? ela está olhando? dá para começar por aqui?
export const paraSeparar = () => ({ pode: E.tem || P.S.regs.some((r) => r.ia), faltam: E.tem ? pendentes().length : 0, olhando: E.estado === 'rodando', comeca: ['', 'pergunta', 'depois', 'pausada', 'pronta', 'falha'].includes(E.estado) });
export function separar(sim) { E.separar = sim; desenha(); }
export const procura = () => acao(E.estado === 'falha' ? 'denovo' : 'comeca');
// "Descartado pela IA": o vídeo foi lido até o fim e nada apareceu. É só um jeito de mostrar, calculado na hora: não vai para as marcas da pessoa.
export const vazio = (r) => E.tem && !!r && !!r.ia && livre(r) && !sugestao(r) && leuTudo(r.ia, r.dur);
export function estado(r) {
  if (!E.tem || !livre(r)) return '';
  if (E.estado === 'rodando' && (r.i === E.atual || r.i === E.frente)) return 'analisando';
  if (r.ia) return sugestao(r) ? (oQueTem(r).includes('animal') ? 'achou' : 'gente') : vazio(r) ? 'nada' : 'erro';
  return ['rodando', 'pausada'].includes(E.estado) ? 'fila' : '';
}
// o que apareceu, por extenso: "animal", "pessoa", "animal e pessoa"...
const oQueTem = (r) => (r.viu ? [r.viu] : achado(r)?.tipos || []);   // r.viu: a pessoa corrigiu a IA
const nomeDe = (x) => ({ animal: t('animal'), pessoa: t('pessoa'), veiculo: t('veículo'), nada: t('nada') }[x]);
export function tipos(r) {
  const L = oQueTem(r).map(nomeDe);
  return L.length > 1 ? t('{a} e {b}', { a: L.slice(0, -1).join(', '), b: L.at(-1) }) : L[0] || '';
}
export function nome(r) {   // o texto do selo
  const e = estado(r);
  return e === 'achou' || e === 'gente' ? rotulo(r) : { fila: t('IA: na fila'), analisando: t('IA: analisando…'), nada: t('Descartado pela IA'), erro: t('IA: não foi possível analisar') }[e] || '';
}

// ------------------------------------------------------------------ a IA acertou? (o resumo do fim da exportação e o botão que corrige)
// O que ela encontrou: 'animal', 'pessoa', 'veiculo' ou 'nada'. Com animal junto, vale o animal, como nas pastas separadas. '' = não olhou, ou não leu até o fim.
export function encontrou(r) {
  const s = achado(r); return s ? TIPOS.find((x) => s.tipos.includes(x)) : r?.ia && leuTudo(r.ia, r.dur) ? 'nada' : '';
}
// O texto do botão que corrige. Continua aparecendo depois da decisão, porque é ao rever o vídeo que a pessoa nota o engano.
export function rotulo(r) {
  const x = encontrou(r); if (r.viu && r.viu !== x) return t('Corrigido: {o}', { o: nomeDe(r.viu) });
  return x ? t('IA: {o}', { o: x === 'nada' ? nomeDe(x) : tipos(r) }) : '';
}
// O que vai para o resumo. `deu`: certo, errou, seu (tinha animal e a pessoa descartou: não diz nada sobre a IA) ou falta (ninguém conferiu). Sem correção, vale
// a decisão: ficar com um vídeo em que ela não achou nada é erro dela. `corte`: de onde veio o trecho: ia (sem mexer), ajuste ou mao.
export function conta(r) {
  const achou = encontrou(r), depois = !!r.ia?.depois, usa = r.decisao === 'aproveitar' || r.trechos.length > 0, T = r.trechos.length ? r.trechos : [[0, r.dur]];
  const deu = !achou || (depois && !r.viu) ? '' : r.viu ? (r.viu === achou ? 'certo' : 'errou')
    : r.decisao === 'descartar' ? (achou === 'animal' ? 'seu' : 'certo') : !usa ? 'falta' : achou === 'nada' ? 'errou' : 'certo';
  return { ...(deu ? { achou, deu } : {}), corte: !achado(r) || depois || r.semIA ? 'mao' : T.length === 1 && sugerido(r.ia, r.dur, cfg, T[0]) ? 'ia' : 'ajuste' };
}
export function oferece(r) {   // a pessoa desfez a decisão que tinha tomado antes da IA: agora ela vê a sugestão, e o vídeo entra na conta
  if (r.ia?.depois && livre(r)) { delete r.ia.depois; salva([r]); }
}
export const faltam = () => (E.tem && ['rodando', 'pausada'].includes(E.estado) ? pendentes().filter(livre).length : 0);

// ------------------------------------------------------------------ motor (o trabalhador fora da tela)
function desliga() {
  if (E.w) E.w.terminate();
  Object.assign(E, { w: null, abrindo: null, motor: '', atual: -1, frente: -1, medindo: false });
}
function liga() {
  if (E.abrindo) return E.abrindo;
  E.sinal = Date.now();
  E.abrindo = new Promise((ok, ruim) => {
    const w = new Worker(new URL('./ia-trabalho.js', import.meta.url), { type: 'module' }); E.w = w;
    w.onmessage = ({ data: d }) => {
      if (E.w !== w) return;
      E.sinal = Date.now();
      if (d.tipo === 'pronto') { E.motor = d.motor; E.placa = d.tem; ok(); } else if (d.tipo === 'motor' && d.i < 0) ruim(new Error(d.erro)); else recebe(d);
    };
    w.onerror = (e) => { e.preventDefault(); if (E.w !== w) return; if (E.motor) recebe({ tipo: 'motor', i: -1, erro: e.message || 'worker' }); else ruim(new Error(e.message || 'worker')); };
    w.postMessage({ tipo: 'abre', placa: cfg.placa && !E.semPlaca });
  });
  return E.abrindo;
}
// Uma aba de cada vez: duas abas procurando ao mesmo tempo só dividiriam o PC. Segurar esta vez também evita que o navegador congele a aba em segundo plano.
function pegaVez() {
  if (E.solta || !navigator.locks) return Promise.resolve();
  const espera = new AbortController();
  return new Promise((ok) => {
    const aviso = setTimeout(() => { E.estado = 'outraAba'; desenha(); }, 400);
    E.solta = () => { clearTimeout(aviso); espera.abort(); E.solta = null; };
    navigator.locks.request('trailcam-cut-ia', { signal: espera.signal }, () => new Promise((larga) => { clearTimeout(aviso); E.solta = () => { E.solta = null; larga(); }; ok(); })).catch(() => {});
  });
}

async function comeca() {
  const pasta = P.S.id;
  guardaLocal(chavePausa(), null);
  E.estado = 'rodando'; E.motivo = ''; desenha(); P.redesenha();
  await pegaVez();
  if (P.S.id !== pasta || !['rodando', 'outraAba'].includes(E.estado)) { if (E.solta) E.solta(); return; }
  if (!pendentes().length) { termina(); return; }   // a outra aba já fez tudo enquanto esta esperava a vez
  E.estado = 'rodando'; desenha();
  if (E.medindo) { E.w.postMessage({ tipo: 'solta' }); E.medindo = false; }
  try { await liga(); } catch (e) { if (P.S.id === pasta) falhou(-1, e.message); return; }
  if (P.S.id === pasta) { desenha(); proximo(); }
}
function manda(i, frente) {
  E[frente ? 'frente' : 'atual'] = i; E.feitos = 0; E.sinal = Date.now();
  E.w.postMessage({ tipo: 'analisa', i, id: P.S.id, frente }); P.atualiza(i);
}
function larga(i) {
  E.w?.postMessage({ tipo: 'solta', i });
  if (E.atual === i) E.atual = -1; if (E.frente === i) E.frente = -1;
  if (i !== undefined) P.atualiza(i);
}
function proximo() {
  if (E.estado !== 'rodando' || !E.motor || E.trava) return;
  if (E.atual < 0) { const r = pendentes().find((x) => x.i !== E.frente); if (r) manda(r.i, false); }
  if (E.atual < 0 && E.frente < 0) termina();
  desenha();
}
function termina() {
  desliga(); if (E.solta) E.solta();
  E.estado = 'pronta'; desenha(); P.redesenha();
  const n = P.S.regs.filter((r) => sugestao(r)).length;
  const k = P.S.regs.filter(vazio).length;
  if (!n && !k) P.toast(t('Busca pronta'), 'ok'); else P.toast(tp(n, 'Busca pronta: {n} sugestão da IA para conferir', 'Busca pronta: {n} sugestões da IA para conferir') + (k ? ' · ' + tp(k, '{n} descartado pela IA', '{n} descartados pela IA') : ''), 'ok', 6000);
}
function para(novo) {   // pausar, trocar de pasta ou desistir: o vídeo do meio volta para a fila
  desliga(); if (E.solta) E.solta();
  E.estado = novo; desenha();
}

function recebe(d) {
  if (d.i < 0 && d.tipo !== 'motor') return;
  const r = P.S.regs[d.i];
  if (d.tipo === 'medida') {
    E.medindo = false; if (d.feitos) guardaRitmo(d.ms / d.feitos);
    if (E.estado === 'pergunta') desliga();   // só mediu: solta a memória até a pessoa responder
    desenha(); return;
  }
  if (d.tipo === 'andamento') { if (d.i === (E.frente >= 0 ? E.frente : E.atual)) { E.feitos = d.feitos; barra(); } return; }
  if (E.medindo) { E.medindo = false; if (E.estado === 'pergunta') desliga(); desenha(); return; }   // não deu para medir: a busca pode começar igual
  if (d.tipo === 'outraPasta') { para('outraPasta'); return; }
  if (d.tipo === 'motor') { falhou(d.i, d.erro); return; }
  if (!r || (d.i !== E.atual && d.i !== E.frente)) return;
  if (d.tipo === 'rede') { caiu(d.i); return; }
  if (E.atual === d.i) E.atual = -1; else E.frente = -1;
  if (d.tipo === 'resultado') {
    r.ia = { ...d.ia, erro: false, ...(livre(r) ? {} : { depois: true }) };
    // só parte do vídeo pôde ser lida: sem um achado seguro nela, não dá para dizer que não há animal
    if ((!d.inteiro || !leuTudo(r.ia, r.dur)) && !sugere(r.ia, r.dur, { ...cfg, nivel: 'baixa' })) r.ia.erro = true;
    const ms = d.ms / d.feitos;
    if (document.hidden && E.ritmo && ms > 2.5 * E.ritmo.ms) E.lenta = true; else guardaRitmo(ms);
    E.falhas = 0;
  } else r.ia = { n: 0, erro: true };   // um vídeo com defeito não para a fila
  salva([r]); P.atualiza(d.i); P.redesenha(); proximo();
}
async function caiu(i) {   // a ligação com o programa caiu no meio do vídeo
  larga(i);
  const vivo = await P.api('/api/leitura').then(() => true).catch(() => false);
  if (E.estado !== 'rodando') return;
  if (vivo) {
    E.tent[i] = (E.tent[i] || 0) + 1;
    if (E.tent[i] > 2) { const r = P.S.regs[i]; r.ia = { n: 0, erro: true }; salva([r]); P.atualiza(i); P.redesenha(); }
    proximo();
  } else {   // o programa foi fechado: espera ele voltar
    larga(); E.estado = 'semPrograma'; desenha();
    const id = P.S.id, v = setInterval(async () => {
      if (E.estado !== 'semPrograma' || P.S.id !== id) { clearInterval(v); return; }
      if (await P.api('/api/leitura').then(() => true).catch(() => false)) { clearInterval(v); E.estado = 'rodando'; proximo(); }
    }, 5000);
  }
}
function falhou(i, erro) {   // a placa reiniciou, faltou memória, o navegador derrubou o trabalhador...: liga de novo; se insistir, sem a placa de vídeo
  const era = E.motor, pedindo = E.estado === 'pergunta'; desliga(); E.falhas++; E.motivo = erro || '';
  if (era !== 'wasm' && E.falhas >= 2) E.semPlaca = true;
  if (pedindo) { desenha(); return; }
  if (E.falhas > 4) { para('falha'); P.redesenha(); return; }
  setTimeout(() => { if (E.estado === 'rodando') liga().then(proximo).catch((e) => falhou(-1, e.message)); }, 1000 * E.falhas);
}

// ------------------------------------------------------------------ guardar
function salva(L) {
  const pasta = P.S.pasta, ia = {}; L.forEach((r) => { ia[r.nome] = paraGuardar(r.ia, r.tamanho, r.mod); });
  if (!L.length) return Promise.resolve();
  P.avisaAbas({ id: P.S.id, ia });
  const local = () => guardaLocal(chaveFalta(pasta), { ...(guardado(chaveFalta(pasta)) || {}), ...ia });   // cartão protegido: fica no navegador, como as marcas
  return P.api('/api/ia', { pasta, ia }).then((j) => { if (!j.ok) local(); else if (guardado(chaveFalta(pasta)) && P.S.pasta === pasta) { if (L.length >= P.S.regs.filter((r) => r.ia).length) guardaLocal(chaveFalta(pasta), null); else return reenvia(); } }).catch(local);
}
export const reenvia = () => salva(P.S.regs.filter((r) => r.ia));   // a pessoa mudou a pasta de salvar
export function deOutraAba(ia) {
  P.S.regs.forEach((r) => { const x = ia[r.nome] && daIa(ia[r.nome], r.tamanho, r.mod); if (x) { r.ia = x; P.atualiza(r.i); } });
  if (E.tem && !E.estado) E.estado = 'pronta';
  P.redesenha(); desenha();
}

// ------------------------------------------------------------------ tempo
function guardaRitmo(ms) {
  if (!(ms > 0)) return;
  E.ritmo = { motor: E.motor, ms: E.ritmo && E.ritmo.motor === E.motor ? E.ritmo.ms * 0.7 + ms * 0.3 : ms }; guardaLocal('ia:ritmo', E.ritmo);
}
function tempo() {   // segundos que faltam, pelo ritmo medido neste PC
  if (!E.ritmo) return 0;
  const q = pendentes().reduce((s, r) => s + Math.ceil(r.dur * RITMO), 0) - (E.estado === 'rodando' ? E.feitos : 0);
  return Math.max(1, q * E.ritmo.ms / 1000);
}
const aprox = (s) => P.fmtDur(s < 60 ? Math.max(5, Math.ceil(s / 5) * 5) : Math.ceil(s / 60) * 60).replace(/ 0 s$/, '');
async function mede() {
  const r = pendentes()[0];
  if (!r || E.ritmo || E.medindo) return;
  E.medindo = true; desenha();
  const pasta = P.S.id;
  try { await liga(); if (P.S.id === pasta && E.estado === 'pergunta') E.w.postMessage({ tipo: 'analisa', i: r.i, id: pasta, n: 16 }); }
  catch (e) { if (P.S.id === pasta) falhou(-1, e.message); }
}

// ------------------------------------------------------------------ a página avisa
export async function abriu(doDisco) {   // pasta nova na tela
  const S = P.S, id = S.id;
  para(''); E.tent = {}; E.falhas = 0; E.motivo = ''; E.lenta = false;
  const local = guardado(chaveFalta(S.pasta)) || {}, tudo = { ...(doDisco || {}), ...local };
  // antes de perguntar ao programa se a detecção está instalada: assim cada quadro já pede a foto certa, uma vez só
  S.regs.forEach((r) => { r.ia = daIa(Object.hasOwn(tudo, r.nome) ? tudo[r.nome] : null, r.tamanho, r.mod); P.foto(r); });
  Object.assign(E, await P.api('/api/ia').catch(() => ({})));
  if (S.id !== id) return;
  document.body.classList.toggle('tem-ia', E.tem);
  if (!E.tem) { desenha(); return; }
  S.regs.forEach((r) => { if (r.ia) P.atualiza(r.i, true); });   // a tela Registros já podia estar aberta, com os quadros desenhados sem as sugestões
  if (Object.keys(local).length) reenvia();
  const ja = S.regs.some((r) => r.ia);
  if (!pendentes().length) E.estado = ja ? 'pronta' : '';
  else if (guardado(chavePausa())) E.estado = 'pausada';
  else if (cfg.sempre || ja) { comeca(); return; }   // já tinha começado: continua de onde parou, só com os vídeos novos ou alterados
  else { E.estado = 'pergunta'; mede(); }
  P.redesenha(); desenha();
}
export function frente(i) {   // a pessoa abriu este vídeo: ele passa na frente
  if (E.estado !== 'rodando' || !E.motor || E.trava) return;
  const r = P.S.regs[i];
  if (E.frente >= 0 && E.frente !== i) larga(E.frente);
  if (r && !r.ia && livre(r) && i !== E.atual && i !== E.frente) manda(i, true);
}
export function trava(sim) {   // durante a exportação a IA espera
  if (E.trava === sim) return;
  E.trava = sim;
  if (sim && E.motor) { const a = E.atual; larga(); if (a >= 0) P.atualiza(a); E.atual = E.frente = -1; desenha(); } else if (!sim) proximo();
}
export function mostra(tela) {   // o painel acompanha a pessoa nas telas 1 e 2
  const el = $('#ia'), onde = tela === 1 ? $('#pastaInfo') : $('#registros');
  if (tela < 3 && el.nextElementSibling !== onde) onde.before(el);
  desenha();
}

// ------------------------------------------------------------------ painel
let BOTOES = null;
function barra() {
  const S = P.S, feitos = S.regs.filter((r) => r.ia).length, total = feitos + pendentes().length, agora = S.regs[E.frente >= 0 ? E.frente : E.atual];
  const parte = agora ? Math.min(0.95, E.feitos / Math.max(1, agora.dur * RITMO)) : 0;
  $('#iaBarra').style.width = `${total ? 100 * (feitos + parte) / total : 0}%`; $('#iaBarraCaixa').setAttribute('aria-valuenow', total ? Math.round(100 * feitos / total) : 0);
  const el = $('#iaSub'); if (E.estado !== 'rodando' || !el) return;
  el.textContent = E.trava ? t('Esperando a exportação terminar.') : !E.motor ? t('Preparando a IA…')
    : [E.ritmo ? t('Faltam cerca de {t}.', { t: aprox(tempo()) }) : '', E.motor === 'webgpu' ? t('Usando a placa de vídeo.') : t('Usando o processador.'),
      E.lenta ? t('Com esta aba escondida a busca fica bem mais lenta neste PC: deixe-a à vista.') : t('Deixe esta página aberta. Você já pode ir conferindo.')].filter(Boolean).join(' ');
}
export function desenha() {
  if (!P) return;
  const S = P.S, el = $('#ia'), n = pendentes().length, com = S.regs.filter((r) => r.ia), feitos = com.length, nada = S.regs.filter(vazio).length;
  const oferta = !E.tem && E.pode && !cfg.semOferta;
  el.hidden = S.etapa > 2 || !S.regs.length || !(oferta || (E.tem && E.estado));
  if (E.tem) document.title = E.estado === 'rodando' ? `(${feitos}/${feitos + n}) TrailCam Cut` : 'TrailCam Cut';
  if (el.hidden) return;
  const b = (acao, nome, prim) => `<button class="btn peq${prim ? ' prim' : ''}" data-ia="${acao}">${nome}</button>`;
  let tit = '', sub = '', bot = '';
  if (oferta) {
    tit = t('Quer que o programa procure os animais para você?');
    sub = t('A detecção automática é opcional: ela sugere o trecho em que aparece um animal, uma pessoa ou um veículo, e você confere. Tudo roda neste computador.') + (E.bytes ? ' ' + t('Download: {n}.', { n: P.fmtMB(E.bytes) }) : '');
    bot = b('instala', t('Instalar a detecção'), 1) + b('dispensa', t('Não, obrigado'));
  } else if (E.estado === 'pergunta') {
    tit = tp(n, 'Procurar animais, pessoas e veículos em {n} vídeo?', 'Procurar animais, pessoas e veículos em {n} vídeos?');
    sub = `${E.ritmo ? t('Tempo neste computador: cerca de {t}.', { t: aprox(tempo()) }) : E.medindo ? t('Medindo quanto tempo leva neste computador…') : ''} ${t('A IA sugere o trecho em que algo aparece e separa os vídeos vazios para você conferir. Quem decide é você.')}`;
    bot = b('comeca', t('Procurar agora'), 1) + b('agoraNao', t('Agora não')) + `<label class="chk small"><input type="checkbox" data-ia-cfg="sempre" ${cfg.sempre ? 'checked' : ''}> ${t('Sempre fazer isso')}</label>`;
  } else if (E.estado === 'depois') { tit = t('Detecção automática'); bot = b('comeca', t('Procurar agora'));   // disse que agora não: fica só o botão, para quando quiser
  } else if (E.estado === 'rodando') {
    tit = t('Procurando: {a} de {b} vídeos', { a: feitos, b: feitos + n }); bot = b('pausa', t('Pausar'));
  } else if (E.estado === 'pausada') {
    tit = tp(n, 'Busca pausada: falta {n} vídeo', 'Busca pausada: faltam {n} vídeos'); sub = E.ritmo ? t('Tempo neste computador: cerca de {t}.', { t: aprox(tempo()) }) : ''; bot = b('comeca', t('Continuar'), 1);
  } else if (E.estado === 'outraAba') { tit = t('A busca está rodando em outra aba do TrailCam Cut.'); sub = t('As sugestões aparecem aqui também.');
  } else if (E.estado === 'outraPasta') { tit = t('A busca parou: esta pasta não está mais aberta no programa.'); bot = b('reabre', t('Continuar'), 1);
  } else if (E.estado === 'semPrograma') { tit = t('A busca parou porque o TrailCam Cut foi fechado.'); sub = t('Abra o programa de novo: a busca continua de onde parou.');
  } else if (E.estado === 'falha') { tit = t('A IA não funcionou neste navegador.'); sub = t('Você pode marcar os vídeos à mão, como sempre. Se quiser, atualize o navegador (Chrome ou Edge) e tente de novo.'); bot = b('denovo', t('Tentar de novo'), 1);
  } else {
    const abertos = com.filter(livre), s = abertos.filter((r) => sugestao(r)).length, er = abertos.length - s - nada;
    tit = s ? tp(s, '{n} sugestão da IA para conferir', '{n} sugestões da IA para conferir') : nada ? tp(nada, '{n} vídeo descartado pela IA para conferir', '{n} vídeos descartados pela IA para conferir') : t('Todas as sugestões da IA foram conferidas');
    sub = [!nada ? '' : s ? tp(nada, 'Em {n} vídeo ela não achou nada: ele já está como descartado, à espera da sua conferência.', 'Em {n} vídeos ela não achou nada: eles já estão como descartados, à espera da sua conferência.')
      : t('Ela não achou animal, pessoa nem veículo. Olhe as fotos e confirme.'), er ? tp(er, '{n} vídeo não pôde ser analisado.', '{n} vídeos não puderam ser analisados.') : '',
      n ? tp(n, '{n} vídeo ainda não foi analisado.', '{n} vídeos ainda não foram analisados.') : ''].filter(Boolean).join(' ');
    bot = (n ? b('comeca', t('Procurar agora'), !nada) : '') + (er ? b('refaz', t('Tentar de novo')) : '');
  }
  const sug = E.tem ? S.regs.filter((r) => sugestao(r)).length : 0, da = ['rodando', 'pausada', 'depois', 'outraAba', 'falha', 'pronta'].includes(E.estado);
  if (nada && da) bot = b('conferir', t('Conferir os descartados'), !sug && E.estado !== 'pausada') + bot;
  if (sug && da) bot = b('conferirSug', t('Conferir as sugestões'), E.estado !== 'pausada') + bot;
  $('#iaTexto').innerHTML = `<b>${tit}</b><p class="mut small" id="iaSub">${sub}</p>`; if (BOTOES !== bot) { BOTOES = bot; $('#iaBotoes').innerHTML = bot; }   // sem redesenhar à toa: o clique não se perde
  $('#iaBarraCaixa').hidden = E.estado !== 'rodando'; $('#iaAjustes').hidden = !E.tem;
  $('#iaPlaca').hidden = E.placa === false;   // este PC não tem placa que sirva: a opção só confundiria
  if (E.estado === 'rodando') barra();
}

async function acao(x) {
  if (x === 'comeca') comeca();
  else if (x === 'agoraNao') para('depois');
  else if (x === 'pausa') { guardaLocal(chavePausa(), true); para('pausada'); P.redesenha(); P.S.regs.forEach((r) => P.atualiza(r.i)); }
  else if (x === 'conferir') P.confere();
  else if (x === 'conferirSug') P.confereSug();
  else if (x === 'reabre') P.reabre();
  else if (x === 'denovo') { E.falhas = 0; E.semPlaca = false; comeca(); }
  else if (x === 'refaz') { P.S.regs.forEach((r) => { if (r.ia && estado(r) === 'erro') { r.ia = null; P.atualiza(r.i); } }); E.tent = {}; comeca(); }
  else if (x === 'dispensa') { cfg.semOferta = true; guardaLocal('ia:cfg', cfg); desenha(); }
  else if (x === 'instala') { try { await P.instala(); } catch (e) { P.toast(e.message, 'err', 8000); } }
}
function mudaAjuste(k, v) {
  if (k === 'antes' || k === 'depois') v = Math.min(60, Math.max(0, Number.isFinite(+v) && v !== '' ? +v : PADRAO[k]));
  if (k === 'nivel' && !NIVEIS[v]) v = PADRAO.nivel;
  cfg[k] = v; guardaLocal('ia:cfg', cfg); E.versao++; mostraAjustes();
  if (k === 'placa') { E.ritmo = null; E.semPlaca = false; guardaLocal('ia:ritmo', null); if (E.estado === 'rodando') { desliga(); liga().then(proximo).catch((e) => falhou(-1, e.message)); } else if (E.estado === 'pergunta') { desliga(); mede(); } }
  P.S.regs.forEach((r) => { if (r.ia) P.atualiza(r.i, true); });
  P.redesenha(); desenha();
}
function mostraAjustes() {
  document.querySelectorAll('#iaAjustes [data-ia-cfg]').forEach((x) => { const v = cfg[x.dataset.iaCfg]; if (x.type === 'checkbox') x.checked = !!v; else x.value = v; });
}

export function inicia(pagina) {
  P = pagina;
  const g = guardado('ia:cfg') || {};   // só os valores conhecidos
  if (NIVEIS[g.nivel]) cfg.nivel = g.nivel;
  if (g.margens !== 2 && g.antes === 3 && g.depois === 5) delete g.antes, delete g.depois;   // era o padrão antigo, guardado junto com outro ajuste: a pessoa não o escolheu
  cfg.margens = 2;
  ['antes', 'depois'].forEach((k) => { if (Number.isFinite(g[k]) && g[k] >= 0 && g[k] <= 60) cfg[k] = g[k]; });
  ['sempre', 'placa', 'semOferta'].forEach((k) => { if (typeof g[k] === 'boolean') cfg[k] = g[k]; });
  const r = guardado('ia:ritmo'); if (r && r.ms > 0) E.ritmo = { motor: String(r.motor), ms: +r.ms };
  mostraAjustes();
  const el = $('#ia');
  el.addEventListener('click', (e) => { const x = e.target.closest('[data-ia]'); if (x) acao(x.dataset.ia); });
  el.addEventListener('change', (e) => { const x = e.target.closest('[data-ia-cfg]'); if (x) mudaAjuste(x.dataset.iaCfg, x.type === 'checkbox' ? x.checked : x.value); });
  // sem sinal por tempo demais (o navegador adormeceu a aba, a placa travou): liga de novo
  setInterval(() => { if (E.estado === 'rodando' && E.w && !E.trava && (E.atual >= 0 || E.frente >= 0 || !E.motor) && Date.now() - E.sinal > 150e3) falhou(E.atual, 'sem sinal'); }, 15e3);
}
