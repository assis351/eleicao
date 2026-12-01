// Separa o controle de outros sites na mesma origem do GitHub Pages.
function abrirCanalTelao() {
  try { return new BroadcastChannel(`controle-telao:${new URL(".", location.href).pathname}`); }
  catch { return null; }
}
