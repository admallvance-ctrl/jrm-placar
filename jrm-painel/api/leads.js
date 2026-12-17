// Ponte entre a tela do funil de leads e o script da planilha (Apps Script).
// Variáveis de ambiente no Vercel:
//   APPS_SCRIPT_URL    URL do app da Web do script da planilha (termina em /exec)
//   APPS_SCRIPT_TOKEN  a mesma senha colocada no TOKEN do script
//   VENDEDOR_CHAVE     senha dos vendedores (pode editar)
//   PAINEL_CHAVE       senha de visualização (só leitura)

const ETAPAS = ["1 Lead", "2 Atendido", "3 Qualificado (mandou foto)", "4 Orçamento enviado", "5 Fechado", "6 Entregue e pago", "Perdido"];
const CAMPOS = ["linha", "dataEntrada", "nome", "whatsapp", "origem", "interesse", "cadeiras", "qtd", "cliente", "cidade",
  "atendente", "etapa", "parouEm", "motivo", "dataOrcamento", "valorOrcamento", "dataFechamento", "valorFechado", "obs"];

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

module.exports = async (req, res) => {
  const url = process.env.APPS_SCRIPT_URL, token = process.env.APPS_SCRIPT_TOKEN;
  const vend = process.env.VENDEDOR_CHAVE, ver = process.env.PAINEL_CHAVE;
  if (!url || !token || !vend) {
    res.status(500).json({ erro: "Funil sem configuração. Defina APPS_SCRIPT_URL, APPS_SCRIPT_TOKEN e VENDEDOR_CHAVE no Vercel." });
    return;
  }
  const k = String((req.query && req.query.k) || "").trim();
  const podeEditar = k === vend.trim();
  const podeVer = podeEditar || (ver && k === ver.trim());
  if (!podeVer) { res.status(401).json({ erro: "Link sem permissão." }); return; }

  try {
    if (req.method === "GET") {
      const r = await fetch(url + "?token=" + encodeURIComponent(token), { redirect: "follow" });
      const j = await r.json();
      if (j.erro) throw new Error(j.erro);
      res.setHeader("Cache-Control", "no-store");
      res.status(200).json({ leads: j.leads || [], podeEditar, cliente: { nome: process.env.CLIENTE_NOME || "Cliente", logo: process.env.CLIENTE_LOGO || "" } });
      return;
    }
    if (req.method === "POST") {
      if (!podeEditar) { res.status(403).json({ erro: "Esta senha só permite visualizar." }); return; }
      const corpo = await lerCorpo(req);
      const leads = (Array.isArray(corpo.leads) ? corpo.leads : [corpo.lead]).filter(Boolean).slice(0, 100).map(limpar);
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
