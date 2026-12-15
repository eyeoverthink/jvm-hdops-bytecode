<!-- status-badge:start -->
[![Status: Maintained](https://img.shields.io/badge/status-Maintained-blue)](#current-status-dec-14-2026) [![ci.yml](https://github.com/eyeoverthink/jvm-hdops-bytecode/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/eyeoverthink/jvm-hdops-bytecode/actions/workflows/ci.yml)
<!-- status-badge:end -->

# `@eyeoverthink/jvm-hdops-bytecode`

Zero-dependency **JVM `.class` binary emitter & disassembler** (`0xCAFEBABE`) for unrolled branchless `157 × lxor` (`0x83`) hyperdimensional vector binding (`157 × 64 = 10,048` bits) and `Long.bitCount` Hamming distance, paired with Java source generation and a simple HotSpot timing harness.

<!-- status-2026-12-14:start -->
## Current status (Dec 14, 2026)

- **What it is:** A zero-dependency JVM .class emitter and disassembler for unrolled branchless hyperdimensional binding, with Java HotSpot benchmarks.
- **Live / maintained:** Live: https://eyeoverthink.github.io/jvm-hdops-bytecode/ (version 1.1.0, not published to npm).
- **Just merged:** #1, class-file parser instruction-length fix and a measured benchmark claim.
- **Open PRs pending:** None.
<!-- status-2026-12-14:end -->

**Live Explorer:** https://eyeoverthink.github.io/jvm-hdops-bytecode/

## Verified Architecture
- **`src/jvm-hdops.js`** (`emitHdOpsClassFile`, `parseClassFile`): Emits a spec-valid Java 8+ `.class` file directly in JavaScript/Browser without `javac` (`157` unrolled `lxor` in `bind([J[J)[J` + `157` unrolled `lxor` in `hamming([J[J)I` = **`314` `lxor` opcodes, `0` branches**).
- **`java/GenerateBytecode.java` & `java/BytecodeDisassembler.java`**: Generates unrolled `HDOps.java`, compiles via `javac`, and parses `HDOps.class` directly from `0xCAFEBABE` + Constant Pool + `Code` attributes to assert `314` `0x83` (`lxor`) opcodes and `0` branch opcodes.
- **`java/HDOpsBenchmark.java`**: a hand-rolled timing loop (`100k` warmup, `1,000,000` iterations per method, allocates `new long[157]` per `bind` call). It is **not** a JMH benchmark: one JVM, one fork, no `Blackhole`, and only element `[0]` of each `bind` result is consumed, so the JIT may skip work. Treat its numbers as rough.

## What has been measured

`unrolled / loop` below is `loopBind ns ÷ HDOps.bind ns` (above 1 = unrolled faster). Eight runs of `java -cp java/out HDOpsBenchmark`, each a fresh JVM, Java 25.0.1, Windows 10, same machine:

| Run | loopBind ns/op | HDOps.bind ns/op | bind ratio | loopHamming ns/op | HDOps.hamming ns/op |
|---|---|---|---|---|---|
| 1 | 571.88 | 640.44 | 0.89 | 78.70 | 913.77 |
| 2 | 608.55 | 409.97 | 1.48 | 90.72 | 1107.06 |
| 3 | 477.09 | 402.11 | 1.19 | 96.38 | 989.42 |
| 4 | 408.85 | 324.87 | 1.26 | 95.81 | 944.56 |
| 5 | 467.28 | 316.55 | 1.48 | 91.15 | 974.63 |
| 6 | 431.71 | 370.17 | 1.17 | 101.77 | 999.23 |
| 7 | 429.36 | 331.72 | 1.29 | 85.27 | 954.47 |
| 8 | 397.54 | 350.24 | 1.14 | 98.74 | 991.56 |

- **`bind`:** the ratio ranged from **0.89 to 1.48** (median 1.23). Once it was slower. No fixed speed-up can be claimed from this harness; an earlier README figure of "1.78× faster" did not reproduce.
- **`hamming`:** the loop was faster in every run, by about 10–12× (79–102 ns against 914–1107 ns). Why (C2 vectorisation of the loop, the 2.4 KB unrolled method exceeding inlining limits) has not been checked.

To compare on your machine, run the benchmark several times and report the spread, or port it to JMH.

## Class-file parser

`parseClassFile` walks each method's code by real instruction lengths (all JVM SE opcodes, `tableswitch`/`lookupswitch` padding from the start of the code, `wide`) and refuses reserved opcodes and truncated instructions, so `lxorCount` and `branchCount` are exact for any valid class, not only the ones this package emits. Branches counted: `if*`, `goto`, `goto_w`, `jsr`, `jsr_w`, `ret`, `tableswitch`, `lookupswitch`, `ifnull`, `ifnonnull`. Constant-pool strings are decoded as modified UTF-8. `instructionLength(code, pc)` and `decodeModifiedUtf8(bytes)` are exported. `java/BytecodeDisassembler.java` uses the same rules.

The emitted `bind`/`hamming` do not check array lengths: arrays shorter than `words` throw `ArrayIndexOutOfBoundsException`.

## Quick Start

```bash
npm test
```

```bash
mkdir -p java/out
javac -d java/out java/GenerateBytecode.java java/BytecodeDisassembler.java
java -cp java/out GenerateBytecode java/out
javac -cp java/out -d java/out java/out/HDOps.java java/HDOpsBenchmark.java
java -cp java/out BytecodeDisassembler java/out/HDOps.class
java -cp java/out HDOpsBenchmark
```

## License

Apache-2.0
