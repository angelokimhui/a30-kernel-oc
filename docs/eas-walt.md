# EAS + WALT port (Stage 1)

Branch: `eas-walt` in `angelokimhui/android_kernel_samsung_exynos7904`, based on
`a30-oc` (`8cb4db78`, ArcticNebula 4.4.177 kernel with BIG 2184 + fixed GPU 1100).

## Stage 1 — WALT + CFS scheduler base (EAS disabled)

Donor: `thrdchld/kernel_asus_sdm660` branch `X01BD-EAS-PIE` (Linux 4.4 SDM660
WALT + EAS stack).

Ported:
- `kernel/sched/` CFS/EAS/WALT/util_est/schedtune/schedutil stack from Asus
- WALT load-tracking integration in `fair.c`, `sched.h`, `core.c`; existing
  A30 `walt.c`/`walt.h` were already identical
- `energy.c`, `tune.c`, `cpufreq_schedutil.c`, `features.h`, `debug.c`
- `arch/arm64/kernel/topology.c` energy/capacity hooks with A30 fallback
  capacities (A73=1024, A53 derived from efficiency/frequency), plus existing
  Samsung `ap_fuse`, HMP masks and `idle_sibling` preserved
- A30 compatibility fixes: sysrq sched debug, active_softirqs/LONG_SOFTIRQ_MASK,
  cpuidle idle-state index API, cpufreq scale signature/limits helper, cgroup
  fork signature, HMP boost stub, Mali CL_BOOST `platform` declaration
- Config: `CONFIG_SCHED_WALT=y`, `CONFIG_SCHED_TUNE=y`,
  `CONFIG_CGROUP_SCHEDTUNE=y`, `CONFIG_PELT_HALFLIFE_16=y`,
  `CONFIG_CPU_FREQ_GOV_SCHEDUTIL=y`, `CONFIG_CPU_FREQ_DEFAULT_GOV_SCHEDUTIL=y`;
  HMP disabled; `CONFIG_DEFAULT_USE_ENERGY_AWARE` still **off** (Stage 2)

CI:
- Workflow now saves `out/` + `build-meta.json` and `.ccache` even on failed
  builds (`if: always()`).
- Final successful run: `52145493209` (head `594a29db`); kernel Image sha256
  `08d6d0e2c1d18ecb132435cd1e54bef3c41b6b51848ecae1df0bdfe049614228`.
- Failed-build partial cache was reused to finish in one incremental step.

## Test boot image

`eas-port/boot.img` (and compressed copy `patched/boot_eas_walt_stage1.img.gz`)
— repacked from current `final-oc/boot.img` base (`846a419`, Magisk ramdisk
preserved byte-for-byte, signer/AVB tail kept):
- raw sha256: `d3153a62eb0f3e8614ee6d746c730095da7f3db113ba06e7dd51fc7b7e36f7f8`
- gz sha256: `949bf34166690339f44ba280dbe2f780f638e515ef2f4d893099f6bf668660d6`
- kernel sha256: `08d6d0e2c1d18ecb132435cd1e54bef3c41b6b51848ecae1df0bdfe049614228`

Flash test (only boot; keep current `final-oc/dtbo.img` + `vbmeta.img`):
```sh
su -c 'dd if=/path/to/boot_eas_walt_stage1.img of=/dev/block/by-name/boot bs=1M conv=fsync'
```
Restore known-good if needed:
```sh
su -c 'dd if=final-oc/boot.img of=/dev/block/by-name/boot bs=1M conv=fsync'
```

Note: current `/system/etc/perftune.*` still writes `interactive/*` sysfs nodes;
under schedutil those are absent. Guard may log failures until updated in
Stage 3; stop immediately after boot with `su -c 'setprop ctl.stop perftune-sh'`.

Verify after boot:
- governor is `schedutil`: `cat /sys/devices/system/cpu/cpufreq/policy0/scaling_governor`
- WALT controls active: `cat /proc/sys/kernel/sched_use_walt_cpu_util` / `sched_use_walt_task_util` = 1
- big GPU/CPU OC still present (`policy6/cpuinfo_max_freq` = 2184000, GPU max 1100000)
- no panic/bootloop; dmesg check for `sched-energy`/WALT errors.
