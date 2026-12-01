// Orientações locais. O eleitor continua usando os controles da própria cédula.
(() => {
  const guia = document.getElementById("ajuda-voto");
  const tela = document.getElementById("app");
  const titulo = document.getElementById("ajuda-titulo");
  const texto = document.getElementById("ajuda-texto");
  const ir = document.getElementById("ajuda-ir");
  let alvo;
  let campo = "nome";

  function orientar(t, mensagem, elemento, acao) {
    titulo.textContent = t;
    texto.textContent = mensagem;
    alvo = elemento;
    alvo?.classList.add("alvo-ajuda");
    ir.hidden = !alvo;
    ir.textContent = acao || "";
  }

  function atualizar() {
    alvo?.classList.remove("alvo-ajuda");
    alvo = null;
    if (!guia.open) return;
    const form = tela.querySelector("#form-id");
    const erro = tela.querySelector('[role="alert"]')?.textContent.trim();
    if (form) {
      const nome = form.querySelector("#nome");
      const codigo = form.querySelector("#doc");
      if (nome.disabled) return orientar("Conferindo seus dados", "Aguarde a resposta do sistema.");
      if (!nome.value.trim() || campo === "nome") {
        return orientar("1. Nome completo", (erro ? erro + " " : "") + "Digite o nome cadastrado pela igreja. Depois toque no campo Código.", nome, "Ir para o nome");
      }
      if (!codigo.value.trim()) return orientar("2. Código do cartão", (erro ? erro + " " : "") + "Digite o código inteiro, incluindo os zeros do início. Por exemplo, se o cartão mostra 002, digite 002.", codigo, "Ir para o código");
      return orientar("3. Confira seus dados", (erro ? erro + " " : "") + "Confira o nome e o código. Toque em Continuar para abrir a cédula.", form.querySelector("button.btn-verde"), "Localizar Continuar");
    }
    const avancar = tela.querySelector("#avancar");
    if (avancar) {
      const cat = estado.info.categories[estado.etapa - 1];
      const lista = candidatosDa(cat.key);
      if (!lista.length) return orientar(cat.label, "Esta cédula está sem candidatos. Procure a mesa.");
      if (!avancar.disabled) return orientar(cat.label, "Confira as opções marcadas e toque em " + avancar.textContent.trim() + ".", avancar, "Localizar " + avancar.textContent.trim());
      const escolha = escolhaUnica(cat, lista);
      const opcao = escolha ? tela.querySelector(".botao-escolha") : [...tela.querySelectorAll(".botao-voto.sim")].find((b) => estado.respostas[b.dataset.id] === undefined);
      return orientar(cat.label, escolha
        ? "Toque no nome que deseja escolher" + (usaRegraPorCargo(cat) ? ", em NÃO para todos" : "") + " ou na opção em branco."
        : "Leia cada nome e marque SIM para aprovar, NÃO para rejeitar ou BRANCO para votar em branco.", opcao, "Localizar opções");
    }
    const confirmar = tela.querySelector("#confirmar");
    if (confirmar) {
      if (estado.enviando) return orientar("Registrando o voto", "Mantenha esta página aberta e aguarde o comprovante.");
      return orientar("Revise suas escolhas", (estado.erro ? estado.erro + " " : "") + "Leia o resumo. Para mudar uma resposta, toque em Alterar. Se estiver tudo certo, toque em " + confirmar.textContent.trim() + ".", confirmar.disabled ? null : confirmar, "Localizar confirmação");
    }
    if (tela.querySelector(".comprovante")) return orientar("Voto registrado", tela.querySelector("#vigia") ? "Seu voto foi recebido. Deixe esta página aberta. Quando aparecer Votar agora, toque para entrar na próxima etapa." : "Seu voto foi recebido. Confira o comprovante na tela.");
    orientar(tela.querySelector("h2")?.textContent || "Aguarde", tela.querySelector("#vigia") ? "Deixe a página aberta. Quando a mesa liberar a etapa, toque em Votar agora." : "Acompanhe a mensagem da votação na tela.");
  }
  guia.addEventListener("toggle", atualizar);
  tela.addEventListener("focusin", (e) => {
    if (["nome", "doc"].includes(e.target.id)) { campo = e.target.id; atualizar(); }
  });
  tela.addEventListener("input", (e) => {
    if (!guia.open || !["nome", "doc"].includes(e.target.id)) return;
    campo = e.target.id === "nome" && e.target.value.trim() ? "doc" : e.target.id;
    atualizar();
  });
  ir.addEventListener("click", () => {
    if (!alvo) return;
    alvo.focus();
    alvo?.scrollIntoView({block: "center"});
  });
  new MutationObserver(atualizar).observe(tela, {childList:true});
})();