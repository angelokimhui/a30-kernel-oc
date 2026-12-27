#!/system/bin/sh
# Root helper for /system/etc/init/perftune.rc
# Runs as u:r:magisk:s0 at boot_completed to apply sysfs/proc tunables that
# init is not allowed to write, plus Samsung thermal-mitigation disables.
# Then stays resident as a low-overhead guard that restores values if a
# Samsung/framework service resets them.

PATH=/system/bin:/vendor/bin:/system/xbin:/sbin
LOG=/data/local/tmp/perftune.log
exec > "$LOG" 2>&1

echo "=== perftune.sh start $(/system/bin/date 2>/dev/null) ==="

w() {
    if [ -e "$1" ]; then
        if ! echo "$2" > "$1" 2>/dev/null; then
            echo "FAIL $1 <- $2"
        fi
    else
        echo "MISSING $1"
    fi
}

# Stop Samsung thermal HAL first so it cannot re-apply limits.
setprop ctl.stop sec-thermal-1-0
sleep 1

# EAS/WALT scheduler and schedutil governor tunables
w /sys/devices/system/cpu/cpufreq/policy0/scaling_governor schedutil
w /sys/devices/system/cpu/cpufreq/policy6/scaling_governor schedutil
w /sys/devices/system/cpu/cpufreq/policy0/schedutil/up_rate_limit_us 500
w /sys/devices/system/cpu/cpufreq/policy6/schedutil/up_rate_limit_us 500
w /sys/devices/system/cpu/cpufreq/policy0/schedutil/down_rate_limit_us 15000
w /sys/devices/system/cpu/cpufreq/policy6/schedutil/down_rate_limit_us 15000
w /sys/devices/system/cpu/cpufreq/policy0/schedutil/iowait_boost_enable 1
w /sys/devices/system/cpu/cpufreq/policy6/schedutil/iowait_boost_enable 1
w /proc/sys/kernel/sched_use_walt_cpu_util 1
w /proc/sys/kernel/sched_use_walt_task_util 1

# EAS/schedtune defaults (also applied by kernel STUNE_ASSIST)
w /dev/stune/top-app/schedtune.boost 1
w /dev/stune/top-app/schedtune.prefer_idle 1
w /dev/stune/foreground/schedtune.prefer_idle 1

# CPU input boost (cpu-boost driver): LITTLE 1.35G / BIG 1.56G for 60 ms
w /sys/module/cpu_boost/parameters/input_boost_freq "0:1352000 6:1560000"
w /sys/module/cpu_boost/parameters/input_boost_ms 60
w /sys/module/cpu_boost/parameters/sched_boost_on_input 1

# GPU DVFS governor/tunables (governor first: selecting it resets locks)
w /sys/kernel/gpu/gpu_governor Interactive
w /sys/kernel/gpu/gpu_min_clock 450000
w /sys/kernel/gpu/gpu_max_clock 1100000
w /sys/devices/platform/11500000.mali/dvfs_period 50
w /sys/devices/platform/11500000.mali/highspeed_load 75
w /sys/devices/platform/11500000.mali/highspeed_clock 1100000
w /sys/devices/platform/11500000.mali/highspeed_delay 0

# eMMC scheduler / read-ahead
# IOPP-ra patch in this kernel requires the "temporary " prefix on
# queue/read_ahead_kb writes; a plain number is silently ignored.
w /sys/block/mmcblk0/queue/scheduler maple
w /sys/block/mmcblk0/queue/read_ahead_kb "temporary 1024"

# Memory interface minimum frequency
w /sys/class/devfreq/17000010.devfreq_mif/scaling_devfreq_min 1014000

# Scheduler and VM tunables blocked to init
w /proc/sys/kernel/sched_min_granularity_ns 500000
w /proc/sys/kernel/sched_migration_cost_ns 100000
w /proc/sys/vm/swappiness 160
w /proc/sys/vm/vfs_cache_pressure 60
w /proc/sys/vm/dirty_writeback_centisecs 300
w /proc/sys/vm/dirty_expire_centisecs 100
w /proc/sys/vm/max_map_count 131072
w /proc/sys/vm/page-cluster 0

# Disable Samsung thermal mitigations:
# - Exynos CPU hotplug driver (keeps all 8 cores online, ignores thermal PM QoS)
w /sys/power/cpuhotplug/enabled 0
# - BIG CPU thermal hotplug thresholds (extra guard)
w /sys/devices/platform/10070000.BIG/hotplug_out_temp 200
w /sys/devices/platform/10070000.BIG/hotplug_in_temp 190
# - Thermal zones: disabled short-circuits thermal_zone_device_update(),
#   so step_wise CPU/GPU cooling and the TMU hotplug callback never run.
w /sys/class/thermal/thermal_zone0/mode disabled
w /sys/class/thermal/thermal_zone1/mode disabled
w /sys/class/thermal/thermal_zone2/mode disabled
# - Clear any CPU frequency cap left by the thermal HAL/framework
w /sys/power/cpufreq_max_limit -1
# - GPU TMU throttling (also drops any TMU max-clock lock)
w /sys/devices/platform/11500000.mali/tmu 0

