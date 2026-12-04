export const DEFAULT_WORDS: number;
export const BITS_PER_WORD: number;
export const OP_LXOR: number;
export const JVM_MAGIC: number;

export interface ParsedMethodSummary {
  name: string;
  descriptor: string;
  accessFlags: number;
  maxStack: number;
  maxLocals: number;
  codeLength: number;
  lxorCount: number;
  branchCount: number;
  instructions: Array<{ pc: number; opcode: number; mnemonic: string; length: number }>;
}

export interface ParsedClassFile {
  magic: string;
  minorVersion: number;
  majorVersion: number;
  constantPoolCount: number;
  accessFlags: number;
  className: string;
  superClassName: string;
  totalBytes: number;
  totalLxorCount: number;
  totalBranchCount: number;
  methods: ParsedMethodSummary[];
}

export function emitHdOpsClassFile(words?: number, className?: string): Uint8Array;
export function parseClassFile(input: Uint8Array | ArrayBuffer): ParsedClassFile;
export function popcount64(value: bigint): number;
export function bindVectors(a: BigUint64Array, b: BigUint64Array): BigUint64Array;
export function hammingDistance(a: BigUint64Array, b: BigUint64Array): number;
/** Byte length of the instruction at code[pc] (JVMS 17 ch. 6); throws on reserved opcodes or truncation. */
export function instructionLength(code: Uint8Array, pc: number): number;
/** Decode a CONSTANT_Utf8 payload (modified UTF-8, JVMS 4.4.7). */
export function decodeModifiedUtf8(bytes: Uint8Array): string;
