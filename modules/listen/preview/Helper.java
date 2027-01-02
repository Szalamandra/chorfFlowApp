package expo.modules.listen;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.BufferedOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.FloatBuffer;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.util.Arrays;
import java.util.Locale;
import java.util.concurrent.Executors;

/**
 * Hears recordings for the browser preview, with the code that the phone uses. It is started by
 * scripts/listen-helper.mjs, only answers on this computer, and isn't part of the app.
 */
public final class Helper {
  private static final int RATE = 44100;

  /** ffmpeg opens the sound here. On the phone, Android does. */
  private static final class FileSound implements Listener.Sound, AutoCloseable {
    private final Process process;
    private final InputStream in;
    private final double seconds;
    private final byte[] bytes = new byte[1 << 19];
    private long read;

    FileSound(Path file) throws IOException {
      Process probe = new ProcessBuilder("ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file.toString()).start();
      String length = new String(probe.getInputStream().readAllBytes(), StandardCharsets.UTF_8).trim();
      try {
        seconds = Double.parseDouble(length);
      } catch (NumberFormatException e) {
        throw new IOException("This file has no sound that can be opened.");
      }
      process = new ProcessBuilder("ffmpeg", "-v", "error", "-i", file.toString(), "-vn", "-ac", "2", "-ar", "" + RATE, "-f", "f32le", "-")
          .redirectError(ProcessBuilder.Redirect.DISCARD).start();
      in = process.getInputStream();
    }

    @Override
    public int rate() {
      return RATE;
    }

    @Override
    public double reached() {
      return Math.min(1, read / (seconds * RATE));
    }

    @Override
    public float[][] next() throws IOException {
      int count = in.readNBytes(bytes, 0, bytes.length) / 8;
      if (count == 0) return null;
      FloatBuffer samples = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN).asFloatBuffer();
      float[][] both = new float[2][count];
      for (int i = 0; i < count; i++) {
        both[0][i] = samples.get(2 * i);
        both[1][i] = samples.get(2 * i + 1);
      }
      read += count;
      return both;
    }

    @Override
    public void close() {
      process.destroy();
    }
  }

  private static void write(OutputStream out, float[] numbers) throws IOException {
    ByteBuffer buffer = ByteBuffer.allocate(numbers.length * 4).order(ByteOrder.LITTLE_ENDIAN);
    buffer.asFloatBuffer().put(numbers);
    out.write(buffer.array());
  }

  private static void say(OutputStream out, String line) throws IOException {
    out.write((line + "\n").getBytes(StandardCharsets.UTF_8));
    out.flush();
  }

  /** Answers with a line for each percent, a line about the result, and then its numbers. */
  private static void hear(HttpExchange exchange, Path assets, Path words) throws IOException {
    Path file = Files.createTempFile("chordflow-", ".sound");
    try {
      Files.copy(exchange.getRequestBody(), file, StandardCopyOption.REPLACE_EXISTING);
      exchange.getResponseHeaders().set("Content-Type", "application/octet-stream");
      exchange.sendResponseHeaders(200, 0);
      String query = exchange.getRequestURI().getQuery();
      Listener.Models models = new Listener.Models();
      models.plan = Files.readAllBytes(assets.resolve("cqt-plan.bin"));
      models.chords = () -> new Engine(assets.resolve("chordnet.onnx").toString());
      if (query != null && query.startsWith("letters=")) {
        models.voice = () -> new Engine(assets.resolve("voice.onnx").toString());
        models.rest = () -> new Engine(assets.resolve("rest.onnx").toString());
        models.words = () -> new Engine(words.toString());
        models.letters = Arrays.stream(query.substring(8).split(",")).mapToInt(Integer::parseInt).toArray();
      }
      try (OutputStream out = new BufferedOutputStream(exchange.getResponseBody())) {
        int[] told = {-1};
        try (FileSound sound = new FileSound(file)) {
          Listener.Heard heard = Listener.listen(sound, models, (share) -> {
            int percent = (int) (share * 100);
            if (percent == told[0]) return;
            told[0] = percent;
            try {
              say(out, String.format(Locale.ROOT, "{\"share\":%.2f}", share));
            } catch (IOException e) {
              // The page doesn't wait any more.
              throw new Watcher.Stopped();
            }
          });
          int letters = heard.letters == null ? 0 : heard.letters.length;
          say(out, String.format(Locale.ROOT, "{\"seconds\":%f,\"cents\":%d,\"chordFrame\":%.10f,\"letterFrame\":%f,\"chords\":%d,\"letters\":%d}",
              heard.seconds, heard.cents, heard.chordFrame, heard.letterFrame, heard.chords.length, letters));
          write(out, heard.chords);
          if (letters > 0) write(out, heard.letters);
        } catch (Watcher.Stopped e) {
          System.out.println("stopped");
        } catch (Exception e) {
          say(out, "{\"problem\":\"" + String.valueOf(e.getMessage()).replaceAll("[\"\\\\\\n\\r]", " ") + "\"}");
        }
      }
    } finally {
      Files.deleteIfExists(file);
    }
  }

  /** The port, the folder with the models, the word model, and the address of the preview. */
  public static void main(String[] args) throws IOException {
    Path assets = Paths.get(args[1]);
    Path words = Paths.get(args[2]);
    String page = args[3];
    HttpServer server = HttpServer.create(new InetSocketAddress(InetAddress.getByName("127.0.0.1"), Integer.parseInt(args[0])), 0);
    server.setExecutor(Executors.newSingleThreadExecutor());
    server.createContext("/", (exchange) -> {
      try (exchange) {
        if (!page.equals(exchange.getRequestHeaders().getFirst("Origin"))) {
          exchange.sendResponseHeaders(403, -1);
          return;
        }
        exchange.getResponseHeaders().set("Access-Control-Allow-Origin", page);
        exchange.getResponseHeaders().set("Access-Control-Allow-Headers", "Content-Type");
        if (exchange.getRequestMethod().equals("POST")) hear(exchange, assets, words);
        else exchange.sendResponseHeaders(204, -1);
      } catch (IOException e) {
        System.out.println("The page has gone: " + e.getMessage());
      }
    });
    server.start();
    System.out.println("Ready at http://127.0.0.1:" + args[0]);
  }
}
