# Stage 3 — Revert LITTLE core 1.9 GHz OC, keep BIG 2184 + fixed GPU 1100

Stage 2 (LITTLE 1898000 + BIG 2184000 + GPU 1100000) caused a boot loop on the
A30 (SM-A305N). Stage 3 keeps the verified Stage 1 OC set:

- BIG Cortex-A73 (policy6): **2184000 kHz** (DT max-freq bypass + DTBO/UFC/mif-perf)
- GPU Mali-G71: **1100000 kHz** (`b_r26p0` DT `gpu_max_clock_limit` override + DTBO)
- LITTLE Cortex-A53 (policy0): **stock, 1586000 kHz max**

## Kernel (`angelokimhui/android_kernel_samsung_exynos7904`, branch `a30-oc`)

- Commit `d1c80af4` reverted `drivers/thermal/of-thermal.c` to `3280c104^`,
  removing only the LITTLE `ap_thermal` rescale block added by `3280c104`.
  BIG/G3D handling and the earlier `exynos-acme.c` DT max override +
  `init/initramfs.c` Magisk `skip_initramfs` fix remain untouched.
- `drivers/gpu/arm/b_r26p0/platform/exynos/mali_kbase_platform.c` DT
  `gpu_max_clock_limit` override (from `3280c104`) is retained.
- Commit `a38c992d` fixes the CI ccache wrapper in place without renaming the
  original toolchain Python wrapper: `.toolchain/bin/aarch64-linux-android-gcc`
  execs `/usr/bin/ccache` with the real compiler binary
  `.toolchain/bin/real-aarch64-linux-android-gcc`, keeping the original
  `.toolchain/bin/` CROSS_COMPILE path so the incremental `out/` cache is
  reused. (An empty `.ccache` cache is expected on the first run; it is saved
  after a successful build.)
- Commits `851e5e0b` / `c7b85b47` fix incremental `out/` timestamps: all cached
  `out/` files are stamped with one uniform current second (newer than freshly
  installed system headers, so `.config`/`auto.conf` don't cascade into
  `silentoldconfig`), unchanged tracked sources get 2000-01-01, and changed
  sources get current time.
- Kernel Image built by GitHub Actions run `52112557760` (head `a38c992d`),
  artifact `a30-kernel-Image`.

## Rebuilt boot image

Base: `final-oc/boot.img` (Magisk-patched ramdisk, header, Samsung signer block
and AVB footer preserved; ramdisk sha256
`44c2d36a26aec9aa13bf7f409a6d5c1c0cdae5a8c542252f7c62e1b8c850a7c9` unchanged).
Kernel replaced with the Stage 3 Image; boot header kernel size and `id`
updated, layout re-padded to 2048-byte pages. New kernel sha256:
`cbc40c858f4c84846d9093815484a1b8b82cfc7461589036265697b99cb9ddbd`;
`final-oc/boot.img` sha256:
`2411bc77c8e34cbbed8feec9404967c619fd39052d6f15d331a4d47e825dc4ae`.

## DTBO / vbmeta

- `final-oc/dtbo.img` restored to the Stage A DTBO
  (`patched/stock_dtbo_oc_1100_2184.img.gz`):
  sha256 `36e29caf4b457f310caec983cbe303a7aaed6ae909232982b23c5c1f5d5728a0`.
  Compared against stock `backup/stock_dtbo.img.gz`
  (`2ded5a6b2a039dad1a51042c62d3ed4464a9079f9b3179695107a6fd1e5b770c`), it
  changes only BIG domain@1 max/mif-perf/UFC tables and GPU max/throttle props;
  there is no `cpufreq/domain@0` override and no `1898000` anywhere.
  `tools/patch_dtbo.js` was also reverted to the Stage A version.
- `final-oc/vbmeta.img` unchanged (AVB flags=3):
  sha256 `2f22948d92edba96aa43b80dc8077ccfa2bcf7c4c926bb94ac8788ea2b11a394`.

## Userspace

- `system/etc/init/perftune.rc` and `system/etc/perftune.sh` restored from the
  Stage 1 baseline (`732365c`): policy0 max/hispeed back to `1586000`; BIG
  policy6 still `2184000`; GPU still `1100000`.

## Flash (root shell, device)

```sh
# from repo directory on device
su -c 'dd if=final-oc/boot.img of=/dev/block/by-name/boot bs=1M conv=fsync'
su -c 'dd if=final-oc/dtbo.img of=/dev/block/by-name/dtbo bs=1M conv=fsync'
su -c 'dd if=final-oc/vbmeta.img of=/dev/block/by-name/vbmeta bs=1M conv=fsync'
# if root /system is writable, replace old guard files:
su -c 'mount -o rw,remount / && cp system/etc/init/perftune.rc /system/etc/init/perftune.rc && cp system/etc/perftune.sh /system/etc/perftune.sh && chmod +x /system/etc/perftune.sh && sync && mount -o ro,remount /'
# reboot
su -c 'reboot'
```

If the device is boot-looping, restore stock boot/DTBO/vbmeta from `backup/` in
Download mode or via recovery (see README restore commands).

## Verification after boot

- `cat /sys/devices/system/cpu/cpufreq/policy0/cpuinfo_max_freq` → `1586000`
- `policy6/cpuinfo_max_freq` → `2184000`
- `gpu_max_clock_limit` / `gpu_max_clock` → `1100000`
