package expo.modules.listen;

import ai.onnxruntime.OrtException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.FloatBuffer;

/**
 * What the chord model hears: how likely each of its 170 chords is, about eleven times a second. Its input is how loud
 * each quarter tone is. All numbers for that come from the file "cqt-plan.bin", which belongs to the model.
 */
final class Chords {
  static final int RATE = 22050;
  static final int HOP = 2048;
  static final int KINDS = 170;
  private static final int PITCHES = 144;
  /** The model hears this many frames at once, and this many groups of them. */
  private static final int FRAMES = 108;
  private static final int GROUPS = 16;
  /** The spectrum is made in pieces of this many frames, with some more at both ends, which the lowest tones need. */
  private static final int PIECE = 512;
  private static final int EDGE = 64;

  private final int early;
  /** For each octave: its step, the size of its transform, its first pitch and their number. */
  private final int[][] octaves;
  private final int[] rows;
  private final int[] bins;
  private final float[] weights;
  private final float[] taps;

  Chords(byte[] plan) {
    ByteBuffer data = ByteBuffer.wrap(plan).order(ByteOrder.LITTLE_ENDIAN);
    if (data.getInt(0) != 0x5451434d || data.getInt(12) != 1 || data.getInt(24) != HOP || data.getInt(28) != PITCHES) throw new IllegalArgumentException("This is not the plan of the chord model.");
    early = data.getInt(36);
    octaves = new int[data.getInt(48)][];
    for (int i = 0; i < octaves.length; i++) {
      int base = data.getInt(72) + i * 32;
      octaves[i] = new int[] {data.getInt(base + 12), data.getInt(base + 16), data.getInt(base + 20), data.getInt(base + 24)};
    }
    int count = data.getInt(56);
    rows = ints(data, data.getInt(76), PITCHES + 1);
    bins = ints(data, data.getInt(80), count);
    weights = floats(data, data.getInt(84), 2 * count);
    taps = floats(data, data.getInt(92), (data.getInt(52) + 1) / 2);
  }

  private static int[] ints(ByteBuffer data, int at, int count) {
    int[] out = new int[count];
    for (int i = 0; i < count; i++) out[i] = data.getInt(at + 4 * i);
    return out;
  }

  private static float[] floats(ByteBuffer data, int at, int count) {
    float[] out = new float[count];
    for (int i = 0; i < count; i++) out[i] = data.getFloat(at + 4 * i);
    return out;
  }

  /** The sound with half as many samples. */
  private float[] halve(float[] sound) {
    int reach = taps.length - 1;
    float[] out = new float[(sound.length + 1) / 2];
    for (int i = 0; i < out.length; i++) {
      int center = 2 * i;
      double sum = sound[center] * taps[0];
      for (int k = 1; k <= reach; k++) {
        float before = center - k >= 0 ? sound[center - k] : 0;
        float after = center + k < sound.length ? sound[center + k] : 0;
        sum += (before + after) * taps[k];
      }
      out[i] = (float) (sum * Math.sqrt(2));
    }
    return out;
  }

  /** How loud each quarter tone is, frame after frame. */
  float[] spectrum(Samples sound) {
    int length = sound.length();
    int frames = 1 + length / HOP;
    float[] out = new float[frames * PITCHES];
    for (int first = 0; first < frames; first += PIECE) {
      int from = Math.max(0, first - EDGE);
      int count = Math.min(PIECE, frames - first);
      float[] part = piece(sound.part(from * HOP, Math.min(length, (first + PIECE + EDGE) * HOP)));
      System.arraycopy(part, (first - from) * PITCHES, out, first * PITCHES, count * PITCHES);
    }
    return out;
  }

  private float[] piece(float[] sound) {
    float[] level = sound;
    for (int i = 0; i < early; i++) level = halve(level);
    float[][] levels = new float[octaves.length][];
    int frames = Integer.MAX_VALUE;
    for (int i = 0; i < octaves.length; i++) {
      levels[i] = level;
      frames = Math.min(frames, 1 + level.length / octaves[i][0]);
      if (i + 1 < octaves.length) level = halve(level);
    }
    float[] out = new float[frames * PITCHES];
    for (int o = 0; o < octaves.length; o++) {
      int hop = octaves[o][0];
      int size = octaves[o][1];
      float[] input = levels[o];
      Fourier fourier = new Fourier(size);
      double[] re = new double[size];
      double[] im = new double[size];
      // Two frames share one transform: one is its real part, the other its imaginary part.
      for (int frame = 0; frame < frames; frame += 2) {
        int from = frame * hop - size / 2;
        for (int n = 0; n < size; n++) {
          int one = from + n;
          int two = one + hop;
          re[fourier.order[n]] = one >= 0 && one < input.length ? input[one] : 0;
          im[fourier.order[n]] = two >= 0 && two < input.length ? input[two] : 0;
        }
        fourier.run(re, im);
        for (int pitch = octaves[o][2]; pitch < octaves[o][2] + octaves[o][3]; pitch++) {
          double ar = 0;
          double ai = 0;
          double br = 0;
          double bi = 0;
          for (int k = rows[pitch]; k < rows[pitch + 1]; k++) {
            int f = bins[k];
            int g = (size - f) % size;
            double wr = weights[2 * k];
            double wi = weights[2 * k + 1];
            double xr = (re[f] + re[g]) / 2;
            double xi = (im[f] - im[g]) / 2;
            double yr = (im[f] + im[g]) / 2;
            double yi = (re[g] - re[f]) / 2;
            ar += wr * xr - wi * xi;
            ai += wr * xi + wi * xr;
            br += wr * yr - wi * yi;
            bi += wr * yi + wi * yr;
          }
          out[frame * PITCHES + pitch] = (float) Math.log(Math.sqrt(ar * ar + ai * ai) + 1e-6);
          if (frame + 1 < frames) out[(frame + 1) * PITCHES + pitch] = (float) Math.log(Math.sqrt(br * br + bi * bi) + 1e-6);
        }
      }
    }
    return out;
  }

  /** The scores of all chords, frame after frame. Every frame is heard twice, in two groups that overlap by half. */
  static float[] hear(Engine model, float[] spectrum, Watcher watcher) throws OrtException {
    int frames = spectrum.length / PITCHES;
    float[] heard = new float[frames * KINDS];
    int[] times = new int[frames];
    int step = FRAMES / 2;
    int starts = Math.max(1, (frames + step - 1) / step);
    FloatBuffer input = Engine.room(GROUPS * FRAMES * PITCHES);
    for (int first = 0; first < starts; first += GROUPS) {
      watcher.reached((double) first / starts);
      for (int i = 0; i < input.capacity(); i++) input.put(i, 0);
      int groups = Math.min(GROUPS, starts - first);
      for (int g = 0; g < groups; g++) {
        int from = (first + g) * step;
        int count = Math.min(FRAMES, frames - from) * PITCHES;
        for (int i = 0; i < count; i++) input.put(g * FRAMES * PITCHES + i, spectrum[from * PITCHES + i]);
      }
      float[] scores = model.run(input, GROUPS, FRAMES, PITCHES);
      for (int g = 0; g < groups; g++) {
        int from = (first + g) * step;
        for (int f = 0; f < FRAMES && from + f < frames; f++) {
          times[from + f]++;
          for (int c = 0; c < KINDS; c++) heard[(from + f) * KINDS + c] += scores[(g * FRAMES + f) * KINDS + c];
        }
      }
    }
    for (int f = 0; f < frames; f++) for (int c = 0; c < KINDS; c++) heard[f * KINDS + c] /= times[f];
    return heard;
  }
}
