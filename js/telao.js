// ================================================================
// MODO TELÃO (para projetar no templo)
// Usa o login do Painel do Administrador feito NESTE computador.
// AUTOMÁTICO: segue o que a mesa faz no painel (aba Etapas):
//    etapa aberta -> Contador (QR Code + votos ao vivo)
//    etapa encerrada -> Resultado (com suspense)
//    próxima etapa ainda fechada -> Mensagens; ao abrir, volta ao Contador
//  - Os botões/teclas abaixo trocam a tela na hora; na próxima mudança da etapa o automático volta a valer.
//  - Contador: votos chegando ao vivo + QR Code para os membros entrarem (tecla C)
//  - Resultado: tecla R
//  - Todos os eleitos: resumo de todos os cargos definidos até agora (tecla T)
//  - Mensagem: versículos/avisos do painel (tecla M). Aparece sozinha entre uma etapa e outra.
//  - Suspense: o resultado revela os eleitos um por um (tecla S liga/desliga;
//    Espaço avança, Esc pula a revelação, R de novo repete)
// Os controles aparecem ao mexer o mouse ou tocar na tela.
// ================================================================
const TELAO_INTERVALO_MS = 4000;
const palco = $("#palco");
const endereco = enderecoDoSite();

let dados = null;           // último resultado vindo do servidor
let desenhado = "";         // assinatura do que está na tela (evita piscar)
let mostrarQR = lerPref("telao_qr", "1") === "1";
let modo = "contador";      // contador | resultado | resumo | mensagem
let suspense = lerPref("telao_suspense", "1") === "1";
let revelacaoManual = false;
let revelacao = null;       // revelação em andamento: { d, votos, passos, i, timer }
let msgTimer = null, msgIdx = 0;
let chaveDoModo = "";       // etapa + aberta/encerrada em que o modo atual foi definido

function lerPref(chave, padrao) { try { return localStorage.getItem(chave) ?? padrao; } catch { return padrao; } }
function gravarPref(chave, valor) { try { localStorage.setItem(chave, valor); } catch { /* sem armazenamento */ } }

// o modo escolhido vale enquanto a etapa não muda de situação (aberta/encerrada/próxima etapa)
let anuncioLiberado = "";
const chaveEtapa = (d) => `${d.eleicao?.id || "assembleia"}|${d.fase}|${d.faseAberta ? 1 : 0}`;
function lerModo() {
  try { const m = JSON.parse(sessionStorage.getItem("telao_modo") || "{}"); modo = m.modo || "contador"; chaveDoModo = m.chave || ""; }
  catch { modo = "contador"; }
}
function gravarModo() {
  try { sessionStorage.setItem("telao_modo", JSON.stringify({ modo, chave: chaveDoModo })); } catch { /* ok */ }
}
// aberta: contador · encerrada com votos: resultado · ainda não aberta: contador (que mostra as mensagens)
function modoAutomatico(d) {
  return !d.faseAberta && votosDaEtapa(d) > 0 ? "resultado" : "contador";
}
function mudarModo(novo, { manual = false, repetir = true } = {}) {
  if (dados?.proposta?.aberta) return;
  if ((novo === "resultado" && dados?.faseAberta) || (novo === "tutorial" && dados?.faseAberta)) return;
  // "Mostrar resultado" de novo, já no resultado: repete a revelação com suspense
  if (repetir && novo === "resultado" && modo === "resultado" && dados && !revelacao) marcarRevelado(dados, votosDaEtapa(dados), false);
  pararRevelacao();
  modo = novo;
  if (dados) chaveDoModo = chaveEtapa(dados);
  gravarModo();
  desenhado = "";
  if (manual && dados && votosDaEtapa(dados)) return iniciarRevelacao(dados, votosDaEtapa(dados), true);
  desenhar();
}

// ---------- busca ----------
async function buscar() {
  const { ok, status, dados: d } = await chamar("results");
  if (!ok || d.hidden) {
    if (status === 401 || d.hidden) return semLogin();
    if (!dados) palco.innerHTML = `<div class="t-centro"><h2>Sem conexão</h2><p>${esc(d.error || "Tentando de novo…")}</p></div>`;
    return;
  }
  dados = d;
  // a mesa abriu, encerrou ou passou de etapa: o telão troca de tela sozinho
  if (chaveEtapa(d) !== chaveDoModo) {
    anuncioLiberado = "";
    pararRevelacao();
    modo = modoAutomatico(d);
    chaveDoModo = chaveEtapa(d);
    gravarModo();
    desenhado = "";
  }
  desenhar();
}

function semLogin() {
  pararRevelacao();
  dados = null; desenhado = "";
  palco.innerHTML = `<div class="t-centro">
    <h2>Entre no painel primeiro</h2>
    <p>Para usar o telão, entre no Painel do Administrador <strong>neste computador</strong> e depois abra o telão de novo.</p>
    <a class="btn btn-principal btn-grande" href="admin.html">Abrir o Painel</a></div>`;
}

