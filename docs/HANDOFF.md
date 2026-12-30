# Handoff técnico — frontend SysOn/OnTarget

Atualizado e conferido com o código em 18/12/2026.

## 1. Visão geral

Este é o frontend da plataforma SysOn/OnTarget, implantado na Vercel. O backend é um repositório separado em `../backend`, implantado no Render.

A pasta pai `ontarget` não é versionada. Faça commit e push separadamente neste repositório (`main`) e no backend (`master`).

## 2. Estrutura principal

- `app/page.tsx`: entrada da área interna.
- `app/cliente/page.tsx`: Portal do Cliente.
- `app/vendedor/page.tsx`: Portal do Vendedor.
- `app/components/auth`: sessão, login e troca obrigatória de senha.
- `app/components/SdrScreen.tsx`: atendimento SDR e telefonia.
- `app/components/DashboardScreen.tsx`: indicadores do gestor/SDR.
- `app/components/AdminScreen.tsx`: cadastros administrativos.
- `app/components/SystemAdminScreen.tsx`: pool de ramais exclusivo do administrador.
- `app/components/SellerManagement.tsx`: gestão de vendedores compartilhada entre gestor e cliente.
- `app/components/client`: portal do cliente e do vendedor.
- `app/lib/ontarget-api.ts`: contratos, tipos e chamadas HTTP.
- `app/globals.css`: estilos globais e responsividade.

## 3. Execução e deploy

```bash
npm install
npm run dev
npm run lint
npm test
```

- Requer Node.js 22.13+.
- A Vercel usa `npm run build:vercel`.
- Configure `NEXT_PUBLIC_API_URL` com a origem do backend, sem barra final.
- Requisições usam cookies entre domínios; o backend precisa aceitar a origem exata e cookies `SameSite=None; Secure` em produção.

## 4. Sessão e navegação por papel

| Papel | Entrada |
|---|---|
| `ADMIN` | `/`, configurações de sistema/ramais. |
| `GESTOR` | `/`, indicadores, cadastros, importação e consulta. |
| `SDR` | `/`, operação SDR. |
| `CLIENT` | `/cliente`, visão executiva, relatórios e vendedores. |
| `SELLER` | `/vendedor`, mesma base visual do cliente, porém filtrada aos seus leads. |

`AuthProvider` consulta `/api/auth/session`, mantém o usuário em memória e executa logout na API. Ao trocar de perfil, faça logout real; não mantenha uma sessão anterior e apenas redirecione.

## 5. Decisão definitiva sobre vendedores

### Comportamento esperado

- Vendedor é `User` com papel `SELLER`, associado a `clientId`.
- Loja/estrutura (`Store`) é outra entidade e não deve aparecer como vendedor.
- Gestor lista todos os vendedores de todos os clientes.
- Cliente lista todos os vendedores vinculados ao seu `clientId`.
- Cadastro pelo gestor e pelo cliente grava na mesma fonte e precisa refletir nas duas visões.
- Gestor informa cliente; cliente usa implicitamente seu próprio cliente.
- Campos: opção de vendedor (`Todos`, `Venda direta`, `0km`, `Usado`, `Consórcio`), nome e e-mail.
- Não existe um segundo campo “Vendedor” dentro do formulário de vendedor.
- Após criação, o backend envia senha provisória e força alteração no primeiro acesso.

### Estado atual e problema conhecido

`SellerManagement.tsx` já solicita todos os vendedores para gestor e usa o `clientId` fixo da sessão para cliente. Entretanto, `/api/sellers` no backend ainda mistura `User(role=SELLER)` com lojas convertidas em vendedores legados (`source = STORE`). Esse é o motivo provável de o Portal do Cliente mostrar lojas ou quantidades divergentes.

A correção deve acontecer primeiro na fonte do backend. Depois:

1. confirmar que gestor recebe todos os `SELLER`;
2. confirmar que cliente recebe somente `SELLER` do próprio `clientId`;
3. remover da interface qualquer tratamento permanente para `source = STORE` após a migração;
4. testar criação no gestor aparecendo no cliente e o inverso;
5. testar dois clientes diferentes para impedir vazamento cruzado.

## 6. Portal do Cliente

Regras acordadas:

- Todos os indicadores e resultados devem ser da campanha selecionada, nunca agregados silenciosamente com outras campanhas.
- Durante a troca de campanha, mostrar loading até dashboard/relatórios da nova campanha finalizarem.
- Relatórios exibem somente casos auditados.
- A aba “Todos os leads” deve permanecer removida.
- Ao abrir um lead nos relatórios, mostrar somente o resumo da auditoria solicitado pelo produto, não todo o histórico interno.
- Início e término da campanha devem aparecer no contexto da campanha.
- O menu Vendedores aparece para `CLIENT`, não para `SELLER`.

## 7. Portal do Vendedor

- Usa a mesma linguagem visual do portal do cliente.
- Dados precisam ser filtrados no backend para o vendedor autenticado.
- O acesso atual é `/vendedor` e exige papel `SELLER`.
- A atribuição vigente usa o nome do vendedor em `Appointment.seller`; isso é sensível a renomeações. O backend atualiza agendamentos ao renomear, mas uma futura versão deveria preferir vínculo por ID.
- O vendedor não administra outros vendedores.

## 8. Operação SDR e telefonia

Regras acordadas:

