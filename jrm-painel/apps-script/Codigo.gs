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
  try {
    if (dados.acao) return saida(acao(dados));
    return saida(dados.excluir ? excluir(dados.excluir, dados.por) : gravar(dados));
  } catch (err) { return saida({ erro: String(err && err.message || err) }); }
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
 * 2. Cole o token e o número da conta na tela Configurações do painel (ou nas constantes *_FIXO abaixo).
 * 3. No Apps Script, rode uma vez a função atualizarMeta (autorize) e depois crie um acionador:
 *    Acionadores > Adicionar acionador > atualizarMeta > baseado no tempo > a cada dia, de 6h a 7h.
 * ------------------------------------------------------------------ */
// Preferível: preencher pela tela Configurações do painel (fica guardado nas propriedades do script).
const META_TOKEN_FIXO = '';
const META_CONTA_FIXA = '';
const META_VERSAO = 'v24.0'; // se a Meta desativar esta versão, troque pela mais recente

function atualizarMeta() {
  const META_TOKEN = cfg('meta_token') || META_TOKEN_FIXO, META_CONTA = String(cfg('meta_conta') || META_CONTA_FIXA).replace(/^act_/, '');
  if (!META_TOKEN || !META_CONTA) return { ok: false, erro: 'Meta não configurada' };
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
    if (r.error) { cfgSet('meta_erro', r.error.message); throw new Error('Meta: ' + r.error.message); }
    const d = (r.data && r.data[0]) || {};
    const conv = (d.actions || []).filter(a => /messaging_conversation_started/.test(a.action_type))
      .reduce((m, a) => Math.max(m, Number(a.value) || 0), 0);
    sh.getRange(linha, colMeta).setValue(Number(d.spend || 0));
    sh.getRange(linha, colConv).setValue(conv);
  });
  marcar('meta', 1);
  return { ok: true };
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
  if (novos.length) { gravar({ leads: novos }); marcar('muse', novos.length); }
  marcas.forEach(m => sh.getRange(m[0], 12).setValue(m[1]));
}

/* ------------------------------------------------------------------
 * OPCIONAL: leads de formulário (Lead Ads) da Meta, automático.
 * Só serve para anúncios com formulário instantâneo. Anúncio de WhatsApp não manda o lead
 * individual por aqui: esse chega pela Entrada Muse.
 * Preencha META_PAGE_TOKEN (token da página com leads_retrieval) e os IDs dos formulários.
 * ------------------------------------------------------------------ */
const META_PAGE_TOKEN_FIXO = '';
const META_FORMULARIOS_FIXOS = []; // ex.: ['1234567890']

function importarLeadAds() {
  const META_PAGE_TOKEN = cfg('meta_page_token') || META_PAGE_TOKEN_FIXO;
  const META_FORMULARIOS = String(cfg('meta_formularios') || META_FORMULARIOS_FIXOS.join(',')).split(',').map(x => x.trim()).filter(String);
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
  ScriptApp.newTrigger('atualizarMeta').timeBased().everyDays(1).atHour(6).inTimezone(TZ).create();
  cfgSet('automacoes', Utilities.formatDate(new Date(), TZ, 'dd/MM/yyyy HH:mm'));
  rodarCada5min();
}

function rodarCada5min() {
  importarEntradaMuse();
  try { importarLeadAds(); } catch (e) { console.warn(e); }
}


/* ------------------------------------------------------------------
 * CONFIGURAÇÕES (tela Configurações do painel)
 * Usuários ficam na aba "Usuários" (a senha é guardada só como hash, feito no Vercel).
 * Tokens e status ficam nas propriedades do script, fora da planilha.
 * ------------------------------------------------------------------ */
