import test from "node:test";
import assert from "node:assert/strict";
import { analyzeBigValuePremium } from "./big-value-premium.js";
const flat=Array.from({length:8},(_,i)=>({open:100+i*.01,high:100.2+i*.01,low:99.8+i*.01,close:100.05+i*.01}));
test("BIG VALUE espera historial insuficiente",()=>assert.equal(analyzeBigValuePremium(flat.slice(0,3)).ready,false));
test("BIG VALUE calcula velas normalizadas y niveles por defecto",()=>{const r=analyzeBigValuePremium(flat);assert.equal(r.ready,true);assert.equal(r.levels.extTop,10);assert.ok(Number.isFinite(r.values.close));});
test("BIG VALUE acepta vela viva sin crear dirección CALL/PUT",()=>{const r=analyzeBigValuePremium(flat,{open:100.1,high:100.3,low:100.0,close:100.25});assert.equal(r.ready,true);assert.equal(r.candleDirection,"VELA ALCISTA");assert.equal("direction" in r,false);});
