# Fixed OC boot image (Magisk root fix)

Kernel source: `angelokimhui/android_kernel_samsung_exynos7904` branch `a30-oc`, commit `d0afd0d`.

Included:
- big CPU DT max override support (2184000 MHz)
- GPU DT max-clock-limit override support (1100000 MHz)
- `init/initramfs.c`: ignore `skip_initramfs` so the Magisk ramdisk is always unpacked and root works

Image:
- compressed: `patched/boot_oc_fix.img.gz`
- raw sha256: `3e07c1edff4e1c907ea15b92b46854e8d65a2ff0489199c033e244e52d8abebc`
- gz sha256: `5741e77510bf44a673249423fb48b556d28671c570e1e2ac00667b21011f5e2f`
- Odin AP tar sha256: `cbaffafc4d689b91e10bc702bd06d85af663c76799d2bd27e554d6dd5feabd33` (release asset `boot_oc_fix_odin.tar`)

Flashing:
- Odin: flash `boot_oc_fix_odin.tar` in AP slot (device already has patched vbmeta flags=3 + patched DTBO).
- Or TWRP/root: `gunzip -c patched/boot_oc_fix.img.gz > /tmp/boot_oc_fix.img` then dd to `/dev/block/by-name/boot`.
- Restore stock Magisk boot: `backup/stock_boot.img.gz` or `/data/local/tmp/boot_magisk_stock.img`.
