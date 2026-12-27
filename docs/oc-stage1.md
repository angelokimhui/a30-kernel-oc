# Stage A — DTBO-only overclock

Status: **patched DTBO flashed without patched vbmeta — bootloader rejected it (unsigned DTBO fails stock `vbmeta` chain verification) and device stopped in Download mode error. Recovery: reflash stock DTBO, then flash `patched/stock_vbmeta_disabled.img.gz` together with the patched DTBO. See `docs/vbmeta-patch.md`.**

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

## Post-reboot verification checklist

- `/sys/devices/system/cpu/cpufreq/policy6/scaling_available_frequencies` includes `2184000 2080000 1976000 1872000`
- `/sys/devices/system/cpu/cpu6/cpufreq/cpuinfo_max_freq` / policy6 `scaling_max_freq` = `2184000`
- policy6 `interactive/hispeed_freq` = `2184000`
- `/sys/kernel/gpu/gpu_freq_table` includes `1100000` and `gpu_max_clock=1100000`
- Mali `highspeed_clock=1100000`, `tmu=0`, thermal zones disabled, HAL stopped
- Guard log `/data/local/tmp/perftune.log` has no failures
- Stability + temperature check under load; if unstable/reboots, restore stock dtbo and/or lower targets
