// Lê a aba "Dados do painel" da planilha (publicada como CSV) e devolve JSON para o painel.
// Variáveis de ambiente no Vercel:
//   PLANILHA_CSV_URL  link CSV da aba "Dados do painel" (Arquivo > Compartilhar > Publicar na Web)
//   PAINEL_CHAVE      senha do link do painel (ex.: jrm-2027-xyz)
//   CLIENTE_NOME      nome exibido no topo (ex.: JRM Reformadora)
//   CLIENTE_LOGO      opcional: caminho ou link https do logo do cliente (ex.: /assets/cliente.png)

function parseCSV(text) {
  const rows = [];
  let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

// Números vêm no formato brasileiro ("1234,5" ou "0,"). Datas vêm como aaaa-mm-dd.
function num(v) {
  if (v == null) return 0;
  const s = String(v).trim().replace(/[^\d,.\-]/g, "").replace(/\./g, "").replace(",", ".");
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : 0;
}

module.exports = async (req, res) => {
  const chave = process.env.PAINEL_CHAVE;
  const url = process.env.PLANILHA_CSV_URL;
  const k = String((req.query && req.query.k) || "").trim();
  const vend = (process.env.VENDEDOR_CHAVE || "").trim();
  if (!chave || !url) {
    res.status(500).json({ erro: "Painel sem configuração. Defina PLANILHA_CSV_URL e PAINEL_CHAVE no Vercel." });
    return;
  }
  if (k !== chave.trim() && !(vend && k === vend)) { res.status(401).json({ erro: "Link sem permissão." }); return; }

  try {
    const r = await fetch(url, { headers: { "cache-control": "no-cache" } });
    if (!r.ok) throw new Error("Planilha respondeu " + r.status);
    const rows = parseCSV(await r.text());
    const periodos = ["semana", "anterior", "mes", "total"];
    const out = {
      cliente: { nome: process.env.CLIENTE_NOME || "Cliente", logo: process.env.CLIENTE_LOGO || "" },
      periodos: {}, historico: [], atualizadoEm: new Date().toISOString()
    };
    periodos.forEach(p => (out.periodos[p] = { origemLeads: {}, origemVendas: {}, atendentes: {}, motivos: {} }));

    let hist = false;
    for (const row of rows) {
      const key = (row[0] || "").trim();
      if (!key || key === "chave") continue;
      if (key === "hist_semana") { hist = true; continue; }
      if (hist) {
        out.historico.push({ semana: key, leads: num(row[1]), fechados: num(row[2]), faturamento: num(row[3]), investimento: num(row[4]) });
        continue;
      }
      periodos.forEach((p, i) => {
        const v = row[i + 1];
        const alvo = out.periodos[p];
        if (key === "inicio" || key === "fim") alvo[key] = (v || "").trim();
        else if (key.startsWith("origem_leads|")) alvo.origemLeads[key.split("|")[1]] = num(v);
        else if (key.startsWith("origem_vendas|")) alvo.origemVendas[key.split("|")[1]] = num(v);
        else if (key.startsWith("atendente_leads|")) (alvo.atendentes[key.split("|")[1]] ||= {}).leads = num(v);
        else if (key.startsWith("atendente_vendas|")) (alvo.atendentes[key.split("|")[1]] ||= {}).vendas = num(v);
        else if (key.startsWith("motivo|")) alvo.motivos[key.split("|")[1]] = num(v);
        else alvo[key] = num(v);
      });
    }
    res.setHeader("Cache-Control", "s-maxage=60, stale-while-revalidate=300");
    res.status(200).json(out);
  } catch (e) {
    res.status(502).json({ erro: "Não foi possível ler a planilha: " + e.message });
  }
};
