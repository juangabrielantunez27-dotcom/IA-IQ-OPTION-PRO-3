import test from "node:test";
import assert from "node:assert/strict";
import { evaluateIntegratedSignal } from "./integrated-signal.js";

test("does not invent a direction without a fresh live M1 candle",()=>{
  const result=evaluateIntegratedSignal({liveValid:false,liveDirection:"CALL",liveStrength:90,rainbowAlignment:"CALL"});
  assert.equal(result.direction,null);
  assert.equal(result.status,"DATOS NO DISPONIBLES");
});

test("always returns the dominant direction for a valid candle even with weak pressure",()=>{
  const result=evaluateIntegratedSignal({liveDirection:"CALL",liveStrength:55});
  assert.equal(result.direction,"CALL");
  assert.equal(result.quality,"DÉBIL");
});

test("returns a strong CALL when all M1 readings agree with sufficient pressure",()=>{
  const result=evaluateIntegratedSignal({liveDirection:"CALL",liveStrength:78,scriptDirection:"CALL",rainbowAlignment:"CALL"});
  assert.equal(result.direction,"CALL");
  assert.equal(result.quality,"FUERTE");
});

test("chooses the majority direction when indicators disagree",()=>{
  const result=evaluateIntegratedSignal({liveDirection:"CALL",liveStrength:80,scriptDirection:"PUT",rainbowAlignment:"PUT"});
  assert.equal(result.direction,"PUT");
  assert.equal(result.quality,"DÉBIL");
  assert.equal(result.conflicts.includes("PRESIÓN M1"),false);
});

test("uses live direction as tie-breaker and labels it weak",()=>{
  const result=evaluateIntegratedSignal({liveDirection:"PUT",liveStrength:66,scriptDirection:"CALL",rainbowAlignment:"PUT"});
  assert.equal(result.direction,"PUT");
  assert.equal(result.quality,"DÉBIL");
});

test("CRT in the opposite direction is context and does not block",()=>{
  const result=evaluateIntegratedSignal({liveDirection:"PUT",liveStrength:80,scriptDirection:"PUT",rainbowAlignment:"PUT",crtSignal:"CALL"});
  assert.equal(result.direction,"PUT");
  assert.match(result.reason,/no bloqueo/);
});
