/* ================================================================
   SISTEMA DE VOTAÇÃO - ELEIÇÃO DE LIDERANÇA
   Igreja Cristã Presbiteriana Missionária

   Este script fica DENTRO da Planilha Google e faz o papel de
   servidor: confere o eleitor, grava o voto e calcula o resultado.
   As telas (HTML) ficam no GitHub Pages e conversam com ele.

   Abas da planilha (criadas sozinhas pela função "configurar"):
     Resultado      -> apuração pronta (atualiza a cada voto)
     Candidatos     -> nome, categoria e total de votos SIM / NÃO
     Eleitores      -> quem pode votar, se já votou e quando
     Configurações  -> nome da igreja, % mínimo, período, etapa atual etc.

   ETAPAS DA ELEIÇÃO (controladas pelo painel admin, aba "Etapas"):
     1) Pastores            -> SIM, NÃO ou BRANCO em cada nome
     2) Presbíteros         -> SIM, NÃO ou BRANCO em cada nome
     3) Diáconos            -> SIM, NÃO ou BRANCO em cada nome
     4) Diretoria           -> UMA votação, cargo a cargo, um nome indicado em cada:
                               Presidente, Vice-presidente, 1º Secretário, 2º Secretário e Tesoureiro.
                               SIM, NÃO ou BRANCO. O admin cadastra/troca os nomes na aba Candidatos.
     5) Exame de Contas     -> nomes cadastrados pelo admin; SIM, NÃO ou BRANCO;
                               os mais votados ocupam as vagas
   Em todas as etapas (menos Exame de Contas) é eleito quem passar do % mínimo de SIM.

   VOTO EM BRANCO: em toda cédula há a opção BRANCO. O resultado mostra SIM, NÃO e
   BRANCO, cada um com a sua % sobre o total de votos daquele nome. Para decidir
   quem é eleito, por padrão o branco NÃO conta (só SIM + NÃO, votos válidos);
   isso muda em Configurações ("Contar votos em branco no cálculo").

   VOTO SECRETO: a planilha guarda só o TOTAL de SIM e NÃO de cada
   candidato. Não existe nenhuma linha ligando um eleitor ao voto.
   ================================================================ */

// ===== SENHA DO PAINEL ADMINISTRATIVO (troque se quiser) =====
var ADMIN_USUARIO = PropertiesService.getScriptProperties().getProperty("ADMIN_USUARIO");
var ADMIN_SENHA = PropertiesService.getScriptProperties().getProperty("ADMIN_SENHA");

// Código da Planilha Google onde ficam os votos (o trecho entre /d/ e /edit no endereço dela).
// Deixe "" se o script foi criado pelo menu Extensões > Apps Script da própria planilha.
var ID_PLANILHA = PropertiesService.getScriptProperties().getProperty("ID_PLANILHA");

// Quanto tempo o admin fica logado (horas)
var SESSAO_HORAS = 12;

// fase = em qual etapa a categoria é votada | tipo: "simnao" (SIM/NÃO/BRANCO por nome)
// modo: "membro" = eleito quem passar do % mínimo (Pastores, Presbíteros, Diáconos)
//       "cargo"  = um nome indicado para o cargo; eleito se passar do % mínimo (diretoria)
//       "vagas"  = os mais votados ocupam as vagas (Exame de Contas)
// A ordem das categorias de uma etapa é a ordem das telas na cédula.
var CAT_ASSEMBLEIA = [
  { key: "pastor", label: "Pastores", singular: "Pastor", fase: 1, tipo: "simnao", modo: "membro" },
  { key: "presbitero", label: "Presbíteros", singular: "Presbítero", fase: 2, tipo: "simnao", modo: "membro" },
  { key: "diacono", label: "Diáconos", singular: "Diácono", fase: 3, tipo: "simnao", modo: "membro" },
  { key: "presidente", label: "Presidente", singular: "Presidente", fase: 4, tipo: "simnao", modo: "cargo", cargos: ["Presidente"] },
  { key: "vice", label: "Vice-presidente", singular: "Vice-presidente", fase: 4, tipo: "simnao", modo: "cargo", cargos: ["Vice-presidente"] },
  { key: "secretario1", label: "1º Secretário", singular: "1º Secretário", fase: 4, tipo: "simnao", modo: "cargo", cargos: ["1º Secretário"] },
  { key: "secretario2", label: "2º Secretário", singular: "2º Secretário", fase: 4, tipo: "simnao", modo: "cargo", cargos: ["2º Secretário"] },
  { key: "tesoureiro", label: "Tesoureiro", singular: "Tesoureiro", fase: 4, tipo: "simnao", modo: "cargo", cargos: ["Tesoureiro"] },
  { key: "exame", label: "Exame de Contas", singular: "Exame de Contas", fase: 5, tipo: "simnao", modo: "vagas", cargos: null } // vagas na aba Configurações
];

var FASES_ASSEMBLEIA = [
  { n: 1, label: "Pastores", como: "SIM, NÃO ou BRANCO em cada nome. Eleito quem passar do % mínimo." },
  { n: 2, label: "Presbíteros", como: "SIM, NÃO ou BRANCO em cada nome. Eleito quem passar do % mínimo." },
  { n: 3, label: "Diáconos", como: "SIM, NÃO ou BRANCO em cada nome. Eleito quem passar do % mínimo." },
  { n: 4, label: "Diretoria", como: "Uma votação só, cargo a cargo: Presidente → Vice-presidente → 1º Secretário → 2º Secretário → Tesoureiro. Os indicados eleitos nas etapas 1 a 3 entram sozinhos ao avançar; inclua ou retire nomes na aba Candidatos. SIM, NÃO ou BRANCO; fica com o cargo quem passar do % mínimo (em disputa, o de mais SIM)." },
  { n: 5, label: "Exame de Contas", como: "Você cadastra os nomes na aba Candidatos. SIM, NÃO ou BRANCO; os mais votados ocupam as vagas." }
];

// ---------------- VOTAÇÃO DA DIRETORIA DA EBD ----------------
// 4 votações separadas; em cada uma, um nome indicado (SIM/NÃO/BRANCO)
var CAT_EBD = [
  { key: "superintendente1", label: "1º Superintendente", singular: "1º Superintendente", fase: 1, tipo: "simnao", modo: "cargo", cargos: ["1º Superintendente"] },
  { key: "superintendente2", label: "2º Superintendente", singular: "2º Superintendente", fase: 2, tipo: "simnao", modo: "cargo", cargos: ["2º Superintendente"] },
  { key: "secretario1", label: "1º Secretário", singular: "1º Secretário", fase: 3, tipo: "simnao", modo: "cargo", cargos: ["1º Secretário"] },
  { key: "secretario2", label: "2º Secretário", singular: "2º Secretário", fase: 4, tipo: "simnao", modo: "cargo", cargos: ["2º Secretário"] }
];
var COMO_EBD = "Nome(s) indicado(s) para o cargo (cadastre ou troque na aba Candidatos). SIM, NÃO ou BRANCO; fica com o cargo quem passar do % mínimo (em disputa, o de mais SIM).";
var FASES_EBD = [
  { n: 1, label: "1º Superintendente", como: COMO_EBD },
  { n: 2, label: "2º Superintendente", como: COMO_EBD },
  { n: 3, label: "1º Secretário", como: COMO_EBD },
  { n: 4, label: "2º Secretário", como: COMO_EBD }
];

// As duas votações ficam na MESMA planilha, cada uma com as suas abas.
// O admin escolhe no painel qual está "no ar" (é a que o site mostra).
var ELEICOES = {
  assembleia: { id: "assembleia", nome: "Assembleia Geral", prefixo: "", titulo: "Eleição de Liderança 2026",
    categorias: CAT_ASSEMBLEIA, fases: FASES_ASSEMBLEIA },
  ebd: { id: "ebd", nome: "Diretoria da EBD", prefixo: "EBD ", titulo: "Eleição da Diretoria da EBD 2026",
    categorias: CAT_EBD, fases: FASES_EBD }
};
var ORDEM_ELEICOES = ["assembleia", "ebd"];
// valores da votação em uso nesta chamada (trocados por usarEleicao)
var ELEICAO = ELEICOES.assembleia, CATEGORIAS = CAT_ASSEMBLEIA, FASES = FASES_ASSEMBLEIA;

var CANDIDATOS_INICIAIS = [
  ["pastor", "Pr. Fábio Formagini", "Candidato à reeleição"],
  ["pastor", "Pb. Edilson Souza", ""],
  ["pastor", "Pb. Marcelo Cândida", ""],
  ["presbitero", "Pb. Rubem Oliveira", "Candidato à reeleição"],
  ["presbitero", "Pb. Daniel Bertuchi", "Candidato à reeleição"],
  ["presbitero", "Pb. Rosivaldo Santos", "Candidato à reeleição"],
  ["diacono", "Diac. Sergio Lopes", "Candidato à reeleição"],
  ["diacono", "Diac. Daniel Santos", "Candidato à reeleição"],
  ["diacono", "Diac. Humberto dos Santos", "Candidato à reeleição"],
  ["diacono", "Diac. Edvaldo Barbosa", "Candidato à reeleição"],
  ["diacono", "Diac. Isaias Formagini", "Candidato à reeleição"]
];

// Indicados para a Diretoria (etapa 4 da Assembleia). Ao avançar para a etapa 4, o sistema
// coloca em cada cargo SÓ quem foi eleito nas etapas 1 a 3. Cargo que já tiver nome cadastrado
// não é mexido. Depois, o admin inclui ou retira nomes à vontade na aba Candidatos.
// Mais de um nome no mesmo cargo = disputa (SIM/NÃO em cada; fica quem tiver mais SIM acima do %).
var INDICADOS_DIRETORIA = [
  ["presidente", "Pb. Marcelo Cândida"],
  ["vice", "Pr. Fábio Formagini"],
  ["vice", "Pb. Edilson Souza"],
  ["secretario1", "Pb. Daniel Bertuchi"],
  ["secretario2", "Diac. Humberto dos Santos"],
  ["tesoureiro", "Pb. Rubem Oliveira"]
];

// Linhas da aba Configurações: [chave interna, rótulo na planilha, valor padrão]
var CONFIG = [
  ["church_name", "Nome da igreja", "Igreja Cristã Presbiteriana Missionária"],
  ["title", "Título da eleição", "Eleição de Liderança 2026"],
  ["logo_url", "Logo (endereço da imagem)", ""],
  ["brand_colors", "Paleta de cores da identidade visual", ""],
  ["min_percent", "% mínimo de SIM para ser eleito (precisa ser MAIOR)", 50],
  ["start_at", "Início da votação (horário de Brasília)", ""],
  ["end_at", "Fim da votação (horário de Brasília)", ""],
  ["results_public", "Mostrar resultado ao público (Sim/Não)", "Não"],
  ["require_id", "Pedir nome e CPF antes de votar (Sim/Não)", "Não"],
  ["ballots", "Total de votos recebidos (não editar)", 0],
  ["fase", "Etapa atual: 1 a 5 (não editar - use o painel)", 1],
  ["fase_aberta", "Votação da etapa atual aberta (Sim/Não)", "Sim"],
  ["vagas_exame", "Vagas no Exame de Contas", 3],
  ["ballots_2", "Votos recebidos - Etapa 2 Presbíteros (não editar)", 0],
  ["ballots_3", "Votos recebidos - Etapa 3 Diáconos (não editar)", 0],
  ["ballots_4", "Votos recebidos - Etapa 4 Diretoria (não editar)", 0],
  ["brancos_tesoureiro", "Votos em branco - Tesoureiro (não editar)", 0],
  ["brancos_contam", "Contar votos em branco no cálculo de eleito (Sim/Não)", "Não"],
  ["ballots_5", "Votos recebidos - Etapa 5 Exame de Contas (não editar)", 0],
  ["usar_codigo", "Votar com código de votação (Sim/Não)", "Não"],
  ["presentes", "Membros presentes na assembleia (quórum)", 0],
  ["eleitos_publicos", "Página pública dos eleitos liberada (Sim/Não)", "Não"],
  ["telao_mensagens", "Mensagens do telão entre etapas (versículos e avisos; separe com uma linha em branco)", ""]
];

var CAB_CAND = ["ID", "Categoria", "Nome", "Descrição", "Foto", "Ordem", "Votos SIM", "Votos NÃO", "Votos BRANCO"];
var ABA_RES = "Resultado", ABA_CAND = "Candidatos", ABA_ELE = "Eleitores", ABA_CFG = "Configurações";

