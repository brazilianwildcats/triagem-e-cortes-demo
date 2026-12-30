// O modelo na placa de vídeo, dividido em dois, com as mesmas respostas do modelo inteiro (29/12/2026). No meio da conta, o modelo escolhe os 300 melhores
// lugares da imagem, e isso é feito fora da placa: a cada quadro ela ficava parada esperando. Dividido nesse ponto, a placa já começa o quadro seguinte
// enquanto a página faz a escolha do anterior: até 3 quadros ao mesmo tempo, em lugares diferentes.
// A divisão é feita na memória, ao abrir; o arquivo do modelo não muda. Se o modelo for outro ou a placa não aceitar, vale o modelo inteiro (ia-trabalho.js).
export async function temPlaca() {
  try {
    const a = navigator.gpu && await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
    return !!a && !(a.info?.isFallbackAdapter || a.isFallbackAdapter);   // "placa" imitada por programa é mais lenta que o processador
  } catch { return false; }
}
export const NA_FILA = 3;
const D = '/model/decoder/', IMAGEM = 'images', ESCOLHA = 'escolha', LUGARES = 8400, MELHORES = 300, TIPOS = 3, REAL = 1, INTEIRO = 6;
const NOTA = D + 'ReduceMax_output_0', NOTAS = D + 'Gather_output_0', CAIXAS = D + 'Gather_1_output_0';
const PASSAM = { [D + 'Add_output_0']: [1, LUGARES, 4], [D + 'enc_output/norm/LayerNormalization_output_0']: [1, LUGARES, 256], [D + 'Concat_3_output_0']: [1, LUGARES, 256] };   // o que a 1ª parte entrega à 2ª
const FORMA = { [IMAGEM]: [1, 3, 640, 640], [NOTA]: [1, LUGARES], ...PASSAM, [ESCOLHA]: [MELHORES], [NOTAS]: [1, MELHORES, TIPOS], [CAIXAS]: [1, MELHORES, 4] };
const PARTES = [[[IMAGEM], [NOTA, ...Object.keys(PASSAM)]], [[...Object.keys(PASSAM), ESCOLHA], [NOTAS, CAIXAS]]];   // o que entra e o que sai de cada uma

// O arquivo do modelo (ONNX) é uma lista de campos numerados: aqui ele é lido, só as contas de cada parte são copiadas, e o resto fica de fora.
const texto = new TextDecoder(), bytes = (s) => new TextEncoder().encode(s);
const numero = (v) => { const r = []; do { r.push((v % 128) | (v >= 128 ? 128 : 0)); v = Math.floor(v / 128); } while (v); return Uint8Array.from(r); };
function junta(L) { const r = new Uint8Array(L.reduce((s, x) => s + x.length, 0)); let k = 0; for (const x of L) { r.set(x, k); k += x.length; } return r; }
const campo = (n, x) => (typeof x === 'number' ? junta([numero(n * 8), numero(x)]) : junta([numero(n * 8 + 2), numero(x.length), x]));
function campos(b) {   // [número do campo, valor, o campo inteiro como estava]
  const L = []; let p = 0;
  const le = () => { let r = 0, m = 1; for (;;) { const c = b[p++]; r += (c & 127) * m; if (!(c >= 128)) return r; m *= 128; } };
  while (p < b.length) {
    const ini = p, k = le(), n = Math.floor(k / 8), jeito = k % 8; let v = null;
    if (jeito === 0) v = le(); else if (jeito === 2) { const t = le(); v = b.subarray(p, p + t); p += t; } else p += jeito === 5 ? 4 : 8;
    L.push([n, v, b.subarray(ini, p)]);
  }
  if (p !== b.length) throw new Error('modelo fora do formato');
  return L;
}
const nomes = (C, n) => C.filter((c) => c[0] === n).map((c) => texto.decode(c[1]));
const ponta = (nome) => junta([campo(1, bytes(nome)), campo(2, campo(1, junta([campo(1, nome === ESCOLHA ? INTEIRO : REAL), campo(2, junta(FORMA[nome].map((d) => campo(1, campo(1, d)))))])))]);
const pega = (de, para) => campo(1, junta([campo(1, bytes(de)), campo(1, bytes(ESCOLHA)), campo(2, bytes(para)), campo(4, bytes('Gather')), campo(5, junta([campo(1, bytes('axis')), campo(3, 1), campo(20, 2)]))]));

