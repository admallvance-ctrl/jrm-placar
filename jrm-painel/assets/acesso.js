// Login simples por código de acesso, igual nas duas telas.
// O código fica salvo neste aparelho; um link com ?k=código também entra e salva.
(function () {
  const CH = "allv_acesso";
  const qs = new URLSearchParams(location.search);
  const DEMO = qs.has("demo");
  if (qs.has("k")) {
    try { localStorage.setItem(CH, qs.get("k").trim()); } catch (e) {}
    qs.delete("k");
    history.replaceState(null, "", location.pathname + (qs.toString() ? "?" + qs : "") + location.hash);
  }
  let codigo = "";
  try { codigo = localStorage.getItem(CH) || ""; } catch (e) {}

  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function telaLogin(msg) {
    const app = document.getElementById("app");
    app.innerHTML = '<form class="login" id="formLogin"><h2>Entrar</h2>' +
      '<p class="sub">Digite o seu código de acesso. Ele fica salvo neste aparelho.</p>' +
      '<input id="inCodigo" type="password" autocomplete="current-password" placeholder="Seu código" required>' +
      (msg ? '<p class="msg">' + esc(msg) + "</p>" : "") +
      '<button type="submit">Entrar</button></form>';
    document.getElementById("inCodigo").focus();
    document.getElementById("formLogin").onsubmit = ev => {
      ev.preventDefault();
      try { localStorage.setItem(CH, document.getElementById("inCodigo").value.trim()); } catch (e) {}
      location.reload();
    };
  }

  function sair() { try { localStorage.removeItem(CH); } catch (e) {} location.href = location.pathname; }

  // fetch com o código no cabeçalho; 401 volta para a tela de login
  async function api(url, opt) {
    opt = opt || {};
    opt.headers = Object.assign({}, opt.headers, { "x-chave": codigo });
    const r = await fetch(url, opt);
    let j = {};
    try { j = await r.json(); } catch (e) {}
    if (r.status === 401) {
      try { localStorage.removeItem(CH); } catch (e) {}
      telaLogin(codigo ? "Código não reconhecido. Confira e tente de novo." : "");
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
    s.innerHTML = esc(u.nome) + (u.papel === "ver" ? " · só visualiza" : "") + ' <button type="button" id="btnSair">Sair</button>';
    if ((u.papel === "admin" || u.admin) && !/^\/config/.test(location.pathname)) {
      const a = document.createElement("a");
      a.href = "/config" + (DEMO ? "?demo=1" : ""); a.textContent = "Configurações";
      nav.appendChild(a);
    }
    nav.appendChild(s);
    document.getElementById("btnSair").onclick = sair;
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

  window.Acesso = { DEMO, temCodigo: () => !!codigo, telaLogin, api, mostrarUsuario, sair };
})();
