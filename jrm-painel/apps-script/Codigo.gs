/**
 * Script da planilha "Placar comercial" (modelo Grupo Allvance).
 * Deixa o painel no Vercel ler e gravar a aba Leads.
 *
 * Instalação (uma vez):
 * 1. Na planilha: Extensões > Apps Script. Apague o que estiver lá e cole este arquivo inteiro.
 * 2. Troque o TOKEN abaixo por uma senha longa (a mesma vai no Vercel, em APPS_SCRIPT_TOKEN).
 * 3. Implantar > Nova implantação > tipo "App da Web".
 *    Executar como: Eu. Quem pode acessar: Qualquer pessoa. Implantar e autorizar.
 * 4. Copie a URL do app da Web (termina em /exec) e coloque no Vercel em APPS_SCRIPT_URL.
 */
const TOKEN = 'TROQUE-POR-UMA-SENHA-LONGA';
const PLANILHA_ID = '1STmhCiySMCFteKh1liWbmTFCal3ftlHkW0OCYtBIufk'; // ID da planilha "JRM - Placar comercial"
const ABA = 'Leads';
// Abre sempre a planilha do placar pelo ID, mesmo se o script tiver sido criado fora dela.
function planilha() { return PLANILHA_ID ? SpreadsheetApp.openById(PLANILHA_ID) : SpreadsheetApp.getActive(); }
function aba(nome) {
  const sh = planilha().getSheetByName(nome);
  if (!sh) throw new Error('Aba "' + nome + '" não encontrada na planilha ' + planilha().getName());
  return sh;
}
const TZ = 'America/Sao_Paulo';

// Colunas que o painel pode gravar (as colunas cinza, com fórmula, ficam de fora).
const CAMPOS = {
  dataEntrada: 'Data de entrada', nome: 'Nome', whatsapp: 'WhatsApp', origem: 'Origem',
  interesse: 'Interesse', cadeiras: 'Cadeiras (tipo)', qtd: 'Qtd', cliente: 'Cliente',
  cidade: 'Cidade', atendente: 'Quem atendeu', etapa: 'Etapa atual', parouEm: 'Se perdido: parou em',
  motivo: 'Motivo da perda', dataOrcamento: 'Data do orçamento', valorOrcamento: 'Valor do orçamento (R$)',
  dataFechamento: 'Data do fechamento', valorFechado: 'Valor fechado (R$)', obs: 'Observações',
  alteradoPor: 'Alterado por'
};
const SO_LEITURA = { followup: 'Próximo follow-up' };
const DATAS = ['dataEntrada', 'dataOrcamento', 'dataFechamento', 'followup'];
const NUMEROS = ['qtd', 'valorOrcamento', 'valorFechado'];

