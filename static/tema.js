// Tema da tela: claro (padrão, as cores do site do usuário) ou escuro (as cores originais do programa). A escolha fica no navegador.
// Roda antes do estilo, para a página já abrir na cor certa, sem piscar.
(() => {
  const poe = (x) => { if (x === 'escuro') document.documentElement.dataset.tema = 'escuro'; else delete document.documentElement.dataset.tema; };
  try { poe(localStorage.getItem('tema')); } catch { /* sem localStorage */ }
  window.trocaTema = () => {
    const novo = document.documentElement.dataset.tema === 'escuro' ? 'claro' : 'escuro';
    poe(novo);
    try { localStorage.setItem('tema', novo); } catch { /* sem localStorage */ }
  };
})();
