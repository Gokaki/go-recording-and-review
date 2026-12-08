#!/usr/bin/env python3
"""Build and verify the Android test APK with the official SDK command-line tools."""
from pathlib import Path
import subprocess,os,zipfile,json,hashlib,shutil,datetime
APP=Path(__file__).resolve().parent.parent
CACHE=Path.home()/'.cache/go-android-sdk'
BT=Path(os.environ.get('GO_ANDROID_BUILD_TOOLS',str(CACHE/'build-tools_r35_macosx/android-15')))
JAR=Path(os.environ.get('GO_ANDROID_JAR',str(CACHE/'platform-35_r02/android-35/android.jar')))
JAVA=Path(os.environ.get('GO_JAVA_BIN','/opt/homebrew/opt/openjdk/bin'))
stamp=datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%S.%fZ')
OUTPUT=Path(os.environ.get('GO_ANDROID_OUTPUT',str(APP/'build'/stamp)))
OUTPUT.mkdir(parents=True,exist_ok=False)
BUILD=OUTPUT/'android';DIST=OUTPUT/'dist';REVIEW=OUTPUT/'review'
for p in [BUILD,DIST,REVIEW,BUILD/'classes',BUILD/'generated',BUILD/'dex']:p.mkdir(parents=True,exist_ok=True)
logs=[]
def run(argv):
 r=subprocess.run([str(x) for x in argv],capture_output=True,text=True)
 logs.append({'command':[str(x) for x in argv],'exit_code':r.returncode,'output':(r.stdout+r.stderr)[-12000:]})
 (REVIEW/'Android_Build_Log.json').write_text(json.dumps(logs,ensure_ascii=False,indent=2))
 if r.returncode:raise SystemExit(r.stdout+r.stderr)
 return r.stdout
run([BT/'aapt2','compile','--dir',APP/'app/src/main/res','-o',BUILD/'resources.zip'])
run([BT/'aapt2','link','-I',JAR,'--manifest',APP/'app/src/main/AndroidManifest.xml','--java',BUILD/'generated','-o',BUILD/'resources.apk','-A',APP/'app/src/main/assets',BUILD/'resources.zip'])
classes=list((APP/'app/src/main/java').rglob('*.java'))+list((BUILD/'generated').rglob('*.java'))
for source in ['android/LongRecordStore.java','archive/java/UstarArchive.java','backup/java/LongGameBackup.java','backup/java/LongGameRestore.java']:
 classes.append(APP/'tools/long_record_store'/source)
run([JAVA/'javac','--release','8','-g','-classpath',JAR,'-d',BUILD/'classes',*classes])
with zipfile.ZipFile(BUILD/'classes.jar','w',zipfile.ZIP_DEFLATED) as z:
 for p in (BUILD/'classes').rglob('*.class'):z.write(p,p.relative_to(BUILD/'classes'))
run([JAVA/'java','-cp',BT/'lib/d8.jar','com.android.tools.r8.D8','--min-api','26','--lib',JAR,'--output',BUILD/'dex',BUILD/'classes.jar'])
shutil.copy2(BUILD/'resources.apk',BUILD/'unsigned.apk')
with zipfile.ZipFile(BUILD/'unsigned.apk','a',zipfile.ZIP_DEFLATED) as z:
 for p in (BUILD/'dex').glob('*.dex'):z.write(p,p.name)
run([BT/'zipalign','-f','4',BUILD/'unsigned.apk',BUILD/'aligned.apk'])
key=Path(os.environ.get('GO_ANDROID_KEYSTORE',str(OUTPUT/'debug.keystore')))
if not key.exists():
 run([JAVA/'keytool','-genkeypair','-keystore',key,'-storepass','android','-alias','androiddebugkey','-keypass','android','-dname','CN=Android Debug,O=Go Record,C=JP','-keyalg','RSA','-keysize','2048','-validity','10000'])
 key.chmod(0o600)
apk=DIST/'GoRecord-0.1.0-debug.apk'
run([JAVA/'java','-jar',BT/'lib/apksigner.jar','sign','--ks',key,'--ks-key-alias','androiddebugkey','--ks-pass','pass:android','--key-pass','pass:android','--out',apk,BUILD/'aligned.apk'])
verify=run([JAVA/'java','-jar',BT/'lib/apksigner.jar','verify','--verbose','--print-certs',apk])
badging=run([BT/'aapt2','dump','badging',apk])
report={'artifact':str(apk),'bytes':apk.stat().st_size,'sha256':hashlib.sha256(apk.read_bytes()).hexdigest(),'signature_verification':verify,'manifest_badging':badging,'build_tools':'35.0.0','compile_api':35,'minimum_api':26,'target_api':35,'distribution':'Local debug/test build; not an App Store or Google Play release'}
(REVIEW/'Android_Build_Result.json').write_text(json.dumps(report,ensure_ascii=False,indent=2));print(json.dumps(report,ensure_ascii=False,indent=2))