function saida(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function mapaColunas(sh) {
  const cab = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  const m = {};
  const todos = Object.assign({}, CAMPOS, SO_LEITURA);
  Object.keys(todos).forEach(k => {
    const i = cab.indexOf(todos[k]);
    if (i >= 0) m[k] = i + 1;
  });
  return m;
}

function paraTexto(v, k) {
  if (v === '' || v === null) return '';
  if (DATAS.indexOf(k) >= 0 && v instanceof Date) return Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
  return v;
}

function paraCelula(v, k) {
  if (v === undefined || v === null || v === '') return '';
  if (DATAS.indexOf(k) >= 0) {
    const p = String(v).slice(0, 10).split('-').map(Number);
    return p.length === 3 ? new Date(p[0], p[1] - 1, p[2]) : '';
  }
  if (NUMEROS.indexOf(k) >= 0) {
    const n = Number(String(v).replace(/\./g, '').replace(',', '.'));
    return isNaN(n) ? '' : n;
  }
  return String(v).slice(0, 500);
}

function hoje() {
  const d = new Date();
  return new Date(Number(Utilities.formatDate(d, TZ, 'yyyy')), Number(Utilities.formatDate(d, TZ, 'MM')) - 1, Number(Utilities.formatDate(d, TZ, 'dd')));
}

function listar() {
  const sh = aba(ABA);
  const m = mapaColunas(sh);
  const n = sh.getLastRow() - 1;
  if (n < 1) return { leads: [] };
  const vals = sh.getRange(2, 1, n, sh.getLastColumn()).getValues();
  const leads = [];
  vals.forEach((linha, i) => {
    if (!linha[m.nome - 1] && !linha[m.dataEntrada - 1]) return;
    const o = { linha: i + 2 };
    Object.keys(m).forEach(k => (o[k] = paraTexto(linha[m[k] - 1], k)));
    leads.push(o);
  });
  return { leads: leads };
}

// Ao mudar de etapa, preenche as datas que faltam e guarda onde o lead parou.
function aplicarRegras(atual, novo) {
  const etapa = novo.etapa !== undefined ? novo.etapa : atual.etapa;
  if (novo.etapa !== undefined && novo.etapa !== atual.etapa) {
    if (/^4 /.test(etapa) && !atual.dataOrcamento && !novo.dataOrcamento) novo.dataOrcamento = hoje();
    if (/^[56] /.test(etapa) && !atual.dataFechamento && !novo.dataFechamento) novo.dataFechamento = hoje();
    if (etapa === 'Perdido' && !atual.parouEm && !novo.parouEm && /^[1-5] /.test(atual.etapa || '')) novo.parouEm = atual.etapa;
  }
  return novo;
}

function gravar(dados) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = aba(ABA);
    const m = mapaColunas(sh);
    const lista = dados.leads || [dados.lead];
    const feitos = [];
    lista.forEach(lead => {
      let linha = Number(lead.linha) || 0;
      let atual = {};
      if (linha >= 2) {
        const v = sh.getRange(linha, 1, 1, sh.getLastColumn()).getValues()[0];
        Object.keys(m).forEach(k => (atual[k] = paraTexto(v[m[k] - 1], k)));
      } else {
        // Próxima linha vazia, olhando a coluna Data de entrada (as fórmulas cinza ocupam linhas mais abaixo).
        const tudo = sh.getRange(2, 1, Math.max(sh.getMaxRows() - 1, 1), sh.getLastColumn()).getValues();
        const k = tudo.findIndex((r, i) => r[m.dataEntrada - 1] === '' && r[m.nome - 1] === '' && feitos.indexOf(i + 2) < 0);
        linha = k < 0 ? sh.getMaxRows() + 1 : k + 2;
        if (!lead.dataEntrada) lead.dataEntrada = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
        if (!lead.etapa) lead.etapa = '1 Lead';
      }
      const novo = {};
      Object.keys(CAMPOS).forEach(k => { if (lead[k] !== undefined) novo[k] = lead[k]; });
      aplicarRegras(atual, novo);
      Object.keys(novo).forEach(k => {
        if (!m[k]) return;
        const valor = novo[k] instanceof Date ? novo[k] : paraCelula(novo[k], k);
        sh.getRange(linha, m[k]).setValue(valor);
      });
      feitos.push(linha);
    });
    return { ok: true, linhas: feitos };
  } finally {
    lock.releaseLock();
  }
}

function doGet(e) {
  if (!e || !e.parameter || e.parameter.token !== TOKEN) return saida({ erro: 'sem permissão' });
  return saida(listar());
}

function doPost(e) {
  let dados = {};
  try { dados = JSON.parse(e.postData.contents); } catch (err) { return saida({ erro: 'json inválido' }); }
  if (dados.token !== TOKEN) return saida({ erro: 'sem permissão' });
  try { return saida(dados.excluir ? excluir(dados.excluir, dados.por) : gravar(dados)); } catch (err) { return saida({ erro: String(err) }); }
}