function votosDaEtapa(d) {
  return (d.fases || []).find((f) => f.n === d.fase)?.ballots ?? d.totalBallots ?? 0;
}

// ---------- desenho ----------
function desenhar() {
  if (!dados) return;
  const d = dados;
  $("#igreja").textContent = d.settings?.church_name || "";
  $("#titulo").textContent = d.settings?.title || "Eleição";
  $("#selo").innerHTML = seloLogo(d.settings?.logo_url, 52);
  $("#etapa-n").textContent = `Etapa ${d.fase} de ${(d.fases || []).length || 5}`;
  $("#etapa-l").textContent = d.faseLabel;
  $$("[data-modo]").forEach((b) => b.classList.toggle("ativo", b.dataset.modo === modo));
  $("#b-qr").classList.toggle("ativo", mostrarQR);
  $("#b-susp").classList.toggle("ativo", suspense);

  $('[data-modo="resultado"]').disabled = d.faseAberta;
  if (d.faseAberta && modo === "resultado") modo = "contador";
  if (d.proposta?.aberta) {
    pararMensagens(); pararRevelacao();
    $("#etapa-n").textContent = "Assembleia Geral"; $("#etapa-l").textContent = "Proposta aberta";
    const assinatura = "proposta:" + d.proposta.id;
    if (desenhado !== assinatura) {
      apresentarResultado("Proposta em votação", "", `<div class="t-col" style="white-space:pre-wrap;overflow-wrap:anywhere;font-size:clamp(22px,4vh,48px)">${esc(d.proposta.texto)}</div>`, "Aprovo · Não aprovo · Abstenção");
      desenhado = assinatura;
    }
    return;
  }
  const votos = votosDaEtapa(d);
  const privado = aguardaAnuncio(d.eleicao?.id || "assembleia");
  if (privado && d.faseAberta && modo === "resumo") modo = "contador";
  if (privado && !d.faseAberta && votos > 0 && anuncioLiberado !== chaveEtapa(d)) {
    pararRevelacao();
    pararMensagens();
    if (desenhado !== "espera-anuncio") palco.innerHTML = '<div class="t-centro"><h2>Aguardando anúncio da mesa</h2></div>';
    desenhado = "espera-anuncio";
    return;
  }
  if (modo !== "resultado") pararRevelacao();

  // entre etapas (etapa ainda não aberta e sem votos) o telão mostra as mensagens sozinho
  const entreEtapas = modo === "contador" && !d.faseAberta && votos === 0;
  $('[data-modo="tutorial"]').disabled = d.faseAberta;
  const tutorial = !d.faseAberta && (modo === "tutorial" || modo === "mensagem" || entreEtapas);
  if (modo === "agenda" || entreEtapas) {
    pararMensagens();
    const fases = d.fases || [];
    const assinatura = JSON.stringify(["agenda", fases.map((f) => [f.n, f.label]), d.fase, d.faseAberta, votos > 0]);
    if (desenhado !== assinatura) {
      desenhado = assinatura;
      desenharAgenda(d, fases, votos);
    }
    return;
  }
  if (tutorial || modo === "mensagem") {
    const assin = ["mensagem", tutorial, mostrarQR, d.fase, d.faseAberta, votos > 0, d.settings?.telao_mensagens || ""].join("|");
    if (assin === desenhado) return;
    desenhado = assin;
    return desenharMensagem(d, votos, tutorial);
  }
  pararMensagens();

  if (modo === "qr") return desenharQrDaProjecao();

  if (modo === "contador") {
    const assin = ["contador", d.fase, d.faseAberta, mostrarQR, d.quorum?.presentes || 0].join("|");
    if (assin === desenhado) return atualizarNumero(votos);
    desenhado = assin;
    return desenharContador(d, votos);
  }
  if (modo === "resultado" && revelacao) return; // revelação em andamento: não interrompe
  const assin = [modo, d.fase, d.faseAberta, JSON.stringify(d.categories)].join("|");
  if (assin === desenhado) return;
  desenhado = assin;
  if (modo === "resultado" && precisaRevelar(d, votos)) return iniciarRevelacao(d, votos);
  if (modo === "resultado" && passosFinais(d, votos).length) return iniciarRevelacao(d, votos, false, true);
  modo === "resultado" ? desenharResultado(d) : desenharResumo(d);
}

function desenharQrDaProjecao() {
  if (desenhado === "qr") return;
  desenhado = "qr";
  palco.innerHTML = `<section class="t-centro" aria-label="QR Code da votação">
    <div class="t-qr"><div class="qr">${svgQR(endereco)}</div>
      <strong>Aponte a câmera do celular</strong><span>${esc(endereco.replace(/^https?:\/\//, ""))}</span></div>
  </section>`;
}

