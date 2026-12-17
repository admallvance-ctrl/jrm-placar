# Painel do placar comercial (modelo Grupo Allvance, Vercel)

Página única (`index.html`) + uma função (`api/placar.js`) que lê a aba **Dados do painel** da planilha "JRM - Placar comercial" e entrega os números ao painel. Sem banco de dados e sem dependências.

Prévia com dados de exemplo: abra `index.html?demo=1` depois do deploy.

## 1. Publicar a aba de dados da planilha
1. Na planilha, Arquivo > Compartilhar > Publicar na Web.
2. Em "Link", escolha a aba **Dados do painel** e o formato **Valores separados por vírgula (.csv)**. Publicar.
3. Copie o link. Ele só expõe os números agregados dessa aba (sem nomes nem telefones) e fica guardado no Vercel, fora da página.

## 2. Subir no Vercel (mesma conta da Allvance, projeto novo)
Opção A, pelo GitHub: suba esta pasta num repositório privado, depois no Vercel: Add New > Project > importe o repositório. Framework: "Other". Sem build command.
Opção B, pelo terminal: dentro desta pasta, `npx vercel` e depois `npx vercel --prod`.

## 3. Variáveis de ambiente (Project > Settings > Environment Variables)
- `PLANILHA_CSV_URL`: o link CSV do passo 1.
- `PAINEL_CHAVE`: uma senha para o link, por exemplo `jrm-` seguido de letras aleatórias.
- `CLIENTE_NOME`: o nome que aparece no topo, por exemplo `JRM Reformadora`.
- `CLIENTE_LOGO` (opcional): o logo do cliente. Coloque o arquivo em `assets/cliente.png` e use `/assets/cliente.png`.
Depois de salvar, faça um Redeploy.

## 4. Link para o Sr. João e para a equipe
`https://<nome-do-projeto>.vercel.app/?k=<PAINEL_CHAVE>`
Os números atualizam sozinhos. O Google leva até 5 minutos para refletir uma mudança da planilha no link publicado.

## Usar em outro cliente
Copie a planilha (Arquivo > Fazer uma cópia), ajuste as listas de origem e atendentes, publique a aba "Dados do painel" e crie outro projeto no Vercel com este mesmo código, trocando só as variáveis.
