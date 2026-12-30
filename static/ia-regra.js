// Detecção de animais, pessoas e veículos: só as contas (sem tela e sem rede), usadas pela página, pelo ia-trabalho.js e pelos testes.
export const MODELO = 'apa-rtdetr-c-3';   // muda quando o modelo ou a conta mudarem: os resultados antigos são refeitos
export const LADO = 640, RITMO = 4;       // quadro que o modelo pede e quadros por segundo de vídeo
export const G = 160;                     // o movimento é medido em blocos de 4 x 4 pontos (160 x 160)
const JANELA = 11;                        // quadros para trás em que o movimento ainda conta (quase 3 s): o animal que acabou de parar
const MEXEU = 8, PARTE = 0.06;            // um bloco mudou mais que isto; e mudaram pelo menos 6% dos blocos dentro da caixa
export const MINIMA = 0.2;                // abaixo disto a detecção nem é guardada
const PAUSA = 8, PASSEIO = 0.15;           // a mesma coisa pode sumir por 2 s; e só é um bicho que parou se antes saiu do lugar (15% do tamanho dela)
const SOZINHO = 80, SEGUIDOS = 8, MEDIA = 30;   // um quadro só, mas muito certo, vale (animal que passa correndo); e certeza baixa vale se durar 2 s seguidos se mexendo (animal pequeno)
// Lugar repetido: tantos vídeos com algo parado ali, com 24 h ou mais entre o primeiro e o último; quanto as caixas precisam coincidir (mais, se apareceu em menos
// de 4 quadros); e em que parte dos quadros. Coisa grande (15% da imagem) ou com 85% de certeza nunca é ignorada, e um quadro só com 70% em outro lugar já basta.
// `duvida`: o vídeo sai dos avisos, mas algo com 50% ou mais apareceu também em outro lugar ("olhe bem" na conferência).
const REPETE = { videos: 8, periodo: 86400, iguais: 0.45, curta: 4, iguaisCurta: 0.65, parte: 0.7, grande: 0.15, segura: 0.85, sobra: 70, duvida: 50, forma: 0.6 };
// Movimento próprio (30/12/2026): no vento a imagem inteira treme, e a folha passa por bicho. Vale quanto a caixa mudou comparada com o que está em volta dela: certeza
// vezes esse número. De `lista` em diante é sugestão; de `duvida` em diante, dúvida; abaixo, descartado (menos com 85% de certeza: `segura`). `raio`: certeza e força do
// bicho que passa num instante só. `pessoa`: certeza para dizer "pessoa", e só do que se mexeu por conta própria. `amostra`: imagens que fazem o fundo; `bloco`: de quantos em quantos quadros a conta é feita, para um
// vídeo longo não encher a memória; `poucos`: vídeo mais curto que 3 s não tem fundo para comparar. Medido em 745 vídeos, com 81 bichos e pessoas.
const PROPRIO = { lista: 1.4, duvida: 1, segura: 0.85, raio: [0.3, 4], pessoa: 70, amostra: 40, bloco: 600, poucos: 12 };
const PARTE_NOME = 0.15;                  // um tipo entra no nome da sugestão se apareceu em pelo menos 15% dos quadros do tipo principal

// Sensibilidade: certeza que basta onde algo se mexeu, certeza exigida onde nada se mexeu (toco, galho, sombra) e quantos quadros próximos.
export const NIVEIS = { baixa: [55, 95, 2], alta: [40, 90, 2], maxima: [25, 85, 1] };
export const PADRAO = { nivel: 'alta', antes: 1, depois: 2, sempre: false, placa: true };   // segundos antes e depois do animal: escolha do usuário em 26/12/2026 (eram 3 e 5)

// Cinza em blocos de 4 x 4, a partir do quadro RGB do vídeo.
export function cinza(rgb, sai = new Int16Array(G * G)) {
  for (let y = 0, k = 0; y < G; y++) {
    for (let x = 0; x < G; x++, k++) {
      let s = 0;
      for (let j = 0; j < 4; j++) for (let i = 0, p = 3 * ((y * 4 + j) * LADO + x * 4); i < 4; i++, p += 3) s += (rgb[p] * 2 + rgb[p + 1] * 5 + rgb[p + 2]) >> 3;
      sai[k] = s >> 4;
    }
  }
  return sai;
}

// Onde a imagem mudou entre dois quadros. A mudança do meio (mediana) é descontada: nuvem ou luz da câmera clareando tudo não é movimento.
export function mexido(antes, agora) {
  const conta = new Uint32Array(511), m = new Uint8Array(G * G);
  for (let k = 0; k < m.length; k++) conta[agora[k] - antes[k] + 255]++;
  let meio = 0, soma = 0;
  while ((soma += conta[meio]) * 2 < m.length) meio++;
  meio -= 255;
  for (let k = 0; k < m.length; k++) m[k] = Math.abs(agora[k] - antes[k] - meio) > MEXEU ? 1 : 0;
  return m;
}