// Exclui leads do funil. A linha não some da planilha: os campos são limpos e uma cópia
// vai para a aba "Excluídos", com quem excluiu e quando (nada se perde sem rastro).
function excluir(linhas, por) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = aba(ABA);
    const m = mapaColunas(sh);
    const ss = planilha();
    let lixo = ss.getSheetByName('Excluídos');
    if (!lixo) {
      lixo = ss.insertSheet('Excluídos');
      lixo.appendRow(['Excluído em', 'Excluído por'].concat(Object.keys(CAMPOS).map(k => CAMPOS[k])));
      lixo.setFrozenRows(1);
    }
    const feitos = [];
    (linhas || []).slice(0, 50).forEach(n => {
      const linha = Number(n);
      if (!(linha >= 2) || linha > sh.getLastRow()) return;
      const v = sh.getRange(linha, 1, 1, sh.getLastColumn()).getValues()[0];
      if (!v[m.nome - 1] && !v[m.dataEntrada - 1]) return;
      lixo.appendRow([new Date(), String(por || '')].concat(Object.keys(CAMPOS).map(k => (m[k] ? v[m[k] - 1] : ''))));
      Object.keys(CAMPOS).forEach(k => { if (m[k]) sh.getRange(linha, m[k]).clearContent(); });
      feitos.push(linha);
    });
    return { ok: true, excluidos: feitos };
  } finally {
    lock.releaseLock();
  }
}

/* ------------------------------------------------------------------
 * OPCIONAL: investimento e conversas da Meta, automático.
 * Preenche na aba Investimento a coluna "Meta Ads (R$)" e a coluna
 * "Conversas iniciadas (Meta)" de cada semana, direto do gerenciador de anúncios.
 *
 * Para ligar:
 * 1. No Gerenciador de Negócios da Meta, crie um usuário do sistema com acesso à conta de anúncios
 *    da JRM e gere um token com a permissão ads_read.
 * 2. Preencha META_TOKEN e META_CONTA abaixo (o número da conta, sem "act_").
 * 3. No Apps Script, rode uma vez a função atualizarMeta (autorize) e depois crie um acionador:
 *    Acionadores > Adicionar acionador > atualizarMeta > baseado no tempo > a cada dia, de 6h a 7h.
 * ------------------------------------------------------------------ */
const META_TOKEN = '';
const META_CONTA = '';
const META_VERSAO = 'v24.0'; // se a Meta desativar esta versão, troque pela mais recente

function atualizarMeta() {
  if (!META_TOKEN || !META_CONTA) throw new Error('Preencha META_TOKEN e META_CONTA.');
  const sh = aba('Investimento');
  const cab = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  const colMeta = cab.indexOf('Meta Ads (R$)') + 1;
  let colConv = cab.indexOf('Conversas iniciadas (Meta)') + 1;
  if (!colConv) { colConv = sh.getLastColumn() + 1; sh.getRange(1, colConv).setValue('Conversas iniciadas (Meta)'); }
  const semanas = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues();
  const hojeD = hoje();
  semanas.forEach((s, i) => {
    const ini = s[0];
    if (!(ini instanceof Date) || ini > hojeD) return;
    const fimSemana = new Date(ini.getTime() + 6 * 864e5);
    const fim = fimSemana > hojeD ? hojeD : fimSemana;
    const linha = i + 2;
    const jaTem = sh.getRange(linha, colMeta).getValue() !== '';
    const recente = (hojeD - ini) / 864e5 < 14; // atualiza sempre as 2 últimas semanas
    if (jaTem && !recente) return;
    const range = JSON.stringify({ since: Utilities.formatDate(ini, TZ, 'yyyy-MM-dd'), until: Utilities.formatDate(fim, TZ, 'yyyy-MM-dd') });
    const url = 'https://graph.facebook.com/' + META_VERSAO + '/act_' + META_CONTA + '/insights?fields=spend,actions&level=account&time_range=' +
      encodeURIComponent(range) + '&access_token=' + encodeURIComponent(META_TOKEN);
    const r = JSON.parse(UrlFetchApp.fetch(url, { muteHttpExceptions: true }).getContentText());
    if (r.error) throw new Error('Meta: ' + r.error.message);
    const d = (r.data && r.data[0]) || {};
    const conv = (d.actions || []).filter(a => /messaging_conversation_started/.test(a.action_type))
      .reduce((m, a) => Math.max(m, Number(a.value) || 0), 0);
    sh.getRange(linha, colMeta).setValue(Number(d.spend || 0));
    sh.getRange(linha, colConv).setValue(conv);
  });
}

