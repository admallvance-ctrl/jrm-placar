# Placar comercial + Funil de leads (modelo Grupo Allvance, Vercel)

- `/` Placar: funil, conversões, faturamento, investimento, retorno, origem, atendentes. Lê a aba "Dados do painel" publicada como CSV.
- `/leads` Funil de leads: uma coluna por etapa, ficha de cada cliente, novo lead, botão de WhatsApp e importação do relatório do Muse. Lê e grava a aba "Leads" pelo script da planilha.
- `/orcamentos` Orçamentos (veio do app jrmoveis.netlify.app): monta o orçamento por tipo de cadeira/móvel + serviço, sugere o valor (tabela de preços ou último orçamento igual), gera a folha com a logo da JRM, PDF e mensagem pronta no WhatsApp. Lista de orçamentos (sem resposta, na bancada, entregue, não fechou), controle do mês com meta e tabela de preços. **Todo orçamento salvo cria ou atualiza o lead no funil** pelo WhatsApp: Sem resposta = Orçamento enviado, Fechou = Fechado, Entregue = Entregue e pago, Não fechou = Perdido (com motivo). O lead nunca volta de etapa.
- `/config` Configurações (só administradores): criar usuários com usuário e senha, trocar acesso, redefinir senha, desativar; ligar Meta Ads, Muse, Tintim e WhatsApp API (Evolution, Stevo).
- Prévia sem dados reais: `/?demo=1`, `/leads?demo=1`, `/orcamentos?demo=1` e `/config?demo=1`.

## Variáveis no Vercel (Settings > Environment Variables)
| Variável | O que é |
|---|---|
| `PLANILHA_CSV_URL` | Link CSV da aba "Dados do painel" (Arquivo > Compartilhar > Publicar na Web, só essa aba) |
| `ACESSOS` | Acessos fixos de emergência, que não dependem da planilha (deixe só a Allvance como `admin`). Formato `Nome:senha:papel` (o usuário vira o nome sem acento, espaço e ponto: `Allvance` → `allvance`, `Sr. João` → `srjoao`) ou `Nome:usuario:senha:papel`. Separe por `;`. Papel `admin` abre Configurações; `edita` move e edita leads; `ver` só visualiza. As demais pessoas são criadas na tela Configurações |
| `SESSAO_SEGREDO` | Opcional: texto longo e aleatório que assina as sessões. Se não existir, usa o `APPS_SCRIPT_TOKEN`. Trocar desconecta todo mundo |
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

## Acesso
Um link só para todo mundo: `https://SEU-PROJETO.vercel.app`. Cada pessoa entra com **usuário e senha** próprios; a sessão fica salva no aparelho por 30 dias. O nome aparece no canto, com os botões **Trocar senha** e **Sair**.
- **Criar:** Configurações > Usuários > Nome, Usuário, Senha (em branco gera uma) e Acesso. A senha aparece uma vez, com o botão "Copiar mensagem" pronto para mandar no WhatsApp.
- **Esqueceu a senha:** o administrador clica em **Redefinir senha**. A senha antiga e as sessões abertas param de valer em até 1 minuto.
- **Tirar o acesso:** **Desativar** (vale em até 1 minuto). Quem está em `ACESSOS` só sai apagando de lá e fazendo Redeploy.
- A senha é guardada na aba "Usuários" só como hash (scrypt, feito no Vercel): nem a planilha mostra a senha. Usuários antigos, criados com código, entram com o nome sem acento como usuário e o código antigo como senha, até alguém redefinir.
- Links antigos com `?k=código` não entram mais sozinhos. 8 senhas erradas seguidas bloqueiam novas tentativas por 10 minutos.

## Webhooks (Tintim, Evolution, Stevo)
A tela Configurações mostra as URLs prontas: `/api/webhook?fonte=tintim&s=SEGREDO` e `/api/webhook?fonte=whatsapp&s=SEGREDO`.
- Tintim: Informações do Cliente > Webhooks (plano Escala), eventos `lead.create` e `lead_source.update`.
- Evolution: webhook da instância, evento `MESSAGES_UPSERT`. Stevo ou outra: webhook de mensagens recebidas.
Telefone que já está no funil não duplica: o lead existente ganha a origem/campanha. Mensagens de grupo e enviadas pela loja são ignoradas. "Gerar novo segredo" invalida as URLs antigas.

## Origens
Pagas: Anúncio Meta, Anúncio Google. Orgânicas: Facebook Marketplace, OLX / outros portais, Instagram orgânico, Site / Google orgânico. Relacionamento: Indicação, Cliente antigo, Passou na loja. O placar mostra também o total por tipo de canal.

## Automações (entrada de leads sem digitar)
Rode uma vez, no Apps Script, a função `instalarAutomacoes` (Executar > autorizar). Ela cria:
- **A cada 5 min:** leva para o funil as linhas novas da planilha "JRM - Entrada Muse" (o Muse escreve lá pelo conector Google Planilhas) e, se configurado, os leads de formulário do Meta Lead Ads. Telefone repetido não entra de novo.
- **Todo dia às 6h:** investimento e conversas da Meta na aba Investimento (se `META_TOKEN` e `META_CONTA` estiverem preenchidos).
O funil no navegador se atualiza sozinho a cada minuto.

A planilha "JRM - Entrada Muse" é separada do placar de propósito: a conta Google ligada ao Muse recebe acesso só a ela.

## Meta (opcional)
O fim do `Codigo.gs` tem a função `atualizarMeta`, que preenche sozinha o investimento semanal e as conversas iniciadas pelos anúncios na aba Investimento. Precisa de um token de usuário do sistema com `ads_read` e do número da conta de anúncios. Instruções no próprio arquivo.

## Usar em outro cliente
Copie a planilha (Arquivo > Fazer uma cópia), ajuste as listas de origem e atendentes (nos menus da aba Leads e em `leads.html`), instale o script na cópia, publique a aba "Dados do painel" e crie outro projeto no Vercel com este código, trocando só as variáveis.

## Orçamentos
- Ficam na planilha do placar, abas **Orçamentos** (um por linha, com os itens) e **Tabela de preços**. As duas são criadas sozinhas na primeira vez que alguém abre `/orcamentos` (depois de colar o `Codigo.gs` novo e publicar uma Nova versão do script).
- Excluir um orçamento guarda uma cópia na aba "Orçamentos excluídos". O lead continua no funil.
- Numeração: `ORC-ANO-0001`, continuando do maior número do ano (os importados mantêm o número original).
- Orçamentos antigos do app no Netlify ficavam só no aparelho. Para trazer: no app antigo, Controle > Copiar cópia de segurança; no painel, Orçamentos > Controle do mês > "Trazer orçamentos do app antigo", colar e importar (os 4 de exemplo do app ficam de fora; dá para lançar também no funil).
- Quem tem acesso `ver` só consulta; `edita` e `admin` criam e mudam orçamentos.
