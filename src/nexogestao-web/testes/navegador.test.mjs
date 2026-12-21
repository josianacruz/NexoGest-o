// Foto no Story do iPhone: o "aquecimento" da imagem só roda no motor do Safari.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ehMotorSafari } from "../src/lib/navegador.ts";

test("iPhone e iPad usam o motor do Safari, até no Chrome deles", () => {
  assert.ok(ehMotorSafari("Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1"));
  assert.ok(ehMotorSafari("Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1"));
  assert.ok(ehMotorSafari("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15"));
});

test("Android e Chrome do computador não precisam", () => {
  assert.ok(!ehMotorSafari("Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36"));
  assert.ok(!ehMotorSafari("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"));
  assert.ok(!ehMotorSafari("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"));
});
