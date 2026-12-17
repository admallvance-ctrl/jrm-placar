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
const ABA = 'Leads';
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
  const sh = SpreadsheetApp.getActive().getSheetByName(ABA);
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
    const sh = SpreadsheetApp.getActive().getSheetByName(ABA);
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
  try { return saida(gravar(dados)); } catch (err) { return saida({ erro: String(err) }); }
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
  const sh = SpreadsheetApp.getActive().getSheetByName('Investimento');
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
