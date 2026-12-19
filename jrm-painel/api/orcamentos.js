// Orçamentos: ponte entre a tela /orcamentos e o script da planilha.
// Cada orçamento salvo também cria ou atualiza o lead no funil (feito no script, pelo WhatsApp).
const { quem, script } = require("./_acesso");

async function lerCorpo(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") return JSON.parse(req.body || "{}");
  const partes = [];
  for await (const p of req) partes.push(p);
  return JSON.parse(Buffer.concat(partes).toString("utf8") || "{}");
}

const ACOES = ["orcamentos.salvar", "orcamentos.situacao", "orcamentos.excluir", "orcamentos.importar", "orcamentos.meta", "precos.salvar"];

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const usuario = await quem(req);
  if (!usuario) { res.status(401).json({ erro: "Entre com seu usuário e senha." }); return; }
  try {
    if (req.method === "GET") {
      const j = await script({ acao: "orcamentos.listar" });
      res.status(200).json(Object.assign(j, { usuario, podeEditar: usuario.podeEditar, cliente: { nome: process.env.CLIENTE_NOME || "Cliente" } }));
      return;
    }
    if (req.method !== "POST") { res.status(405).json({ erro: "Método não permitido." }); return; }
    if (!usuario.podeEditar) { res.status(403).json({ erro: "Seu acesso só permite visualizar." }); return; }
    const d = await lerCorpo(req);
    if (!ACOES.includes(d.acao)) { res.status(400).json({ erro: "Ação desconhecida." }); return; }
    if (d.acao === "orcamentos.importar" && !Array.isArray(d.orcamentos)) { res.status(400).json({ erro: "Nada para importar." }); return; }
    const corpo = Object.assign({}, d, { por: usuario.nome });
    delete corpo.token;
    res.status(200).json(await script(corpo));
  } catch (e) {
    res.status(502).json({ erro: "Não foi possível falar com a planilha: " + e.message });
  }
};
