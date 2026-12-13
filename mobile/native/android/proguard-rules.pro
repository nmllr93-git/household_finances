# Larenest R8 keep rules (copied into android/app by scripts/android-setup.js).
# The Capacitor 9 template already enables minifyEnabled with
# proguard-android-optimize.txt; these rules protect the reflective entry
# points R8 cannot see: Capacitor plugins (found by annotation scan and
# registered by class literal in MainActivity), the WebView JavaScript
# bridge, and Play-services-backed ML Kit / barcode APIs.

# Our Capacitor plugins: kept whole because the bridge instantiates and
# dispatches into them by reflection (@PluginMethod methods included).
-keep class com.larenest.app.BiometricPlugin { *; }
-keep class com.larenest.app.OcrPlugin { *; }
-keep class com.larenest.app.QrPlugin { *; }
-keep class com.larenest.app.WidgetPlugin { *; }
-keep class com.getcapacitor.Plugin { *; }

# WebView bridge in MainActivity: the page calls these by name through
# @JavascriptInterface; renaming or removing them breaks the widget bridge.
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# ML Kit text recognition and barcode scanning (used by OcrPlugin/QrPlugin).
# These ship consumer rules of their own; keep the entry points we call so
# shrinking cannot strip the recognizer/scanner wiring in release builds.
-keep class com.google.mlkit.vision.text.TextRecognition { *; }
-keep class com.google.mlkit.vision.text.latin.TextRecognizerOptions { *; }
-keep class com.google.mlkit.vision.common.InputImage { *; }
-keep class com.google.mlkit.vision.barcode.common.Barcode { *; }
-keep class com.google.mlkit.vision.codescanner.GmsBarcodeScanner { *; }
-keep class com.google.mlkit.vision.codescanner.GmsBarcodeScannerOptions { *; }
-keep class com.google.mlkit.vision.codescanner.GmsBarcodeScanning { *; }
-keep class com.google.android.gms.tasks.Tasks { *; }

# Manifest components (widgets, receivers, WidgetConfigActivity) are R8
# roots already, but keep their members readable in stack traces.
-keepattributes Signature,InnerClasses,EnclosingMethod,SourceFile,LineNumberTable
