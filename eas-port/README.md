# EAS + WALT port images

## Stage 5 — input boost, devfreq boost, schedtune assist, schedutil tuning

- `boot.img` — raw 36 MiB boot image, Magisk ramdisk preserved
- sha256: `699e9ac0ce4004e15b5c54cb58abaab480774123925626d7d85d90a2bbe8c8be`
- kernel: `8bb86c861b2852a8d75135177650c28a0a0633cb425e2e35f836b853a839b9f4`
- kernel branch `eas-walt`, commits `c6d6e380`, `4edcbbb5`, `0685f0aa`, build run `52179548435`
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
