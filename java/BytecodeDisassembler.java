import java.io.ByteArrayInputStream;
import java.io.DataInputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;

public class BytecodeDisassembler {
    private static final int OP_LXOR = 0x83;

    // Control-transfer instructions (returns and athrow excluded), JVMS 17 chapter 6.
    private static boolean isBranch(int op) {
        return (op >= 0x99 && op <= 0xAB) || op == 0xC6 || op == 0xC7 || op == 0xC8 || op == 0xC9;
    }

    private static int s32(byte[] code, int at, int pc) {
        if (at + 4 > code.length) {
            throw new IllegalStateException("switch at pc " + pc + " is cut off by the end of the code");
        }
        return ((code[at] & 0xFF) << 24) | ((code[at + 1] & 0xFF) << 16) | ((code[at + 2] & 0xFF) << 8) | (code[at + 3] & 0xFF);
    }

    /**
     * Length of the instruction at code[pc] following the JVM specification:
     * tableswitch/lookupswitch padding is measured from the start of the code
     * array; wide doubles the index (iinc also its constant). Reserved opcodes
     * (0xCA..0xFF) and truncated instructions are refused.
     */
    static int instructionLength(byte[] code, int pc) {
        int op = code[pc] & 0xFF;
        int len;
        if (op > 0xC9) {
            throw new IllegalStateException(String.format("Reserved or unused opcode 0x%02X at pc %d", op, pc));
        } else if (op == 0xAA || op == 0xAB) {
            int base = pc + 1 + ((4 - ((pc + 1) % 4)) % 4);
            if (op == 0xAA) {
                int low = s32(code, base + 4, pc);
                int high = s32(code, base + 8, pc);
                if (low > high) throw new IllegalStateException("tableswitch at pc " + pc + " has low > high");
                len = base - pc + 12 + (high - low + 1) * 4;
            } else {
                int npairs = s32(code, base + 4, pc);
                if (npairs < 0) throw new IllegalStateException("lookupswitch at pc " + pc + " has negative npairs");
                len = base - pc + 8 + npairs * 8;
            }
        } else if (op == 0xC4) {
            if (pc + 1 >= code.length) throw new IllegalStateException("wide at pc " + pc + " is cut off");
            int inner = code[pc + 1] & 0xFF;
            if (inner == 0x84) len = 6;
            else if ((inner >= 0x15 && inner <= 0x19) || (inner >= 0x36 && inner <= 0x3A) || inner == 0xA9) len = 4;
            else throw new IllegalStateException(String.format("wide at pc %d cannot modify 0x%02X", pc, inner));
        } else {
            len = 1 + switch (op) {
                case 0x10, 0x12, 0x15, 0x16, 0x17, 0x18, 0x19,
                     0x36, 0x37, 0x38, 0x39, 0x3A, 0xA9, 0xBC -> 1;
                case 0x11, 0x13, 0x14, 0x84,
                     0x99, 0x9A, 0x9B, 0x9C, 0x9D, 0x9E,
                     0x9F, 0xA0, 0xA1, 0xA2, 0xA3, 0xA4,
                     0xA5, 0xA6, 0xA7, 0xA8,
                     0xB2, 0xB3, 0xB4, 0xB5, 0xB6, 0xB7, 0xB8,
                     0xBB, 0xBD, 0xC0, 0xC1, 0xC6, 0xC7 -> 2;
                case 0xC5 -> 3;
                case 0xB9, 0xBA, 0xC8, 0xC9 -> 4;
                default -> 0;
            };
        }
        if (pc + len > code.length) {
            throw new IllegalStateException(String.format("Instruction 0x%02X at pc %d is cut off by the end of the code", op, pc));
        }
        return len;
    }

