// Separa o controle de outros sites na mesma origem do GitHub Pages.
function abrirCanalTelao() {
  try { return new BroadcastChannel(`controle-telao:${new URL(".", location.href).pathname}`); }
  catch { return null; }
}

function chaveAnuncio(eleicao) {
  return "aguardar-anuncio:" + new URL(".", location.href).pathname + ":" + eleicao;
}
function aguardaAnuncio(eleicao) {
  try { return localStorage.getItem(chaveAnuncio(eleicao)) === "1"; }
  catch { return false; }
}
