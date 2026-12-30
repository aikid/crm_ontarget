import test from "node:test";
import assert from "node:assert/strict";
import { callEndMessage, publicCallError } from "../app/lib/call-messages.ts";

const failure = (disconnectReason, q850Cause = null) =>
  callEndMessage({ status: "failed", disconnectReason, q850Cause });

test("traduz o aviso de congestionamento com e sem código da operadora", () => {
  const result = failure("Circuit/channel congestion");
  assert.match(result, /linhas disponíveis/);
  assert.equal(result, failure(null, 34));
  assert.equal(result, failure(null, 42));
});

test("prioriza o estado da ligação e depois o código de desligamento", () => {
  assert.match(callEndMessage({ status: "no_answer", q850Cause: 34 }), /atendeu/);
  assert.match(failure("Circuit/channel congestion", 17), /ocupado/);
  assert.match(failure(null, 28), /DDD/);
});

test("oculta detalhes desconhecidos e orienta sobre rede, microfone e ramal", () => {
  assert.equal(failure("PJSIP/internal-123"), failure(null));
  assert.equal(publicCallError(new Error("internal-123"), "Aviso"), "Aviso");
  assert.match(publicCallError(new Error("Failed to fetch")), /internet/);
  assert.match(publicCallError("Permission denied"), /microfone/);
  assert.match(publicCallError("Ramal SIP não provisionado"), /administrador/);
  assert.match(publicCallError("DDD inválido"), /DDD/);
});
