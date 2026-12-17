// Quem é a pessoa pelo código de acesso. Arquivos com "_" na pasta api não viram rota na Vercel.
// Variável de ambiente ACESSOS, uma pessoa por item, separados por ";":
//   Nome:código:papel   papel = "edita" (move e edita leads) ou "ver" (só visualiza)
//   ex.: Sr. João:joao-8k2p:ver;Daniel:dan-4h7q:edita;William:wil-9x3m:edita;Allvance:allv-2w6t:edita
// Também valem as antigas PAINEL_CHAVE (só ver) e VENDEDOR_CHAVE (edita).

function lista() {
  const out = [];
  String(process.env.ACESSOS || "").split(";").forEach(item => {
    const p = item.split(":").map(s => s.trim());
    if (p.length >= 2 && p[0] && p[1]) out.push({ nome: p[0], codigo: p[1], papel: (p[2] || "ver").toLowerCase() === "edita" ? "edita" : "ver" });
  });
  const painel = (process.env.PAINEL_CHAVE || "").trim(), vend = (process.env.VENDEDOR_CHAVE || "").trim();
  if (painel) out.push({ nome: "Diretoria", codigo: painel, papel: "ver" });
  if (vend) out.push({ nome: "Vendas", codigo: vend, papel: "edita" });
  return out;
}

function quem(req) {
  const k = String((req.headers && req.headers["x-chave"]) || (req.query && req.query.k) || "").trim();
  if (!k) return null;
  const u = lista().find(x => x.codigo === k);
  return u ? { nome: u.nome, papel: u.papel, podeEditar: u.papel === "edita" } : null;
}

module.exports = { quem, lista };