const props = () => PropertiesService.getScriptProperties();
function cfg(k) { return props().getProperty(k) || ''; }
function cfgSet(k, v) { if (v === '' || v == null) props().deleteProperty(k); else props().setProperty(k, String(v)); }
function marcar(fonte, n) {
  cfgSet(fonte + '_ultimo', Utilities.formatDate(new Date(), TZ, 'dd/MM/yyyy HH:mm'));
  cfgSet(fonte + '_total', Number(cfg(fonte + '_total') || 0) + (n || 0));
  if (fonte === 'meta') cfgSet('meta_erro', '');
}

const COLS_USU = ['Nome', 'Papel', 'Senha (hash)', 'Ativo', 'Criado em', 'Criado por', 'Usuário'];
function abaUsuarios() {
  const ss = planilha();
  let sh = ss.getSheetByName('Usuários');
  if (!sh) { sh = ss.insertSheet('Usuários'); sh.appendRow(COLS_USU); sh.setFrozenRows(1); }
  else if (sh.getRange(1, 7).getValue() !== 'Usuário') sh.getRange(1, 1, 1, COLS_USU.length).setValues([COLS_USU]);
  return sh;
}
// login: sem acento, minúsculo, só letras, números, ponto, hífen e _ ("Sr. João" -> "sr.joao")
function slugUsuario(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 40); }
function lerUsuarios() {
  const sh = abaUsuarios();
  if (sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, 7).getValues().map((r, i) => ({ linha: i + 2, nome: String(r[0]), papel: String(r[1] || 'ver'), hash: String(r[2]), ativo: r[3] !== false && String(r[3]).toLowerCase() !== 'não', criadoEm: r[4] instanceof Date ? Utilities.formatDate(r[4], TZ, 'dd/MM/yyyy') : String(r[4] || ''), criadoPor: String(r[5] || ''), usuario: slugUsuario(r[6]) || slugUsuario(r[0]).replace(/\./g, '') })).filter(u => u.nome);
}
const PAPEIS = ['admin', 'edita', 'ver'];

function novoSegredo(n) {
  const c = 'abcdefghjkmnpqrstuvwxyz23456789'; let s = '';
  for (let i = 0; i < (n || 6); i++) s += c[Math.floor(Math.random() * c.length)];
  return s;
}
function segredoWebhook() { let s = cfg('webhook_segredo'); if (!s) { s = novoSegredo(24); cfgSet('webhook_segredo', s); } return s; }

