// Regression tests for the class-file parser (review 2026-12-04): it used to give
// any opcode missing from a 39-entry table an operand length of 0, so operand
// bytes were decoded as instructions (getstatic #153 counted as a branch).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

import {
  emitHdOpsClassFile,
  parseClassFile,
  instructionLength,
  decodeModifiedUtf8
} from "../src/jvm-hdops.js";

function patchInit(bytes) {
  const cls = Uint8Array.from(emitHdOpsClassFile());
  const at = Buffer.from(cls).indexOf(Buffer.from([0x2a, 0xb7, 0x00, 0x08, 0xb1]));
  assert.ok(at > 0);
  cls.set(bytes, at);
  return parseClassFile(cls).methods.find((m) => m.name === "<init>");
}

test("getstatic whose operand bytes look like a branch or lxor is one instruction", () => {
  const branchLike = patchInit([0xb2, 0x00, 0x99, 0x00, 0xb1]); // getstatic #153; nop; return
  assert.deepEqual(branchLike.instructions.map((i) => i.mnemonic), ["getstatic", "nop", "return"]);
  assert.equal(branchLike.branchCount, 0);
  const lxorLike = patchInit([0xb2, 0x00, 0x83, 0x00, 0xb1]); // getstatic #131
  assert.equal(lxorLike.lxorCount, 0);
});

test("tableswitch and lookupswitch padding is measured from the start of the code", () => {
  // pc 0: tableswitch, 3 pad bytes, default, low=0, high=1, 2 offsets -> 1+3+12+8 = 24
  const ts = Uint8Array.from([0xaa, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.equal(instructionLength(ts, 0), 24);
  // pc 3: lookupswitch, 0 pad bytes, default, npairs=1, one pair -> 1+0+8+8 = 17
  const ls = new Uint8Array(3 + 17);
  ls[3] = 0xab; ls[11] = 1;
  assert.equal(instructionLength(ls, 3), 17);
  assert.throws(() => instructionLength(Uint8Array.from([0xaa, 0, 0, 0]), 0), /cut off/);
});

test("wide covers four bytes, wide iinc six", () => {
  assert.equal(instructionLength(Uint8Array.from([0xc4, 0x15, 0x01, 0x00]), 0), 4);
  assert.equal(instructionLength(Uint8Array.from([0xc4, 0x84, 0x01, 0x00, 0x00, 0x05]), 0), 6);
  assert.throws(() => instructionLength(Uint8Array.from([0xc4, 0x60, 0, 0]), 0), /cannot modify/);
});

test("reserved opcodes are refused, not skipped", () => {
  assert.throws(() => instructionLength(Uint8Array.from([0xca]), 0), /Reserved/);
  assert.throws(() => instructionLength(Uint8Array.from([0xff]), 0), /Reserved/);
});

test("modified UTF-8: C0 80 is U+0000 and surrogate pairs decode", () => {
  assert.equal(decodeModifiedUtf8(Uint8Array.from([0x41, 0xc0, 0x80, 0x42])), "A\u0000B");
  // U+1F600 as two 3-byte surrogates (ED A0 BD, ED B8 80)
  assert.equal(decodeModifiedUtf8(Uint8Array.from([0xed, 0xa0, 0xbd, 0xed, 0xb8, 0x80])), "\u{1F600}");
});

test("instruction offsets match javap on a javac class with switches, wide and field access", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hdops-parse-"));
  try {
    const locals = Array.from({ length: 300 }, (_, i) => `int v${i} = ${i};`).join(" ");
    const src = `
      public class Mixed {
        static int counter = 7;
        static int dense(int k) { switch (k) { case 0: return 10; case 1: return 11; case 2: return 12; case 3: return 13; default: return -1; } }
        static int sparse(int k) { switch (k) { case 5: return 1; case 500: return 2; case 50000: return 3; default: return 0; } }
        static int many() { ${locals} v299 += 1000; return v299 + counter; }
        static long mix(long a, long b) { return a ^ b; }
      }`;
    fs.writeFileSync(path.join(dir, "Mixed.java"), src);
    execFileSync("javac", ["-d", dir, path.join(dir, "Mixed.java")]);
    const classPath = path.join(dir, "Mixed.class");
    const parsed = parseClassFile(fs.readFileSync(classPath));
    const javap = execFileSync("javap", ["-c", "-p", classPath], { encoding: "utf8" });

    // javap prints "  <name>(...);" then "Code:" then "      <pc>: <mnemonic> ..." lines.
    const expected = new Map();
    let current = null;
    for (const line of javap.split(/\r?\n/)) {
      if (/^\s*static \{\};$/.test(line)) { current = "<clinit>"; expected.set(current, []); continue; }
      const head = line.match(/([\w$]+)\(.*\);$/);
      if (head) { current = head[1] === "Mixed" ? "<init>" : head[1]; expected.set(current, []); continue; }
      const ins = line.match(/^\s+(\d+): ([a-z_]\w*)/);
      if (ins && current) expected.get(current).push([Number(ins[1]), ins[2]]);
    }
    for (const m of parsed.methods) {
      // javap prints wide forms as istore_w / iinc_w
      const ours = m.instructions.map((i) => [i.pc, i.mnemonic.startsWith("wide ") ? `${i.mnemonic.slice(5)}_w` : i.mnemonic]);
      const theirs = expected.get(m.name).map(([pc, mn]) => [pc, mn]);
      assert.deepEqual(ours, theirs, `method ${m.name}`);
    }
    const names = parsed.methods.flatMap((m) => m.instructions.map((i) => i.mnemonic));
    assert.ok(names.includes("tableswitch") && names.includes("lookupswitch"));
    assert.ok(names.some((n) => n.startsWith("wide ")), "expected a wide instruction");
    assert.equal(parsed.methods.find((m) => m.name === "mix").lxorCount, 1);
    assert.equal(parsed.methods.find((m) => m.name === "many").branchCount, 0);
    assert.equal(parsed.methods.find((m) => m.name === "dense").branchCount, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
