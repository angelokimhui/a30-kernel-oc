# Battery Ring floating overlay app

Tiny Android app for the pinned-YouTube / hidden-SystemUI use case.

- Package: `com.arcticnebula.batteryfloat`
- Version: 1.1 (versionCode 2), signed with the local debug keystore.
- Overlay: non-touchable 44 dp circular battery ring with percentage text,
  drawn as `TYPE_APPLICATION_OVERLAY` at the top-right (8 dp from right,
  72 dp from top). Ring color: green >30%, orange 16-30%, red <=15%, cyan
  while charging.
- Service: foreground service (low-importance notification) with sticky
  restart; registers for `ACTION_BATTERY_CHANGED` sticky broadcast.
- Boot: `BOOT_COMPLETED` / `QUICKBOOT_POWERON` receiver restarts the overlay
  after reboot when overlay permission is granted.
- Launcher activity: "Battery Ring" opens a one-button setup screen; if
  "Display over other apps" is missing it opens the system permission page.

## Installed as system app

Placed at:

```text
/system/priv-app/BatteryRing/BatteryRing.apk
```

with `root:root`, mode `0644`, directory `0755`, SELinux
`u:object_r:system_file:s0`. Because it lives on `/system`, it survives a
factory reset. After a factory reset, open **Battery Ring** once and grant
"Display over other apps" (or run `appops set com.arcticnebula.batteryfloat
SYSTEM_ALERT_WINDOW allow` from root), then the overlay starts and auto-starts
on later boots.

## Files

- `apps/BatteryRing/BatteryRing.apk` — signed APK
- `apps/BatteryRing/src/...` — Java sources
- `apps/BatteryRing/res/...` — resources
- `apps/BatteryRing/AndroidManifest.xml`

Build toolchain used on-device: Termux `openjdk-17`, `aapt2`, `d8`,
`apksigner`, `android-11/android.jar` from Android platform 30.
