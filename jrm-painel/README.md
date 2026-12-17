# Placar comercial + Funil de leads (modelo Grupo Allvance, Vercel)

- `/` Placar: funil, conversões, faturamento, investimento, retorno, origem, atendentes. Lê a aba "Dados do painel" publicada como CSV.
- `/leads` Funil de leads: uma coluna por etapa, ficha de cada cliente, novo lead, botão de WhatsApp e importação do relatório do Muse. Lê e grava a aba "Leads" pelo script da planilha.
- Prévia sem dados reais: `/?demo=1` e `/leads?demo=1`.

## Variáveis no Vercel (Settings > Environment Variables)
| Variável | O que é |
|---|---|
| `PLANILHA_CSV_URL` | Link CSV da aba "Dados do painel" (Arquivo > Compartilhar > Publicar na Web, só essa aba) |
| `PAINEL_CHAVE` | Senha de visualização (dono): vê placar e funil, não edita |
| `VENDEDOR_CHAVE` | Senha dos vendedores: vê e edita o funil |
| `APPS_SCRIPT_URL` | URL do app da Web do script da planilha (termina em /exec) |
| `APPS_SCRIPT_TOKEN` | A mesma senha colocada no TOKEN do script |
| `CLIENTE_NOME` | Nome no topo, ex.: JRM Reformadora |
| `CLIENTE_LOGO` | Opcional: `/assets/cliente.png` |

Depois de mudar variáveis, faça um Redeploy.

## Instalar o script da planilha (uma vez)
1. Na planilha: Extensões > Apps Script. Apague o conteúdo e cole `apps-script/Codigo.gs`.
2. Troque `TROQUE-POR-UMA-SENHA-LONGA` pelo mesmo valor de `APPS_SCRIPT_TOKEN`. Salve.
3. Implantar > Nova implantação > engrenagem > App da Web. Executar como: Eu. Quem pode acessar: Qualquer pessoa. Implantar, autorizar com a conta dona da planilha.
4. Copie a URL do app da Web para `APPS_SCRIPT_URL`.
Se mudar o script depois: Implantar > Gerenciar implantações > editar > Nova versão (a URL continua a mesma).

## Links
- Vendedores: `https://SEU-PROJETO.vercel.app/leads?k=VENDEDOR_CHAVE`
- Dono: `https://SEU-PROJETO.vercel.app/?k=PAINEL_CHAVE`

## Meta (opcional)
O fim do `Codigo.gs` tem a função `atualizarMeta`, que preenche sozinha o investimento semanal e as conversas iniciadas pelos anúncios na aba Investimento. Precisa de um token de usuário do sistema com `ads_read` e do número da conta de anúncios. Instruções no próprio arquivo.

## Usar em outro cliente
Copie a planilha (Arquivo > Fazer uma cópia), ajuste as listas de origem e atendentes (nos menus da aba Leads e em `leads.html`), instale o script na cópia, publique a aba "Dados do painel" e crie outro projeto no Vercel com este código, trocando só as variáveis.
