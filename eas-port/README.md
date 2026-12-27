# EAS + WALT port images

## Stage 5 — input boost, devfreq boost, schedtune assist, schedutil tuning (bootlogo fix)

- `boot.img` — raw 36 MiB boot image, Magisk ramdisk preserved
- sha256: `c27f1f4d661b182fb71d0a21493655ad8b4ffa6f37180d5f3837e71647a8afa4`
- kernel: `7c4ccd57f6331615d6e29e553bbaacf7aaf964d0b06224f6b46044b405d4c869`
- kernel branch `eas-walt`, commits `c6d6e380`, `4edcbbb5`, `0685f0aa`, boot fix `0fae014c`, build run `52180567693`
- gz copy: `patched/boot_eas_walt_stage5.img.gz`
- Requires updated `/system/etc/init/perftune.rc` + `/system/etc/perftune.sh`
  (CPU input boost params, EAS schedtune defaults, WALT enabled,
  `down_rate_limit_us=15000`).

Previous stages remain at `patched/boot_eas_walt_stage1.img.gz` through
`stage4.img.gz`. Known-good non-EAS fallback is
`patched/boot_final_oc_fallback.img.gz`.

Flash:
```sh
su -c 'dd if=eas-port/boot.img of=/dev/block/by-name/boot bs=1M conv=fsync'
```
Restore fallback:
```sh
su -c 'gunzip -c patched/boot_final_oc_fallback.img.gz | dd of=/dev/block/by-name/boot bs=1M conv=fsync'
```
Details: `docs/eas-walt.md`.
