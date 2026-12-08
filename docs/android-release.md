# Android release and APK update path

## Current repository format

The checked-in application is a static browser application / installable PWA:
- `index.html` is the app shell.
- `manifest.webmanifest` defines the installed web-app identity.
- `sw.js` caches the PWA app shell.
- `README.txt` explicitly describes this repository as a GitHub Pages PWA and says it is not a native APK.

The current repository does not contain a native Android project or a reproducible APK build configuration (no Gradle wrapper/project, Capacitor Android project, or Trusted Web Activity build configuration was found in the branch tree).

## What is required before generating an update APK

Do not assume that rebuilding the web files alone creates an installable APK. First identify how the currently installed APK was packaged. The update must preserve:
1. the installed APK's Android application ID / package name;
2. its signing certificate (the original private signing key or the same managed signing service);
3. a strictly higher Android version code.

If the APK is a Trusted Web Activity, its verified web origin and Digital Asset Links configuration must also remain correct. If it is a Capacitor/native wrapper, the matching native project and signing setup are required.

## Safe release sequence

1. Continue implementing and testing the web application on the feature branch.
2. Identify the existing APK packaging route and verify the application ID and signing certificate from the original build configuration or a locally supplied APK.
3. Reproduce the same packaging route; do not generate a differently signed APK and tell the user it will update the installed app.
4. Build and test a release candidate before distributing it.
5. Keep the PR unmerged and production deployment disabled until the user explicitly approves release.

## Current blocker

The original APK file or its packaging project/signing configuration is not present in this repository. A new compatible APK cannot be responsibly produced until that packaging identity is recovered. Do not request or commit a private keystore/password into GitHub; use a secure local or CI secret mechanism when the release route is established.