function desenharContador(d, votos) {
  const aberta = d.faseAberta;
  const qr = aberta && mostrarQR;
  palco.innerHTML = `
    <section class="t-contador ${qr ? "" : "sem-qr"}">
      <div>
        <span class="t-estado ${aberta ? "" : "fechada"}"><i></i>${aberta ? "Votação aberta" : "Votação encerrada"}</span>
        <div class="t-numero" id="t-numero" data-valor="${votos}">${votos}</div>
        <div class="t-legenda" id="t-legenda">${votos === 1 ? "voto registrado" : "votos registrados"}</div>
        ${d.quorum?.presentes ? `<div class="t-quorum" id="t-quorum">${quorumHtml(d.quorum)}</div>` : ""}
        <div class="t-sub">${aberta ? "O voto é secreto. Cada membro vota uma vez." : "Obrigado a todos que votaram. O resultado será apresentado em instantes."}</div>
      </div>
      ${qr ? `<div class="t-qr"><div class="qr">${svgQR(endereco)}</div>
        <strong>Aponte a câmera do celular</strong><span>${esc(endereco.replace(/^https?:\/\//, ""))}</span></div>` : ""}
    </section>`;
}

function atualizarNumero(votos) {
  const el = $("#t-numero");
  if (!el) return;
  const quorum = $("#t-quorum");
  if (quorum && dados.quorum) quorum.innerHTML = quorumHtml(dados.quorum);
  const antes = Number(el.dataset.valor);
  if (antes === votos) return;
  el.dataset.valor = votos;
  contarAte(el, antes, votos, 700);
  $("#t-legenda").textContent = votos === 1 ? "voto registrado" : "votos registrados";
  el.classList.remove("pulo"); void el.offsetWidth; el.classList.add("pulo");
}

// "de 48 presentes · 85%" com barra
function quorumHtml({ presentes, votaramMin, votaramMax }) {
  const p = (votaramMin / presentes) * 100;
  const incerto = votaramMin !== votaramMax;
  const quantidade = incerto ? `${votaramMin} a ${votaramMax}` : votaramMin;
  return `<div class="t-qbarra"><b style="width:${p.toFixed(1)}%"></b></div>
    <span><strong>${quantidade} de ${presentes}</strong> presentes votaram${incerto ? "" : ` · ${pct(p)}`}${votaramMin === presentes ? " · todos os presentes votaram" : ""}</span>`;
}

function contarAte(el, de, para, ms, formato = (n) => String(Math.round(n))) {
  const ini = performance.now();
  const passo = (agora) => {
    const t = Math.min(1, (agora - ini) / ms), e = 1 - Math.pow(1 - t, 3);
    el.textContent = formato(de + (para - de) * e);
    if (t < 1) requestAnimationFrame(passo);
  };
  requestAnimationFrame(passo);
}

function pct(n) { return `${Number(n || 0).toFixed(1).replace(".", ",")}%`; }

function apresentarResultado(titulo, detalhe, conteudo, nota = "") {
  palco.innerHTML = `<section class="t-apuracao" aria-labelledby="t-apuracao-titulo">
    <header class="t-apuracao-topo">
      <h2 id="t-apuracao-titulo">${esc(titulo)}</h2>
      ${detalhe ? `<span class="t-apuracao-total">${esc(detalhe)}</span>` : ""}
    </header>
    <div class="t-apuracao-corpo" tabindex="0" role="region" aria-label="Detalhes da apuração">${conteudo}</div>
    ${nota ? `<p class="t-apuracao-nota">${esc(nota)}</p>` : ""}
  </section>`;
}

function desenharResultado(d) {
  const cats = d.categories.filter((c) => c.fase === d.fase);
  const votos = votosDaEtapa(d);
  if (!votos) {
    palco.innerHTML = `<div class="t-centro"><h2>Ainda não há votos</h2><p>Nesta etapa nenhum voto foi registrado até agora.</p></div>`;
    return;
  }
  const modalidade = cats[0]?.modo || "membro";
  const total = `${votos} voto${votos === 1 ? "" : "s"} nesta etapa`;
  const regra = modalidade === "cargo" || modalidade === "membro"
    ? `Eleito quem obtiver mais de ${d.minPercent}% de SIM ${d.brancosContam ? "contando os votos em branco." : "sobre os votos válidos. Votos em branco ficam fora da conta."}`
    : "";
  if (!cats.some((cat) => cat.candidates.length)) {
    return apresentarResultado("Resultado da etapa", total, '<p class="t-resultado-vazio">Sem candidatos nesta etapa.</p>', regra);
  }

  const quadros = cats.map((cat) => {
    const eleitos = cat.candidates.filter((c) => c.status === "eleito").length;
    const detalhes = [`${eleitos} eleito${eleitos === 1 ? "" : "s"}`];
    if (cat.blanks) detalhes.push(`${cat.blanks} em branco`);
    return `<article class="t-col">
      <h3>${esc(cat.label || cat.singular)} <small>${detalhes.join(" · ")}</small></h3>
      ${cat.candidates.map((c, i) => linhaCandidato(c, Math.min(i * .045, .25), cat.tipo === "escolha" ? "escolha" : "sim")).join("")
        || '<p class="t-resultado-vazio">Sem candidatos.</p>'}
    </article>`;
  });
  const especiais = modalidade !== "cargo" && modalidade !== "membro" ? cats[0] : null;
  const destaques = especiais ? especiais.candidates.filter((c) => c.status === "eleito").map((c) => `<article class="t-cargo">
    <div class="c">${esc(c.cargo || especiais.singular)}</div>
    <div class="n">${esc(c.name)}</div>
    <div class="v">${c.yes} voto${c.yes === 1 ? "" : "s"}${especiais.tipo === "escolha" ? "" : " SIM"} · ${pct(c.percent)}</div>
  </article>`) : [];
  if (especiais?.candidates.some((c) => c.status === "empate")) {
    destaques.push(`<article class="t-cargo"><div class="c">${esc(especiais.label)}</div>
      <div class="n">Empate</div><div class="v">A votação desta etapa será refeita.</div></article>`);
  }
  apresentarResultado("Resultado da etapa", total,
    `${destaques.length ? `<div class="t-vencedores">${destaques.join("")}</div>` : ""}
    <div class="t-res${quadros.length === 1 ? " unica" : ""}">${quadros.join("")}</div>`, regra);
}

function linhaCandidato(c, atraso, tipo) {
  const eleito = c.status === "eleito";
  const selo = c.status === "empate" ? '<span class="t-selo empate">Empate</span>'
    : eleito ? `<span class="t-selo sim">${esc(c.cargo || "Eleito")}</span>`
    : c.status ? '<span class="t-selo nao">Não eleito</span>' : "";
  const det = tipo === "escolha"
    ? `<span>${c.yes} voto${c.yes === 1 ? "" : "s"}</span>`
    : `<span>SIM ${c.yes}</span><span>NÃO ${c.no}</span>${c.blank ? `<span>BRANCO ${c.blank}</span>` : ""}`;
  return `<div class="t-linha ${eleito ? "eleito" : ""}" style="animation-delay:${atraso}s">
    <div class="nome">${esc(c.name)}${selo}</div><div class="pct">${pct(c.percent)}</div>
    <div class="t-barra"><b style="--percentual:${Math.max(0, Math.min(100, Number(c.percent) || 0)).toFixed(1)}%"></b></div>
    <div class="det">${det}</div></div>`;
}

// todos os cargos definidos até agora (as etapas futuras aparecem como "a definir")
function desenharResumo(d) {
  const blocos = [];
  d.categories.forEach((cat) => {
    const eleitos = cat.candidates.filter((c) => c.status === "eleito");
    if (cat.modo === "membro") {
      blocos.push([cat.label, eleitos.length ? eleitos.map((c) => esc(c.name)).join("<br>") : "Nenhum eleito"]);
    } else if (cat.modo === "cargo" && !eleitos.length && cat.candidates.some((c) => c.status === "nao_eleito")) {
      blocos.push([cat.singular, "Não eleito"]);
    } else if (eleitos.length) {
      // quem só "continua Pastor" já aparece no bloco de Pastores
      eleitos.filter((c) => !cat.demais || c.cargo !== cat.demais)
        .forEach((c) => blocos.push([c.cargo || cat.singular, esc(c.name)]));
    } else {
      const andamento = cat.fase === d.fase && d.faseAberta;
      blocos.push([cat.label, cat.candidates.some((c) => c.status === "empate") ? "Empate" : andamento ? "Votação em andamento" : "A definir"]);
    }
  });
  // etapas que ainda faltam (vem do servidor: serve para a Assembleia e para a EBD)
  const catalogo = d.catalogo || { categorias: [] };
  for (let f = d.fase + 1; f <= (d.fases || []).length; f++)
    catalogo.categorias.filter((c) => c.fase === f).forEach((c) => blocos.push([c.modo === "cargo" ? c.singular : c.label, '<span style="opacity:.55">A definir</span>']));
  apresentarResultado("Todos os eleitos", "", `<div class="t-resumo">
    ${blocos.map(([cargo, nome], i) => `<div class="bloco" style="animation-delay:${(i * 0.12).toFixed(2)}s">
      <div class="c">${esc(cargo)}</div><div class="n">${nome}</div></div>`).join("")}
  </div>`);
}

// ---------- mensagens entre etapas ----------
// No painel: uma mensagem por bloco (separe com linha em branco). Última linha começando com "—" = referência.
function listaMensagens(d) {
  const txt = String(d.settings?.telao_mensagens || "").replace(/\r/g, "").trim();
  const lista = txt ? txt.split(/\n\s*\n/).map((bloco) => {
    const linhas = bloco.split("\n").map((l) => l.trim()).filter(Boolean);
    let ref = "";
    if (linhas.length > 1 && /^[—–-]/.test(linhas[linhas.length - 1])) ref = linhas.pop().replace(/^[—–-]+\s*/, "");
    return { texto: linhas.join("\n"), ref };
  }).filter((m) => m.texto) : [];
  if (lista.length) return lista;
  const inicio = d.fase === 1 && !d.faseAberta && !votosDaEtapa(d);
  return [{ texto: inicio ? "Sejam bem-vindos à assembleia!" : "Aguarde um instante: a mesa está preparando a próxima etapa.", ref: "" }];
}

function htmlMensagem(m) {
  const longo = m.texto.length > 200 ? " longo" : "";
  const texto = esc(m.texto).replace(/\n/g, "<br>");
  return m.ref
    ? `<span class="t-msg-aspas" aria-hidden="true">“</span>
       <div class="t-msg-texto${longo}">${texto}</div><div class="t-msg-ref">${esc(m.ref)}</div>`
    : `<div class="t-msg-texto aviso${longo}">${texto}</div>`;
}

function desenharAgenda(d, fases, votos) {
  const proxima = Number(d.fase) + (!d.faseAberta && votos > 0 ? 1 : 0);
  const linhas = fases.map((f) => {
    const n = Number(f.n);
    let situacao = "Aguardando";
    if (n < Number(d.fase) || (n === Number(d.fase) && !d.faseAberta && votos > 0)) situacao = "Concluída";
    else if (n === Number(d.fase) && d.faseAberta) situacao = "Em votação";
    else if (n === proxima || (d.faseAberta && n === Number(d.fase) + 1)) situacao = "A seguir";
    return `<li><span class="agenda-num">${n}</span><strong>${esc(f.label)}</strong>
      <span class="agenda-status ${situacao === "Em votação" || situacao === "A seguir" ? "destaque" : ""}">${situacao}</span></li>`;
  }).join("");
  palco.innerHTML = `<section class="t-agenda"><h2>Agenda da assembleia</h2><ol>${linhas}</ol></section>`;
}

function desenharMensagem(d, votos, tutorial) {
  pararMensagens();
  const lista = tutorial ? [
    { texto: "1. Abra a câmera do celular e aponte para o QR Code.", ref: "" },
    { texto: "2. Abra o link, informe seu nome completo e o código recebido da mesa e toque em Continuar. Repita em cada etapa.", ref: "", tela: "codigo" },
    { texto: "3. Marque sua opção em cada tela e avance.", ref: "", tela: "cedula" },
    { texto: "4. Revise suas escolhas e toque em Confirmar Voto.", ref: "", tela: "revisao" },
    { texto: "5. Aguarde a confirmação de que seu voto foi registrado.", ref: "", tela: "comprovante" },
  ] : listaMensagens(d);
  const slide = (m) => !tutorial ? htmlMensagem(m) : `<div class="t-guia">
    <div>${htmlMensagem(m)}</div>
    ${m.tela ? `<iframe title="Exemplo da tela de votação" src="img/tutorial/${m.tela}.html" sandbox></iframe>`
      : mostrarQR ? `<div class="t-qr"><div class="qr">${svgQR(endereco)}</div></div>` : ""}
  </div>`;
  msgIdx = tutorial ? 0 : msgIdx % lista.length;
  const rodape = d.faseAberta
    ? `<span class="t-estado"><i></i>Votação aberta</span><span>Vote pelo celular</span>`
    : votos > 0 ? "Em instantes: o resultado desta etapa"
    : `A seguir: <strong>Etapa ${d.fase} · ${esc(d.faseLabel)}</strong>`;
  palco.innerHTML = `<section class="t-msg">
      <div class="t-msg-caixa" id="t-msg">${slide(lista[msgIdx])}</div>
      ${lista.length > 1 ? `<div class="t-msg-pontos" id="t-msg-pontos">${lista.map((_, i) => `<i class="${i === msgIdx ? "on" : ""}"></i>`).join("")}</div>` : ""}
      <div class="t-msg-rodape">${tutorial ? "Aguarde a mesa abrir a votação. Para votar em papel, procure a mesa." : rodape}</div>
    </section>`;
  if (lista.length < 2) return;
  msgTimer = setInterval(() => {
    const caixa = $("#t-msg");
    if (!caixa) return pararMensagens();
    caixa.classList.add("saindo");
    setTimeout(() => {
      msgIdx = (msgIdx + 1) % lista.length;
      caixa.innerHTML = slide(lista[msgIdx]);
      caixa.classList.remove("saindo");
      $$("#t-msg-pontos i").forEach((p, i) => p.classList.toggle("on", i === msgIdx));
    }, 650);
  }, 15000);
}

function pararMensagens() { clearInterval(msgTimer); msgTimer = null; }

// ---------- revelação com suspense ----------
const chaveRev = (d, votos) => `telao_rev_${d.fase}_${votos}`;
function jaRevelado(d, votos) { try { return sessionStorage.getItem(chaveRev(d, votos)) === "1"; } catch { return false; } }
function marcarRevelado(d, votos, sim = true) {
  try { sim ? sessionStorage.setItem(chaveRev(d, votos), "1") : sessionStorage.removeItem(chaveRev(d, votos)); } catch { /* ok */ }
}
// só com a etapa encerrada (resultado final), com votos, e uma vez por etapa
function precisaRevelar(d, votos) { return suspense && !d.faseAberta && votos > 0 && !jaRevelado(d, votos); }

function montarPassos(d) {
  const cats = d.categories.filter((c) => c.fase === d.fase);
  const passos = [{ t: "intro", ms: 3400 }];
  const modo = (cats[0] && cats[0].modo) || "membro";
  if (modo === "cargo") {
    // diretoria: cargo por cargo, na ordem da cédula
    cats.forEach((cat) => {
      const c = cat.candidates.find((x) => x.status === "eleito");
      if (c) { passos.push({ t: "suspense", cat, c, ms: 2800 }); passos.push({ t: "nome", cat, c, ms: 4200 }); }
      else if (cat.candidates.length) passos.push({ t: "nenhum", cat, ms: 3600 });
    });
  } else if (modo === "membro") {
    cats.forEach((cat) => {
      const el = cat.candidates.filter((c) => c.status === "eleito");
      passos.push({ t: "grupo", cat, el, k: 0, ms: 2400 });
      el.forEach((_, k) => passos.push({ t: "grupo", cat, el, k: k + 1, ms: k === el.length - 1 ? 3200 : 1500 }));
    });
  } else {
    const cat = cats[0];
    if (!cat) return passos;
    const ganhos = cat.candidates.filter((c) => c.status === "eleito");
    ganhos.forEach((c) => { passos.push({ t: "suspense", cat, c, ms: 2800 }); passos.push({ t: "nome", cat, c, ms: 4200 }); });
    if (cat.candidates.some((c) => c.status === "empate")) passos.push({ t: "empate", cat, ms: 4200 });
    else if (!ganhos.length) passos.push({ t: "nenhum", cat, ms: 3600 });
  }
  return passos;
}

function passosFinais(d, votos) {
  if (d.faseAberta || !votos || !d.fases?.length || d.fase !== d.fases[d.fases.length - 1].n) return [];
  const eleitos = d.categories.flatMap((cat) => cat.candidates.filter((c) => c.status === "eleito")
    .map((c) => ({ nome: c.name, cargo: c.cargo || cat.label })));
  const passos = [{ t: "apuracao-final", ms: 12000 }];
  for (let i = 0; i < eleitos.length; i += 4) {
    passos.push({ t: "eleitos-finais", nomes: eleitos.slice(i, i + 4), pagina: i / 4 + 1, total: Math.ceil(eleitos.length / 4), ms: 10000 });
  }
  passos.push({ t: "agradecimento" });
  return passos;
}

function iniciarRevelacao(d, votos, manual = false, somenteFinal = false) {
  pararRevelacao();
  revelacaoManual = manual;
  revelacao = { d, votos, passos: [...(somenteFinal ? [] : montarPassos(d)), ...passosFinais(d, votos)], i: -1, timer: null };
  proximoPasso();
}

function proximoPasso() {
  const r = revelacao;
  if (!r) return;
  clearTimeout(r.timer);
  r.i++;
  if (r.i >= r.passos.length) return terminarRevelacao();
  const p = r.passos[r.i];
  if (p.t === "agradecimento") {
    marcarRevelado(r.d, r.votos);
    pararRevelacao();
    desenhado = [modo, r.d.fase, r.d.faseAberta, JSON.stringify(r.d.categories)].join("|");
    palco.innerHTML = '<section class="t-rev"><div class="t-rev-sub">Igreja Cristã Presbiteriana Missionária</div><h2 class="t-rev-titulo">Muito obrigado!</h2><p>A ICPM agradece a cada irmão e irmã pela participação na assembleia. Que Deus abençoe a todos!</p></section>';
    return;
  }
  if (p.t === "apuracao-final") desenharResultado(r.d);
  else if (p.t === "eleitos-finais") apresentarResultado("Eleitos de todas as etapas", p.total > 1 ? `${p.pagina} / ${p.total}` : "",
    `<div class="t-resumo">${p.nomes.map((c) => `<article class="bloco"><div class="c">${esc(c.cargo)}</div><div class="n">${esc(c.nome)}</div></article>`).join("")}</div>`);
  else desenharPasso(r.d, r.votos, p);
  if (!revelacaoManual) r.timer = setTimeout(proximoPasso, p.ms);
}

function terminarRevelacao() {
  if (!revelacao) return;
  const { d, votos } = revelacao;
  pararRevelacao();
  marcarRevelado(d, votos);
  desenharResultado(dados || d);
}

function pararRevelacao() {
  if (revelacao) clearTimeout(revelacao.timer);
  revelacao = null;
  revelacaoManual = false;
}

const DICA_REV = '<div class="t-rev-dica">Espaço ou clique: avançar · Esc: pular</div>';
const PONTOS = '<div class="t-rev-pontos" aria-hidden="true"><i></i><i></i><i></i></div>';

function desenharPasso(d, votos, p) {
  if (p.t === "intro") {
    palco.innerHTML = `<section class="t-rev">
      <div class="t-rev-sub">Resultado · Etapa ${d.fase}</div>
      <h2 class="t-rev-titulo">${esc(d.faseLabel)}</h2>
      <p>${votos} ${votos === 1 ? "voto apurado" : "votos apurados"}</p>${PONTOS}</section>${DICA_REV}`;
    return;
  }
  if (p.t === "grupo") {
    const grade = $("#t-rev-grade");
    if (p.k > 0 && grade && grade.dataset.cat === p.cat.key) {
      const c = p.el[p.k - 1];
      grade.insertAdjacentHTML("beforeend", `<div class="t-rev-nome novo">${esc(c.name)}</div>`);
      $("#t-rev-conta").textContent = `${p.k} de ${p.el.length}`;
      return confete(60);
    }
    palco.innerHTML = `<section class="t-rev grupo">
      <div class="t-rev-sub">Eleitos</div>
      <h2 class="t-rev-titulo">${esc(p.cat.label)}</h2>
      ${p.el.length ? `<p id="t-rev-conta">${p.el.length} ${p.el.length === 1 ? "eleito" : "eleitos"}</p>` : "<p>Nenhum eleito nesta etapa</p>"}
      <div class="t-rev-grade ${p.el.length > 8 ? "muitos" : ""}" id="t-rev-grade" data-cat="${esc(p.cat.key)}"></div>
    </section>${DICA_REV}`;
    return;
  }
  const cargo = p.c ? (p.c.cargo || p.cat.singular) : p.cat.label;
  if (p.t === "suspense") {
    palco.innerHTML = `<section class="t-rev">
      <div class="t-rev-cargo">${esc(cargo)}</div>
      <div class="t-rev-card misterio"><span>?</span></div>${PONTOS}</section>${DICA_REV}`;
    return;
  }
  if (p.t === "nome") {
    const escolha = p.cat.tipo === "escolha";
    palco.innerHTML = `<section class="t-rev">
      <div class="t-rev-cargo">${esc(cargo)}</div>
      <div class="t-rev-card revelado"><div class="n">${esc(p.c.name)}</div>
        <div class="v">${p.c.yes} voto${p.c.yes === 1 ? "" : "s"}${escolha ? "" : " SIM"} · ${pct(p.c.percent)}</div></div>
    </section>${DICA_REV}`;
    return confete(180);
  }
  palco.innerHTML = `<section class="t-rev">
    <div class="t-rev-cargo">${esc(p.cat.label)}</div>
    <div class="t-rev-card revelado"><div class="n">${p.t === "empate" ? "Empate" : "Ninguém eleito"}</div>
      <div class="v">${p.t === "empate" ? "A votação desta etapa será refeita." : "Nenhum candidato alcançou o necessário."}</div></div>
  </section>${DICA_REV}`;
}

// chuva de confete (leve, sem biblioteca)
function confete(qtd) {
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  const cv = document.createElement("canvas");
  cv.className = "t-confete";
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = innerWidth * dpr; cv.height = innerHeight * dpr;
  document.body.appendChild(cv);
  const g = cv.getContext("2d");
  g.scale(dpr, dpr);
  const cores = ["#e8792a", "#f5b67e", "#a3e635", "#6f901b", "#ffffff", "#fcd34d"];
  const W = innerWidth, H = innerHeight;
  const ps = Array.from({ length: qtd }, () => ({
    x: W / 2 + (Math.random() - 0.5) * W * 0.3, y: H * 0.35,
    vx: (Math.random() - 0.5) * W * 0.018, vy: -(Math.random() * H * 0.022 + H * 0.008),
    r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.3,
    w: 6 + Math.random() * 8, h: 4 + Math.random() * 6, c: cores[(Math.random() * cores.length) | 0],
  }));
  const ini = performance.now();
  const passo = (agora) => {
    const t = agora - ini;
    g.clearRect(0, 0, W, H);
    ps.forEach((p) => {
      p.vy += H * 0.0006; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.r += p.vr;
      g.save(); g.translate(p.x, p.y); g.rotate(p.r);
      g.globalAlpha = Math.max(0, 1 - t / 2800);
      g.fillStyle = p.c; g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); g.restore();
    });
    if (t < 2800) requestAnimationFrame(passo); else cv.remove();
  };
  requestAnimationFrame(passo);
}

// ---------- controles ----------
let timerControles = null;
function mostrarControles(duracao = 3500) {
  $("#controles").classList.remove("escondido");
  document.body.classList.remove("sem-cursor");
  clearTimeout(timerControles);
  timerControles = setTimeout(() => {
    if ($("#controles").matches(":hover")) return mostrarControles();
    $("#controles").classList.add("escondido");
    document.body.classList.add("sem-cursor");
  }, duracao);
}
["mousemove", "touchstart", "click"].forEach((ev) => document.addEventListener(ev, () => mostrarControles(), { passive: true }));

$$("[data-modo]").forEach((b) => b.addEventListener("click", () => mudarModo(b.dataset.modo)));
$("#b-qr").addEventListener("click", alternarQR);
$("#b-susp").addEventListener("click", alternarSuspense);
palco.addEventListener("click", () => { if (revelacao) proximoPasso(); });
$("#b-cheia").addEventListener("click", telaCheia);

function alternarQR() {
  mostrarQR = !mostrarQR;
  gravarPref("telao_qr", mostrarQR ? "1" : "0");
  desenhado = "";
  desenhar();
}
function alternarSuspense() {
  suspense = !suspense;
  gravarPref("telao_suspense", suspense ? "1" : "0");
  if (!suspense && revelacao) terminarRevelacao();
  desenhar();
}
async function telaCheia() {
  const aviso = $("#t-cheia-aviso");
  aviso.hidden = true;
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    aviso.textContent = "Use F11 no navegador para alternar a tela cheia.";
    aviso.hidden = false;
    mostrarControles(8000);
  }
}

document.addEventListener("fullscreenchange", () => {
  const cheia = Boolean(document.fullscreenElement);
  $("#b-cheia").setAttribute("aria-pressed", String(cheia));
  $("#b-cheia-texto").textContent = cheia ? "Sair da tela cheia" : "Tela cheia";
  if (cheia) {
    clearTimeout(timerControles);
    $("#controles").classList.add("escondido");
    document.body.classList.add("sem-cursor");
  } else {
    mostrarControles(8000);
  }
});

document.addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (revelacao && (k === " " || k === "arrowright" || k === "enter")) { e.preventDefault(); return proximoPasso(); }
  if (revelacao && k === "escape") return terminarRevelacao();
  if (k === "c") mudarModo("contador");
  else if (k === "m") mudarModo("mensagem");
  else if (k === "s") alternarSuspense();
  else if (k === "r") mudarModo("resultado");
  else if (k === "t") mudarModo("resumo");
  else if (k === "q") alternarQR();
  else if (k === "f") { e.preventDefault(); return telaCheia(); }
  else return;
  mostrarControles();
});

function executarComandoTelao(acao) {
  if (dados?.proposta?.aberta) return "A proposta está em votação.";
  if (!dados) return "O telão ainda está aguardando os dados da votação.";
  if (["contador", "resumo", "mensagem", "agenda", "tutorial"].includes(acao)) {
    mudarModo(acao);
    return "Apresentação atualizada no telão.";
  }
  if (acao === "suspense") {
    alternarSuspense();
    return suspense ? "Suspense ativado." : "Suspense desativado.";
  }
  if (acao === "qr") {
    mudarModo("qr");
    return "QR Code exibido no telão.";
  }
  if (acao === "resultado") {
    if (dados.faseAberta) return "Encerre a etapa antes de revelar o resultado.";
    const votos = votosDaEtapa(dados);
    if (votos) anuncioLiberado = chaveEtapa(dados);
    mudarModo("resultado", { manual: true });
    if (!votos) return "Nenhum voto registrado nesta etapa.";
    return "Revelação iniciada. Use Avançar revelação para trocar de tela.";
  }
  if (acao === "avancar") {
    if (!revelacao) return "Nenhuma revelação em andamento.";
    proximoPasso();
    return revelacao ? "Revelação avançada." : "Apuração completa exibida.";
  }
  if (acao === "automatico") {
    mudarModo(modoAutomatico(dados), { repetir: false });
    return "Telão no modo automático.";
  }
}

window.addEventListener("storage", (evento) => {
  if (dados && evento.key === chaveAnuncio(dados.eleicao?.id || "assembleia")) {
    anuncioLiberado = "";
    desenhado = "";
    desenhar();
  }
});
const canalProjecao = abrirCanalTelao();
if (canalProjecao) canalProjecao.onmessage = ({ data }) => {
  if (data?.tipo !== "comando" || typeof data.id !== "string") return;
  const texto = executarComandoTelao(data.acao);
  if (texto) canalProjecao.postMessage({ tipo: "resposta", id: data.id, texto });
};

// ---------- início ----------
lerModo();
const projecao = new URLSearchParams(location.search).has("projecao");
mostrarControles(projecao ? 8000 : 3500);
if (projecao) document.documentElement.requestFullscreen?.().catch(() => {
  // Quando a abertura não tem permissão, o botão e a tecla F ativam a tela cheia.
});
buscar();
setInterval(buscar, TELAO_INTERVALO_MS);
// impede o computador de apagar a tela durante a projeção (se o navegador permitir)
(async () => { try { await navigator.wakeLock?.request("screen"); } catch { /* ok */ } })();
document.addEventListener("visibilitychange", async () => {
  if (document.visibilityState === "visible") { try { await navigator.wakeLock?.request("screen"); } catch { /* ok */ } }
});
