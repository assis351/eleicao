// ================================================================
// PAINEL ADMINISTRATIVO
// Abas: Resultados | Etapas | Candidatos | Eleitores | Configurações
// ================================================================
// cargo: true = cargo da diretoria
let CATEGORIAS = [
  { key: "pastor", label: "Pastores (etapa 1)", singular: "Pastor", fase: 1 },
  { key: "presbitero", label: "Presbíteros (etapa 2)", singular: "Presbítero", fase: 2 },
  { key: "diacono", label: "Diáconos (etapa 3)", singular: "Diácono", fase: 3 },
  { key: "presidente", label: "Presidente (etapa 4)", singular: "Presidente", fase: 4, cargo: true },
  { key: "vice", label: "Vice-presidente (etapa 4)", singular: "Vice-presidente", fase: 4, cargo: true },
  { key: "secretario1", label: "1º Secretário (etapa 4)", singular: "1º Secretário", fase: 4, cargo: true },
  { key: "secretario2", label: "2º Secretário (etapa 4)", singular: "2º Secretário", fase: 4, cargo: true },
  { key: "tesoureiro", label: "Tesoureiro (etapa 4)", singular: "Tesoureiro", fase: 4, cargo: true },
  { key: "exame", label: "Exame de Contas (etapa 5)", singular: "Exame de Contas", fase: 5 },
];
let FASES = [
  { n: 1, label: "Pastores", como: "SIM, NÃO ou BRANCO em cada nome. Eleito quem passar do % mínimo." },
  { n: 2, label: "Presbíteros", como: "SIM, NÃO ou BRANCO em cada nome. Eleito quem passar do % mínimo." },
  { n: 3, label: "Diáconos", como: "SIM, NÃO ou BRANCO em cada nome. Eleito quem passar do % mínimo." },
  { n: 4, label: "Diretoria", como: "Uma votação só, cargo a cargo: Presidente → Vice-presidente → 1º Secretário → 2º Secretário → Tesoureiro. Um nome recebe SIM, NÃO ou BRANCO. Em disputa, escolha um nome, vote NÃO para todos ou vote em branco." },
  { n: 5, label: "Exame de Contas", como: "Você cadastra os nomes na aba Candidatos. SIM, NÃO ou BRANCO; os mais votados ocupam as vagas." },
];

const regraDiretoria = "Com um nome, vote SIM, NÃO ou BRANCO. Com dois ou mais, escolha um nome, vote NÃO para todos ou vote em branco.";
function faseComRegraPorCargo(cat) {
  return ELEICAO.id === "ebd"
    ? /superintend|secret[aá]ri/i.test(`${cat.key} ${cat.label}`)
    : ELEICAO.id === "assembleia" && Number(cat.fase) === 4;
}

// ---------- Login ----------
(async function iniciar() {
  if (!tokenAdmin()) return mostrarLogin();
  const { ok, dados } = await chamar("me");
  ok && dados.admin ? abrirPainel() : (guardarToken(null), mostrarLogin());
})();

function mostrarLogin() {
  $("#painel").classList.add("oculto");
  $("#tela-login").classList.remove("oculto");
  $("#senha").focus();
}

$("#form-login").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = $("#btn-entrar");
  btn.disabled = true; btn.textContent = "Entrando…";
  const { ok, dados } = await chamar("login", { user: $("#usuario").value, password: $("#senha").value });
  btn.disabled = false; btn.textContent = "Entrar";
  if (!ok) {
    $("#erro-login").textContent = dados.error || "Falha no login";
    $("#erro-login").classList.remove("oculto");
    return;
  }
  $("#senha").value = "";
  guardarToken(dados.token);
  abrirPainel();
});

$("#sair").addEventListener("click", async () => {
  guardarToken(null);
  location.reload();
});

let resultadosIniciados = false;
let URL_PLANILHA = "";
// ---------- Qual votação está no ar (Assembleia Geral / Diretoria da EBD) ----------
let ELEICAO = { id: "assembleia", nome: "Assembleia Geral" };
async function carregarCatalogo() {
  const { ok, dados } = await chamar("results");
  if (!ok || !dados.catalogo) return; // servidor antigo: usa as listas fixas acima
  ELEICAO = dados.eleicao;
  CATEGORIAS = dados.catalogo.categorias.map((c) => ({
    key: c.key, singular: c.singular, tipo: c.tipo, fase: c.fase, cargo: c.modo === "cargo",
    label: `${c.label} (etapa ${c.fase})`,
  }));
  FASES = dados.catalogo.fases.map((f) => CATEGORIAS.some((c) => c.fase === f.n && faseComRegraPorCargo(c))
    ? { ...f, como: regraDiretoria }
    : f);
  $("#painel .topo .titulo").textContent = ELEICAO.nome;
  const barra = $("#barra-eleicao");
  barra.innerHTML = `
    <span class="pequeno texto-suave">Votação no ar:</span>
    <div class="segmentado" role="group" aria-label="Votação no ar" style="display:flex;gap:6px;flex-wrap:wrap">
      ${dados.eleicoes.map((e) => `<button type="button" class="btn btn-pequeno ${e.id === ELEICAO.id ? "btn-principal" : "btn-contorno"}"
        data-eleicao="${e.id}" ${e.id === ELEICAO.id ? 'aria-pressed="true"' : ""}>${esc(e.nome)}</button>`).join("")}
    </div>
    <span class="pequeno texto-suave" style="flex-basis:100%">Cada votação tem os seus nomes, eleitores, etapas e resultados.
      O site mostra só a que está no ar. Para trocar, encerre antes a etapa aberta.</span>`;
  $$("[data-eleicao]", barra).forEach((b) => b.addEventListener("click", () => trocarEleicao(b.dataset.eleicao, b.textContent.trim())));
}

async function trocarEleicao(id, nome) {
  if (id === ELEICAO.id) return;
  if (!confirm(`Colocar no ar a votação "${nome}"?\n\nO site e o telão passam a mostrar essa votação. Nada da outra é apagado.`)) return;
  const { ok, status, dados } = await chamar("eleicao_trocar", { eleicao: id });
  if (sessaoExpirou(status)) return;
  if (!ok) return alert(dados.error || "Não foi possível trocar.");
  location.reload();
}

async function abrirPainel() {
  $("#tela-login").classList.add("oculto");
  $("#painel").classList.remove("oculto");
  if (!resultadosIniciados) {
    resultadosIniciados = true;
    await carregarCatalogo();
    const { ok, dados } = await chamar("settings");  // pega o link da Planilha Google
    if (ok) URL_PLANILHA = dados.spreadsheet_url;
    iniciarResultados($("#aba-resultados"), { planilhaUrl: URL_PLANILHA });
  }
}

// se a sessão expirar no meio do uso, volta para o login
function sessaoExpirou(status) {
  if (status === 401) { guardarToken(null); alert("Sua sessão expirou. Entre novamente."); location.reload(); return true; }
  return false;
}

// ---------- Abas ----------
$$(".abas button").forEach((b) =>
  b.addEventListener("click", () => {
    $$(".abas button").forEach((x) => x.classList.toggle("ativa", x === b));
    $$("main > section").forEach((s) => s.classList.add("oculto"));
    $(`#aba-${b.dataset.aba}`).classList.remove("oculto");
    if (b.dataset.aba === "etapas") abaEtapas();
    if (b.dataset.aba === "candidatos") abaCandidatos();
    if (b.dataset.aba === "eleitores") abaEleitores();
    if (b.dataset.aba === "config") abaConfig();
  })
);

// Diminui a foto no próprio navegador (máx. 600px, JPEG) e manda para o Google Drive
function reduzirImagem(arquivo, max = 600) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const escala = Math.min(1, max / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * escala);
      canvas.height = Math.round(img.height * escala);
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height); // fundo branco p/ PNG transparente
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(img.src);
      resolve(canvas.toDataURL("image/jpeg", 0.85).split(",")[1]);
    };
    img.onerror = () => reject(new Error("imagem inválida"));
    img.src = URL.createObjectURL(arquivo);
  });
}

async function enviarImagem(arquivo) {
  let base64;
  try { base64 = await reduzirImagem(arquivo); } catch { alert("Não foi possível ler essa imagem."); return null; }
  const { ok, status, dados } = await chamar("upload", { base64 });
  if (sessaoExpirou(status)) return null;
  if (!ok) { alert(dados.error || "Erro ao enviar a imagem."); return null; }
  return dados.url;
}

// ================================================================
// ABA CANDIDATOS
// ================================================================
const VAZIO = { id: null, category: "pastor", name: "", description: "", photo_url: "", sort_order: 0 };
let formCand = { ...VAZIO };
let candidatos = [];

async function abaCandidatos(msg = "") {
  const { ok, status, dados } = await chamar("candidates");
  if (sessaoExpirou(status)) return;
  if (ok) candidatos = dados.list;
  desenharCandidatos(msg);
}

