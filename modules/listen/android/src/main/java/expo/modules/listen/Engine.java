package expo.modules.listen;

import ai.onnxruntime.OnnxTensor;
import ai.onnxruntime.OrtEnvironment;
import ai.onnxruntime.OrtException;
import ai.onnxruntime.OrtLoggingLevel;
import ai.onnxruntime.OrtSession;
import ai.onnxruntime.TensorInfo;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.FloatBuffer;
import java.util.Collections;

/** One model. It is kept outside the memory of the app, and has to be closed. */
final class Engine implements AutoCloseable {
  private final OrtSession.SessionOptions options = new OrtSession.SessionOptions();
  private final OrtSession session;
  private final String input;
  private final String output;

  /** Opens a model when it is needed, so that they aren't all in memory at once. */
  interface Opener {
    Engine open() throws OrtException, IOException;
  }

  Engine(String file) throws OrtException {
    prepare();
    session = OrtEnvironment.getEnvironment().createSession(file, options);
    input = session.getInputNames().iterator().next();
    output = session.getOutputNames().iterator().next();
  }

  Engine(byte[] model) throws OrtException {
    prepare();
    session = OrtEnvironment.getEnvironment().createSession(model, options);
    input = session.getInputNames().iterator().next();
    output = session.getOutputNames().iterator().next();
  }

  private void prepare() throws OrtException {
    options.setIntraOpNumThreads(Math.max(1, Math.min(4, Runtime.getRuntime().availableProcessors() / 2)));
    options.setSessionLogLevel(OrtLoggingLevel.ORT_LOGGING_LEVEL_ERROR);
    // Otherwise the engine keeps the most memory that it ever needed until the model is closed.
    options.setCPUArenaAllocator(false);
    options.setMemoryPatternOptimization(false);
  }

  static FloatBuffer room(int numbers) {
    return ByteBuffer.allocateDirect(numbers * 4).order(ByteOrder.nativeOrder()).asFloatBuffer();
  }

  float[] run(FloatBuffer numbers, long... shape) throws OrtException {
    numbers.rewind();
    try (OnnxTensor tensor = OnnxTensor.createTensor(OrtEnvironment.getEnvironment(), numbers, shape);
        OrtSession.Result result = session.run(Collections.singletonMap(input, tensor))) {
      FloatBuffer out = ((OnnxTensor) result.get(0)).getFloatBuffer();
      float[] values = new float[out.remaining()];
      out.get(values);
      return values;
    }
  }

  /** The same for a model with large results: they are written into `out`, which can be used again and again. */
  void run(FloatBuffer numbers, long[] shape, FloatBuffer out, long[] outShape) throws OrtException {
    numbers.rewind();
    out.clear();
    out.limit((int) (outShape[0] * outShape[1] * outShape[2]));
    try (OnnxTensor tensor = OnnxTensor.createTensor(OrtEnvironment.getEnvironment(), numbers, shape);
        OnnxTensor place = OnnxTensor.createTensor(OrtEnvironment.getEnvironment(), out, outShape);
        OrtSession.Result result = session.run(Collections.singletonMap(input, tensor), Collections.emptySet(), Collections.singletonMap(output, place))) {
      out.rewind();
    }
  }

  /** How many numbers the model gives for each frame. */
  int width() throws OrtException {
    long[] shape = ((TensorInfo) session.getOutputInfo().get(output).getInfo()).getShape();
    return (int) shape[shape.length - 1];
  }

  @Override
  public void close() throws OrtException {
    session.close();
    options.close();
  }
}