// Alguma coisa se mexeu dentro da caixa (x0, y0, x1, y1 de 0 a 1), em algum destes quadros?
export function mexeuNaCaixa([x0, y0, x1, y1], mapas) {
  const c = (v) => Math.floor(Math.min(0.9999, Math.max(0, v)) * G), a = c(x0), b = c(y0), d = c(x1), e = c(y1), precisa = PARTE * (d - a + 1) * (e - b + 1);
  for (let n = mapas.length - 1; n >= 0; n--) {
    let s = 0;
    for (let y = b; y <= e; y++) for (let x = a, k = y * G + a; x <= d; x++, k++) s += mapas[n][k];
    if (s >= precisa) return true;
  }
  return false;
}

// Resposta do modelo -> caixas da maior certeza para a menor: [certeza, x0, y0, x1, y1, tipo]. Quando o modelo dá dois nomes para a mesma coisa
// (animal 0,40 e pessoa 0,70 na mesma caixa), fica só o nome com mais certeza.
export const TIPOS = ['animal', 'pessoa', 'veiculo'];   // na ordem do modelo: 0, 1, 2
export function caixas(d) {
  const L = [], fica = [];
  for (let k = 0; k + 5 < d.length; k += 6) if (d[k + 4] >= MINIMA && TIPOS[d[k + 5]]) L.push([d[k + 4], d[k] - d[k + 2] / 2, d[k + 1] - d[k + 3] / 2, d[k] + d[k + 2] / 2, d[k + 1] + d[k + 3] / 2, d[k + 5]]);
  L.sort((a, b) => b[0] - a[0]);
  for (const c of L) if (!fica.some((x) => mesma(x, c))) fica.push(c);
  return fica;
}
// Quanto duas caixas estão uma em cima da outra: de 0 (separadas) a 1 (a mesma).
function juntas(a, b) {
  const w = Math.min(a[3], b[3]) - Math.max(a[1], b[1]), h = Math.min(a[4], b[4]) - Math.max(a[2], b[2]), area = (c) => (c[3] - c[1]) * (c[4] - c[2]);
  return w <= 0 || h <= 0 ? 0 : w * h / (area(a) + area(b) - w * h);
}
const mesma = (a, b) => juntas(a, b) > 0.6;

const dois = (c) => String(Math.min(99, Math.round(c * 100))).padStart(2, '0');

// Segue cada caixa de um quadro para o outro, pelo lugar em que está. `andou` = saiu do lugar, com a certeza que tinha andando: o animal que anda
// e depois para continua sendo o animal enquanto estiver ali. O toco com uma folha balançando na frente não sai do lugar, e por isso fica de fora.
function trilhas(quadros) {
  const todas = []; let abertas = [];
  quadros.forEach((L, i) => {
    abertas = abertas.filter((x) => i - x.fim <= PAUSA); const livres = new Set(abertas);
    for (const c of L) {
      let x = null, melhor = 0.3;
      for (const o of livres) { const v = juntas(o.ultima, c); if (v > melhor) { melhor = v; x = o; } }
      if (x) livres.delete(x); else { x = { caixas: [] }; todas.push(x); abertas.push(x); }
      x.caixas.push([i, c]); x.ultima = c; x.fim = i;
    }
  });
  for (const x of todas) {
    const vivas = x.caixas.map(([, c]) => c).filter((c) => c[6]), lado = (c) => Math.max(0.02, Math.min(c[3] - c[1], c[4] - c[2]));
    x.certeza = vivas.map((c) => c[0]).sort((a, b) => b - a)[1] || 0;   // a segunda maior: um quadro sozinho não basta
    const vao = (a, b) => (Math.max(...vivas.map((c) => c[a] + c[b])) - Math.min(...vivas.map((c) => c[a] + c[b]))) / 2;
    x.andou = x.certeza > 0 && Math.hypot(vao(1, 3), vao(2, 4)) >= PASSEIO * Math.max(...vivas.map(lado));
  }
  return todas;
}
// Caixas de cada quadro, [certeza, x0, y0, x1, y1, tipo, algo se mexeu nela?] -> { n: quadros, animal: [m, p], pessoa: [m, p], veiculo: [m, p] }, só com os
// tipos que apareceram. São 2 algarismos por quadro (certeza de 00 a 99): m = a melhor caixa em que algo se mexeu (ou de um animal que andou e parou),
// p = a melhor caixa de todas.
export function notas(quadros, todas = trilhas(quadros)) {
  const r = { n: quadros.length }, seguidas = todas.filter((x) => x.andou);
  TIPOS.forEach((nome, tipo) => {
    const m = quadros.map((L) => Math.max(0, ...L.filter((c) => c[5] === tipo && c[6]).map((c) => c[0]))), p = quadros.map((L) => Math.max(0, ...L.filter((c) => c[5] === tipo).map((c) => c[0])));
    for (const x of seguidas) for (const [i, c] of x.caixas) if (c[5] === tipo) m[i] = Math.max(m[i], Math.min(c[0], x.certeza));
    if (p.some((v) => v)) r[nome] = [m, p].map((v) => v.map(dois).join(''));
  });
  return r;
}

