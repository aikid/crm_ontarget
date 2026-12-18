# AGENTS.md

## Escopo

Este repositório contém o frontend SysOn/OnTarget. A API relacionada fica no repositório irmão `../backend`.

Antes de alterar telas ou fluxos, leia `docs/HANDOFF.md`, o `README.md` e `../backend/docs/HANDOFF.md` quando disponível. A interface não deve compensar silenciosamente dados incorretos da API.

## Stack e comandos

- Node.js 22.13+.
- React 19, Next 16, TypeScript, vinext/Vite e CSS global.
- Instalação: `npm install`.
- Desenvolvimento: `npm run dev`.
- Lint: `npm run lint`.
- Build: `npm run build`.
- Teste completo atual: `npm test`.
- Build da Vercel: `npm run build:vercel`.

## Fonte de dados e API

- Cliente HTTP e tipos: `app/lib/ontarget-api.ts`.
- URL: `NEXT_PUBLIC_API_URL`; existe fallback para a API do Render.
- Sempre usar `credentials: "include"` e preservar CSRF nas mutações.
- Não armazenar senha, token de sessão ou credencial SIP no navegador além do estritamente necessário ao fluxo autorizado.
- Dados do portal devem vir da API real. Não introduza novos mocks em fluxos já integrados.

## Papéis e rotas

- `/`: área interna de `ADMIN`, `GESTOR` e `SDR`.
- `/cliente`: portal de `CLIENT`.
- `/vendedor`: portal de `SELLER`.
- O logout deve encerrar a sessão antes de trocar de área.
- Menus devem refletir a autorização real: configurações somente para `ADMIN`; vendedores no portal apenas para `CLIENT`, não para `SELLER`.

## Regra definitiva de vendedores

- Vendedor é um usuário `SELLER`, não uma loja.
- Gestor vê todos os vendedores.
- Cliente vê vendedores cujo `clientId` seja o da própria sessão.
- Criações feitas em qualquer uma das visões aparecem na outra após recarregar.
- No cadastro do gestor, mostrar cliente, opção de vendedor, nome e e-mail.
- No cadastro do cliente, o cliente é implícito; mostrar opção de vendedor, nome e e-mail.
- Não reintroduzir um campo redundante chamado “Vendedor”.
- A senha provisória é enviada por e-mail e trocada no primeiro login.

O backend ainda pode devolver registros legados com `source = STORE`; isso é uma pendência e não deve ser mascarado ou tratado como modelo definitivo na interface.

## UX e componentes

- O controle de abrir/ocultar menu pertence ao componente de sidebar e deve funcionar em todas as páginas que usam esse menu.
- Em telas grandes, o conteúdo deve aproveitar o espaço de forma elástica; preserve o comportamento atual em telas menores.
- Toda troca de campanha que dispara novas consultas deve exibir `LoadingOverlay` até os dados da campanha atual estarem prontos.
- Formulários de criação de usuário/vendedor não podem ser preenchidos pelo navegador com credenciais da sessão. Use nomes e atributos de autocomplete adequados, sem depender apenas deles para segurança.
- Não use contadores artificiais depois que uma chamada terminou. Os desfechos são liberados ao término da chamada.
- Preserve a trava síncrona contra clique duplo ao salvar o desfecho e a repetição única em falha de rede/HTTP 5xx quando houver `callId`; o backend garante idempotência por chamada.
- Na primeira e segunda `VOICEMAIL`, mantenha o mesmo lead em memória sem novo loading da fila. Somente a terceira tentativa carrega o próximo lead.
- O Discador é exclusivo de `SDR` e deve permanecer em `DialerScreen.tsx`, separado da operação de leads. Ele não escolhe campanha, não cria tentativa e deve exibir o contexto `Outros - Discador`.
- Os cartões de desfecho do Discador podem repetir as opções visuais da operação, mas devem usar `saveAsteriskDialerOutcome`; nunca chame o endpoint de resultado de lead nem altere a regra das três tentativas.
- Mantenha acessibilidade básica: rótulos, foco, estados `disabled`, `aria-*` e mensagens de erro perceptíveis.

## Critérios mínimos de entrega

1. `npm run lint` deve passar.
2. `npm test` deve passar.
3. Validar ao menos desktop largo e uma largura menor suportada.
4. Testar o papel afetado e um papel sem permissão.
5. Se alterar payload ou tipo, conferir a rota correspondente no backend.
6. Não alterar arquivos não relacionados nem reverter mudanças do usuário.

