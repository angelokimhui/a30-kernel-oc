# Stage A — DTBO-only overclock

Status: **patched DTBO + patched vbmeta (AVB flags=3) flashed; device boots. DTBO-only OC exposes the higher GPU OPP but actual CPU/GPU clocks are still capped by kernel/ECT CAL limits — a kernel patch is required to make 2184 MHz CPU / 1100 MHz GPU active. See "Post-reboot verification" below.**

## Targets

- Big cluster (Cortex-A73, policy6): `max-freq` 1768000 → **2184000** (highest normal-temperature OPP advertised by ECT `dvfs_cpucl0`/`MINMAX_dvfs_cpucl0`/`ap_thermal` BIG).
- GPU (Mali-G71): `gpu_max_clock` / `gpu_max_clock_limit` 845000 → **1100000** (highest normal-temperature OPP advertised by ECT `ap_thermal` G3D; DT GPU table already contains the row).
- Little cluster unchanged (1586000 max; CAL/ECT caps it and DT has no max-freq property).

## Stock DTBO patched directly (all 3 entries)

Source: uncompressed stock `dtbo` partition backup (`sha256 2ded5a6b...`).
Tool: `tools/patch_dtbo.js` (parses FDT, edits properties, serializes, verifies every non-target property is byte-identical, rebuilds DTBO table).

Changes per entry:
- `/fragment@16/__overlay__`:
  - `interactive_info`: `[676000, 95, 0]` → `[1100000, 75, 0]`
  - `gpu_max_clock`: `845000` → `1100000`
  - `gpu_max_clock_limit`: `845000` → `1100000`
  - `gpu_temp_throttling`: `[676000,545000,450000,343000,343000,343000]` → `[1100000 × 6]` (driver TMU is also disabled at runtime via `mali/tmu=0`)
  - `gpu_dvfs_table` left intact (already has 1001/1100/1200/1300 rows)
- `/fragment@model/__overlay__/cpufreq/domain@1`:
  - `max-freq`: `1768000` → `2184000`
- `/fragment@model/__overlay__/cpufreq/domain@1/dm-constraints/mif-perf`:
  - full table restored (2184000/1794000 … 728000/420000)
- `/fragment@model/__overlay__/cpufreq-ufc/domain@1/min-limit` and `max-limit`:
  - full tables restored (up to 2184000)
- All other fragments (display, touch, camera, battery, GPIO, sensors, modem, etc.) are byte-identical to stock.

Patched image:
- Raw: `patched/stock_dtbo_oc_1100_2184.img` (local only, 8 MB partition image)
- Compressed in repo: `patched/stock_dtbo_oc_1100_2184.img.gz`
  - raw sha256: `36e29caf4b457f310caec983cbe303a7aaed6ae909232982b23c5c1f5d5728a0`
  - gz sha256: `d80f75a670090c3299c6e8d1103bcab4551518af012b8531bbfc3240943174fb`
- DTBO table new total size: 303199 bytes (stock 302912); 3 entries rebuilt contiguously.

## Config changes persisted with the OC

`/system/etc/init/perftune.rc`:
- policy6 `scaling_max_freq` → `2184000`
- policy6 `interactive/hispeed_freq` → `2184000`

`/system/etc/perftune.sh`:
- `gpu_max_clock` write → `1100000`
- Mali `highspeed_clock` → `1100000`
- guard floor for GPU max → `1100000`
- guard floor for policy6 max → `2184000`
- guard adds Mali highspeed clock/load/delay/period checks
- old files saved locally at `backup/system-v1/`

## Flashing

Performed:
```sh
su -c 'dd if=/data/local/tmp/patched_dtbo.img of=/dev/block/by-name/dtbo bs=1M conv=fsync'
```
Readback matched:
`36e29caf4b457f310caec983cbe303a7aaed6ae909232982b23c5c1f5d5728a0  /dev/block/by-name/dtbo`

Stock dtbo kept at `/data/local/tmp/stock_dtbo.img` and in `backup/stock_dtbo.img.gz`.
Restore:
```sh
su -c 'dd if=/data/local/tmp/stock_dtbo.img of=/dev/block/by-name/dtbo bs=1M conv=fsync'
```
(or `gunzip -c backup/stock_dtbo.img.gz | dd ...`)

### Required vbmeta companion

Stock `vbmeta` has a chain partition descriptor for `dtbo` pointing at Samsung's key, and the stock `dtbo` image carries an AVB footer. The patched DTBO has no AVB footer, so it **cannot boot with stock vbmeta**. Flash the patched vbmeta alongside it:

```sh
gunzip -c patched/stock_vbmeta_disabled.img.gz > /data/local/tmp/vbmeta_disabled.img
su -c 'dd if=/data/local/tmp/vbmeta_disabled.img of=/dev/block/by-name/vbmeta bs=1M conv=fsync'
```