function acao(d) {
  const a = d.acao, por = String(d.por || '');
  if (a === 'usuarios.buscar') {
    const lista = lerUsuarios().filter(x => x.usuario === slugUsuario(d.usuario));
    const u = lista.find(x => x.ativo) || lista[0];
    return { usuario: u ? { linha: u.linha, nome: u.nome, usuario: u.usuario, papel: u.papel, hash: u.hash, ativo: u.ativo } : null };
  }
  if (a === 'config.ler') {
    const muse = PLANILHA_MUSE_ID ? 'https://docs.google.com/spreadsheets/d/' + PLANILHA_MUSE_ID + '/edit' : '';
    const st = f => ({ ultimo: cfg(f + '_ultimo'), total: Number(cfg(f + '_total') || 0) });
    return {
      usuarios: lerUsuarios().map(u => ({ linha: u.linha, nome: u.nome, usuario: u.usuario, papel: u.papel, ativo: u.ativo, criadoEm: u.criadoEm, criadoPor: u.criadoPor })),
      meta: Object.assign(st('meta'), { conta: cfg('meta_conta') || META_CONTA_FIXA, temToken: !!(cfg('meta_token') || META_TOKEN_FIXO), erro: cfg('meta_erro'),
        temPageToken: !!(cfg('meta_page_token') || META_PAGE_TOKEN_FIXO), formularios: cfg('meta_formularios') || META_FORMULARIOS_FIXOS.join(',') }),
      muse: Object.assign(st('muse'), { planilha: muse }),
      webhook: { segredo: segredoWebhook(), tintim: st('wh_tintim'), whatsapp: st('wh_whatsapp'), outro: st('wh_outro') },
      automacoes: cfg('automacoes'),
      planilha: planilha().getUrl()
    };
  }
  if (a === 'usuarios.criar') {
    const nome = String(d.nome || '').trim().slice(0, 60), papel = PAPEIS.indexOf(d.papel) >= 0 ? d.papel : 'ver', usuario = slugUsuario(d.usuario || nome);
    if (!nome) throw new Error('Informe o nome.');
    if (!usuario) throw new Error('Informe o usuário.');
    if (!d.hash) throw new Error('Senha ausente.');
    if (lerUsuarios().some(u => u.ativo && u.usuario === usuario)) throw new Error('Já existe um usuário ativo "' + usuario + '". Escolha outro.');
    abaUsuarios().appendRow([nome, papel, d.hash, 'sim', new Date(), por, usuario]);
    return { ok: true, usuario: usuario };
  }
  if (a === 'usuarios.editar') {
    const u = lerUsuarios().find(x => x.linha === Number(d.linha));
    if (!u) throw new Error('Usuário não encontrado.');
    const sh = abaUsuarios();
    if (d.ativo === true && !u.ativo && lerUsuarios().some(x => x.ativo && x.usuario === u.usuario)) throw new Error('Já existe outro usuário ativo "' + u.usuario + '".');
    if (d.papel && PAPEIS.indexOf(d.papel) >= 0) sh.getRange(u.linha, 2).setValue(d.papel);
    if (d.hash) sh.getRange(u.linha, 3).setValue(d.hash);
    if (d.ativo !== undefined) sh.getRange(u.linha, 4).setValue(d.ativo ? 'sim' : 'não');
    if (!String(sh.getRange(u.linha, 7).getValue())) sh.getRange(u.linha, 7).setValue(u.usuario);
    return { ok: true, usuario: u.usuario };
  }
  if (a === 'meta.salvar') {
    if (d.token !== undefined && d.token !== '') cfgSet('meta_token', d.token);
    if (d.conta !== undefined) cfgSet('meta_conta', String(d.conta).replace(/\D/g, ''));
    if (d.pageToken !== undefined && d.pageToken !== '') cfgSet('meta_page_token', d.pageToken);
    if (d.formularios !== undefined) cfgSet('meta_formularios', String(d.formularios).replace(/[^\d,]/g, ''));
    if (d.limpar) ['meta_token', 'meta_conta', 'meta_page_token', 'meta_formularios', 'meta_erro'].forEach(k => cfgSet(k, ''));
    return { ok: true };
  }
  if (a === 'meta.testar') {
    try { const r = atualizarMeta(); importarLeadAds(); return r; } catch (e) { return { ok: false, erro: String(e.message || e) }; }
  }
  if (a === 'muse.importar') { importarEntradaMuse(); return { ok: true, total: Number(cfg('muse_total') || 0) }; }
  if (a === 'automacoes.instalar') { instalarAutomacoes(); return { ok: true }; }
  if (a === 'webhook.novoSegredo') { cfgSet('webhook_segredo', novoSegredo(24)); return { ok: true }; }
  if (a === 'webhook') return receberWebhook(d);
  if (/^(orcamentos|precos)\./.test(a)) return acaoOrcamentos(d);
  throw new Error('Ação desconhecida: ' + a);
}

