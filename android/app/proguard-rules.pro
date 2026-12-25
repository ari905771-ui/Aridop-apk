# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod

# Keep Capacitor plugins and bridge entrypoints
-keep class com.getcapacitor.** { *; }
-keepclassmembers class * extends com.getcapacitor.Plugin {
    @com.getcapacitor.PluginMethod <methods>;
}

# Keep MainActivity AndroidAuthBridge WebView JavaScript interface
-keepclassmembers class com.apk.heckking.MainActivity$AndroidAuthBridge {
    @android.webkit.JavascriptInterface <methods>;
}

# Remove verbose debug logs in release APK
-assumenosideeffects class android.util.Log {
    public static boolean isLoggable(java.lang.String, int);
    public static int v(...);
    public static int i(...);
    public static int d(...);
}
