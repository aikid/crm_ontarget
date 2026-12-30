const congestion = "Não há linhas disponíveis no momento. Aguarde um pouco e tente ligar novamente.";
const unavailable = "O serviço de telefonia está temporariamente indisponível. Tente novamente em alguns minutos.";
const invalid = "Não foi possível localizar o número. Confira o DDD e o telefone.";
const busy = "O número está ocupado. Tente novamente mais tarde.";
const unanswered = "Ninguém atendeu à ligação.";
const rejected = "A ligação foi recusada.";
const unreachable = "Não foi possível alcançar o telefone de destino. Tente novamente mais tarde.";
const failed = "Não foi possível completar a ligação. Tente novamente. Se o problema continuar, avise o suporte.";

// Causas de desligamento do Asterisk (Q.850). Não exibir o texto bruto da operadora.
const causes: Record<number, string> = {
  1: invalid, 3: unreachable, 17: busy, 18: unreachable, 19: unanswered,
  20: unreachable, 21: rejected, 22: "O número mudou. Confirme o telefone atualizado.",
  27: unreachable, 28: invalid, 34: congestion, 38: unavailable, 41: unavailable,
  42: congestion, 44: unavailable, 47: unavailable,
};

const rules: [RegExp, string][] = [
  [/congestion|no (?:circuit|channel)|all circuits busy/i, congestion],
  [/user busy|busy here/i, busy],
  [/no answer|user alerting/i, unanswered],
  [/call rejected|decline/i, rejected],
  [/DDD inválido/i, "DDD inválido. Confira o código de área antes de ligar."],
  [/unallocated|unassigned|invalid number|telefone inválido|invalid.*format/i, invalid],
  [/no route|subscriber absent|destination out of order|no user responding/i, unreachable],
  [/temporary failure|service unavailable|network out of order|telefonia .*indisponível/i, unavailable],
  [/nenhum microfone|NotFoundError/i, "Conecte um microfone e tente novamente."],
  [/microfone.*usado|NotReadableError/i, "Feche outros aplicativos que usam o microfone e tente novamente."],
  [/microfone|NotAllowedError|permission denied/i, "Verifique o microfone e permita o acesso nas configurações do navegador."],
  [/áudio|WebRTC.*audio/i, "Verifique a saída de som e permita a reprodução de áudio no navegador."],
  [/chamada .*ativa|chamada .*em andamento/i, "Já existe uma ligação em andamento. Aguarde o encerramento antes de ligar novamente."],
  [/ramal.*provisionado|configuração do ramal|extensão interna/i, "O ramal precisa ser configurado. Avise o administrador."],
  [/reserve este lead|reserva .*expirou/i, "A reserva do lead não está disponível. Volte à fila para obter uma nova reserva."],
  [/retorno.*terceira/i, "Este lead já está na última tentativa. Escolha outro resultado."],
  [/limite de três tentativas/i, "Este lead já atingiu o limite de três tentativas."],
  [/data do retorno|retorno.*data futura/i, "Escolha uma data e um horário futuros para o retorno."],
  [/data do agendamento|agendamento.*data passada/i, "Escolha uma data de agendamento a partir de hoje."],
  [/observações.*2.000/i, "Reduza as observações para até 2.000 caracteres."],
  [/veículo.*120/i, "Use até 120 caracteres no campo de veículo."],
  [/já possui outro resultado/i, "Já existe outro resultado registrado para esta ligação."],
  [/aguarde o encerramento/i, "Aguarde a ligação terminar e salve o resultado novamente."],
  [/failed to fetch|networkerror|network error|load failed|websocket|timeout|timed out/i, "Falha de conexão. Verifique sua internet e tente novamente."],
  [/ramal|registration failed/i, "Não foi possível conectar o ramal. Se o problema continuar, avise o administrador."],
];

export function publicCallError(cause: unknown, fallback: string) {
  const status = cause instanceof Error && "status" in cause ? cause.status : undefined;
  if (status === 401) return "Sua sessão expirou. Entre novamente.";
  if (status === 429) return "Muitas solicitações em sequência. Aguarde um pouco antes de tentar novamente.";
  const text = cause instanceof Error ? cause.message : typeof cause === "string" ? cause : "";
  return rules.find(([pattern]) => pattern.test(text))?.[1] ?? fallback;
}

export function callEndMessage(call: { status: string; q850Cause: number | null; disconnectReason: string | null }) {
  switch (call.status) {
    case "busy": return busy;
    case "no_answer": return unanswered;
    case "rejected": return rejected;
    case "canceled": return "Ligação cancelada.";
    case "failed": return causes[call.q850Cause ?? -1] ?? publicCallError(call.disconnectReason, failed);
    default: return "Ligação finalizada.";
  }
}
