# Stage 2 — LITTLE core 1.9 GHz + GPU fix

> **REVERTED in Stage 3 (`docs/oc-stage3.md`).** The LITTLE 1898000 OC (kernel
> `of-thermal.c`, DTBO `domain@0`, perftune policy0) caused a boot loop on the
> A30. Do not flash the 1898 DTBO or Stage 2 kernel. Stage 3 keeps BIG 2184 +
> fixed GPU 1100 with stock LITTLE (1586000). The 1898 DTBO artifact was
> removed from `patched/`; it remains only in git history.

Target: LITTLE Cortex-A53 max **1898000 kHz** (closest OPP to 1.9 GHz; ECT also lists 2002000).

## DTBO changes (stock DTBO binary patched by tools/patch_dtbo.js)

- Added `/fragment@model/__overlay__/cpufreq/domain@0`:
  - `max-freq = <1898000>`
- Added `/fragment@model/__overlay__/cpufreq/domain@0/dm-constraints/mif-perf`:
  - table top rows `1898000 -> 1014000`, `1794000 -> 1014000`, then existing 1690..208 rows
- Kept all Stage 1 changes (big CPU max 2184000, GPU max 1100000, full mif-perf/UFC tables).
- Patched image: `patched/stock_dtbo_oc_1100_2184_1898.img`
  - raw sha256: `c3c7e72cfe8016c3e71fe16d05377ef92e3dad47a37536a79aafcf97f3bd483e`
  - gz sha256: `5484fa50723724e5024cbc956e17c723c8f053fbcaadfa3fb5f1371c06150318`

## Kernel changes (branch a30-oc)

- `drivers/gpu/arm/b_r26p0/platform/exynos/mali_kbase_platform.c`:
  - Actual A30 driver is `CONFIG_MALI_TMIX_R26P0=y` → `drivers/gpu/arm/b_r26p0` (NOT `b_r25p1`).
  - Allow DT `gpu_max_clock_limit` to override the CAL/ECT 845000 cap (needed for GPU 1100000 governor/highspeed).
- `drivers/thermal/of-thermal.c`:
  - For `LITTLE` ECT ap_thermal function, rescale max frequencies preserving temperature ranges/count:
    - 20-85 → 1898000 (was 1690000)
    - 86-90 → 1482000 (was 1352000)
    - 91-95 → 1248000 (was 1144000)
    - 96-100 → 1014000 (was 902000)
    - 101+ → 208000
  - BIG (2184000 normal) and G3D (1100000 normal) already match OC targets, untouched.
- `init/initramfs.c`: ignore `skip_initramfs` (keeps Magisk root working).
- `drivers/cpufreq/exynos-acme.c`: DT max-freq overrides CAL max (big/little).
- `drivers/thermal/of-thermal.c` paths and driver paths added to workflow triggers.

Kernel build: run `52108601165` (head `3280c104`) — status pending.

## Userspace tuning changes

- `/system/etc/init/perftune.rc`: policy0 `scaling_max_freq` and `interactive/hispeed_freq` → `1898000`.
- `/system/etc/perftune.sh`: guard floors/expected values updated:
  - `wge policy0/scaling_max_freq 1898000`
  - `weq policy0/interactive/hispeed_freq 1898000`
  - GPU highspeed guard left at floor 845000 (initial write 1100000; will verify GPU 1100 sticks after b_r26p0 fix).
- Old perftune files saved locally at `backup/system-v2/`.

## Pending after build

1. Download artifact, repack boot with Magisk ramdisk → `boot_little_oc.img`.
2. Package Odin AP tar with `boot.img` + `dtbo.img`.
3. Upload to release + `patched/`.
4. Flash via Odin, reboot, verify:
   - little available/max/hispeed = `1898000`
   - GPU highspeed_clock sticks at `1100000`
   - big 2184000 active
   - thermal zones disabled, tmu 0, guard running without repeated writes
   - stress/temp stability test.
