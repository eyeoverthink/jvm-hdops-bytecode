/**
 * Zero-dependency JVM .class binary emitter & disassembler for unrolled branchless
 * 157x lxor (0x83) hyperdimensional vector binding and Long.bitCount Hamming distance.
 */

export const DEFAULT_WORDS = 157;
export const BITS_PER_WORD = 64;
export const OP_LXOR = 0x83;
export const JVM_MAGIC = 0xcafebabe;

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

const BRANCH_OPCODES = new Set([
  0x99, 0x9a, 0x9b, 0x9c, 0x9d, 0x9e, // ifeq..ifle
  0x9f, 0xa0, 0xa1, 0xa2, 0xa3, 0xa4, // if_icmpeq..if_icmple
  0xa5, 0xa6,                         // if_acmpeq, if_acmpne
  0xa7, 0xa8,                         // goto, jsr
  0xc6, 0xc7,                         // ifnull, ifnonnull
  0xc8, 0xc9                          // goto_w, jsr_w
]);

const OPCODE_NAMES = {
  0x00: ["nop", 0],
  0x03: ["iconst_0", 0],
  0x04: ["iconst_1", 0],
  0x05: ["iconst_2", 0],
  0x06: ["iconst_3", 0],
  0x07: ["iconst_4", 0],
  0x08: ["iconst_5", 0],
  0x10: ["bipush", 1],
  0x11: ["sipush", 2],
  0x12: ["ldc", 1],
  0x15: ["iload", 1],
  0x1a: ["iload_0", 0],
  0x1b: ["iload_1", 0],
  0x1c: ["iload_2", 0],
  0x1d: ["iload_3", 0],
  0x2a: ["aload_0", 0],
  0x2b: ["aload_1", 0],
  0x2c: ["aload_2", 0],
  0x2d: ["aload_3", 0],
  0x2f: ["laload", 0],
  0x3b: ["istore_0", 0],
  0x3c: ["istore_1", 0],
  0x3d: ["istore_2", 0],
  0x3e: ["istore_3", 0],
  0x4b: ["astore_0", 0],
  0x4c: ["astore_1", 0],
  0x4d: ["astore_2", 0],
  0x4e: ["astore_3", 0],
  0x50: ["lastore", 0],
  0x60: ["iadd", 0],
  0x83: ["lxor", 0],
  0x84: ["iinc", 2],
  0xa7: ["goto", 2],
  0xac: ["ireturn", 0],
  0xb0: ["areturn", 0],
  0xb1: ["return", 0],
  0xb7: ["invokespecial", 2],
  0xb8: ["invokestatic", 2],
  0xbc: ["newarray", 1],
  0xc8: ["goto_w", 4]
};

