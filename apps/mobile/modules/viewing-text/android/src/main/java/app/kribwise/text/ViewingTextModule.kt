package app.kribwise.text

import android.net.Uri
import java.io.File
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.Promise

class ViewingTextModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("ViewingText")
    AsyncFunction("recognize") { raw: String, promise: Promise ->
      val context = requireNotNull(appContext.reactContext)
      val uri = Uri.parse(raw)
      require(uri.scheme == "file")
      val file = File(requireNotNull(uri.path)).canonicalFile
      require(file.path.startsWith(context.cacheDir.canonicalPath + File.separator))
      val image = InputImage.fromFilePath(context, Uri.fromFile(file))
      val reader = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
      reader.process(image)
        .addOnSuccessListener { promise.resolve(it.text.take(1400)) }
        .addOnFailureListener { promise.reject("OCR_FAILED", "Text unavailable", null) }
        .addOnCompleteListener { reader.close() }
      Unit
    }
  }
}
