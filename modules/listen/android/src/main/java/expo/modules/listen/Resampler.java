package expo.modules.listen;

import java.util.Arrays;

/** Brings one channel to another number of samples a second, part by part. */
final class Resampler {
  /** So many waves of the filter reach to each side. */
  private static final int WAVES = 24;

  private final int up;
  private final int down;
  private final int reach;
  /** The filter for each place between two samples. */
  private final float[][] filters;
  private float[] kept;
  private int count;
  /** The place of the next sample to make, in steps of 1/up samples from the start of what is kept. */
  private long next;
  private long made;
  private long taken;

  Resampler(int from, int to) {
    int a = from;
    int b = to;
    while (b != 0) {
      int rest = a % b;
      a = b;
      b = rest;
    }
    up = to / a;
    down = from / a;
    // A little below the highest pitch that both can hold.
    double cut = 0.94 * Math.min(1.0, (double) to / from);
    reach = (int) Math.ceil(WAVES / cut);
    filters = new float[up][2 * reach];
    for (int phase = 0; phase < up; phase++) {
      double sum = 0;
      double[] one = new double[2 * reach];
      for (int i = 0; i < 2 * reach; i++) {
        double x = i - reach + 1 - (double) phase / up;
        double wave = x == 0 ? 1 : Math.sin(Math.PI * x * cut) / (Math.PI * x * cut);
        double window = Math.abs(x) >= reach ? 0 : 0.42 + 0.5 * Math.cos(Math.PI * x / reach) + 0.08 * Math.cos(2 * Math.PI * x / reach);
        one[i] = wave * window;
        sum += one[i];
      }
      for (int i = 0; i < 2 * reach; i++) filters[phase][i] = (float) (one[i] / sum);
    }
    kept = new float[1 << 16];
    // Silence before the start, so that the first sample has neighbours.
    count = reach - 1;
    next = (long) (reach - 1) * up;
  }

  /** Gives everything that can be made from the sound so far. */
  float[] feed(float[] sound, int length) {
    if (count + length > kept.length) kept = Arrays.copyOf(kept, Math.max(kept.length * 2, count + length));
    System.arraycopy(sound, 0, kept, count, length);
    count += length;
    taken += length;
    return make(Long.MAX_VALUE);
  }

  /** The end of the sound. */
  float[] finish() {
    long wanted = (taken * up + down - 1) / down;
    float[] silence = new float[reach + 1];
    long real = taken;
    if (count + silence.length > kept.length) kept = Arrays.copyOf(kept, count + silence.length);
    Arrays.fill(kept, count, count + silence.length, 0);
    count += silence.length;
    taken = real;
    return make(wanted - made);
  }

  private float[] make(long most) {
    long last = (long) (count - reach - 1) * up;
    int n = last < next ? 0 : (int) Math.min(most, (last - next) / down + 1);
    float[] out = new float[Math.max(0, n)];
    for (int i = 0; i < out.length; i++) {
      int at = (int) (next / up);
      float[] filter = filters[(int) (next % up)];
      float sum = 0;
      for (int k = 0, p = at - reach + 1; k < filter.length; k++, p++) sum += kept[p] * filter[k];
      out[i] = sum;
      next += down;
    }
    made += out.length;
    int done = (int) (next / up) - reach + 1;
    if (done > 0) {
      done = Math.min(done, count);
      System.arraycopy(kept, done, kept, 0, count - done);
      count -= done;
      next -= (long) done * up;
    }
    return out;
  }
}