    public static void main(String[] args) throws IOException {
        Path classPath = Path.of(args.length > 0 ? args[0] : "HDOps.class");
        byte[] raw = Files.readAllBytes(classPath);
        DataInputStream in = new DataInputStream(new ByteArrayInputStream(raw));

        int magic = in.readInt();
        if (magic != 0xCAFEBABE) {
            throw new IllegalStateException(String.format("Bad magic: 0x%08X", magic));
        }
        int minor = in.readUnsignedShort();
        int major = in.readUnsignedShort();
        int cpCount = in.readUnsignedShort();
        String[] utf8 = new String[cpCount];

        for (int i = 1; i < cpCount; i++) {
            int tag = in.readUnsignedByte();
            switch (tag) {
                case 1 -> {
                    utf8[i] = in.readUTF(); // class files use modified UTF-8 (JVMS 4.4.7)
                }
                case 3, 4 -> in.readInt();
                case 5, 6 -> {
                    in.readLong();
                    i++;
                }
                case 7, 8, 16, 19, 20 -> in.readUnsignedShort();
                case 9, 10, 11, 12, 17, 18 -> {
                    in.readUnsignedShort();
                    in.readUnsignedShort();
                }
                case 15 -> {
                    in.readUnsignedByte();
                    in.readUnsignedShort();
                }
                default -> throw new IllegalStateException("Unsupported CP tag: " + tag);
            }
        }

        in.readUnsignedShort(); // access_flags
        in.readUnsignedShort(); // this_class
        in.readUnsignedShort(); // super_class
        int ifaces = in.readUnsignedShort();
        in.skipBytes(ifaces * 2);

        int fields = in.readUnsignedShort();
        for (int i = 0; i < fields; i++) {
            in.skipBytes(6);
            int ac = in.readUnsignedShort();
            for (int a = 0; a < ac; a++) {
                in.readUnsignedShort();
                in.skipBytes(in.readInt());
            }
        }

        int methods = in.readUnsignedShort();
        int totalLxor = 0;
        int totalBranches = 0;

        System.out.printf("Class: %s | magic=0x%08X | version=%d.%d | bytes=%d%n",
                classPath.getFileName(), magic, major, minor, raw.length);

        for (int m = 0; m < methods; m++) {
            in.readUnsignedShort();
            String name = utf8[in.readUnsignedShort()];
            String desc = utf8[in.readUnsignedShort()];
            int ac = in.readUnsignedShort();
            int methodLxor = 0;
            int methodBranches = 0;
            int codeLen = 0;

            for (int a = 0; a < ac; a++) {
                String attrName = utf8[in.readUnsignedShort()];
                int attrLen = in.readInt();
                if ("Code".equals(attrName)) {
                    in.readUnsignedShort(); // max_stack
                    in.readUnsignedShort(); // max_locals
                    codeLen = in.readInt();
                    byte[] code = in.readNBytes(codeLen);
                    int pc = 0;
                    while (pc < code.length) {
                        int op = code[pc] & 0xFF;
                        if (op == OP_LXOR) methodLxor++;
                        if (isBranch(op)) methodBranches++;
                        pc += instructionLength(code, pc);
                    }
                    int exLen = in.readUnsignedShort();
                    in.skipBytes(exLen * 8);
                    int subAc = in.readUnsignedShort();
                    for (int sa = 0; sa < subAc; sa++) {
                        in.readUnsignedShort();
                        in.skipBytes(in.readInt());
                    }
                } else {
                    in.skipBytes(attrLen);
                }
            }
            totalLxor += methodLxor;
            totalBranches += methodBranches;
            System.out.printf("  Method %s%s: code=%dB lxor(0x83)=%d branches=%d%n",
                    name, desc, codeLen, methodLxor, methodBranches);
        }

        System.out.printf("TOTAL lxor(0x83)=%d | TOTAL branches=%d%n", totalLxor, totalBranches);
        if (totalLxor != 314 || totalBranches != 0) {
            throw new IllegalStateException("Expected 314 lxor and 0 branches, got lxor=" + totalLxor + " branches=" + totalBranches);
        }
    }
}
