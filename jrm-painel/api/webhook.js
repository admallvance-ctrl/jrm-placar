// Entrada de leads por webhook: Tintim, Evolution API, Stevo ou outra ferramenta de WhatsApp.
// URL (copiada da tela Configurações): /api/webhook?fonte=tintim|whatsapp&s=SEGREDO
// O segredo é conferido pelo script da planilha. Responde 200 rápido para a ferramenta não reenviar.
const { script } = require("./_acesso");

async function lerCorpo(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") { try { return JSON.parse(req.body || "{}"); } catch (e) { return {}; } }
  const partes = [];
  for await (const p of req) partes.push(p);
  try { return JSON.parse(Buffer.concat(partes).toString("utf8") || "{}"); } catch (e) { return {}; }
}

const sem = s => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const dig = s => String(s || "").replace(/\D/g, "");

// Procura a primeira chave com um desses nomes em qualquer nível do objeto
function achar(o, nomes, prof) {
  if (!o || typeof o !== "object" || (prof || 0) > 5) return undefined;
  for (const n of nomes) if (o[n] !== undefined && o[n] !== null && o[n] !== "" && typeof o[n] !== "object") return o[n];
  for (const v of Object.values(o)) { const r = achar(v, nomes, (prof || 0) + 1); if (r !== undefined) return r; }
  return undefined;
}

function origemDe(txt, temAnuncio) {
  const s = sem(txt);
  if (/google/.test(s) && /ads|anuncio|cpc|pago|paid|search/.test(s)) return "Anúncio Google";
  if (/meta|facebook|instagram|fb|ig|ctwa/.test(s) && (temAnuncio || /ads|anuncio|pago|paid|campanha|cpc/.test(s))) return "Anúncio Meta";
  if (temAnuncio) return "Anúncio Meta";
  if (/google/.test(s)) return "Site / Google orgânico";
  if (/instagram|insta/.test(s)) return "Instagram orgânico";
  if (/marketplace/.test(s)) return "Facebook Marketplace";
  if (/olx|portal/.test(s)) return "OLX / outros portais";
  if (/site|organic|organico|direto|direct/.test(s)) return "Site / Google orgânico";
  return "";
}

// Evolution API / Stevo (eventos de mensagem, formato Baileys)
function deWhatsapp(b) {
  const ev = sem(b.event || b.type || "");
  const d = b.data || b;
  const key = d.key || {};
  if (ev && !/messages?[._-]?upsert|message|mensagem/.test(ev)) return null;
  if (key.fromMe === true || d.fromMe === true) return null;
  let jid = String(key.remoteJid || d.remoteJid || d.chatId || "");
  if (/@g\.us|status@broadcast|@newsletter/.test(jid)) return null;
  if (/@lid$/.test(jid)) jid = String(key.remoteJidAlt || key.senderPn || d.senderPn || "");
  const tel = dig(jid.split("@")[0]) || dig(achar(d, ["phone", "telefone", "from", "sender"]));
  if (!tel) return null;
  const msg = d.message || {};
  const ctx = (msg.extendedTextMessage && msg.extendedTextMessage.contextInfo) || d.contextInfo || msg.contextInfo || {};
  const ad = ctx.externalAdReply || (msg.extendedTextMessage && msg.extendedTextMessage.contextInfo && msg.extendedTextMessage.contextInfo.externalAdReply);
  const texto = msg.conversation || (msg.extendedTextMessage && msg.extendedTextMessage.text) || d.text || "";
  return { whatsapp: tel, nome: d.pushName || d.senderName || "", origem: ad ? "Anúncio Meta" : "", campanha: ad ? (ad.title || ad.sourceUrl || "anúncio") : "", texto: String(texto).slice(0, 200) };
}

// Tintim (eventos lead.create, lead.update, lead_source.update, message.create)
function deTintim(b) {
  const ev = sem(b.event || b.type || b.evento || "");
  if (/message/.test(ev)) { const fm = achar(b, ["from_me", "fromMe"]); if (fm === true || fm === "true") return null; }
  const lead = b.lead || b.data || b;
  const tel = dig(achar(lead, ["phone", "telefone", "phone_number", "whatsapp", "number", "numero"]));
  if (!tel) return null;
  const nome = achar(lead, ["name", "nome", "full_name", "push_name"]) || "";
  const fonte = typeof lead.source === "object" ? JSON.stringify(lead.source) : String(lead.source || achar(lead, ["utm_source", "origem", "source_name"]) || "");
  const ad = lead.ad || achar(lead, ["ad_id", "ad_name", "campaign_name", "utm_campaign"]);
  const campanha = achar(lead, ["campaign_name", "utm_campaign", "ad_name", "campanha"]) || "";
  return { whatsapp: tel, nome: String(nome), origem: origemDe(fonte + " " + (achar(lead, ["utm_medium"]) || ""), !!ad), campanha: String(campanha).slice(0, 120), texto: "" };
}

module.exports = async (req, res) => {
  if (req.method === "GET") { res.status(200).json({ ok: true, info: "Webhook do placar ativo. Envie POST." }); return; }
  if (req.method !== "POST") { res.status(405).json({ erro: "Método não permitido." }); return; }
  const s = String((req.query && req.query.s) || "").trim();
  const fonte = String((req.query && req.query.fonte) || "outro");
  if (!s) { res.status(401).json({ erro: "Sem segredo." }); return; }
  const b = await lerCorpo(req);
  const lista = Array.isArray(b) ? b : [b];
  let feitos = 0;
  try {
    for (const item of lista.slice(0, 20)) {
      const lead = fonte === "tintim" ? deTintim(item) : deWhatsapp(item) || (fonte === "outro" ? deTintim(item) : null);
      if (!lead) continue;
      await script({ acao: "webhook", s, fonte, lead });
      feitos++;
    }
    res.status(200).json({ ok: true, processados: feitos });
  } catch (e) {
    res.status(e.message === "webhook sem permissão" ? 401 : 200).json({ ok: false, erro: e.message });
  }
};
module.exports.deWhatsapp = deWhatsapp;
module.exports.deTintim = deTintim;
