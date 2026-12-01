# Metas & faturamento: visão geral compacta, check direto e aviso de meta batida

## O que muda na tela

1. **Abre sempre em "Este mês"**
   - O seletor passa a mostrar "Este mês" e "Mês passado" no topo, seguidos dos meses anteriores.
   - A tela deixa de lembrar o mês escolhido da última vez: toda vez que abrir, começa em "Este mês".

2. **Ordem padrão: mais próximas de bater a meta**
   - Primeiro quem ainda não bateu, do percentual mais avançado para o menor.
   - Depois quem já bateu a meta (em outra cor).
   - Por último quem está sem meta ou sem faturamento.
   - Outras ordens disponíveis: maior faturamento, quanto falta em R$, nome, falta dar check.

3. **Filtros melhores**
   - Faixa da meta, em pílulas com a quantidade de clientes em cada uma: Todas · Já bateu · Falta até 5% · até 10% · até 20% · até 50% · Mais de 50% · Sem meta.
   - Consultor, check (falta dar / já dado) e busca continuam, numa única linha junto com mês e ordem.
   - Botão "Limpar filtros" quando houver algum aplicado.

4. **Lista compacta no lugar dos cartões grandes**
   - Uma linha por cliente: foto (ou iniciais), nome e consultora, barra fina com o percentual, faturamento / meta, quanto falta, e as ações à direita.
   - Quem bateu a meta fica com a linha e a barra em verde; quem está a até 10% ganha destaque dourado; o restante fica neutro.
   - Matriz e filiais abrem ao clicar na linha, sem ocupar espaço quando fechadas.
   - Mais clientes por página, para dar a visão de cima.
   - O resumo do topo (faturamento, metas batidas, checks) vira uma faixa fina de uma linha.

5. **Botão "Expandir"**
   - Abre só a lista em tela cheia (filtros + linhas), sem menu lateral nem o resto da página, para ir dando os checks. "Recolher" ou Esc volta ao normal.

6. **Check direto na linha**
   - Cada linha tem um botão de check: um clique registra, sem abrir o RoyZapp. Aparece um aviso com "Desfazer" por alguns segundos, para o caso de clique errado.
   - O ícone de conversa continua ao lado para quem quiser abrir o RoyZapp por cima, como hoje.
   - O check direto grava o mesmo registro que a confirmação pelo RoyZapp já grava hoje (um por cliente por mês), então ele também conta como contato com o cliente nos Checkpoints quinzenais.

7. **Histórico discreto de checks**
   - Depois do check, a linha mostra em texto pequeno "Nome · 01/12 11:02".
   - Um ícone pequeno de relógio abre a linha do tempo daquele cliente: mês de referência, quem deu o check, dia e horário, e se foi direto ou pelo RoyZapp.

8. **Textos**
   - Sai "Aguardando dados do Clínica Ryka", "Faturamento indisponível" e "Sem dados importados". No lugar fica um traço discreto ou "Sem meta", sem cara de erro.

## Avisos de meta

Dois avisos, sempre sobre o mês atual e só para clientes com contrato ativo:

- **Meta batida**: "Fulana bateu a meta de dezembro — R$ X de R$ Y".
- **Perto da meta**: "Fulana está a 10% da meta de dezembro — faltam R$ Z", para agir antes do fim do mês.

Quem recebe:

- A consultora responsável pela cliente.
- O gestor de CS (as pessoas escolhidas na configuração abaixo). Se a consultora também for gestora, recebe um aviso só.

Regras:

- Chegam no sino e no celular, com link para a tela de Metas & faturamento.
- Um aviso de cada tipo por cliente por mês, mesmo que o valor continue subindo. Se a cliente passar direto de longe para meta batida, chega só o de meta batida.
- Clientes sem meta informada não geram aviso.
- Histórico de meses antigos que chegar depois não dispara nada, e o que já está batido ou perto hoje, antes da mudança, não gera aviso retroativo.

## Configuração dos avisos do CS