// Lead vindo de Tintim, Evolution, Stevo ou outra ferramenta (já normalizado pelo painel).
function receberWebhook(d) {
  if (!d.s || d.s !== cfg('webhook_segredo')) throw new Error('webhook sem permissão');
  const n = d.lead || {}, fonte = ['tintim', 'whatsapp'].indexOf(d.fonte) >= 0 ? d.fonte : 'outro';
  const chave = digitos(n.whatsapp).slice(-8);
  if (!chave) return { ok: true, ignorado: 'sem telefone' };
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  let existente;
  try { existente = listar().leads.find(l => digitos(l.whatsapp).slice(-8) === chave); } finally { lock.releaseLock(); }
  const agora = Utilities.formatDate(new Date(), TZ, 'dd/MM HH:mm');
  const rotulo = { tintim: 'Tintim', whatsapp: 'WhatsApp API', outro: 'Webhook' }[fonte] + ' · ' + agora;
  if (existente) {
    const mud = { linha: existente.linha };
    if (n.origem && (!existente.origem || existente.origem === 'Outro' || fonte === 'tintim')) mud.origem = n.origem;
    if (n.nome && !existente.nome) mud.nome = n.nome;
    if (n.campanha && String(existente.obs || '').indexOf(n.campanha) < 0) mud.obs = ((existente.obs ? existente.obs + ' | ' : '') + 'Campanha: ' + n.campanha).slice(0, 500);
    if (Object.keys(mud).length > 1) { mud.alteradoPor = rotulo; gravar({ leads: [mud] }); }
    marcar('wh_' + fonte, 0);
    return { ok: true, atualizado: existente.linha };
  }
  gravar({ leads: [{ nome: n.nome || '', whatsapp: n.whatsapp, origem: n.origem || '', etapa: '1 Lead',
    obs: [n.campanha ? 'Campanha: ' + n.campanha : '', n.texto ? 'Primeira mensagem: ' + n.texto : ''].filter(String).join(' | ').slice(0, 500), alteradoPor: rotulo }] });
  marcar('wh_' + fonte, 1);
  return { ok: true, criado: true };
}


/* ------------------------------------------------------------------
 * ORÇAMENTOS (tela /orcamentos do painel)
 * Aba "Orçamentos": um orçamento por linha (itens em texto e em JSON).
 * Aba "Tabela de preços": valor sugerido por tipo + serviço.
 * Todo orçamento salvo cria ou atualiza o lead no funil (aba Leads), achando pelo WhatsApp.
 * As abas são criadas sozinhas na primeira vez que a tela abre.
 * ------------------------------------------------------------------ */
const COLS_ORC = ['Número', 'Data', 'Situação', 'Entregue', 'Cliente', 'WhatsApp', 'CPF/CNPJ', 'Endereço', 'Colaborador', 'Origem',
  'Itens', 'Total (R$)', 'Se comprasse novo (R$)', 'Prazo (dias úteis)', 'Garantia (dias)', 'Validade (dias)', 'Observação',
  'Motivo (não fechou)', 'Enviado em', 'Linha do lead', 'Itens (JSON)', 'Criado por', 'Atualizado', 'ID'];
const CH_ORC = ['numero', 'data', 'status', 'entregue', 'nome', 'tel', 'doc', 'end', 'colab', 'origem',
  'itensTexto', 'tot', 'novo', 'prazo', 'gar', 'valid', 'obs', 'motivo', 'enviado', 'linhaLead', 'itensJson', 'criadoPor', 'atualizado', 'id'];
const SITUACOES = ['Sem resposta', 'Fechado', 'Não fechou'];
const COLS_PRECO = ['Tipo', 'Serviço', 'Detalhe', 'Preço (R$)'];
// Ponto de partida: preços do site da JRM e do app de orçamentos. Ajustáveis na tela Orçamentos > Tabela de preços.
const PRECOS_INICIAIS = [
  ['ERGONÔMICA NR17', 'reforma completa', '', 320], ['ERGONÔMICA NR17', 'mecanismo e tapeçaria', 'Tapeçaria completa + pistão + rodízio', 320],
  ['PRESIDENTE', 'reforma completa', '', 450], ['DIRETOR', 'reforma completa', '', 250], ['DIRETOR', 'troca de peça', 'Troca de pistão', 120],
  ['CAIXA', 'reforma completa', '', 300], ['COSTURA', 'reforma completa', '', 300], ['SECRETÁRIA', 'reforma completa', 'Com braço', 220],
  ['SECRETÁRIA', 'tapeçaria', 'Sem braço', 180], ['SECRETÁRIA', 'venda (produto do estoque)', 'Produto do estoque, pronta entrega', 220],
  ['DIGITADOR', 'reforma completa', 'Reforma completa', 220], ['FIXA TECIDO', 'reforma completa', '', 120]
];

