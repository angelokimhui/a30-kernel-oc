# EAS + WALT port images

## Stage 1 — WALT + schedutil (EAS off)

- `boot.img` — raw 36 MiB boot image, Magisk ramdisk preserved
- sha256: `d3153a62eb0f3e8614ee6d746c730095da7f3db113ba06e7dd51fc7b7e36f7f8`
- kernel: `08d6d0e2c1d18ecb132435cd1e54bef3c41b6b51848ecae1df0bdfe049614228`
- kernel branch `eas-walt`, build run `52145493209`

Flash:
```sh
su -c 'dd if=eas-port/boot.img of=/dev/block/by-name/boot bs=1M conv=fsync'
```
Restore known-good: `final-oc/boot.img`.
Details: `docs/eas-walt.md`.
