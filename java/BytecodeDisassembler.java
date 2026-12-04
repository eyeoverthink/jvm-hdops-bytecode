import java.io.ByteArrayInputStream;
import java.io.DataInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;

public class BytecodeDisassembler {
    private static final int OP_LXOR = 0x83;

    private static boolean isBranch(int op) {
        return (op >= 0x99 && op <= 0xA8) || op == 0xC6 || op == 0xC7 || op == 0xC8 || op == 0xC9;
    }

    private static int operandLength(int op) {
        return switch (op) {
            case 0x10, 0x12, 0x15, 0x16, 0x17, 0x18, 0x19,
                 0x36, 0x37, 0x38, 0x39, 0x3A, 0xBC -> 1;
            case 0x11, 0x13, 0x14, 0x84,
                 0x99, 0x9A, 0x9B, 0x9C, 0x9D, 0x9E,
                 0x9F, 0xA0, 0xA1, 0xA2, 0xA3, 0xA4,
                 0xA5, 0xA6, 0xA7, 0xA8,
                 0xB2, 0xB3, 0xB4, 0xB5, 0xB6, 0xB7, 0xB8,
                 0xBB, 0xBD, 0xC0, 0xC1, 0xC6, 0xC7 -> 2;
            case 0xB9, 0xBA, 0xC5 -> 4;
            case 0xC8, 0xC9 -> 4;
            default -> 0;
        };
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
                    int len = in.readUnsignedShort();
                    byte[] b = in.readNBytes(len);
                    utf8[i] = new String(b, StandardCharsets.UTF_8);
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
                        pc += 1 + operandLength(op);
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