function desenharCandidatos(msg = "") {
  const f = formCand;
  $("#aba-candidatos").innerHTML = `
  <div class="grade-2 grade-form">
    <form id="form-cand" class="card pad">
      <div class="titulo-card">${f.id ? "Editar candidato" : "Novo candidato"}</div>
      <div class="grupo">
        <span class="rotulo">Categoria</span>
        <div class="seletor-cat">
          ${CATEGORIAS.map((c) => `<button type="button" data-cat="${c.key}" class="${f.category === c.key ? "ativo" : ""}">${c.singular}</button>`).join("")}
        </div>
      </div>
      ${CATEGORIAS.some((c) => c.key === f.category && faseComRegraPorCargo(c)) ? `<p class="pequeno texto-suave" style="margin-top:-6px">
        Cargo (etapa ${CATEGORIAS.find((c) => c.key === f.category).fase}): com um candidato, vote SIM, NÃO ou BRANCO. Com <strong>dois ou mais candidatos</strong>, escolha um nome, vote NÃO para todos ou vote em branco.</p>` : ""}
      <div class="grupo"><label class="rotulo" for="c-nome">Nome</label>
        <input id="c-nome" class="campo" required value="${esc(f.name)}" placeholder="Ex: Diac. João Silva"></div>
      <div class="grupo"><label class="rotulo" for="c-desc">Breve descrição</label>
        <textarea id="c-desc" class="campo" maxlength="240" placeholder="Ex: Candidato à reeleição">${esc(f.description || "")}</textarea></div>
      <div class="grupo"><span class="rotulo">Foto</span>
        <div class="foto-linha">
          <span id="c-foto-prev">${avatar(f.photo_url, f.name || "?", 56)}</span>
          <label class="btn btn-contorno btn-pequeno" style="cursor:pointer">Escolher foto
            <input id="c-foto" type="file" accept="image/jpeg,image/png,image/webp" hidden></label>
          ${f.photo_url ? `<button type="button" class="link-btn vermelho pequeno" id="c-foto-rem">remover</button>` : ""}
        </div></div>
      <div class="grupo"><label class="rotulo" for="c-ordem">Ordem de exibição</label>
        <input id="c-ordem" type="number" class="campo" value="${esc(f.sort_order)}">
        <p class="pequeno texto-suave" style="margin:4px 0 0">Menor aparece primeiro.</p></div>
      ${msg ? `<div class="alerta info">${esc(msg)}</div>` : ""}
      <div class="linha-botoes">
        ${f.id ? `<button type="button" class="btn btn-contorno flex1" id="c-cancelar">Cancelar</button>` : ""}
        <button class="btn btn-verde flex2">Salvar</button>
      </div>
    </form>

    <div>
      ${CATEGORIAS.map((cat) => {
        const itens = candidatos.filter((c) => c.category === cat.key);
        return `<section class="card" style="margin-bottom:20px">
          <div class="cab-lista">${cat.label} <small>(${itens.length})</small></div>
          ${itens.length === 0 ? `<p class="texto-suave pequeno" style="padding:0 20px 16px">Nenhum cadastrado.</p>` : `
          <ul class="lista-admin">${itens.map((c) => `
            <li>${avatar(c.photo_url, c.name, 44)}
              <div class="meio"><strong>${esc(c.name)}</strong>${c.description ? `<div class="d">${esc(c.description)}</div>` : ""}</div>
              <button class="link-btn verde pequeno" data-editar="${c.id}">Editar</button>
              <button class="link-btn vermelho pequeno" data-excluir="${c.id}">Excluir</button>
            </li>`).join("")}</ul>`}
        </section>`;
      }).join("")}
    </div>
  </div>`;

  const lerCampos = () => {
    formCand.name = $("#c-nome").value;
    formCand.description = $("#c-desc").value;
    formCand.sort_order = $("#c-ordem").value;
  };

  $$("[data-cat]").forEach((b) => b.addEventListener("click", () => { lerCampos(); formCand.category = b.dataset.cat; desenharCandidatos(); }));
  $("#c-foto").addEventListener("change", async (e) => {
    const arq = e.target.files[0];
    if (!arq) return;
    lerCampos();
    $("#c-foto-prev").innerHTML = '<span class="pequeno">Enviando…</span>';
    const url = await enviarImagem(arq);
    if (url) formCand.photo_url = url;
    desenharCandidatos();
  });
  $("#c-foto-rem")?.addEventListener("click", () => { lerCampos(); formCand.photo_url = ""; desenharCandidatos(); });
  $("#c-cancelar")?.addEventListener("click", () => { formCand = { ...VAZIO }; desenharCandidatos(); });

  $("#form-cand").addEventListener("submit", async (e) => {
    e.preventDefault();
    lerCampos();
    const editando = !!formCand.id;
    const { ok, status, dados } = await chamar("candidate_save", { candidate: formCand });
    if (sessaoExpirou(status)) return;
    if (!ok) return desenharCandidatos(dados.error || "Erro ao salvar.");
    formCand = { ...VAZIO, category: formCand.category };
    abaCandidatos(editando ? "Candidato atualizado." : "Candidato cadastrado.");
  });

  $$("[data-editar]").forEach((b) => b.addEventListener("click", () => {
    const c = candidatos.find((x) => x.id === Number(b.dataset.editar));
    formCand = { ...c, description: c.description || "", photo_url: c.photo_url || "" };
    desenharCandidatos();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }));
  $$("[data-excluir]").forEach((b) => b.addEventListener("click", async () => {
    const c = candidatos.find((x) => x.id === Number(b.dataset.excluir));
    if (!confirm(`Excluir ${c.name}? Os votos que ele recebeu também serão apagados.`)) return;
    const { status } = await chamar("candidate_delete", { id: c.id });
    if (sessaoExpirou(status)) return;
    if (formCand.id === c.id) formCand = { ...VAZIO };
    abaCandidatos("Candidato excluído.");
  }));
}

// ================================================================
// ABA ELEITORES
// ================================================================
let eleitores = [];
const filtroEleitores = { busca: "", situacao: "todos" };

let modoCodigoLigado = false, nomeIgreja = "";
let controlePapel = null;
async function abaEleitores(msg = "") {
  const [v, c, papel] = await Promise.all([chamar("voters"), chamar("settings"), chamar("papel_info")]);
  controlePapel = papel.ok && papel.dados.papel ? papel.dados : null;
  if (sessaoExpirou(v.status)) return;
  if (v.ok) eleitores = v.dados.list;
  if (c.ok) { modoCodigoLigado = !!c.dados.usar_codigo; nomeIgreja = c.dados.church_name || ""; }
  desenharEleitores(msg);
}

// eleitores que têm código (gerado aqui ou digitado), sem CPF
const comCodigo = () => eleitores.filter((v) => !/^\d{11}$/.test(v.doc));

function mascarar(doc) {
  return /^\d{11}$/.test(doc) ? "Sem código" : doc;
}

function desenharEleitores(msg = "") {
  const votaram = eleitores.filter((v) => v.has_voted).length + (controlePapel?.papel.quantidade || 0);
  const pct = eleitores.length ? (votaram / eleitores.length) * 100 : 0;

  $("#aba-eleitores").innerHTML = `
    <div class="resumo">
      <div class="card numero"><div class="r">Eleitores</div><div class="v">${eleitores.length}</div></div>
      <div class="card numero"><div class="r">Já votaram</div><div class="v">${votaram}</div></div>
      <div class="card numero"><div class="r">Faltam votar</div><div class="v">${eleitores.length - votaram}</div></div>
      <div class="card numero destaque"><div class="r">Participação</div><div class="v">${porcentagem(pct)}</div></div>
    </div>

    <p id="e-presentes" class="pequeno texto-suave" role="status"></p>

    ${formularioPapel()}

    <section class="card pad mt-g">
      <div class="titulo-card" style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center">
        Códigos de votação
        <span class="etiqueta ${modoCodigoLigado ? "eleito" : "neutra"}">${modoCodigoLigado ? "Ligado: os membros votam com código" : "Desligado (ligue em Configurações)"}</span>
      </div>
      <p class="pequeno texto-suave" style="margin-top:0">Gere um código para cada membro presente. Imprima os cartões (com QR Code)
        ou copie a lista para mandar pelo WhatsApp. Entregue os cartões <strong>sem anotar quem recebeu qual</strong>:
        assim nem a mesa sabe de quem é cada código, e o voto continua secreto.</p>
      <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">
        <input id="c-qtd" type="number" min="1" max="1000" class="campo" style="width:110px" value="50" aria-label="Quantidade de códigos">
        <button type="button" class="btn btn-verde" id="c-gerar">Gerar códigos</button>
        <button type="button" class="btn btn-contorno" id="c-imprimir" ${comCodigo().length ? "" : "disabled"}>Imprimir cartões (${comCodigo().length})</button>
        <button type="button" class="btn btn-contorno" id="c-copiar" ${comCodigo().length ? "" : "disabled"}>Copiar lista</button>
        <button type="button" class="link-btn vermelho pequeno" id="c-apagar">Apagar códigos gerados</button>
      </div>
    </section>

    <div class="grade-2 mt-g">
      <form id="form-um" class="card pad">
        <div class="titulo-card">Adicionar eleitor</div>
        <div class="grupo"><input id="e-nome" class="campo" placeholder="Nome completo" required></div>
        <div class="grupo"><input id="e-doc" class="campo" placeholder="Código de eleitor" required></div>
        <button class="btn btn-verde largura-total mt">Adicionar</button>
      </form>

      <div class="card pad">
        <div class="titulo-card">Importar lista</div>
        <p class="pequeno texto-suave" style="margin-top:0">Um eleitor por linha no formato <code>Nome;Código</code>.
          Pode colar duas colunas direto do Excel. Quem não tiver código: escreva só o nome e clique em “Gerar códigos”.</p>
        <textarea id="e-lote" class="campo" style="min-height:130px;font-family:ui-monospace,Consolas,monospace;font-size:14px"
          placeholder="Maria da Silva;123.456.789-00&#10;João Souza;987.654.321-00&#10;Ana Lima"></textarea>
        <div class="linha-botoes" style="margin-top:12px">
          <button type="button" class="btn btn-contorno flex1" id="e-gerar">Gerar códigos</button>
          <button type="button" class="btn btn-verde flex1" id="e-importar">Importar</button>
        </div>
      </div>
    </div>

    ${msg ? `<div class="alerta info">${esc(msg)}</div>` : ""}

    <section class="card mt-g">
      <div class="filtros">
        <input id="f-busca" class="campo" placeholder="Buscar nome ou código" value="${esc(filtroEleitores.busca)}">
        <select id="f-sit" class="campo">
          <option value="todos">Todos</option>
          <option value="sim" ${filtroEleitores.situacao === "sim" ? "selected" : ""}>Já votaram</option>
          <option value="nao" ${filtroEleitores.situacao === "nao" ? "selected" : ""}>Ainda não votaram</option>
        </select>
        ${URL_PLANILHA ? `<a class="btn btn-verde btn-pequeno direita" href="${esc(URL_PLANILHA)}" target="_blank" rel="noopener">Abrir Planilha Google</a>` : ""}
      </div>
      <div class="tabela-wrap"><table class="tabela">
        <thead><tr><th>Nome</th><th>Código</th><th>Presença</th><th>Situação</th><th></th></tr></thead>
        <tbody id="e-corpo"></tbody>
      </table></div>
    </section>`;

  atualizarTotalPresentes();
  desenharTabelaEleitores();

  $("#form-um").addEventListener("submit", async (e) => {
    e.preventDefault();
    await cadastrar([{ name: $("#e-nome").value, doc: $("#e-doc").value }]);
  });

  $("#e-importar").addEventListener("click", async () => {
    const linhas = $("#e-lote").value.split("\n").map((l) => l.trim()).filter(Boolean);
    if (!linhas.length) return;
    const lista = linhas.map((l) => {
      const p = l.split(/[;\t]/);
      if (p.length < 2) { const i = l.lastIndexOf(","); return i > 0 ? { name: l.slice(0, i), doc: l.slice(i + 1) } : { name: l, doc: "" }; }
      return { name: p[0].trim(), doc: (p[1] || "").trim() };
    });
    await cadastrar(lista);
  });

  // gera um código de 6 caracteres para quem não tem código
  $("#e-gerar").addEventListener("click", () => {
    const letras = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // sem 0/O e 1/I para não confundir
    $("#e-lote").value = $("#e-lote").value.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
      if (/[;\t]/.test(l)) return l;
      let cod = "";
      for (let i = 0; i < 6; i++) cod += letras[Math.floor(Math.random() * letras.length)];
      return `${l};${cod}`;
    }).join("\n");
  });

  $("#papel-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const contagem = Object.fromEntries(controlePapel.categorias.map((cat) => [
      cat.key, $$("[data-contagem]", e.currentTarget)
        .filter((campo) => campo.dataset.contagem === cat.key).map((campo) => campo.valueAsNumber),
    ]));
    if (!confirm("Salvar os totais das cédulas em papel desta etapa?")) return;
    salvarPapel({ quantidade: $("#papel-quantidade").valueAsNumber, contagem }, e.submitter);
  });
  $("#c-gerar").addEventListener("click", async (e) => {
    const qtd = Number($("#c-qtd").value);
    if (!(qtd >= 1 && qtd <= 1000)) return alert("Informe de 1 a 1000 códigos.");
    e.target.disabled = true;
    const { ok, status, dados } = await chamar("codigos_gerar", { quantidade: qtd });
    if (sessaoExpirou(status)) return;
    abaEleitores(ok ? `${dados.codes.length} código(s) gerado(s). Agora imprima os cartões ou copie a lista.` : dados.error);
  });
  $("#c-imprimir").addEventListener("click", imprimirCartoes);
  $("#c-copiar").addEventListener("click", async (e) => {
    const texto = comCodigo().map((v) => v.doc).join("\n");
    try { await navigator.clipboard.writeText(texto); e.target.textContent = "Lista copiada ✓"; }
    catch { prompt("Copie a lista:", texto); }
  });
  $("#c-apagar").addEventListener("click", async () => {
    if (prompt("Apagar TODOS os códigos gerados (Código 001, 002…)?\nOs eleitores com nome continuam.\n\nDigite APAGAR para confirmar:") !== "APAGAR") return;
    const { ok, status, dados } = await chamar("codigos_apagar", { confirm: "APAGAR" });
    if (sessaoExpirou(status)) return;
    abaEleitores(ok ? `${dados.removed} código(s) apagado(s).` : dados.error);
  });

  $("#f-busca").addEventListener("input", (e) => { filtroEleitores.busca = e.target.value; desenharTabelaEleitores(); });
  $("#f-sit").addEventListener("change", (e) => { filtroEleitores.situacao = e.target.value; desenharTabelaEleitores(); });
}

