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

## Stage 2 — EAS enabled + ArcticNebula-EAS

- Kernel branch `eas-walt`, commit `d5c17d27`, build run `52172352985`
- Kernel renamed to `ArcticNebula-EAS` (`CONFIG_LOCALVERSION="-ArcticNebula-EAS"`)
- `CONFIG_DEFAULT_USE_ENERGY_AWARE=y` (EAS task placement active; WALT remains
  the utilization source, PELT fallback available via sysctls)
- DT has no `sched-energy-costs`, so `kernel/sched/energy.c` now installs a
  built-in A30 energy model for 6×A53 + 2×A73 (ascending OPP tables, capacity
  scaling matching A73=1024 / A53=303, idle states, both SD_LEVEL0/1 sge views
  populated so DIE-domain EAS can compare LITTLE vs BIG clusters)
- Current test image: `eas-port/boot.img` (gzip copy
  `patched/boot_eas_walt_stage2.img.gz`)
  - raw boot sha256: `3906cabab8aa95c1e08de739885f1a01e680d0b0354713a9a0f2a9e931c50078`
  - gz sha256: `039930d94200b89a5a736ad5f229d5d609856d48652212ebc733ef821312feb1`
  - kernel sha256: `c9bbe5d9ce65f11f4f58b2789fed5e439f840028e7e8545db5af7e25843db3bb`
  - kernel string: `Linux version 4.4.177-ArcticNebula-EAS`
- Flash with `su -c 'dd if=eas-port/boot.img of=/dev/block/by-name/boot bs=1M conv=fsync'`.
