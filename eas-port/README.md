# EAS + WALT port images

## Stage 2 — EAS enabled (WALT + EAS, ArcticNebula-EAS)

- `boot.img` — raw 36 MiB boot image, Magisk ramdisk preserved
- sha256: `3906cabab8aa95c1e08de739885f1a01e680d0b0354713a9a0f2a9e931c50078`
- kernel: `c9bbe5d9ce65f11f4f58b2789fed5e439f840028e7e8545db5af7e25843db3bb`
- kernel branch `eas-walt`, build run `52172352985`
- gz copy: `patched/boot_eas_walt_stage2.img.gz`

Stage 1 (WALT only) remains at `patched/boot_eas_walt_stage1.img.gz`
(raw sha256 `d3153a62eb0f3e8614ee6d746c730095da7f3db113ba06e7dd51fc7b7e36f7f8`).

Flash:
```sh
su -c 'dd if=eas-port/boot.img of=/dev/block/by-name/boot bs=1M conv=fsync'
```
Restore known-good: `final-oc/boot.img`.
Details: `docs/eas-walt.md`.
