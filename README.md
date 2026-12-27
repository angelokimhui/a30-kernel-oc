# Galaxy A30 (SM-A305N) Performance / Kernel OC Lab

Private notebook and backup repo for tuning a rooted Samsung Galaxy A30
(SM-A305N, Exynos 7904, Android 11, kernel 4.4.177, Magisk 31.1, unlocked
bootloader).

## Device / environment

- CPU: Exynos 7904 — 6x Cortex-A53 (policy0) + 2x Cortex-A73 (policy6)
- GPU: Mali-G71 (Mali driver b_r25p1)
- RAM: 2.8 GB + 2.25 GB zram (zstd)
- Root shell context: `u:r:magisk:s0` (Magisk domain permissive, global SELinux Enforcing)
- `/system` is part of the ext4 root `/` (system-as-root, no ramdisk); remount with `mount -o rw,remount /` and restore with `mount -o ro,remount /`.
- Partitions: `boot` (mmcblk0p15), `dtb` (p17), `dtbo` (p18), `vbmeta` (p22), `system` (p25), `vendor` (p26).

## What is in this repo

- `system/etc/init/perftune.rc` — persistent init tuning + `perftune-sh` service definition.
- `system/etc/perftune.sh` — root helper/guard running as `u:r:magisk:s0`: applies SELinux-blocked tunables, stops the Samsung thermal HAL, disables thermal throttling, and keeps values sticky.
- `backup/` — stock partition backups pulled read-only from the device (gzip):
  - `stock_dtbo.img.gz` (full 8 MB `dtbo` partition, DTBO table with 3 A30 overlay entries)
  - `stock_dtb.img.gz` (full 8 MB `dtb` partition, DTBO table with 1 base DTB entry)
  - `stock_boot.img.gz` (gzip of the 36 MB `boot` partition)
  - `stock_vbmeta.img.gz` (gzip of the `vbmeta` partition)
  - `checksums.txt` — SHA-256 sums
  - Uncompressed `stock_dtbo.img` / `stock_dtb.img` are also kept locally at `~/a30-local-backup/`.
- `patched/` — modified partition images (gzip):
  - `stock_dtbo_oc_1100_2184.img.gz` — Stage A OC DTBO (big 2184000 / GPU 1100000).
  - `stock_vbmeta_disabled.img.gz` — stock vbmeta with AVB `flags=3` (verification + dm-verity disabled), required so the unsigned patched DTBO is accepted. See `docs/vbmeta-patch.md`.
- `tools/inspect_fdt.js` — Bun script to parse DTBO tables and dump selected FDT nodes/properties.
- `docs/performance-tuning.md` — exact live tuning profile and verification results.
- `docs/overclock-research.md` — Exynos 7904 ECT/DTB/DTBO findings and the overclock plan.

## Current status

- Aggressive CPU/GPU/HMP/VM/scheduler/I/O tuning persisted and verified after reboot.
- Samsung thermal mitigations disabled:
  - thermal zones `BIG`/`LITTLE`/`G3D` set to `disabled`
  - GPU TMU throttle `tmu=0`
  - CPU thermal hotplug disabled (`cpuhotplug/enabled=0`, BIG thresholds `200/190`)
  - Samsung thermal HAL `sec-thermal-1-0` stopped
  - `cpufreq_max_limit=-1`
- A lightweight `perftune-sh` guard restores values within ~5 s if Samsung framework resets them (observed GPU min clock and swappiness being reset).
- Hardware critical thermal shutdown and battery safety were left intact.
- Stock DTBO/DTB have been dumped and analysed.
- **Stage A DTBO-only overclock patched and flashed:** big CPU DT cap 1768000 → 2184000, GPU DT cap 845000 → 1100000, constraint/UFC tables expanded in the stock A30 DTBO overlays (patched from stock, all other fragments untouched). Patched image in `patched/stock_dtbo_oc_1100_2184.img.gz`.
- **Patched vbmeta flashed:** `patched/stock_vbmeta_disabled.img.gz` (AVB `flags=3`, Magisk Samsung method) disables boot verification/dm-verity so the unsigned patched DTBO (and custom boot/system) are accepted. Device boots; `verifiedbootstate=orange`; see `docs/vbmeta-patch.md`.
- **Post-reboot verification:** GPU DT table now exposes `1001000` and `1100000` OPPs (`gpu_freq_table`), and the GPU DT max is `1100000`; however kernel `gpu_max_clock_limit` from CAL/ECT is still **845000**, so the interactive governor clamps highspeed/step to 845000. Big CPU still maxes at **1768000** because `exynos-acme` takes `min(CAL_max, DT_max)` and CAL returns 1768000. DTBO-only OC is therefore staged/exposed but **not active**; Stage B kernel patch is needed. Guard floors fixed to avoid repeated clamped-value writes. See `docs/oc-stage1.md` for full verification results.
- **Stage 2 (LITTLE 1898 MHz) reverted — boot loop.** Kernel `of-thermal.c` LITTLE rescale, DTBO `cpufreq/domain@0` override and perftune policy0 1898000 are reverted.
- **Pre-EAS final OC fallback (little reverted, BIG 2184 + GPU 1100):** archived as `patched/boot_final_oc_fallback.img.gz` (raw `final-oc/boot.img` before Stage 4: sha256 `25008871…`, kernel base `8cb4db78` with ArcticNebula storage/Settings timestamp fixes, Magisk ramdisk preserved), `final-oc/dtbo.img` = Stage A big/GPU DTBO (`36e29caf…`, no little override), `final-oc/vbmeta.img` = AVB flags=3 (`2f22948d…`), perftune policy0 1586000 / policy6 2184000 / GPU 1100000. Historical details in `docs/oc-stage3.md`.