/* ------------------------------------------------------------------
 * ENTRADA AUTOMÁTICA DO MUSE
 * O Muse (conector Google Planilhas) escreve uma linha na planilha separada "JRM - Entrada Muse"
 * a cada pré-atendimento. Ela é separada de propósito: a conta Google ligada ao Muse só enxerga
 * essa planilha, nunca o placar. A cada 5 minutos esta função leva as linhas novas para a aba
 * Leads, sem repetir telefone, e marca a coluna "Importado".
 * Colunas da aba Entrada Muse: Data | Nome | WhatsApp | Origem | Interesse | Cadeiras |
 *   Qtd | Empresa ou pessoa | Cidade | Etapa | Resumo da conversa | Importado
 * ------------------------------------------------------------------ */
const PLANILHA_MUSE_ID = '1V39Zo94cwYClzk-sZATYEJBK79svcvIhUyf0pZwp-Mw'; // ID da planilha "JRM - Entrada Muse"
const ABA_MUSE = 'Entrada Muse';

const semAcento = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
const digitos = s => String(s || '').replace(/\D/g, '');

function origemDoTexto(t) {
  const s = semAcento(t);
  if (!s) return '';
  if (/marketplace|market place/.test(s)) return 'Facebook Marketplace';
  if (/olx|portal|mercado livre|enjoei/.test(s)) return 'OLX / outros portais';
  if (/google ads|anuncio google|patrocinado google/.test(s)) return 'Anúncio Google';
  if (/anuncio|trafego|patrocinado|ads|campanha|meta|facebook/.test(s)) return 'Anúncio Meta';
  if (/insta/.test(s)) return 'Instagram orgânico';
  if (/site|google|busca|maps/.test(s)) return 'Site / Google orgânico';
  if (/indica/.test(s)) return 'Indicação';
  if (/antigo|ja e cliente|recompra/.test(s)) return 'Cliente antigo';
  if (/loja|passou|balcao/.test(s)) return 'Passou na loja';
  return 'Outro';
}

function etapaDoTexto(t) {
  const s = semAcento(t);
  const n = s.match(/^([1-6])\b/);
  if (n) return ['1 Lead', '2 Atendido', '3 Qualificado (mandou foto)', '4 Orçamento enviado', '5 Fechado', '6 Entregue e pago'][Number(n[1]) - 1];
  if (/foto|qualific/.test(s)) return '3 Qualificado (mandou foto)';
  if (/orcamento/.test(s)) return '4 Orçamento enviado';
  if (/atend|respond|conversa/.test(s)) return '2 Atendido';
  return '1 Lead';
}

function dataDoTexto(v) {
  if (v instanceof Date) return Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
  const m = String(v || '').match(/(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/);
  if (m) { const a = m[3] ? (m[3].length === 2 ? '20' + m[3] : m[3]) : Utilities.formatDate(new Date(), TZ, 'yyyy'); return a + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2); }
  return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
}

function telefonesNoFunil() {
  return new Set(listar().leads.map(l => digitos(l.whatsapp).slice(-8)).filter(String));
}

function importarEntradaMuse() {
  const sh = (PLANILHA_MUSE_ID ? SpreadsheetApp.openById(PLANILHA_MUSE_ID) : SpreadsheetApp.getActive()).getSheetByName(ABA_MUSE);
  if (!sh || sh.getLastRow() < 2) return;
  const vals = sh.getRange(2, 1, sh.getLastRow() - 1, 12).getValues();
  const tel = telefonesNoFunil();
  const novos = [], marcas = [];
  const agora = Utilities.formatDate(new Date(), TZ, 'dd/MM HH:mm');
  vals.forEach((r, i) => {
    if (r[11] !== '' || (!r[1] && !r[2])) return;
    const chave = digitos(r[2]).slice(-8);
    if (chave && tel.has(chave)) { marcas.push([i + 2, 'já estava no funil · ' + agora]); return; }
    if (chave) tel.add(chave);
    const interesse = /compr/.test(semAcento(r[4])) ? 'Compra' : /troca|usada/.test(semAcento(r[4])) ? 'Troca de usada' : r[4] ? 'Reforma' : '';
    novos.push({
      dataEntrada: dataDoTexto(r[0]), nome: String(r[1]), whatsapp: String(r[2]), origem: origemDoTexto(r[3]), interesse: interesse,
      cadeiras: String(r[5] || ''), qtd: digitos(r[6]), cliente: /empresa|cnpj|escritorio|clinica|escola/.test(semAcento(r[7])) ? 'Empresa' : r[7] ? 'Pessoa física' : '',
      cidade: String(r[8] || ''), etapa: etapaDoTexto(r[9]), atendente: 'IA', obs: String(r[10] || ''), alteradoPor: 'Muse (automático) · ' + agora
    });
    marcas.push([i + 2, 'importado · ' + agora]);
  });
  if (novos.length) gravar({ leads: novos });
  marcas.forEach(m => sh.getRange(m[0], 12).setValue(m[1]));
}

