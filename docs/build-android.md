# Build the Android source edition

The build uses Android SDK command-line tools, Java and Python. It does not require Gradle or an Android Studio project import. The SDK and JDK must already be installed; this script performs no downloads.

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

The script creates a new time-stamped directory under `build/`, compiles resources and Java, creates DEX, aligns the APK, signs it and verifies the signature. It records command output and the APK SHA-256 in that directory's `review/`. A different unused output directory can be selected with `GO_ANDROID_OUTPUT`.

Each default build creates an isolated debug key. This makes a local build self-contained and leaves the existing team's signing identity untouched. It also means that builds with different keys cannot update the existing app while preserving its installation. For repeated updates of a dedicated test installation, explicitly set `GO_ANDROID_KEYSTORE` to the same existing debug keystore. Keep signing keys outside version control. The prototype package name is `org.gorecord.prototype`.

The manifest uses minimum API 26 and target API 35. The WebView must support the actual JavaScript and module-Worker APIs used by the source. Installation eligibility alone does not establish recognition compatibility on every Android 8 device.

The English source edition was compiled and signature-verified on the preparation Mac. It has not been installed or run as a new English-only APK. The demonstrated app and its checked source identity are described in [Validation](validation.md). iPhone installation requires a separate iOS build; this repository packages the Android source.