// Lugar repetido (30/12/2026, pedido do usuário): folha, galho e lixo boiando enganam o modelo sempre no mesmo lugar da imagem, em muitos vídeos da pasta. Para
// saber disso é preciso guardar onde cada coisa apareceu. `onde` é uma lista de textos:
//   [0] os lugares em que algo ficou parado neste vídeo: 12 algarismos cada um (x0, y0, x1, y1, em milésimos da imagem);
//   [1] por quadro, a melhor certeza do que nunca é ignorado (coisa grande, muito certa, ou fraca e curta demais para valer sozinha);
//   [2...] uma coisa em cada texto: "primeiro quadro, certezas por quadro, formas que a caixa teve * em quantos quadros". O galho que balança muda de forma.
const area = (c) => (c[3] - c[1]) * (c[4] - c[2]), mil = (c) => c.slice(1, 5).map((v) => String(Math.min(999, Math.max(0, Math.round(v * 1000)))).padStart(3, '0')).join('');
const lida = (s, k = 0) => [0, ...[0, 3, 6, 9].map((j) => +s.substr(k + j, 3) / 1000)];
export function lugares(quadros, todas = trilhas(quadros)) {
  const resto = new Array(quadros.length).fill(0), outras = []; let paradas = '';
  for (const x of todas) {
    const C = x.caixas.map(([, c]) => c), tipica = [0, 1, 2, 3, 4].map((k) => C.map((c) => c[k]).sort((a, b) => a - b)[C.length >> 1]), grande = area(tipica) > REPETE.grande;
    const vao = (a, b) => (Math.max(...C.map((c) => c[a] + c[b])) - Math.min(...C.map((c) => c[a] + c[b]))) / 2, lado = Math.max(0.02, Math.min(tipica[3] - tipica[1], tipica[4] - tipica[2]));
    if (C.length >= REPETE.curta && !grande && Math.hypot(vao(1, 3), vao(2, 4)) < lado / 2) paradas += mil(tipica);
    const m = x.caixas.map(([i, c]) => [i, Math.max(c[6] || c[0] >= REPETE.segura ? c[0] : 0, x.andou ? Math.min(c[0], x.certeza) : 0)]).filter(([, v]) => v > 0), melhor = Math.max(0, ...m.map(([, v]) => v));
    if (!melhor) continue;   // nada se mexeu ali: não vira sugestão, e só conta como lugar
    if (grande || C.some((c) => c[0] >= REPETE.segura) || melhor < MINIMA + 0.05 || (melhor < 0.4 && m.length < 4)) { for (const [i, v] of m) resto[i] = Math.max(resto[i], v); continue; }
    const formas = [], ini = m[0][0], v = new Array(m.at(-1)[0] - ini + 1).fill(0); for (const [i, w] of m) v[i - ini] = w;
    for (const c of C) {
      let f = null, q = REPETE.forma; for (const o of formas) { const w = juntas(o.c, c); if (w > q) { q = w; f = o; } }
      if (f) f.n++; else formas.push({ c, n: 1 });
    }
    outras.push(`${ini} ${v.map(dois).join('')} ${formas.map((f) => `${mil(f.c)}*${f.n}`).join(' ')}`);
  }
  return [paradas, resto.map(dois).join(''), ...outras];
}
// Os lugares em que algo ficou parado em vários vídeos da pasta. L = [{ ia, mod }], mod = data do vídeo em segundos. Devolve (caixa, quanto coincide) => repete ali?
export function mapa(L) {
  const T = []; L.forEach(({ ia, mod }, v) => { const s = ia?.onde?.[0] || ''; for (let k = 0; k < s.length; k += 12) T.push([lida(s, k), v, mod]); });
  const X = (c) => c[1] + c[3], acha = (x) => { let a = 0, b = T.length; while (a < b) { const k = (a + b) >> 1; if (X(T[k][0]) < x) a = k + 1; else b = k; } return a; };
  T.sort((a, b) => X(a[0]) - X(b[0]));
  return (c, quanto) => {
    const alcance = 2 * (c[3] - c[1]), vistos = new Set(); let de = Infinity, ate = -Infinity;   // mais longe que isto, não coincidem
    for (let k = acha(X(c) - alcance); k < T.length && X(T[k][0]) <= X(c) + alcance; k++) {
      if (juntas(T[k][0], c) < quanto) continue;
      vistos.add(T[k][1]); de = Math.min(de, T[k][2]); ate = Math.max(ate, T[k][2]);
      if (vistos.size >= REPETE.videos && ate - de >= REPETE.periodo) return true;
    }
    return false;
  };
}
// Tudo o que chamaria a atenção neste vídeo está em lugar repetido? Olha sempre com a sensibilidade Alta, no mínimo: a Baixa calaria animal de verdade (medido em
// 30/12/2026). O trecho não muda nunca por causa disto: ou o vídeo fica com a sugestão inteira, ou ela sai inteira.
// Devolve null (não) ou [quadro, certeza] da coisa mais forte que apareceu fora dos lugares repetidos.
export function soRepetido(ia, dur, cfg, repete) {
  if (!ia?.onde) return null;
  const [, resto, ...outras] = ia.onde, m = Array.from({ length: ia.n }, (_, i) => +resto.substr(2 * i, 2)); let tirou = false;
  for (const x of outras) {
    const [ini, v, ...formas] = x.split(' '), F = formas.map((f) => f.split('*')), q = F.reduce((s, f) => s + +f[1], 0), quanto = q < REPETE.curta ? REPETE.iguaisCurta : REPETE.iguais;
    if (F.reduce((s, [c, n]) => s + (repete(lida(c), quanto) ? +n : 0), 0) >= REPETE.parte * q) { tirou = true; continue; }
    for (let k = 0; 2 * k < v.length; k++) m[+ini + k] = Math.max(m[+ini + k], +v.substr(2 * k, 2));
  }
  const forte = Math.max(0, ...m); if (!tirou || forte >= REPETE.sobra) return null;
  const s = m.map((v) => String(v).padStart(2, '0')).join('');
  return sugere({ n: ia.n, animal: [s, s] }, dur, { ...PADRAO, nivel: cfg.nivel === 'maxima' ? 'maxima' : 'alta' }) ? null : [Math.max(0, m.indexOf(forte)), forte];
}
const ondeCerto = (x, n) => Array.isArray(x) && x.length >= 2 && x.length <= 2000 && x.every((s) => typeof s === 'string') && /^(\d{12})*$/.test(x[0]) && /^\d*$/.test(x[1]) && x[1].length === 2 * n
  && x.slice(2).every((s) => /^\d{1,6} (\d\d)+( \d{12}\*\d{1,6})+$/.test(s) && +s.split(' ')[0] + s.split(' ')[1].length / 2 <= n);