- Ao trocar de campanha, liberar o lead anterior e reservar o lead da campanha atual. O cliente já expõe `switchCampaignLead`.
- O SDR não deve registrar desfecho antes de iniciar/finalizar a chamada.
- Remover o atraso artificial de 10 segundos após o término; liberar desfechos assim que a chamada terminar.
- Encerrar chamada deve ficar desabilitado antes do atendimento quando o backend fornecer estado confiável.
- Se houver sinal confiável de caixa postal, mostrar somente essa opção. “Não atendida” por si só não é equivalência técnica garantida de caixa postal.
- “Retornar” deve pedir data/hora; campos sem sentido para cada desfecho devem ficar ocultos. Em particular, “Sem interesse” e “Limbo” não devem pedir veículo de interesse.
- “Agendado” exige data e período e aceita vendedor responsável opcional. Na operação SDR esses dados alimentam o `Appointment` do lead; no Discador permanecem apenas no histórico próprio da chamada avulsa.
- Na primeira e segunda `VOICEMAIL`, atualizar o mesmo lead em memória e permitir nova ligação sem loading nem nova consulta à fila. Somente a terceira tentativa envia o lead ao Limbo e carrega o próximo item.
- O salvamento com `callId` pode repetir uma vez em falha de rede ou HTTP 5xx, pois o backend trata o desfecho da mesma chamada de forma idempotente. O botão também possui trava síncrona contra clique duplo.
- O menu `Discador` é exclusivo de `SDR` e está implementado em `DialerScreen.tsx`, separado de `SdrScreen.tsx`. Recebe um número com DDD, usa a mesma telefonia SIP/Asterisk e não depende de campanha, lead ou tentativas.
- O discador apresenta os mesmos nove desfechos visuais depois que a chamada termina, mas o formulário e a persistência permanecem dentro de `DialerScreen.tsx`. O salvamento usa `saveAsteriskDialerOutcome`, nunca `saveOutcome`, e não cria tentativa, retorno de fila ou alteração em lead.
- Em chamada `NO_ANSWER`, mostrar somente Caixa Postal. Nos demais encerramentos, mostrar todas as opções. O SDR precisa salvar o resultado antes de iniciar uma nova ligação avulsa.

## 9. Gestão, navegação e layout

- O botão de ocultar/abrir menu é responsabilidade da sidebar e deve existir de forma consistente em todas as telas aplicáveis.
- Configurações/telefonia aparecem somente para `ADMIN`.
- A aba “Inteligência Operacional” permanece oculta enquanto não estiver pronta.
- O painel de indicadores do gestor usa dados reais da API.
- Em telas largas, o conteúdo deve crescer de forma elástica, evitando grande área vazia; em larguras menores, preservar o comportamento e a legibilidade atuais.
- A troca de campanha e outras consultas longas devem usar `LoadingOverlay`.

## 10. Cadastros e exclusão

- O modal de criação de usuário não deve reutilizar e-mail/senha do usuário logado nem do último cadastro por autocomplete do navegador.
- Criar campanha não precisa oferecer status inativo; desativar faz sentido na edição.
- Remover vendedor do formulário de campanha não remove vínculos existentes.
- “Excluir” e “Desativar” são ações diferentes. Se a API bloquear a exclusão por dependências, mostrar a mensagem recebida; o clique nunca deve falhar silenciosamente.

## 11. Pool SIP administrativo

- A tela `SystemAdminScreen` é exclusiva de `ADMIN`.
- Permite cadastrar ramal e senha, deixando sem vínculo ou associando a um SDR.
- Senhas salvas nunca são exibidas novamente.
- A flag do backend determina se o banco ou JSON legado alimenta a telefonia.
- Não colocar chaves, senhas ou JSON SIP no frontend.

## 12. Riscos e próximos passos

Prioridade recomendada:

1. Corrigir a origem de vendedores no backend e validar as duas visões.
2. Adicionar teste de interface/integração para a matriz gestor/cliente/vendedor.
3. Revisar exclusões que aparentam não responder.
4. Validar os estados reais de chamada para liberar/limitar ações do SDR.
5. Testar o layout em 1366 px, 1920 px e telas ultrawide.
6. Garantir que toda informação exibida no Portal do Cliente seja da campanha selecionada.

## 13. Estado verificado em 17/12/2026

- `main` estava limpo e sincronizado com `origin/main`.
- A primeira e segunda caixa postal mantêm o lead atual sem recarregar a fila; a terceira avança para o próximo.
- `saveOutcome` repete uma vez somente em falha de rede ou HTTP 5xx quando existe `callId`, e `SdrScreen` bloqueia disparos concorrentes.
- `npm run lint` e `npm test` passaram após a última alteração do fluxo de caixa postal.
- A compatibilidade visual com vendedores legados deve permanecer temporária enquanto o backend ainda devolver `source = STORE`; não trate isso como modelo definitivo.
- O menu e a tela isolada do Discador foram adicionados apenas ao SDR; lint e build passaram após a integração.
- Os desfechos do Discador são registrados separadamente das tentativas, com um resultado por chamada.

## 14. Checklist de entrega

```bash
npm run lint
npm test
```

Além dos comandos:

- testar login e logout em sequência com dois papéis diferentes;
- testar as rotas `/`, `/cliente` e `/vendedor`;
- testar carregamento e troca de campanha;
- testar isolamento entre clientes;
- confirmar que nenhuma credencial aparece no bundle, HTML, console ou documentação.


### Validação de DDD

O Discador aceita DDD e número com ou sem o DDI +55 e bloqueia DDDs inexistentes. A API verifica os códigos da Anatel na importação e antes das chamadas de leads e avulsas. Um número nacional de 10 ou 11 dígitos iniciado por 55 mantém o DDD 55. A validação não compara a região com a campanha nem verifica se a linha está ativa.

No Discador, ao encerrar uma chamada, salve o desfecho para liberar “Ligar novamente” com o mesmo número ou “Ligar para outro número” com o campo vazio. Cada nova chamada tem seu próprio registro.
