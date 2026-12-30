"use client";

import { callEndMessage, publicCallError } from "../lib/call-messages";

import { useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "./auth/AuthProvider";
import { AsteriskSipClient, type AsteriskSipSession } from "../lib/asterisk-sip";
import { RingbackTone } from "../lib/ringback-tone";
import { onTargetApi, type DialerCallOutcome } from "../lib/ontarget-api";

type CallPhase = "idle" | "calling" | "active" | "ended";
type Registration = "connecting" | "ready" | "error";
type Outcome = DialerCallOutcome["outcome"];

const outcomeOptions: Array<{ id: Outcome; label: string; detail: string }> = [
  { id: "VOICEMAIL", label: "Caixa Postal", detail: "Não houve atendimento" },
  { id: "CALLBACK", label: "Retornar", detail: "Registrar data e horário" },
  { id: "ALREADY_BOUGHT", label: "Já comprou", detail: "Contato encerrado" },
  { id: "NOT_QUALIFIED", label: "Sem Interesse", detail: "Contato encerrado" },
  { id: "LIMBO", label: "Limbo", detail: "Contato sem classificação" },
  { id: "FUTURE_INTEREST", label: "Interesse Futuro", detail: "Oportunidade futura" },
  { id: "INVALID_NUMBER", label: "Número não existe", detail: "Destino inválido" },
  { id: "DIRECTED", label: "Direcionado", detail: "Contato direcionado" },
  { id: "SCHEDULED", label: "Agendado", detail: "Contato agendado" },
];
const outcomesWithVehicle = new Set<Outcome>(["FUTURE_INTEREST", "DIRECTED", "SCHEDULED"]);
const outcomesWithNotes = new Set<Outcome>(["ALREADY_BOUGHT", "NOT_QUALIFIED", "LIMBO", "FUTURE_INTEREST", "DIRECTED", "SCHEDULED"]);

const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"];
const terminalStatuses = new Set(["ended", "failed", "canceled", "busy", "no_answer", "rejected"]);

function formatTimer(total: number) {
  return `${Math.floor(total / 60).toString().padStart(2, "0")}:${(total % 60).toString().padStart(2, "0")}`;
}

// Mesma lista da Anatel usada em back/src/lib/brazilian-phone.js.
const ddds = new Set([
  11, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 24, 27, 28,
  31, 32, 33, 34, 35, 37, 38, 41, 42, 43, 44, 45, 46, 47, 48, 49,
  51, 53, 54, 55, 61, 62, 63, 64, 65, 66, 67, 68, 69,
  71, 73, 74, 75, 77, 79, 81, 82, 83, 84, 85, 86, 87, 88, 89,
  91, 92, 93, 94, 95, 96, 97, 98, 99,
]);

function phoneError(value: string) {
  const national = value.replace(/^\+?55(?=\d{10,11}$)/, "");
  if (/\D/.test(national) || national.length > 11) return "Informe DDD e número, com ou sem o código +55.";
  if (national.length >= 2 && !ddds.has(Number(national.slice(0, 2)))) return "DDD inválido. Confira o número antes de ligar.";
  return "";
}

function displayPhone(value: string) {
  if (/\D/.test(value) || value.length > 11) return value;
  const digits = value;
  if (digits.length <= 2) return digits;
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  const prefix = digits.length === 11 ? 7 : 6;
  return `(${digits.slice(0, 2)}) ${digits.slice(2, prefix)}-${digits.slice(prefix)}`;
}

function localDateInput(date = new Date()) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

export default function DialerScreen() {
  const { user } = useAuth();
  const [phone, setPhone] = useState("");
  const validationError = phoneError(phone);
  const [phase, setPhase] = useState<CallPhase>("idle");
  const [registration, setRegistration] = useState<Registration>("connecting");
  const [seconds, setSeconds] = useState(0);
  const [message, setMessage] = useState("");
  const [completedCallId, setCompletedCallId] = useState<string | null>(null);
  const [selectedOutcome, setSelectedOutcome] = useState<Outcome | null>(null);
  const [automaticOutcome, setAutomaticOutcome] = useState<Outcome | null>(null);
  const [vehicle, setVehicle] = useState("");
  const [notes, setNotes] = useState("");
  const [callbackAt, setCallbackAt] = useState("");
  const [appointmentDate, setAppointmentDate] = useState(localDateInput);
  const [appointmentPeriod, setAppointmentPeriod] = useState("");
  const [appointmentSeller, setAppointmentSeller] = useState("");
  const [savingOutcome, setSavingOutcome] = useState(false);
  const [outcomeSaved, setOutcomeSaved] = useState(false);
  const clientRef = useRef<AsteriskSipClient | null>(null);
  const sessionRef = useRef<AsteriskSipSession | null>(null);
  const callIdRef = useRef<string | null>(null);
  const monitorRef = useRef<number | null>(null);
  const ringbackRef = useRef<RingbackTone | null>(null);
  const savingOutcomeRef = useRef(false);
  const visibleOutcomes = useMemo(() => automaticOutcome ? outcomeOptions.filter((option) => option.id === automaticOutcome) : outcomeOptions, [automaticOutcome]);

  useEffect(() => {
    if (user?.role !== "SDR") return;
    let active = true;
    const client = new AsteriskSipClient();
    clientRef.current = client;
    void onTargetApi.asteriskSipSession().then(async (session) => {
      if (!active) return;
      await client.connect(session);
      if (!active) return;
      sessionRef.current = session;
      setRegistration("ready");
    }).catch((cause) => {
      if (!active) return;
      setRegistration("error");
      setMessage(publicCallError(cause, "Não foi possível conectar o ramal. Avise o administrador."));
    });
    return () => {
      active = false;
      if (monitorRef.current) window.clearTimeout(monitorRef.current);
      ringbackRef.current?.stop();
      void client.dispose();
      clientRef.current = null;
      sessionRef.current = null;
    };
  }, [user?.role]);

  useEffect(() => {
    if (phase !== "active") return;
    const timer = window.setInterval(() => setSeconds((value) => value + 1), 1_000);
    return () => window.clearInterval(timer);
  }, [phase]);

  function finish(finalMessage = "Ligação finalizada.") {
    if (monitorRef.current) window.clearTimeout(monitorRef.current);
    monitorRef.current = null;
    ringbackRef.current?.stop();
    ringbackRef.current = null;
    void clientRef.current?.endCall();
    if (callIdRef.current) setCompletedCallId(callIdRef.current);
    callIdRef.current = null;
    setPhase("ended");
    setMessage(finalMessage);
  }

  async function monitor(callId: string): Promise<void> {
    const call = await onTargetApi.asteriskCall(callId);
    if (callIdRef.current !== callId) return;
    if (terminalStatuses.has(call.status)) {
      if (call.status === "no_answer") {
        setAutomaticOutcome("VOICEMAIL");
        setSelectedOutcome("VOICEMAIL");
      }
      setSeconds(call.durationSec ?? 0);
      return finish(callEndMessage(call));
    }
    if (call.status === "connected") {
      ringbackRef.current?.stop();
      setPhase("active");
    } else {
      if (["dialing", "ringing"].includes(call.status)) ringbackRef.current?.start();
      setPhase("calling");
    }
    monitorRef.current = window.setTimeout(() => void monitor(callId).catch((cause) => {
      if (callIdRef.current === callId) finish(publicCallError(cause, "Não foi possível acompanhar a ligação. Confira a conexão."));
    }), 750);
  }

  async function startCall() {
    if (!canCall) return;
    clearAttempt();
    setPhase("calling");
    const client = clientRef.current || new AsteriskSipClient();
    clientRef.current = client;
    client.prepareAudioOutput();
    const ringback = new RingbackTone();
    ringbackRef.current = ringback;
    let createdCallId: string | null = null;
    try {
      const session = sessionRef.current || await onTargetApi.asteriskSipSession();
      sessionRef.current = session;
      await client.connect(session);
      setRegistration("ready");
      const key = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const call = await onTargetApi.createAsteriskDialerCall({ phone }, key);
      createdCallId = call.id;
      callIdRef.current = call.id;
      await client.startCall(session, {
        // O estado final confiável vem do backend. Manter o monitor ativo aqui
        // permite distinguir NO_ANSWER e reduzir o formulário para Caixa Postal.
        onTerminated: () => undefined,
        onError: (cause) => setMessage(publicCallError(cause, "Verifique a saída de áudio do dispositivo.")),
      });
      await monitor(call.id);
    } catch (cause) {
      ringback.stop();
      await client.endCall().catch(() => undefined);
      if (createdCallId) await onTargetApi.endAsteriskCall(createdCallId).catch(() => undefined);
      callIdRef.current = null;
      setPhase("idle");
      setMessage(publicCallError(cause, "Não foi possível iniciar a ligação. Tente novamente."));
    }
  }

  async function endCall() {
    if (phase !== "active") return;
    const callId = callIdRef.current;
    finish();
    if (callId) await onTargetApi.endAsteriskCall(callId).catch(() => setMessage("A ligação foi encerrada localmente."));
  }

  function reset() {
    setPhone("");
    setPhase("idle");
    clearAttempt();
  }

  function clearAttempt() {
    setSeconds(0);
    setMessage("");
    setCompletedCallId(null);
    setSelectedOutcome(null);
    setAutomaticOutcome(null);
    setVehicle("");
    setNotes("");
    setCallbackAt("");
    setAppointmentDate(localDateInput());
    setAppointmentPeriod("");
    setAppointmentSeller("");
    setOutcomeSaved(false);
  }

  async function saveOutcome() {
    if (!completedCallId || !selectedOutcome || savingOutcomeRef.current) return;
    savingOutcomeRef.current = true;
    setSavingOutcome(true);
    setMessage("");
    try {
      await onTargetApi.saveAsteriskDialerOutcome(completedCallId, {
        outcome: selectedOutcome,
        ...(outcomesWithVehicle.has(selectedOutcome) && vehicle.trim() ? { vehicle: vehicle.trim() } : {}),
        ...(outcomesWithNotes.has(selectedOutcome) && notes.trim() ? { notes: notes.trim() } : {}),
        ...(selectedOutcome === "CALLBACK" && callbackAt ? { callbackAt: new Date(callbackAt).toISOString() } : {}),
        ...(selectedOutcome === "SCHEDULED" ? { appointment: {
          date: new Date(`${appointmentDate}T12:00:00-03:00`).toISOString(),
          period: appointmentPeriod,
          seller: appointmentSeller.trim() || undefined,
        } } : {}),
      });
      setOutcomeSaved(true);
      setMessage("Resultado registrado em Outros - Discador.");
    } catch (cause) {
      setMessage(publicCallError(cause, "Não foi possível registrar o resultado. Tente novamente."));
    } finally {
      savingOutcomeRef.current = false;
      setSavingOutcome(false);
    }
  }

  if (user?.role !== "SDR") return null;
  const canRedial = phase === "ended" && outcomeSaved;
  const canCall = registration === "ready" && !validationError && phone.length >= 10 && (phase === "idle" || canRedial);

  return (
    <section className="dialer-screen">
      <header className="dialer-header"><span>TELEFONIA SDR</span><h1>Discador</h1><p>Digite um número com DDD para realizar uma ligação avulsa.</p></header>
      <div className="dialer-layout">
        <article className="dialer-card">
          <div className={`dialer-registration ${registration}`}><i />{registration === "ready" ? "Ramal pronto" : registration === "connecting" ? "Conectando ao ramal…" : "Ramal indisponível"}</div>
          <label className="dialer-display">
            <span>NÚMERO DE DESTINO</span>
            <input aria-label="Número com DDD" aria-invalid={Boolean(validationError)} inputMode="numeric" autoComplete="off" placeholder="(00) 00000-0000" value={displayPhone(phone)} disabled={phase !== "idle"} onChange={(event) => setPhone(event.target.value.replace(/[\s().-]/g, ""))} />
          </label>
          <div className="dialer-keypad" aria-label="Teclado numérico">
            {keys.map((key) => <button key={key} type="button" disabled={key === "*" || key === "#" || phase !== "idle"} onClick={() => setPhone((value) => `${value}${key}`)}><strong>{key}</strong>{key === "0" && <small>+</small>}</button>)}
          </div>
          <div className="dialer-edit-actions"><button type="button" disabled={!phone || phase !== "idle"} onClick={() => setPhone((value) => value.slice(0, -1))}>⌫ Apagar</button><button type="button" disabled={!phone || phase !== "idle"} onClick={() => setPhone("")}>Limpar</button></div>
          {phase === "idle" && <button className="dialer-call" type="button" disabled={!canCall} onClick={() => void startCall()}><span>☎</span> Ligar</button>}
          {phase === "calling" && <button className="dialer-call waiting" type="button" disabled>Chamando…</button>}
          {phase === "active" && <button className="dialer-hangup" type="button" onClick={() => void endCall()}>Encerrar • {formatTimer(seconds)}</button>}
          {phase === "ended" && <>
            <button className="dialer-call" type="button" disabled={!canCall} onClick={() => void startCall()}>Ligar novamente</button>
            {outcomeSaved
              ? <button className="dialer-new-call" type="button" onClick={reset}>Ligar para outro número</button>
              : <p className="dialer-message">Salve o resultado abaixo para ligar novamente.</p>}
          </>}
          {(validationError || message) && <p className="dialer-message" role="status">{validationError || message}</p>}
        </article>
        <aside className="dialer-info"><span>REGISTRO DA CHAMADA</span><h2>Outros - Discador</h2><p>Esta ligação não pertence a uma ação ou campanha. Os eventos técnicos ficam registrados automaticamente, sem gerar tentativa para leads.</p><div><strong>Sem tentativas</strong><small>O uso deste discador não altera filas nem reservas da operação SDR.</small></div></aside>
      </div>
      {phase === "ended" && !outcomeSaved && <article className="dialer-result-card">
        <div className="dialer-result-heading"><div><span>REGISTRO DA CHAMADA</span><h2>{automaticOutcome ? "Ligação não atendida" : "Qual foi o resultado do contato?"}</h2><p>{automaticOutcome ? "A telefonia identificou ausência de atendimento. Confirme como Caixa Postal." : "O resultado ficará no histórico Outros - Discador e não criará uma tentativa."}</p></div><small>Obrigatório</small></div>
        <div className={`dialer-result-options ${automaticOutcome ? "automatic" : ""}`}>
          {visibleOutcomes.map((option, index) => <button key={option.id} type="button" className={selectedOutcome === option.id ? "selected" : ""} onClick={() => { if (automaticOutcome) return; setSelectedOutcome(option.id); if (!outcomesWithVehicle.has(option.id)) setVehicle(""); if (!outcomesWithNotes.has(option.id)) setNotes(""); }}><i>{selectedOutcome === option.id ? "✓" : ""}</i><span><strong>{option.label}</strong><small>{option.detail}</small></span><kbd>{index + 1}</kbd></button>)}
        </div>
        {selectedOutcome && <div className="dialer-outcome-fields">
          {selectedOutcome === "CALLBACK" && <label><span>Data e horário do retorno <b>*</b></span><input type="datetime-local" value={callbackAt} onChange={(event) => setCallbackAt(event.target.value)} /><small>Registro informativo: não será criado um retorno na fila de leads.</small></label>}
          {selectedOutcome === "SCHEDULED" && <div className="dialer-appointment-fields">
            <label><span>Data do agendamento <b>*</b></span><input type="date" min={localDateInput()} value={appointmentDate} onChange={(event) => setAppointmentDate(event.target.value)} /></label>
            <label><span>Período <b>*</b></span><select value={appointmentPeriod} onChange={(event) => setAppointmentPeriod(event.target.value)}><option value="">Selecione</option><option value="Manhã">Manhã</option><option value="Tarde">Tarde</option><option value="Noite">Noite</option></select></label>
            <label className="full"><span>Vendedor responsável</span><input type="text" maxLength={120} value={appointmentSeller} onChange={(event) => setAppointmentSeller(event.target.value)} placeholder="Informe o vendedor, se já estiver definido" /></label>
            <small>Registro informativo do Discador: não será criado um agendamento para um lead.</small>
          </div>}
          {outcomesWithVehicle.has(selectedOutcome) && <label><span>Veículo de interesse</span><input type="text" maxLength={120} value={vehicle} onChange={(event) => setVehicle(event.target.value)} placeholder="Informe o veículo mencionado" /></label>}
          {outcomesWithNotes.has(selectedOutcome) && <label><span>Observações</span><textarea maxLength={2000} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Registre informações úteis sobre a ligação." /></label>}
          <div className="dialer-result-footer"><span>Sem impacto na fila ou nas tentativas de leads</span><button type="button" disabled={savingOutcome || (selectedOutcome === "CALLBACK" && !callbackAt) || (selectedOutcome === "SCHEDULED" && (!appointmentDate || !appointmentPeriod))} onClick={() => void saveOutcome()}>{savingOutcome ? "Salvando…" : "Salvar resultado"}</button></div>
        </div>}
      </article>}
    </section>
  );
}
