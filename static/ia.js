// Detecção de animais, pessoas e veículos (opcional): a fila, o painel e os ajustes. A IA sugere um trecho por vídeo e separa como "descartado pela IA" o vídeo em que
// não achou nada. Ela vem sempre desligada: só começa quando a pessoa ativa. As duas coisas só valem depois que a pessoa confirma: a IA nunca decide sozinha e nunca muda o que a pessoa marcou. As contas ficam em ia-regra.js e o modelo roda em ia-trabalho.js, tudo neste computador.
import { t, tp } from './i18n.js';
import { temPlaca } from './ia-placa.js';
import { NIVEIS, PADRAO, RITMO, TIPOS, sugere, acha, sugerido, daIa, paraGuardar, leuTudo, mapa, soRepetido } from './ia-regra.js';

const $ = (s) => document.querySelector(s);
export const guardado = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
export const guardaLocal = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch { /* sem storage */ } };

export const cfg = { ...PADRAO };
const E = { tem: false, pode: false, bytes: 0, estado: '', w: null, abrindo: null, motor: '', placa: null, atual: -1, frente: -1, feitos: 0, tent: {}, falhas: 0, semPlaca: false,
  sinal: 0, solta: null, trava: false, ritmo: null, lenta: false, versao: 0, motivo: '', separar: false, novos: 0, olhada: 0, repete: true };   // repete: a regra do lugar repetido, ligada ou desligada em cada pasta
let P = null;   // o que a página empresta: { S, api, atualiza, foto, redesenha, avisaAbas, toast, fmtDur, fmtMB, reabre, mexendo }

const chavePausa = () => `triagem:iapausa:${P.S.pasta}`, chaveFalta = (pasta) => `triagem:ia:${pasta}`, chaveRepete = (pasta) => `triagem:iarepete:${pasta}`;
const livre = (r) => !r.decisao && !r.trechos.length && !r.semIA;   // o que a pessoa já decidiu não precisa da IA (semIA: ela tirou a sugestão com Limpar marcas)
// com "Pessoas e veículos separados" marcado, ela olha também os que a pessoa já aproveitou: só para saber a pasta, sem mudar a decisão
const pendentes = () => P.S.regs.filter((r) => !r.ia && (livre(r) || (E.separar && r.decisao !== 'descartar' && !r.semIA)));

// ------------------------------------------------------------------ o que a página pergunta
function achado(r) {
  if (!r || !r.ia) return null;
  const calado = !!r.ia.repetido && (E.repete || !livre(r)), v = E.versao + (calado ? 'c' : '');
  if (r.ia.v !== v) { r.ia.v = v; r.ia.s = acha(r.ia, r.dur, cfg, calado); }
  return r.ia.s;
}
export const sugestao = (r) => (r && livre(r) ? achado(r) : null);
// A IA ficou em dúvida: o que ela viu é fraco (quase tudo vento) ou passou num instante só. Fica num grupo separado, para conferir depois das sugestões. Continua valendo
// depois da decisão: é assim que o próximo vídeo vem do mesmo grupo.
export const duvida = (r) => !!achado(r)?.duvida;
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
export const paraSeparar = () => ({ pode: E.tem || P.S.regs.some((r) => r.ia), faltam: E.tem ? pendentes().length : 0, olhando: E.estado === 'rodando', comeca: ['', 'desligada', 'pausada', 'pronta', 'falha'].includes(E.estado) });
export function separar(sim) { E.separar = sim; desenha(); }
export const procura = () => acao(E.estado === 'falha' ? 'denovo' : 'comeca');
// "Descartado pela IA": o vídeo foi lido até o fim e nada apareceu. É só um jeito de mostrar, calculado na hora: não vai para as marcas da pessoa.
export const vazio = (r) => E.tem && !!r && !!r.ia && livre(r) && !sugestao(r) && leuTudo(r.ia, r.dur);
export const repetido = (r) => vazio(r) && !!r.ia.repetido;   // o que ela viu está sempre no mesmo lugar, em muitos vídeos: folha, galho
export const vento = (r) => vazio(r) && !r.ia.repetido && !!r.ia.forca && !!sugere(r.ia, r.dur, cfg);   // viu algo, mas a cena toda se mexia igual
export function estado(r) {
  if (!E.tem || !livre(r)) return '';
  if (E.estado === 'rodando' && (r.i === E.atual || r.i === E.frente)) return 'analisando';
  if (r.ia) return sugestao(r) ? (duvida(r) ? 'duvida' : oQueTem(r).includes('animal') ? 'achou' : 'gente') : vazio(r) ? 'nada' : 'erro';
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
  return ['achou', 'gente', 'duvida'].includes(e) ? rotulo(r) : { fila: t('IA: na fila'), analisando: t('IA: analisando…'), nada: t('Descartado pela IA'), erro: t('IA: não foi possível analisar') }[e] || '';
}

