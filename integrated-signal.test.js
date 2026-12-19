import test from "node:test";
import assert from "node:assert/strict";
import { evaluateIntegratedSignal } from "./integrated-signal.js";

test("returns WAIT without a fresh live M1 candle",()=>{
  const result=evaluateIntegratedSignal({liveValid:false,liveDirection:"CALL",liveStrength:90,rainbowAlignment:"CALL"});
  assert.equal(result.direction,null);
  assert.equal(result.status,"ESPERAR");
});

test("returns WAIT when live pressure is weak",()=>{
  const result=evaluateIntegratedSignal({liveDirection:"CALL",liveStrength:55,rainbowAlignment:"CALL"});
  assert.equal(result.direction,null);
});

test("returns CALL when live M1 and Rainbow alignment agree",()=>{
  const result=evaluateIntegratedSignal({liveDirection:"CALL",liveStrength:70,rainbowAlignment:"CALL"});
  assert.equal(result.direction,"CALL");
  assert.match(result.reason,/ARCOIRIS/);
});

test("returns WAIT when the M1 strategies disagree",()=>{
  const result=evaluateIntegratedSignal({liveDirection:"CALL",liveStrength:80,scriptDirection:"PUT",rainbowAlignment:"CALL"});
  assert.equal(result.direction,null);
  assert.match(result.reason,/contradicen/);
});

test("CRT in the opposite direction warns but does not block an M1 confluence",()=>{
  const result=evaluateIntegratedSignal({liveDirection:"PUT",liveStrength:80,rainbowAlignment:"PUT",crtSignal:"CALL"});
  assert.equal(result.direction,"PUT");
  assert.match(result.reason,/no como bloqueo/);
});
