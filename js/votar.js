// ================================================================
// FLUXO DE VOTAÇÃO
// A cédula muda conforme a ETAPA atual (o admin controla no painel):
// Em toda cédula há a opção BRANCO (contada, mas fora da porcentagem).
//   Etapas 1, 2 e 3: Pastores, Presbíteros, Diáconos (SIM, NÃO ou BRANCO em cada nome)
//   Diretoria da Assembleia (etapa 4) e cargos da EBD: cédula definida pelo número de candidatos.
//   Etapa 5: Exame de Contas (SIM, NÃO ou BRANCO em cada nome)
// Telas: 0 identificação (opcional) -> uma tela por categoria -> revisão -> comprovante
// ================================================================
const estado = {
  info: null,          // dados vindos do servidor (candidatos, configurações)
  etapa: 0,            // 0 = identificação; 1..N = categorias; N+1 = revisão; N+2 = comprovante
  nome: "",
  doc: "",
  primeiroNome: "",
  respostas: {},       // { idDoCandidato: true (SIM / escolhido) | false (NÃO / não escolhido) | "branco" }
  erro: "",
  jaVotou: false,
  enviando: false,
  comprovante: null,
};

const app = document.getElementById("app");
const N = () => estado.info.categories.length;      // quantas telas de cédula
const REVISAO = () => N() + 1;
const COMPROVANTE = () => N() + 2;

// ---------- carregamento ----------
// Abre na hora com os dados guardados no aparelho (se forem recentes) e confere com o servidor.
// Se algo mudou (etapa, candidatos, votação aberta/fechada), redesenha com os dados novos.
const emPrevia = new URLSearchParams(location.search).has("previa");

function mostrarPrevia(info) {
  if (!emPrevia) return;
  if (!info.categories.length) return aviso("Cédula vazia", "Cadastre candidatos para esta etapa.");
  estado.etapa = 1;
  aplicarInfo(info);
}

(async function iniciar() {
  if (emPrevia) return;
  try { localStorage.removeItem("codigo_votacao"); } catch { /* armazenamento indisponível */ }
  const parametros = new URLSearchParams(location.search);
  if (parametros.has("codigo")) {
    parametros.delete("codigo");
    const busca = parametros.toString();
    history.replaceState(null, "", location.pathname + (busca ? "?" + busca : "") + location.hash);
  }
  const guardada = lerInfoGuardada(5 * 60000);
  if (guardada && !guardada.proposta?.aberta) aplicarInfo(guardada);
  const { ok, dados } = await chamarComFila("info", {}, { limiteMs: 60000 });
  if (!ok) {
    if (!guardada) aviso("Ops!", dados.error || "Não foi possível carregar. Verifique sua internet.");
    return;
  }
  guardarInfo(dados);
  if (!dados.proposta?.aberta && guardada && JSON.stringify(guardada) === JSON.stringify(dados)) return; // nada mudou
  if (estado.enviando || (estado.info && estado.etapa === COMPROVANTE())) return;
  Object.assign(estado, { etapa: 0, nome: "", doc: "", primeiroNome: "", respostas: {}, erro: "", jaVotou: false });
  aplicarInfo(dados);
})();

