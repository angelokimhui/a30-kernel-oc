# Exynos 7904 / Galaxy A30 overclock research

## Kernel source

- Mirror inspected: `samsungexynos7904/android_kernel_samsung_exynos7904` (branch `11`) and branches `twrp-r`, `stock_r`, `simple_permissive`, `simple_enforcing`.
- Branch `twrp-r` contains the complete A30 DTBO sources (86 A30-related DTBO files), including:
  - `arch/arm64/boot/dts/exynos/dtbo/exynos7904-a30_common.dtsi`
  - `arch/arm64/boot/dts/exynos/dtbo/exynos7904-mali.dtsi`
- Branches `11` / `simple_*` have `exynos7885-a30_defconfig` and the A30 `dtb/` files, but are missing the A30 `dtbo/` source files that `arch/arm64/boot/dts/Makefile` references.
- `build_kernel.sh` in branch `11` builds `exynos7885-a40_defconfig`; for A30 we need `ARCH=arm64 exynos7885-a30_defconfig`.
- A30 defconfig has `CONFIG_MACH_EXYNOS7885_A30_GLOBAL=y`, `CONFIG_LOCALVERSION="-SIMPLE-KERNEL_V1.0"`.
- Modern AOSP/Samsung cross toolchain needed (kernel 4.4); GitHub Actions Ubuntu runner can download AOSP GCC 4.9/Clang prebuilts and build, or use an Ubuntu 18.04 container.

## CPU/GPU frequency sources (from source)

`drivers/cpufreq/exynos-acme.c`:
- `domain->table_size = cal_dfs_get_lv_num(cal_id)`
- `cal_dfs_get_rate_table(cal_id, table)` gives levels; `cal_dfs_get_asv_table(cal_id, volt_table)` gives voltages.
- Frequencies above `domain->max_freq` are marked `CPUFREQ_ENTRY_INVALID`.
- `domain->max_freq = cal_dfs_get_max_freq(cal_id)` then:
  ```c
  if (max-freq DT property) domain->max_freq = min(domain->max_freq, val);
  ```
  So DT can only lower CAL max, not raise above it; raising above CAL max requires kernel patch or changing ECT/config.
