package expo.modules.listen;

import ai.onnxruntime.OrtException;
import java.nio.FloatBuffer;

/**
 * Lifts the voice out of the music, part by part. The two models (Spleeter) say how loud the voice and the rest are,
 * for each pitch and each fortieth of a second.
 */
final class Voice {
  static final int RATE = 44100;
  private static final int SIZE = 4096;
  private static final int HOP = 1024;
  private static final int FRAMES = 512;
  private static final int PITCHES = 1024;
  /** How much sound is new in each part. */
  private static final int STEP = FRAMES * HOP;

  private final Engine voice;
  private final Engine rest;
  private final Fourier fourier = new Fourier(SIZE);
  private final double[] window = new double[SIZE];
  private final float[] left = new float[SIZE + STEP];
  private final float[] right = new float[SIZE + STEP];
  private final float[] out = new float[SIZE + STEP];
  private final FloatBuffer loud = Engine.room(2 * FRAMES * PITCHES);
  private final float[] parts = new float[4 * FRAMES * PITCHES];
  /** What overlapping windows add up to. */
  private final double sum;
  /** The first window ends where the sound begins. */
  private int filled = SIZE;
  private long taken;
  private long given = -SIZE;

  Voice(Engine voice, Engine rest) {
    this.voice = voice;
    this.rest = rest;
    double squares = 0;
    for (int i = 0; i < SIZE; i++) {
      window[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / SIZE);
      if (i % HOP == 0) squares += window[i] * window[i];
    }
    sum = squares;
  }

  /** The place where new sound goes, and how much fits. */
  int room() {
    return left.length - filled;
  }

  /** Takes at most {@link #room} samples. Gives the next part of the voice, or null while more sound is needed. */
  float[] feed(float[] l, float[] r, int from, int length) throws OrtException {
    System.arraycopy(l, from, left, filled, length);
    System.arraycopy(r, from, right, filled, length);
    filled += length;
    taken += length;
    return filled < left.length ? null : part();
  }

  /** The end: gives the next part, or null when everything has been given. */
  float[] finish() throws OrtException {
    if (given >= taken) return null;
    java.util.Arrays.fill(left, filled, left.length, 0);
    java.util.Arrays.fill(right, filled, right.length, 0);
    filled = left.length;
    return part();
  }

  private float[] part() throws OrtException {
    double[] a = new double[SIZE];
    double[] b = new double[SIZE];
    for (int f = 0; f < FRAMES; f++) {
      for (int i = 0; i < SIZE; i++) {
        // Both channels go through one transform: one as its real part, the other as its imaginary part.
        a[fourier.order[i]] = left[f * HOP + i] * window[i];
        b[fourier.order[i]] = right[f * HOP + i] * window[i];
      }
      fourier.run(a, b);
      for (int k = 0; k < PITCHES; k++) {
        int q = (SIZE - k) % SIZE;
        int at = f * PITCHES + k;
        float lr = (float) ((a[k] + a[q]) / 2);
        float li = (float) ((b[k] - b[q]) / 2);
        float rr = (float) ((b[k] + b[q]) / 2);
        float ri = (float) ((a[q] - a[k]) / 2);
        parts[4 * at] = lr;
        parts[4 * at + 1] = li;
        parts[4 * at + 2] = rr;
        parts[4 * at + 3] = ri;
        loud.put(at, (float) Math.sqrt(lr * lr + li * li));
        loud.put(FRAMES * PITCHES + at, (float) Math.sqrt(rr * rr + ri * ri));
      }
    }
    float[] v = voice.run(loud, 2, 1, FRAMES, PITCHES);
    float[] m = rest.run(loud, 2, 1, FRAMES, PITCHES);
    for (int f = 0; f < FRAMES; f++) {
      java.util.Arrays.fill(a, 0);
      java.util.Arrays.fill(b, 0);
      for (int k = 1; k < PITCHES; k++) {
        int at = f * PITCHES + k;
        double one = share(v[at], m[at]);
        double two = share(v[FRAMES * PITCHES + at], m[FRAMES * PITCHES + at]);
        double re = (parts[4 * at] * one + parts[4 * at + 2] * two) / 2;
        double im = (parts[4 * at + 1] * one + parts[4 * at + 3] * two) / 2;
        a[fourier.order[k]] = re;
        b[fourier.order[k]] = -im;
        a[fourier.order[SIZE - k]] = re;
        b[fourier.order[SIZE - k]] = im;
      }
      fourier.run(a, b);
      for (int i = 0; i < SIZE; i++) out[f * HOP + i] += (float) (a[i] / SIZE * window[i] / sum);
    }
    int skip = (int) Math.max(0, -given);
    int length = (int) Math.min(STEP, taken - given);
    float[] ready = length <= skip ? new float[0] : java.util.Arrays.copyOfRange(out, skip, length);
    given += STEP;
    move(left);
    move(right);
    move(out);
    java.util.Arrays.fill(out, SIZE, out.length, 0);
    filled = SIZE;
    return ready;
  }

  private static void move(float[] sound) {
    System.arraycopy(sound, STEP, sound, 0, SIZE);
  }

  private static double share(float voice, float rest) {
    double v = voice * voice + 1e-10;
    return v / (v + rest * rest + 1e-10);
  }
}
