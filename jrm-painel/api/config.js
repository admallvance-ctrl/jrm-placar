// Tela Configurações: usuários e integrações. Só para papel "admin".
const { quem, script, mestres, slug, hashSenha, validaSenha, senhaGerada, PAPEIS, cache } = require("./_acesso");

async function lerCorpo(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") return JSON.parse(req.body || "{}");
  const partes = [];
  for await (const p of req) partes.push(p);
  return JSON.parse(Buffer.concat(partes).toString("utf8") || "{}");
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const usuario = await quem(req);
  if (!usuario) { res.status(401).json({ erro: "Entre com seu usuário e senha." }); return; }
  if (!usuario.admin) { res.status(403).json({ erro: "Só administradores acessam as configurações." }); return; }
  try {
    if (req.method === "GET") {
      const j = await script({ acao: "config.ler" });
      const base = "https://" + (req.headers["x-forwarded-host"] || req.headers.host);
      j.webhookUrl = { tintim: base + "/api/webhook?fonte=tintim&s=" + j.webhook.segredo, whatsapp: base + "/api/webhook?fonte=whatsapp&s=" + j.webhook.segredo };
      delete j.webhook.segredo;
      j.usuario = usuario;
      j.cliente = { nome: process.env.CLIENTE_NOME || "Cliente" };
      j.mestres = mestres().map(m => ({ nome: m.nome, usuario: m.usuario, papel: m.papel }));
      res.status(200).json(j);
      return;
    }
    if (req.method !== "POST") { res.status(405).json({ erro: "Método não permitido." }); return; }
    const d = await lerCorpo(req), por = usuario.nome;
    switch (d.acao) {
      case "usuarios.criar": {
        if (!PAPEIS.includes(d.papel)) throw new Error("Papel inválido.");
        const nome = String(d.nome || "").trim().slice(0, 60), login = slug(d.usuario || d.nome);
        if (!login) throw new Error("Informe o usuário (letras e números).");
        const senha = d.senha ? validaSenha(d.senha) : senhaGerada();
        await script({ acao: "usuarios.criar", nome, usuario: login, papel: d.papel, hash: hashSenha(senha), por });
        res.status(200).json({ ok: true, nome, usuario: login, senha }); return;
      }
      case "usuarios.senha": {
        const senha = d.senha ? validaSenha(d.senha) : senhaGerada();
        const r = await script({ acao: "usuarios.editar", linha: Number(d.linha), hash: hashSenha(senha), por });
        if (r.usuario) cache.delete(r.usuario);
        res.status(200).json({ ok: true, usuario: r.usuario, senha }); return;
      }
      case "usuarios.editar": {
        const r = await script({ acao: "usuarios.editar", linha: Number(d.linha), papel: PAPEIS.includes(d.papel) ? d.papel : undefined, ativo: typeof d.ativo === "boolean" ? d.ativo : undefined, por });
        if (r.usuario) cache.delete(r.usuario);
        res.status(200).json({ ok: true }); return;
      }
      case "meta.salvar":
        await script({ acao: "meta.salvar", token: d.token ? String(d.token).trim() : "", conta: d.conta !== undefined ? String(d.conta) : undefined,
          pageToken: d.pageToken ? String(d.pageToken).trim() : "", formularios: d.formularios !== undefined ? String(d.formularios) : undefined, limpar: !!d.limpar });
        res.status(200).json({ ok: true }); return;
      case "meta.testar": case "muse.importar": case "automacoes.instalar": case "webhook.novoSegredo":
        res.status(200).json(await script({ acao: d.acao })); return;
      default:
        res.status(400).json({ erro: "Ação desconhecida." });
    }
  } catch (e) {
    res.status(/senha|usuário|papel/i.test(e.message) ? 400 : 502).json({ erro: e.message });
  }
};
