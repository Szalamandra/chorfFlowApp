package expo.modules.listen;

import java.util.Arrays;

/** Finds out how much higher or lower than usual a recording is tuned. */
final class Tuning {
  private static final int SIZE = 8192;

  private Tuning() {}

  /** In cents, from -50 to 49. The usual tuning, with an A of 440 Hz, is 0. */
  static int cents(Samples sound, int rate) {
    Fourier fourier = new Fourier(SIZE);
    double[] votes = new double[100];
    double[] re = new double[SIZE];
    double[] im = new double[SIZE];
    double[] loud = new double[SIZE / 2];
    // About 200 places of the song are enough.
    int step = Math.max(SIZE / 2, (sound.length() - SIZE) / 200);
    for (int from = 0; from + SIZE <= sound.length(); from += step) {
      float[] part = sound.part(from, from + SIZE);
      for (int i = 0; i < SIZE; i++) {
        re[fourier.order[i]] = part[i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / SIZE));
        im[i] = 0;
      }
      fourier.run(re, im);
      double most = 0;
      for (int k = 0; k < SIZE / 2; k++) {
        loud[k] = Math.sqrt(re[k] * re[k] + im[k] * im[k]);
        most = Math.max(most, loud[k]);
      }
      if (most < 1e-3) continue;
      int low = 160 * SIZE / rate;
      int high = Math.min(SIZE / 2 - 2, 1800 * SIZE / rate);
      for (int k = low; k < high; k++) {
        if (loud[k] < most * 0.1 || loud[k] < loud[k - 1] || loud[k] <= loud[k + 1]) continue;
        double a = Math.log(loud[k - 1] + 1e-12);
        double b = Math.log(loud[k] + 1e-12);
        double c = Math.log(loud[k + 1] + 1e-12);
        double place = k + 0.5 * (a - c) / (a - 2 * b + c);
        double tone = 1200 * Math.log(place * rate / SIZE / 440) / Math.log(2);
        votes[(int) Math.floorMod(Math.round(tone) + 50L, 100L)] += Math.sqrt(loud[k] / most);
      }
    }
    // The middle of the fullest part of the circle.
    int best = 50;
    double full = 0;
    for (int c = 0; c < 100; c++) {
      double sum = 0;
      for (int d = -8; d <= 8; d++) sum += votes[Math.floorMod(c + d, 100)] * (9 - Math.abs(d));
      if (sum > full) {
        full = sum;
        best = c;
      }
    }
    double all = Arrays.stream(votes).sum();
    // Without a clear pitch, such as with drums alone, the recording stays as it is.
    return all == 0 || full / (9 * all) < 0.2 ? 0 : best - 50;
  }
}