Raw sha256: `2f22948d92edba96aa43b80dc8077ccfa2bcf7c4c926bb94ac8788ea2b11a394`. Details in `docs/vbmeta-patch.md`. When reverting to stock vbmeta, also restore stock DTBO.

## Post-reboot verification (actual, 2026-12-27 19:26 PST)

Booted successfully after also flashing the other instance's patched vbmeta (AVB `flags=3`, verification + dm-verity disabled). `ro.boot.verifiedbootstate=orange`; `/dev/null` and root fine; helper running as `r:magisk:s0`.

GPU:
- `gpu_freq_table = 343000 450000 545000 676000 845000 1001000 1100000` → the 1001/1100 MHz OPPs are now exposed by DT.
- `gpu_max_clock = 1100000`, `gpu_min_clock = 450000`, `dvfs_table = 1100000 1001000 845000 ...`, `asv_table` shows 1100000 @ 975000 mV.
- **But** `highspeed_clock` reads back `845000` (write of 1100000 is clamped). Cause: in `mali_kbase_platform.c`, with `CONFIG_CAL_IF`, `platform->gpu_max_clock_limit = cal_dfs_get_max_freq(g3d_cmu_cal_id)`, which returns **845000** (ECT/ASV MINMAX limit). The interactive governor clamps steps and `set_highspeed_clock` to `gpu_max_clock_limit` (`gpu_dvfs_governor.c`, `gpu_custom_interface.c`), so the GPU cannot actually use 1001/1100 until the kernel overrides that limit (e.g. use DT `gpu_max_clock_limit` or set to 1100000).

Big CPU (policy6):
- `cpuinfo_max_freq = 1768000`, `scaling_max_freq = 1768000`, `scaling_available_frequencies = 1768000 1664000 1560000 1352000 1144000 936000`.
- `interactive/hispeed_freq = 2184000` was accepted but actual max is still 1768000.
- Cause: `exynos-acme.c` `init_domain()` sets `domain->max_freq = cal_dfs_get_max_freq()` then applies `min(domain->max_freq, DT max-freq)`. CAL returns 1768000 for cpucl0 (ECT/ASV MINMAX row for this chip), so **DT can only lower, never raise**; frequencies >1768000 are marked `CPUFREQ_ENTRY_INVALID` in `init_table()`. Kernel patch needed to let DT/higher ECT levels through (e.g. let DT `max-freq` override CAL or raise CAL max / ignore MINMAX cap), plus verify ASV voltage table entries for 1872/1976/2080/2184 are available (they are present in ECT ASV table).

Little CPU (policy0): unchanged — `cpuinfo_max_freq=1586000`, available up to 1586000; ECT/CAL caps it at 1586000 on this ASV bin.

Thermal / guard:
- Thermal zones all `disabled`, cooling states 0, `mali/tmu=0`, `cpuhotplug/enabled=0`, hotplug thresholds `200/190`, `cpufreq_max_limit=-1`, `sec-thermal-1-0=stopped`, CPUs 0-7 online. Temps at idle ~44-47 °C.
- Guard initially spammed because it tried to guard 2184000 CPU max and 1100000 highspeed clock against clamped values. Fixed `/system/etc/perftune.sh` guards:
  - policy6 max guard floor lowered to `1768000` (will leave higher values alone once kernel patch works)
  - Mali highspeed clock guard changed to `wge ... 845000` (leaves 1100000 alone once kernel patch works)
  - restarted `perftune-sh`; log now clean (no repeated restore lines).

## Next step: Stage B kernel patch (GitHub Actions)

1. Build kernel from A30-compatible branch (`twrp-r` or merge A30 DTBO sources into chosen base) and patch:
   - `drivers/cpufreq/exynos-acme.c`: allow DT `max-freq` to override CAL max (or raise domain->max_freq), so 1872-2184 OPPs are valid; ensure UFC/mif tables (already patched into DTBO) match.
   - `drivers/gpu/arm/b_r25p1/platform/exynos/mali_kbase_platform.c`: do not overwrite `gpu_max_clock_limit` with CAL 845000 (use DT 1100000 or set clamp to 1100000) so governor/highspeed can use 1100 MHz.
2. Build `Image` + repack `boot.img` preserving Magisk ramdisk (use magiskboot; backup `stock_boot.img.gz` already in repo). Flash via root `dd` or Download mode; vbmeta flags=3 already permits unsigned boot.
3. Boot and verify CPU available freqs include 2184000 and GPU reaches 1100000 under load; watch temps/stability.

For reference, current effective (pre-kernel-patch) limits:
- Big: 1768000; Little: 1586000; GPU: 845000 (despite DT exposing 1100000).
- Thermal disables and all other tuning remain active and verified.

Stock dtbo/vbmeta restore reminder: restore **both** stock dtbo and stock vbmeta if reverting to verified boot; keep patched vbmeta flags=3 while booting the unsigned patched DTBO.
