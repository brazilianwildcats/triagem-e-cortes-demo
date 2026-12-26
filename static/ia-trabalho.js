// Detecção de animais, pessoas e veículos: roda fora da tela (Web Worker), para a página não travar. Recebe os quadros do servidor deste computador, passa no modelo e
// devolve as notas de cada vídeo. Placa de vídeo (WebGPU) quando houver e funcionar; senão, o processador (WebAssembly).
import { LADO, Vigia, caixas, figura, figuraCerta } from './ia-regra.js';

const N = LADO * LADO, QUADRO = N * 3, x = new Float32Array(QUADRO);
let ort = null, sessao = null, motor = '', passo = 1;   // passo 2 = sem placa de vídeo, o modelo olha 2 quadros por segundo em vez de 4
const pilha = [], esperando = new Set();   // o vídeo que a pessoa abriu entra por cima; o de baixo espera e continua de onde estava
const muda = () => { const L = [...esperando]; esperando.clear(); L.forEach((f) => f()); };   // quem ainda não pode seguir volta para a espera
const vez = (job) => new Promise((ok) => { const v = () => (job.fora.signal.aborted || pilha.at(-1) === job ? ok() : esperando.add(v)); v(); });

let ultima = Promise.resolve();   // um quadro de cada vez no modelo, mesmo com dois vídeos abertos
const roda = (rgb) => { const r = ultima.then(() => umQuadro(rgb)); ultima = r.catch(() => {}); return r; };
async function umQuadro(rgb) {
  for (let i = 0, k = 0; i < N; i++, k += 3) { x[i] = rgb[k] / 255; x[i + N] = rgb[k + 1] / 255; x[i + 2 * N] = rgb[k + 2] / 255; }
  return (await sessao.run({ images: new ort.Tensor('float32', x, [1, 3, LADO, LADO]) })).output0.data;
}

async function tenta(qual, modelo) {
  sessao = await ort.InferenceSession.create(modelo, { executionProviders: [qual], logSeverityLevel: 3 });
  const f = figura();
  if (!figuraCerta(await roda(f))) { await sessao.release(); throw new Error('resposta errada em ' + qual); }
  const t0 = performance.now(); await roda(f);
  motor = qual; passo = qual === 'webgpu' ? 1 : 2;
  return performance.now() - t0;
}

async function temPlaca() {
  try {
    const a = navigator.gpu && await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
    return !!a && !(a.info?.isFallbackAdapter || a.isFallbackAdapter);   // "placa" imitada por programa é mais lenta que o processador
  } catch { return false; }
}

async function abre({ placa, fios }) {
  ort = await import('/ia/ort.webgpu.min.mjs');
  ort.env.wasm.wasmPaths = new URL('/ia/', self.location.href).href;
  // metade dos núcleos, para o PC continuar fluido
  ort.env.wasm.numThreads = self.crossOriginIsolated ? fios || Math.max(1, Math.min(8, Math.floor((navigator.hardwareConcurrency || 4) / 2))) : 1;
  const r = await fetch('/ia/modelo.onnx');
  if (!r.ok) throw new Error('modelo ' + r.status);
  const modelo = new Uint8Array(await r.arrayBuffer());
  let ms = 0, falhou = '';
  const tem = await temPlaca();
  if (placa && tem) {
    try { ms = await tenta('webgpu', modelo); } catch (e) { falhou = String(e?.message || e).slice(0, 200); }
    if (motor && ms > 350) {   // placa fraca (integrada antiga): fica o que for mais rápido neste PC
      const boa = sessao, gpu = ms;
      try { const cpu = await tenta('wasm', modelo); if (cpu / 2 < gpu) { ms = cpu; await boa.release(); } else { await sessao.release(); sessao = boa; motor = 'webgpu'; passo = 1; } } catch { sessao = boa; motor = 'webgpu'; passo = 1; }
    }
  }
  if (!motor) ms = await tenta('wasm', modelo);
  postMessage({ tipo: 'pronto', motor, tem, falhou, fios: ort.env.wasm.numThreads, ms: Math.round(ms) });
}

class SemRede extends Error {}
class SemVideo extends Error {}

async function analisa(job) {
  const fim = () => { const k = pilha.indexOf(job); if (k >= 0) pilha.splice(k, 1); muda(); };
  job.fora = new AbortController();
  if (job.frente) pilha.push(job); else pilha.unshift(job);
  try {
    await vez(job);
    const fora = job.fora.signal, ini = performance.now(); let parado = 0, feitos = 0;
    let r;
    try { r = await fetch(`/api/quadros?i=${job.i}&p=${job.id}${job.n ? '&n=' + job.n : ''}`, { signal: fora }); } catch (e) { if (fora.aborted) return; throw new SemRede(e.message); }
    if (r.status === 400) { postMessage({ tipo: 'outraPasta', i: job.i }); return; }
    if (!r.ok) throw new SemVideo('' + r.status);
    const leitor = r.body.getReader(), v = new Vigia(), buf = new Uint8Array(QUADRO);
    let tem = 0, avisou = 0;
    for (;;) {
      let p;
      try { p = await leitor.read(); } catch (e) { if (fora.aborted) return; throw new SemRede(e.message); }
      if (p.done) break;
      for (let k = 0; k < p.value.length;) {
        const n = Math.min(QUADRO - tem, p.value.length - k); buf.set(p.value.subarray(k, k + n), tem); tem += n; k += n;
        if (tem < QUADRO) break;
        const e = performance.now(); await vez(job); parado += performance.now() - e;
        if (fora.aborted) { leitor.cancel().catch(() => {}); return; }
        v.move(buf);
        v.poe(feitos % passo === 0 ? caixas(await roda(buf)) : []);
        tem = 0; feitos++;
        if (performance.now() - avisou > 400) { avisou = performance.now(); postMessage({ tipo: 'andamento', i: job.i, feitos }); }
      }
    }
    // o servidor termina com "FIM1" (leu tudo) ou "FIM0" (vídeo com defeito); sem isso, a ligação caiu no meio
    const marca = String.fromCharCode(...buf.subarray(0, tem));
    if (marca !== 'FIM1' && marca !== 'FIM0') throw new SemRede('sem o fim');
    if (!feitos) throw new SemVideo('sem quadros');
    postMessage({ tipo: job.n ? 'medida' : 'resultado', i: job.i, ia: v.resultado(), feitos, inteiro: marca === 'FIM1', ms: performance.now() - ini - parado });
  } catch (e) {
    if (e instanceof SemRede) postMessage({ tipo: 'rede', i: job.i });
    else if (e instanceof SemVideo) postMessage({ tipo: 'erroVideo', i: job.i });
    else postMessage({ tipo: 'motor', i: job.i, erro: String(e?.message || e).slice(0, 300) });   // placa reiniciada, falta de memória...
  } finally { fim(); }
}

onmessage = ({ data: d }) => {
  if (d.tipo === 'abre') abre(d).catch((e) => postMessage({ tipo: 'motor', i: -1, erro: String(e?.message || e).slice(0, 300) }));
  else if (d.tipo === 'analisa') analisa(d);
  else if (d.tipo === 'solta') { pilha.filter((j) => d.i === undefined || j.i === d.i).forEach((j) => j.fora.abort()); muda(); }
};
