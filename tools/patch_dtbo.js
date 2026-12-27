#!/usr/bin/env bun
// Patch the stock Galaxy A30 DTBO table (all 3 entries) for DTBO-only OC.
// Usage: bun patch_dtbo.js <stock_dtbo.img> <out.img> [bigMax=2184000] [gpuMax=1100000] [gpuHighspeedLoad=75]
const fs = require('fs');

const [inPath, outPath, bigMaxArg, gpuMaxArg, gpuLoadArg] = process.argv.slice(2);
if (!inPath || !outPath) {
  console.error('usage: bun patch_dtbo.js <stock_dtbo.img> <out.img> [bigMax] [gpuMax] [gpuLoad]');
  process.exit(1);
}
const BIG_MAX = Number(bigMaxArg || 2184000);
const GPU_MAX = Number(gpuMaxArg || 1100000);
const GPU_LOAD = Number(gpuLoadArg || 75);

const input = fs.readFileSync(inPath);
const u32be = b => b.readUInt32BE(0);
function p32(v) { const b = Buffer.alloc(4); b.writeUInt32BE(v >>> 0); return b; }
function arr32(a) { const b = Buffer.alloc(a.length * 4); for (let i=0;i<a.length;i++) b.writeUInt32BE(a[i] >>> 0, i*4); return b; }

// DTBO table header
const hdr = {
  magic: input.readUInt32BE(0),
  total_size: input.readUInt32BE(4),
  header_size: input.readUInt32BE(8),
  entry_size: input.readUInt32BE(12),
  entry_count: input.readUInt32BE(16),
  entries_offset: input.readUInt32BE(20),
  page_size: input.readUInt32BE(24),
  version: input.readUInt32BE(28),
};
if (hdr.magic !== 0xd7b7ab1e) throw new Error('not a DTBO table: bad magic');

class Builder {
  constructor() { this.parts = []; this.length = 0; }
  bytes(b) { this.parts.push(b); this.length += b.length; }
  u32(v) { this.bytes(p32(v)); }
  pad4() { const p = (4 - (this.length & 3)) & 3; if (p) this.bytes(Buffer.alloc(p)); }
  concat() { return Buffer.concat(this.parts, this.length); }
}

function parseFdt(fdt) {
  const be = o => fdt.readUInt32BE(o);
  if (be(0) !== 0xd00dfeed) throw new Error('bad FDT magic');
  const h = {
    totalsize: be(4), off_struct: be(8), off_strings: be(12), off_rsvmap: be(16),
    version: be(20), last_comp_version: be(24), boot_cpuid: be(28),
    size_strings: be(32), size_struct: be(36),
  };
  const strings = fdt.subarray(h.off_strings, h.off_strings + h.size_strings);
  const getStr = off => {
    let e = off;
    while (e < strings.length && strings[e] !== 0) e++;
    return strings.subarray(off, e).toString('latin1');
  };
  const placeholder = { name: '', props: [], children: [] };
  const stack = [placeholder];
  let p = h.off_struct, end = h.off_struct + h.size_struct;
  while (p < end) {
    const tok = be(p); p += 4;
    if (tok === 1) { // BEGIN_NODE
      let e = p; while (e < end && fdt[e] !== 0) e++;
      const name = fdt.subarray(p, e).toString('latin1');
      p = (e + 4) & ~3;
      const node = { name, props: [], children: [] };
      stack[stack.length - 1].children.push(node);
      stack.push(node);
    } else if (tok === 2) { // END_NODE
      if (stack.length <= 1) throw new Error('unbalanced END_NODE');
      stack.pop();
    } else if (tok === 3) { // PROP
      const len = be(p), nameoff = be(p + 4); p += 8;
      const data = Buffer.from(fdt.subarray(p, p + len));
      p = (p + len + 3) & ~3;
      stack[stack.length - 1].props.push({ name: getStr(nameoff), nameoff, data });
    } else if (tok === 4) { // NOP
    } else if (tok === 9) { // END
      break;
    } else {
      throw new Error('unknown FDT token ' + tok + ' at ' + (p - 4));
    }
  }
  if (stack.length !== 1 || placeholder.children.length !== 1) throw new Error('bad FDT tree');
  const rsvmap = Buffer.from(fdt.subarray(h.off_rsvmap, h.off_struct));
  return { header: h, strings, rsvmap, root: placeholder.children[0] };
}