function abaCriada(nome, cols, semente) {
  const ss = planilha();
  let sh = ss.getSheetByName(nome);
  if (!sh) {
    sh = ss.insertSheet(nome); sh.appendRow(cols); sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, cols.length).setFontWeight('bold');
    if (semente && semente.length) sh.getRange(2, 1, semente.length, cols.length).setValues(semente);
  }
  return sh;
}

function lerPrecos() {
  const sh = abaCriada('Tabela de preços', COLS_PRECO, PRECOS_INICIAIS);
  if (sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, 4).getValues().map((r, i) => ({ linha: i + 2, tipo: String(r[0] || ''), serv: String(r[1] || ''), det: String(r[2] || ''), val: Number(r[3]) || 0 }))
    .filter(x => x.tipo);
}

function lerOrcamentos() {
  const sh = abaCriada('Orçamentos', COLS_ORC);
  if (sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, COLS_ORC.length).getValues().map((r, i) => {
    const o = { linhaOrc: i + 2 };
    CH_ORC.forEach((k, j) => { const v = r[j]; o[k] = v instanceof Date ? Utilities.formatDate(v, TZ, k === 'atualizado' ? "yyyy-MM-dd'T'HH:mm" : 'yyyy-MM-dd') : v; });
    try { o.itens = JSON.parse(o.itensJson || '[]'); } catch (e) { o.itens = []; }
    delete o.itensJson;
    o.entregue = o.entregue === true || String(o.entregue).toLowerCase() === 'sim';
    o.numero = String(o.numero);
    return o;
  }).filter(o => o.id);
}

const numBR = v => { if (typeof v === 'number') return v; const n = Number(String(v == null ? '' : v).replace(',', '.')); return isNaN(n) ? 0 : n; };
const rankEtapa = e => { const m = String(e || '').match(/^(\d) /); return m ? Number(m[1]) : 0; };
const NAO_CADEIRA = /MESA|GAVETEIRO|ARMÁRIO|ARQUIVO|PRATELEIRA|ESTANTE|COPEIRA|BALCÃO/i;

// Etapa do funil que o orçamento representa. O lead nunca volta de etapa.
function etapaDoOrcamento(o) {
  if (o.status === 'Fechado') return o.entregue ? '6 Entregue e pago' : '5 Fechado';
  if (o.status === 'Não fechou') return 'Perdido';
  return '4 Orçamento enviado';
}