async function cadastrar(lista) {
  if (lista.some((v) => /^\d{11}$/.test(String(v.doc).replace(/[.\-\s]/g, ""))))
    return abaEleitores("Informe códigos de eleitor, como A7KD4X.");
  const { ok, status, dados } = await chamar("voters_add", { voters: lista });
  if (sessaoExpirou(status)) return;
  if (!ok) return abaEleitores(dados.error || "Erro ao cadastrar.");
  let m = `${dados.inserted} cadastrado(s).`;
  if (dados.skipped) m += ` ${dados.skipped} já existia(m).`;
  if (dados.invalid) m += ` ${dados.invalid} linha(s) sem nome ou código.`;
  abaEleitores(m);
}

function atualizarTotalPresentes() {
  const presentes = eleitores.filter((v) => v.presente).length;
  const total = $("#e-presentes");
  if (total) total.textContent = presentes === 1 ? "1 eleitor presente" : `${presentes} eleitores presentes`;
}

function desenharTabelaEleitores() {
  const b = filtroEleitores.busca.toLowerCase();
  const lista = eleitores.filter((v) =>
    (filtroEleitores.situacao === "todos" || (filtroEleitores.situacao === "sim" ? v.has_voted : !v.has_voted)) &&
    (!b || v.name.toLowerCase().includes(b) || v.doc.toLowerCase().includes(b))
  );
  $("#e-corpo").innerHTML = lista.length === 0
    ? `<tr><td colspan="5" class="vazio">Nenhum eleitor.</td></tr>`
    : lista.map((v) => `<tr>
        <td><strong>${esc(v.name)}</strong></td>
        <td class="mono">${esc(mascarar(v.doc))}</td>
        <td><label><input type="checkbox" data-presenca="${v.id}" aria-label="Presença de ${esc(v.name)}" ${v.presente ? "checked" : ""}> Presente</label></td>
        <td>${controlePapel?.papel.reservas.includes(v.id) ? '<span class="etiqueta neutra">Reservado para papel</span>' : v.has_voted ? `<span class="etiqueta sim">Votou · ${dataHora(v.voted_at)}</span>` : `<span class="etiqueta neutra">Não votou</span>`}</td>
        <td style="text-align:right">${controlePapel?.identificado && !v.has_voted ? `<button class="link-btn verde pequeno" data-papel="${v.id}">${controlePapel.papel.reservas.includes(v.id) ? "Retirar reserva" : "Reservar para papel"}</button> ` : ""}
          <button class="link-btn vermelho pequeno" data-rem="${v.id}">remover</button></td>
      </tr>`).join("");
  $$("[data-presenca]").forEach((campo) => campo.addEventListener("change", async () => {
    const v = eleitores.find((eleitor) => eleitor.id === Number(campo.dataset.presenca));
    const eleicao = ELEICAO.id;
    const presente = campo.checked;
    campo.disabled = true;
    const { ok, status, dados } = await chamar("voter_presence_save", {
      eleicao, id: v.id, doc: v.doc, presente
    });
    if (sessaoExpirou(status) || ELEICAO.id !== eleicao) return;
    if (ok) {
      const atual = eleitores.find((eleitor) => eleitor.id === v.id && eleitor.doc === v.doc);
      if (atual) {
        atual.presente = presente;
        const controle = $(`[data-presenca="${v.id}"]`);
        if (controle) controle.checked = presente;
        atualizarTotalPresentes();
      }
    } else {
      campo.checked = !!v.presente;
      alert(dados.error || "Não foi possível salvar a presença.");
    }
    campo.disabled = false;
  }));
  $$("[data-papel]").forEach((btn) => btn.addEventListener("click", () => {
    const id = Number(btn.dataset.papel);
    const reservas = new Set(controlePapel.papel.reservas);
    if (reservas.has(id)) reservas.delete(id); else reservas.add(id);
    salvarPapel({ reservas: [...reservas] }, btn);
  }));
  $$("[data-rem]").forEach((btn) => btn.addEventListener("click", async () => {
    const v = eleitores.find((x) => x.id === Number(btn.dataset.rem));
    if (!confirm(`Remover ${v.name} da lista de eleitores?`)) return;
    const { ok, status, dados } = await chamar("voter_delete", { id: v.id });
    if (sessaoExpirou(status)) return;
    abaEleitores(ok ? "Eleitor removido." : dados.error);
  }));
}

// ================================================================
// ABA CONFIGURAÇÕES
// ================================================================
// ISO (UTC) -> valor do campo datetime-local (horário do computador)
function paraCampo(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
const paraISO = (v) => (v ? new Date(v).toISOString() : null);

let cfg = null;

function paletaDaImagem(arquivo) {
  return new Promise((resolve) => {
    const imagem = new Image();
    imagem.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 48;
        const contexto = canvas.getContext("2d", { willReadFrequently: true });
        contexto.drawImage(imagem, 0, 0, 48, 48);
        const pixels = contexto.getImageData(0, 0, 48, 48).data;
        const tons = new Map();
        for (let i = 0; i < pixels.length; i += 16) {
          const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
          const max = Math.max(r, g, b), min = Math.min(r, g, b);
          if (pixels[i + 3] < 180 || max < 55 || max - min < 28) continue;
          const hue = Math.round((Math.atan2(Math.sqrt(3) * (g - b), 2 * r - g - b) * 180 / Math.PI + 360) % 360 / 20) * 20;
          tons.set(hue, (tons.get(hue) || 0) + 1);
        }
        const hue = [...tons].sort((x, y) => y[1] - x[1])[0]?.[0] ?? 105;
        const cor = (h, s, l) => {
          const a = s * Math.min(l, 1 - l);
          const f = n => {
            const k = (n + h / 30) % 12;
            return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, "0");
          };
          return "#" + f(0) + f(8) + f(4);
        };
        resolve({ primary: cor(hue, .56, .38), accent: cor((hue + 35) % 360, .72, .54) });
      } catch { resolve(null); }
      URL.revokeObjectURL(imagem.src);
    };
    imagem.onerror = () => resolve(null);
    imagem.src = URL.createObjectURL(arquivo);
  });
}