// qual votação está no ar (guardado nas Propriedades do script)
function eleicaoAtiva() {
  var id = PropertiesService.getScriptProperties().getProperty("ELEICAO_ATIVA");
  return ELEICOES[id] ? id : "assembleia";
}
// passa a usar as abas, etapas e categorias de uma votação
function usarEleicao(id) {
  ELEICAO = ELEICOES[id] || ELEICOES.assembleia;
  CATEGORIAS = ELEICAO.categorias; FASES = ELEICAO.fases;
  var p = ELEICAO.prefixo;
  ABA_RES = p + "Resultado"; ABA_CAND = p + "Candidatos"; ABA_ELE = p + "Eleitores"; ABA_CFG = p + "Configurações";
  CONFIG[1][2] = ELEICAO.titulo;
}
// chave própria de cada votação (memória rápida, ritmo de votos…)
function chaveEleicao(base) { return ELEICAO.id === "assembleia" ? base : base + "_" + ELEICAO.id; }
function resumoEleicoes() {
  return ORDEM_ELEICOES.map(function (id) { return { id: id, nome: ELEICOES[id].nome }; });
}
// categorias e etapas da votação, para o painel montar as telas
function catalogo() {
  return {
    categorias: CATEGORIAS.map(function (c) { return { key: c.key, label: c.label, singular: c.singular, fase: c.fase, modo: c.modo }; }),
    fases: FASES.map(function (f) { return { n: f.n, label: f.label, como: f.como || "" }; })
  };
}
var VERDE = "#22341a", VERDE_CLARO = "#eef2e2", LARANJA = "#e8792a", VERMELHO_CLARO = "#fee2e2";

/* ================================================================
   1) RODE ESTA FUNÇÃO UMA VEZ (botão "Executar" no editor)
   ================================================================ */
function configurar() {
  var ss = abrirPlanilha();
  ss.setSpreadsheetTimeZone("America/Sao_Paulo");
  ORDEM_ELEICOES.forEach(function (id) {
    usarEleicao(id);
    garantirAbas(ss);
    montarResultado(lerTudo(ss));
  });
  usarEleicao(eleicaoAtiva());
  segredo(); // cria a chave do login do admin
  Logger.log("Pronto! Agora clique em Implantar > Nova implantação > App da Web.");
}

// DIAGNÓSTICO: no editor, escolha "diagnosticar" na lista de funções e clique em Executar.
// O resultado aparece no "Registro de execução" logo abaixo.
function diagnosticar() {
  var log = function (t) { Logger.log(t); };
  try {
    var ss = abrirPlanilha();
    if (!ss) return log("ERRO: planilha não encontrada. Confira ID_PLANILHA no topo do código.");
    Sheets.Spreadsheets.get(ss.getId(), { fields: "spreadsheetId" });
    log("Serviço Google Sheets acessível.");
    log("Planilha: " + ss.getName());
    log("Abas: " + ss.getSheets().map(function (a) { return a.getName(); }).join(", "));
    usarEleicao(eleicaoAtiva());
    log("Votação no ar: " + ELEICAO.nome);
    [ABA_CAND, ABA_ELE, ABA_CFG, ABA_RES].forEach(function (n) {
      var a = ss.getSheetByName(n);
      log((a ? "ok  " : "FALTA ") + n + (a ? " (" + Math.max(0, a.getLastRow() - 1) + " linhas)" : " → será recriada sozinha"));
    });
    var d = lerTudo(ss);
    log("Leitura ok: " + d.candidates.length + " candidatos, " + d.voters.length + " eleitores, etapa " + d.settings.fase);
    ["info", "voters", "results", "stats"].forEach(function (acao) {
      try {
        var f = ACOES_PUBLICAS[acao] || ACOES_ADMIN[acao];
        if (!f) return;
        var r = f({ action: acao }, ss);
        log("ok  ação " + acao + (r && r.ok === false ? " → " + r.error : ""));
      } catch (e) { log("ERRO na ação " + acao + ": " + e.message + "\n" + (e.stack || "")); }
    });
    log("Diagnóstico concluído.");
  } catch (e) {
    log("ERRO: " + e.message + "\n" + (e.stack || ""));
  }
}

function abrirPlanilha() {
  return ID_PLANILHA ? SpreadsheetApp.openById(ID_PLANILHA) : SpreadsheetApp.getActiveSpreadsheet();
}

function garantirAbas(ss) {
  if (!ss.getSheetByName(ABA_CAND)) {
    var c = ss.insertSheet(ABA_CAND);
    cabecalho(c, CAB_CAND, [50, 100, 230, 230, 260, 60, 90, 90, 100]);
    var ordem = {};
    var iniciais = ELEICAO.id === "assembleia" ? CANDIDATOS_INICIAIS : [];
    var linhas = iniciais.map(function (x, i) {
      ordem[x[0]] = (ordem[x[0]] || 0) + 1;
      return [i + 1, singular(x[0]), x[1], x[2], "", ordem[x[0]], 0, 0, 0];
    });
    if (linhas.length) c.getRange(2, 1, linhas.length, 9).setValues(linhas);
  }
  if (!ss.getSheetByName(ABA_ELE)) {
    var e = ss.insertSheet(ABA_ELE);
    cabecalho(e, ["ID", "Nome", "CPF / Código", "Já votou", "Votou em", "Presente", "Protocolo do voto"], [50, 260, 130, 80, 140, 90, 140]);
    e.getRange("C:C").setNumberFormat("@");          // CPF como texto (não perde o zero)
    e.getRange("E:E").setNumberFormat("dd/MM/yyyy HH:mm");
  }
  if (!ss.getSheetByName(ABA_CFG)) {
    var g = ss.insertSheet(ABA_CFG);
    cabecalho(g, ["Configuração", "Valor"], [380, 320]);
    // votação nova (ex.: EBD) começa ENCERRADA: o admin cadastra os nomes e depois abre
    var novaFechada = ELEICAO.id !== "assembleia";
    g.getRange(2, 1, CONFIG.length, 2).setValues(CONFIG.map(function (x) {
      return [x[1], novaFechada && x[0] === "fase_aberta" ? "Não" : x[2]];
    }));
    g.getRange(6, 2, 2, 1).setNumberFormat("dd/MM/yyyy HH:mm");
  }
  if (!ss.getSheetByName(ABA_RES)) {
    var r = ss.insertSheet(ABA_RES, ELEICAO.id === "assembleia" ? 0 : Math.min(1, ss.getSheets().length));
    LARG_RES.forEach(function (w, i) { r.setColumnWidth(i + 1, w); });
  }
  // apaga a aba vazia "Página1"/"Sheet1" criada junto com a planilha
  ["Página1", "Sheet1", "Planilha1"].forEach(function (n) {
    var s = ss.getSheetByName(n);
    if (s && ss.getSheets().length > 1 && s.getLastRow() === 0) ss.deleteSheet(s);
  });
}

function cabecalho(aba, titulos, larguras) {
  aba.getRange(1, 1, 1, titulos.length).setValues([titulos])
    .setBackground(VERDE).setFontColor("#ffffff").setFontWeight("bold");
  aba.setFrozenRows(1);
  larguras.forEach(function (w, i) { aba.setColumnWidth(i + 1, w); });
}

/* ================================================================
   2) ENTRADA DO SITE (o GitHub Pages chama estas funções)
   ================================================================ */
function doGet(e) {
  return responder(tratar((e && e.parameter) || {}));
}

function doPost(e) {
  var dados = {};
  try { dados = JSON.parse((e && e.postData && e.postData.contents) || "{}"); } catch (err) { dados = {}; }
  return responder(tratar(dados));
}

// ---------- memória rápida dos dados da cédula (CacheService) ----------
var CACHE_INFO_SEG = 15; // no máximo 15 s de atraso se alguém editar a planilha à mão
function lerCacheInfo() {
  try {
    var t = CacheService.getScriptCache().get(chaveEleicao("info"));
    if (!t) return null;
    var info = JSON.parse(t);
    // início/fim da votação são conferidos na hora (não dependem da memória)
    if (info._s) { info.status = situacao(info._s); delete info._s; }
    return info;
  } catch (err) { return null; }
}
function gravarCacheInfo(info) {
  try {
    if (!info || !info.ok) return;
    var t = JSON.stringify(info);
    if (t.length < 90000) CacheService.getScriptCache().put(chaveEleicao("info"), t, CACHE_INFO_SEG);
  } catch (err) { /* sem memória rápida: segue normal */ }
}
function limparCacheInfo() {
  try { CacheService.getScriptCache().removeAll(["info", "info_ebd"]); } catch (err) { /* ok */ }
}

