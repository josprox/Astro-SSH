# Keep native JNI bridge classes and methods called from Rust via JNI
-keep class com.josprox.astrossh.Main { *; }
-keep class com.josprox.astrossh.Documents { *; }
-keep class com.josprox.astrossh.MainActivity { *; }
-keep class app.ferrosh.mobile.Main { *; }
-keep class app.ferrosh.mobile.Documents { *; }
-keepattributes *Annotation*,Signature,Exceptions,InnerClasses
