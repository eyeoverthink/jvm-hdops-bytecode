import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;

public class GenerateBytecode {
    public static final int WORDS = 157;

    public static void main(String[] args) throws IOException {
        Path outDir = Path.of(args.length > 0 ? args[0] : ".");
        Files.createDirectories(outDir);

        StringBuilder sb = new StringBuilder();
        sb.append("public class HDOps {\n");
        sb.append("    public static long[] bind(long[] a, long[] b) {\n");
        sb.append("        long[] out = new long[").append(WORDS).append("];\n");
        for (int i = 0; i < WORDS; i++) {
            sb.append("        out[").append(i).append("] = a[").append(i).append("] ^ b[").append(i).append("];\n");
        }
        sb.append("        return out;\n");
        sb.append("    }\n\n");

        sb.append("    public static int hamming(long[] a, long[] b) {\n");
        sb.append("        int d = 0;\n");
        for (int i = 0; i < WORDS; i++) {
            sb.append("        d += Long.bitCount(a[").append(i).append("] ^ b[").append(i).append("]);\n");
        }
        sb.append("        return d;\n");
        sb.append("    }\n");
        sb.append("}\n");

        Path outFile = outDir.resolve("HDOps.java");
        Files.writeString(outFile, sb.toString(), StandardCharsets.UTF_8);
        System.out.println("Generated " + outFile.toAbsolutePath() + " (" + WORDS + " unrolled words)");
    }
}
