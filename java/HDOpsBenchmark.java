public class HDOpsBenchmark {
    private static final int WORDS = 157;
    private static final int WARMUP_ITERS = 100_000;
    private static final int BENCH_ITERS = 1_000_000;

    private static long[] loopBind(long[] a, long[] b) {
        long[] out = new long[WORDS];
        for (int i = 0; i < WORDS; i++) {
            out[i] = a[i] ^ b[i];
        }
        return out;
    }

    private static int loopHamming(long[] a, long[] b) {
        int d = 0;
        for (int i = 0; i < WORDS; i++) {
            d += Long.bitCount(a[i] ^ b[i]);
        }
        return d;
    }

    public static void main(String[] args) {
        long[] a = new long[WORDS];
        long[] b = new long[WORDS];
        for (int i = 0; i < WORDS; i++) {
            a[i] = 0x9E3779B97F4A7C15L * (i + 1);
            b[i] = 0xBF58476D1CE4E5B9L ^ (i * 0x100000001B3L);
        }

        // Exact correctness check
        long[] boundLoop = loopBind(a, b);
        long[] boundUnrolled = HDOps.bind(a, b);
        for (int i = 0; i < WORDS; i++) {
            if (boundLoop[i] != boundUnrolled[i]) {
                throw new AssertionError("bind mismatch at word " + i);
            }
        }
        int hamLoop = loopHamming(a, b);
        int hamUnrolled = HDOps.hamming(a, b);
        if (hamLoop != hamUnrolled) {
            throw new AssertionError("hamming mismatch: " + hamLoop + " vs " + hamUnrolled);
        }

        // Warmup HotSpot JIT
        long sink = 0;
        for (int i = 0; i < WARMUP_ITERS; i++) {
            sink ^= loopBind(a, b)[i & 7];
            sink ^= HDOps.bind(a, b)[i & 7];
            sink += loopHamming(a, b);
            sink += HDOps.hamming(a, b);
        }

        long t0 = System.nanoTime();
        for (int i = 0; i < BENCH_ITERS; i++) {
            sink ^= loopBind(a, b)[0];
        }
        long t1 = System.nanoTime();
        for (int i = 0; i < BENCH_ITERS; i++) {
            sink ^= HDOps.bind(a, b)[0];
        }
        long t2 = System.nanoTime();
        for (int i = 0; i < BENCH_ITERS; i++) {
            sink += loopHamming(a, b);
        }
        long t3 = System.nanoTime();
        for (int i = 0; i < BENCH_ITERS; i++) {
            sink += HDOps.hamming(a, b);
        }
        long t4 = System.nanoTime();

        double nsLoopBind = (double) (t1 - t0) / BENCH_ITERS;
        double nsUnrolledBind = (double) (t2 - t1) / BENCH_ITERS;
        double nsLoopHam = (double) (t3 - t2) / BENCH_ITERS;
        double nsUnrolledHam = (double) (t4 - t3) / BENCH_ITERS;

        System.out.printf("Correctness: bind=EXACT (%d words) | hamming=%d bits%n", WORDS, hamUnrolled);
        System.out.printf("loopBind:     %.2f ns/op%n", nsLoopBind);
        System.out.printf("unrolledBind: %.2f ns/op%n", nsUnrolledBind);
        System.out.printf("loopHamming:  %.2f ns/op%n", nsLoopHam);
        System.out.printf("unrolledHam:  %.2f ns/op%n", nsUnrolledHam);
        System.out.printf("sink=%d%n", sink);
    }
}