echo "-- readback --"
for f in \
    /sys/devices/system/cpu/cpufreq/policy0/scaling_governor \
    /sys/devices/system/cpu/cpufreq/policy6/scaling_governor \
    /sys/devices/system/cpu/cpufreq/policy0/schedutil/up_rate_limit_us \
    /sys/devices/system/cpu/cpufreq/policy6/schedutil/up_rate_limit_us \
    /proc/sys/kernel/sched_use_walt_cpu_util \
    /proc/sys/kernel/sched_use_walt_task_util \
    /dev/stune/top-app/schedtune.boost \
    /dev/stune/top-app/schedtune.prefer_idle \
    /dev/stune/foreground/schedtune.prefer_idle \
    /sys/module/cpu_boost/parameters/input_boost_freq \
    /sys/module/cpu_boost/parameters/input_boost_ms \
    /sys/module/cpu_boost/parameters/sched_boost_on_input \
    /sys/kernel/gpu/gpu_governor \
    /sys/kernel/gpu/gpu_min_clock \
    /sys/kernel/gpu/gpu_max_clock \
    /sys/devices/platform/11500000.mali/dvfs_period \
    /sys/devices/platform/11500000.mali/highspeed_load \
    /sys/devices/platform/11500000.mali/highspeed_clock \
    /sys/devices/platform/11500000.mali/highspeed_delay \
    /sys/devices/platform/11500000.mali/tmu \
    /sys/devices/platform/11500000.mali/dvfs_max_lock_status \
    /sys/class/devfreq/17000010.devfreq_mif/scaling_devfreq_min \
    /proc/sys/kernel/sched_min_granularity_ns \
    /proc/sys/kernel/sched_migration_cost_ns \
    /proc/sys/vm/swappiness \
    /proc/sys/vm/vfs_cache_pressure \
    /proc/sys/vm/dirty_writeback_centisecs \
    /proc/sys/vm/dirty_expire_centisecs \
    /proc/sys/vm/max_map_count \
    /proc/sys/vm/page-cluster \
    /sys/class/thermal/thermal_zone0/mode \
    /sys/class/thermal/thermal_zone1/mode \
    /sys/class/thermal/thermal_zone2/mode \
    /sys/power/cpuhotplug/enabled \
    /sys/devices/platform/10070000.BIG/hotplug_out_temp \
    /sys/devices/platform/10070000.BIG/hotplug_in_temp \
    /sys/power/cpufreq_max_limit; do
    echo "$f=$(cat "$f" 2>/dev/null)"
done
echo "sec-thermal-1-0=$(getprop init.svc.sec-thermal-1-0)"
echo "cpu_online=$(cat /sys/devices/system/cpu/online 2>/dev/null)"
echo "=== perftune.sh initial apply done $(/system/bin/date 2>/dev/null) ==="

# Guard helpers: builtins only (no per-check process spawns).
weq() { # path expected
    [ -e "$1" ] || return 0
    cur=
    read -r cur < "$1" 2>/dev/null
    if [ "$cur" != "$2" ]; then
        if echo "$2" > "$1" 2>/dev/null; then
            echo "guard restored $1: $cur -> $2"
        fi
    fi
}

wge() { # path minimum
    [ -e "$1" ] || return 0
    cur=
    read -r cur < "$1" 2>/dev/null
    case "$cur" in ''|*[!0-9]*) return 0 ;; esac
    if [ "$cur" -lt "$2" ]; then
        if echo "$2" > "$1" 2>/dev/null; then
            echo "guard raised $1: $cur -> $2"
        fi
    fi
}

wge_ra() { # path minimum; IOPP-ra read_ahead_kb requires "temporary " prefix
    [ -e "$1" ] || return 0
    cur=
    read -r cur < "$1" 2>/dev/null
    case "$cur" in ''|*[!0-9]*) return 0 ;; esac
    if [ "$cur" -lt "$2" ]; then
        if echo "temporary $2" > "$1" 2>/dev/null; then
            echo "guard raised $1: $cur -> $2"
        fi
    fi
}

weq_cat() { # path expected; for procfs nodes mksh read truncates
    [ -e "$1" ] || return 0
    cur=$(cat "$1" 2>/dev/null)
    if [ "$cur" != "$2" ]; then
        if echo "$2" > "$1" 2>/dev/null; then
            echo "guard restored $1: $cur -> $2"
        fi
    fi
}

