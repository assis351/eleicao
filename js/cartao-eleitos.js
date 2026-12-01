// Gera as artes na memória do navegador usando a apuração da aba Etapas.
async function prepararCartoes(saida, eleitos, mandato, eleicao) {
  const simbolo = new Image();
  simbolo.src = "img/simbolo.png";
  await simbolo.decode();
  const porPagina = 7;
  const paginas = Math.ceil(eleitos.length / porPagina);
  const itens = document.createDocumentFragment();
  for (let i = 0; i < paginas; i++) {
    const tela = document.createElement("canvas");
    tela.width = 1080;
    tela.height = 1350;
    const ctx = tela.getContext("2d");
    function texto(valor, x, y, fonte, cor, largura = 920) {
      ctx.font = fonte;
      ctx.fillStyle = cor;
      ctx.fillText(valor, x, y, largura);
    }
    ctx.fillStyle = "#f8f5eb";
    ctx.fillRect(0, 0, 1080, 1350);
    ctx.fillStyle = "#19382b";
    ctx.fillRect(0, 0, 1080, 330);
    ctx.fillStyle = "#f2c78b";
    ctx.fillRect(0, 325, 1080, 5);
    const escala = Math.min(110 / simbolo.width, 110 / simbolo.height);
    ctx.drawImage(simbolo, 74, 42, simbolo.width * escala, simbolo.height * escala);
    texto("Igreja Cristã Presbiteriana Missionária", 210, 109, "bold 36px Arial", "#ffffff", 790);
    texto("Liderança eleita", 72, 233, "bold 82px Georgia", "#fff9ed");
    texto(eleicao, 76, 294, "32px Arial", "#f2d9ac");
    texto("Mandato " + mandato, 76, 408, "bold 37px Arial", "#365842");
    eleitos.slice(i * porPagina, (i + 1) * porPagina).forEach((p, j) => {
      const y = 490 + j * 116;
      texto(p.cargo, 76, y, "bold 27px Arial", "#675335");
      texto(p.nome, 76, y + 51, "bold 48px Georgia", "#183528");
      ctx.fillStyle = "#d8ddce";
      ctx.fillRect(76, y + 76, 928, 2);
    });
    texto("ICPM", 76, 1280, "bold 28px Arial", "#365842");
    if (paginas > 1) texto((i + 1) + " / " + paginas, 895, 1280, "28px Arial", "#365842", 110);
    const link = document.createElement("a");
    link.className = "btn btn-contorno mt";
    link.href = tela.toDataURL("image/png");
    link.download = "ICPM-eleitos-" + (i + 1) + ".png";
    link.textContent = paginas === 1 ? "Baixar cartão em PNG" : "Baixar cartão " + (i + 1) + " de " + paginas;
    tela.style.cssText = "display:block;width:100%;max-width:310px;height:auto;margin-top:16px";
    tela.setAttribute("role", "img");
    tela.setAttribute("aria-label", "Cartão dos eleitos, página " + (i + 1));
    itens.append(tela, link);
  }
  saida.replaceChildren(itens);
}
