# Filiais na linha da cliente em Metas & faturamento

A imagem enviada é da versão anterior da tela (cartões grandes). Na lista compacta que entrou agora, quem tem só uma unidade já não mostra "Matriz e filiais (1)" nem repete a barra. Falta ajustar a contagem e a forma de abrir.

## O que muda

1. **Só uma unidade**: a linha mostra apenas a cliente, sem contador e sem botão extra (já é assim; fica coberto por teste para não voltar).
2. **Contagem só de filiais**: quando existe filial de verdade, o texto ao lado da consultora passa a contar as filiais, sem somar a matriz. Exemplo: matriz + 1 filial mostra "1 filial"; matriz + 2 filiais mostra "2 filiais".
3. **Botão de maximizar**: no lugar da setinha no texto, a linha ganha um botão pequeno de maximizar junto das ações (antes do histórico e da conversa), visível só para quem tem filial. Clicar abre o detalhe de matriz e filiais abaixo da linha; clicar de novo (ícone de minimizar) fecha.
4. O total da linha continua sendo o consolidado da clínica; o detalhe mostra cada unidade com a sua barra.

## Detalhes técnicos

- `src/components/client/CsClinicGoalsPanel.tsx`: contador `units.length - 1` com singular/plural; trocar o gatilho de texto por botão de ícone (`Maximize2`/`Minimize2`, `aria-expanded`, rótulo "Ver filiais de <cliente>") na área de ações; detalhe continua condicionado a mais de uma unidade.
- `src/components/client/CsClinicGoalsPanel.test.tsx`: caso com uma unidade (sem contador nem botão) e caso com matriz + filial ("1 filial", abre e fecha pelo botão).
- Sem mudanças em dados, avisos ou regras; não publicar.