export function divide(modelo) {
  const M = campos(modelo), G = campos(M.find((c) => c[0] === 7)[1]), dono = new Map();
  const contas = G.filter((c) => c[0] === 1).map(([, v, tudo]) => {
    const C = campos(v), o = { entra: nomes(C, 1), sai: nomes(C, 2), tudo };
    // pegar os 300 escolhidos: no lugar dos índices que o modelo montava, os que a página manda
    if (nomes(C, 4)[0] === 'GatherElements' && o.entra[0] in PASSAM) { o.entra[1] = ESCOLHA; o.tudo = pega(o.entra[0], o.sai[0]); }
    o.sai.forEach((s) => dono.set(s, o)); return o;
  });
  return PARTES.map(([entram, saem]) => {
    const usa = new Set(), minhas = new Set(), falta = [...saem];
    while (falta.length) {
      const x = falta.pop(); if (usa.has(x)) continue;
      usa.add(x); const o = !entram.includes(x) && dono.get(x);
      if (o && !minhas.has(o)) { minhas.add(o); falta.push(...o.entra); }
    }
    if (saem.some((s) => !dono.has(s)) || entram.some((e) => !usa.has(e))) throw new Error('modelo diferente do esperado');
    const g = [...contas.filter((o) => minhas.has(o)).map((o) => o.tudo), ...G.filter(([n, v]) => ![1, 11, 12].includes(n) && (n !== 5 || usa.has(nomes(campos(v), 8)[0]))).map((c) => c[2]),
      ...entram.map((e) => campo(11, ponta(e))), ...saem.map((s) => campo(12, ponta(s)))];
    return junta(M.map(([n, , tudo]) => (n === 7 ? campo(7, junta(g)) : tudo)));
  });
}

// As duas contas que saíram do modelo. A escolha: os 300 lugares com a maior nota, da maior para a menor (no empate, o primeiro).
function maiores(v, n) { const corte = v.slice().sort()[v.length - n], L = []; for (let i = 0; i < v.length; i++) if (v[i] >= corte) L.push(i); return L.sort((a, b) => v[b] - v[a] || a - b).slice(0, n); }
export const escolhe = (notas) => Int32Array.from(maiores(notas, MELHORES));
// E a resposta final: as 300 com mais certeza, cada uma com [centro x, centro y, largura, altura, certeza, tipo].
export function resposta(notas, caixas) {
  const d = new Float32Array(6 * MELHORES);
  maiores(notas, MELHORES).forEach((k, i) => { const q = 4 * Math.floor(k / TIPOS); d.set(caixas.subarray(q, q + 4), 6 * i); d[6 * i + 4] = 1 / (1 + Math.exp(-notas[k])); d[6 * i + 5] = k % TIPOS; });
  return d;
}

export async function naPlaca(ort, modelo) {
  const partes = [], livres = [], esperam = [], quantos = (nome) => FORMA[nome].reduce((a, b) => a * b, 1);
  try { for (const m of divide(modelo)) partes.push(await ort.InferenceSession.create(m, { executionProviders: ['webgpu'], logSeverityLevel: 3, preferredOutputLocation: 'gpu-buffer' })); }
  catch (e) { for (const p of partes) await p.release().catch(() => {}); throw e; }
  const placa = await ort.env.webgpu.device, U = GPUBufferUsage;
  for (let k = 0; k < NA_FILA; k++) {   // o lugar de cada quadro na placa
    const lugar = {}; livres.push(lugar);
    for (const nome in FORMA) {
      const b = placa.createBuffer({ size: 4 * quantos(nome), usage: U.STORAGE | U.COPY_SRC | U.COPY_DST });
      lugar[nome] = { b, t: ort.Tensor.fromGpuBuffer(b, { dataType: nome === ESCOLHA ? 'int32' : 'float32', dims: FORMA[nome] }) };
    }
    lugar.volta = placa.createBuffer({ size: 4 * Math.max(LUGARES, quantos(NOTAS) + quantos(CAIXAS)), usage: U.MAP_READ | U.COPY_DST });
  }
  let ultimo = Promise.resolve();   // a biblioteca só recebe um pedido de cada vez
  const pede = (lugar, k, nome, dados) => {
    const so = (L) => Object.fromEntries(L.map((x) => [x, lugar[x].t]));
    const r = ultimo.then(() => { placa.queue.writeBuffer(lugar[nome].b, 0, dados); return partes[k].run(so(PARTES[k][0]), so(PARTES[k][1])); }); ultimo = r.catch(() => {}); return r;
  };
  async function busca(lugar, ...L) {   // traz as respostas da placa
    const e = placa.createCommandEncoder(), total = L.reduce((s, x) => s + quantos(x), 0); let p = 0;
    for (const x of L) { e.copyBufferToBuffer(lugar[x].b, 0, lugar.volta, 4 * p, 4 * quantos(x)); p += quantos(x); }
    placa.queue.submit([e.finish()]); await lugar.volta.mapAsync(GPUMapMode.READ, 0, 4 * total);
    const v = new Float32Array(lugar.volta.getMappedRange(0, 4 * total).slice(0)); lugar.volta.unmap(); return v;
  }
  return {
    async olha(x) {
      const lugar = livres.pop() || await new Promise((ok) => esperam.push(ok));
      try {
        await pede(lugar, 0, IMAGEM, x); await pede(lugar, 1, ESCOLHA, escolhe(await busca(lugar, NOTA)));
        const v = await busca(lugar, NOTAS, CAIXAS), n = quantos(NOTAS); return resposta(v.subarray(0, n), v.subarray(n));
      } finally { const outro = esperam.shift(); if (outro) outro(lugar); else livres.push(lugar); }
    },
    async solta() { for (const p of partes) await p.release(); livres.forEach((l) => Object.values(l).forEach((x) => (x.b || x).destroy())); },
  };
}