Um botão discreto de engrenagem no topo de Metas & faturamento abre uma janela "Avisos de metas" (o mesmo bloco aparece nas preferências de notificações, dentro da engrenagem do sino, para quem é do CS):

- Ligar/desligar "Meta batida" para consultoras e para gestores, separadamente.
- Ligar/desligar "Perto da meta" para consultoras e para gestores, separadamente.
- Quanto falta para avisar "perto da meta": 5%, 10% (padrão), 20% ou 50%.
- Quem recebe como gestor de CS: lista de pessoas da equipe para marcar (começa vazia; enquanto ninguém for escolhido, só as consultoras recebem).

Todos do CS enxergam a configuração; só gestores e administradores conseguem alterar.

## Detalhes técnicos

- `src/lib/cs/clinicGoalMetrics.ts`: funções puras para faixa (`reached`, `≤5`, `≤10`, `≤20`, `≤50`, `>50`, `sem meta`) e para a ordenação padrão; testes novos em `clinicGoalMetrics.test.ts` com os limites 5/10/20/50 e a ordem pedida.
- `src/hooks/useCsClinicGoals.ts`: incluir `logo_url` na leitura de clientes; trazer todos os checks de meta (marcador de qualquer mês) com `user_id`, `happened_at`, `channel`, e os nomes via `users`; expor histórico por cliente. Mês deixa de usar `usePersistedFilter`.
- `src/components/client/CsClinicGoalsPanel.tsx`: reescrito como lista densa; subcomponentes para linha, pílulas de faixa e popover de histórico; modo expandido como camada fixa sobre a tela (portal), mantendo paginação e o `CsGoalContactSheet` existente.
- Check direto: `useCreateCheckin` com o mesmo marcador do mês e `channel` diferente de `whatsapp` para distinguir a origem no histórico. "Desfazer" apaga o próprio registro recém-criado; primeiro passo da implementação é confirmar que a regra de acesso de `client_checkins` permite ao autor apagar — se não permitir, o desfazer fica de fora e aviso.
- Configuração: nova tabela `cs_goal_notification_settings` (uma linha por conta: quatro liga/desliga, `near_percent` padrão 10, `manager_user_ids`), com grants e RLS — leitura para a conta, escrita só para quem passa em `is_cs_process_editor` (admin, head, gestor, leader). Tabela separada porque `account_settings` hoje pode ser alterada por qualquer pessoa da conta. Sem linha = padrões (consultoras ligadas, gestores sem destinatário).
- Notificação: função + gatilho `AFTER INSERT OR UPDATE` em `client_ryka_stats` (fonte `clinica_ryka`, `period_month` = mês atual em America/Sao_Paulo, `raw_payload.version = 1`, `goal_brl > 0`, cliente com contrato ativo). Cruza o limiar quando o valor novo atinge a meta (ou a faixa "perto") e o anterior não atingia. Insere em `notifications` para `clients.responsible_user_id` e para `manager_user_ids`, sem repetir a mesma pessoa, com `type` `cs_goal_reached` / `cs_goal_near`, `source_type` correspondente, `source_id = client_id`, `sector_id = 'operacoes'`; deduplicação por pessoa + tipo + cliente + mês. O push sai pelo gatilho já existente em `notifications`. A "TV Escritório" fica fora da lista de gestores.
- Tela de configuração: `CsGoalNotificationSettingsDialog` reutilizado no painel e em `PushNotificationPreferences`; lista de pessoas pela mesma fonte de equipe já usada no CS.
- Teste da regra dos avisos: limiares (bateu, perto, não repete, mês antigo ignorado) exercitados em transação revertida, sem alterar dados reais.
- Sem mudanças no recebimento de dados do Clínica Ryka nem nos Checkpoints quinzenais.
- Verificação: testes das regras de faixa/ordem, tela conferida no navegador em desktop e celular (lista, expandir, check, desfazer, histórico), e o gatilho testado sem alterar dados reais de clientes.
- Não publicar sem autorização.