async function abaConfig(msg = "") {
  const { ok, status, dados } = await chamar("settings");
  if (sessaoExpirou(status)) return;
  if (ok) cfg = dados;
  desenharConfig(msg);
}

function desenharConfig(msg = "") {
  $("#aba-config").innerHTML = `
  <form id="form-cfg" class="grade-2">
    <section class="card pad">
      <div class="titulo-card">Identidade</div>
      <div class="grupo"><label class="rotulo" for="g-igreja">Nome da igreja</label>
        <input id="g-igreja" class="campo" value="${esc(cfg.church_name)}"></div>
      <div class="grupo"><label class="rotulo" for="g-titulo">Título da eleição</label>
        <input id="g-titulo" class="campo" value="${esc(cfg.title)}"></div>
      <div class="grupo"><span class="rotulo">Logo (opcional)</span>
        <div class="foto-linha">
          ${seloLogo(cfg.logo_url, 56)}
          <label class="btn btn-contorno btn-pequeno" style="cursor:pointer">Enviar outra logo
            <input id="g-logo" type="file" accept="image/png,image/jpeg,image/webp" hidden></label>
          ${cfg.logo_url ? `<button type="button" class="link-btn vermelho pequeno" id="g-logo-rem">voltar à logo padrão</button>` : ""}
        </div></div>
    </section>

    <section class="card pad">
      <div class="titulo-card">Critério de eleição</div>
      <p class="pequeno texto-suave" style="margin-top:0">Cada membro vota <strong>SIM</strong>, <strong>NÃO</strong> ou <strong>BRANCO</strong> em cada candidato.
        É eleito quem tiver a porcentagem de SIM (sobre SIM + NÃO dele) <strong>maior</strong> que o valor abaixo.</p>
      <label class="rotulo" for="g-min">Precisa ter mais de … % de SIM</label>
      <div style="display:flex;align-items:center;gap:8px">
        <input id="g-min" type="number" min="0" max="99" class="campo" style="width:110px;text-align:center" value="${cfg.min_percent}">
        <strong style="font-size:20px">%</strong>
      </div>
      <p class="pequeno texto-suave">50 = maioria simples (metade + 1). Use 66 para dois terços, se o estatuto exigir.
        Vale para a etapa 1 (Pastores, Presbíteros e Diáconos).</p>
      <label style="display:flex;gap:12px;align-items:flex-start;cursor:pointer;margin-top:14px">
        <input id="g-brancos" type="checkbox" style="width:22px;height:22px;margin-top:3px;accent-color:#e8792a" ${cfg.brancos_contam ? "checked" : ""}>
        <span><strong>Contar votos em branco no cálculo</strong><br>
          <span class="pequeno texto-suave">Desligado (padrão): a % para ser eleito usa só SIM + NÃO. Ligado: o branco também entra
          na conta (e dificulta a eleição). O resultado sempre mostra SIM, NÃO e BRANCO com as suas %.</span></span>
      </label>
      <label class="rotulo" for="g-vagas" style="margin-top:14px">Vagas no Exame de Contas (etapa 5)</label>
      <input id="g-vagas" type="number" min="1" max="20" class="campo" style="width:110px;text-align:center" value="${cfg.vagas_exame || 3}">
      <p class="pequeno texto-suave">Os mais votados (por número de SIM) ocupam essas vagas.</p>
    </section>

    <section class="card pad">
      <div class="titulo-card">Período da votação</div>
      <div class="grupo"><label class="rotulo" for="g-ini">Início</label>
        <input id="g-ini" type="datetime-local" class="campo" value="${paraCampo(cfg.start_at)}"></div>
      <div class="grupo"><label class="rotulo" for="g-fim">Fim</label>
        <input id="g-fim" type="datetime-local" class="campo" value="${paraCampo(cfg.end_at)}"></div>
      <p class="pequeno texto-suave">Deixe em branco para não ter limite. Use o horário do seu computador.
        Vale só para a etapa 1 — as etapas seguintes você abre e encerra na aba <strong>Etapas</strong>.</p>
    </section>

    <section class="card pad">
      <div class="titulo-card">Resultados</div>
      <label style="display:flex;gap:12px;align-items:flex-start;cursor:pointer">
        <input id="g-pub" type="checkbox" style="width:22px;height:22px;margin-top:3px;accent-color:#e8792a" ${cfg.results_public ? "checked" : ""}>
        <span><strong>Mostrar resultados ao público</strong><br>
          <span class="pequeno texto-suave">Desligado: só você vê, aqui no painel. Ligado: qualquer pessoa vê em <code>/resultados</code>.</span></span>
      </label>
      <div class="card pad mt-g">
        <strong>Votação por código</strong>
        <p class="pequeno texto-suave">Cada código vale um voto por etapa. Gere os cartões na aba Eleitores.</p>
        ${cfg.usar_codigo ? '<span class="etiqueta eleito">Código ativo</span>' : '<p>Para ativar o acesso por código nesta eleição, clique em Salvar configurações.</p>'}
      </div>
      <div class="zona-perigo mt-g">
        <strong>Zerar votação</strong>
        <p class="pequeno" style="margin:4px 0 12px">Apaga todos os votos. Use para limpar os testes antes da eleição real.</p>
        <button type="button" class="btn btn-perigo btn-pequeno" id="g-zerar">Zerar votação</button>
      </div>
    </section>

    <section class="card pad">
      <div class="titulo-card">Telão entre etapas</div>
      <p class="pequeno texto-suave" style="margin-top:0">Enquanto a mesa prepara a próxima etapa, o telão mostra estas mensagens
        (versículos ou avisos), trocando sozinho a cada 15 segundos. Separe uma mensagem da outra com <strong>uma linha em branco</strong>.
        Para mostrar a referência embaixo, comece a última linha com um travessão: <code>— Salmos 133.1</code></p>
      <textarea id="g-msg" class="campo" maxlength="3000" style="min-height:170px"
        placeholder="Escreva aqui o versículo&#10;— Livro capítulo.versículo&#10;&#10;Aviso: após a assembleia haverá um lanche no salão.">${esc(cfg.telao_mensagens || "")}</textarea>
      <p class="pequeno texto-suave">No telão, use o botão <strong>Mensagem</strong> (tecla M) para mostrar a qualquer momento.
        Entre uma etapa e outra, elas aparecem sozinhas.</p>
    </section>

    <div style="display:flex;align-items:center;gap:16px;flex-wrap:wrap">
      <button class="btn btn-principal">Salvar configurações</button>
      ${msg ? `<strong class="pequeno">${esc(msg)}</strong>` : ""}
    </div>
  </form>`;

  const ler = () => {
    cfg.church_name = $("#g-igreja").value;
    cfg.title = $("#g-titulo").value;
    cfg.min_percent = $("#g-min").value;
    cfg.vagas_exame = $("#g-vagas").value;
    cfg.brancos_contam = $("#g-brancos").checked;
    cfg.start_at = paraISO($("#g-ini").value);
    cfg.end_at = paraISO($("#g-fim").value);
    cfg.results_public = $("#g-pub").checked;
    cfg.require_id = true;
    cfg.usar_codigo = true;
    cfg.telao_mensagens = $("#g-msg").value;
  };

  $("#g-logo").addEventListener("change", async (e) => {
    const arq = e.target.files[0];
    if (!arq) return;
    ler();
    const [url, paleta] = await Promise.all([enviarImagem(arq), paletaDaImagem(arq)]);
    if (url) { cfg.logo_url = url; cfg.brand_colors = paleta; desenharConfig("Logo enviada. Salve as configurações para aplicar as cores ao site."); }
  });
  $("#g-logo-rem")?.addEventListener("click", () => { ler(); cfg.logo_url = ""; cfg.brand_colors = null; desenharConfig("Clique em Salvar configurações."); });

  $("#g-zerar").addEventListener("click", async () => {
    const t = prompt("ATENÇÃO: isso apaga TODOS os votos e libera todos para votar de novo.\nCandidatos e eleitores continuam cadastrados.\n\nDigite ZERAR para confirmar:");
    if (t !== "ZERAR") return;
    const { ok, status, dados } = await chamar("reset", { confirm: "ZERAR" });
    if (sessaoExpirou(status)) return;
    ler();
    desenharConfig(ok ? "Votação zerada." : dados.error);
  });

  $("#form-cfg").addEventListener("submit", async (e) => {
    e.preventDefault();
    ler();
    const { ok, status, dados } = await chamar("settings_save", { settings: cfg });
    if (sessaoExpirou(status)) return;
    if (!ok) return desenharConfig(dados.error || "Erro ao salvar.");
    abaConfig("Configurações salvas.");
  });
}

// ================================================================
// ABA ETAPAS (controle da votação em 4 etapas)
// ================================================================
// "32 de 48 já votaram" (bloco do quórum)
function quorumInfo(votos, presentes) {
  if (!presentes) return `<p class="pequeno texto-suave" style="margin:8px 0 0">Informe quantos membros com direito a voto estão presentes.
    O painel e o telão mostram "X de N já votaram", e o número entra na ata.</p>`;
  const pct = (votos / presentes) * 100;
  return `<p style="margin:10px 0 0"><strong style="font-size:20px">${votos} de ${presentes}</strong>
    já votaram nesta etapa (${porcentagem(pct)})${votos >= presentes ? " — todos votaram ✓" : ""}</p>
    <div class="quorum-barra"><b style="width:${Math.min(100, pct).toFixed(1)}%"></b></div>`;
}