// Movimento próprio de cada caixa de um pedaço do vídeo: [[a, b], ...] por quadro, a = comparada com o fundo da cena (a mediana das imagens), b = o maior entre isso e a
// mudança de um quadro para o outro. 1 ou menos = mudou tanto quanto o que está em volta (vento). F = imagens em cinza dos quadros; antes = a do quadro anterior ao primeiro.
export function proprio(F, quadros, antes = null) {
  const N = G * G, L = G + 1, passo = Math.max(1, Math.floor(F.length / PROPRIO.amostra)), usa = F.filter((_, i) => i % passo === 0), fundo = new Uint8Array(N), v = new Uint8Array(usa.length);
  for (let k = 0; k < N; k++) { for (let i = 0; i < v.length; i++) v[i] = usa[i][k]; v.sort(); fundo[k] = v[v.length >> 1]; }
  const soma = (a, b, sai) => {   // quanto cada bloco mudou, sem a mudança do meio (luz), já somado para medir qualquer caixa em 4 contas
    const conta = new Uint32Array(511); for (let k = 0; k < N; k++) conta[a[k] - b[k] + 255]++;
    let meio = 0, s = 0; while ((s += conta[meio]) * 2 < N) meio++; meio -= 255;
    for (let y = 0, k = 0; y < G; y++) for (let x = 0, linha = 0; x < G; x++, k++) { linha += Math.abs(a[k] - b[k] - meio); sai[(y + 1) * L + x + 1] = sai[y * L + x + 1] + linha; }
    return sai;
  };
  const A = new Uint32Array(L * L), B = new Uint32Array(L * L), c = (x) => Math.floor(Math.min(0.9999, Math.max(0, x)) * G), dentro = (S, a, b, x, y) => S[y * L + x] - S[b * L + x] - S[y * L + a] + S[b * L + a];
  const forca = (S, a, b, x, y) => {
    const w = x - a, h = y - b, a2 = Math.max(0, a - w), b2 = Math.max(0, b - h), x2 = Math.min(G, x + w), y2 = Math.min(G, y + h), d = dentro(S, a, b, x, y);
    return d / (w * h) / ((dentro(S, a2, b2, x2, y2) - d) / Math.max(1, (x2 - a2) * (y2 - b2) - w * h) + 1);
  };
  return quadros.map((C, i) => {
    if (!C.length) return [];
    const [agora, outra] = i ? [F[i], F[i - 1]] : antes ? [F[0], antes] : [F[1] || F[0], F[0]]; soma(F[i], fundo, A); soma(agora, outra, B);
    return C.map((q) => { const cx = [c(q[1]), c(q[2]), c(q[3]) + 1, c(q[4]) + 1], f = forca(A, ...cx); return [f, Math.max(f, forca(B, ...cx))]; });
  });
}
// Quanto acreditar no vídeo, pelo movimento próprio: `forca`, um algarismo para cada sensibilidade (Baixa, Alta, Máxima): 2 sugestão, 1 dúvida, 0 descartado. `gente`: há certeza de que é uma pessoa. E `raio`, o melhor
// instante de algo que passou num relâmpago: [quadro, certeza, tipo]. Com metade das fotos (`metade`, sem placa de vídeo) ou na Máxima, o fraco fica na dúvida, nunca descartado.
function forcas(quadros, F, metade) {
  if (quadros.length < PROPRIO.poucos) return {};
  const so = (k, corte) => notas(quadros.map((L, i) => L.filter((c, j) => c[0] >= PROPRIO.segura || c[0] * F[i][j][k] >= corte))), lista = so(0, PROPRIO.lista), duvida = so(1, PROPRIO.duvida), dur = quadros.length / RITMO;
  const forca = Object.keys(NIVEIS).map((nivel) => { const cfg = { ...PADRAO, nivel }; return sugere(lista, dur, cfg) ? 2 : metade || nivel === 'maxima' || sugere(duvida, dur, cfg) ? 1 : 0; }).join('');
  let raio = null, melhor = 0;
  quadros.forEach((L, i) => L.forEach((c, j) => { const f = c[0] * F[i][j][0]; if (c[6] && c[0] >= PROPRIO.raio[0] && f >= PROPRIO.raio[1] && f > melhor) { melhor = f; raio = [i, +dois(c[0]), c[5]]; } }));
  const gente = (lista.pessoa?.[1].match(/../g) || []).some((v) => +v >= PROPRIO.pessoa);
  return { forca, ...(gente ? { gente } : {}), ...(raio ? { raio } : {}) };
}

