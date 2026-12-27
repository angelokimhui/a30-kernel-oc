# EAS + WALT port images

## Stage 4 — final EAS boot + scheduler exit fix

- `boot.img` — raw 36 MiB boot image, Magisk ramdisk preserved
- sha256: `0d8ede5d4cd6d5b05c77cc9b78e522e76196672954023c6342848a9d82f62f91`
- kernel: `4c123dd01ae21a91129deadcd4ffa75964b9c4766127466dc1c7b180125df592`
- kernel branch `eas-walt`, commit `3c04665a`, build run `52176900336`
- gz copy: `patched/boot_eas_walt_stage4.img.gz`
- Requires updated `/system/etc/init/perftune.rc` + `/system/etc/perftune.sh`
  (IOPP-ra `read_ahead_kb` "temporary" fix, schedutil governor, no
  interactive settings).

Previous stages remain at `patched/boot_eas_walt_stage1.img.gz`,
`patched/boot_eas_walt_stage2.img.gz` and
`patched/boot_eas_walt_stage3.img.gz`. Known-good non-EAS fallback is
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