// Gráfico "votos por minuto" + dica para a mesa saber quando dá para encerrar
function htmlRitmo(res, aberta, presentes, votos) {
  const lista = res.ritmo?.minutos || [];
  if (!lista.length) return `<p class="pequeno texto-suave" style="margin:8px 0 0">${aberta ? "Nenhum voto ainda nesta etapa. As barras aparecem conforme os votos chegam." : "Sem votos registrados nesta etapa."}</p>`;
  const porMin = new Map(lista);
  const agoraMin = Math.floor((res.ritmo.agora || Date.now()) / 60000);
  const primeiro = lista[0][0], ultimo = lista[lista.length - 1][0];
  const fim = aberta ? Math.max(agoraMin, ultimo) : ultimo;
  const ini = Math.min(Math.max(primeiro - 1, fim - 29), fim - 9); // até 30 minutos na tela (no mínimo 10)
  const barras = [];
  for (let m = ini; m <= fim; m++) barras.push([m, porMin.get(m) || 0]);
  const max = Math.max(1, ...barras.map((b) => b[1]));
  const W = 600, H = 150, base = 122, topo = 14, lb = W / barras.length;
  const hora = (m) => new Date(m * 60000).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const svg = barras.map(([m, n], i) => {
    const h = n ? Math.max(3, ((base - topo) * n) / max) : 0;
    const x = i * lb + lb * 0.15, w = lb * 0.7;
    const cor = aberta && m === agoraMin ? "var(--laranja-500)" : "var(--verde-600)";
    return (h ? `<rect x="${x.toFixed(1)}" y="${(base - h).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="${cor}"><title>${hora(m)}: ${n} voto${n === 1 ? "" : "s"}</title></rect>` : "")
      + (n && barras.length <= 20 ? `<text x="${(x + w / 2).toFixed(1)}" y="${(base - h - 4).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="700" fill="currentColor">${n}</text>` : "");
  }).join("");
  const marcas = [0, Math.floor((barras.length - 1) / 2), barras.length - 1].map((i) =>
    `<text x="${(i * lb + lb / 2).toFixed(1)}" y="${H - 8}" text-anchor="${i === 0 ? "start" : i === barras.length - 1 ? "end" : "middle"}" font-size="12" fill="currentColor" opacity=".65">${hora(barras[i][0])}</text>`).join("");
  // números do ritmo
  const ult5 = lista.filter(([m]) => m > agoraMin - 5).reduce((s, x) => s + x[1], 0);
  const semVotoHa = agoraMin - ultimo;
  const pico = lista.reduce((a, b) => (b[1] > a[1] ? b : a));
  let dica = "";
  if (aberta) {
    if (presentes && votos >= presentes) dica = `<div class="alerta info" style="margin-top:10px">✓ Todos os ${presentes} presentes já votaram. Pode encerrar a etapa.</div>`;
    else if (semVotoHa >= 3) dica = `<div class="alerta aviso" style="margin-top:10px">Nenhum voto há ${semVotoHa} minutos.
      ${presentes ? `Ainda faltam ${presentes - votos} dos ${presentes} presentes: avise quem não votou ou, se eles não forem votar, pode encerrar a etapa.`
        : "Se todos já votaram, pode encerrar a etapa."}</div>`;
    else if (ult5) dica = `<p class="pequeno" style="margin:10px 0 0">Ainda estão chegando votos — aguarde mais um pouco.</p>`;
  }
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Votos por minuto" style="display:block;margin-top:8px;color:inherit">
      <line x1="0" x2="${W}" y1="${base + 0.5}" y2="${base + 0.5}" stroke="currentColor" stroke-opacity=".2"/>${svg}${marcas}</svg>
    <div class="pequeno" style="display:flex;gap:18px;flex-wrap:wrap;margin-top:4px">
      <span><strong>${ult5}</strong> nos últimos 5 min</span>
      <span>último voto: <strong>${semVotoHa <= 0 ? "agora" : `há ${semVotoHa} min`}</strong></span>
      <span>pico: <strong>${pico[1]}</strong> às ${hora(pico[0])}</span>
    </div>${dica}`;
}

// enquanto a aba Etapas estiver aberta e a votação rolando, atualiza gráfico e quórum sozinho
let timerRitmo = null;
function vigiarRitmo(aberta, fase, presentes) {
  clearInterval(timerRitmo);
  if (!aberta) return;
  timerRitmo = setInterval(async () => {
    if (!$("#ritmo") || $("#aba-etapas").classList.contains("oculto")) return clearInterval(timerRitmo);
    if (document.visibilityState !== "visible") return;
    const { ok, dados } = await chamar("results");
    if (!ok || !$("#ritmo")) return;
    if (dados.fase !== fase || !dados.faseAberta) return abaEtapas(); // mudou a etapa: redesenha tudo
    const votos = (dados.fases || []).find((x) => x.n === fase)?.ballots || 0;
    $("#ritmo").innerHTML = htmlRitmo(dados, true, presentes, votos);
    if ($("#q-info")) $("#q-info").innerHTML = quorumInfo(votos, presentes);
  }, 15000);
}

async function abaEtapas(msg = "", tipoMsg = "info") {
  const caixa = $("#aba-etapas");
  if (!caixa.innerHTML) caixa.innerHTML = '<p class="texto-suave">Carregando…</p>';
  const [c, r] = await Promise.all([chamar("settings"), chamar("results")]);
  if (sessaoExpirou(c.status) || sessaoExpirou(r.status)) return;
  if (!c.ok || !r.ok) { caixa.innerHTML = `<div class="alerta erro">${esc((c.dados || r.dados).error || "Erro ao carregar.")}</div>`; return; }
  const s = c.dados, res = r.dados;
  const cand = await chamar("candidates");
  const todos = cand.ok ? cand.dados.list : [];
  const atual = s.fase, aberta = s.fase_aberta;
  const prox = FASES[atual]; // próxima etapa (ou undefined na última)

  const nomesDaFase = (n) => todos.filter((x) => CATEGORIAS.find((k) => k.key === x.category)?.fase === n);
  const cargosTexto = (n) => res.categories.filter((k) => k.fase === n).flatMap((k) =>
    k.candidates.filter((x) => x.status === "eleito").map((x) => `${x.cargo || "Eleito"}: ${x.name}`));

  const botaoPrevia = (n) => `<button type="button" class="btn btn-contorno btn-pequeno" data-previa="${n}" ${cand.ok ? "" : "disabled"}>Prévia da cédula</button>`;
  const cartoes = FASES.map((f) => {
    const estadoF = f.n < atual ? "concluida" : f.n === atual ? "atual" : "futura";
    const nomes = nomesDaFase(f.n);
    const votos = (res.fases || []).find((x) => x.n === f.n)?.ballots || 0;
    // na diretoria mostra "Cargo: nome" na ordem dos cargos (e quais cargos estão sem indicado)
    const variosCargos = CATEGORIAS.filter((k) => k.fase === f.n && k.cargo).length > 1;
    const itens = variosCargos
      ? CATEGORIAS.filter((k) => k.fase === f.n).map((k) => {
          const ns = nomes.filter((x) => x.category === k.key);
          return `<li><strong>${esc(k.singular)}:</strong> ${ns.length ? ns.map((x) => esc(x.name)).join(" / ") : '<span style="color:var(--nao-tx,var(--vermelho-700))">sem indicado</span>'}${ns.length > 1 ? ' <span class="texto-suave">(disputa)</span>' : ""}</li>`;
        })
      : nomes.map((x) => `<li>${esc(x.name)}</li>`);
    const lista = nomes.length || variosCargos
      ? `<ul class="pequeno" style="margin:8px 0 0;padding-left:18px">${itens.join("")}</ul>`
      : `<p class="pequeno" style="color:var(--nao-tx,var(--vermelho-700))">Nenhum nome ainda — cadastre na aba Candidatos.</p>`;
    const resultado = estadoF !== "futura" && cargosTexto(f.n).length
      ? `<p class="pequeno" style="margin:8px 0 0"><strong>Resultado:</strong> ${cargosTexto(f.n).map(esc).join(" · ")}</p>` : "";
    const selo = estadoF === "concluida" ? '<span class="etiqueta eleito">Concluída</span>'
      : estadoF === "atual" ? `<span class="etiqueta ${aberta ? "primeiro" : "neutra"}">${aberta ? "Votação aberta" : "Votação encerrada"}</span>`
      : '<span class="etiqueta neutra">Próxima</span>';
    return `<div class="card pad" style="${estadoF === "atual" ? "border:2px solid var(--laranja-500)" : estadoF === "futura" ? "opacity:.7" : ""}">
      <div style="display:flex;justify-content:space-between;gap:8px;align-items:center;flex-wrap:wrap">
        <strong style="font-size:18px">Etapa ${f.n} · ${f.label}</strong>${selo}</div>
      <p class="pequeno texto-suave" style="margin:6px 0 0">${f.como}</p>
      ${estadoF !== "futura" ? `<p class="pequeno" style="margin:6px 0 0">${votos} voto(s) recebido(s)</p>` : ""}
      ${lista}${resultado}
      ${botaoPrevia(f.n)}
      <label class="rotulo mt" for="quantidade-cedulas-${f.n}">Quantidade de cédulas</label>
      <input class="campo" style="max-width:9em" type="number" min="1" step="1" required id="quantidade-cedulas-${f.n}" value="${cedulasPorFolha(f)}">
      <button class="btn btn-contorno btn-pequeno mt" data-imprimir-cedula="${f.n}" ${nomes.length ? "" : "disabled"}>Imprimir cédula · ${cedulasPorFolha(f)} por folha</button>
    </div>`;
  }).join("");

  // botões conforme a situação
  let botoes = "";
  if (aberta) {
    botoes = `<button class="btn btn-principal btn-grande" data-acao="fase_encerrar">Encerrar votação da etapa ${atual}</button>
      <p class="pequeno texto-suave">Encerre quando todos tiverem votado. O resultado fica salvo e você confere antes de seguir.</p>`;
  } else {
    botoes = `<button class="btn btn-verde btn-grande" data-acao="fase_abrir">Abrir votação da etapa ${atual} · ${FASES[atual - 1].label}</button> ${botaoPrevia(atual)}`;
    const votosAtual = (res.fases || []).find((x) => x.n === atual)?.ballots || 0;
    if (prox && !votosAtual) botoes += `<p class="pequeno texto-suave">Esta etapa ainda não tem votos. Abra a votação; depois de encerrar,
      aparece aqui o botão para preparar a etapa ${prox.n} (${prox.label}).</p>`;
    if (prox && votosAtual) botoes += `<button class="btn btn-principal btn-grande" data-acao="fase_avancar">Preparar etapa ${prox.n} · ${prox.label} →</button>
      <p class="pequeno texto-suave">A próxima etapa começa <strong>encerrada</strong>: confira os nomes (aba Candidatos)
      e depois clique em "Abrir votação".</p>`;
  }

  // quórum: quantos dos presentes já votaram nesta etapa
  const presentes = s.presentes || 0;
  const votosAgora = (res.fases || []).find((x) => x.n === atual)?.ballots || 0;
  const pctQ = presentes ? (votosAgora / presentes) * 100 : 0;
  const quorum = `<div class="quorum" style="border-top:1px solid var(--borda);padding-top:14px;margin-top:16px">
      <label class="rotulo" for="q-pres">Membros presentes (quórum)</label>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
        <input id="q-pres" type="number" min="0" class="campo" style="width:120px" value="${presentes || ""}" placeholder="Ex: 48">
        <button class="btn btn-contorno btn-pequeno" id="q-salvar">Salvar</button>
        <button class="link-btn verde pequeno" id="q-atualizar">Atualizar contagem</button>
      </div>
      <div id="q-info">${quorumInfo(votosAgora, presentes)}</div>
    </div>
    <div style="border-top:1px solid var(--borda);padding-top:14px;margin-top:16px">
      <div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px;flex-wrap:wrap">
        <span class="rotulo" style="margin:0">Votos chegando por minuto</span>
        <span class="pequeno texto-suave">${aberta ? "atualiza sozinho a cada 15 segundos" : "etapa encerrada"}</span>
      </div>
      <div id="ritmo">${htmlRitmo(res, aberta, presentes, votosAgora)}</div>
    </div>`;
  const etapaFinalEncerrada = !aberta && atual === FASES[FASES.length - 1].n && votosAgora > 0;
  const eleitosCartao = res.categories.flatMap((cat) => cat.candidates
    .filter((p) => p.status === "eleito" && !(cat.demais && p.cargo === cat.demais))
    .map((p) => ({ nome: p.name, cargo: p.cargo || cat.singular || cat.label })));
  const eleitosLib = !!s.eleitos_publicos;
  const linkEleitos = new URL("eleitos.html", enderecoDoSite()).href;

  caixa.innerHTML = `
    ${msg ? `<div class="alerta ${tipoMsg}" style="margin-top:0;margin-bottom:16px">${esc(msg)}</div>` : ""}
    <section class="card pad" style="margin-bottom:20px">
      <div class="titulo-card">Etapa atual: ${atual} · ${esc(FASES[atual - 1].label)}</div>
      <div style="display:flex;flex-direction:column;gap:10px;align-items:flex-start">${botoes}</div>
      <div style="display:flex;gap:16px;flex-wrap:wrap;margin-top:16px">
        ${atual > 1 ? `<button class="link-btn verde pequeno" data-acao="fase_voltar">← Voltar para a etapa ${atual - 1}</button>` : ""}
        <button class="link-btn vermelho pequeno" data-acao="fase_zerar">Zerar votos desta etapa</button>
      </div>
      <p class="pequeno texto-suave" style="margin-bottom:0">Os membros usam sempre o mesmo link. Quando abrir uma etapa nova, avise no grupo
        para que todos abram o site de novo.</p>
      ${quorum}
    </section>
    <section class="card pad" style="margin-bottom:20px">
      <div class="titulo-card">Telão, QR Code e Ata</div>
      <div style="display:flex;gap:10px;flex-wrap:wrap">
        <a class="btn btn-verde" id="b-telao" href="telao.html?projecao=1" target="_blank" rel="noopener">Abrir telão</a>
        <button class="btn btn-contorno" id="b-qrcode">QR Code do site</button>
        <button class="btn btn-contorno" id="b-ata">Gerar ata da assembleia</button>
      </div>
      <div class="grupo mt">
        <div class="rotulo">Controle da projeção</div>
        <label><input type="checkbox" id="anuncio-privado" ${aguardaAnuncio(ELEICAO.id) ? "checked" : ""}> Conferir o resultado antes de projetar</label>
        <p class="pequeno texto-suave">Com esta opção ativa, confira a apuração no painel e clique em Apresentar resultado para liberar o telão neste navegador.</p>
        <div class="linha-botoes" role="group" aria-label="Controles da apresentação">
          <button type="button" class="btn btn-contorno btn-pequeno" data-telao="contador">Contador</button>
          <button type="button" class="btn btn-contorno btn-pequeno" data-telao="resultado">Apresentar resultado</button>
          <button type="button" class="btn btn-contorno btn-pequeno" data-telao="resumo">Todos os eleitos</button>
          <button type="button" class="btn btn-contorno btn-pequeno" data-telao="mensagem">Mensagem</button>
          <button type="button" class="btn btn-contorno btn-pequeno" data-telao="agenda">Agenda</button>
          <button type="button" class="btn btn-contorno btn-pequeno" data-telao="tutorial">Como votar</button>
          <button type="button" class="btn btn-contorno btn-pequeno" data-telao="suspense">Alternar suspense</button>
          <button type="button" class="btn btn-contorno btn-pequeno" data-telao="qr">Mostrar QR Code</button>
          <button type="button" class="btn btn-contorno btn-pequeno" data-telao="avancar">Avançar revelação</button>
          <button type="button" class="btn btn-contorno btn-pequeno" data-telao="automatico">Voltar ao automático</button>
        </div>
        <p class="pequeno texto-suave" id="telao-status" role="status">Abra o telão neste navegador para usar os controles.</p>
      </div>
      <p class="pequeno texto-suave" style="margin-bottom:0"><strong>Telão:</strong> abra a janela, mova para o projetor em modo Estender e pressione F para ativar a tela cheia. Use o painel no monitor principal. O telão mostra os votos
        chegando e o QR Code, e muda sozinho: ao encerrar a etapa mostra o resultado (com suspense) e, ao abrir a próxima, volta ao QR Code.
        <strong>Ata:</strong> gera o rascunho com os votos de todas as etapas, em Word ou PDF.</p>
    </section>
    <section class="card pad" style="margin-bottom:20px">
      <div class="titulo-card" style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center">
        Página pública dos eleitos
        <span class="etiqueta ${eleitosLib ? "eleito" : "neutra"}">${eleitosLib ? "Liberada" : "Bloqueada"}</span></div>
      <p class="pequeno texto-suave" style="margin-top:0">Uma página bonita com a nova liderança (foto e cargo) para mandar no grupo da igreja.
        Mostra só nomes e cargos — nunca votos — e só das etapas já <strong>encerradas</strong>. Ninguém vê nada enquanto estiver bloqueada.</p>
      <div style="display:flex;gap:10px;flex-wrap:wrap">
        <button class="btn ${eleitosLib ? "btn-contorno" : "btn-principal"}" id="el-liberar">${eleitosLib ? "Bloquear página" : "Liberar página"}</button>
        <a class="btn btn-contorno" href="eleitos.html" target="_blank" rel="noopener">Abrir página</a>
        <button class="btn btn-contorno" id="el-copiar">Copiar link</button>
      </div>
    </section>
    ${etapaFinalEncerrada && eleitosCartao.length ? `<form id="cartao-eleitos" class="card pad" style="margin-bottom:20px">
      <div class="titulo-card">Cartão dos eleitos</div>
      <label class="rotulo" for="cartao-mandato">Mandato</label>
      <input id="cartao-mandato" class="campo" placeholder="Ex.: 2027 ou 2027–2028" maxlength="60" required>
      <button class="btn btn-verde mt" type="submit">Preparar imagem</button>
      <div id="cartao-saida" class="mt" aria-live="polite"></div>
    </form>` : ""}
    ${Object.prototype.hasOwnProperty.call(res, "proposta") ? `<section class="card pad mt"><h2>Votação de propostas</h2>
      ${res.proposta ? `<p style="white-space:pre-wrap">${esc(res.proposta.texto)}</p>${res.proposta.aberta
        ? '<button class="btn btn-contorno" id="encerrar-proposta">Encerrar proposta</button>'
        : `<p>Aprovo: ${res.proposta.totais[0]} · Não aprovo: ${res.proposta.totais[1]} · Abstenção: ${res.proposta.totais[2]}</p>`}` : ""}
      ${!res.proposta?.aberta ? `<form id="abrir-proposta"><label for="texto-proposta">Texto completo da proposta</label><textarea class="campo" id="texto-proposta" required maxlength="4000"></textarea>
        <button class="btn btn-verde" ${aberta ? "disabled" : ""}>Abrir votação da proposta</button>${aberta ? "<p>Encerre a etapa de cargos para abrir uma proposta.</p>" : ""}</form>` : ""}
    </section>` : ""}
    <div style="display:grid;gap:14px">${cartoes}</div>`;

  $$("[data-acao]", caixa).forEach((b) => b.addEventListener("click", () => acaoEtapa(b.dataset.acao, b)));
  $$("[data-imprimir-cedula]", caixa).forEach((b) => b.addEventListener("click", () => {
    const fase = FASES.find((f) => f.n === Number(b.dataset.imprimirCedula));
    const campo = document.getElementById("quantidade-cedulas-" + fase.n);
    if (!campo.reportValidity()) return;
    imprimirCedula(fase, nomesDaFase(fase.n), s, campo.valueAsNumber);
  }));
  $$("[data-previa]", caixa).forEach((botao) => botao.addEventListener("click", () => {
    const fase = Number(botao.dataset.previa);
    const candidates = nomesDaFase(fase);
    const categories = CATEGORIAS.filter((cat) => cat.fase === fase && candidates.some((c) => c.category === cat.key))
      .map((cat) => ({ ...cat, label: cat.label.replace(/ \(etapa \d+\)$/, "") }));
    const dialogo = document.createElement("dialog");
    dialogo.style.cssText = "padding:12px;border:0;border-radius:16px;width:min(440px,95vw)";
    dialogo.innerHTML = '<div style="display:flex;align-items:center;justify-content:space-between"><strong>Prévia da cédula</strong><button class="btn btn-contorno btn-pequeno">Fechar</button></div>';
    const tela = document.createElement("iframe");
    tela.title = "Cédula em modo de prévia";
    tela.style.cssText = "width:100%;height:73vh;border:0;margin-top:8px";
    tela.onload = () => tela.contentWindow.mostrarPrevia({
      church_name: s.church_name, title: s.title, logo_url: s.logo_url, fase,
      fase_label: FASES.find((f) => f.n === fase).label, eleicao_id: ELEICAO.id,
      status: "open", usar_codigo: true, categories, candidates
    });
    tela.src = "votar.html?previa=1";
    dialogo.append(tela);
    document.body.append(dialogo);
    dialogo.querySelector("button").onclick = () => dialogo.close();
    dialogo.onclose = () => dialogo.remove();
    dialogo.showModal();
  }));
  $("#anuncio-privado").addEventListener("change", (evento) => {
    try { localStorage.setItem(chaveAnuncio(ELEICAO.id), evento.target.checked ? "1" : "0"); }
    catch { evento.target.checked = false; alert("O navegador precisa permitir armazenamento local para usar essa opção."); }
  });
  $("#abrir-proposta")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    e.currentTarget.querySelector("button").disabled = true;
    const r = await chamar("proposta_abrir", {texto: $("#texto-proposta").value});
    abaEtapas(r.ok ? "Proposta aberta." : r.dados.error, r.ok ? "info" : "erro");
  });
  $("#encerrar-proposta")?.addEventListener("click", async (e) => {
    e.currentTarget.disabled = true;
    const r = await chamar("proposta_encerrar", {id: res.proposta.id});
    abaEtapas(r.ok ? "Proposta encerrada." : r.dados.error, r.ok ? "info" : "erro");
  });
  $("#b-telao").addEventListener("click", abrirTelao);
  $$("[data-telao]", caixa).forEach((botao) => {
    botao.disabled = !canalPainelTelao;
    botao.addEventListener("click", () => enviarComandoTelao(botao.dataset.telao));
  });
  if (!canalPainelTelao) $("#telao-status").textContent = "Use os controles na janela do telão.";
  $("#b-qrcode").addEventListener("click", abrirQRCode);
  $("#cartao-eleitos")?.addEventListener("submit", async (evento) => {
    evento.preventDefault();
    const mandato = $("#cartao-mandato").value.trim();
    if (!mandato) return $("#cartao-mandato").focus();
    const saida = $("#cartao-saida");
    saida.textContent = "Preparando imagem…";
    const botao = evento.currentTarget.querySelector("button");
    botao.disabled = true;
    try { await prepararCartoes(saida, eleitosCartao, mandato, ELEICAO.nome); }
    catch { saida.textContent = "Falha ao gerar a imagem. Tente novamente."; }
    finally { botao.disabled = false; }
  });
  $("#b-ata").addEventListener("click", abrirFormularioAta);
  $("#q-salvar").addEventListener("click", async (e) => {
    const n = Number($("#q-pres").value || 0);
    if (!(n >= 0)) return;
    e.target.disabled = true;
    const { ok, status, dados } = await chamar("presentes_salvar", { presentes: n });
    if (sessaoExpirou(status)) return;
    abaEtapas(ok ? (n ? `Quórum salvo: ${n} membros presentes.` : "Quórum apagado.") : dados.error, ok ? "info" : "erro");
  });
  $("#q-atualizar").addEventListener("click", () => abaEtapas());
  vigiarRitmo(aberta, atual, presentes);
  $("#el-liberar").addEventListener("click", async (e) => {
    const liberar = !eleitosLib;
    if (liberar && !confirm("Liberar a página pública dos eleitos? Qualquer pessoa com o link verá os eleitos das etapas encerradas.")) return;
    e.target.disabled = true;
    const { ok, status, dados } = await chamar("eleitos_liberar", { liberar });
    if (sessaoExpirou(status)) return;
    abaEtapas(ok ? (liberar ? "Página dos eleitos liberada. Copie o link e mande no grupo." : "Página dos eleitos bloqueada.") : dados.error, ok ? "info" : "erro");
  });
  $("#el-copiar").addEventListener("click", async (e) => {
    try { await navigator.clipboard.writeText(linkEleitos); e.target.textContent = "Link copiado ✓"; }
    catch { prompt("Copie o link:", linkEleitos); }
  });
}

// QR Code grande para mostrar na tela, imprimir ou mandar no grupo
const canalPainelTelao = abrirCanalTelao();
let comandoTelaoPendente;

if (canalPainelTelao) canalPainelTelao.onmessage = ({ data }) => {
  if (data?.tipo !== "resposta" || data.id !== comandoTelaoPendente?.id || typeof data.texto !== "string") return;
  clearTimeout(comandoTelaoPendente.timer);
  comandoTelaoPendente = null;
  const status = $("#telao-status");
  if (status) status.textContent = data.texto;
};

function enviarComandoTelao(acao) {
  const status = $("#telao-status");
  if (!canalPainelTelao || !status) return;
  clearTimeout(comandoTelaoPendente?.timer);
  const id = crypto.randomUUID();
  status.textContent = "Aguardando o telão…";
  comandoTelaoPendente = { id, timer: setTimeout(() => {
    comandoTelaoPendente = null;
    const atual = $("#telao-status");
    if (atual) atual.textContent = "O telão não respondeu. Confira se ele está aberto neste navegador.";
  }, 2500) };
  canalPainelTelao.postMessage({ tipo: "comando", acao, id });
}

let janelaTelao;

function abrirTelao(evento) {
  if (evento.button || evento.ctrlKey || evento.metaKey || evento.shiftKey || evento.altKey) return;
  if (janelaTelao && !janelaTelao.closed) {
    evento.preventDefault();
    janelaTelao.focus();
    return;
  }

  const { availWidth, availHeight } = window.screen;
  janelaTelao = window.open(evento.currentTarget.href, "eleicao-telao",
    `popup,width=${availWidth},height=${availHeight}`);
  if (!janelaTelao) return; // mantém a abertura pelo link se o navegador bloquear a janela
  evento.preventDefault();
  janelaTelao.focus();
}

function abrirQRCode() {
  const url = enderecoDoSite();
  const fundo = document.createElement("div");
  fundo.className = "modal-fundo";
  fundo.innerHTML = `<div class="modal qr-grande">
    <div class="titulo-card" style="margin-bottom:0">Aponte a câmera do celular para votar</div>
    <div class="qr-caixa">${svgQR(url)}</div>
    <p class="mono pequeno" style="word-break:break-all;margin:0">${esc(url)}</p>
    <div class="linha-botoes" style="flex-wrap:wrap">
      <button class="btn btn-contorno flex1" id="qr-fechar">Fechar</button>
      <button class="btn btn-verde flex1" id="qr-baixar">Baixar imagem</button>
      <button class="btn btn-contorno flex1" id="qr-copiar">Copiar link</button>
    </div></div>`;
  document.body.appendChild(fundo);
  const fechar = () => fundo.remove();
  fundo.addEventListener("click", (e) => { if (e.target === fundo) fechar(); });
  $("#qr-fechar", fundo).addEventListener("click", fechar);
  $("#qr-baixar", fundo).addEventListener("click", () => baixarQR(url));
  $("#qr-copiar", fundo).addEventListener("click", async (e) => {
    try { await navigator.clipboard.writeText(url); e.target.textContent = "Link copiado ✓"; }
    catch { prompt("Copie o link:", url); }
  });
}

async function acaoEtapa(acao, botao) {
  const extra = {};
  if (acao === "fase_encerrar" && !confirm("Encerrar a votação desta etapa? Ninguém mais conseguirá votar nela.")) return;
  if (acao === "fase_voltar" && !confirm("Voltar uma etapa? Nada é apagado; a etapa anterior fica encerrada.")) return;
  if (acao === "fase_zerar") {
    if (prompt("Isso apaga os votos SÓ da etapa atual (as outras continuam).\nDigite ZERAR para confirmar:") !== "ZERAR") return;
    extra.confirm = "ZERAR";
  }
  botao.disabled = true;
  const { ok, status, dados } = await chamar(acao, extra);
  if (sessaoExpirou(status)) return;
  const mensagens = {
    fase_encerrar: "Votação encerrada. Confira o resultado e, quando quiser, prepare a próxima etapa.",
    fase_abrir: "Votação aberta! Avise os membros para abrirem o link de novo.",
    fase_voltar: "Voltou uma etapa.",
    fase_zerar: "Votos desta etapa apagados.",
  };
  if (!ok) return abaEtapas(dados.error || "Não foi possível concluir.", "erro");
  abaEtapas(acao === "fase_avancar" ? `Etapa ${dados.fase} preparada. ${dados.aviso || ""} Confira os nomes e clique em "Abrir votação".`
    : mensagens[acao] + (dados.aviso ? " " + dados.aviso : ""),
    /atenção|falta|deixe|sem nome/i.test(dados.aviso || "") ? "aviso" : "info");
}

// Cartões de código para imprimir e recortar (10 por folha A4), cada um com QR Code que abre a tela de identificação
function imprimirCartoes() {
  const lista = comCodigo();
  if (!lista.length) return;
  const janela = window.open("", "_blank");
  if (!janela) return alert("O navegador bloqueou a nova janela. Permita pop-ups para este site.");
  const base = new URL("votar.html", enderecoDoSite()).href;
  const site = enderecoDoSite().replace(/^https?:\/\//, "").replace(/\/$/, "");
  const igreja = nomeIgreja || "Eleição de Liderança";
  const cartoes = lista.map((v) => {
    const nome = /^Código \d+$/.test(v.name) ? "" : v.name;
    return `<div class="cartao">
      <div class="ig">${esc(igreja)}</div>
      <div class="rot">Código de votação</div>
      <div class="cod" style="font-size:${Math.min(33, 350 / Math.max(1, String(v.doc).length))}pt">${esc(v.doc)}</div>
      ${nome ? `<div class="nome">${esc(nome)}</div>` : ""}
      <div class="acesso">
        <div class="qr">${svgQR(base, "#000")}</div>
        <div class="inst"><strong>Guarde este cartão para as próximas etapas.</strong>
          Leia o QR Code ou acesse <b>${esc(site)}</b>. Informe seu nome e o código. Não empreste o cartão.</div>
      </div>
    </div>`;
  }).join("");
  janela.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Cartões de votação</title>
    <style>
      @page { size: A4; margin: 10mm; }
      * { box-sizing: border-box; }
      body { margin: 0; font-family: Arial, Helvetica, sans-serif; color: #111; }
      .barra { padding: 12px; background: #22341a; color: #fff; display: flex; justify-content: space-between; align-items: center; gap: 10px; }
      .barra button { font: inherit; font-weight: 700; border: 0; border-radius: 8px; padding: 8px 16px; background: #e8792a; color: #fff; cursor: pointer; }
      .grade { display: grid; grid-template-columns: 1fr 1fr; }
      .cartao { min-height: 55mm; border: 1px dashed #777; padding: 2mm 3mm; break-inside: avoid; overflow-wrap:anywhere; }
      .ig { font-size: 8pt; color:#333; }
      .rot { font-size: 9pt; font-weight:bold; }
      .cod { color:#000; font-family: Consolas, "DejaVu Sans Mono", Menlo, monospace; font-variant-numeric: slashed-zero tabular-nums; letter-spacing:.04em; font-weight:bold; line-height:1.1; }
      .nome { font-size: 9pt; font-weight:bold; }
      .acesso { display:flex; align-items:center; gap:3mm; margin-top:1mm; }
      .qr { width:25mm; height:25mm; flex:none; }
      .inst { font-size: 8pt; line-height:1.15; }
      .inst strong { display:block; font-size:10pt; margin-bottom:1mm; }
      .qr svg { width: 100%; height: 100%; display: block; }
      @media print { .barra { display: none; } }
    </style></head><body>
    <div class="barra"><span>${lista.length} cartões · recorte nas linhas tracejadas</span><button onclick="print()">Imprimir</button></div>
    <div class="grade">${cartoes}</div>
    <script>setTimeout(function () { print(); }, 600);<\/script></body></html>`);
  janela.document.close();
}