function serializeFdt(parsed) {
  const b = new Builder();
  const writeNode = node => {
    b.u32(1);
    b.bytes(Buffer.from(node.name + '\0', 'latin1'));
    b.pad4();
    for (const pr of node.props) {
      b.u32(3);
      b.u32(pr.data.length);
      b.u32(pr.nameoff);
      b.bytes(pr.data);
      b.pad4();
    }
    for (const child of node.children) writeNode(child);
    b.u32(2);
  };
  writeNode(parsed.root);
  b.u32(9);
  const struct = b.concat();
  const offStruct = 40 + parsed.rsvmap.length;
  const offStrings = offStruct + struct.length;
  const total = offStrings + parsed.strings.length;
  const out = Buffer.alloc(total);
  out.writeUInt32BE(0xd00dfeed, 0);
  out.writeUInt32BE(total, 4);
  out.writeUInt32BE(offStruct, 8);
  out.writeUInt32BE(offStrings, 12);
  out.writeUInt32BE(40, 16);
  out.writeUInt32BE(parsed.header.version, 20);
  out.writeUInt32BE(parsed.header.last_comp_version, 24);
  out.writeUInt32BE(parsed.header.boot_cpuid, 28);
  out.writeUInt32BE(parsed.strings.length, 32);
  out.writeUInt32BE(struct.length, 36);
  parsed.rsvmap.copy(out, 40);
  struct.copy(out, offStruct);
  parsed.strings.copy(out, offStrings);
  return out;
}

function findNode(root, path) {
  const parts = path.split('/').filter(Boolean);
  let n = root;
  for (const part of parts) {
    const c = n.children.find(x => x.name === part);
    if (!c) throw new Error('node not found: ' + path + ' (missing ' + part + ')');
    n = c;
  }
  return n;
}
function getProp(node, name) {
  const p = node.props.find(x => x.name === name);
  if (!p) throw new Error('property not found: ' + name);
  return p;
}
function setProp(node, name, data) {
  getProp(node, name).data = Buffer.from(data);
}

function cloneTree(n) {
  return { name: n.name, props: n.props.map(p => ({ name: p.name, nameoff: p.nameoff, data: Buffer.from(p.data) })), children: n.children.map(cloneTree) };
}
function verifyUnchanged(orig, patched, path, allowed) {
  if (orig.name !== patched.name) throw new Error('node name changed at ' + path);
  if (orig.children.length !== patched.children.length) throw new Error('child count changed at ' + path);
  if (orig.props.length !== patched.props.length) throw new Error('prop count changed at ' + path);
  for (let i = 0; i < orig.props.length; i++) {
    const a = orig.props[i], b = patched.props[i];
    if (a.name !== b.name || a.nameoff !== b.nameoff) throw new Error('prop name changed at ' + path + '/' + a.name);
    const key = path + ':' + a.name;
    if (!allowed.has(key) && !a.data.equals(b.data)) throw new Error('unexpected prop data change at ' + key);
  }
  for (let i = 0; i < orig.children.length; i++) {
    const childPath = path + '/' + orig.children[i].name;
    verifyUnchanged(orig.children[i], patched.children[i], childPath, allowed);
  }
}

// Overlay table values (full big-CPU tables) and GPU OC values
const MIF_PERF = [
  2184000, 1794000, 2080000, 1794000, 1976000, 1539000, 1872000, 1539000,
  1768000, 1794000, 1664000, 1539000, 1560000, 1539000, 1352000, 1352000,
  1144000, 1014000, 936000, 546000, 728000, 420000,
];
const UFC_MIN = [
  2184000, 1586000, 2080000, 839000, 1976000, 839000, 1872000, 839000,
  1768000, 839000, 1664000, 839000, 1560000, 839000, 1352000, 839000,
  1144000, 839000, 936000, 839000, 728000, 839000,
];
const UFC_MAX = [
  2184000, 1586000, 2080000, 1586000, 1976000, 1586000, 1872000, 1586000,
  1768000, 1586000, 1664000, 1586000, 1560000, 1586000, 1352000, 1586000,
  1144000, 1352000, 936000, 1248000, 728000, 1248000,
];

