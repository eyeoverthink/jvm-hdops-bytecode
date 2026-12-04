import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  DEFAULT_WORDS,
  emitHdOpsClassFile,
  parseClassFile,
  bindVectors,
  hammingDistance
} from "../src/jvm-hdops.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

test("JS emitter produces valid 0xCAFEBABE HDOps.class with 314 lxor (0x83) and 0 branches", () => {
  const classBytes = emitHdOpsClassFile(DEFAULT_WORDS, "HDOps");
  const parsed = parseClassFile(classBytes);

  assert.equal(parsed.magic, "0xCAFEBABE");
  assert.equal(parsed.className, "HDOps");
  assert.equal(parsed.superClassName, "java/lang/Object");
  assert.equal(parsed.totalLxorCount, 314);
  assert.equal(parsed.totalBranchCount, 0);

  const bindM = parsed.methods.find((m) => m.name === "bind");
  const hamM = parsed.methods.find((m) => m.name === "hamming");
  assert.ok(bindM && hamM);
  assert.equal(bindM.lxorCount, 157);
  assert.equal(bindM.branchCount, 0);
  assert.equal(hamM.lxorCount, 157);
  assert.equal(hamM.branchCount, 0);
});

test("JS-emitted HDOps.class executes on real JVM and passes javap -c verification", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "hdops-jvm-"));
  try {
    const classBytes = emitHdOpsClassFile(DEFAULT_WORDS, "HDOps");
    const classPath = path.join(tmpDir, "HDOps.class");
    fs.writeFileSync(classPath, classBytes);

    // 1. Verify with JDK javap -c
    const javapOut = execFileSync("javap", ["-c", "-p", classPath], { encoding: "utf8" });
    const lxorMatches = javapOut.match(/\blxor\b/g) || [];
    assert.equal(lxorMatches.length, 314);

    // 2. Compile a Java caller against the JS-emitted HDOps.class and run on real JVM
    const runnerSrc = `
      public class Runner {
        public static void main(String[] args) {
          long[] a = new long[157];
          long[] b = new long[157];
          for (int i = 0; i < 157; i++) {
            a[i] = 0x9E3779B97F4A7C15L * (i + 1);
            b[i] = 0xBF58476D1CE4E5B9L ^ (i * 0x100000001B3L);
          }
          long[] bound = HDOps.bind(a, b);
          long[] unbound = HDOps.bind(bound, b);
          for (int i = 0; i < 157; i++) {
            if (unbound[i] != a[i]) throw new AssertionError("mismatch at " + i);
          }
          int ham = HDOps.hamming(a, b);
          System.out.println("OK:" + ham);
        }
      }
    `;
    fs.writeFileSync(path.join(tmpDir, "Runner.java"), runnerSrc, "utf8");
    execFileSync("javac", ["-cp", tmpDir, "-d", tmpDir, path.join(tmpDir, "Runner.java")]);
    const runOut = execFileSync("java", ["-cp", tmpDir, "Runner"], { encoding: "utf8" }).trim();
    assert.equal(runOut, "OK:4894");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("JS 157-word BigUint64Array bindVectors and hammingDistance match JVM HDOps", () => {
  const a = new BigUint64Array(DEFAULT_WORDS);
  const b = new BigUint64Array(DEFAULT_WORDS);
  for (let i = 0; i < DEFAULT_WORDS; i++) {
    a[i] = BigInt.asUintN(64, 0x9e3779b97f4a7c15n * BigInt(i + 1));
    b[i] = BigInt.asUintN(64, 0xbf58476d1ce4e5b9n ^ (BigInt(i) * 0x100000001b3n));
  }
  const bound = bindVectors(a, b);
  const unbound = bindVectors(bound, b);
  assert.deepEqual(unbound, a);
  assert.equal(hammingDistance(a, b), 4894);
});

test("Repo parity: src/jvm-hdops.js matches docs/jvm-hdops.js", (t) => {
  const docsPath = path.join(ROOT, "docs", "jvm-hdops.js");
  if (!fs.existsSync(docsPath)) { t.skip("docs/ not included in published npm tarball"); return; }
  const src = fs.readFileSync(path.join(ROOT, "src", "jvm-hdops.js"), "utf8");
  const docs = fs.readFileSync(docsPath, "utf8");
  assert.equal(docs, src);
});