/* ------------------------------------------------------------------
 * OPCIONAL: leads de formulário (Lead Ads) da Meta, automático.
 * Só serve para anúncios com formulário instantâneo. Anúncio de WhatsApp não manda o lead
 * individual por aqui: esse chega pela Entrada Muse.
 * Preencha META_PAGE_TOKEN (token da página com leads_retrieval) e os IDs dos formulários.
 * ------------------------------------------------------------------ */
const META_PAGE_TOKEN = '';
const META_FORMULARIOS = []; // ex.: ['1234567890']

function importarLeadAds() {
  if (!META_PAGE_TOKEN || !META_FORMULARIOS.length) return;
  const props = PropertiesService.getScriptProperties();
  const desde = Number(props.getProperty('leadads_desde') || Math.floor(Date.now() / 1000) - 7 * 86400);
  const tel = telefonesNoFunil();
  const novos = [];
  let maior = desde;
  META_FORMULARIOS.forEach(form => {
    const filtro = encodeURIComponent(JSON.stringify([{ field: 'time_created', operator: 'GREATER_THAN', value: desde }]));
    const url = 'https://graph.facebook.com/' + META_VERSAO + '/' + form + '/leads?fields=created_time,field_data&limit=100&filtering=' + filtro + '&access_token=' + encodeURIComponent(META_PAGE_TOKEN);
    const r = JSON.parse(UrlFetchApp.fetch(url, { muteHttpExceptions: true }).getContentText());
    if (r.error) throw new Error('Meta: ' + r.error.message);
    (r.data || []).forEach(l => {
      const f = {}; (l.field_data || []).forEach(x => (f[x.name] = (x.values || [])[0]));
      const whatsapp = f.phone_number || f.telefone || f.whatsapp || '';
      const chave = digitos(whatsapp).slice(-8);
      const quando = Math.floor(new Date(l.created_time).getTime() / 1000);
      if (quando > maior) maior = quando;
      if (chave && tel.has(chave)) return;
      if (chave) tel.add(chave);
      novos.push({ dataEntrada: Utilities.formatDate(new Date(l.created_time), TZ, 'yyyy-MM-dd'), nome: f.full_name || f.nome || '', whatsapp: whatsapp,
        cidade: f.city || f.cidade || '', origem: 'Anúncio Meta', etapa: '1 Lead', alteradoPor: 'Meta Lead Ads (automático)' });
    });
  });
  if (novos.length) gravar({ leads: novos });
  props.setProperty('leadads_desde', String(maior));
}

/* ------------------------------------------------------------------
 * LIGAR AS AUTOMAÇÕES: rode esta função UMA vez (botão Executar) e autorize.
 * Cria: Entrada Muse e Lead Ads a cada 5 minutos; investimento da Meta todo dia às 6h.
 * Pode rodar de novo sem duplicar.
 * ------------------------------------------------------------------ */
function instalarAutomacoes() {
  ScriptApp.getProjectTriggers().forEach(t => {
    if (['rodarCada5min', 'atualizarMeta', 'importarEntradaMuse'].indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('rodarCada5min').timeBased().everyMinutes(5).create();
  if (META_TOKEN && META_CONTA) ScriptApp.newTrigger('atualizarMeta').timeBased().everyDays(1).atHour(6).inTimezone(TZ).create();
  rodarCada5min();
}

function rodarCada5min() {
  importarEntradaMuse();
  try { importarLeadAds(); } catch (e) { console.warn(e); }
}
