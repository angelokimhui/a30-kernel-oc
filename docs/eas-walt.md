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

## Stage 3 — HMP/perf boost redirected to EAS + perftune switch

- Kernel branch `eas-walt`, commits `75b7da9f` + `48318a28`, build run `52173913073`
- Legacy Samsung HMP boost API implemented in `kernel/sched/boost.c` as an
  EAS/schedtune compatibility shim:
  - `set_hmp_boost`, `set_hmp_family_boost`, `set_hmp_semiboost`,
    `set_hmp_boostpulse` (timed via timer), `set_hmp_selective_boost`,
    aggressive migration/yield flags and getters are exported
  - maps boost levels into a global schedtune boost overlay in
    `tune.c` (`schedtune_set_eas_boost`), applied to EAS task placement and
    positive schedutil util margin (`boosted_cpu_util`)
  - recreates `/sys/kernel/hmp/*` compatibility nodes (`boost`, `boostpulse`,
    `boostpulse_duration`, `semiboost`, `family_boost`, `selective_boost`,
    threshold/migration/packing knobs) so Samsung perf HAL writes work
  - `/proc/sys/kernel/sched_boost` now drives the same EAS boost path
- Re-enabled HMP boost callsites under EAS/WALT:
  - Mali r26p0/r25p1/r19p0 EGL/VK boost callbacks and CL_BOOST fields
  - Exynos UFC `control_hmp_boost()`
  - sec_argos / abox / fimc-is calls now take effect through the shim
- Userspace `perftune.rc` / `perftune.sh` updated (repo commit `331a9e1`):
  - governor changed from `interactive` to `schedutil` (policy0/policy6)
  - removed all `interactive/*` writes and guard checks
  - added schedutil rate-limit tunables + WALT sysctl guards
  - BIG max-freq guard floor corrected to 2184000
- Current Stage 3 image: `eas-port/boot.img` (gzip
  `patched/boot_eas_walt_stage3.img.gz`)
  - raw boot sha256: `dd752e835febe3bc52b195c0f42e6af817a2bcfb41fbf0f0a7afc1ff19394913`
  - gz sha256: `14869f21540ff4009f35322ba804fc4c8acdbdecfa414e2e95d89aad5cc89509`
  - kernel sha256: `4f044f6a22fd333a88fbb6f326b141c59caf056ef9996d561a09b45651007705`
- Flash `eas-port/boot.img`; `final-oc/dtbo.img` + `final-oc/vbmeta.img` unchanged.

## Stage 4 — Final EAS boot + scheduler exit fix

- Kernel branch `eas-walt`, commit `3c04665a`, build run `52176900336`
- **Scheduler exit fix:** the Stage 1 Asus `__schedule()` port dropped the
  A30 `TASK_DEAD` preempt-enable exception. `do_exit()` already holds
  `preempt_disable()` before its final `schedule()`, so every exiting task hit
  `BUG: scheduling while atomic ... 0x2` in `do_exit()+schedule()`, tainting
  the kernel and flooding dmesg. Restored the `prev->state == TASK_DEAD`
  `preempt_enable_no_resched_notrace()` before `schedule_debug()`, plus the
  Samsung `exynos_ss_task()` trace hook.
- Kernel Image sha256: `4c123dd01ae21a91129deadcd4ffa75964b9c4766127466dc1c7b180125df592`
- `final-oc/boot.img` and `eas-port/boot.img` now contain the Stage 4 EAS
  kernel, repacked on the current `final-oc/boot.img` base
  (`250088710d028828fb9e92ac704670088f21cbe4916b58974f658ca146581b49`,
  Magisk ramdisk preserved byte-for-byte; ramdisk sha256
  `44c2d36a26aec9aa13bf7f409a6d5c1c0cdae5a8c542252f7c62e1b8c850a7c9`):
  - raw boot sha256: `0d8ede5d4cd6d5b05c77cc9b78e522e76196672954023c6342848a9d82f62f91`
  - gz copy `patched/boot_eas_walt_stage4.img.gz`: `2ec1d4d3b6c14eef2933c783bc8b69b4702db3183321ca6c639ea4d5198c78ff`
- Previous known-good ArcticNebula (non-EAS) boot archived as
  `patched/boot_final_oc_fallback.img.gz`:
  `27fe829659fb31a9161fa2fe920d1b7dfded5adee1fbb88361005b164ac3a3e9`
  (raw sha `250088710d028828fb9e92ac704670088f21cbe4916b58974f658ca146581b49`).
