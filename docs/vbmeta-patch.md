# Patched vbmeta (disable AVB verification + dm-verity)

## Why this is needed

The stock `vbmeta` image carries:

- a `SHA256_RSA4096` signature,
- a `HashDescriptor` for `boot` (and for `bootloader` / `cm`),
- `HashtreeDescriptor`s for `system` / `vendor` (dm-verity),
- **`ChainPartitionDescriptor`s for `recovery`, `dtb`, `dtbo`, `product`** (all chained to Samsung's key `49f46983...`),
- kernel cmdline descriptors for dm-verity.

The stock `dtbo` partition has its own AVB metadata (`AVB0` at offset 307200 and an `AVBf` footer at the end of the 8 MB partition), so it passes the chain check. The patched DTBO (`stock_dtbo_oc_1100_2184.img`) is rebuilt from the FDT data only and has **no AVB footer**, so `vbmeta` chain verification rejects it and the bootloader stops with an error instead of booting.

A custom AVB signature for `dtbo` cannot be produced without Samsung's private key, so the fix is the standard Magisk/Samsung route: set the vbmeta flags so the bootloader skips verification and dm-verity.

## How the patched vbmeta was made

Same method Magisk itself uses for Samsung AP tars (see Magisk `TarProcessor.kt`):

- Source: `backup/stock_vbmeta.img.gz` (512 KB raw backup, sha256 `e7f6097edbfd237555b53f4fae07a95691ac94b65cdee77e5d87d3f7d9479ff1`).
- Change only the 4-byte `flags` field at offset `120` in the AVB header:
  - stock: `0x00000000`
  - patched: `0x00000003` = `AVB_VBMETA_IMAGE_FLAGS_HASHTREE_DISABLED | AVB_VBMETA_IMAGE_FLAGS_VERIFICATION_DISABLED`
- Every other byte is identical (all descriptors, kernel cmdline, rollback index, Samsung signer metadata, 512 KB partition size/padding are preserved).
- `avbtool info_image` on the patched image reports `Flags: 3`.
- The RSA signature/hash is now stale by design; the unlocked bootloader honours flags=3 and skips verification. This is exactly what Magisk writes back into Samsung `vbmeta.img` when patching an AP tar.

Patched image:
- Raw: `patched/stock_vbmeta_disabled.img` (local only, 524288 bytes)
- Compressed in repo: `patched/stock_vbmeta_disabled.img.gz`
  - raw sha256: `2f22948d92edba96aa43b80dc8077ccfa2bcf7c4c926bb94ac8788ea2b11a394`
  - gz sha256: `bc796452d95ca89a9a0bafbd1534e58f5a8dd1af8066770be2e58df29b0bd8fb`

Side effects of flags=3 (expected/desired here): AVB verification and dm-verity are disabled on boot, so custom `dtbo`/`dtb`/`boot` images and the `/system` tuning files are accepted. Reflashing the stock vbmeta restores stock verified boot (flags=0).

## Recovery and flashing order

1. Recover boot by restoring the stock DTBO (stock vbmeta is still stock):
   - Download mode via Odin, or Heimdall (partition `DTBO`), or if the device boots:
     ```sh
     su -c 'gunzip -c backup/stock_dtbo.img.gz | dd of=/dev/block/by-name/dtbo bs=1M conv=fsync'
     ```
2. Prepare raw images locally:
   ```sh
   gunzip -c patched/stock_vbmeta_disabled.img.gz > /data/local/tmp/vbmeta_disabled.img
   gunzip -c patched/stock_dtbo_oc_1100_2184.img.gz > /data/local/tmp/dtbo_oc.img
   sha256sum /data/local/tmp/vbmeta_disabled.img   # 2f22948d...
   sha256sum /data/local/tmp/dtbo_oc.img           # 36e29caf...
   ```
3. Flash **both** patched vbmeta and patched DTBO before rebooting (either from rooted stock with `dd`, or together in a Download mode session):
   ```sh
   su -c 'dd if=/data/local/tmp/vbmeta_disabled.img of=/dev/block/by-name/vbmeta bs=1M conv=fsync'
   su -c 'dd if=/data/local/tmp/dtbo_oc.img of=/dev/block/by-name/dtbo bs=1M conv=fsync'
   ```
   Heimdall equivalent (Download mode): `heimdall flash --VBMETA vbmeta_disabled.img --DTBO dtbo_oc.img`
   For Odin, put the raw images into an AP tar as `vbmeta.img` / `dtbo.img` (or use the full stock AP tar with the patched vbmeta/dtbo substituted).
4. Reboot. The orange/unlocked warning is expected; the device should boot past the error and then the Stage A OC checks apply.

## Restore stock vbmeta

```sh
su -c 'gunzip -c backup/stock_vbmeta.img.gz | dd of=/dev/block/by-name/vbmeta bs=1M conv=fsync'
```

Reflash stock `dtbo` as well if reverting to stock verified boot, since flags=0 with the unsigned patched DTBO will fail the chain check again.

## Notes

- `boot`/`bootloader`/`cm` hash descriptors and `system`/`vendor` hashtree descriptors remain present in the image for reference, but with flags=3 the bootloader does not enforce them. The kernel cmdline descriptor selected when dm-verity is disabled (`root=PARTUUID=$(ANDROID_SYSTEM_PARTUUID)`) is also preserved.
- Keep both stock and patched images off-device (Odin/Download mode recovery).
