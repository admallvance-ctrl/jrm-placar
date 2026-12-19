// Login por usuário e senha. Arquivos com "_" na pasta api não viram rota na Vercel.
// Duas fontes de usuários:
//  1. Variável ACESSOS na Vercel (acesso mestre, não depende da planilha):
//     Nome:senha:papel            (o usuário é o nome sem acento e sem espaço: "Sr. João" -> "srjoao")
//     Nome:usuario:senha:papel    (usuário escolhido)
//     papel = admin | edita | ver
//  2. Aba "Usuários" da planilha, administrada pela tela Configurações (senha guardada só como hash scrypt).
// Depois de entrar, a pessoa recebe uma sessão assinada (30 dias) que vai no cabeçalho x-sessao.
const crypto = require("crypto");
const PAPEIS = ["admin", "edita", "ver"];
const DIAS = 30;
const cache = new Map(); // usuario -> { r, ate }

const slug = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9._-]/g, "").slice(0, 40);
const sha = s => crypto.createHash("sha256").update(String(s)).digest("hex");
const iguais = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

// Senha -> "s1$sal$hash" (scrypt). Os códigos antigos (sha256 de "allv|código") continuam aceitos como senha.
function hashSenha(senha) {
  const sal = crypto.randomBytes(16).toString("hex");
  return "s1$" + sal + "$" + crypto.scryptSync(String(senha), sal, 32).toString("hex");
}
function confereSenha(senha, guardado) {
  guardado = String(guardado || "");
  if (guardado.startsWith("s1$")) {
    const [, sal, h] = guardado.split("$");
    if (!sal || !h) return false;
    return iguais(crypto.scryptSync(String(senha), sal, 32).toString("hex"), h);
  }
  if (/^[0-9a-f]{64}$/.test(guardado)) return iguais(sha("allv|" + String(senha).trim()), guardado);
  return false;
}
function validaSenha(s) {
  s = String(s || "");
  if (s.length < 6) throw new Error("A senha precisa ter pelo menos 6 caracteres.");
  if (s.length > 100) throw new Error("Senha longa demais.");
  return s;
}
function senhaGerada() {
  const c = "abcdefghjkmnpqrstuvwxyz23456789";
  let s = ""; for (let i = 0; i < 8; i++) s += (i === 4 ? "-" : "") + c[crypto.randomInt(c.length)];
  return s;
}

function mestres() {
  const out = [];
  String(process.env.ACESSOS || "").split(";").forEach(item => {
    const p = item.split(":").map(s => s.trim());
    if (p.length < 2 || !p[0] || !p[1]) return;
    const comUsuario = p.length >= 4 || (p.length === 3 && !PAPEIS.includes(p[2].toLowerCase()));
    const papel = String((comUsuario ? p[3] : p[2]) || "").toLowerCase();
    out.push({ nome: p[0], usuario: comUsuario ? slug(p[1]) : slug(p[0]).replace(/\./g, ""), senha: comUsuario ? p[2] : p[1], papel: PAPEIS.includes(papel) ? papel : "ver", mestre: true });
  });
  return out.filter(m => m.usuario && m.senha);
}

const pronto = u => u && { nome: u.nome, usuario: u.usuario, papel: u.papel, mestre: !!u.mestre, podeEditar: u.papel === "edita" || u.papel === "admin", admin: u.papel === "admin" };

async function script(corpo) {
  const url = process.env.APPS_SCRIPT_URL, token = process.env.APPS_SCRIPT_TOKEN;
  if (!url || !token) throw new Error("Defina APPS_SCRIPT_URL e APPS_SCRIPT_TOKEN no Vercel.");
  const r = await fetch(url, { method: "POST", redirect: "follow", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(Object.assign({ token }, corpo)) });
  const txt = await r.text();
  let j; try { j = JSON.parse(txt); } catch (e) { throw new Error("A planilha não respondeu (confira a implantação do script)."); }
  if (j.erro) throw new Error(j.erro);
  return j;
}

// usuário da aba "Usuários" (com o hash), guardado 1 min
async function buscar(usuario, fresco) {
  const c = cache.get(usuario);
  if (!fresco && c && c.ate > Date.now()) return c.r;
  const j = await script({ acao: "usuarios.buscar", usuario });
  const r = j.usuario || null;
  cache.set(usuario, { r, ate: Date.now() + 60000 });
  return r;
}

// ---------- sessão assinada ----------
function segredo() {
  const s = process.env.SESSAO_SEGREDO || process.env.APPS_SCRIPT_TOKEN;
  if (!s) throw new Error("Defina SESSAO_SEGREDO (ou APPS_SCRIPT_TOKEN) no Vercel.");
  return s;
}
const assinatura = corpo => crypto.createHmac("sha256", segredo()).update(corpo).digest("base64url");
const marca = guardado => sha("m|" + guardado).slice(0, 16); // muda quando a senha muda: derruba sessões antigas

function emitir(u, guardado) {
  const corpo = Buffer.from(JSON.stringify({ u: u.usuario, m: u.mestre ? 1 : 0, f: marca(guardado), n: u.nome, p: u.papel, exp: Date.now() + DIAS * 864e5 })).toString("base64url");
  return corpo + "." + assinatura(corpo);
}
function lerSessao(t) {
  const [corpo, sig] = String(t || "").split(".");
  if (!corpo || !sig || !iguais(sig, assinatura(corpo))) return null;
  let s; try { s = JSON.parse(Buffer.from(corpo, "base64url").toString("utf8")); } catch (e) { return null; }
  return s && s.exp > Date.now() ? s : null;
}

// Confere usuário e senha. Devolve { usuario, sessao } ou null.
async function entrar(usuario, senha) {
  const u = slug(usuario); senha = String(senha || "");
  if (!u || !senha) return null;
  const m = mestres().find(x => x.usuario === u);
  if (m && iguais(m.senha, senha)) return { usuario: pronto(m), sessao: emitir(m, m.senha) };
  const r = await buscar(u, true);
  if (!r || !r.ativo || !confereSenha(senha, r.hash)) return null;
  return { usuario: pronto(r), sessao: emitir(r, r.hash) };
}

// Quem está chamando (pela sessão). Desativar ou trocar a senha derruba a sessão em até 1 minuto.
async function quem(req) {
  const s = lerSessao(req.headers && req.headers["x-sessao"]);
  if (!s) return null;
  if (s.m) {
    const m = mestres().find(x => x.usuario === s.u);
    return m && marca(m.senha) === s.f ? pronto(m) : null;
  }
  let r;
  try { r = await buscar(s.u); }
  catch (e) { return pronto({ nome: s.n, usuario: s.u, papel: s.p }); } // planilha fora do ar: vale o que está na sessão
  return r && r.ativo && marca(r.hash) === s.f ? pronto(r) : null;
}

module.exports = { quem, entrar, script, buscar, emitir, mestres, slug, hashSenha, confereSenha, validaSenha, senhaGerada, PAPEIS, cache };