function sincronizarLead(o, por) {
  const chave = digitos(o.tel).slice(-8);
  const leads = listar().leads;
  let lead = null;
  if (Number(o.linhaLead) >= 2) lead = leads.find(l => l.linha === Number(o.linhaLead) && (!chave || digitos(l.whatsapp).slice(-8) === chave || !l.whatsapp)) || null;
  if (!lead && chave) lead = leads.find(l => digitos(l.whatsapp).slice(-8) === chave) || null;
  if (!lead && !chave && o.nome) lead = leads.find(l => String(l.nome || '').trim().toLowerCase() === String(o.nome).trim().toLowerCase()) || null;
  const itens = o.itens || [];
  const cadeiras = itens.filter(it => !NAO_CADEIRA.test(it.tipo) && !/entrega/i.test(it.serv));
  const qtd = cadeiras.reduce((s, it) => s + (Number(it.qtd) || 0), 0);
  const resumo = itens.filter(it => !/entrega/i.test(it.serv)).map(it => (Number(it.qtd) > 1 ? it.qtd + 'x ' : '') + String(it.tipo || '').toLowerCase()).join(', ').slice(0, 200);
  const soVenda = itens.length && itens.every(it => /venda|entrega/i.test(it.serv));
  const alvo = etapaDoOrcamento(o);
  const tipoCli = digitos(o.doc).length === 14 ? 'Empresa' : (digitos(o.doc).length === 11 ? 'Pessoa física' : '');
  const ref = 'Orçamento ' + o.numero;
  const mud = {};
  if (!lead) {
    Object.assign(mud, { nome: o.nome, whatsapp: digitos(o.tel), origem: o.origem || '', interesse: soVenda ? 'Compra' : 'Reforma',
      cadeiras: resumo, qtd: qtd || '', cliente: tipoCli, cidade: cidadeDoEndereco(o.end), atendente: o.colab || '',
      etapa: alvo === 'Perdido' ? 'Perdido' : alvo, dataEntrada: o.data, dataOrcamento: o.data, valorOrcamento: o.tot, obs: ref });
    if (rankEtapa(alvo) >= 5) Object.assign(mud, { valorFechado: o.tot, dataFechamento: hojeTxt() });
    if (alvo === 'Perdido') Object.assign(mud, { parouEm: '4 Orçamento enviado', motivo: o.motivo || '' });
  } else {
    const atual = lead.etapa || '1 Lead', ra = rankEtapa(atual), rn = rankEtapa(alvo);
    mud.linha = lead.linha;
    mud.valorOrcamento = o.tot;
    if (!lead.dataOrcamento) mud.dataOrcamento = o.data;
    if (resumo) mud.cadeiras = resumo;
    if (qtd) mud.qtd = qtd;
    if (!lead.nome && o.nome) mud.nome = o.nome;
    if (!lead.whatsapp && o.tel) mud.whatsapp = digitos(o.tel);
    if (!lead.origem && o.origem) mud.origem = o.origem;
    if (!lead.cidade && o.end) mud.cidade = cidadeDoEndereco(o.end);
    if (!lead.interesse) mud.interesse = soVenda ? 'Compra' : 'Reforma';
    if (!lead.cliente && tipoCli) mud.cliente = tipoCli;
    if (!lead.atendente && o.colab) mud.atendente = o.colab;
    if (String(lead.obs || '').indexOf(ref) < 0) mud.obs = ((lead.obs ? lead.obs + ' | ' : '') + ref).slice(0, 500);
    if (alvo === 'Perdido') {
      if (ra <= 4 && atual !== 'Perdido') Object.assign(mud, { etapa: 'Perdido', parouEm: ra ? atual : '4 Orçamento enviado', motivo: o.motivo || lead.motivo || '' });
    } else if (rn > ra || atual === 'Perdido') {
      mud.etapa = alvo;
    }
    if (rn >= 5 && rankEtapa(mud.etapa || atual) >= 5) { mud.valorFechado = o.tot; if (!lead.dataFechamento) mud.dataFechamento = hojeTxt(); }
  }
  mud.alteradoPor = ref + ' · ' + por;
  const r = gravar({ leads: [mud] });
  return { linha: r.linhas[0], novo: !lead, etapa: mud.etapa || (lead && lead.etapa) || '' };
}
const hojeTxt = () => Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
function cidadeDoEndereco(end) {
  const s = String(end || '');
  const m = s.match(/(Bauru|Jaú|Jau|Ibitinga|Agudos|Pederneiras|Lençóis Paulista|Piratininga|Botucatu|Marília|Marilia|Arealva|Duartina)/i);
  if (m) return m[1];
  const p = s.split(/[,\-–\/]/).map(x => x.trim()).filter(String);
  return p.length > 1 ? p[p.length - 1].replace(/\bSP\b/i, '').trim().slice(0, 40) : '';
}

