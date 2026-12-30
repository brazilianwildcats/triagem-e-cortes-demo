// Demo online do TrailCam Cut: responde no lugar do servidor local (dados prontos em demo-dados.js). Nada é cortado nem enviado.
(() => {
  const D = window.DEMO_DADOS;
  const lingua = () => {   // a mesma regra do i18n.js: escolha da pessoa, idioma do navegador, inglês
    const tem = ['pt', 'en', 'de', 'es', 'fr'];
    try { const x = localStorage.getItem('idioma'); if (tem.includes(x)) return x; } catch { /* sem storage */ }
    return [...(navigator.languages || [navigator.language])].map((x) => String(x || '').toLowerCase().split('-')[0]).find((x) => tem.includes(x)) || 'en';
  };
  const DIR = { pt: D.dir, en: 'C:\\Example\\Sample folder', de: 'C:\\Beispiel\\Beispielordner',
    es: 'C:\\Ejemplo\\Carpeta de ejemplo', fr: 'C:\\Exemple\\Dossier d\'exemple' };   // o caminho de exemplo também segue o idioma
  const TXT = {
    pt: { faixa: 'DEMONSTRAÇÃO · vídeos e dados de exemplo, nada é cortado nem enviado', botao: 'Instalar no seu computador',
          exporta: 'Na demonstração nada é exportado. Instale o programa para gerar os cortes.' },
    en: { faixa: 'DEMO · sample videos and data, nothing is cut or sent', botao: 'Install on your computer',
          exporta: 'Nothing is exported in the demo. Install the program to make the cuts.' },
    de: { faixa: 'DEMO · Beispielvideos und -daten, es wird nichts geschnitten oder gesendet', botao: 'Auf deinem Computer installieren',
          exporta: 'In der Demo wird nichts exportiert. Installiere das Programm, um die Schnitte zu erzeugen.' },
    es: { faixa: 'DEMOSTRACIÓN · videos y datos de ejemplo, no se corta ni se envía nada', botao: 'Instalar en tu equipo',
          exporta: 'En la demostración no se exporta nada. Instala el programa para crear los cortes.' },
    fr: { faixa: 'DÉMO · vidéos et données d\'exemple, rien n\'est coupé ni envoyé', botao: 'Installer sur votre ordinateur',
          exporta: 'Rien n\'est exporté dans la démo. Installez le programme pour créer les coupes.' },
  };
  try { Object.keys(localStorage).filter((k) => k.startsWith('triagem:')).forEach((k) => localStorage.removeItem(k)); } catch { /* sem storage */ }

  function responde(path) {
    if (path === '/api/ferramentas') return { ffmpeg: 'ffmpeg', ffprobe: 'ffprobe' };
    if (path === '/api/leitura') return { ativo: false };
    if (path === '/api/abrir') { const d = DIR[lingua()]; return { ...D.abrir, pasta: d, base: d }; }   // base: o "Salvar em" da tela Exportar
    if (path === '/api/copias') return { grupos: [] };
    if (path === '/api/subpastas') return { subpastas: [] };
    if (path === '/api/escolher-pasta') return { dir: DIR[lingua()] };
    if (path === '/api/triagem') return { ok: true };
    if (path === '/api/ia') return { ok: true, tem: true, pode: false, bytes: 0 };   // os resultados já vêm prontos em demo-dados.js: nada é analisado aqui
    if (path === '/api/exportar' || path === '/api/saida') return { __erro: TXT[lingua()].exporta };
    if (path === '/api/andamento') return { status: 'parado' };
    return {};   // cancelar, abrir-saida
  }

  const real = window.fetch.bind(window);
  window.fetch = (url, opts = {}) => {
    const u = new URL(url, location.href), i = u.pathname.indexOf('/api/');
    if (i < 0) return real(url, opts);
    const r = responde(u.pathname.slice(i));
    return Promise.resolve(new Response(JSON.stringify(r.__erro ? { erro: r.__erro } : r),
      { status: r.__erro ? 400 : 200, headers: { 'Content-Type': 'application/json' } }));
  };

  function desenha() {
    const x = TXT[lingua()];
    let faixa = document.getElementById('demoFaixa');
    if (!faixa) {
      faixa = document.createElement('div'); faixa.id = 'demoFaixa'; faixa.setAttribute('data-sem-traducao', '');
      faixa.style.cssText = 'background:var(--forest-2);color:var(--gold);text-align:center;padding:7px 12px;font:600 14px/1.3 system-ui,sans-serif;border-bottom:2px solid var(--gold);letter-spacing:.02em';
      document.body.prepend(faixa);
    }
    faixa.textContent = x.faixa;
    let bt = document.getElementById('demoInstalar');
    if (!bt) {
      bt = document.createElement('a'); bt.id = 'demoInstalar'; bt.className = 'btn prim peq'; bt.setAttribute('data-sem-traducao', '');
      bt.href = D.link; bt.target = '_blank'; bt.rel = 'noopener';
      const caixa = document.querySelector('.topo .in'), sel = document.getElementById('idioma');
      if (caixa) caixa.insertBefore(bt, sel);
    }
    bt.textContent = x.botao;
  }

  window.addEventListener('DOMContentLoaded', () => {
    desenha();
    const sel = document.getElementById('idioma');
    if (sel) sel.addEventListener('change', () => setTimeout(desenha, 80));
    // abre a pasta de exemplo sozinha, assim que o programa terminar de ligar os botões
    let n = 0;
    const espera = setInterval(() => {
      const b = document.getElementById('btnAbrir');
      if ((b && b.onclick) || ++n > 60) {
        clearInterval(espera);
        const dir = document.getElementById('dir');
        if (b && b.onclick && dir) { dir.value = DIR[lingua()]; b.click(); }
      }
    }, 100);
  });
})();