- `mif-perf` and `cpufreq-ufc` constraint tables are matched by frequency; if new higher OPPs are enabled they need matching table rows (or remove the overlay overrides so the base DTB's full tables apply).

`drivers/soc/samsung/cal-if/vclk.c`:
- DVFS tables come from ECT blocks (`DVFS`, `ASV`, `GEN`), parsed by `ect_parser`.
- ECT is exposed in `/sys/kernel/debug/ect/` on device; ECT blob location is DT node `/ect` (`parameter_address=0x900000`, `parameter_size=0x19000`, header VA `0xffffff8100d00000`, size 30924 bytes, sign `PARA`).

## Live ECT findings on this SM-A305N

`/sys/kernel/debug/ect/dvfs_table`:
- `dvfs_cpucl0` (BIG A73): 17 levels:
  `2496000, 2392000, 2288000, 2184000, 2080000, 1976000, 1872000, 1768000, 1664000, 1560000, 1352000, 1144000, 936000, 728000, 520000, 312000, 208000`
- `dvfs_cpucl1` (LITTLE A53): 18 levels:
  `2002000, 1898000, 1794000, 1690000, 1586000, 1482000, 1352000, 1248000, 1144000, 1014000, 902000, 839000, 757000, 676000, 546000, 449000, 343000, 208000`
- `dvfs_g3d`: 9 levels:
  `1300000, 1200000, 1100000, 1001000, 845000, 676000, 545000, 450000, 343000`
- `dvfs_mif`: 10 levels up to `2093000`.

`/sys/kernel/debug/ect/asv_table`:
- Voltage tables exist for each level/ASV group (e.g. `dvfs_cpucl0` 17 levels, voltages up to 1262.5 mV at 2496 MHz for low ASV groups; `dvfs_cpucl1` 18 levels; etc.).

`/sys/kernel/debug/ect/ap_thermal`:
- `BIG`: 20-75 °C max `2184000`; 76-85 `1768000`; 86-90 `1560000`; 91-114 `728000`.
- `LITTLE`: 20-85 °C max `1690000`; 86-90 `1352000`; 91-95 `1144000`; 96-100 `902000`; 101+ `208000`.
- `G3D`: 20-85 °C max `1100000`; 86-90 `845000`; 91-95 `676000`; 96-100 `450000`; 101+ `343000`.
- Note: this ECT table is used by GPU cooling table init (not the only CPU cap source). CPU thermal mitigations via thermal zones are disabled on the device; GPU TMU is disabled via `/sys/devices/platform/11500000.mali/tmu=0`.

Current CAL/cpufreq limits observed:
- cpu0 `cpuinfo_max_freq = 1586000` (CAL/ECT limit; DT has no max-freq for little)
- cpu6 `cpuinfo_max_freq = 1768000` (CAL allows 2184000; A30 DT overlay caps to 1768000)
- GPU `gpu_freq_table = 343000 450000 545000 676000 845000` (DT/overlay caps at 845000; table rows up to 1300000 exist)

## Stock DTB / DTBO analysis (from device backups)

`backup/stock_dtb.img`:
- DTBO table format: magic `0xd7b7ab1e`, total_size `0x160fc` (90364), 1 entry (base DTB), entry size 90300 at offset 64.
- Contains base FDT with:
  - `/mali@11500000` (`governor="interactive"`, `gpu_tmu_control=1`)
  - `/cpufreq/domain@1/dm-constraints/mif-perf` full table up to `2184000`
  - `/cpufreq-ufc/domain@1/{min,max}-limit` full tables up to `2184000`

`backup/stock_dtbo.img`:
- DTBO table: total_size `0x49f40` (302912), 3 entries at offset 32, entry size 32, page_size 2048.
- Device boots with `androidboot.dtbo_idx=2` (third overlay).
- All 3 entries contain the A30 SWA overlay, including:
  - `/fragment@16/__overlay__`:
    - `gpu_dvfs_table_size = <9 7>`
    - `gpu_dvfs_table` has all 9 rows up to `1300000`
    - `gpu_max_clock = 845000`
    - `gpu_max_clock_limit = 845000`
  - `/fragment@model/__overlay__/cpufreq/domain@1`:
    - `max-freq = 1768000`
  - `/fragment@model/__overlay__/cpufreq/domain@1/dm-constraints/mif-perf` table truncated to 1768..728
  - `/fragment@model/__overlay__/cpufreq-ufc/domain@1/min-limit` and `max-limit` tables truncated to 1768..728
- Everything else (display, touch, camera, battery, GPIO, sensors) is A30-specific and should not be rebuilt from another branch if avoidable.

Checksums (see `backup/checksums.txt`):
- stock_dtbo.img (uncompressed): `2ded5a6b2a039dad1a51042c62d3ed4464a9079f9b3179695107a6fd1e5b770c`
- stock_dtb.img (uncompressed): `890888f7ea49cef75b4512d55d0811e6e1e56d8be7de37188b2fa5e829e1006e`
- stock_dtbo.img.gz: `da2bb575418f7019d9f6467025516054a61d1c8776053bc46218605bd78caee3`
- stock_dtb.img.gz: `4f944af6a635c0287cff18a8b788be8c5aee70e3a8f2facff891053fded80589`
- stock_boot.img.gz: `a0d9fd3ab06832610606c575e74c9490062afc6c44183616b4dbfb7c444f44ee`
- stock_vbmeta.img.gz: `4fdf1723ed9bd5d60cdfe829b0dd1af006773011ba1387821cc3e0a365b62baa`

## Status

Stage A has now been applied: see `docs/oc-stage1.md` and `tools/patch_dtbo.js`.
Patched stock DTBO flashed to `/dev/block/by-name/dtbo`; verification pending reboot.

## Plan

### Stage A — DTBO-only overclock (preferred first test)

Patch the stock DTBO binary directly to preserve all non-performance fragments:
1. Change GPU `gpu_max_clock` / `gpu_max_clock_limit` from 845000 to 1100000 (test 1001000 first if conservative; max listed 1300000).
2. Change big CPU `max-freq` from 1768000 to 2080000 or 2184000.
3. Replace the truncated `mif-perf`, `cpufreq-ufc/domain@1/min-limit`, and `max-limit` overlay tables with full tables covering the new frequencies (base DTB already contains the full tables; either copy those or delete the overlay properties so base DTB values apply).
4. Patch entries 0, 1 and 2 identically for the performance fragments (entry 2 is active), or at minimum entry 2.
5. Rebuild DTBO entry sizes/offsets/header total_size; validate FDT parse and property values; keep a copy of stock dtbo.
6. Flash only `/dev/block/by-name/dtbo` from root; reboot; check `gpu_freq_table` / `scaling_max_freq` / `cpuinfo_max_freq` and stability.
7. Restore stock dtbo with `dd` if the bootloader/AVB rejects it or anything is unstable.

Notes:
- `gpu_max_clock_limit` may be overridden at probe by `cal_dfs_get_max_freq(g3d_cmu_cal_id)` when `CONFIG_CAL_IF` is enabled (`mali_kbase_platform.c`), so test whether the DT value alone sticks or whether the kernel cap also must be raised.
- AVB/bootloader verification of `dtbo` is untested; device is unlocked/orange state. Keep stock vbmeta/dtbo backups and recovery path.

### Stage B — kernel-level OC (GitHub Actions)

Needed for:
- big CPU above ECT/CAL `2184000` (raw ECT levels 2288/2392/2496)
- little CPU above CAL `1586000` (raw ECT levels 1690/1794/1898/2002; ECT AP thermal lists 1690)
- GPU above 1100/1300 or bypassing ECT cap logic
- any other kernel code change

Plan:
- Fork a complete A30 branch (`twrp-r` or a stock branch with A30 DTBO files merged).
- Add a GitHub Actions workflow to build `exynos7885-a30_defconfig` with AOSP cross-toolchain, produce `Image` + dtb/dtbo table images.
- Repack `boot.img` preserving the Magisk ramdisk (magiskboot) rather than replacing root; backup `boot`/`dtb`/`dtbo`/`vbmeta` are already stored in this repo.
- Test incrementally; avoid jumping straight to 2496 MHz. Watch thermals/instability; thermal mitigations are currently disabled, so heat is a real risk.

## Useful local tools/commands

```sh
# Decompress backups to local temp copies (raw 8 MB images)
gunzip -c backup/stock_dtbo.img.gz > /data/local/tmp/stock_dtbo.img
gunzip -c backup/stock_dtb.img.gz > /data/local/tmp/stock_dtb.img

# Parse stock DTBO entries and relevant nodes
bun tools/inspect_fdt.js /data/local/tmp/stock_dtbo.img

# Parse base DTB
bun tools/inspect_fdt.js /data/local/tmp/stock_dtb.img
```