function limparOrcamento(e) {
  const itens = (Array.isArray(e.itens) ? e.itens : []).slice(0, 80).map(it => ({
    tipo: String(it.tipo || '').slice(0, 60), serv: String(it.serv || '').slice(0, 60), det: String(it.det || '').slice(0, 200),
    qtd: Math.max(1, Math.round(numBR(it.qtd)) || 1), val: Math.max(0, numBR(it.val))
  })).filter(it => it.tipo);
  const tot = Math.round(itens.reduce((s, it) => s + it.qtd * it.val, 0) * 100) / 100;
  return {
    id: String(e.id || '').slice(0, 60), numero: String(e.numero || '').slice(0, 30), data: String(e.data || hojeTxt()).slice(0, 10),
    status: SITUACOES.indexOf(e.status) >= 0 ? e.status : 'Sem resposta', entregue: !!e.entregue,
    nome: String(e.nome || '').trim().slice(0, 120), tel: String(e.tel || '').slice(0, 30), doc: String(e.doc || '').slice(0, 30),
    end: String(e.end || '').slice(0, 200), colab: String(e.colab || '').slice(0, 60), origem: String(e.origem || '').slice(0, 60),
    itens: itens, tot: tot, novo: Math.max(0, numBR(e.novo)) || '', prazo: Math.max(1, Math.round(numBR(e.prazo)) || 1),
    gar: Math.max(0, Math.round(numBR(e.gar))), valid: Math.max(1, Math.round(numBR(e.valid)) || 7), obs: String(e.obs || '').slice(0, 800),
    motivo: String(e.motivo || '').slice(0, 60), enviado: String(e.enviado || '').slice(0, 10), linhaLead: Number(e.linhaLead) || ''
  };
}

function salvarOrcamento(d) {
  const por = String(d.por || '');
  const o = limparOrcamento(d.orcamento || {});
  if (!o.nome) throw new Error('Preencha o nome do cliente.');
  if (!o.itens.length) throw new Error('Adicione pelo menos um item.');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  let linhaOrc;
  try {
    const sh = abaCriada('Orçamentos', COLS_ORC);
    const lista = lerOrcamentos();
    const existente = o.id ? lista.find(x => x.id === o.id) : null;
    if (existente) {
      linhaOrc = existente.linhaOrc; o.numero = existente.numero; o.criadoPor = existente.criadoPor;
      if (!o.linhaLead) o.linhaLead = existente.linhaLead || '';
      if (!o.enviado) o.enviado = existente.enviado || '';
    } else {
      if (!o.id) o.id = Utilities.getUuid();
      const ano = o.data.slice(0, 4);
      if (!o.numero || lista.some(x => x.numero === o.numero)) {
        const seq = lista.reduce((m, x) => { const p = String(x.numero).match(/ORC-(\d{4})-(\d+)/); return p && p[1] === ano ? Math.max(m, Number(p[2])) : m; }, 0);
        o.numero = 'ORC-' + ano + '-' + String(seq + 1).padStart(4, '0');
      }
      o.criadoPor = por; linhaOrc = Math.max(sh.getLastRow(), 1) + 1;
    }
    o.atualizado = new Date();
    o.itensTexto = o.itens.map(it => it.qtd + 'x ' + it.tipo + ' — ' + it.serv + (it.det ? ' (' + it.det + ')' : '') + ': R$ ' + (it.qtd * it.val).toFixed(2).replace('.', ',')).join('\n').slice(0, 5000);
    o.itensJson = JSON.stringify(o.itens);
    const linha = CH_ORC.map(k => {
      if (k === 'data') return new Date(o.data + 'T12:00:00');
      if (k === 'entregue') return o.entregue ? 'sim' : 'não';
      return o[k] === undefined ? '' : o[k];
    });
    sh.getRange(linhaOrc, 1, 1, 1).setNumberFormat('@');
    sh.getRange(linhaOrc, 1, 1, COLS_ORC.length).setValues([linha]);
  } finally { lock.releaseLock(); }
  let lead = null;
  if (!d.semLead) {
    try {
      lead = sincronizarLead(o, por);
      if (lead && lead.linha && Number(o.linhaLead) !== lead.linha) abaCriada('Orçamentos', COLS_ORC).getRange(linhaOrc, CH_ORC.indexOf('linhaLead') + 1).setValue(lead.linha);
    } catch (err) { lead = { erro: String(err && err.message || err) }; }
  }
  return { ok: true, id: o.id, numero: o.numero, lead: lead };
}

