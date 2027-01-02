package expo.modules.listen;

/** A Fourier transform in place, for a size that is a power of 2. Numbers go in at the places that {@link #order} gives. */
final class Fourier {
  final int[] order;
  private final int size;
  private final double[] cos;
  private final double[] sin;

  Fourier(int size) {
    this.size = size;
    int bits = Integer.numberOfTrailingZeros(size);
    cos = new double[size / 2];
    sin = new double[size / 2];
    for (int i = 0; i < size / 2; i++) {
      cos[i] = Math.cos(2 * Math.PI * i / size);
      sin[i] = -Math.sin(2 * Math.PI * i / size);
    }
    order = new int[size];
    for (int i = 0; i < size; i++) order[i] = Integer.reverse(i) >>> (32 - bits);
  }

  void run(double[] re, double[] im) {
    for (int half = 1; half < size; half *= 2) {
      int step = size / (2 * half);
      for (int i = 0; i < half; i++) {
        double c = cos[i * step];
        double s = sin[i * step];
        for (int a = i; a < size; a += 2 * half) {
          int b = a + half;
          double x = re[b] * c - im[b] * s;
          double y = re[b] * s + im[b] * c;
          re[b] = re[a] - x;
          im[b] = im[a] - y;
          re[a] += x;
          im[a] += y;
        }
      }
    }
  }
}
