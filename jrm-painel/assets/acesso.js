// Login por usuário e senha, igual em todas as telas.
// A sessão fica salva neste aparelho por 30 dias (ou até clicar em Sair).
(function () {
  const CH = "allv_sessao";
  const qs = new URLSearchParams(location.search);
  const DEMO = qs.has("demo");
  try { localStorage.removeItem("allv_acesso"); } catch (e) {} // código antigo
  if (qs.has("k")) { // links antigos com ?k=código não entram mais sozinhos
    qs.delete("k");
    history.replaceState(null, "", location.pathname + (qs.toString() ? "?" + qs : "") + location.hash);
  }
  let sessao = "";
  try { sessao = localStorage.getItem(CH) || ""; } catch (e) {}
  const guardar = s => { sessao = s || ""; try { s ? localStorage.setItem(CH, s) : localStorage.removeItem(CH); } catch (e) {} };

  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  async function postar(corpo) {
    const r = await fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json", "x-sessao": sessao }, body: JSON.stringify(corpo) });
    let j = {}; try { j = await r.json(); } catch (e) {}
    if (!r.ok) throw new Error(j.erro || "Não foi possível entrar agora. Tente de novo.");
    return j;
  }

  function telaLogin(msg) {
    const app = document.getElementById("app");
    let ultimo = ""; try { ultimo = localStorage.getItem("allv_usuario") || ""; } catch (e) {}
    app.innerHTML = '<form class="login" id="formLogin"><h2>Entrar</h2>' +
      '<p class="sub">Use o seu usuário e a sua senha.</p>' +
      '<input id="inUsuario" name="username" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="Usuário" required value="' + esc(ultimo) + '">' +
      '<input id="inSenha" name="password" type="password" autocomplete="current-password" placeholder="Senha" required style="margin-top:10px">' +
      '<p class="msg" id="msgLogin"' + (msg ? "" : " hidden") + ">" + esc(msg) + "</p>" +
      '<button type="submit">Entrar</button>' +
      '<p class="sub" style="margin:14px 0 0;font-size:13px">Esqueceu a senha? Peça ao administrador para criar uma nova.</p></form>';
    document.getElementById(ultimo ? "inSenha" : "inUsuario").focus();
    document.getElementById("formLogin").onsubmit = async ev => {
      ev.preventDefault();
      const b = ev.target.querySelector("button"), m = document.getElementById("msgLogin");
      const usuario = document.getElementById("inUsuario").value.trim();
      b.disabled = true; b.textContent = "Entrando…"; m.hidden = true;
      try {
        const j = await postar({ usuario, senha: document.getElementById("inSenha").value });
        guardar(j.sessao);
        try { localStorage.setItem("allv_usuario", usuario); } catch (e) {}
        location.reload();
      } catch (e) {
        m.textContent = e.message; m.hidden = false;
        b.disabled = false; b.textContent = "Entrar";
        document.getElementById("inSenha").select();
      }
    };
  }

  function telaSenha() {
    const app = document.getElementById("app");
    app.innerHTML = '<form class="login" id="formSenha"><h2>Trocar senha</h2>' +
      '<p class="sub">Escolha uma senha com pelo menos 6 caracteres.</p>' +
      '<input id="sAtual" type="password" autocomplete="current-password" placeholder="Senha atual" required>' +
      '<input id="sNova" type="password" autocomplete="new-password" placeholder="Nova senha" minlength="6" required style="margin-top:10px">' +
      '<input id="sNova2" type="password" autocomplete="new-password" placeholder="Repita a nova senha" minlength="6" required style="margin-top:10px">' +
      '<p class="msg" id="msgSenha" hidden></p>' +
      '<button type="submit">Salvar nova senha</button>' +
      '<button type="button" id="sVoltar" style="background:none;border:1px solid #2E3347;color:#9CA3BF">Voltar</button></form>';
    document.getElementById("sAtual").focus();
    document.getElementById("sVoltar").onclick = () => location.reload();
    document.getElementById("formSenha").onsubmit = async ev => {
      ev.preventDefault();
      const m = document.getElementById("msgSenha"), b = ev.target.querySelector("button[type=submit]");
      const nova = document.getElementById("sNova").value;
      if (nova !== document.getElementById("sNova2").value) { m.textContent = "As duas senhas novas não são iguais."; m.hidden = false; return; }
      b.disabled = true; m.hidden = true;
      try {
        const j = await postar({ acao: "senha", atual: document.getElementById("sAtual").value, nova });
        guardar(j.sessao);
        app.innerHTML = '<div class="login"><h2>Senha trocada</h2><p class="sub">Use a nova senha nos outros aparelhos.</p><button type="button" id="sOk">Continuar</button></div>';
        document.getElementById("sOk").onclick = () => location.reload();
      } catch (e) { m.textContent = e.message; m.hidden = false; b.disabled = false; }
    };
  }

  function sair() { guardar(""); location.href = location.pathname; }

  // fetch com a sessão no cabeçalho; 401 volta para a tela de login
  async function api(url, opt) {
    opt = opt || {};
    opt.headers = Object.assign({}, opt.headers, { "x-sessao": sessao });
    const r = await fetch(url, opt);
    let j = {};
    try { j = await r.json(); } catch (e) {}
    if (r.status === 401) {
      const tinha = !!sessao;
      guardar("");
      telaLogin(tinha ? "Sua sessão terminou. Entre de novo." : "");
      const err = new Error("login"); err.login = true; throw err;
    }
    if (!r.ok) throw new Error(j.erro || "Erro ao carregar");
    return j;
  }

  function mostrarUsuario(u) {
    const nav = document.querySelector("nav.abas");
    if (!nav || !u || document.getElementById("quem")) return;
    const s = document.createElement("span");
    s.id = "quem"; s.className = "quem";
    s.innerHTML = esc(u.nome) + (u.papel === "ver" ? " · só visualiza" : "") +
      (u.mestre || DEMO ? "" : ' <button type="button" id="btnSenha">Trocar senha</button>') +
      ' <button type="button" id="btnSair">Sair</button>';
    if ((u.papel === "admin" || u.admin) && !/^\/config/.test(location.pathname)) {
      const a = document.createElement("a");
      a.href = "/config" + (DEMO ? "?demo=1" : ""); a.textContent = "Configurações";
      nav.appendChild(a);
    }
    nav.appendChild(s);
    document.getElementById("btnSair").onclick = sair;
    const bs = document.getElementById("btnSenha");
    if (bs) bs.onclick = telaSenha;
  }

  // links entre as telas mantêm o modo de exemplo
  document.addEventListener("DOMContentLoaded", () => {
    // aba Orçamentos em todas as telas
    const nav = document.querySelector("nav.abas");
    if (nav && !nav.querySelector("a[href^='/orcamentos']") && !/^\/orcamentos/.test(location.pathname)) {
      const a = document.createElement("a"); a.href = "/orcamentos"; a.textContent = "Orçamentos";
      const funil = nav.querySelector("a[href^='/leads']") || nav.querySelector("a.on");
      if (funil && funil.nextSibling) nav.insertBefore(a, funil.nextSibling); else nav.appendChild(a);
    }
    if (DEMO) document.querySelectorAll("nav.abas a[href^='/']").forEach(a => a.href = a.getAttribute("href") + "?demo=1");
  });

  const temSessao = () => !!sessao;
  window.Acesso = { DEMO, temSessao, temCodigo: temSessao, telaLogin, telaSenha, api, mostrarUsuario, sair };
})();