function responder(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function erro(msg, status, extra) {
  var r = { error: msg, status: status || 400 };
  if (extra) for (var k in extra) r[k] = extra[k];
  return r;
}

var ACOES_PUBLICAS = {
  info: acaoInfo, check: acaoConferir, vote: acaoVotar, results: acaoResultados, login: acaoLogin, me: acaoEu,
  proposta_votar: votarProposta, eleitos: acaoEleitos
};
var ACOES_ADMIN = {
  proposta_abrir: abrirProposta, proposta_encerrar: encerrarProposta,
  candidates: acaoCandidatos, candidate_save: acaoSalvarCandidato, candidate_delete: acaoExcluirCandidato,
  voters: acaoEleitores, voters_add: acaoAdicionarEleitores, voter_presence_save: acaoSalvarPresencaEleitor, voter_delete: acaoExcluirEleitor,
  settings: acaoLerConfig, settings_save: acaoSalvarConfig, reset: acaoZerar, upload: acaoUpload,
  fase_encerrar: acaoEncerrarFase, fase_abrir: acaoAbrirFase, fase_avancar: acaoAvancarFase,
  fase_voltar: acaoVoltarFase, fase_zerar: acaoZerarFase,
  codigos_gerar: acaoGerarCodigos, codigos_apagar: acaoApagarCodigos,
  eleitos_liberar: acaoLiberarEleitos,
  papel_info: acaoPapel, papel_salvar: acaoSalvarPapel,
  eleicao_trocar: acaoTrocarEleicao
};

// Troca a votação que está no ar (Assembleia Geral <-> Diretoria da EBD).
// Cada uma guarda os seus nomes, eleitores, votos e etapa; trocar não apaga nada.
function acaoTrocarEleicao(p, ss) {
  var id = String(p.eleicao || "");
  if (!ELEICOES[id]) return erro("Votação desconhecida.");
  if (id === ELEICAO.id) return { ok: true, eleicao: id };
  return comTrava(function () {
    var proposta = ultimaProposta(ss);
    if (proposta && proposta.aberta) return erro("Encerre a proposta antes de continuar.", 409);
    var atual = lerTudo(ss).settings;
    if (atual.fase_aberta && !p.forcar)
      return erro("A votação de " + ELEICAO.nome + " está ABERTA (etapa " + atual.fase + "). Encerre a etapa antes de trocar.", 409);
    usarEleicao(id);
    garantirAbas(ss);
    var d = lerTudo(ss);
    montarResultado(d);
    PropertiesService.getScriptProperties().setProperty("ELEICAO_ATIVA", id);
    limparCacheInfo();
    return { ok: true, eleicao: id, nome: ELEICAO.nome, fase: d.settings.fase, fase_aberta: d.settings.fase_aberta };
  });
}

function tratar(d) {
  try {
    usarEleicao(eleicaoAtiva());
    // RÁPIDO: os dados da cédula ficam guardados na memória do Google por alguns segundos,
    // assim quem abre o site nem precisa esperar a planilha abrir.
    if (d.action === "info") {
      var guardado = lerCacheInfo();
      if (guardado) return guardado;
    }
    var ss = abrirPlanilha();
    if (!ss) throw new Error("planilha não encontrada (confira ID_PLANILHA no topo do código)");
    // se alguma aba foi apagada ou renomeada, recria (sem mexer nas outras)
    if (!ss.getSheetByName(ABA_CAND) || !ss.getSheetByName(ABA_ELE) || !ss.getSheetByName(ABA_CFG) || !ss.getSheetByName(ABA_RES)) garantirAbas(ss);
    if (d.action === "info") {
      var info = acaoInfo(d, ss);
      if (ELEICAO.id === "assembleia") info.proposta = propostaPublica(ultimaProposta(ss), false);
      gravarCacheInfo(info);
      delete info._s;
      return info;
    }
    if (ACOES_PUBLICAS[d.action]) return ACOES_PUBLICAS[d.action](d, ss);
    if (ACOES_ADMIN[d.action]) {
      if (!tokenValido(d.token)) return erro("Não autorizado", 401);
      limparCacheInfo(); // o admin mudou algo: a próxima abertura do site já lê da planilha
      var r = ACOES_ADMIN[d.action](d, ss);
      limparCacheInfo();
      return r;
    }
    return erro("Ação desconhecida", 404);
  } catch (err) {
    console.error(err);
    // mostra o motivo (ajuda a descobrir o problema pelo próprio painel)
    var motivo = String((err && err.message) || err || "").slice(0, 200);
    return erro("Erro no servidor" + (motivo ? ": " + motivo : "") + ". Tente novamente.", 500);
  }
}

/* ================================================================
   3) LEITURA E GRAVAÇÃO NA PLANILHA
   ================================================================ */
function categoria(chave) {
  for (var i = 0; i < CATEGORIAS.length; i++) if (CATEGORIAS[i].key === chave) return CATEGORIAS[i];
  return null;
}
function categoriasDaFase(n) {
  return CATEGORIAS.filter(function (c) { return c.fase === n; });
}
function rotuloFase(n) { return FASES[n - 1] ? FASES[n - 1].label : ""; }
function chaveVotos(n) { return n === 1 ? "ballots" : "ballots_" + n; }

function singular(chave) {
  for (var i = 0; i < CATEGORIAS.length; i++) if (CATEGORIAS[i].key === chave) return CATEGORIAS[i].singular;
  return "";
}
// "membro" (Pastores/Presbíteros/Diáconos), "cargo" (diretoria) ou "vagas" (Exame de Contas)
function modoDaFase(n) {
  var c = categoriasDaFase(n)[0];
  return c ? c.modo : "membro";
}
function chaveCategoria(texto) {
  var t = semAcento(texto);
  for (var i = 0; i < CATEGORIAS.length; i++) if (semAcento(CATEGORIAS[i].singular) === t || CATEGORIAS[i].key === t) return CATEGORIAS[i].key;
  return null;
}
function semAcento(t) {
  return String(t == null ? "" : t).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim().replace(/\s+/g, " ");
}
function numero(v, padrao) { var n = parseInt(v, 10); return isNaN(n) ? padrao : n; }
function ehSim(v) { return ["sim", "s", "true", "1", "x", "yes"].indexOf(semAcento(v)) >= 0; }
function paraISO(v) {
  if (!v) return null;
  var d = v instanceof Date ? v : new Date(v);
  return isNaN(d.getTime()) ? null : d.toISOString();
}

function dadosDaAba(aba, colunas) {
  if (!aba) return [];
  var n = aba.getLastRow() - 1;
  return n > 0 ? aba.getRange(2, 1, n, colunas).getValues() : [];
}

function lerPaleta(valor) {
  try {
    var p = typeof valor === "string" ? JSON.parse(valor) : valor;
    if (p && /^#[0-9a-f]{6}$/i.test(p.primary) && /^#[0-9a-f]{6}$/i.test(p.accent)) return p;
  } catch (e) { /* usa a paleta padrão */ }
  return null;
}

function lerTudo(ss, semCandidatos) {
  var cfg = {};
  CONFIG.forEach(function (x) { cfg[x[0]] = x[2]; });
  var porRotulo = {};
  CONFIG.forEach(function (x) { porRotulo[x[1]] = x[0]; });
  porRotulo["Etapa atual: 1 a 4 (não editar - use o painel)"] = "fase"; // planilhas criadas antes da etapa 5
  // rótulos antigos (antes de separar Pastores, Presbíteros e Diáconos em etapas)
  porRotulo["Votos recebidos - Etapa 2 Presidente e Vice (não editar)"] = "ballots_2";
  porRotulo["Votos recebidos - Etapa 3 Tesoureiro (não editar)"] = "ballots_3";
  porRotulo["Votos recebidos - Etapa 4 Secretários (não editar)"] = "ballots_4";
  dadosDaAba(ss.getSheetByName(ABA_CFG), 2).forEach(function (l) {
    var chave = porRotulo[String(l[0]).trim()];
    if (chave) cfg[chave] = l[1];
  });
  var settings = {
    church_name: String(cfg.church_name || CONFIG[0][2]),
    title: String(cfg.title || CONFIG[1][2]),
    logo_url: cfg.logo_url ? String(cfg.logo_url) : null,
    brand_colors: lerPaleta(cfg.brand_colors),
    min_percent: Math.max(0, Math.min(99, numero(cfg.min_percent, 50))),
    start_at: paraISO(cfg.start_at),
    end_at: paraISO(cfg.end_at),
    results_public: ehSim(cfg.results_public),
    require_id: ehSim(cfg.require_id),
    ballots: numero(cfg.ballots, 0),
    fase: Math.max(1, Math.min(FASES.length, numero(cfg.fase, 1))),
    fase_aberta: ehSim(cfg.fase_aberta),
    vagas_exame: Math.max(1, Math.min(20, numero(cfg.vagas_exame, 3))),
    ballots_2: numero(cfg.ballots_2, 0),
    ballots_3: numero(cfg.ballots_3, 0),
    ballots_4: numero(cfg.ballots_4, 0),
    ballots_5: numero(cfg.ballots_5, 0),
    brancos_tesoureiro: numero(cfg.brancos_tesoureiro, 0),
    brancos_contam: ehSim(cfg.brancos_contam),
    usar_codigo: ehSim(cfg.usar_codigo),
    eleitos_publicos: ehSim(cfg.eleitos_publicos),
    telao_mensagens: String(cfg.telao_mensagens || "")
  };

  var linhasCandidatos = semCandidatos ? [] : dadosDaAba(ss.getSheetByName(ABA_CAND), 9);
  var candidatos = [];
  linhasCandidatos.forEach(function (l, i) {
    var cat = chaveCategoria(l[1]);
    if (!numero(l[0], 0) || !cat || !String(l[2]).trim()) return;
    candidatos.push({
      id: numero(l[0], 0), category: cat, name: String(l[2]).trim(),
      description: String(l[3] || "").trim() || null, photo_url: String(l[4] || "").trim() || null,
      sort_order: numero(l[5], 0), yes: numero(l[6], 0), no: numero(l[7], 0), blank: numero(l[8], 0), linha: i + 2
    });
  });

  var eleitores = lerEleitores(ss);
  settings.presentes = eleitores.filter(function (v) { return v.presente; }).length;
  return { ss: ss, settings: settings, candidates: candidatos, voters: eleitores, linhasCandidatos: linhasCandidatos };
}

function lerEleitores(ss) {
  var eleitores = [], aba = ss.getSheetByName(ABA_ELE);
  dadosDaAba(aba, Math.min(7, aba.getMaxColumns())).forEach(function (l, i) {
    if (!numero(l[0], 0) || !String(l[1]).trim() || l[2] === "") return;
    var doc = typeof l[2] === "number" ? ("00000000000" + l[2]).slice(-11) : String(l[2]).trim();
    eleitores.push({
      id: numero(l[0], 0), name: String(l[1]).trim(), doc: doc,
      has_voted: ehSim(l[3]), voted_at: paraISO(l[4]), presente: ehSim(l[5]),
      votoId: String(l[6] || ""), linha: i + 2
    });
  });
  return eleitores;
}

function ordenarCandidatos(lista) {
  var ordem = {};
  CATEGORIAS.forEach(function (c, i) { ordem[c.key] = i; });
  return lista.slice().sort(function (a, b) {
    return ordem[a.category] - ordem[b.category] || a.sort_order - b.sort_order || a.name.localeCompare(b.name);
  });
}

// Regrava a aba Candidatos inteira (usado pelo painel admin)
function gravarCandidatos(ss, lista) {
  var aba = ss.getSheetByName(ABA_CAND);
  aba.getRange(1, 1, 1, CAB_CAND.length).setValues([CAB_CAND]); // garante a coluna "Votos BRANCO"
  if (aba.getLastRow() > 1) aba.getRange(2, 1, aba.getLastRow() - 1, 9).clearContent();
  var linhas = ordenarCandidatos(lista).map(function (c) {
    return [c.id, singular(c.category), c.name, c.description || "", c.photo_url || "", c.sort_order, c.yes, c.no, c.blank || 0];
  });
  if (linhas.length) aba.getRange(2, 1, linhas.length, 9).setValues(linhas);
}

function garantirColunaPresenca(aba) {
  var colunas = aba.getMaxColumns();
  if (colunas < 6) aba.insertColumnsAfter(colunas, 6 - colunas);
  var cabecalho = aba.getRange(1, 6);
  if (cabecalho.getValue() !== "Presente") cabecalho.setValue("Presente");
}

// Regrava a aba Eleitores inteira (usado pelo painel admin)
function gravarEleitores(ss, lista) {
  var aba = ss.getSheetByName(ABA_ELE);
  garantirColunaPresenca(aba);
  if (aba.getMaxColumns() < 7) aba.insertColumnsAfter(6, 1);
  aba.getRange(1, 7).setValue("Protocolo do voto");
  if (aba.getLastRow() > 1) aba.getRange(2, 1, aba.getLastRow() - 1, 7).clearContent();
  var ordenada = lista.slice().sort(function (a, b) { return a.name.localeCompare(b.name); });
  var linhas = ordenada.map(function (v) {
    return [v.id, v.name, String(v.doc), v.has_voted ? "Sim" : "Não", v.voted_at ? new Date(v.voted_at) : "", v.presente ? "Sim" : "Não", v.has_voted ? v.votoId || "" : ""];
  });
  if (linhas.length) {
    // (sem setNumberFormat aqui: as colunas já são formatadas na criação da aba, e numa "tabela" do Planilhas isso dá erro)
    aba.getRange(2, 1, linhas.length, 7).setValues(linhas);
  }
}

// Grava um valor na aba Configurações (cria a linha se ainda não existir)
function gravarConfig(ss, chave, valor) {
  var rotulo = CONFIG.filter(function (x) { return x[0] === chave; })[0][1];
  var aba = ss.getSheetByName(ABA_CFG);
  var linhas = dadosDaAba(aba, 1);
  for (var i = 0; i < linhas.length; i++) {
    if (String(linhas[i][0]).trim() === rotulo) { aba.getRange(i + 2, 2).setValue(valor); return; }
  }
  aba.getRange(linhas.length + 2, 1, 1, 2).setValues([[rotulo, valor]]);
}

// Regrava a aba Configurações inteira, na ordem certa, a partir de "s" (settings)
function gravarTodasConfigs(ss, s) {
  var valor = {
    church_name: s.church_name, title: s.title, logo_url: s.logo_url || "", brand_colors: s.brand_colors ? JSON.stringify(s.brand_colors) : "",
    min_percent: s.min_percent,
    start_at: s.start_at ? new Date(s.start_at) : "", end_at: s.end_at ? new Date(s.end_at) : "",
    results_public: s.results_public ? "Sim" : "Não", require_id: s.require_id ? "Sim" : "Não",
    ballots: s.ballots, fase: s.fase, fase_aberta: s.fase_aberta ? "Sim" : "Não", vagas_exame: s.vagas_exame,
    ballots_2: s.ballots_2, ballots_3: s.ballots_3, ballots_4: s.ballots_4, ballots_5: s.ballots_5, brancos_tesoureiro: s.brancos_tesoureiro,
    brancos_contam: s.brancos_contam ? "Sim" : "Não",
    usar_codigo: s.usar_codigo ? "Sim" : "Não", presentes: s.presentes || 0,
    eleitos_publicos: s.eleitos_publicos ? "Sim" : "Não",
    telao_mensagens: textoSeguro(s.telao_mensagens)
  };
  var aba = ss.getSheetByName(ABA_CFG);
  var sobra = aba.getLastRow() - 1 - CONFIG.length;
  if (sobra > 0) aba.getRange(CONFIG.length + 2, 1, sobra, 2).clearContent();
  aba.getRange(2, 1, CONFIG.length, 2).setValues(CONFIG.map(function (x) { return [x[1], valor[x[0]]]; }));
  formatar(aba.getRange(6, 2, 2, 1), "dd/MM/yyyy HH:mm");
}

// Define o formato de número sem derrubar a gravação: se a aba virou "tabela" do Google Planilhas
// (colunas com tipo), o formato não pode ser mudado pelo script — nesse caso segue sem formatar.
function formatar(faixa, formato) {
  // o Planilhas grava em lote: o flush antes e depois faz o erro aparecer AQUI (e não numa gravação seguinte)
  try { SpreadsheetApp.flush(); faixa.setNumberFormat(formato); SpreadsheetApp.flush(); }
  catch (err) { console.warn("Formato não aplicado: " + err.message); }
}

// texto livre na planilha: um apóstrofo na frente impede que "=", "+", "-" ou "@" virem fórmula/número
function textoSeguro(v) {
  var t = String(v == null ? "" : v);
  return /^[=+\-@]/.test(t) ? "'" + t : t;
}

function proximoId(lista) {
  return lista.reduce(function (m, x) { return Math.max(m, x.id); }, 0) + 1;
}

/* ================================================================
   4) APURAÇÃO
   ================================================================ */
// Distribui os cargos pela colocação. Empate que impede saber quem fica
// com qual cargo vira status "empate" (o admin decide / vota de novo).
function atribuirCargos(lista, cargos, demais) {
  var algumVoto = lista.some(function (c) { return c.yes + c.no + (c.blank || 0) > 0; }) || lista.brancos > 0;
  lista.forEach(function (c) {
    c.cargo = null;
    if (!algumVoto) { c.status = null; return; }
    var grupo = lista.filter(function (o) { return o.yes === c.yes; }).length;
    var p = c.position;
    if (c.yes === 0 || p > cargos.length) {
      if (demais) { c.status = "eleito"; c.cargo = demais; } else c.status = "nao_eleito";
      return;
    }
    var faixa = cargos.slice(p - 1, p - 1 + grupo);
    var mesmoCargo = faixa.length === grupo && faixa.every(function (x) { return x === faixa[0]; });
    if (grupo === 1 || mesmoCargo) { c.status = "eleito"; c.cargo = cargos[p - 1]; }
    else c.status = "empate";
  });
}

function apurarQuorum(eleitores, papel) {
  var presentes = eleitores.filter(function (v) { return v.presente; });
  var digitais = presentes.filter(function (v) { return v.has_voted; }).length;
  var reservas = new Set(papel.reservas);
  var reservadosPresentes = presentes.filter(function (v) { return !v.has_voted && reservas.has(v.id); }).length;
  // Uma cédula em papel pode vir de qualquer reserva. Mostra os limites sem atribuir voto a um nome.
  var maximoPapel = Math.min(papel.quantidade, reservadosPresentes);
  var minimoPapel = Math.min(maximoPapel, Math.max(0, papel.quantidade - (reservas.size - reservadosPresentes)));
  return { presentes: presentes.length, votaramMin: digitais + minimoPapel, votaramMax: digitais + maximoPapel };
}

function apurar(d) {
  var papeis = {};
  FASES.forEach(function (f) { papeis[f.n] = lerPapel(f.n); });
  function totalFase(f) { return (d.settings[chaveVotos(f)] || 0) + papeis[f].quantidade; }
  var minimo = d.settings.min_percent, faseAtual = d.settings.fase;
  var categorias = CATEGORIAS.filter(function (cat) { return cat.fase <= faseAtual; }).map(function (cat) {
    var daCat = d.candidates.filter(function (c) { return c.category === cat.key; });
    var papel = papeis[cat.fase];
    daCat = daCat.map(function (c) {
      var t = papel.totais[c.id];
      return t ? Object.assign({}, c, { yes: c.yes + t[0], no: c.no + t[1], blank: (c.blank || 0) + t[2] }) : c;
    });
    var somaVotos = daCat.reduce(function (s, c) { return s + c.yes; }, 0);
    var brancosCat = cat.tipo === "escolha" ? (d.settings["brancos_" + cat.key] || 0) + (papel.brancos[cat.key] || 0) : 0;
    var contam = d.settings.brancos_contam;
    var lista = daCat.map(function (c) {
      var escolha = cat.tipo === "escolha";
      var blank = escolha ? brancosCat : c.blank || 0;
      // todosVotos = SIM + NÃO + BRANCO (ou, no "escolher 1", todos os votos da categoria)
      var todosVotos = escolha ? somaVotos + brancosCat : c.yes + c.no + blank;
      // base para decidir quem é eleito: só válidos, ou incluindo brancos
      var validos = escolha ? somaVotos : c.yes + c.no;
      var base = contam ? todosVotos : validos;
      var pct = base ? (c.yes / base) * 100 : 0;
      var pc = function (n) { return todosVotos ? (n / todosVotos) * 100 : 0; };
      return {
        id: c.id, category: c.category, name: c.name, description: c.description, photo_url: c.photo_url,
        yes: c.yes, no: escolha ? 0 : c.no, blank: blank, total: base, totalVotos: todosVotos,
        percent: pct,                                   // % usada para decidir (critério)
        pctSim: pc(c.yes), pctNao: escolha ? 0 : pc(c.no), pctBranco: pc(blank), // % sobre todos os votos
        noPercent: base && !escolha ? (c.no / base) * 100 : 0,
        status: todosVotos === 0 ? null : (pct > minimo ? "eleito" : "nao_eleito"), cargo: null
      };
    });
    lista.brancos = brancosCat;
    lista.sort(function (a, b) { return b.yes - a.yes || b.percent - a.percent || a.name.localeCompare(b.name); });
    lista.forEach(function (c) { c.position = lista.filter(function (o) { return o.yes > c.yes; }).length + 1; });
    if (cat.modo === "cargo") {
      // um nome: se passar do % mínimo, fica com o cargo.
      // disputa (2 ou mais nomes): entre os que passaram do %, fica o de maior % de SIM; empate no topo = refazer
      var aprovados = lista.filter(function (c) { return c.status === "eleito"; });
      var melhor = aprovados.reduce(function (m, c) { return Math.max(m, c.percent); }, -1);
      var topo = aprovados.filter(function (c) { return c.percent === melhor; });
      lista.forEach(function (c) {
        c.cargo = null;
        if (c.status !== "eleito") return;
        if (topo.length > 1 && topo.indexOf(c) >= 0) { c.status = "empate"; return; }
        if (topo[0] === c) c.cargo = cat.cargos[0];
        else c.status = "nao_eleito"; // passou do %, mas o outro teve mais SIM
      });
    } else if (cat.modo === "vagas") {
      var cargos = [];
      for (var i = 0; i < d.settings.vagas_exame; i++) cargos.push(cat.singular);
      atribuirCargos(lista, cargos, cat.demais);
    }
    return {
      key: cat.key, label: cat.label, singular: cat.singular, fase: cat.fase, tipo: cat.tipo, modo: cat.modo, demais: cat.demais || null,
      ballots: totalFase(cat.fase), blanks: brancosCat, candidates: lista
    };
  });
  var votaram = totalFase(faseAtual);
  var comId = d.settings.require_id || d.settings.usar_codigo;
  return {
    quorum: apurarQuorum(d.voters, papeis[faseAtual]),
    minPercent: minimo,
    brancosContam: d.settings.brancos_contam,
    requireId: comId,
    totalVoters: d.voters.length,
    // sem identificação, conta as cédulas recebidas
    totalBallots: votaram,
    participation: comId && d.voters.length ? (votaram / d.voters.length) * 100 : 0,
    fase: faseAtual, faseLabel: rotuloFase(faseAtual), faseAberta: d.settings.fase_aberta,
    fases: FASES.map(function (f) { return { n: f.n, label: f.label, ballots: totalFase(f.n) }; }),
    categories: categorias,
    eleicao: { id: ELEICAO.id, nome: ELEICAO.nome }, eleicoes: resumoEleicoes(), catalogo: catalogo(),
    updatedAt: new Date().toISOString(),
    settings: { church_name: d.settings.church_name, title: d.settings.title, logo_url: d.settings.logo_url,
      presentes: d.settings.presentes, usar_codigo: d.settings.usar_codigo, eleitos_publicos: d.settings.eleitos_publicos,
      telao_mensagens: d.settings.telao_mensagens }
  };
}

// Redesenha a aba "Resultado" com visual de painel (tudo em lote: poucas chamadas, para ser rápido)
// Colunas: A e L = margens · B posição · C candidato · D..I votos e % · J % p/ decidir · K situação
var LARG_RES = [18, 56, 250, 64, 76, 64, 76, 76, 86, 124, 150, 18];
var COR = {
  fundo: "#16220f", texto: "#22341a", suave: "#6b7280", claro: "#9ca3af", linha: "#e5e7eb",
  cartao: "#f4f6ee", cabec: "#eef2e2", zebra: "#fafbf7", pessego: "#f5b67e", folha: "#c9d6b8",
  eleitoBg: "#dcfce7", eleitoTx: "#166534", naoBg: "#fee2e2", naoTx: "#991b1b", empBg: "#fef3c7", empTx: "#92400e"
};

function atualizarResumosDaPlanilha() {
  return comTrava(function () {
    var ss = abrirPlanilha();
    var ativa = eleicaoAtiva();
    try {
      ORDEM_ELEICOES.forEach(function (id) {
        usarEleicao(id);
        montarResultado(lerTudo(ss));
      });
    } finally {
      usarEleicao(ativa);
    }
  });
}

function montarResultado(d) {
  var r = apurar(d), s = d.settings, NC = 12;
  var V = [], BG = [], FC = [], FW = [], FS = [], HA = [], NF = [], IT = [], ALT = [], BORDAS = [];
  function nova(altura, bg, de, ate) {
    V.push(Array(NC).fill("")); FC.push(Array(NC).fill(COR.texto)); FW.push(Array(NC).fill("normal"));
    FS.push(Array(NC).fill(10)); HA.push(Array(NC).fill("left")); NF.push(Array(NC).fill("@")); IT.push(Array(NC).fill("normal"));
    var b = Array(NC).fill(null);
    for (var c = (de == null ? 0 : de); c <= (ate == null ? NC - 1 : ate); c++) b[c] = bg || null;
    BG.push(b); ALT.push(altura || 24);
    return V.length - 1;
  }
  function cel(l, c, valor, o) {
    o = o || {};
    V[l][c] = valor;
    if (o.bg !== undefined) BG[l][c] = o.bg;
    if (o.fc) FC[l][c] = o.fc;
    if (o.b) FW[l][c] = "bold";
    if (o.fs) FS[l][c] = o.fs;
    if (o.ha) HA[l][c] = o.ha;
    if (o.nf) NF[l][c] = o.nf;
    if (o.it) IT[l][c] = "italic";
  }
  var votosEtapa = r.totalBallots;
  var aberta = r.faseAberta;

  // ---- faixa do topo ----
  nova(12, COR.fundo);
  cel(nova(22, COR.fundo), 1, String(s.church_name).toUpperCase(), { fc: COR.pessego, b: 1, fs: 9 });
  cel(nova(42, COR.fundo), 1, s.title + " — Apuração", { fc: "#ffffff", b: 1, fs: 20 });
  cel(nova(24, COR.fundo), 1, "Etapa " + r.fase + " de " + FASES.length + " · " + r.faseLabel + "   •   " +
    (aberta ? "Votação aberta" : "Votação encerrada") + "   •   Atualizado em " +
    Utilities.formatDate(new Date(), "America/Sao_Paulo", "dd/MM/yyyy 'às' HH:mm"), { fc: COR.folha, fs: 10 });
  nova(14, COR.fundo);
  var faixa = nova(5);
  for (var c = 0; c < NC; c++) BG[faixa][c] = misturar("#6f901b", "#e8792a", c / (NC - 1));
  nova(16);

  // ---- cartões de resumo ----
  var q = r.quorum, presentes = q.presentes;
  var part = presentes ? q.votaramMin / presentes : (r.requireId && r.totalVoters ? r.participation / 100 : null);
  if (presentes && q.votaramMin !== q.votaramMax) {
    part = (100 * q.votaramMin / presentes).toFixed(1).replace(".", ",") + "% a " +
      (100 * q.votaramMax / presentes).toFixed(1).replace(".", ",") + "%";
  }
  var cartoes = [
    [1, 2, "VOTOS NESTA ETAPA", votosEtapa, "0"],
    [3, 4, "ELEITORES CADASTRADOS", r.totalVoters, "0"],
    [5, 6, "PRESENTES", presentes, "0"],
    [7, 8, "PARTICIPAÇÃO", part == null ? "—" : part, typeof part === "number" ? "0.0%" : "@"],
    [9, 10, "PARA SER ELEITO", "mais de " + r.minPercent + "% de SIM", "@"]
  ];
  var lRot = nova(26), lVal = nova(36), lPe = nova(12);
  cartoes.forEach(function (k) {
    for (var c = k[0]; c <= k[1]; c++) { BG[lRot][c] = COR.cartao; BG[lVal][c] = COR.cartao; BG[lPe][c] = COR.cartao; }
    cel(lRot, k[0], k[2], { fc: COR.suave, b: 1, fs: 8 });
    var texto = typeof k[3] === "string";
    cel(lVal, k[0], k[3], { fc: COR.texto, b: 1, fs: texto ? 13 : 20, nf: k[4] });
    BORDAS.push([lRot, k[0], 3, k[1] - k[0] + 1, "cartao"]);
  });
  nova(8);
  cel(nova(18), 1, r.brancosContam
    ? "Critério: eleito quem tiver MAIS de " + r.minPercent + "% de SIM, contando os votos em branco no cálculo."
    : "Critério: eleito quem tiver MAIS de " + r.minPercent + "% de SIM sobre SIM + NÃO (o voto em branco não entra no cálculo).",
    { fc: COR.suave, fs: 9, it: 1 });
  nova(16);

  // ---- uma tabela por categoria ----
  r.categories.forEach(function (cat) {
    var escolha = cat.tipo === "escolha";
    var h = nova(34, COR.texto, 1, 10);
    cel(h, 1, "ETAPA " + cat.fase + "  ·  " + cat.label.toUpperCase(), { fc: "#ffffff", b: 1, fs: 12 });
    cel(h, 10, (cat.ballots || 0) + (cat.ballots === 1 ? " voto" : " votos"), { fc: COR.pessego, b: 1, ha: "right" });
    var cab = nova(26, COR.cabec, 1, 10);
    var titulos = escolha
      ? ["#", "Candidato", "Votos", "% votos", "", "", "", "", "% p/ decidir", cat.modo === "membro" ? "Situação" : "Cargo"]
      : ["#", "Candidato", "SIM", "% SIM", "NÃO", "% NÃO", "BRANCO", "% BRANCO", "% SIM p/ decidir", cat.modo === "membro" ? "Situação" : "Cargo"];
    titulos.forEach(function (t, k) { cel(cab, k + 1, t.toUpperCase(), { fc: COR.texto, b: 1, fs: 8, ha: k === 1 ? "left" : "center" }); });
    var ini = cab;
    if (!cat.candidates.length) cel(nova(28), 2, "Nenhum candidato nesta etapa", { fc: COR.claro, it: 1 });
    cat.candidates.forEach(function (c, n) {
      var l = nova(30, n % 2 ? COR.zebra : "#ffffff", 1, 10);
      var tem = c.totalVotos > 0, el = c.status === "eleito";
      var sit = el ? (c.cargo ? c.cargo.toUpperCase() : "✔  ELEITO")
        : c.status === "empate" ? "EMPATE" : c.status === "nao_eleito" ? (cat.modo === "vagas" ? "—" : "Não eleito") : "Sem votos";
      var pill = el ? [COR.eleitoBg, COR.eleitoTx] : c.status === "empate" ? [COR.empBg, COR.empTx]
        : c.status === "nao_eleito" && cat.modo !== "vagas" ? [COR.naoBg, COR.naoTx] : [undefined, COR.claro];
      cel(l, 1, tem ? c.position + "º" : "—", { fc: COR.suave, ha: "center" });
      cel(l, 2, c.name, { b: el ? 1 : 0, fs: 11 });
      var nums = escolha ? [[3, c.yes, "0"], [4, tem ? c.pctSim / 100 : "", "0.0%"]]
        : [[3, c.yes, "0"], [4, tem ? c.pctSim / 100 : "", "0.0%"], [5, c.no, "0"], [6, tem ? c.pctNao / 100 : "", "0.0%"],
           [7, c.blank, "0"], [8, tem ? c.pctBranco / 100 : "", "0.0%"]];
      nums.forEach(function (x) {
        var pct = x[2] === "0.0%";
        cel(l, x[0], x[1], { ha: "center", nf: x[1] === "" ? "@" : x[2], fc: pct ? COR.suave : COR.texto });
      });
      cel(l, 9, c.total ? c.percent / 100 : "—", { ha: "center", b: 1, nf: c.total ? "0.0%" : "@", fs: 11,
        fc: el ? COR.eleitoTx : COR.texto });
      cel(l, 10, sit, { ha: "center", b: 1, fs: 9, bg: pill[0], fc: pill[1] });
    });
    if (escolha) {
      var tv = cat.candidates.length ? cat.candidates[0].totalVotos : 0;
      var lb = nova(26, null, 1, 10);
      cel(lb, 2, "Votos em branco", { fc: COR.suave, it: 1 });
      cel(lb, 3, cat.blanks || 0, { fc: COR.suave, ha: "center", nf: "0" });
      if (tv) cel(lb, 4, cat.blanks / tv, { fc: COR.suave, ha: "center", nf: "0.0%" });
    }
    BORDAS.push([ini, 1, V.length - ini, 10, "tabela"]);
    nova(20);
  });
  cel(nova(20), 1, "Esta aba é refeita automaticamente a cada voto e a cada ação do painel — não edite aqui.", { fc: COR.claro, fs: 8, it: 1 });

  // ---- grava ----
  var aba = d.ss.getSheetByName(ABA_RES);
  var n = V.length;
  // se só os números mudaram (o caso de quase todo voto), grava só os valores: 1 chamada
  var assinatura = hashTexto(JSON.stringify([NF, BG, FC, FW, FS, IT, HA, ALT, BORDAS]));
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty(chaveEleicao("res_layout")) === assinatura && aba.getLastRow() === n) {
    aba.getRange(1, 1, n, NC).setValues(V);
    return;
  }
  aba.clear();
  var tudo = aba.getRange(1, 1, n, NC);
  tudo.setValues(V);
  tudo.setNumberFormats(NF);
  tudo.setBackgrounds(BG);
  tudo.setFontColors(FC);
  tudo.setFontWeights(FW);
  tudo.setFontSizes(FS);
  tudo.setFontStyles(IT);
  tudo.setHorizontalAlignments(HA);
  tudo.setVerticalAlignment("middle");
  tudo.setFontFamily("Roboto");
  BORDAS.forEach(function (b) {
    var faixaB = aba.getRange(b[0] + 1, b[1] + 1, b[2], b[3]);
    if (b[4] === "cartao") faixaB.setBorder(null, null, null, true, null, null, "#ffffff", SpreadsheetApp.BorderStyle.SOLID_THICK);
    else faixaB.setBorder(null, null, true, null, null, true, COR.linha, SpreadsheetApp.BorderStyle.SOLID);
  });
  // alturas das linhas (agrupa as iguais em sequência)
  for (var i = 0; i < n;) {
    var k = i;
    while (k + 1 < n && ALT[k + 1] === ALT[i]) k++;
    aba.setRowHeights(i + 1, k - i + 1, ALT[i]);
    i = k + 1;
  }
  var max = aba.getMaxRows();
  if (max > n) aba.setRowHeights(n + 1, max - n, 21);
  // só na primeira vez (ou se alguém mexer): larguras, sem linhas de grade, cor da aba
  if (aba.getColumnWidth(1) !== LARG_RES[0] || aba.getColumnWidth(3) !== LARG_RES[2]) {
    LARG_RES.forEach(function (w, c) { aba.setColumnWidth(c + 1, w); });
    aba.setHiddenGridlines(true);
    aba.setTabColor(LARANJA);
  }
  props.setProperty(chaveEleicao("res_layout"), assinatura);
}

function hashTexto(t) {
  var h = 0;
  for (var i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0;
  return t.length + ":" + h;
}

// mistura duas cores "#rrggbb" (t de 0 a 1) — usada na faixa verde → laranja
function misturar(a, b, t) {
  var x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16);
  var canal = function (sh) { return Math.round(((x >> sh) & 255) * (1 - t) + ((y >> sh) & 255) * t); };
  return "#" + [16, 8, 0].map(function (sh) { return ("0" + canal(sh).toString(16)).slice(-2); }).join("");
}

/* ================================================================
   5) AÇÕES PÚBLICAS (eleitores)
   ================================================================ */
function situacao(s) {
  var agora = new Date();
  // início/fim valem para a 1ª etapa; as outras o admin abre e encerra pelo painel
  if (s.fase === 1 && s.start_at && agora < new Date(s.start_at)) return "not_started";
  if (s.fase === 1 && s.end_at && agora > new Date(s.end_at)) return "closed";
  if (!s.fase_aberta) return "paused";
  return "open";
}

function msgFechada(st, s) {
  if (st === "not_started") return erro("A votação ainda não começou.", 403);
  if (st === "closed") return erro("Votação encerrada.", 403);
  return erro("A votação desta etapa está encerrada. Aguarde a próxima etapa.", 403, { paused: true });
}

function normalizarDoc(v) {
  var bruto = String(v == null ? "" : v).trim();
  var digitos = bruto.replace(/\D/g, "");
  if (digitos.length === 11 && /^[\d.\-\s]+$/.test(bruto)) return digitos;
  return bruto.replace(/\s+/g, "").toUpperCase();
}

function candidatosPublicos(d) {
  return ordenarCandidatos(d.candidates).map(function (c) {
    return { id: c.id, category: c.category, name: c.name, description: c.description, photo_url: c.photo_url, sort_order: c.sort_order };
  });
}

// código de votação: compara só letras e números (aceita minúsculas, espaços e traços)
function normalizarCodigo(v) { return String(v == null ? "" : v).toUpperCase().replace(/[^A-Z0-9]/g, ""); }

function eleitorPorNomeECodigo(lista, nome, doc, usarCodigo) {
  var nomeNorm = semAcento(nome), docNorm = normalizarDoc(doc);
  if (!nomeNorm || !docNorm || (usarCodigo && /^\d{11}$/.test(docNorm))) return null;
  return lista.find(function (v) {
    return !/^Código \d+$/i.test(v.name) &&
      semAcento(v.name) === nomeNorm && normalizarDoc(v.doc) === docNorm;
  }) || null;
}

function buscarEleitor(d, nome, doc, usarCodigo) {
  var v = eleitorPorNomeECodigo(d.voters, nome, doc, usarCodigo);
  if (!v) return erroIdentificacaoEleitor();
  if (v.has_voted) return { falha: erro("Você já votou nesta etapa.", 409, { alreadyVoted: true }) };
  if (lerPapel(d.settings.fase).reservas.indexOf(v.id) >= 0) return { falha: erro("Este eleitor está reservado para votar em papel.", 409) };
  return { eleitor: v };
}

function erroIdentificacaoEleitor() {
  Utilities.sleep(700);
  return { falha: erro("Confira o nome completo e o código cadastrados na aba Eleitores ou procure a mesa.", 404) };
}

function acaoInfo(p, ss) {
  var d = lerTudo(ss), s = d.settings;
  // só as categorias que têm nome cadastrado (um cargo sem indicado não aparece na cédula)
  var cats = categoriasDaFase(s.fase).filter(function (k) {
    return d.candidates.some(function (c) { return c.category === k.key; });
  });
  var chaves = cats.map(function (c) { return c.key; });
  return {
    ok: true, church_name: s.church_name, title: s.title, logo_url: s.logo_url, brand_colors: s.brand_colors,
    start_at: s.start_at, end_at: s.end_at, results_public: s.results_public, status: situacao(s),
    require_id: s.require_id, usar_codigo: s.usar_codigo, fase: s.fase, fase_label: rotuloFase(s.fase), fases: FASES,
    eleicao_id: ELEICAO.id, eleicao_nome: ELEICAO.nome,
    // só as categorias e os candidatos da etapa atual
    categories: cats,
    candidates: candidatosPublicos(d).filter(function (c) { return chaves.indexOf(c.category) >= 0; }),
    // usado só pela memória rápida para recalcular a situação na hora (não vai para o site)
    _s: { fase: s.fase, start_at: s.start_at, end_at: s.end_at, fase_aberta: s.fase_aberta }
  };
}

function acaoConferir(p, ss) {
  var d = lerTudo(ss, true), st = situacao(d.settings);
  if (st !== "open") return msgFechada(st, d.settings);
  var r = buscarEleitor(d, p.name, p.doc, d.settings.usar_codigo);
  if (r.falha) return r.falha;
  return { ok: true, firstName: r.eleitor.name.split(" ")[0] };
}

function acaoVotar(p, ss) {
  var votoId = p.voteId == null ? "" : p.voteId;
  if (votoId !== "" && (typeof votoId !== "string" || !/^[a-f0-9]{32}$/.test(votoId))) return erro("Protocolo inválido.");
  var respostas = p.answers;
  if (!respostas || typeof respostas !== "object" || Array.isArray(respostas)) return erro("Voto inválido.");
  var ids = Object.keys(respostas);
  // cada resposta: true (SIM / escolhido), false (NÃO / não escolhido) ou "branco"
  for (var i = 0; i < ids.length; i++) {
    var v = respostas[ids[i]];
    if (v !== true && v !== false && v !== "branco") return erro("Voto inválido.");
  }

  // TRAVA: só um voto é gravado por vez. Quem chega junto espera na fila.
  var trava = LockService.getScriptLock();
  if (!trava.tryLock(25000)) return erro("Muitas pessoas votando agora. Tente de novo em alguns segundos.", 503, { busy: true });
  try {
    if (eleicaoAtiva() !== ELEICAO.id || (p.eleicao != null && p.eleicao !== ELEICAO.id)) {
      return erro("A votação mudou. Recarregue a página.", 409);
    }
    var d = lerTudo(ss), st = situacao(d.settings);
    if (p.fase != null && p.fase !== d.settings.fase) return erro("A etapa mudou. Recarregue a página.", 409);
    var eleitor = eleitorPorNomeECodigo(d.voters, p.name, p.doc, d.settings.usar_codigo);
    if (eleitor && eleitor.has_voted && votoId && eleitor.votoId === votoId) {
      return comprovanteVoto(votoId, eleitor.voted_at);
    }
    if (st !== "open") return msgFechada(st, d.settings);
    if (!eleitor) return erroIdentificacaoEleitor().falha;
    if (eleitor.has_voted) return erro("Você já votou nesta etapa.", 409, { alreadyVoted: true });
    if (lerPapel(d.settings.fase).reservas.indexOf(eleitor.id) >= 0) return erro("Este eleitor está reservado para votar em papel.", 409);

    // precisa ter exatamente uma resposta para CADA candidato DA ETAPA ATUAL
    var cats = categoriasDaFase(d.settings.fase);
    var daFase = d.candidates.filter(function (c) { return cats.some(function (k) { return k.key === c.category; }); });
    if (!daFase.length) return erro("Ainda não há candidatos nesta etapa.");
    var porId = {};
    daFase.forEach(function (c) { porId[c.id] = c; });
    var completo = ids.length === daFase.length && daFase.every(function (c) {
      return Object.prototype.hasOwnProperty.call(respostas, String(c.id));
    });
    if (!completo) return erro("Responda todos os candidatos desta etapa. Se a lista mudou, recarregue a página.");
    // Valida a escolha única nos cargos com mais de um candidato.
    var cargosEbd = ["superintendente1", "superintendente2", "secretario1", "secretario2"];
    for (var cargoIndex = 0; cargoIndex < cats.length; cargoIndex++) {
      var cargo = cats[cargoIndex];
      var usaRegraPorCargo = (ELEICAO.id === "assembleia" && cargo.fase === 4)
        || (ELEICAO.id === "ebd" && cargosEbd.indexOf(cargo.key) !== -1);
      if (!usaRegraPorCargo) continue;

      var nomesDoCargo = daFase.filter(function (c) { return c.category === cargo.key; });
      if (nomesDoCargo.length < 2) continue;

      var votosSim = 0, votosBranco = 0;
      for (var nomeIndex = 0; nomeIndex < nomesDoCargo.length; nomeIndex++) {
        var resposta = respostas[nomesDoCargo[nomeIndex].id];
        if (resposta === true) votosSim++;
        else if (resposta === "branco") votosBranco++;
        else if (resposta !== false) return erro("Responda todos os nomes de " + cargo.label + ".");
      }
      if (votosSim > 1 || (votosBranco > 0 && votosBranco !== nomesDoCargo.length)) {
        return erro("Para " + cargo.label + ", escolha um nome, vote NÃO para todos ou vote em branco.");
      }
    }

    // nas categorias de "escolher 1 nome": exatamente um marcado, OU todos "branco" (voto em branco)
    var brancosEscolha = [];
    for (var j = 0; j < cats.length; j++) {
      if (cats[j].tipo !== "escolha") continue;
      var daCat = daFase.filter(function (c) { return c.category === cats[j].key; });
      var emBranco = daCat.every(function (c) { return respostas[c.id] === "branco"; });
      var marcados = daCat.filter(function (c) { return respostas[c.id] === true; }).length;
      var resto = daCat.every(function (c) { return respostas[c.id] === true || respostas[c.id] === false; });
      if (emBranco) { brancosEscolha.push(cats[j].key); continue; }
      if (marcados !== 1 || !resto) return erro("Escolha um nome (ou em branco) para " + cats[j].label + ".");
    }

    // soma no TOTAL de cada candidato (não guarda quem votou em quem)
    ids.forEach(function (k) {
      var c = porId[numero(k, -1)], v = respostas[k];
      if (categoria(c.category).tipo === "escolha") { if (v === true) c.yes += 1; return; }
      if (v === true) c.yes += 1;
      else if (v === false) c.no += 1;
      else c.blank += 1;
    });
    var agora = new Date();
    votoId = votoId || Utilities.getUuid().replace(/-/g, "").toLowerCase();
    var alteracoes = {};
    brancosEscolha.forEach(function (k) {
      var chave = "brancos_" + k;
      alteracoes[chave] = (d.settings[chave] || 0) + 1;
    });
    var chave = chaveVotos(d.settings.fase);
    alteracoes[chave] = (d.settings[chave] || 0) + 1;
    try {
      gravarVotoEmLote(d, eleitor, votoId, agora, alteracoes);
    } catch (e) {
      console.error("Gravação em lote: " + e.message);
      return erro("Ainda não foi possível confirmar o voto. Tente a mesma votação novamente.", 503, { busy: true });
    }
    eleitor.has_voted = true;
    eleitor.voted_at = agora.toISOString();
    Object.keys(alteracoes).forEach(function (k) { d.settings[k] = alteracoes[k]; });

    // Estes dados auxiliares podem ser reconstruídos sem repetir a gravação do voto.
    try { registrarMinuto(d.settings.fase, agora); } catch (e) { console.error("Ritmo: " + e.message); }
    try { montarResultado(d); SpreadsheetApp.flush(); } catch (e) { console.error("Resumo: " + e.message); }
    return comprovanteVoto(votoId, eleitor.voted_at);
  } finally {
    trava.releaseLock();
  }
}

function comprovanteVoto(id, quando) {
  return { ok: true, protocol: id.slice(0, 10).toUpperCase(), at: quando };
}

function valoresDoVoto(aba, linha, coluna, linhas) {
  return { updateCells: {
    start: { sheetId: aba.getSheetId(), rowIndex: linha - 1, columnIndex: coluna - 1 },
    rows: linhas.map(function (l) {
      return { values: l.map(function (v) {
        return { userEnteredValue: typeof v === "number" ? { numberValue: v } : { stringValue: String(v) } };
      }) };
    }),
    fields: "userEnteredValue"
  } };
}

function gravarVotoEmLote(d, eleitor, votoId, agora, alteracoes) {
  var ss = d.ss, abaCand = ss.getSheetByName(ABA_CAND), abaEle = ss.getSheetByName(ABA_ELE), abaCfg = ss.getSheetByName(ABA_CFG);
  var totais = [CAB_CAND.slice(6)].concat(d.linhasCandidatos.map(function (linha) { return linha.slice(6); }));
  d.candidates.forEach(function (c) { totais[c.linha - 1] = [c.yes, c.no, c.blank]; });
  var serial = Date.parse(Utilities.formatDate(agora, ss.getSpreadsheetTimeZone(), "yyyy-MM-dd'T'HH:mm:ss.SSS") + "Z") / 86400000 + 25569;
  var requests = [valoresDoVoto(abaCand, 1, 7, totais)];
  var colunas = abaEle.getMaxColumns();
  if (colunas < 7) requests.push({ appendDimension: { sheetId: abaEle.getSheetId(), dimension: "COLUMNS", length: 7 - colunas } });
  requests.push(valoresDoVoto(abaEle, 1, 7, [["Protocolo do voto"]]));
  requests.push(valoresDoVoto(abaEle, eleitor.linha, 4, [["Sim", serial]]));
  requests.push(valoresDoVoto(abaEle, eleitor.linha, 7, [[votoId]]));

  var rotulos = dadosDaAba(abaCfg, 1).map(function (l) { return String(l[0]).trim(); });
  Object.keys(alteracoes).forEach(function (chave) {
    var campo = CONFIG.find(function (item) { return item[0] === chave; });
    if (!campo) throw new Error("Contador desconhecido: " + chave);
    var rotulo = campo[1], indice = rotulos.indexOf(rotulo);
    if (indice < 0) {
      requests.push(valoresDoVoto(abaCfg, rotulos.length + 2, 1, [[rotulo, alteracoes[chave]]]));
      rotulos.push(rotulo);
    } else {
      requests.push(valoresDoVoto(abaCfg, indice + 2, 2, [[alteracoes[chave]]]));
    }
  });
  Sheets.Spreadsheets.batchUpdate({ requests: requests }, ss.getId());
}

function acaoResultados(p, ss) {
  var d = lerTudo(ss);
  var admin = tokenValido(p.token);
  if (!d.settings.results_public && !admin) return { ok: true, hidden: true };
  var r = apurar(d);
  if (admin && ELEICAO.id === "assembleia") r.proposta = propostaPublica(ultimaProposta(ss), true);
  if (admin) r.ritmo = lerRitmo(d.settings.fase);
  r.ok = true;
  return r;
}

/* ---- ritmo da votação: quantos votos chegaram em cada minuto (só a contagem; nada sobre o voto) ---- */
function ritmoBruto(props) {
  try { var r = JSON.parse(props.getProperty(chaveEleicao("ritmo")) || "null"); return r && r.m ? r : { f: 0, m: {} }; }
  catch (e) { return { f: 0, m: {} }; }
}
function registrarMinuto(fase, quando) {
  var props = PropertiesService.getScriptProperties();
  var r = ritmoBruto(props);
  if (r.f !== fase) r = { f: fase, m: {} };
  var min = Math.floor(quando.getTime() / 60000);
  r.m[min] = (r.m[min] || 0) + 1;
  var chaves = Object.keys(r.m).sort(function (a, b) { return a - b; });
  while (chaves.length > 480) delete r.m[chaves.shift()]; // guarda até 8 horas
  props.setProperty(chaveEleicao("ritmo"), JSON.stringify(r));
}
function lerRitmo(fase) {
  var r = ritmoBruto(PropertiesService.getScriptProperties());
  if (r.f !== fase) return { fase: fase, minutos: [], agora: Date.now() };
  var lista = Object.keys(r.m).map(function (k) { return [Number(k), r.m[k]]; }).sort(function (a, b) { return a[0] - b[0]; });
  return { fase: fase, minutos: lista, agora: Date.now() };
}
function zerarRitmo() { PropertiesService.getScriptProperties().setProperty(chaveEleicao("ritmo"), ""); }

/* ================================================================
   6) LOGIN DO ADMIN
   ================================================================ */
function segredo() {
  var props = PropertiesService.getScriptProperties();
  var s = props.getProperty("SEGREDO");
  if (!s) { s = Utilities.getUuid() + Utilities.getUuid(); props.setProperty("SEGREDO", s); }
  return s;
}

function assinar(texto) {
  return Utilities.computeHmacSha256Signature(texto, segredo()).map(function (b) {
    return ("0" + (b & 0xff).toString(16)).slice(-2);
  }).join("");
}

function tokenValido(token) {
  if (!token || String(token).indexOf(".") < 0) return false;
  var partes = String(token).split(".");
  return assinar(partes[0]) === partes[1] && Number(partes[0]) > Date.now();
}

function acaoLogin(p) {
  if (String(p.user || "") !== ADMIN_USUARIO || String(p.password || "") !== ADMIN_SENHA) {
    Utilities.sleep(800); // dificulta tentativas em massa
    return erro("Usuário ou senha incorretos.", 401);
  }
  var exp = String(Date.now() + SESSAO_HORAS * 3600 * 1000);
  return { ok: true, token: exp + "." + assinar(exp) };
}

function acaoEu(p) {
  return { ok: true, admin: tokenValido(p.token) };
}

/* ================================================================
   7) AÇÕES DO ADMIN
   ================================================================ */
function comTrava(fn) {
  var trava = LockService.getScriptLock();
  if (!trava.tryLock(25000)) return erro("Sistema ocupado. Tente de novo.", 503, { busy: true });
  try { return fn(); } finally { SpreadsheetApp.flush(); trava.releaseLock(); }
}

function acaoCandidatos(p, ss) {
  return { ok: true, list: candidatosPublicos(lerTudo(ss)) };
}

function acaoSalvarCandidato(p, ss) {
  var c = p.candidate || {};
  var dados = {
    category: c.category, name: String(c.name || "").trim(),
    description: String(c.description || "").trim() || null, photo_url: String(c.photo_url || "").trim() || null,
    sort_order: numero(c.sort_order, 0)
  };
  if (!dados.name || !singular(dados.category)) return erro("Informe nome e categoria.");
  return comTrava(function () {
    var d = lerTudo(ss);
    var anterior = c.id && d.candidates.find(function (x) { return x.id === numero(c.id, -1); });
    if ([dados.category, anterior && anterior.category].some(function (key) {
      var cat = key && categoria(key);
      return cat && lerPapel(cat.fase).quantidade > 0;
    })) return erro("Remova o lançamento em papel antes de alterar candidatos desta etapa.");
    if (c.id) {
      var alvo = d.candidates.filter(function (x) { return x.id === numero(c.id, -1); })[0];
      if (!alvo) return erro("Candidato não encontrado.", 404);
      for (var k in dados) alvo[k] = dados[k]; // mantém os votos dele
    } else {
      dados.id = proximoId(d.candidates); dados.yes = 0; dados.no = 0; dados.blank = 0;
      d.candidates.push(dados);
    }
    gravarCandidatos(ss, d.candidates);
    montarResultado(d);
    return { ok: true };
  });
}

function acaoExcluirCandidato(p, ss) {
  return comTrava(function () {
    var d = lerTudo(ss);
    var alvo = d.candidates.find(function (c) { return c.id === numero(p.id, -1); });
    if (alvo && lerPapel(categoria(alvo.category).fase).quantidade) return erro("Remova o lançamento em papel antes de excluir candidatos desta etapa.");
    d.candidates = d.candidates.filter(function (x) { return x.id !== numero(p.id, -1); });
    gravarCandidatos(ss, d.candidates);
    montarResultado(d);
    return { ok: true };
  });
}

function acaoEleitores(p, ss) {
  var lista = lerEleitores(ss).map(function (v) {
    return { id: v.id, name: v.name, doc: v.doc, has_voted: v.has_voted, voted_at: v.voted_at, presente: v.presente };
  });
  return { ok: true, list: lista };
}

function acaoAdicionarEleitores(p, ss) {
  var lista = p.voters;
  if (!lista || !lista.length) return erro("Nenhum eleitor enviado.");
  return comTrava(function () {
    var d = lerTudo(ss);
    var docs = {};
    d.voters.forEach(function (v) { docs[normalizarDoc(v.doc)] = true; });
    var ins = 0, exist = 0, inval = 0;
    lista.forEach(function (v) {
      var nome = String((v && v.name) || "").trim(), doc = normalizarDoc(v && v.doc);
      if (!nome || !doc) { inval++; return; }
      if (docs[doc]) { exist++; return; }
      docs[doc] = true;
      d.voters.push({ id: proximoId(d.voters), name: nome, doc: doc, has_voted: false, voted_at: null });
      ins++;
    });
    if (ins) { gravarEleitores(ss, d.voters); montarResultado(d); }
    return { ok: true, inserted: ins, skipped: exist, invalid: inval };
  });
}

function acaoSalvarPresencaEleitor(p, ss) {
  if (p.eleicao !== ELEICAO.id) return erro("A votação mudou. Recarregue o painel.", 409);
  if (typeof p.presente !== "boolean") return erro("Presença inválida.");
  return comTrava(function () {
    var d = lerTudo(ss);
    var v = d.voters.find(function (eleitor) { return eleitor.id === p.id && eleitor.doc === p.doc; });
    if (!v) return erro("Eleitor não encontrado. Recarregue a lista.", 404);
    var aba = ss.getSheetByName(ABA_ELE);
    garantirColunaPresenca(aba);
    aba.getRange(v.linha, 6).setValue(p.presente ? "Sim" : "Não");
    v.presente = p.presente;
    montarResultado(d);
    return { ok: true };
  });
}

function acaoExcluirEleitor(p, ss) {
  return comTrava(function () {
    var d = lerTudo(ss);
    if (FASES.some(function (f) { return lerPapel(f.n).reservas.indexOf(numero(p.id, -1)) >= 0; }))
      return erro("Retire a reserva para papel antes de remover o eleitor.");
    d.voters = d.voters.filter(function (v) { return v.id !== numero(p.id, -1); });
    gravarEleitores(ss, d.voters);
    montarResultado(d);
    return { ok: true };
  });
}

function acaoLerConfig(p, ss) {
  var r = lerTudo(ss).settings;
  r.ok = true;
  r.spreadsheet_url = ss.getUrl();
  return r;
}

function acaoSalvarConfig(p, ss) {
  var b = p.settings || {};
  var ini = b.start_at ? new Date(b.start_at) : null, fim = b.end_at ? new Date(b.end_at) : null;
  if (ini && fim && fim <= ini) return erro("O fim precisa ser depois do início.");
  return comTrava(function () {
    var s = lerTudo(ss).settings; // mantém etapa atual e contagens
    s.church_name = String(b.church_name || CONFIG[0][2]).trim();
    s.title = String(b.title || CONFIG[1][2]).trim();
    s.logo_url = String(b.logo_url || "").trim();
    s.brand_colors = lerPaleta(b.brand_colors);
    s.min_percent = Math.max(0, Math.min(99, numero(b.min_percent, 50)));
    s.start_at = ini ? ini.toISOString() : null;
    s.end_at = fim ? fim.toISOString() : null;
    s.results_public = !!b.results_public;
    s.require_id = !!b.require_id;
    s.usar_codigo = !!b.usar_codigo;
    s.vagas_exame = Math.max(1, Math.min(20, numero(b.vagas_exame, s.vagas_exame)));
    s.brancos_contam = !!b.brancos_contam;
    if (b.telao_mensagens != null) s.telao_mensagens = String(b.telao_mensagens).replace(/\r/g, "").trim().slice(0, 3000);
    if (!(s.require_id || s.usar_codigo) && FASES.some(function (f) { return lerPapel(f.n).reservas.length; }))
      return erro("Mantenha a identificação ligada enquanto houver reservas para papel.");
    gravarTodasConfigs(ss, s);
    montarResultado(lerTudo(ss));
    return { ok: true };
  });
}

function acaoZerar(p, ss) {
  if (p.confirm !== "ZERAR") return erro("Confirmação inválida.");
  return comTrava(function () {
    var d = lerTudo(ss);
    // mantém todos os nomes cadastrados (inclusive os da diretoria); só apaga os votos
    d.candidates.forEach(function (c) { c.yes = 0; c.no = 0; c.blank = 0; });
    d.voters.forEach(function (v) { v.has_voted = false; v.voted_at = null; });
    gravarCandidatos(ss, d.candidates);
    gravarEleitores(ss, d.voters);
    var s = d.settings;
    s.ballots = 0; s.ballots_2 = 0; s.ballots_3 = 0; s.ballots_4 = 0; s.ballots_5 = 0; s.brancos_tesoureiro = 0;
    s.fase = 1; s.fase_aberta = true;
    gravarTodasConfigs(ss, s);
    FASES.forEach(function (f) { PropertiesService.getScriptProperties().deleteProperty(chavePapel(f.n)); });
    zerarRitmo();
    montarResultado(lerTudo(ss));
    return { ok: true };
  });
}

// Foto do candidato ou logo: salva no Google Drive e devolve o link
function acaoUpload(p) {
  if (!p.base64) return erro("Nenhum arquivo.");
  var bytes = Utilities.base64Decode(String(p.base64));
  if (bytes.length > 5 * 1024 * 1024) return erro("Imagem muito grande (máximo 5 MB).");
  var pastas = DriveApp.getFoldersByName("Fotos - Votação");
  var pasta = pastas.hasNext() ? pastas.next() : DriveApp.createFolder("Fotos - Votação");
  var arquivo = pasta.createFile(Utilities.newBlob(bytes, "image/jpeg", "foto-" + Date.now() + ".jpg"));
  arquivo.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return { ok: true, url: "https://drive.google.com/thumbnail?id=" + arquivo.getId() + "&sz=w600" };
}

/* ================================================================
   8) ETAPAS (painel admin > aba "Etapas")
   ================================================================ */
function acaoEncerrarFase(p, ss) {
  return comTrava(function () {
    var d = lerTudo(ss);
    d.settings.fase_aberta = false;
    gravarTodasConfigs(ss, d.settings);
    montarResultado(lerTudo(ss));
    return { ok: true };
  });
}

function acaoAbrirFase(p, ss) {
  return comTrava(function () {
    var proposta = ultimaProposta(ss);
    if (proposta && proposta.aberta) return erro("Encerre a proposta antes de continuar.", 409);
    var d = lerTudo(ss), s = d.settings;
    var cats = categoriasDaFase(s.fase), aviso = "";
    var n = d.candidates.filter(function (c) { return cats.some(function (k) { return k.key === c.category; }); }).length;
    if (!n) return erro("Cadastre os nomes desta etapa antes de abrir a votação (aba Candidatos).");
    if (modoDaFase(s.fase) === "cargo") {
      var conf = conferirDiretoria(d, s.fase);
      if (conf.vazios.length) aviso = "Sem nome indicado (não aparece na cédula): " + conf.vazios.join(", ") + ".";
      if (conf.naoEleitos.length) aviso += (aviso ? " " : "") + "Atenção: não foram eleitos nas etapas anteriores: " + conf.naoEleitos.join(", ") + ".";
    }
    s.fase_aberta = true;
    gravarTodasConfigs(ss, s);
    montarResultado(lerTudo(ss));
    return { ok: true, aviso: aviso };
  });
}

// nome sem título (Pr., Pb., Diac. …) e sem acento, para comparar
function nomeBase(nome) {
  return semAcento(nome).replace(/^((rev|pr|pb|presb|diac|dc|ir|irmao|irma|sr|sra|dr|dra)\.?\s+)+/, "").trim();
}

// Coloca os INDICADOS_DIRETORIA eleitos nos cargos que ainda estão vazios. Devolve um resumo.
function preencherIndicados(ss, d, fase) {
  var r = apurar(d), eleitos = {};
  r.categories.forEach(function (k) {
    if (k.modo !== "membro") return;
    k.candidates.forEach(function (c) { if (c.status === "eleito") eleitos[nomeBase(c.name)] = c; });
  });
  var cats = CATEGORIAS.filter(function (k) { return k.fase === fase && k.modo === "cargo"; });
  var vazios = cats.filter(function (k) { return !d.candidates.some(function (c) { return c.category === k.key; }); });
  if (!vazios.length) return "";
  var id = proximoId(d.candidates), colocados = [], fora = [];
  vazios.forEach(function (k) {
    var ordem = 0;
    INDICADOS_DIRETORIA.filter(function (x) { return x[0] === k.key; }).forEach(function (x) {
      var e = eleitos[nomeBase(x[1])];
      if (!e) { fora.push(x[1] + " (" + k.singular + ")"); return; }
      ordem++;
      d.candidates.push({ id: id++, category: k.key, name: e.name, description: null, photo_url: e.photo_url || null,
        sort_order: ordem, yes: 0, no: 0, blank: 0 });
      colocados.push(k.singular + ": " + e.name);
    });
  });
  if (colocados.length) gravarCandidatos(ss, d.candidates);
  return (colocados.length ? "Colocados automaticamente: " + colocados.join(" · ") + "." : "") +
    (fora.length ? " Não entraram (não foram eleitos): " + fora.join(", ") + "." : "");
}

// confere os cargos da diretoria: quais estão sem nome, com mais de um nome, ou com alguém que não foi eleito
function conferirDiretoria(d, fase) {
  var r = apurar(d), eleitos = {};
  r.categories.forEach(function (k) {
    if (k.modo !== "membro") return;
    k.candidates.forEach(function (c) { if (c.status === "eleito") eleitos[nomeBase(c.name)] = true; });
  });
  var etapasMembroFeitas = r.categories.some(function (k) { return k.modo === "membro" && k.ballots > 0; });
  var vazios = [], duplicados = [], naoEleitos = [], indicados = [];
  CATEGORIAS.filter(function (k) { return k.modo === "cargo" && (!fase || k.fase === fase); }).forEach(function (k) {
    var nomes = d.candidates.filter(function (c) { return c.category === k.key; });
    if (!nomes.length) vazios.push(k.singular);
    if (nomes.length > 1) duplicados.push(k.singular);
    nomes.forEach(function (c) {
      indicados.push(k.singular + ": " + c.name);
      if (etapasMembroFeitas && !eleitos[nomeBase(c.name)]) naoEleitos.push(c.name + " (" + k.singular + ")");
    });
  });
  return { vazios: vazios, duplicados: duplicados, naoEleitos: naoEleitos, indicados: indicados };
}

// Prepara a próxima etapa (fica ENCERRADA até o admin clicar em "Abrir votação")
function acaoAvancarFase(p, ss) {
  return comTrava(function () {
    var d = lerTudo(ss), s = d.settings, prox = s.fase + 1, aviso = "";
    if (s.fase >= FASES.length) return erro("Esta já é a última etapa.");
    if (s.fase_aberta) return erro("Encerre a votação da etapa atual antes de avançar.");
    if (lerPapel(prox).reservas.length) return erro("A próxima etapa já tem reservas para papel. Confira a etapa antes de avançar.");
    var r = apurar(d);

    // empate nas vagas: precisa refazer antes de seguir
    var empatada = r.categories.filter(function (c) {
      return c.fase === s.fase && c.candidates.some(function (x) { return x.status === "empate"; });
    })[0];
    if (empatada) return erro("Houve empate em " + empatada.label + ". Use 'Zerar votos desta etapa' e votem de novo.");

    if (modoDaFase(prox) === "cargo") {
      var auto = ELEICAO.id === "assembleia" ? preencherIndicados(ss, d, prox) : "";
      if (auto) d = lerTudo(ss);
      var conf = conferirDiretoria(d, prox);
      aviso = conf.indicados.length ? "Indicados: " + conf.indicados.join(" · ") + "." : "Nenhum nome indicado ainda para " + rotuloFase(prox) + ".";
      if (conf.vazios.length) aviso += " Falta indicar: " + conf.vazios.join(", ") + ".";
      if (conf.duplicados.length) aviso += " Em disputa: " + conf.duplicados.join(", ") + ".";
      if (conf.naoEleitos.length) aviso += " ATENÇÃO, não foram eleitos nas etapas anteriores: " + conf.naoEleitos.join(", ") + " — troque na aba Candidatos.";
      if (auto) aviso = auto + (conf.vazios.length ? " Falta indicar: " + conf.vazios.join(", ") + "." : "") +
        (conf.duplicados.length ? " Em disputa: " + conf.duplicados.join(", ") + "." : "");
    } else {
      var chaves = categoriasDaFase(prox).map(function (c) { return c.key; });
      var n = d.candidates.filter(function (c) { return chaves.indexOf(c.category) >= 0; }).length;
      aviso = n ? n + " nome(s) cadastrado(s) para " + rotuloFase(prox) + "."
        : "Cadastre os nomes de " + rotuloFase(prox) + " na aba Candidatos antes de abrir a votação.";
    }
    // cada etapa é uma votação nova: libera todos os eleitores de novo
    d.voters.forEach(function (v) { v.has_voted = false; v.voted_at = null; });
    gravarEleitores(ss, d.voters);
    s.fase = prox; s.fase_aberta = false; s[chaveVotos(prox)] = 0;
    gravarTodasConfigs(ss, s);
    montarResultado(lerTudo(ss));
    return { ok: true, fase: prox, aviso: aviso };
  });
}

function acaoVoltarFase(p, ss) {
  return comTrava(function () {
    var d = lerTudo(ss), s = d.settings;
    if (s.fase <= 1) return erro("Já está na 1ª etapa.");
    s.fase -= 1; s.fase_aberta = false;
    gravarTodasConfigs(ss, s);
    montarResultado(lerTudo(ss));
    return { ok: true, fase: s.fase };
  });
}

// Apaga só os votos da etapa atual (para refazer uma votação, ex.: empate)
function acaoZerarFase(p, ss) {
  if (p.confirm !== "ZERAR") return erro("Confirmação inválida.");
  return comTrava(function () {
    var d = lerTudo(ss), s = d.settings;
    var chaves = categoriasDaFase(s.fase).map(function (c) { return c.key; });
    d.candidates.forEach(function (c) { if (chaves.indexOf(c.category) >= 0) { c.yes = 0; c.no = 0; c.blank = 0; } });
    chaves.forEach(function (k) { if (("brancos_" + k) in s) s["brancos_" + k] = 0; });
    d.voters.forEach(function (v) { v.has_voted = false; v.voted_at = null; });
    gravarCandidatos(ss, d.candidates);
    gravarEleitores(ss, d.voters);
    s[chaveVotos(s.fase)] = 0;
    gravarTodasConfigs(ss, s);
    PropertiesService.getScriptProperties().deleteProperty(chavePapel(s.fase));
    zerarRitmo();
    montarResultado(lerTudo(ss));
    return { ok: true };
  });
}

/* ================================================================
   9) CÓDIGOS DE VOTAÇÃO, QUÓRUM E PÁGINA DOS ELEITOS
   ================================================================ */
var LETRAS_CODIGO = "ACDEFGHJKLMNPQRTUVWXY34679"; // sem 0/O, 1/I, 2/Z, 5/S, 8/B (não confundem no papel)
var PREFIXO_CODIGO = "Código ";

function novoCodigo(usados) {
  for (var t = 0; t < 1000; t++) {
    var c = "";
    for (var i = 0; i < 6; i++) c += LETRAS_CODIGO.charAt(Math.floor(Math.random() * LETRAS_CODIGO.length));
    if (!usados[c]) { usados[c] = true; return c; }
  }
  throw new Error("Não foi possível gerar códigos únicos.");
}

// Gera N códigos anônimos (sem nome): cada um vale 1 voto por etapa
function acaoGerarCodigos(p, ss) {
  var qtd = Math.floor(numero(p.quantidade, 0));
  if (qtd < 1 || qtd > 1000) return erro("Informe uma quantidade entre 1 e 1000.");
  return comTrava(function () {
    var d = lerTudo(ss), usados = {}, novos = [];
    d.voters.forEach(function (v) { usados[normalizarCodigo(v.doc)] = true; });
    var jaTem = d.voters.filter(function (v) { return v.name.indexOf(PREFIXO_CODIGO) === 0; }).length;
    for (var i = 0; i < qtd; i++) {
      var cod = novoCodigo(usados);
      d.voters.push({ id: proximoId(d.voters), name: PREFIXO_CODIGO + ("00" + (jaTem + i + 1)).slice(-3), doc: cod, has_voted: false, voted_at: null });
      novos.push(cod);
    }
    gravarEleitores(ss, d.voters);
    montarResultado(d);
    return { ok: true, codes: novos };
  });
}

// Apaga os códigos anônimos (os eleitores com nome continuam)
function acaoApagarCodigos(p, ss) {
  if (p.confirm !== "APAGAR") return erro("Confirmação inválida.");
  return comTrava(function () {
    var d = lerTudo(ss), antes = d.voters.length;
    if (FASES.some(function (f) {
      var ids = lerPapel(f.n).reservas;
      return d.voters.some(function (v) { return v.name.indexOf(PREFIXO_CODIGO) === 0 && ids.indexOf(v.id) >= 0; });
    })) return erro("Há códigos reservados para papel. Retire as reservas antes de apagar.");
    d.voters = d.voters.filter(function (v) { return v.name.indexOf(PREFIXO_CODIGO) !== 0; });
    gravarEleitores(ss, d.voters);
    montarResultado(d);
    return { ok: true, removed: antes - d.voters.length };
  });
}

function acaoLiberarEleitos(p, ss) {
  return comTrava(function () {
    var s = lerTudo(ss).settings;
    s.eleitos_publicos = !!p.liberar;
    gravarTodasConfigs(ss, s);
    return { ok: true, eleitos_publicos: s.eleitos_publicos };
  });
}

// Página pública: só nomes, cargos e fotos (nunca votos). Só aparece depois que o admin libera,
// e só mostra etapas já encerradas (nada de resultado parcial).
function acaoEleitos(p, ss) {
  var d = lerTudo(ss), s = d.settings;
  var base = { ok: true, liberado: s.eleitos_publicos, church_name: s.church_name, title: s.title, logo_url: s.logo_url };
  if (!s.eleitos_publicos) return base;
  var r = apurar(d);
  var encerrada = function (f) { return f < s.fase || (f === s.fase && !s.fase_aberta); };
  base.categorias = r.categories.filter(function (c) { return encerrada(c.fase); }).map(function (c) {
    return {
      key: c.key, label: c.label, singular: c.singular, fase: c.fase, modo: c.modo,
      pessoas: c.candidates.filter(function (x) { return x.status === "eleito" && !(c.demais && x.cargo === c.demais); })
        .map(function (x) { return { name: x.name, cargo: x.cargo, photo_url: x.photo_url }; })
    };
  });
  base.atualizado = new Date().toISOString();
  return base;
}

function chavePapel(fase) { return chaveEleicao("papel_" + fase); }
function lerPapel(fase) {
  return JSON.parse(PropertiesService.getScriptProperties().getProperty(chavePapel(fase)) || '{"reservas":[],"quantidade":0,"totais":{},"brancos":{}}');
}

function acaoPapel(p, ss) {
  var d = lerTudo(ss), fase = d.settings.fase, papel = lerPapel(fase);
  var cats = categoriasDaFase(fase).map(function (cat) {
    var nomes = d.candidates.filter(function (c) { return c.category === cat.key; });
    return { key: cat.key, label: cat.label, tipo: tipoPapel(cat, nomes.length), nomes: nomes.map(function (c) { return { id: c.id, name: c.name }; }) };
  }).filter(function (cat) { return cat.nomes.length; });
  return { ok: true, eleicao: ELEICAO.id, fase: fase, aberta: d.settings.fase_aberta,
    identificado: d.settings.require_id || d.settings.usar_codigo, papel: papel, categorias: cats };
}

function tipoPapel(cat, quantidade) {
  if (cat.tipo === "escolha") return "escolha";
  if (quantidade > 1 && (ELEICAO.id === "assembleia" && cat.fase === 4 || ELEICAO.id === "ebd" && cat.modo === "cargo")) return "disputa";
  return "simnao";
}

function acaoSalvarPapel(p, ss) {
  return comTrava(function () {
    var d = lerTudo(ss), modelo = acaoPapel(p, ss), atual = modelo.papel;
    if (p.eleicao !== modelo.eleicao || p.fase !== modelo.fase) return erro("A etapa mudou. Recarregue o painel.");
    if (JSON.stringify(p.anterior) !== JSON.stringify(atual)) return erro("O lançamento mudou. Recarregue o painel.");
    if (p.reservas !== undefined) {
      var ids = p.reservas;
      if (!modelo.identificado || !Array.isArray(ids) || new Set(ids).size !== ids.length ||
          ids.length < atual.quantidade || ids.some(function (id) {
            return !d.voters.some(function (v) { return v.id === id && !v.has_voted; });
          })) return erro("Confira as reservas e os eleitores que já votaram.");
      atual.reservas = ids;
    } else {
      if (!modelo.identificado) return erro("Mantenha a identificação ligada para lançar.");
      if (JSON.stringify(p.categorias) !== JSON.stringify(modelo.categorias)) return erro("Os candidatos mudaram. Recarregue o painel.");
      var n = p.quantidade, totais = {}, brancos = {};
      if (!Number.isSafeInteger(n) || n < 0 || n > atual.reservas.length || !modelo.categorias.length) return erro("Confira o total de cédulas.");
      for (var i = 0; i < modelo.categorias.length; i++) {
        var cat = modelo.categorias[i], linhas = p.contagem && p.contagem[cat.key];
        var tamanho = cat.tipo === "simnao" ? cat.nomes.length * 3 : cat.nomes.length + (cat.tipo === "disputa" ? 2 : 1);
        if (!Array.isArray(linhas) || linhas.length !== tamanho || linhas.some(function (v) { return !Number.isSafeInteger(v) || v < 0 || v > n; }))
          return erro("Contagem inválida para " + cat.label + ".");
        if (cat.tipo !== "simnao") {
          if (linhas.reduce(function (a, b) { return a + b; }, 0) !== n) return erro("Confira a soma para " + cat.label + ".");
          var branco = linhas[linhas.length - 1];
          if (cat.tipo === "escolha") brancos[cat.key] = branco;
          cat.nomes.forEach(function (c, j) { totais[c.id] = [linhas[j], cat.tipo === "disputa" ? n - branco - linhas[j] : 0, cat.tipo === "disputa" ? branco : 0]; });
        } else {
          for (var j = 0; j < cat.nomes.length; j++) {
            var trinca = linhas.slice(j * 3, j * 3 + 3);
            if (trinca[0] + trinca[1] + trinca[2] !== n) return erro("Confira a soma para " + cat.nomes[j].name + ".");
            totais[cat.nomes[j].id] = trinca;
          }
        }
      }
      atual.quantidade = n;
      atual.totais = totais;
      atual.brancos = brancos;
    }
    PropertiesService.getScriptProperties().setProperty(chavePapel(modelo.fase), JSON.stringify(atual));
    montarResultado(d);
    return { ok: true };
  });
}
