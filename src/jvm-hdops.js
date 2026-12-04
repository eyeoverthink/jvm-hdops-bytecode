/**
 * Zero-dependency JVM .class binary emitter & disassembler for unrolled branchless
 * 157x lxor (0x83) hyperdimensional vector binding and Long.bitCount Hamming distance.
 */

export const DEFAULT_WORDS = 157;
export const BITS_PER_WORD = 64;
export const OP_LXOR = 0x83;
export const JVM_MAGIC = 0xcafebabe;

const textEncoder = new TextEncoder();

// Every instruction a class file may contain (JVMS 17, chapter 6), with the
// number of operand bytes that follow the opcode. tableswitch (0xaa),
// lookupswitch (0xab) and wide (0xc4) have variable length (-1) and are
// measured by instructionLength(). Opcodes 0xca..0xff are reserved or unused
// and must not appear in a class file.
const MNEMONICS = [
  "nop", "aconst_null", "iconst_m1", "iconst_0", "iconst_1", "iconst_2", "iconst_3", "iconst_4",
  "iconst_5", "lconst_0", "lconst_1", "fconst_0", "fconst_1", "fconst_2", "dconst_0", "dconst_1",
  "bipush", "sipush", "ldc", "ldc_w", "ldc2_w", "iload", "lload", "fload",
  "dload", "aload", "iload_0", "iload_1", "iload_2", "iload_3", "lload_0", "lload_1",
  "lload_2", "lload_3", "fload_0", "fload_1", "fload_2", "fload_3", "dload_0", "dload_1",
  "dload_2", "dload_3", "aload_0", "aload_1", "aload_2", "aload_3", "iaload", "laload",
  "faload", "daload", "aaload", "baload", "caload", "saload", "istore", "lstore",
  "fstore", "dstore", "astore", "istore_0", "istore_1", "istore_2", "istore_3", "lstore_0",
  "lstore_1", "lstore_2", "lstore_3", "fstore_0", "fstore_1", "fstore_2", "fstore_3", "dstore_0",
  "dstore_1", "dstore_2", "dstore_3", "astore_0", "astore_1", "astore_2", "astore_3", "iastore",
  "lastore", "fastore", "dastore", "aastore", "bastore", "castore", "sastore", "pop",
  "pop2", "dup", "dup_x1", "dup_x2", "dup2", "dup2_x1", "dup2_x2", "swap",
  "iadd", "ladd", "fadd", "dadd", "isub", "lsub", "fsub", "dsub",
  "imul", "lmul", "fmul", "dmul", "idiv", "ldiv", "fdiv", "ddiv",
  "irem", "lrem", "frem", "drem", "ineg", "lneg", "fneg", "dneg",
  "ishl", "lshl", "ishr", "lshr", "iushr", "lushr", "iand", "land",
  "ior", "lor", "ixor", "lxor", "iinc", "i2l", "i2f", "i2d",
  "l2i", "l2f", "l2d", "f2i", "f2l", "f2d", "d2i", "d2l",
  "d2f", "i2b", "i2c", "i2s", "lcmp", "fcmpl", "fcmpg", "dcmpl",
  "dcmpg", "ifeq", "ifne", "iflt", "ifge", "ifgt", "ifle", "if_icmpeq",
  "if_icmpne", "if_icmplt", "if_icmpge", "if_icmpgt", "if_icmple", "if_acmpeq", "if_acmpne", "goto",
  "jsr", "ret", "tableswitch", "lookupswitch", "ireturn", "lreturn", "freturn", "dreturn",
  "areturn", "return", "getstatic", "putstatic", "getfield", "putfield", "invokevirtual", "invokespecial",
  "invokestatic", "invokeinterface", "invokedynamic", "new", "newarray", "anewarray", "arraylength", "athrow",
  "checkcast", "instanceof", "monitorenter", "monitorexit", "wide", "multianewarray", "ifnull", "ifnonnull",
  "goto_w", "jsr_w"
];

function operandBytes(op) {
  if (op === 0x10 || op === 0x12 || op === 0xbc || op === 0xa9) return 1;      // bipush ldc newarray ret
  if ((op >= 0x15 && op <= 0x19) || (op >= 0x36 && op <= 0x3a)) return 1;      // xload/xstore index
  if (op === 0x11 || op === 0x13 || op === 0x14 || op === 0x84) return 2;      // sipush ldc_w ldc2_w iinc
  if (op >= 0x99 && op <= 0xa8) return 2;                                       // if*, goto, jsr
  if (op >= 0xb2 && op <= 0xb8) return 2;                                       // field + invoke
  if (op === 0xbb || op === 0xbd || op === 0xc0 || op === 0xc1) return 2;      // new anewarray checkcast instanceof
  if (op === 0xc6 || op === 0xc7) return 2;                                     // ifnull ifnonnull
  if (op === 0xc5) return 3;                                                    // multianewarray
  if (op === 0xb9 || op === 0xba || op === 0xc8 || op === 0xc9) return 4;      // invokeinterface invokedynamic goto_w jsr_w
  if (op === 0xaa || op === 0xab || op === 0xc4) return -1;                    // variable
  return 0;
}