- **EAS + WALT port (Stage 5 final):** branch `eas-walt`, kernel renamed **ArcticNebula-EAS**. Stage 1 (`594a29db`) WALT+schedutil; Stage 2 (`d5c17d27`) enables EAS with built-in A30 energy model; Stage 3 (`48318a28`) redirects HMP/perf boosts to EAS/schedtune + `/sys/kernel/hmp` shim; Stage 4 (`3c04665a`) restores A30 `TASK_DEAD` preempt handling in `__schedule` (fixes `scheduling while atomic` on process exit) + `exynos_ss_task` trace hook, and fixes IOPP-ra `read_ahead_kb` writes in perftune; Stage 5 (`c6d6e380`, `4edcbbb5`, `0685f0aa`, fix `0fae014c`, `c8c8d05f`) adds Asus CPU input boost (`CONFIG_CPU_BOOST`), enables `STUNE_ASSIST`/`DYNAMIC_STUNE_BOOST` with safe `css_online` defaults (NULL-guarded early root cgroup fix), adds devfreq input/wake boost for Exynos MIF/INT, disables schedutil iowait boost on screen-off, and raises schedutil `down_rate_limit_us` to 15000. WALT stays enabled (no PELT switch). `final-oc/boot.img` = `eas-port/boot.img` Stage 5 fixed raw sha256 `19544975ac5f1a95175c2ccc9013f19d5218adf520670457f2271099a2659198` (kernel `72d5ddf42d5377b4024dd540e22949ce5616050e7165969db1cdb49af1f9bfe6`), gz `patched/boot_eas_walt_stage5.img.gz`; updated perftune files (`system/etc/perftune.*`); details in `docs/eas-walt.md`.

## Revert performance tuning on device

```sh
su -c 'mount -o rw,remount / && rm /system/etc/init/perftune.rc /system/etc/perftune.sh && sync && mount -o ro,remount /'
```
Then reboot.

Stop the guard immediately without reboot if needed: `su -c 'setprop ctl.stop perftune-sh'`.

## Restore stock partitions

Verify checksum and restore the relevant partition with root:

```sh
# stock dtbo (uncompressed local copy or gunzip from repo backup)
su -c 'gunzip -c /data/data/com.termux/files/home/a30-kernel/backup/stock_dtbo.img.gz | dd of=/dev/block/by-name/dtbo bs=1M conv=fsync'

# stock dtb
su -c 'gunzip -c /data/data/com.termux/files/home/a30-kernel/backup/stock_dtb.img.gz | dd of=/dev/block/by-name/dtb bs=1M conv=fsync'

# stock boot (gunzip to partition)
su -c 'gunzip -c /data/data/com.termux/files/home/a30-kernel/backup/stock_boot.img.gz | dd of=/dev/block/by-name/boot bs=1M conv=fsync'

# stock vbmeta
su -c 'gunzip -c /data/data/com.termux/files/home/a30-kernel/backup/stock_vbmeta.img.gz | dd of=/dev/block/by-name/vbmeta bs=1M conv=fsync'

# patched vbmeta (AVB flags=3: verification + verity disabled)
su -c 'gunzip -c /data/data/com.termux/files/home/a30-kernel/patched/stock_vbmeta_disabled.img.gz | dd of=/dev/block/by-name/vbmeta bs=1M conv=fsync'
```

Always keep the stock images somewhere off-device as well (Odin/download mode recovery).
