// Tela Configurações: usuários e integrações. Só para papel "admin".
const crypto = require("crypto");
const { quem, script, hashCodigo, PAPEIS } = require("./_acesso");

async function lerCorpo(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") return JSON.parse(req.body || "{}");
  const partes = [];
  for await (const p of req) partes.push(p);
  return JSON.parse(Buffer.concat(partes).toString("utf8") || "{}");
}

function novoCodigo(nome) {
  const base = String(nome || "user").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z]/g, "").slice(0, 8) || "user";
  const c = "abcdefghjkmnpqrstuvwxyz23456789";
  let s = ""; for (let i = 0; i < 6; i++) s += c[crypto.randomInt(c.length)];
  return base + "-" + s;
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const usuario = await quem(req);
  if (!usuario) { res.status(401).json({ erro: "Código de acesso inválido." }); return; }
  if (!usuario.admin) { res.status(403).json({ erro: "Só administradores acessam as configurações." }); return; }
  try {
    if (req.method === "GET") {
      const j = await script({ acao: "config.ler" });
      const base = "https://" + (req.headers["x-forwarded-host"] || req.headers.host);
      j.webhookUrl = { tintim: base + "/api/webhook?fonte=tintim&s=" + j.webhook.segredo, whatsapp: base + "/api/webhook?fonte=whatsapp&s=" + j.webhook.segredo };
      delete j.webhook.segredo;
      j.usuario = usuario;
      j.cliente = { nome: process.env.CLIENTE_NOME || "Cliente" };
      j.mestres = String(process.env.ACESSOS || "").split(";").map(x => x.split(":")).filter(p => p[0] && p[1]).map(p => ({ nome: p[0].trim(), papel: (p[2] || "ver").trim() }));
      res.status(200).json(j);
      return;
    }
    if (req.method !== "POST") { res.status(405).json({ erro: "Método não permitido." }); return; }
    const d = await lerCorpo(req), por = usuario.nome;
    switch (d.acao) {
      case "usuarios.criar": {
        if (!PAPEIS.includes(d.papel)) throw new Error("Papel inválido.");
        const codigo = novoCodigo(d.nome);
        await script({ acao: "usuarios.criar", nome: String(d.nome || "").slice(0, 60), papel: d.papel, hash: hashCodigo(codigo), por });
        res.status(200).json({ ok: true, codigo }); return;
      }
      case "usuarios.novoCodigo": {
        const codigo = novoCodigo(d.nome);
        await script({ acao: "usuarios.editar", linha: Number(d.linha), hash: hashCodigo(codigo), por });
        res.status(200).json({ ok: true, codigo }); return;
      }
      case "usuarios.editar":
        await script({ acao: "usuarios.editar", linha: Number(d.linha), papel: PAPEIS.includes(d.papel) ? d.papel : undefined, ativo: typeof d.ativo === "boolean" ? d.ativo : undefined, por });
        res.status(200).json({ ok: true }); return;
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
    res.status(502).json({ erro: e.message });
  }
};