function mostrarVotacaoProposta(p) {
  $("#titulo").textContent = "Assembleia Geral · Proposta";
  app.innerHTML = `<form id="voto-proposta" class="card pad"><h2>Votação de proposta</h2>
    <p style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(p.texto)}</p>
    <label for="pn">Nome completo</label><input class="campo" id="pn" required autocomplete="off">
    <label for="pc">Código do cartão</label><input class="campo" id="pc" required autocomplete="off">
    <fieldset class="mt"><legend>Escolha uma opção</legend>
    ${[["aprovo","Aprovo"],["nao","Não aprovo"],["abstencao","Abstenção"]].map(([valor,rotulo]) =>
      `<label style="display:block;padding:10px"><input type="radio" required name="opcao" value="${valor}"> ${rotulo}</label>`).join("")}</fieldset>
    <button class="btn btn-verde mt">Confirmar voto na proposta</button><p role="status"></p></form>`;
  $("#voto-proposta").onsubmit = async (e) => {
    e.preventDefault();
    const form = e.currentTarget, btn = form.querySelector("button");
    if (btn.disabled) return;
    btn.disabled = true;
    const resp = await chamarComFila("proposta_votar", {id:p.id, name:$("#pn").value.trim(), doc:$("#pc").value.trim(), opcao:form.elements.opcao.value});
    if (resp.ok) return aviso("Voto na proposta registrado", "Obrigado por participar da assembleia.");
    form.querySelector('[role="status"]').textContent = resp.dados.error || "Falha ao registrar o voto.";
    btn.disabled = false;
  };
}
function aplicarInfo(dados) {
  if (dados.proposta?.aberta) return mostrarVotacaoProposta(dados.proposta);
  // ordem aleatória dos nomes (cada aparelho vê uma ordem diferente; ninguém ganha por aparecer primeiro)
  estado.info = { ...dados, candidates: embaralhar(dados.candidates || []) };
  $("#selo").innerHTML = seloLogo(dados.logo_url, 42);
  $("#igreja").textContent = dados.church_name;
  $("#titulo").textContent = dados.fase ? `${dados.title} · ${dados.fase_label}` : dados.title;
  if (dados.status === "open" && !dados.usar_codigo)
    return aviso("Votação temporariamente indisponível", "A mesa precisa ativar a votação por código no painel.");
  desenhar();
}

// embaralha (Fisher-Yates) com números aleatórios do próprio aparelho
function embaralhar(lista) {
  const v = lista.slice();
  const rnd = new Uint32Array(v.length);
  try { crypto.getRandomValues(rnd); } catch { for (let i = 0; i < v.length; i++) rnd[i] = Math.floor(Math.random() * 4294967296); }
  for (let i = v.length - 1; i > 0; i--) {
    const j = rnd[i] % (i + 1);
    [v[i], v[j]] = [v[j], v[i]];
  }
  return v;
}

function candidatosDa(cat) {
  return estado.info.candidates.filter((c) => c.category === cat);
}