// Junta os quadros de um vídeo: `poe` recebe as caixas do quadro; elas só são guardadas um quadro depois, porque o movimento do seguinte também conta.
// Além das notas, `mov` diz quanto a imagem mudou em cada quadro (2 algarismos): é por ele que a conferência escolhe as fotos.
export class Vigia {
  constructor() { this.antes = null; this.mapas = []; this.espera = null; this.quadros = []; this.mov = ''; this.fotos = []; this.anterior = null; this.forcas = []; }
  move(rgb) { this.anota(this.mede(rgb)); }   // antes de `poe`, para todo quadro (mesmo os que o modelo pula em PC sem placa de vídeo)
  // As duas metades de `move`: medir um quadro pode ser feito enquanto a placa de vídeo ainda olha os anteriores; anotar, só depois das respostas deles.
  mede(rgb) { const g = cinza(rgb), mapa = this.antes ? mexido(this.antes, g) : null; this.antes = g; this.fotos.push(Uint8Array.from(g)); return mapa; }
  anota(mapa) {
    if (mapa) { this.mapas.push(mapa); if (this.mapas.length > JANELA + 2) this.mapas.shift(); }
    this.mov += dois(mapa ? Math.sqrt(mapa.reduce((a, b) => a + b, 0) / mapa.length) : 0); this.solta();
  }
  poe(L) { this.espera = L; }
  solta() {
    if (this.espera) this.quadros.push(this.espera.map((c) => [...c, mexeuNaCaixa(c.slice(1, 5), this.mapas)]));
    this.espera = null; if (this.quadros.length - this.forcas.length >= 2 * PROPRIO.bloco) this.pesa(PROPRIO.bloco);
  }
  pesa(n) {   // o movimento próprio dos n quadros seguintes; as imagens deles já podem ir embora
    const F = this.fotos.splice(0, n), de = this.forcas.length; if (!F.length) return;
    this.forcas.push(...proprio(F, this.quadros.slice(de, de + n), this.anterior)); this.anterior = F.at(-1);
  }
  resultado(metade = false) {   // metade: o modelo só olhou um quadro sim, um não
    this.solta(); this.pesa(this.quadros.length - this.forcas.length); const T = trilhas(this.quadros), r = notas(this.quadros, T);
    return { ...r, mov: this.mov.slice(0, 2 * r.n), onde: lugares(this.quadros, T), ...forcas(this.quadros, this.forcas, metade) };
  }
}