function formularioPapel() {
  if (!controlePapel) return "";
  const { papel, categorias, identificado, fase } = controlePapel;
  const campo = (cat, label, valor) => `<label class="grupo">${esc(label)}
    <input class="campo" type="number" min="0" max="${papel.reservas.length}" value="${valor || 0}" required data-contagem="${esc(cat.key)}">
  </label>`;
  const campos = categorias.map((cat) => {
    let opcoes;
    if (cat.tipo === "simnao") {
      opcoes = cat.nomes.flatMap((c) => ["SIM", "NÃO", "BRANCO"].map((label, i) => campo(cat, c.name + " · " + label, papel.totais[c.id]?.[i])));
    } else {
      const nomes = cat.nomes.map((c) => papel.totais[c.id]?.[0] || 0);
      const branco = cat.tipo === "disputa" ? papel.totais[cat.nomes[0].id]?.[2] || 0 : papel.brancos[cat.key] || 0;
      opcoes = cat.nomes.map((c, i) => campo(cat, c.name, nomes[i]));
      if (cat.tipo === "disputa") opcoes.push(campo(cat, "NÃO para todos", papel.quantidade - branco - nomes.reduce((a, b) => a + b, 0)));
      opcoes.push(campo(cat, "BRANCO", branco));
    }
    return `<fieldset class="card pad mt-g"><legend>${esc(cat.label)}</legend>${opcoes.join("")}</fieldset>`;
  }).join("");
  const aviso = !identificado ? "Ative a identificação ou os códigos de votação para reservar eleitores."
    : !categorias.length ? "Cadastre os candidatos desta etapa."
    : !papel.reservas.length ? "Reserve os eleitores na lista abaixo antes de lançar."
    : "";
  return `<section class="card pad mt-g">
    <h2 class="titulo-card">Votos em papel · Etapa ${fase}</h2>
    <p>${papel.reservas.length} reservados · ${papel.quantidade} cédulas apuradas</p>
    <p class="pequeno texto-suave">Reserve eleitores na lista. O lançamento registra os totais da urna e não vincula votos a nomes.</p>
    ${aviso ? `<p>${aviso}</p>` : `<form id="papel-form">
      <label class="grupo">Cédulas na urna <input id="papel-quantidade" class="campo" type="number" min="0" max="${papel.reservas.length}" value="${papel.quantidade}" required></label>
      ${campos}
      <p class="pequeno texto-suave">Informe o acumulado das cédulas já apuradas. Ao salvar, o telão soma esse total aos votos digitais. O novo lançamento substitui o anterior.</p>
      <button class="btn btn-verde" type="submit">Salvar apuração em papel</button>
    </form>`}
  </section>`;
}

