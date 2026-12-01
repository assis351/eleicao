// Uma linha por proposta. Somente totais e identificadores de participação são guardados.
function ultimaProposta(ss) {
  var aba = ss.getSheetByName("Propostas");
  if (!aba || aba.getLastRow() < 2) return null;
  var linha = aba.getLastRow(), v = aba.getRange(linha, 1, 1, 7).getValues()[0];
  return { aba: aba, linha: linha, id: v[0], texto: JSON.parse(v[1]), aberta: v[2] === true,
    totais: [Number(v[3]), Number(v[4]), Number(v[5])], participantes: JSON.parse(v[6]) };
}
function propostaPublica(p, apuracao) {
  if (!p) return null;
  var resumo = { id: p.id, texto: p.texto, aberta: p.aberta };
  if (apuracao && !p.aberta) resumo.totais = p.totais;
  return resumo;
}
function abrirProposta(p, ss) {
  var texto = String(p.texto || "").trim();
  if (!texto || texto.length > 4000) return erro("Informe a proposta em até 4.000 caracteres.");
  return comTrava(function () {
    if (eleicaoAtiva() !== "assembleia" || lerTudo(ss).settings.fase_aberta)
      return erro("Encerre a etapa da Assembleia antes de abrir a proposta.", 409);
    var anterior = ultimaProposta(ss);
    if (anterior && anterior.aberta) return erro("Já existe uma proposta aberta.", 409);
    var aba = ss.getSheetByName("Propostas") || ss.insertSheet("Propostas");
    if (!aba.getLastRow()) aba.appendRow(["ID", "Texto (JSON)", "Aberta", "Aprovo", "Não aprovo", "Abstenção", "Participantes"]);
    aba.appendRow([Utilities.getUuid(), JSON.stringify(texto), true, 0, 0, 0, "[]"]);
    SpreadsheetApp.flush();
    return { ok: true };
  });
}
function encerrarProposta(p, ss) {
  return comTrava(function () {
    var atual = ultimaProposta(ss);
    if (!atual || atual.id !== p.id) return erro("A proposta mudou. Atualize o painel.", 409);
    atual.aba.getRange(atual.linha, 3).setValue(false);
    SpreadsheetApp.flush();
    return {ok: true};
  });
}
function votarProposta(p, ss) {
  var opcoes = ["aprovo", "nao", "abstencao"], indice = opcoes.indexOf(p.opcao);
  if (indice < 0 || !String(p.name || "").trim() || !normalizarCodigo(p.doc)) return erro("Confira a identificação e a opção escolhida.");
  return comTrava(function () {
    var atual = ultimaProposta(ss);
    if (eleicaoAtiva() !== "assembleia" || !atual || !atual.aberta || atual.id !== p.id) return erro("Esta proposta já foi encerrada.", 409);
    var codigo = normalizarCodigo(p.doc);
    var eleitor = lerTudo(ss).voters.find(function (v) { return normalizarCodigo(v.doc) === codigo; });
    if (!eleitor || (eleitor.name.indexOf(PREFIXO_CODIGO) !== 0 && !mesmoPrimeiroNome(p.name, eleitor.name)))
      return erro("Confira seu nome e o código do cartão.", 404);
    if (atual.participantes.indexOf(eleitor.id) >= 0) return erro("Seu voto nesta proposta já está registrado.", 409);
    atual.totais[indice]++;
    atual.participantes.push(eleitor.id);
    atual.participantes.sort(function (a,b) { return a-b; });
    atual.aba.getRange(atual.linha, 4, 1, 4).setValues([atual.totais.concat(JSON.stringify(atual.participantes))]);
    SpreadsheetApp.flush();
    return {ok: true};
  });
}