// ------------------------------------------------------------------ a IA acertou? (o resumo do fim da exportação e o botão que corrige)
// O que ela encontrou: 'animal', 'pessoa', 'veiculo' ou 'nada'. Com animal junto, vale o animal, como nas pastas separadas. '' = não olhou, ou não leu até o fim.
export function encontrou(r) {
  const s = achado(r); return s ? TIPOS.find((x) => s.tipos.includes(x)) : r?.ia && leuTudo(r.ia, r.dur) ? 'nada' : '';
}
// O texto do botão que corrige. Continua aparecendo depois da decisão, porque é ao rever o vídeo que a pessoa nota o engano.
export function rotulo(r) {
  const x = encontrou(r); if (r.viu && r.viu !== x) return t('Corrigido: {o}', { o: nomeDe(r.viu) });
  return x ? t(duvida(r) ? 'IA em dúvida: {o}' : 'IA: {o}', { o: x === 'nada' ? nomeDe(x) : tipos(r) }) : '';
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

// ------------------------------------------------------------------ lugar repetido (30/12/2026; as contas em ia-regra.js)
// O vídeo em que a IA só viu coisas que se repetem no mesmo lugar, em muitos vídeos da pasta, sai das sugestões e vai para os descartados pela IA, à espera da
// conferência. Só dá para saber olhando a pasta inteira: a conta é refeita ao abrir, a cada 25 vídeos analisados e no fim da busca. Nunca muda um vídeo que a pessoa já
// decidiu, nem o que ela está vendo agora (senão "Confirmar" viraria descarte debaixo do dedo dela). Em pedaços de 12 ms, para a tela não travar.
// Em ceva e ponto de água os bichos param sempre no mesmo ponto: lá a pessoa desliga a regra (mudaRepete), só naquela pasta, e as sugestões voltam na hora.
const CADA = 25, respira = () => new Promise((ok) => { const c = new MessageChannel(); c.port1.onmessage = ok; c.port2.postMessage(0); });   // setTimeout quase para com a aba escondida
async function olhaLugares(sozinha = false) {   // sozinha: no meio da busca, sem a pessoa ter mexido em nada
  const id = P.S.id, vez = ++E.olhada, repete = E.repete ? mapa(P.S.regs.filter((r) => r.ia)) : null, mudou = []; let t0 = performance.now(); E.novos = 0;
  for (const r of P.S.regs) {
    if (performance.now() - t0 > 12) { await respira(); if (P.S.id !== id || E.olhada !== vez) break; t0 = performance.now(); }
    if (!r.ia || !livre(r) || P.mexendo(r.i)) continue;
    const novo = repete && leuTudo(r.ia, r.dur) && sugere(r.ia, r.dur, cfg) ? soRepetido(r.ia, r.dur, cfg, repete) : null;
    if (String(novo) === String(r.ia.repetido || null)) continue;
    if (novo) r.ia.repetido = novo; else delete r.ia.repetido;
    mudou.push(r);
  }
  if (P.S.id !== id || !mudou.length) return;   // outra pasta: os vídeos de lá é que valem
  salva(mudou); mudou.forEach((r) => P.atualiza(r.i, true)); P.redesenha(sozinha); desenha();
}
function mudaRepete(sim) { E.repete = sim; guardaRepete(); mostraAjustes(); P.redesenha(); desenha(); olhaLugares(); }
function guardaRepete() {   // no triagem.json, com as marcas: vale em qualquer navegador. Se não der para gravar (cartão protegido), fica neste
  const pasta = P.S.pasta, repetidos = E.repete, local = () => guardaLocal(chaveRepete(pasta), repetidos);
  P.avisaAbas({ id: P.S.id, ia: {}, repete: repetidos });
  return P.api('/api/ia', { pasta, ia: {}, repetidos }).then((j) => { if (j.ok) guardaLocal(chaveRepete(pasta), null); else local(); }).catch(local);
}

// ------------------------------------------------------------------ motor (o trabalhador fora da tela)
function desliga() {
  if (E.w) E.w.terminate();
  Object.assign(E, { w: null, abrindo: null, motor: '', atual: -1, frente: -1 });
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
async function termina() {
  desliga(); if (E.solta) E.solta();
  E.estado = 'pronta'; desenha(); P.redesenha(true);
  const id = P.S.id; await olhaLugares(true); if (P.S.id !== id || E.estado !== 'pronta') return;
  const d = P.S.regs.filter((r) => sugestao(r) && duvida(r)).length, n = P.S.regs.filter((r) => sugestao(r)).length - d;
  const k = P.S.regs.filter(vazio).length;
  if (!n && !k && !d) P.toast(t('Busca pronta'), 'ok'); else P.toast(tp(n, 'Busca pronta: {n} sugestão da IA para conferir', 'Busca pronta: {n} sugestões da IA para conferir') + (d ? ' · ' + t('{n} em dúvida', { n: d }) : '') + (k ? ' · ' + tp(k, '{n} descartado pela IA', '{n} descartados pela IA') : ''), 'ok', 6000);
}
function para(novo) {   // pausar, trocar de pasta ou desistir: o vídeo do meio volta para a fila
  desliga(); if (E.solta) E.solta();
  E.estado = novo; desenha();
}

function recebe(d) {
  if (d.i < 0 && d.tipo !== 'motor') return;
  const r = P.S.regs[d.i];
  if (d.tipo === 'andamento') { if (d.i === (E.frente >= 0 ? E.frente : E.atual)) { E.feitos = d.feitos; barra(); } return; }
  if (d.tipo === 'outraPasta') { para('outraPasta'); return; }
  if (d.tipo === 'motor') { falhou(d.i, d.erro); return; }
  if (!r || (d.i !== E.atual && d.i !== E.frente)) return;
  if (d.tipo === 'rede') { caiu(d.i); return; }
  if (E.atual === d.i) E.atual = -1; else E.frente = -1;
  if (d.tipo === 'resultado') {
    r.ia = { ...d.ia, erro: false, ...(livre(r) ? {} : { depois: true }) };
    // só parte do vídeo pôde ser lida: sem um achado seguro nela, não dá para dizer que não há animal
    if ((!d.inteiro || !leuTudo(r.ia, r.dur)) && !acha(r.ia, r.dur, { ...cfg, nivel: 'baixa' })) r.ia.erro = true;
    const ms = d.ms / d.feitos;
    if (document.hidden && E.ritmo && ms > 2.5 * E.ritmo.ms) E.lenta = true; else guardaRitmo(ms);
    E.falhas = 0;
  } else r.ia = { n: 0, erro: true };   // um vídeo com defeito não para a fila
  salva([r]); P.atualiza(d.i); P.redesenha(true); if (++E.novos >= CADA) olhaLugares(true); proximo();
}
async function caiu(i) {   // a ligação com o programa caiu no meio do vídeo
  larga(i);
  const vivo = await P.api('/api/leitura').then(() => true).catch(() => false);
  if (E.estado !== 'rodando') return;
  if (vivo) {
    E.tent[i] = (E.tent[i] || 0) + 1;
    if (E.tent[i] > 2) { const r = P.S.regs[i]; r.ia = { n: 0, erro: true }; salva([r]); P.atualiza(i); P.redesenha(true); }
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
  const era = E.motor; desliga(); E.falhas++; E.motivo = erro || '';
  if (era !== 'wasm' && E.falhas >= 2) E.semPlaca = true;
  if (E.falhas > 4) { para('falha'); P.redesenha(); return; }
  setTimeout(() => { if (E.estado === 'rodando') liga().then(proximo).catch((e) => falhou(-1, e.message)); }, 1000 * E.falhas);
}

// ------------------------------------------------------------------ guardar
function salva(L) {
  const pasta = P.S.pasta, ia = {}; L.forEach((r) => { ia[r.nome] = paraGuardar(r.ia, r.tamanho, r.mod); });
  if (!L.length) return Promise.resolve();
  P.avisaAbas({ id: P.S.id, ia, repete: E.repete });
  const local = () => guardaLocal(chaveFalta(pasta), { ...(guardado(chaveFalta(pasta)) || {}), ...ia });   // cartão protegido: fica no navegador, como as marcas
  return P.api('/api/ia', { pasta, ia }).then((j) => { if (!j.ok) local(); else if (guardado(chaveFalta(pasta)) && P.S.pasta === pasta) { if (L.length >= P.S.regs.filter((r) => r.ia).length) guardaLocal(chaveFalta(pasta), null); else return reenvia(); } }).catch(local);
}
export const reenvia = async () => { if (!E.repete) await guardaRepete(); await salva(P.S.regs.filter((r) => r.ia)); };   // a pessoa mudou a pasta de salvar
export function deOutraAba(ia, repete) {
  if (typeof repete === 'boolean' && repete !== E.repete) { E.repete = repete; mostraAjustes(); }
  P.S.regs.forEach((r) => { const x = ia[r.nome] && daIa(ia[r.nome], r.tamanho, r.mod); if (x) { if (r.ia && P.mexendo(r.i)) x.repetido = r.ia.repetido; r.ia = x; P.atualiza(r.i); } });
  if (E.tem && !E.estado) E.estado = 'pronta';
  P.redesenha(true); desenha();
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
// Com a IA desligada, nada dela roda (nem para medir o tempo): a página só pergunta ao navegador se há placa de vídeo, para avisar quem vai esperar mais.
async function vePlaca() { if (E.placa === null) { E.placa = await temPlaca(); desenha(); } }

// ------------------------------------------------------------------ a página avisa
export async function abriu(doDisco, ajustes) {   // pasta nova na tela
  const S = P.S, id = S.id;
  para(''); E.tent = {}; E.falhas = 0; E.motivo = ''; E.lenta = false;
  const soAqui = guardado(chaveRepete(S.pasta)); E.repete = typeof soAqui === 'boolean' ? soAqui : ajustes?.repetidos !== false; mostraAjustes();
  const local = guardado(chaveFalta(S.pasta)) || {}, tudo = { ...(doDisco || {}), ...local };
  // antes de perguntar ao programa se a detecção está instalada: assim cada quadro já pede a foto certa, uma vez só
  S.regs.forEach((r) => { r.ia = daIa(Object.hasOwn(tudo, r.nome) ? tudo[r.nome] : null, r.tamanho, r.mod); P.foto(r); });
  Object.assign(E, await P.api('/api/ia').catch(() => ({})));
  if (S.id !== id) return;
  document.body.classList.toggle('tem-ia', E.tem);
  if (!E.tem) { desenha(); return; }
  S.regs.forEach((r) => { if (r.ia) P.atualiza(r.i, true); });   // a tela Registros já podia estar aberta, com os quadros desenhados sem as sugestões
  if (typeof soAqui === 'boolean') guardaRepete();
  if (Object.keys(local).length) reenvia();
  olhaLugares();
  const ja = S.regs.some((r) => r.ia);
  if (!pendentes().length) E.estado = ja ? 'pronta' : '';
  else if (guardado(chavePausa())) E.estado = 'pausada';
  else if (cfg.sempre || ja) { comeca(); return; }   // já tinha começado: continua de onde parou, só com os vídeos novos ou alterados
  else { E.estado = 'desligada'; vePlaca(); }   // o padrão, por pedido do usuário (30/12/2026)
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
      E.lenta ? t('Com esta aba escondida a busca fica bem mais lenta neste PC: deixe-a à vista.') : S.etapa === 1 ? t('Você já pode ir para Registros. A busca continua, só não feche esta página.') : t('Deixe esta página aberta. Você já pode ir conferindo.')].filter(Boolean).join(' ');
}
export function desenha() {
  if (!P) return;
  const S = P.S, el = $('#ia'), n = pendentes().length, com = S.regs.filter((r) => r.ia), feitos = com.length, nada = S.regs.filter(vazio).length;
  const oferta = !E.tem && E.pode && !cfg.semOferta;
  el.hidden = S.etapa > 2 || !S.regs.length || !(oferta || (E.tem && E.estado));
  if (E.tem) document.title = E.estado === 'rodando' ? `(${feitos}/${feitos + n}) TrailCam Cut` : 'TrailCam Cut';
  if (el.hidden) return;
  const b = (acao, nome, prim) => `<button class="btn peq${prim ? ' prim' : ''}" data-ia="${acao}">${nome}</button>`;
  const placa = t('Recomendamos um computador com placa de vídeo: sem ela, a análise demora bem mais.') + (E.placa === false ? ' ' + t('O navegador não encontrou placa de vídeo neste computador.') : '');
  const sug = E.tem ? S.regs.filter((r) => sugestao(r)).length : 0, duv = E.tem ? S.regs.filter((r) => sugestao(r) && duvida(r)).length : 0;
  const er = com.filter(livre).length - sug - nada;
  let tit = '', sub = '', bot = '';
  if (oferta) {
    tit = t('Quer que o programa procure os animais para você?');
    sub = t('A detecção automática é opcional: ela sugere o trecho em que aparece um animal, uma pessoa ou um veículo, e você confere. Tudo roda neste computador.') + ' ' + placa + (E.bytes ? ' ' + t('Download: {n}.', { n: P.fmtMB(E.bytes) }) : '');
    bot = b('instala', t('Instalar a detecção'), 1) + b('dispensa', t('Não, obrigado'));
  } else if (E.estado === 'desligada') {
    tit = t('Quer ajuda da IA para achar os animais?');
    sub = [t('A IA está desligada. Se você ativar, ela mostra onde há animal, pessoa ou veículo e separa os vídeos vazios. Quem decide é você.'), placa,
      E.ritmo ? t('Tempo neste computador: cerca de {t}.', { t: aprox(tempo()) }) : ''].filter(Boolean).join(' ');
    bot = b('comeca', t('Ativar a IA'), 1);   // "Ativar sempre" fica só nos Ajustes
  } else if (E.estado === 'rodando') {
    tit = t('Procurando: {a} de {b} vídeos', { a: feitos, b: feitos + n }); bot = b('pausa', t('Pausar'));
  } else if (E.estado === 'pausada') {
    tit = tp(n, 'Busca pausada: falta {n} vídeo', 'Busca pausada: faltam {n} vídeos'); sub = E.ritmo ? t('Tempo neste computador: cerca de {t}.', { t: aprox(tempo()) }) : ''; bot = b('comeca', t('Continuar'), 1);
  } else if (E.estado === 'outraAba') { tit = t('A busca está rodando em outra aba do TrailCam Cut.'); sub = t('As sugestões aparecem aqui também.');
  } else if (E.estado === 'outraPasta') { tit = t('A busca parou: esta pasta não está mais aberta no programa.'); bot = b('reabre', t('Continuar'), 1);
  } else if (E.estado === 'semPrograma') { tit = t('A busca parou porque o TrailCam Cut foi fechado.'); sub = t('Abra o programa de novo: a busca continua de onde parou.');
  } else if (E.estado === 'falha') { tit = t('A IA não funcionou neste navegador.'); sub = t('Você pode marcar os vídeos à mão, como sempre. Se quiser, atualize o navegador (Chrome ou Edge) e tente de novo.'); bot = b('denovo', t('Tentar de novo'), 1);
  } else {
    const s = sug;
    tit = s > duv ? tp(s - duv, '{n} sugestão da IA para conferir', '{n} sugestões da IA para conferir') : duv ? tp(duv, '{n} vídeo em que a IA ficou em dúvida', '{n} vídeos em que a IA ficou em dúvida') : nada ? tp(nada, '{n} vídeo descartado pela IA para conferir', '{n} vídeos descartados pela IA para conferir') : t('Todas as sugestões da IA foram conferidas');
    sub = [!duv ? '' : s > duv ? tp(duv, 'Em {n} vídeo ela ficou em dúvida: confira com atenção, depois das sugestões.', 'Em {n} vídeos ela ficou em dúvida: confira com atenção, depois das sugestões.') : t('O que ela viu é fraco ou passou rápido demais. Olhe com atenção.'),
      !nada ? '' : s ? tp(nada, 'Em {n} vídeo ela não achou nada: ele já está como descartado, à espera da sua conferência.', 'Em {n} vídeos ela não achou nada: eles já estão como descartados, à espera da sua conferência.')
      : t('Ela não achou animal, pessoa nem veículo. Confira antes de descartar.'), er ? tp(er, '{n} vídeo não pôde ser analisado.', '{n} vídeos não puderam ser analisados.') : '',
      n ? tp(n, '{n} vídeo ainda não foi analisado.', '{n} vídeos ainda não foram analisados.') : ''].filter(Boolean).join(' ');
    bot = (n ? b('comeca', t('Procurar agora'), !nada) : '') + (er ? b('refaz', t('Tentar de novo')) : '');
  }
  const da = ['rodando', 'pausada', 'desligada', 'outraAba', 'falha', 'pronta'].includes(E.estado);
  // o que a regra do lugar repetido fez nesta pasta, com o botão para desligar: numa ceva ou num ponto de água ela esconderia bichos
  const calados = S.regs.filter(repetido).length;
  if (S.etapa !== 1 && feitos && ['pausada', 'pronta'].includes(E.estado) && (calados || !E.repete)) {
    sub += ' ' + (E.repete ? tp(calados, 'Em {n} vídeo, ela ignorou o que se repete no mesmo lugar, como folha ou galho. É ceva ou ponto de água? Então não ignore.', 'Em {n} vídeos, ela ignorou o que se repete no mesmo lugar, como folha ou galho. É ceva ou ponto de água? Então não ignore.') : t('Nesta pasta, o que se repete no mesmo lugar não é ignorado.'));
    bot += b('repete', E.repete ? t('Não ignorar o que se repete (ceva, água)') : t('Ignorar o que se repete'));
  }
  // Na tela 1 a tarefa é escolher a pasta e ligar a IA (reunião de 30/12/2026): conferir é da tela 2. Aqui, só no fim, um botão e os três números.
  if (S.etapa === 1) {
    if (E.estado === 'pronta' && (sug || nada)) {
      if (!n) tit = t('A IA terminou a busca');
      sub = [[[sug - duv, '{n} com sugestão'], [duv, '{n} em dúvida'], [nada, '{n} em que a IA não achou nada']].filter(([q]) => q).map(([q, x]) => t(x, { n: q })).join(', ') + '.', t('Você confere e decide cada um.'),
        er ? tp(er, '{n} vídeo não pôde ser analisado.', '{n} vídeos não puderam ser analisados.') : '', n ? tp(n, '{n} vídeo ainda não foi analisado.', '{n} vídeos ainda não foram analisados.') : ''].filter(Boolean).join(' ');
      bot = b('ver', t('Ver o que a IA achou'), 1) + bot;
    }
  } else if (da) {   // Um botão para o que ela achou (as dúvidas vêm nele, na ordem da gravação) e um para os descartados (reunião de 30/12/2026). Sem número: ele mudaria a toda hora
    if (nada) bot = b('conferir', t('Conferir os descartados pela IA'), !sug && E.estado !== 'pausada') + bot;
    if (sug) bot = (sug > duv ? b('conferirSug', t('Ver o que a IA achou'), E.estado !== 'pausada') : b('conferirDuv', t('Conferir as dúvidas'), E.estado !== 'pausada')) + bot;
  }
  $('#iaTexto').innerHTML = `<b>${tit}</b><p class="mut small" id="iaSub">${sub}</p>`; if (BOTOES !== bot) {   // sem redesenhar à toa: o clique não se perde
    const foco = document.activeElement?.closest?.('#iaBotoes [data-ia]')?.dataset.ia; BOTOES = bot; $('#iaBotoes').innerHTML = bot;
    if (foco) ($(`#iaBotoes [data-ia=${foco}]`) || $(`#iaBotoes [data-ia=${{ pausa: 'comeca', comeca: 'pausa' }[foco]}]`) || $('#iaBotoes [data-ia]'))?.focus({ preventScroll: true });   // Pausar vira Continuar: o teclado continua no mesmo lugar
  }
  $('#iaBarraCaixa').hidden = E.estado !== 'rodando'; $('#iaAjustes').hidden = !E.tem;
  $('#iaPlaca').hidden = E.placa === false;   // este PC não tem placa que sirva: a opção só confundiria
  if (E.estado === 'rodando') barra();
}

async function acao(x) {
  if (x === 'comeca') comeca();
  else if (x === 'pausa') { guardaLocal(chavePausa(), true); para('pausada'); P.redesenha(); P.S.regs.forEach((r) => P.atualiza(r.i)); }
  else if (x === 'repete') mudaRepete(!E.repete);
  else if (x === 'conferir') P.confere();
  else if (x === 'ver') { const L = P.S.regs.filter((r) => sugestao(r)); if (L.length) P.confereSug(L.every(duvida)); else P.confere(); }   // o primeiro grupo que ainda falta
  else if (x === 'conferirSug' || x === 'conferirDuv') P.confereSug(x === 'conferirDuv');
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
  if (k === 'placa') { E.ritmo = null; E.semPlaca = false; guardaLocal('ia:ritmo', null); if (E.estado === 'rodando') { desliga(); liga().then(proximo).catch((e) => falhou(-1, e.message)); } }
  P.S.regs.forEach((r) => { if (r.ia) P.atualiza(r.i, true); });
  P.redesenha(); desenha(); if (k === 'nivel') olhaLugares();
}
function mostraAjustes() {
  document.querySelectorAll('#iaAjustes [data-ia-cfg]').forEach((x) => { const v = cfg[x.dataset.iaCfg]; if (x.type === 'checkbox') x.checked = !!v; else x.value = v; });
  $('#iaRepete').checked = E.repete;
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
  el.addEventListener('change', (e) => { if (e.target.id === 'iaRepete') { mudaRepete(e.target.checked); return; } const x = e.target.closest('[data-ia-cfg]'); if (x) mudaAjuste(x.dataset.iaCfg, x.type === 'checkbox' ? x.checked : x.value); });
  // sem sinal por tempo demais (o navegador adormeceu a aba, a placa travou): liga de novo
  setInterval(() => { if (E.estado === 'rodando' && E.w && !E.trava && (E.atual >= 0 || E.frente >= 0 || !E.motor) && Date.now() - E.sinal > 150e3) falhou(E.atual, 'sem sinal'); }, 15e3);
}