- `final-oc/dtbo.img` + `final-oc/vbmeta.img` unchanged.
- **perftune IOPP-ra fix:** this kernel's IOPP-ra patch requires the
  `"temporary "` prefix on `/sys/block/mmcblk0/queue/read_ahead_kb`; plain
  writes were silently ignored, leaving 128 KiB and making the guard retry
  every 5 s. `perftune.rc` no longer writes the plain value, `perftune.sh`
  writes `temporary 1024`, and the guard uses a `wge_ra` helper.
  - `system/etc/init/perftune.rc` sha256:
    `6b20399648f27ad44e1e679a3b5a8c6ca4a5ee793c589f6a40f49a24d618ff33`
  - `system/etc/perftune.sh` sha256:
    `fc1d6ee1b4c74c78e308dcc6f55a0eb8225aa158da3cf19e15c0c00447facbab`
- Device verification after Stage 4 flash/reboot:
  - dmesg free of `scheduling while atomic` / preempt warnings
  - `read_ahead_kb` stable at 1024 and guard log no repeated raises
  - governor `schedutil`, WALT `1/1`, `ENERGY_AWARE` on, `/sys/kernel/hmp`
    present, policy6 max 2184000, GPU max 1100000, all 8 CPUs online

## Stage 5 — Input boost, devfreq boost, schedtune assist, schedutil tuning

Kernel branch `eas-walt`, commits `c6d6e380`, `4edcbbb5`, `0685f0aa` (build run `52179548435`).
WALT remains enabled as the utilization source (no PELT switch).

- **CPU input boost (`drivers/cpufreq/cpu-boost.c`, from Asus donor):**
  - `CONFIG_CPU_BOOST=y`; touch/key input raises cpufreq policy min for 60 ms
    via CPUFREQ_ADJUST (`0:1352000 6:1560000`) and triggers a timed EAS/HMP
    compatibility pulse through `set_hmp_boostpulse()` when
    `sched_boost_on_input=1`.
- **SchedTune assist / dynamic boost (from Asus + Mystic):**
  - added missing Kconfig entries and enabled `CONFIG_STUNE_ASSIST=y` and
    `CONFIG_DYNAMIC_STUNE_BOOST=y`; defaults applied in `css_online` so the
    newly created cgroup is valid: `top-app` boost=1/prefer_idle=1/sched_boost=10,
    `foreground` prefer_idle=1; tracked `st_ta` for dynamic boost.
- **schedutil tuning:**
  - `up_rate_limit_us=500`, `down_rate_limit_us=15000` (from 5000) to reduce
    frequency bouncing during scrolling/UI.
  - screen-off iowait boost disabled via fb notifier (from Mystic).
- **Devfreq boost (`drivers/devfreq/devfreq_boost.c`, adapted from Asus):**
  - boosts Exynos MIF to 1352000 kHz and INT to 333000 kHz on input for 100 ms,
    and boosts to max on screen wake for 1000 ms; registered by Exynos devfreq
    core for MIF/INT devices and applied in `update_devfreq()`.
  - `CONFIG_DEVFREQ_BOOST=y` (no alternative cpufreq governors added).
- **Stage 5 bootlogo hang fix (`0fae014c` + `c8c8d05f`, run `52181785236`):**
  `schedtune_css_online()` runs during early cgroup init before the root
  cgroup's kernfs node exists; skip root css (`css->parent == NULL`) and
  NULL-guard `css->cgroup->kn` in `css_online()`/`write_default_values()`/
  `filterSchedtune()`. Kernel Image sha256:
  `72d5ddf42d5377b4024dd540e22949ce5616050e7165969db1cdb49af1f9bfe6`
- Boot image (Magisk ramdisk preserved):
  - `final-oc/boot.img` = `eas-port/boot.img` raw sha256 `19544975ac5f1a95175c2ccc9013f19d5218adf520670457f2271099a2659198`
  - gz copy `patched/boot_eas_walt_stage5.img.gz`: `a26d62ecaccbdd10ffe108346374d578274784b4e6d7569a4b0a3189c35a0e5b`
- Updated perftune (`system/etc/perftune.sh` sha256 `32e700c25d5dcf8977e66d092617799fe7aad7410c4b9c647fd6176412b2f18a`,
  `system/etc/init/perftune.rc` sha256 `6b20399648f27ad44e1e679a3b5a8c6ca4a5ee793c589f6a40f49a24d618ff33`) sets input boost, devfreq
  boost tunables via kernel defaults, and EAS schedtune defaults; guard keeps
  them and `down_rate_limit_us=15000`.
