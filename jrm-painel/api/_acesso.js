// Quem é a pessoa pelo código de acesso. Arquivos com "_" na pasta api não viram rota na Vercel.
// Duas fontes de usuários:
//  1. Variável ACESSOS na Vercel (acesso mestre, não depende da planilha):
//     Nome:código:papel;Nome:código:papel   papel = admin | edita | ver
//  2. Aba "Usuários" da planilha, administrada pela tela Configurações (código guardado como hash).
// Também valem as antigas PAINEL_CHAVE (ver) e VENDEDOR_CHAVE (edita).
const crypto = require("crypto");
const PAPEIS = ["admin", "edita", "ver"];
const cache = new Map(); // hash -> { u, ate }

const hashCodigo = c => crypto.createHash("sha256").update("allv|" + String(c).trim()).digest("hex");

function daVercel() {
  const out = [];
  String(process.env.ACESSOS || "").split(";").forEach(item => {
    const p = item.split(":").map(s => s.trim());
    if (p.length >= 2 && p[0] && p[1]) out.push({ nome: p[0], codigo: p[1], papel: PAPEIS.includes((p[2] || "").toLowerCase()) ? p[2].toLowerCase() : "ver", mestre: true });
  });
  const painel = (process.env.PAINEL_CHAVE || "").trim(), vend = (process.env.VENDEDOR_CHAVE || "").trim();
  if (painel) out.push({ nome: "Diretoria", codigo: painel, papel: "ver", mestre: true });
  if (vend) out.push({ nome: "Vendas", codigo: vend, papel: "edita", mestre: true });
  return out;
}

const pronto = u => u && { nome: u.nome, papel: u.papel, podeEditar: u.papel === "edita" || u.papel === "admin", admin: u.papel === "admin" };

async function script(corpo) {
  const url = process.env.APPS_SCRIPT_URL, token = process.env.APPS_SCRIPT_TOKEN;
  if (!url || !token) throw new Error("Defina APPS_SCRIPT_URL e APPS_SCRIPT_TOKEN no Vercel.");
  const r = await fetch(url, { method: "POST", redirect: "follow", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(Object.assign({ token }, corpo)) });
  const txt = await r.text();
  let j; try { j = JSON.parse(txt); } catch (e) { throw new Error("A planilha não respondeu (confira a implantação do script)."); }
  if (j.erro) throw new Error(j.erro);
  return j;
}

async function quem(req) {
  const k = String((req.headers && req.headers["x-chave"]) || (req.query && req.query.k) || "").trim();
  if (!k) return null;
  const m = daVercel().find(x => x.codigo === k);
  if (m) return pronto(m);
  const h = hashCodigo(k), c = cache.get(h);
  if (c && c.ate > Date.now()) return c.u;
  let u = null;
  try { const j = await script({ acao: "login", hash: h }); u = pronto(j.usuario); } catch (e) { return null; }
  cache.set(h, { u, ate: Date.now() + (u ? 60000 : 10000) });
  return u;
}

module.exports = { quem, script, hashCodigo, PAPEIS };
