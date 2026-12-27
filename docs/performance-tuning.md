# Performance tuning record

All values below were verified after reboot with `/system/etc/init/perftune.rc`
and `/system/etc/perftune.sh` in place. Files are root:root, mode 0644/0755,
SELinux label `u:object_r:system_file:s0`; `/` is remounted read-only again.

## CPU cpufreq (interactive)

Policy0 (little, CPUs 0-5):
- `scaling_governor=interactive`, `scaling_min_freq=757000`, `scaling_max_freq=1586000`
- `hispeed_freq=1586000`, `go_hispeed_load=65`, `target_loads=70`
- `above_hispeed_delay=0`, `min_sample_time=80000`, `timer_slack=10000`
- `io_is_busy=1`, `boostpulse_duration=100000`, `boost=0`
- `timer_rate` writes as 10000 and reads back 12000 (kernel clamps it).

Policy6 (big, CPUs 6-7):
- `scaling_governor=interactive`, `scaling_min_freq=1144000`, `scaling_max_freq=1768000`
- `hispeed_freq=1768000`, `go_hispeed_load=65`, `target_loads=70`
- `above_hispeed_delay=0`, `min_sample_time=80000`, `timer_slack=10000`
- `io_is_busy=1`, `boostpulse_duration=100000`, `boost=0`

## HMP / scheduler / VM / I/O

- HMP: `up_threshold=400`, `down_threshold=160`, `load_avg_period_ms=16`, `down_compensation_threshold=80`, `down_compensation_enabled=1`, `packing_enable=1`
- Scheduler: `sched_latency_ns=4000000`, `sched_wakeup_granularity_ns=500000`, `sched_child_runs_first=1`, `sched_tunable_scaling=0`, `sched_min_granularity_ns=1000000`
- VM: `swappiness=160`, `vfs_cache_pressure=60`, `dirty_writeback_centisecs=300`, `dirty_expire_centisecs=100`, `max_map_count=131072`, `page-cluster=0`
- Block (`mmcblk0`): scheduler `noop`, `iostats=0`, `add_random=0`, `nr_requests=256`

Notes:
- Vendor init overwrote `swappiness` back to 130 when written from `on init`, so it is now written at `boot_completed` and in the helper.
- Samsung framework repeatedly reset `/sys/kernel/gpu/gpu_min_clock` from 450000 to 343000 during boot; the guard restores it.
- `perftune.rc` writes only nodes allowed by the init domain (e.g. `sysfs_mmc_host`, `proc_sched`, `proc_swappiness`, `sysfs_devices_system_cpu`). All blocked nodes (HMP, GPU/Mali, generic proc/sysfs, thermal) are handled by `perftune.sh` running as `u:r:magisk:s0`.

## GPU / Mali / MIF

- `/sys/kernel/gpu/gpu_governor=Interactive`
- `/sys/kernel/gpu/gpu_min_clock=450000`, `/sys/kernel/gpu/gpu_max_clock=845000`
- Mali: `dvfs_period=50`, `highspeed_load=75`, `highspeed_clock=845000`, `highspeed_delay=0`
- MIF: `/sys/class/devfreq/17000010.devfreq_mif/scaling_devfreq_min=1014000`

## Samsung thermal mitigations disabled

- `thermal_zone0` (BIG), `thermal_zone1` (LITTLE), `thermal_zone2` (G3D): `mode=disabled`
  - Kernel `thermal_zone_device_update()` skips temperature/trip/cooling/hotplug handling when mode is disabled.
  - `cooling_device0/1/2` stay at `cur_state=0`.
- GPU TMU throttle: `/sys/devices/platform/11500000.mali/tmu=0` (also drops TMU max-clock lock; GPU notifier returns early).
- Thermal CPU hotplug: `/sys/power/cpuhotplug/enabled=0`; BIG `hotplug_out_temp=200`, `hotplug_in_temp=190`; all CPUs `0-7` online.
- `cpufreq_max_limit=-1`.
- Samsung thermal HAL service `sec-thermal-1-0` stopped at boot (`stop` in rc + `setprop ctl.stop` in helper); verified `init.svc.sec-thermal-1-0=stopped`.
- Left intact: hardware critical-temperature shutdown and battery/charger thermal protection.

## Guard

`perftune-sh` is a non-oneshot init service running `/system/etc/perftune.sh` as root
in `u:r:magisk:s0`. After initial apply/readback it loops every 5 seconds using shell
builtins (no per-check process spawns) and restores:
- GPU governor/min/max, thermal `tmu=0`
- CPU governor/min/max and interactive tunables
- thermal zone modes, cpuhotplug/hotplug thresholds, `cpufreq_max_limit`
- HMP thresholds, MIF minimum, `swappiness=160`

Log: `/data/local/tmp/perftune.log` (truncated each boot).

## SELinux policy checks

Verified via `magiskpolicy --print-rules`:
- init can write `sysfs_mmc_host`, `proc_sched`, `proc_swappiness`, `sysfs_devices_system_cpu`.
- init has `allow init magisk process { transition ... setexec ... dyntransition ... }`.
- init cannot write `sysfs_thermal`/generic `sysfs`/generic `proc` files, hence the helper.

## Revert

```sh
su -c 'mount -o rw,remount / && rm /system/etc/init/perftune.rc /system/etc/perftune.sh && sync && mount -o ro,remount /'
```
Reboot afterwards. Stop guard now with `setprop ctl.stop perftune-sh`.
