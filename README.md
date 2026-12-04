# `@eyeoverthink/jvm-hdops-bytecode`

Zero-dependency **JVM `.class` binary emitter & disassembler** (`0xCAFEBABE`) for unrolled branchless `157 × lxor` (`0x83`) hyperdimensional vector binding (`157 × 64 = 10,048` bits) and `Long.bitCount` Hamming distance, paired with Java source generation and empirical HotSpot JIT benchmarks.

**Live Explorer:** https://eyeoverthink.github.io/jvm-hdops-bytecode/

## Verified Architecture
- **`src/jvm-hdops.js`** (`emitHdOpsClassFile`, `parseClassFile`): Emits a spec-valid Java 8+ `.class` file directly in JavaScript/Browser without `javac` (`157` unrolled `lxor` in `bind([J[J)[J` + `157` unrolled `lxor` in `hamming([J[J)I` = **`314` `lxor` opcodes, `0` branches**).
- **`java/GenerateBytecode.java` & `java/BytecodeDisassembler.java`**: Generates unrolled `HDOps.java`, compiles via `javac`, and parses `HDOps.class` directly from `0xCAFEBABE` + Constant Pool + `Code` attributes to assert `314` `0x83` (`lxor`) opcodes and `0` branch opcodes.
- **`java/HDOpsBenchmark.java`**: Empirical HotSpot JIT benchmark (`100k` warmup, `1,000,000` iterations on Java 25):
  - `HDOps.bind` (unrolled `157 × lxor`, `0` branches): **`365.71 ns/op`** vs `loopBind` **`651.46 ns/op`** (`1.78×` faster).
  - `loopHamming` (`for` loop): **`90.17 ns/op`** vs `HDOps.hamming` (`945.26 ns/op`) — HotSpot C2 auto-vectorizes the compact loop with SIMD `popcnt`, whereas the `2405 B` unrolled method exceeds C2's inlining/vectorization threshold.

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