/** Instructions that transfer control somewhere other than the next instruction (returns and athrow excluded). */
const BRANCH_OPCODES = new Set([
  0x99, 0x9a, 0x9b, 0x9c, 0x9d, 0x9e, // ifeq..ifle
  0x9f, 0xa0, 0xa1, 0xa2, 0xa3, 0xa4, // if_icmpeq..if_icmple
  0xa5, 0xa6,                         // if_acmpeq, if_acmpne
  0xa7, 0xa8, 0xa9,                   // goto, jsr, ret
  0xaa, 0xab,                         // tableswitch, lookupswitch
  0xc6, 0xc7,                         // ifnull, ifnonnull
  0xc8, 0xc9                          // goto_w, jsr_w
]);

/**
 * Length in bytes of the instruction that starts at code[pc], following the JVM
 * specification: tableswitch/lookupswitch padding is measured from the start of
 * the code array, and wide doubles the index operand (iinc also its constant).
 * Throws on reserved/unused opcodes and on instructions cut off by the end of code.
 * @param {Uint8Array} code
 * @param {number} pc
 * @returns {number}
 */
export function instructionLength(code, pc) {
  const op = code[pc];
  if (op === undefined) throw new RangeError(`No instruction at pc ${pc}`);
  if (op > 0xc9) throw new Error(`Reserved or unused opcode 0x${op.toString(16)} at pc ${pc}`);
  let len;
  const need = (n) => {
    if (pc + n > code.length) throw new RangeError(`Instruction ${MNEMONICS[op]} at pc ${pc} is cut off by the end of the code (needs ${n} bytes, ${code.length - pc} left)`);
  };
  const s32 = (at) => { need(at - pc + 4); return ((code[at] << 24) | (code[at + 1] << 16) | (code[at + 2] << 8) | code[at + 3]) | 0; };
  if (op === 0xaa || op === 0xab) {
    const base = pc + 1 + ((4 - ((pc + 1) % 4)) % 4); // 0-3 padding bytes so operands are 4-aligned
    if (op === 0xaa) {
      const low = s32(base + 4);
      const high = s32(base + 8);
      if (low > high) throw new Error(`tableswitch at pc ${pc} has low ${low} > high ${high}`);
      len = base - pc + 12 + (high - low + 1) * 4;
    } else {
      const npairs = s32(base + 4);
      if (npairs < 0) throw new Error(`lookupswitch at pc ${pc} has negative npairs ${npairs}`);
      len = base - pc + 8 + npairs * 8;
    }
  } else if (op === 0xc4) {
    need(2);
    const inner = code[pc + 1];
    if (inner === 0x84) len = 6;                                  // wide iinc idx16 const16
    else if ((inner >= 0x15 && inner <= 0x19) || (inner >= 0x36 && inner <= 0x3a) || inner === 0xa9) len = 4;
    else throw new Error(`wide at pc ${pc} modifies 0x${inner.toString(16)}, which wide cannot modify`);
  } else {
    len = 1 + operandBytes(op);
  }
  need(len);
  return len;
}

/**
 * Decode a CONSTANT_Utf8 payload. Class files use modified UTF-8 (JVMS 4.4.7):
 * U+0000 is written as C0 80 and supplementary characters as two 3-byte
 * surrogates, so a standard UTF-8 decoder mangles both.
 * @param {Uint8Array} b
 * @returns {string}
 */
export function decodeModifiedUtf8(b) {
  const units = [];
  for (let i = 0; i < b.length;) {
    const x = b[i];
    if (x < 0x80 && x !== 0) { units.push(x); i += 1; }
    else if ((x & 0xe0) === 0xc0 && i + 1 < b.length && (b[i + 1] & 0xc0) === 0x80) {
      units.push(((x & 0x1f) << 6) | (b[i + 1] & 0x3f)); i += 2;
    } else if ((x & 0xf0) === 0xe0 && i + 2 < b.length && (b[i + 1] & 0xc0) === 0x80 && (b[i + 2] & 0xc0) === 0x80) {
      units.push(((x & 0x0f) << 12) | ((b[i + 1] & 0x3f) << 6) | (b[i + 2] & 0x3f)); i += 3;
    } else {
      throw new Error(`Invalid modified UTF-8 byte 0x${x.toString(16)} at offset ${i}`);
    }
  }
  let out = "";
  for (let i = 0; i < units.length; i += 4096) out += String.fromCharCode(...units.slice(i, i + 4096));
  return out;
}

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
        const str = decodeModifiedUtf8(bytes.subarray(pos, pos + len));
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
      const length = instructionLength(codeBytes, pc);
      if (opcode === OP_LXOR) lxorCount++;
      if (BRANCH_OPCODES.has(opcode)) branchCount++;
      const mnemonic = opcode === 0xc4 ? `wide ${MNEMONICS[codeBytes[pc + 1]]}` : MNEMONICS[opcode];
      instructions.push({ pc, opcode, mnemonic, length });
      pc += length;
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
