#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
SDK=$(xcrun --sdk iphoneos --show-sdk-path) || { echo 'Install full Xcode and select it with xcode-select first.' >&2; exit 1; }
mkdir -p build/Payload/PulseFilms.app
APP=build/Payload/PulseFilms.app
python3 bundle.py
cp ../../web/vendor/HLS-LICENSE "$APP/"
cp iphone.css "$APP/iphone.css"
xcrun --sdk iphoneos clang -framework QuartzCore -arch arm64 -isysroot "$SDK" -miphoneos-version-min=15.0 -fobjc-arc -O2 main.m -framework UIKit -framework WebKit -framework Foundation -framework CoreGraphics -o "$APP/PulseFilms"
python3 - <<'PY'
import plistlib,shutil
from pathlib import Path
app=Path('build/Payload/PulseFilms.app')
d={'CFBundleExecutable':'PulseFilms','CFBundleIdentifier':'com.pulse.films.ios','CFBundleName':'Pulse Films','CFBundleDisplayName':'Pulse Films','CFBundlePackageType':'APPL','CFBundleVersion':'3','CFBundleShortVersionString':'1.6.1','MinimumOSVersion':'15.0','LSRequiresIPhoneOS':True,'UIDeviceFamily':[1,2],'UILaunchScreen':{},'UIUserInterfaceStyle':'Dark','UISupportedInterfaceOrientations':['UIInterfaceOrientationPortrait','UIInterfaceOrientationLandscapeLeft','UIInterfaceOrientationLandscapeRight'],'CFBundleIcons':{'CFBundlePrimaryIcon':{'CFBundleIconFiles':['AppIcon60x60'],'UIPrerenderedIcon':False}}}
with (app/'Info.plist').open('wb') as f:plistlib.dump(d,f)
for scale,size in [(2,120),(3,180)]:
 import subprocess
 subprocess.run(['sips','-z',str(size),str(size),'../../web/icon-512.png','--out',str(app/f'AppIcon60x60@{scale}x.png')],check=True,stdout=subprocess.DEVNULL)
PY
mkdir -p ../../release
(cd build && zip -qry ../../../release/Pulse-Films-1.6.1-AltStore.ipa Payload)
echo 'Unsigned IPA prepared for AltStore Classic signing.'
