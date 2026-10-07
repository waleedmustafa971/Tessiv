-keep class dev.tessiv.security.specs.** { *; }

# LiteRT-LM uses JNI and reflection for its Kotlin API.
-keep class com.google.ai.edge.litertlm.** { *; }
