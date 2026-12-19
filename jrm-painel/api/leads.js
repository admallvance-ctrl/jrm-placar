// Ponte entre a tela do funil de leads e o script da planilha (Apps Script).
// Variáveis de ambiente no Vercel:
//   APPS_SCRIPT_URL    URL do app da Web do script da planilha (termina em /exec)
//   APPS_SCRIPT_TOKEN  a mesma senha colocada no TOKEN do script
//   ACESSOS            códigos de acesso por pessoa (veja api/_acesso.js)

const ETAPAS = ["1 Lead", "2 Atendido", "3 Qualificado (mandou foto)", "4 Orçamento enviado", "5 Fechado", "6 Entregue e pago", "Perdido"];
const CAMPOS = ["linha", "dataEntrada", "nome", "whatsapp", "origem", "interesse", "cadeiras", "qtd", "cliente", "cidade",
  "atendente", "etapa", "parouEm", "motivo", "dataOrcamento", "valorOrcamento", "dataFechamento", "valorFechado", "obs"];
const quando = () => new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

function limpar(lead) {
  const o = {};
  for (const k of CAMPOS) if (lead[k] !== undefined) o[k] = typeof lead[k] === "string" ? lead[k].slice(0, 500) : lead[k];
  if (o.etapa !== undefined && !ETAPAS.includes(o.etapa)) delete o.etapa;
  return o;
}

async function lerCorpo(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") return JSON.parse(req.body || "{}");
  const partes = [];
  for await (const p of req) partes.push(p);
  return JSON.parse(Buffer.concat(partes).toString("utf8") || "{}");
}

const { quem } = require("./_acesso");

module.exports = async (req, res) => {
  const url = process.env.APPS_SCRIPT_URL, token = process.env.APPS_SCRIPT_TOKEN;
  const usuario = await quem(req);
  if (!usuario) { res.status(401).json({ erro: "Entre com seu usuário e senha." }); return; }
  if (!url || !token) {
    res.status(500).json({ erro: "Funil sem configuração. Defina APPS_SCRIPT_URL e APPS_SCRIPT_TOKEN no Vercel." });
    return;
  }
  const podeEditar = usuario.podeEditar;

  try {
    if (req.method === "GET") {
      const r = await fetch(url + "?token=" + encodeURIComponent(token), { redirect: "follow" });
      const j = await r.json();
      if (j.erro) throw new Error(j.erro);
      res.setHeader("Cache-Control", "no-store");
      res.status(200).json({ leads: j.leads || [], podeEditar, usuario, cliente: { nome: process.env.CLIENTE_NOME || "Cliente", logo: process.env.CLIENTE_LOGO || "" } });
      return;
    }
    if (req.method === "POST") {
      if (!podeEditar) { res.status(403).json({ erro: "Seu acesso só permite visualizar." }); return; }
      const corpo = await lerCorpo(req);
      if (Array.isArray(corpo.excluir)) {
        const linhas = corpo.excluir.map(Number).filter(n => Number.isInteger(n) && n >= 2).slice(0, 50);
        if (!linhas.length) { res.status(400).json({ erro: "Nada para excluir." }); return; }
        const r = await fetch(url, { method: "POST", redirect: "follow", headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify({ token, excluir: linhas, por: usuario.nome }) });
        const j = await r.json();
        if (j.erro) throw new Error(j.erro);
        res.status(200).json(j);
        return;
      }
      const leads = (Array.isArray(corpo.leads) ? corpo.leads : [corpo.lead]).filter(Boolean).slice(0, 100).map(limpar)
        .map(l => Object.assign(l, { alteradoPor: usuario.nome + " · " + quando() }));
      if (!leads.length) { res.status(400).json({ erro: "Nada para gravar." }); return; }
      const r = await fetch(url, {
        method: "POST", redirect: "follow",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ token, leads })
      });
      const j = await r.json();
      if (j.erro) throw new Error(j.erro);
      res.status(200).json(j);
      return;
    }
    res.status(405).json({ erro: "Método não permitido." });
  } catch (e) {
    res.status(502).json({ erro: "Não foi possível falar com a planilha: " + e.message });
  }
};
