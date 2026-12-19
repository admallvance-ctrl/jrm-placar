// POST { usuario, senha }            -> entra e devolve a sessão
// POST { acao: "senha", atual, nova } -> a própria pessoa troca a senha (precisa estar logada)
const { quem, entrar, script, buscar, emitir, confereSenha, hashSenha, validaSenha, cache } = require("./_acesso");

const erros = new Map(); // ip|usuario -> { n, ate }  (melhor esforço: cada instância tem o seu)
const LIMITE = 8, JANELA = 10 * 60000;
const espera = ms => new Promise(r => setTimeout(r, ms));

async function lerCorpo(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") return JSON.parse(req.body || "{}");
  const partes = [];
  for await (const p of req) partes.push(p);
  return JSON.parse(Buffer.concat(partes).toString("utf8") || "{}");
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") { res.status(405).json({ erro: "Método não permitido." }); return; }
  let d;
  try { d = await lerCorpo(req); } catch (e) { res.status(400).json({ erro: "Pedido inválido." }); return; }

  try {
    if (d.acao === "senha") {
      const u = await quem(req);
      if (!u) { res.status(401).json({ erro: "Entre de novo para trocar a senha." }); return; }
      if (u.mestre) { res.status(400).json({ erro: "Este acesso é fixo no Vercel. A senha dele muda na variável ACESSOS." }); return; }
      const nova = validaSenha(d.nova);
      const r = await buscar(u.usuario, true);
      if (!r || !confereSenha(String(d.atual || ""), r.hash)) { await espera(500); res.status(400).json({ erro: "Senha atual incorreta." }); return; }
      const hash = hashSenha(nova);
      await script({ acao: "usuarios.editar", linha: r.linha, hash, por: u.nome });
      cache.delete(u.usuario);
      res.status(200).json({ ok: true, sessao: emitir(Object.assign({}, r, { hash }), hash) });
      return;
    }

    const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
    const chave = ip + "|" + String(d.usuario || "").toLowerCase().trim();
    const e = erros.get(chave);
    if (e && e.ate > Date.now() && e.n >= LIMITE) { res.status(429).json({ erro: "Muitas tentativas. Espere 10 minutos e tente de novo." }); return; }

    const ok = await entrar(d.usuario, d.senha);
    if (!ok) {
      const atual = e && e.ate > Date.now() ? e : { n: 0, ate: Date.now() + JANELA };
      atual.n++; erros.set(chave, atual);
      await espera(600);
      res.status(401).json({ erro: "Usuário ou senha incorretos." });
      return;
    }
    erros.delete(chave);
    res.status(200).json({ ok: true, sessao: ok.sessao, usuario: ok.usuario });
  } catch (err) {
    res.status(err.message && /senha/i.test(err.message) ? 400 : 502).json({ erro: err.message });
  }
};
