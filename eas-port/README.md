# EAS + WALT port images

## Stage 5 — input boost, devfreq boost, schedtune assist, schedutil tuning (bootlogo fix)

- `boot.img` — raw 36 MiB boot image, Magisk ramdisk preserved
- sha256: `19544975ac5f1a95175c2ccc9013f19d5218adf520670457f2271099a2659198`
- kernel: `72d5ddf42d5377b4024dd540e22949ce5616050e7165969db1cdb49af1f9bfe6`
- kernel branch `eas-walt`, commits `c6d6e380`, `4edcbbb5`, `0685f0aa`, `0fae014c`, `c8c8d05f`, build run `52181785236`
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
