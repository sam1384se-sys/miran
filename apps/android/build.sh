#!/bin/bash
# Needs (Ubuntu): aapt apksigner zipalign dalvik-exchange android-sdk-platform-23 openjdk-17. Usage: KEYSTORE=file KEYPASS=... ./build.sh out.apk
set -e
OUT=$(realpath -m "$1"); cd "$(dirname "$0")"; J=/usr/lib/android-sdk/platforms/android-23/android.jar; T=$(mktemp -d)
aapt package -f -m -J $T -M AndroidManifest.xml -S res -I $J
mkdir $T/c
# The screens go into the app. Run this again after every change in public/ so that the app opens from the phone.
mkdir -p $T/assets/www && (cd ../../public && tar c --exclude=./app --exclude=./guide --exclude=./img/splash --exclude=./_headers --exclude=LICENSE.txt .) | tar x -C $T/assets/www
${JAVAC:-/usr/lib/jvm/java-17-openjdk-amd64/bin/javac} -encoding UTF-8 -Xlint:-options -source 7 -target 7 -bootclasspath $J -d $T/c $T/lol/sam4/miran/R.java src/lol/sam4/miran/*.java
(cd $T/c && dalvik-exchange --dex --output=$T/classes.dex .)
aapt package -f -0 arsc -0 webp -0 woff2 -0 png -A $T/assets -M AndroidManifest.xml -S res -I $J -F $T/u.apk
(cd $T && aapt add u.apk classes.dex >/dev/null)
zipalign -f -p 4 $T/u.apk $T/a.apk
apksigner sign --ks "$KEYSTORE" --ks-key-alias miran --ks-pass env:KEYPASS --out "$OUT" $T/a.apk
rm -rf $T "$OUT.idsig"