// Quadros em que o tipo se mexeu por 2 s seguidos, mesmo com pouca certeza em cada um. Um quadro sem nota no meio não interrompe: sem placa de vídeo, o
// modelo olha um quadro sim, um não.
function seguidos(m, n) {
  const v = (i) => +m.substr(2 * i, 2), sim = new Array(n).fill(false);
  for (let i = 0; i < n; i++) {
    if (!v(i)) continue;
    let j = i, soma = 0, q = 0;
    for (; j < n && (v(j) || (j + 1 < n && v(j + 1))); j++) if (v(j)) { soma += v(j); q++; }
    if (j - i >= SEGUIDOS && soma / q >= MEDIA) sim.fill(true, i, j);
    i = j;
  }
  return sim;
}

// O trecho sugerido: { a, b, tipos, foto }, em segundos: da primeira à última detecção aceita (de qualquer tipo), com as margens, sem passar das pontas
// do vídeo; tipos = o que apareceu; foto = o instante em que apareceu melhor. null = não achou nada.
export function sugere(r, dur, cfg = PADRAO) {
  if (!r || !r.n) return null;
  const [fraca, forte, juntos] = NIVEIS[cfg.nivel] || NIVEIS.alta, ok = new Array(r.n).fill(false), certo = [], de = {};
  for (const tipo of TIPOS) {
    if (!r[tipo]) continue;
    const [m, p] = r[tipo]; de[tipo] = [];
    const dura = cfg.nivel === 'baixa' ? [] : seguidos(m, r.n);
    for (let i = 0; i < r.n; i++) {
      de[tipo].push(+m.substr(2 * i, 2) >= fraca || +p.substr(2 * i, 2) >= forte || !!dura[i]);
      if (de[tipo][i]) ok[i] = true;
      if (+m.substr(2 * i, 2) >= SOZINHO) certo[i] = true;
    }
  }
  // um quadro sozinho costuma ser reflexo: vale quando outro concorda em até 1 segundo, ou quando a certeza é muito alta
  const vale = ok.map((v, i) => v && (juntos < 2 || certo[i] || ok.slice(Math.max(0, i - RITMO), i).includes(true) || ok.slice(i + 1, i + 1 + RITMO).includes(true)));
  const a = vale.indexOf(true), b = vale.lastIndexOf(true);
  if (a < 0) return null;
  // o nome que apareceu em poucos quadros perto do principal costuma ser confusão do modelo: não entra na lista
  const conta = TIPOS.map((tipo) => (de[tipo] || []).filter((v, i) => v && vale[i]).length), maior = Math.max(...conta);
  const cent = (x) => Math.round(x * 100) / 100, tipos = TIPOS.filter((_, k) => conta[k] > 0 && conta[k] >= PARTE_NOME * maior);
  // a foto do vídeo na lista: o quadro com mais certeza (do animal, se houver), contando os vizinhos, porque numa ponta ele pode estar entrando ou saindo da cena
  const [m, p] = r[tipos[0]], nota = (i) => (vale[i] && de[tipos[0]][i] ? Math.max(1, +m.substr(2 * i, 2), +p.substr(2 * i, 2) >= forte ? +p.substr(2 * i, 2) : 0) : 0);
  let foto = a, melhor = 0;
  for (let i = a; i <= b; i++) { const f = nota(i) && nota(i - 1) + 2 * nota(i) + nota(i + 1); if (f > melhor) { melhor = f; foto = i; } }
  return { a: cent(Math.max(0, a / RITMO - cfg.antes)), b: cent(Math.min(dur, b / RITMO + cfg.depois)), tipos, foto: cent(Math.min(dur, foto / RITMO)) };
}