async function salvarPapel(dadosPapel, botao) {
  botao.disabled = true;
  const { eleicao, fase, papel, categorias } = controlePapel;
  const { ok, status, dados } = await chamar("papel_salvar", {
    ...dadosPapel, eleicao, fase, categorias, anterior: papel,
  });
  if (sessaoExpirou(status)) return;
  if (!ok) {
    botao.disabled = false;
    alert(dados.error || "Não foi possível salvar.");
    return;
  }
  await abaEleitores("Votação em papel atualizada.");
}

function cedulasPorFolha(fase) {
  if (Number(fase.n) !== 4 || ELEICAO?.id === "ebd") return 8;
  return ELEICAO?.id === "assembleia" || /diretoria/i.test(fase.label) ? 4 : 8;
}

function imprimirCedula(fase, candidatos, configuracao, total) {
  const quantidade = cedulasPorFolha(fase);
  const alturaCedulaMm = quantidade === 4 ? 137 : 68;
  const linha = (rotulo) => `<span class="opcao"><span class="quadrado"></span>${esc(rotulo)}</span>`;
  const blocos = CATEGORIAS.filter((cat) => cat.fase === fase.n).map((cat) => {
    const nomes = candidatos.filter((c) => c.category === cat.key);
    if (!nomes.length) return "";
    const porCargo = faseComRegraPorCargo(cat);
    const disputa = porCargo && nomes.length > 1;
    const escolha = disputa || (!porCargo && cat.tipo === "escolha");
    return `<section><h2>${esc(cat.singular)}</h2>
      <p>${escolha ? "Marque apenas uma opção neste cargo." : "Marque uma opção para cada nome."}</p>
      ${escolha
        ? nomes.map((c) => `<div class="linha">${linha(c.name)}</div>`).join("") +
          (disputa ? `<div class="linha">${linha("NÃO para todos os nomes")}</div>` : "") +
          `<div class="linha">${linha("BRANCO")}</div>`
        : nomes.map((c) => `<div class="linha"><strong>${esc(c.name)}</strong><div>${["SIM", "NÃO", "BRANCO"].map(linha).join("")}</div></div>`).join("")}
    </section>`;
  }).join("");
  const cedula = `<article class="cedula"><div class="conteudo-cedula">
    <header><p>${esc(configuracao.church_name || "")}</p><h1>${esc(ELEICAO.nome)} · Etapa ${fase.n}</h1>
    <p><strong>${esc(fase.label)}</strong> · Voto secreto. Deixe a cédula sem identificação.</p></header>
    ${blocos}</div></article>`;
  const paginas = Math.ceil(total / quantidade);
  const folhasHtml = Array.from({ length: paginas }, (_, i) =>
    `<div class="folha">${cedula.repeat(Math.min(quantidade, total - i * quantidade))}</div>`).join("");
  const janela = window.open("", "_blank");
  if (!janela) return alert("Permita pop-ups para abrir a cédula.");
  janela.opener = null;
  janela.document.open();
  janela.document.write(`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Cédula · Etapa ${fase.n}</title>
    <style>
      @page{size:A4;margin:10mm}body{font:8pt system-ui;color:#111;margin:24px auto;width:190mm}
      .folha + .folha{break-before:page}.folha{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));grid-auto-rows:${alturaCedulaMm}mm}
      .cedula{box-sizing:border-box;padding:2mm;min-width:0;break-inside:avoid;border:1px dashed #777;overflow:hidden}
      h1{font-size:10pt;margin:2px 0}h2{font-size:9pt;margin:0}p{margin:2px 0 4px}
      section{border-top:1px solid;padding:4px 0}.linha{break-inside:avoid;display:flex;flex-wrap:wrap;justify-content:space-between;gap:6px 14px;padding:3px 0;border-bottom:1px solid #ddd}
      .opcao{display:inline-flex;align-items:center;gap:5px;margin-right:6px;white-space:nowrap}.quadrado{width:3mm;height:3mm;border:1px solid}
      @media print{body{margin:0;padding:0}button{display:none}h2{break-after:avoid}}
    </style><body><button type="button" onclick="window.print()">Imprimir / Salvar PDF · ${total} cédula(s) · ${paginas} folha(s) A4</button>
    <main>${folhasHtml}</main></body></html>`);
  janela.document.close();
  const folhas = janela.document.querySelectorAll(".conteudo-cedula");
  const altura = folhas[0].getBoundingClientRect().height;
  const limite = (alturaCedulaMm - 5) * 96 / 25.4;
  if (altura > limite) {
    const escala = limite / altura;
    folhas.forEach((folha) => {
      folha.style.transformOrigin = "top left";
      folha.style.transform = `scale(${escala})`;
    });
  }
}
