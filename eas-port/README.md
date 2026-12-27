# EAS + WALT port images

## Stage 3 — HMP/perf boost redirect + schedutil perftune

- `boot.img` — raw 36 MiB boot image, Magisk ramdisk preserved
- sha256: `dd752e835febe3bc52b195c0f42e6af817a2bcfb41fbf0f0a7afc1ff19394913`
- kernel: `4f044f6a22fd333a88fbb6f326b141c59caf056ef9996d561a09b45651007705`
- kernel branch `eas-walt`, build run `52173913073`
- gz copy: `patched/boot_eas_walt_stage3.img.gz`
- Requires updated `/system/etc/init/perftune.rc` + `/system/etc/perftune.sh`
  from repo `331a9e1` (schedutil governor, no interactive settings).

Previous stages remain at `patched/boot_eas_walt_stage1.img.gz` and
`patched/boot_eas_walt_stage2.img.gz`.

Flash:
```sh
su -c 'dd if=eas-port/boot.img of=/dev/block/by-name/boot bs=1M conv=fsync'
```
Restore known-good: `final-oc/boot.img`.
Details: `docs/eas-walt.md`.