// O que a página mostra: a sugestão, com `duvida` quando a pessoa precisa olhar melhor, ou null. É a de `sugere`, pesada pelo movimento próprio. `calado`: só há coisas em lugar
// repetido. O bicho relâmpago vai sempre para a dúvida, mesmo num vídeo calado: o trecho dele entra no da sugestão, se ela existir. Resultado antigo, sem `forca`: vale como era.
export function acha(r, dur, cfg = PADRAO, calado = !!r?.repetido) {
  const s = calado ? null : sugere(r, dur, cfg); if (!r?.forca) return s;
  const nomes = (L) => TIPOS.filter((x) => L.map((y) => (y === 'pessoa' && !r.gente ? 'animal' : y)).includes(x));   // sem certeza de que é gente, é "animal": o modelo confunde tronco e folha com pessoa
  const nivel = s ? +r.forca[Math.max(0, Object.keys(NIVEIS).indexOf(cfg.nivel))] : 0;
  if (nivel === 2 || (nivel && !r.raio)) return { ...s, tipos: nomes(s.tipos), ...(nivel < 2 ? { duvida: true } : {}) };
  if (!r.raio) return null;
  const t = r.raio[0] / RITMO, cent = (x) => Math.round(x * 100) / 100, a = cent(Math.max(0, t - cfg.antes)), b = cent(Math.min(dur, t + cfg.depois));
  return { a: Math.min(a, s ? s.a : a), b: Math.max(b, s ? s.b : b), tipos: nomes([TIPOS[r.raio[2]], ...(s ? s.tipos : [])]), foto: cent(Math.min(dur, t)), duvida: true };
}

// Vídeos em que a IA não achou nada: já aparecem como descartados, para a pessoa conferir (26/12/2026). Só quando o vídeo foi lido até o fim: de um vídeo
// lido pela metade não dá para dizer que não há nada nele. A folga é pequena (1,5 s): a duração escrita no arquivo quase nunca bate na fração.
const FOLGA = 1.5 * RITMO;
export const leuTudo = (r, dur) => !!r && !r.erro && r.n > 0 && r.n >= 0.98 * dur * RITMO - FOLGA;
// A melhor suspeita num desses vídeos: { t: em que segundo, f: força }. O que se mexeu, mesmo com pouca certeza, vale mais que algo parado. null = nenhuma.
// Só é dúvida de verdade (`duvida`: "olhe bem") o que se mexeu com 30% de certeza ou mais: avisar em quase todo vídeo faria a pessoa não olhar em nenhum.
// Vídeo descartado por lugar repetido: a dúvida é o que apareceu fora desses lugares; sem ela, a foto mostra a coisa que se repete, para a pessoa ver o que é.
export function suspeita(r) {
  if (r?.repetido) {
    const [i, m] = r.repetido; if (m >= REPETE.duvida) return { t: i / RITMO, f: 100 + m, duvida: true };
    const s = sugere(r, r.n / RITMO); if (s) return { t: s.foto, f: 99, duvida: false };
  }
  if (r?.forca) { const s = sugere(r, r.n / RITMO); if (s) return { t: s.foto, f: 129, duvida: false }; }   // mexeu-se junto com a cena toda (vento): logo depois das dúvidas
  let melhor = null;
  for (const tipo of TIPOS) {
    if (!r || !r[tipo]) continue;
    for (let i = 0; i < r.n; i++) {
      const m = +r[tipo][0].substr(2 * i, 2), p = +r[tipo][1].substr(2 * i, 2), f = m >= 100 * MINIMA ? 100 + m : p >= 60 ? p : 0;
      if (f > (melhor ? melhor.f : 0)) melhor = { t: i / RITMO, f, duvida: f >= 130 };
    }
  }
  return melhor;
}
// Os instantes das fotos que mostram o vídeo inteiro: uma por parte igual do vídeo. Em cada parte, o momento em que a imagem mais mudou (`mov`), para o
// animal que passa correndo não cair entre duas fotos; sem nada que se destaque, o meio dela. A mais perto da suspeita passa a ser o próprio instante dela.
export function instantes(dur, s, n = 6, mov = '') {
  const L = Array.from({ length: n }, (_, k) => {
    const de = Math.ceil(dur * k / n * RITMO), ate = Math.min(mov.length / 2, Math.ceil(dur * (k + 1) / n * RITMO)), v = [];
    for (let i = de; i < ate; i++) v.push(+mov.substr(2 * i, 2));
    const mais = Math.max(...v), comum = [...v].sort((a, b) => a - b)[v.length >> 1];
    return { t: v.length > 2 && mais >= comum + 8 ? (de + v.indexOf(mais)) / RITMO : dur * (k + 0.5) / n };
  });
  if (s) L[Math.min(n - 1, Math.floor(n * s.t / Math.max(dur, 0.1)))] = { t: Math.min(s.t, dur), ...(s.duvida ? { duvida: true } : {}) };
  return L;
}