function acaoOrcamentos(d) {
  const a = d.acao, por = String(d.por || '');
  if (a === 'orcamentos.listar') {
    return { orcamentos: lerOrcamentos(), precos: lerPrecos(), meta: Number(cfg('orc_meta') || 0),
      leads: listar().leads.filter(l => l.nome || l.whatsapp).map(l => ({ linha: l.linha, nome: l.nome, whatsapp: l.whatsapp, cidade: l.cidade, origem: l.origem, etapa: l.etapa, atendente: l.atendente })) };
  }
  if (a === 'orcamentos.salvar') return salvarOrcamento(d);
  if (a === 'orcamentos.situacao') {
    const o = lerOrcamentos().find(x => x.id === d.id);
    if (!o) throw new Error('Orçamento não encontrado.');
    if (d.status !== undefined) o.status = d.status;
    if (d.entregue !== undefined) o.entregue = !!d.entregue;
    if (d.motivo !== undefined) o.motivo = d.motivo;
    if (d.enviado) o.enviado = hojeTxt();
    return salvarOrcamento({ por: por, orcamento: o, semLead: !!d.semLead });
  }
  if (a === 'orcamentos.excluir') {
    const lock = LockService.getScriptLock(); lock.waitLock(20000);
    try {
      const o = lerOrcamentos().find(x => x.id === d.id);
      if (!o) throw new Error('Orçamento não encontrado.');
      const sh = abaCriada('Orçamentos', COLS_ORC);
      const lixo = abaCriada('Orçamentos excluídos', ['Excluído em', 'Excluído por'].concat(COLS_ORC));
      lixo.appendRow([new Date(), por].concat(sh.getRange(o.linhaOrc, 1, 1, COLS_ORC.length).getValues()[0]));
      sh.deleteRow(o.linhaOrc);
      return { ok: true };
    } finally { lock.releaseLock(); }
  }
  if (a === 'orcamentos.importar') {
    // Orçamentos do app antigo (cópia de segurança). Mantém número e situação; o funil só recebe se pedir.
    const ids = new Set(lerOrcamentos().map(x => x.id));
    let n = 0, pulados = 0, erros = 0;
    (d.orcamentos || []).slice(0, 500).forEach(o => {
      if (o.id && ids.has(o.id)) { pulados++; return; }
      try { salvarOrcamento({ por: por, orcamento: o, semLead: !d.lancarLeads }); n++; } catch (e) { erros++; }
    });
    return { ok: true, importados: n, jaExistiam: pulados, erros: erros };
  }
  if (a === 'orcamentos.meta') { cfgSet('orc_meta', Math.max(0, numBR(d.meta)) || ''); return { ok: true }; }
  if (a === 'precos.salvar') {
    const sh = abaCriada('Tabela de preços', COLS_PRECO, PRECOS_INICIAIS);
    const p = d.preco || {};
    const linha = [String(p.tipo || '').slice(0, 60), String(p.serv || '').slice(0, 60), String(p.det || '').slice(0, 200), Math.max(0, numBR(p.val))];
    if (!linha[0]) throw new Error('Informe o tipo.');
    const n = Number(p.linha);
    if (p.excluir && n >= 2) { sh.deleteRow(n); return { ok: true }; }
    if (n >= 2 && n <= sh.getLastRow()) sh.getRange(n, 1, 1, 4).setValues([linha]);
    else sh.appendRow(linha);
    return { ok: true };
  }
  throw new Error('Ação desconhecida: ' + a);
}