function irPara(etapa) {
  estado.etapa = etapa;
  estado.erro = "";
  desenhar();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

// ---------- desenha a etapa atual ----------
function desenhar() {
  const { info, etapa } = estado;
  if (etapa < COMPROVANTE()) {
    if (info.status === "not_started") return aviso("Votação ainda não começou", `Início: ${dataHora(info.start_at)}`);
    if (info.status === "closed") return aviso("Votação encerrada", "O período de votação terminou.");
    if (info.status === "paused") return aviso("Aguarde a próxima etapa",
      "A votação desta etapa está encerrada. Assim que a próxima for aberta, esta tela avisa você.", true);
  }
  if (etapa === 0) return telaCodigo();
  if (etapa >= 1 && etapa <= N()) return telaCedula(info.categories[etapa - 1]);
  if (etapa === REVISAO()) return telaRevisao();
  if (etapa === COMPROVANTE()) return telaComprovante();
}

// vigiar = true: a tela fica esperando e avisa quando a próxima votação abrir
function aviso(titulo, texto, vigiar = false) {
  app.innerHTML = `<div class="card pad" style="text-align:center">
    <h2 class="titulo-etapa" style="font-size:30px">${esc(titulo)}</h2>
    <p class="texto-suave">${esc(texto)}</p>
    ${vigiar ? '<div id="vigia" class="mt"></div>' : ""}
    <a class="btn btn-contorno mt" href="index.html">Voltar ao início</a></div>`;
  if (vigiar) vigiarProximaEtapa($("#vigia"));
}

function progresso() {
  const nomes = [...estado.info.categories.map((c) => c.label), "Revisão"];
  return `<ol class="progresso" aria-label="Etapas da votação">
    ${nomes.map((n, i) => {
      const num = i + 1;
      const cls = num < estado.etapa ? "feito" : num === estado.etapa ? "feito atual" : "";
      return `<li class="${cls}"><div class="barra"></div><div class="nome">${n}</div></li>`;
    }).join("")}
    <span class="sr">Passo ${estado.etapa} de ${nomes.length}</span></ol>`;
}

// ---------- 0: identificação ----------
function telaCodigo() {
  const erroHtml = estado.erro
    ? `<div class="alerta ${estado.jaVotou ? "aviso" : "erro"}" role="alert">
         ${estado.jaVotou ? '<strong class="grande">Este código já votou</strong>' : ""}${esc(estado.erro)}</div>`
    : "";
  app.innerHTML = `
    <form id="form-id" class="card pad" autocomplete="off">
      <h2 class="titulo-etapa">Identificação</h2>
      <p class="texto-suave">Informe o nome completo e o código que a mesa cadastrou para você em cada etapa. Ele vale <strong>um voto em cada etapa</strong>.</p>
      <div class="grupo mt-g">
        <label class="rotulo" for="nome">Nome completo</label>
        <input id="nome" class="campo" autocomplete="off" placeholder="Ex: Maria da Silva" required value="${esc(estado.nome)}" ${estado.enviando ? "disabled" : ""}>
      </div>
      <div class="grupo">
        <label class="rotulo" for="doc">Código</label>
        <input id="doc" class="campo campo-codigo" inputmode="text" autocapitalize="characters" spellcheck="false"
          maxlength="14" placeholder="EX: K7PD4X" required value="${esc(estado.doc)}" ${estado.enviando ? "disabled" : ""}>
      </div>
      ${erroHtml}
      <button class="btn btn-verde largura-total mt-g" ${estado.enviando ? "disabled" : ""}>
        ${estado.enviando ? "Conferindo…" : "Continuar"}</button>
      ${estado.doc && !estado.enviando ? `<p style="text-align:center;margin:14px 0 0">
        <button type="button" class="link-btn pequeno" id="outro-codigo">Usar outro código</button></p>` : ""}
      <p class="pequeno texto-suave" style="margin-bottom:0">Seus dados são usados para a identificação. O seu voto continua secreto.</p>
    </form>`;

  const conferir = async () => {
    estado.erro = ""; estado.jaVotou = false;
    if (estado.enviando) return;
    if (!estado.nome) {
      estado.erro = "Informe seu nome completo.";
      desenhar();
      $("#nome").focus();
      return;
    }
    if (!estado.doc || /^\d{11}$/.test(estado.doc.replace(/[.\-\s]/g, ""))) {
      estado.erro = "Digite o código que recebeu da mesa.";
      return desenhar();
    }
    estado.enviando = true;
    desenhar();
    const { ok, dados } = await chamarComFila("check", { name: estado.nome, doc: estado.doc }, { limiteMs: 120000 });
    estado.enviando = false;
    if (!ok) {
      estado.erro = dados.error || "Erro inesperado.";
      estado.jaVotou = !!dados.alreadyVoted;
      return desenhar();
    }
    estado.primeiroNome = dados.firstName || estado.nome.split(/\s+/)[0];
    irPara(1);
  };
  $("#form-id").addEventListener("submit", (e) => {
    e.preventDefault();
    if (estado.enviando) return;
    const nome = $("#nome").value.trim();
    const codigo = $("#doc").value.trim().toUpperCase();
    if (nome !== estado.nome || codigo !== estado.doc) estado.respostas = {};
    estado.nome = nome;
    estado.doc = codigo;
    conferir();
  });
  $("#outro-codigo")?.addEventListener("click", () => {
    estado.nome = ""; estado.doc = ""; estado.primeiroNome = "";
    estado.respostas = {}; estado.erro = ""; estado.jaVotou = false;
    desenhar(); $("#nome").focus();
  });
}

// ---------- cédula de uma categoria ----------
function usaRegraPorCargo(cat) {
  const { eleicao_id: eleicao, fase } = estado.info;
  if (eleicao === "ebd") {
    return /superintend|secret[aá]ri/i.test(`${cat.key} ${cat.label}`);
  }
  return (!eleicao || eleicao === "assembleia") && Number(fase) === 4;
}

function escolhaUnica(cat, lista) {
  return usaRegraPorCargo(cat) ? lista.length > 1 : cat.tipo === "escolha";
}

function telaCedula(cat) {
  const lista = candidatosDa(cat.key);
  const escolha = escolhaUnica(cat, lista);
  const permiteRejeitar = escolha && usaRegraPorCargo(cat);
  const emBranco = escolha && lista.length > 0 && lista.every((c) => estado.respostas[c.id] === "branco");
  const rejeitados = permiteRejeitar && lista.every((c) => estado.respostas[c.id] === false);
  const feitos = escolha
    ? (emBranco || rejeitados || lista.some((c) => estado.respostas[c.id] === true) ? lista.length : 0)
    : lista.filter((c) => estado.respostas[c.id] !== undefined).length;
  const completo = lista.length > 0 && feitos === lista.length;
  const faltam = lista.length - feitos;

  app.innerHTML = `
    ${progresso()}
    ${estado.etapa === 1 && estado.primeiroNome ? `<p class="texto-suave pequeno">Olá, <strong>${esc(estado.primeiroNome)}</strong>!</p>` : ""}
    <h2 class="titulo-etapa">${cat.label}</h2>
    <p class="texto-suave">${escolha
      ? `Toque no nome de <strong>um</strong> candidato${permiteRejeitar ? ", vote NÃO para todos os nomes" : ""} ou vote em branco.`
      : `Para cada nome, marque <strong style="color:var(--sim-tx,var(--verde-700))">SIM</strong>,
         <strong style="color:var(--nao-tx,var(--vermelho-700))">NÃO</strong> ou <strong style="color:var(--branco-tx,#4b5563)">BRANCO</strong>.`}</p>

    <div class="contador" aria-live="polite">
      <span class="${completo ? "completo" : ""}">${escolha
        ? (emBranco ? "Voto em branco" : rejeitados ? "NÃO para todos" : completo ? "1 nome escolhido" : "Nenhum nome escolhido")
        : `${feitos} de ${lista.length} respondido${lista.length === 1 ? "" : "s"}`}</span>
    </div>

    ${lista.length === 0
      ? `<p class="card pad texto-suave" style="text-align:center">Nenhum candidato nesta categoria.</p>`
      : `<ul class="lista-candidatos">${lista.map((c) => (escolha ? cartaoEscolha(c) : cartaoCandidato(c))).join("")}
         ${permiteRejeitar ? cartaoRejeitarEscolha(rejeitados) : ""}
         ${escolha ? cartaoBrancoEscolha(emBranco, permiteRejeitar) : ""}</ul>`}

    ${!completo && lista.length ? `<p class="pequeno texto-suave mt">${escolha
      ? (permiteRejeitar ? "Marque uma das opções para continuar." : "Escolha um nome (ou vote em branco) para continuar.")
      : `Responda todos os nomes para continuar. Ainda falta${faltam === 1 ? "" : "m"} ${faltam}.`}</p>` : ""}

    <div class="linha-botoes">
      <button class="btn btn-contorno flex1" id="voltar">Voltar</button>
      <button class="btn btn-verde flex2" id="avancar" ${completo ? "" : "disabled"}>
        ${estado.etapa === N() ? "Revisar Voto" : "Próximo"}</button>
    </div>`;

  const redesenhar = () => { const y = window.scrollY; telaCedula(cat); window.scrollTo(0, y); };
  // SIM / NÃO / BRANCO
  // tela de um nome só (cargos da diretoria): ao marcar, mostra a escolha e já passa para o próximo cargo
  const umSo = !escolha && lista.length === 1;
  const etapaAgora = estado.etapa;
  $$(".botao-voto[data-valor]", app).forEach((b) =>
    b.addEventListener("click", () => {
      const v = b.dataset.valor;
      estado.respostas[b.dataset.id] = v === "sim" ? true : v === "nao" ? false : "branco";
      redesenhar();
      if (umSo && !document.getElementById("ajuda-voto")?.open) setTimeout(() => { if (estado.etapa === etapaAgora) irPara(etapaAgora + 1); }, 650);
    })
  );
  $(".botao-rejeitar-escolha", app)?.addEventListener("click", () => {
    lista.forEach((c) => { estado.respostas[c.id] = false; });
    redesenhar();
  });
  // em branco no "escolher 1 nome": marca todos da categoria como "branco"
  $$(".botao-branco-escolha", app).forEach((b) =>
    b.addEventListener("click", () => { lista.forEach((c) => { estado.respostas[c.id] = "branco"; }); redesenhar(); })
  );
  // escolher 1 nome: marca este e desmarca os outros da mesma categoria
  $$(".botao-escolha", app).forEach((b) =>
    b.addEventListener("click", () => {
      lista.forEach((c) => { estado.respostas[c.id] = String(c.id) === b.dataset.id; });
      redesenhar();
    })
  );
  $("#voltar").addEventListener("click", () => {
    irPara(Math.max(emPrevia ? 1 : 0, estado.etapa - 1));
  });
  $("#avancar").addEventListener("click", () => irPara(estado.etapa + 1));
}

function dadosCandidato(c) {
  return `<div class="dados">
      ${avatar(c.photo_url, c.name, 64)}
      <div style="min-width:0">
        <div class="nome">${esc(c.name)}</div>
        ${c.description ? `<div class="desc">${esc(c.description)}</div>` : ""}
      </div>
    </div>`;
}

function cartaoCandidato(c) {
  const r = estado.respostas[c.id];
  const marca = r === true ? "marcado-sim" : r === false ? "marcado-nao" : r === "branco" ? "marcado-branco" : "";
  return `<li class="card candidato ${marca}">
    ${dadosCandidato(c)}
    <div class="botoes-voto tres" role="group" aria-label="Voto para ${esc(c.name)}">
      <button type="button" class="botao-voto sim ${r === true ? "ativo" : ""}" data-id="${c.id}" data-valor="sim" aria-pressed="${r === true}">
        ${r === true ? "✓ " : ""}SIM</button>
      <button type="button" class="botao-voto nao ${r === false ? "ativo" : ""}" data-id="${c.id}" data-valor="nao" aria-pressed="${r === false}">
        ${r === false ? "✓ " : ""}NÃO</button>
      <button type="button" class="botao-voto branco ${r === "branco" ? "ativo" : ""}" data-id="${c.id}" data-valor="branco" aria-pressed="${r === "branco"}">
        ${r === "branco" ? "✓ " : ""}BRANCO</button>
    </div>
  </li>`;
}

function cartaoEscolha(c) {
  const marcado = estado.respostas[c.id] === true;
  return `<li class="card candidato ${marcado ? "marcado-sim" : ""}">
    ${dadosCandidato(c)}
    <div class="botoes-voto" style="grid-template-columns:1fr">
      <button type="button" class="botao-voto sim botao-escolha ${marcado ? "ativo" : ""}" data-id="${c.id}"
        role="radio" aria-checked="${marcado}">${marcado ? "✓ Escolhido" : "Escolher"}</button>
    </div>
  </li>`;
}

function cartaoRejeitarEscolha(ativo) {
  return `<li class="card candidato ${ativo ? "marcado-nao" : ""}">
    <div class="botoes-voto" style="grid-template-columns:1fr">
      <button type="button" class="botao-voto nao botao-rejeitar-escolha ${ativo ? "ativo" : ""}" aria-pressed="${ativo}">
        ${ativo ? "✓ " : ""}NÃO para todos os nomes</button>
    </div>
  </li>`;
}

function cartaoBrancoEscolha(ativo, permiteRejeitar) {
  return `<li class="card candidato ${ativo ? "marcado-branco" : ""}">
    <div class="dados"><div style="min-width:0"><div class="nome">Voto em branco</div>
      <div class="desc">${permiteRejeitar ? "Registrar voto em branco neste cargo" : "Não escolher nenhum nome"}</div></div></div>
    <div class="botoes-voto" style="grid-template-columns:1fr">
      <button type="button" class="botao-voto branco botao-branco-escolha ${ativo ? "ativo" : ""}" role="radio" aria-checked="${ativo}">
        ${ativo ? "✓ Em branco" : "Votar em branco"}</button>
    </div>
  </li>`;
}

const etiquetaResposta = (v) => v === true ? '<span class="etiqueta sim">SIM</span>'
  : v === false ? '<span class="etiqueta nao">NÃO</span>' : '<span class="etiqueta branco">BRANCO</span>';

// ---------- revisão ----------
function telaRevisao() {
  const blocos = estado.info.categories.map((cat, i) => {
    const lista = candidatosDa(cat.key);
    const escolha = escolhaUnica(cat, lista);
    const branco = escolha && lista.every((c) => estado.respostas[c.id] === "branco");
    const rejeitados = escolha && usaRegraPorCargo(cat) && lista.every((c) => estado.respostas[c.id] === false);
    const itens = rejeitados
      ? ['<li><span class="nome">NÃO para todos os nomes</span><span class="etiqueta nao">NÃO</span></li>']
      : escolha
      ? (branco ? ['<li><span class="nome">Voto em branco</span><span class="etiqueta branco">BRANCO</span></li>']
        : lista.filter((c) => estado.respostas[c.id] === true).map((c) =>
          `<li>${avatar(c.photo_url, c.name, 40)}<span class="nome">${esc(c.name)}</span><span class="etiqueta sim">SEU VOTO</span></li>`))
      : lista.map((c) => `<li>${avatar(c.photo_url, c.name, 40)}<span class="nome">${esc(c.name)}</span>
          ${etiquetaResposta(estado.respostas[c.id])}</li>`);
    return `<div class="card pad revisao-bloco">
      <div class="cabeca"><h3>${cat.label}</h3>
        <button class="link-btn laranja" data-ir="${i + 1}">Alterar</button></div>
      ${lista.length === 0 ? `<p class="texto-suave">Nenhum candidato</p>` : `<ul class="revisao-lista">${itens.join("")}</ul>`}
    </div>`;
  }).join("");

  app.innerHTML = `
    ${progresso()}
    <h2 class="titulo-etapa">Revise seu voto</h2>
    <p class="texto-suave">Confira com atenção. Depois de confirmar não será possível alterar.</p>
    <div class="mt">${blocos}</div>
    ${estado.erro ? `<div class="alerta erro" role="alert">${esc(estado.erro)}</div>` : ""}
    <div class="linha-botoes" style="flex-wrap:wrap-reverse">
      <button class="btn btn-contorno flex1" id="corrigir" ${estado.enviando ? "disabled" : ""}>Voltar para corrigir</button>
      <button class="btn btn-principal btn-grande flex2" id="confirmar" ${estado.enviando || estado.jaVotou ? "disabled" : ""}>
        ${estado.enviando ? "Registrando…" : emPrevia ? "Concluir prévia" : "Confirmar Voto"}</button>
    </div>`;

  $$("[data-ir]", app).forEach((b) => b.addEventListener("click", () => irPara(Number(b.dataset.ir))));
  $("#corrigir").addEventListener("click", () => irPara(1));
  $("#confirmar").addEventListener("click", confirmar);
}

async function confirmar() {
  if (emPrevia) { app.innerHTML = '<section class="card pad"><h2>Prévia concluída</h2><p>Feche esta janela para voltar ao painel.</p></section>'; return; }
  estado.enviando = true; estado.erro = "";
  desenhar();
  const answers = {};
  for (const c of estado.info.candidates) {
    const v = estado.respostas[c.id];
    answers[c.id] = v === true || v === "branco" ? v : false;
  }
  // se muita gente votar no mesmo segundo, o voto entra numa fila e é enviado sozinho, sem perder nada
  const pedido = { name: estado.nome, doc: estado.doc, answers, eleicao: estado.info.eleicao_id || "assembleia", fase: estado.info.fase };
  const chave = JSON.stringify(pedido);
  if (estado.tentativa?.chave !== chave) {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    const voteId = Array.from(bytes, (v) => v.toString(16).padStart(2, "0")).join("");
    estado.tentativa = { chave, voteId };
  }
  const resp = await chamarComFila("vote", { ...pedido, voteId: estado.tentativa.voteId }, { aoEsperar: avisarFila });
  const { ok, dados } = resp;
  estado.enviando = false;
  if (!ok) {
    estado.erro = dados.error || "Erro ao registrar. Seu voto NÃO foi registrado. Tente novamente.";
    if (dados.alreadyVoted) estado.jaVotou = true;
    return desenhar();
  }
  estado.comprovante = { protocolo: dados.protocol || "confirmado", em: dados.at || new Date().toISOString() };
  Object.assign(estado, { nome: "", doc: "", primeiroNome: "", tentativa: null });
  irPara(COMPROVANTE());
}

// mostra na tela que o voto está na fila (muita gente votando ao mesmo tempo)
function avisarFila(tentativa, ms) {
  const b = $("#confirmar");
  if (b) b.textContent = "Na fila… aguarde";
  let aviso = $("#aviso-fila");
  if (!aviso) {
    aviso = document.createElement("div");
    aviso.id = "aviso-fila"; aviso.className = "alerta aviso"; aviso.setAttribute("role", "status");
    ($(".linha-botoes") || app).insertAdjacentElement("beforebegin", aviso);
  }
  const s = Math.round(ms / 1000);
  aviso.innerHTML = `<strong>Muita gente votando agora.</strong> Seu voto está na fila e será enviado sozinho —
    <strong>não feche esta tela</strong>.${s >= 20 ? ` (${s} s)` : ""}${tentativa >= 25 ? "<br>Se demorar muito, confira a internet do celular." : ""}`;
}

// ---------- comprovante ----------
function telaComprovante() {
  const c = estado.comprovante;
  app.innerHTML = `
    <section class="confirmado">
      <div class="check">✓</div>
      <h2 class="titulo-etapa mt-g">Seu voto foi registrado com sucesso!</h2>
      <p class="texto-suave" style="font-size:19px">Obrigado por participar. Deus abençoe!</p>

      <div class="card pad comprovante">
        <div class="rotulo-c">Comprovante de votação</div>
        <dl>
          <div><dt>Igreja</dt><dd>${esc(estado.info.church_name)}</dd></div>
          <div><dt>Etapa</dt><dd>${esc(estado.info.fase_label)}</dd></div>
          <div><dt>Data e hora</dt><dd>${dataHora(c.em)}</dd></div>
          <div><dt>Protocolo</dt><dd class="mono">${esc(c.protocolo)}</dd></div>
        </dl>
        <p class="pequeno texto-suave" style="text-align:center">O comprovante não mostra como você votou. O voto é secreto.</p>
      </div>

      ${estado.info.fase < (estado.info.fases || []).length ? `<p class="texto-suave mt-g">Fique atento: haverá uma próxima etapa de votação.</p>
        <div id="vigia" class="nao-imprimir" style="max-width:420px;margin:0 auto"></div>` : ""}

      <div class="nao-imprimir">
        <button class="btn btn-contorno mt-g" onclick="window.print()">Imprimir / salvar comprovante</button>
        <p class="mt"><a href="index.html" class="pequeno">Voltar ao início</a></p>
      </div>
    </section>`;
  if (estado.info.fase < (estado.info.fases || []).length) vigiarProximaEtapa($("#vigia"), estado.info);
}