// Confere o que estava salvo: só vale para o mesmo arquivo (tamanho e data) e o mesmo modelo. Diferença de horas cheias na data é o horário de
// verão ou o fuso do cartão, não outro vídeo.
export function daIa(x, tamanho, mod) {
  if (!x || typeof x !== 'object' || x.modelo !== MODELO || x.tam !== tamanho || !Number.isInteger(x.mod) || !Number.isInteger(x.n) || x.n < 0 || x.n > 100000) return null;
  const d = Math.abs(x.mod - mod), resto = d % 3600, r = { n: x.n, erro: x.erro === true };
  if (d > 86400 || Math.min(resto, 3600 - resto) > 2) return null;
  for (const tipo of TIPOS) {
    if (x[tipo] === undefined) continue;
    if (!Array.isArray(x[tipo]) || x[tipo].length !== 2 || x[tipo].some((s) => typeof s !== 'string' || s.length !== 2 * x.n || !/^\d*$/.test(s))) return null;
    r[tipo] = [...x[tipo]];
  }
  if (typeof x.mov === 'string' && x.mov.length === 2 * x.n && /^\d*$/.test(x.mov)) r.mov = x.mov;
  if (ondeCerto(x.onde, x.n)) r.onde = [...x.onde];
  if (r.onde && Array.isArray(x.repetido) && x.repetido.length === 2 && x.repetido.every((v) => Number.isInteger(v) && v >= 0) && x.repetido[0] < x.n && x.repetido[1] < 100) r.repetido = [...x.repetido];   // só tinha coisas em lugar repetido (soRepetido)
  if (typeof x.forca === 'string' && /^[012]{3}$/.test(x.forca)) {   // o movimento próprio (forcas); sem ele, vale a regra antiga
    r.forca = x.forca; if (x.gente === true) r.gente = true;
    if (Array.isArray(x.raio) && x.raio.length === 3 && x.raio.every((v) => Number.isInteger(v) && v >= 0) && x.raio[0] < x.n && x.raio[1] < 100 && TIPOS[x.raio[2]]) r.raio = [...x.raio];
  }
  if (x.depois === true) r.depois = true;   // a IA só olhou depois que a pessoa já tinha decidido
  return r;
}
// O trecho é o que a IA sugeriu, sem ninguém mexer? Vale com os ajustes de agora e com as margens que já foram o padrão: mudar um ajuste depois não pode
// transformar em "ajustados pela pessoa" os trechos que ela só confirmou.
const MARGENS = [[1, 2], [3, 5]], IGUAL = 0.06;
export function sugerido(r, dur, cfg, [a, b]) {
  return [cfg.nivel, ...Object.keys(NIVEIS)].some((nivel) => [[cfg.antes, cfg.depois], ...MARGENS].some(([antes, depois]) => {
    const s = acha(r, dur, { ...cfg, nivel, antes, depois }); return !!s && Math.abs(s.a - a) < IGUAL && Math.abs(s.b - b) < IGUAL;
  }));
}
export function paraGuardar(ia, tamanho, mod) {
  const r = { modelo: MODELO, tam: tamanho, mod, n: ia.n }; TIPOS.forEach((x) => { if (ia[x]) r[x] = ia[x]; }); if (ia.mov) r.mov = ia.mov; if (ia.onde) r.onde = ia.onde; if (ia.repetido) r.repetido = ia.repetido; if (ia.forca) r.forca = ia.forca; if (ia.gente) r.gente = true; if (ia.raio) r.raio = ia.raio; if (ia.erro) r.erro = true; if (ia.depois) r.depois = true;
  return r;
}

// Figura desenhada por conta, para conferir se a placa de vídeo calcula certo: o modelo tem de responder isto (tipo 2, certeza 0,52, nesta caixa).
export const FIGURA = [0.5443, 0.5191, 0.4635, 0.2157, 0.5229, 2];
export function figura() {
  const f = new Uint8Array(LADO * LADO * 3), el = (x, y, cx, cy, a, b) => (x - cx) ** 2 * b * b + (y - cy) ** 2 * a * a <= a * a * b * b;
  for (let y = 0, k = 0; y < LADO; y++) {
    for (let x = 0; x < LADO; x++, k += 3) {
      const g = 96 + (y >> 3) + ((x * 7 + y * 13) % 17);
      const corpo = el(x, y, 320, 350, 120, 56) || el(x, y, 452, 300, 44, 36) || (y > 350 && y < 470 && ((x > 225 && x < 249) || (x > 275 && x < 297) || (x > 365 && x < 387) || (x > 405 && x < 427))) || (x > 470 && x < 486 && y > 240 && y < 290);
      f[k] = corpo ? 68 : g + 10; f[k + 1] = corpo ? 52 : g + 20; f[k + 2] = corpo ? 38 : g;
    }
  }
  return f;
}
export function figuraCerta(d) {
  let m = 0;
  for (let k = 6; k + 5 < d.length; k += 6) if (d[k + 4] > d[m + 4]) m = k;
  return FIGURA.every((v, i) => Math.abs(d[m + i] - v) < 0.06);   // resposta sem número (NaN) também não passa
}
