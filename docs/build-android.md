# Build the Android source edition

Install the Android SDK command-line tools and a JDK before building. The Python script compiles, signs and checks the APK with those installed tools.

Required tools:

- Android build-tools 35.0.0: `aapt2`, `zipalign`, `lib/d8.jar`, `lib/apksigner.jar`.
- Android platform 35: `android.jar`.
- A JDK with `javac`, `java` and `keytool`. The source is compiled with `--release 8`.
- Python 3 with the standard library.

From the repository root, set paths to the installed tools:

```sh
export GO_ANDROID_BUILD_TOOLS=/path/to/android-sdk/build-tools/35.0.0
export GO_ANDROID_JAR=/path/to/android-sdk/platforms/android-35/android.jar
export GO_JAVA_BIN=/path/to/jdk/bin
python3 tools/build_android.py
```

Use `python3 tools/build_android.py --help` to inspect the required environment variables. Missing tools are reported before a build directory is created.

The script creates a new time-stamped directory under `build/`, compiles resources and Java, creates DEX, aligns the APK, signs it and verifies the signature. It records command output and the APK SHA-256 in that directory's `review/`. A different unused output directory can be selected with `GO_ANDROID_OUTPUT`.

Each default build creates its own debug key. For repeated updates of a dedicated test installation, set `GO_ANDROID_KEYSTORE` to the same existing debug keystore. Android requires matching signatures for an update; a differently signed APK needs a separate test installation. Keep signing keys outside version control. The package name is `org.gorecord.prototype`.

The manifest uses minimum API 26 and target API 35. Check that the target phone's WebView supports the JavaScript and module-Worker APIs used by the app, then run the recording trial on that device.

The English source edition was compiled and signature-verified on the preparation Mac. Installing it on a test device is the next build check. [Validation](validation.md) describes the earlier demonstrated app. An iPhone version requires a separate iOS build.