const changes = [
  { path: '/fragment@16/__overlay__', prop: 'interactive_info', data: arr32([GPU_MAX, GPU_LOAD, 0]) },
  { path: '/fragment@16/__overlay__', prop: 'gpu_max_clock', data: p32(GPU_MAX) },
  { path: '/fragment@16/__overlay__', prop: 'gpu_max_clock_limit', data: p32(GPU_MAX) },
  { path: '/fragment@16/__overlay__', prop: 'gpu_temp_throttling', data: arr32(Array(6).fill(GPU_MAX)) },
  { path: '/fragment@model/__overlay__/cpufreq/domain@1', prop: 'max-freq', data: p32(BIG_MAX) },
  { path: '/fragment@model/__overlay__/cpufreq/domain@1/dm-constraints/mif-perf', prop: 'table', data: arr32(MIF_PERF) },
  { path: '/fragment@model/__overlay__/cpufreq-ufc/domain@1/min-limit', prop: 'table', data: arr32(UFC_MIN) },
  { path: '/fragment@model/__overlay__/cpufreq-ufc/domain@1/max-limit', prop: 'table', data: arr32(UFC_MAX) },
];
const allowed = new Set(changes.map(c => c.path + ':' + c.prop));

const entries = [];
for (let i = 0; i < hdr.entry_count; i++) {
  const eo = hdr.entries_offset + i * hdr.entry_size;
  const dt_size = input.readUInt32BE(eo);
  const dt_offset = input.readUInt32BE(eo + 4);
  const entryRaw = Buffer.from(input.subarray(eo, eo + hdr.entry_size)); // preserve id/rev/custom
  const fdtBuf = input.subarray(dt_offset, dt_offset + dt_size);
  const parsed = parseFdt(fdtBuf);
  const origTree = cloneTree(parsed.root);
  for (const c of changes) {
    const node = findNode(parsed.root, c.path);
    setProp(node, c.prop, c.data);
  }
  verifyUnchanged(origTree, parsed.root, '', allowed);
  const newFdt = serializeFdt(parsed);
  // re-parse check
  const reparsed = parseFdt(newFdt);
  for (const c of changes) {
    const node = findNode(reparsed.root, c.path);
    const pr = getProp(node, c.prop);
    if (!pr.data.equals(c.data)) throw new Error('roundtrip mismatch: ' + c.path + ':' + c.prop);
  }
  verifyUnchanged(origTree, reparsed.root, '', allowed);
  entries.push({ entryRaw, fdt: newFdt, oldSize: dt_size });
}

// Rebuild DTBO table (entries contiguous, same entry/header fields)
let off = hdr.entries_offset + hdr.entry_count * hdr.entry_size;
const out = Buffer.alloc(input.length); // keep 8 MB partition size, zero-padded
input.copy(out, 0, 0, hdr.header_size);
const newEntries = [];
for (const e of entries) {
  const entryRaw = Buffer.from(e.entryRaw);
  entryRaw.writeUInt32BE(e.fdt.length, 0);
  entryRaw.writeUInt32BE(off, 4);
  newEntries.push(entryRaw);
  e.fdtOffset = off;
  off += e.fdt.length;
  if (off > input.length) throw new Error('patched DTBO exceeds partition size');
}
out.writeUInt32BE(off, 4); // total_size
for (let i = 0; i < newEntries.length; i++) {
  newEntries[i].copy(out, hdr.entries_offset + i * hdr.entry_size);
  entries[i].fdt.copy(out, entries[i].fdtOffset);
}
// Validate whole output table once more
for (let i = 0; i < hdr.entry_count; i++) {
  const eo = hdr.entries_offset + i * hdr.entry_size;
  const sz = out.readUInt32BE(eo), of = out.readUInt32BE(eo + 4);
  parseFdt(out.subarray(of, of + sz));
}
fs.writeFileSync(outPath, out);
console.log(JSON.stringify({
  input: inPath,
  output: outPath,
  bigMax: BIG_MAX,
  gpuMax: GPU_MAX,
  gpuHighspeedLoad: GPU_LOAD,
  oldTotalSize: hdr.total_size,
  newTotalSize: off,
  entries: entries.map((e, i) => ({ index: i, oldSize: e.oldSize, newSize: e.fdt.length, offset: e.fdtOffset })),
}, null, 2));