class ByteWriter {
  constructor() {
    this.buf = [];
  }
  u1(v) { this.buf.push(v & 0xff); }
  u2(v) { this.buf.push((v >>> 8) & 0xff, v & 0xff); }
  u4(v) {
    this.buf.push((v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff);
  }
  bytes(arr) {
    for (let i = 0; i < arr.length; i++) this.buf.push(arr[i] & 0xff);
  }
  toUint8Array() { return Uint8Array.from(this.buf); }
}

function pushIntOpcodes(out, value) {
  if (value >= 0 && value <= 5) {
    out.push(0x03 + value);
  } else if (value >= -128 && value <= 127) {
    out.push(0x10, value & 0xff);
  } else if (value >= -32768 && value <= 32767) {
    out.push(0x11, (value >> 8) & 0xff, value & 0xff);
  } else {
    throw new RangeError(`Index ${value} exceeds sipush range`);
  }
}

function writeMethod(w, accessFlags, nameIdx, descIdx, codeAttrNameIdx, maxStack, maxLocals, codeBytes) {
  w.u2(accessFlags);
  w.u2(nameIdx);
  w.u2(descIdx);
  w.u2(1); // attributes_count = 1 (Code)
  w.u2(codeAttrNameIdx);
  w.u4(2 + 2 + 4 + codeBytes.length + 2 + 2); // Code attribute_length
  w.u2(maxStack);
  w.u2(maxLocals);
  w.u4(codeBytes.length);
  w.bytes(codeBytes);
  w.u2(0); // exception_table_length
  w.u2(0); // code attributes_count
}

/**
 * Emit a complete, spec-valid JVM .class file (Java 8+ major=52) containing:
 *   - `<init>()V`
 *   - `public static long[] bind(long[] a, long[] b)` with `words` unrolled branchless `lxor`
 *   - `public static int hamming(long[] a, long[] b)` with `words` unrolled branchless `lxor` + `Long.bitCount`
 * @param {number} [words=157]
 * @param {string} [className="HDOps"]
 * @returns {Uint8Array}
 */
export function emitHdOpsClassFile(words = DEFAULT_WORDS, className = "HDOps") {
  if (!Number.isInteger(words) || words < 1 || words > 2048) {
    throw new RangeError(`words must be integer in [1, 2048], got ${words}`);
  }
  const internalName = className.replaceAll(".", "/");
  const w = new ByteWriter();

  // Magic & Version (52.0 = Java 8)
  w.u4(JVM_MAGIC);
  w.u2(0);
  w.u2(52);

  // Constant Pool (indices 1..19, count = 20)
  const cpUtf8 = (str) => {
    const b = textEncoder.encode(str);
    w.u1(1);
    w.u2(b.length);
    w.bytes(b);
  };
  w.u2(20);
  cpUtf8(internalName);           // #1
  w.u1(7); w.u2(1);               // #2 Class -> #1
  cpUtf8("java/lang/Object");     // #3
  w.u1(7); w.u2(3);               // #4 Class -> #3
  cpUtf8("<init>");               // #5
  cpUtf8("()V");                  // #6
  w.u1(12); w.u2(5); w.u2(6);     // #7 NameAndType <init>:()V
  w.u1(10); w.u2(4); w.u2(7);     // #8 Methodref Object.<init>:()V
  cpUtf8("java/lang/Long");       // #9
  w.u1(7); w.u2(9);               // #10 Class -> #9
  cpUtf8("bitCount");             // #11
  cpUtf8("(J)I");                 // #12
  w.u1(12); w.u2(11); w.u2(12);   // #13 NameAndType bitCount:(J)I
  w.u1(10); w.u2(10); w.u2(13);   // #14 Methodref Long.bitCount:(J)I
  cpUtf8("Code");                 // #15
  cpUtf8("bind");                 // #16
  cpUtf8("([J[J)[J");             // #17
  cpUtf8("hamming");              // #18
  cpUtf8("([J[J)I");              // #19

  // Access flags, this_class, super_class, interfaces, fields
  w.u2(0x0021); // ACC_PUBLIC | ACC_SUPER
  w.u2(2);
  w.u2(4);
  w.u2(0); // interfaces_count
  w.u2(0); // fields_count

  // Methods (3)
  w.u2(3);

  // 1. <init>()V
  writeMethod(w, 0x0001, 5, 6, 15, 1, 1, [0x2a, 0xb7, 0x00, 0x08, 0xb1]);

  // 2. public static long[] bind(long[] a, long[] b)
  const bindCode = [];
  pushIntOpcodes(bindCode, words);
  bindCode.push(0xbc, 0x0b, 0x4d); // newarray T_LONG(11), astore_2
  for (let i = 0; i < words; i++) {
    bindCode.push(0x2c);          // aload_2 (out)
    pushIntOpcodes(bindCode, i);
    bindCode.push(0x2a);          // aload_0 (a)
    pushIntOpcodes(bindCode, i);
    bindCode.push(0x2f);          // laload
    bindCode.push(0x2b);          // aload_1 (b)
    pushIntOpcodes(bindCode, i);
    bindCode.push(0x2f);          // laload
    bindCode.push(OP_LXOR, 0x50); // lxor, lastore
  }
  bindCode.push(0x2c, 0xb0);      // aload_2, areturn
  writeMethod(w, 0x0009, 16, 17, 15, 6, 3, bindCode);

  // 3. public static int hamming(long[] a, long[] b)
  const hamCode = [0x03, 0x3d];   // iconst_0, istore_2 (dist)
  for (let i = 0; i < words; i++) {
    hamCode.push(0x1c);           // iload_2
    hamCode.push(0x2a);           // aload_0
    pushIntOpcodes(hamCode, i);
    hamCode.push(0x2f);           // laload
    hamCode.push(0x2b);           // aload_1
    pushIntOpcodes(hamCode, i);
    hamCode.push(0x2f);           // laload
    hamCode.push(OP_LXOR);        // lxor
    hamCode.push(0xb8, 0x00, 0x0e); // invokestatic #14 Long.bitCount:(J)I
    hamCode.push(0x60, 0x3d);     // iadd, istore_2
  }
  hamCode.push(0x1c, 0xac);       // iload_2, ireturn
  writeMethod(w, 0x0009, 18, 19, 15, 5, 3, hamCode);

  w.u2(0); // class attributes_count
  return w.toUint8Array();
}

/**
 * Parse and disassemble a JVM .class binary, extracting constant pool entries,
 * method Code attributes, exact lxor (0x83) counts, and branch counts.
 * @param {Uint8Array|ArrayBuffer} input
 */
export function parseClassFile(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let pos = 0;

  const u1 = () => bytes[pos++];
  const u2 = () => { const v = view.getUint16(pos, false); pos += 2; return v; };
  const u4 = () => { const v = view.getUint32(pos, false); pos += 4; return v; };

  const magic = u4();
  if (magic !== JVM_MAGIC) {
    throw new Error(`Invalid JVM magic: 0x${magic.toString(16).toUpperCase()}`);
  }
  const minorVersion = u2();
  const majorVersion = u2();
  const cpCount = u2();
  const cp = new Array(cpCount).fill(null);

  for (let i = 1; i < cpCount; i++) {
    const tag = u1();
    switch (tag) {
      case 1: {
        const len = u2();
        const str = textDecoder.decode(bytes.slice(pos, pos + len));
        pos += len;
        cp[i] = { tag, kind: "Utf8", value: str };
        break;
      }
      case 3:
      case 4:
        cp[i] = { tag, kind: tag === 3 ? "Integer" : "Float", raw: u4() };
        break;
      case 5:
      case 6:
        pos += 8;
        cp[i] = { tag, kind: tag === 5 ? "Long" : "Double" };
        i++; // 8-byte constants consume 2 CP slots
        break;
      case 7:
      case 8:
      case 16:
      case 19:
      case 20:
        cp[i] = { tag, kind: tag === 7 ? "Class" : "Ref16", index: u2() };
        break;
      case 9:
      case 10:
      case 11:
      case 12:
      case 17:
      case 18:
        cp[i] = { tag, kind: tag === 10 ? "Methodref" : tag === 12 ? "NameAndType" : "Pair", a: u2(), b: u2() };
        break;
      case 15:
        u1(); u2();
        cp[i] = { tag, kind: "MethodHandle" };
        break;
      default:
        throw new Error(`Unsupported constant pool tag ${tag} at index ${i}`);
    }
  }

  const getUtf8 = (idx) => cp[idx]?.value ?? `#${idx}`;
  const accessFlags = u2();
  const thisClassIdx = u2();
  const superClassIdx = u2();
  const interfacesCount = u2();
  pos += interfacesCount * 2;

  const fieldsCount = u2();
  for (let i = 0; i < fieldsCount; i++) {
    pos += 6;
    const attrCount = u2();
    for (let a = 0; a < attrCount; a++) {
      u2();
      const attrLen = u4();
      pos += attrLen;
    }
  }

  const methodsCount = u2();
  const methods = [];
  let totalLxorCount = 0;
  let totalBranchCount = 0;

  for (let m = 0; m < methodsCount; m++) {
    const mFlags = u2();
    const name = getUtf8(u2());
    const descriptor = getUtf8(u2());
    const attrCount = u2();

    let codeBytes = new Uint8Array(0);
    let maxStack = 0;
    let maxLocals = 0;
    for (let a = 0; a < attrCount; a++) {
      const attrName = getUtf8(u2());
      const attrLen = u4();
      if (attrName === "Code") {
        const attrStart = pos;
        maxStack = u2();
        maxLocals = u2();
        const codeLen = u4();
        codeBytes = bytes.slice(pos, pos + codeLen);
        pos = attrStart + attrLen;
      } else {
        pos += attrLen;
      }
    }

    const instructions = [];
    let lxorCount = 0;
    let branchCount = 0;
    let pc = 0;
    while (pc < codeBytes.length) {
      const opcode = codeBytes[pc];
      if (opcode === OP_LXOR) lxorCount++;
      if (BRANCH_OPCODES.has(opcode)) branchCount++;
      const info = OPCODE_NAMES[opcode];
      const opName = info ? info[0] : `op_0x${opcode.toString(16)}`;
      const opLen = info ? info[1] : 0;
      instructions.push({ pc, opcode, mnemonic: opName });
      pc += 1 + opLen;
    }

    totalLxorCount += lxorCount;
    totalBranchCount += branchCount;
    methods.push({
      name,
      descriptor,
      accessFlags: mFlags,
      maxStack,
      maxLocals,
      codeLength: codeBytes.length,
      lxorCount,
      branchCount,
      instructions
    });
  }

  return {
    magic: `0x${magic.toString(16).toUpperCase()}`,
    minorVersion,
    majorVersion,
    constantPoolCount: cpCount,
    accessFlags,
    className: getUtf8(cp[thisClassIdx]?.index),
    superClassName: getUtf8(cp[superClassIdx]?.index),
    totalBytes: bytes.length,
    totalLxorCount,
    totalBranchCount,
    methods
  };
}

/**
 * Count set bits in a 64-bit BigInt.
 * @param {bigint} value
 * @returns {number}
 */
export function popcount64(value) {
  let v = BigInt.asUintN(64, value);
  let count = 0;
  while (v !== 0n) {
    v &= v - 1n;
    count++;
  }
  return count;
}

/**
 * Deterministic 64-bit word-array XOR binding matching HDOps.bind.
 * @param {BigUint64Array} a
 * @param {BigUint64Array} b
 * @returns {BigUint64Array}
 */
export function bindVectors(a, b) {
  if (a.length !== b.length) {
    throw new RangeError(`Vector lengths must match (${a.length} !== ${b.length})`);
  }
  const out = new BigUint64Array(a.length);
  for (let i = 0; i < a.length; i++) {
    out[i] = a[i] ^ b[i];
  }
  return out;
}

/**
 * Hamming distance across 64-bit word arrays matching HDOps.hamming.
 * @param {BigUint64Array} a
 * @param {BigUint64Array} b
 * @returns {number}
 */
export function hammingDistance(a, b) {
  if (a.length !== b.length) {
    throw new RangeError(`Vector lengths must match (${a.length} !== ${b.length})`);
  }
  let dist = 0;
  for (let i = 0; i < a.length; i++) {
    dist += popcount64(a[i] ^ b[i]);
  }
  return dist;
}