echo "=== perftune.sh guard active $(/system/bin/date 2>/dev/null) ==="
while true; do
    # GPU: keep our governor, floor/ceiling, and TMU throttle off
    weq /sys/kernel/gpu/gpu_governor Interactive
    weq /sys/devices/platform/11500000.mali/tmu 0
    wge /sys/kernel/gpu/gpu_max_clock 1100000
    wge /sys/kernel/gpu/gpu_min_clock 450000
    wge /sys/devices/platform/11500000.mali/highspeed_clock 1100000
    weq /sys/devices/platform/11500000.mali/highspeed_load 75
    weq /sys/devices/platform/11500000.mali/highspeed_delay 0
    weq /sys/devices/platform/11500000.mali/dvfs_period 50

    # CPU: EAS/WALT + schedutil; do not allow frequency caps or lower floors
    weq /sys/devices/system/cpu/cpufreq/policy0/scaling_governor schedutil
    weq /sys/devices/system/cpu/cpufreq/policy6/scaling_governor schedutil
    wge /sys/devices/system/cpu/cpufreq/policy0/scaling_max_freq 1586000
    wge /sys/devices/system/cpu/cpufreq/policy6/scaling_max_freq 2184000
    wge /sys/devices/system/cpu/cpufreq/policy0/scaling_min_freq 757000
    wge /sys/devices/system/cpu/cpufreq/policy6/scaling_min_freq 1144000
    weq /sys/devices/system/cpu/cpufreq/policy0/schedutil/up_rate_limit_us 500
    weq /sys/devices/system/cpu/cpufreq/policy6/schedutil/up_rate_limit_us 500
    weq /sys/devices/system/cpu/cpufreq/policy0/schedutil/down_rate_limit_us 15000
    weq /sys/devices/system/cpu/cpufreq/policy6/schedutil/down_rate_limit_us 15000
    weq /sys/devices/system/cpu/cpufreq/policy0/schedutil/iowait_boost_enable 1
    weq /sys/devices/system/cpu/cpufreq/policy6/schedutil/iowait_boost_enable 1
    weq_cat /proc/sys/kernel/sched_use_walt_cpu_util 1
    weq_cat /proc/sys/kernel/sched_use_walt_task_util 1

    # EAS schedtune + CPU input boost guard
    weq /dev/stune/top-app/schedtune.boost 1
    weq /dev/stune/top-app/schedtune.prefer_idle 1
    weq /dev/stune/foreground/schedtune.prefer_idle 1
    weq /sys/module/cpu_boost/parameters/input_boost_ms 60
    weq /sys/module/cpu_boost/parameters/sched_boost_on_input 1
    if [ -r /sys/module/cpu_boost/parameters/input_boost_freq ]; then
        read -r cur < /sys/module/cpu_boost/parameters/input_boost_freq
        case "$cur" in
            *"0:1352000"*"6:1560000"*) ;;
            *) if echo "0:1352000 6:1560000" > /sys/module/cpu_boost/parameters/input_boost_freq 2>/dev/null; then
                   echo "guard restored input_boost_freq: $cur -> 0:1352000 6:1560000"
               fi ;;
        esac
    fi

    # Thermal-mitigation guard
    weq /sys/class/thermal/thermal_zone0/mode disabled
    weq /sys/class/thermal/thermal_zone1/mode disabled
    weq /sys/class/thermal/thermal_zone2/mode disabled
    weq /sys/power/cpuhotplug/enabled 0
    weq /sys/devices/platform/10070000.BIG/hotplug_out_temp 200
    weq /sys/devices/platform/10070000.BIG/hotplug_in_temp 190
    weq /sys/power/cpufreq_max_limit -1

    # eMMC scheduler and read-ahead
    if [ -r /sys/block/mmcblk0/queue/scheduler ]; then
        read -r sched_cur < /sys/block/mmcblk0/queue/scheduler
        case "$sched_cur" in
            *"[maple]"*) ;;
            *) if echo maple > /sys/block/mmcblk0/queue/scheduler 2>/dev/null; then
                   echo "guard restored scheduler: $sched_cur -> maple"
               fi ;;
        esac
    fi
    wge_ra /sys/block/mmcblk0/queue/read_ahead_kb 1024

    # MIF / swappiness floors and choices
    wge /sys/class/devfreq/17000010.devfreq_mif/scaling_devfreq_min 1014000
    weq_cat /proc/sys/kernel/sched_latency_ns 5000000
    weq_cat /proc/sys/kernel/sched_wakeup_granularity_ns 2000000
    weq_cat /proc/sys/kernel/sched_child_runs_first 1
    weq_cat /proc/sys/kernel/sched_tunable_scaling 0
    weq_cat /proc/sys/kernel/sched_min_granularity_ns 500000
    weq_cat /proc/sys/kernel/sched_migration_cost_ns 100000
    weq_cat /proc/sys/vm/swappiness 160

    sleep 5
done
