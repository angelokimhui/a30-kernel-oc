#!/usr/bin/env bun
// Patch the stock Galaxy A30 DTBO table (all 3 entries) for DTBO-only OC.
// Usage: bun patch_dtbo.js <stock_dtbo.img> <out.img> [bigMax=2184000] [gpuMax=1100000] [gpuLoad=75] [littleMax=1898000]
const fs = require('fs');

const [inPath, outPath, bigMaxArg, gpuMaxArg, gpuLoadArg, littleMaxArg] = process.argv.slice(2);
if (!inPath || !outPath) {
  console.error('usage: bun patch_dtbo.js <stock_dtbo.img> <out.img> [bigMax] [gpuMax] [gpuLoad] [littleMax]');
  process.exit(1);
}
const BIG_MAX = Number(bigMaxArg || 2184000);
const GPU_MAX = Number(gpuMaxArg || 1100000);
const GPU_LOAD = Number(gpuLoadArg || 75);
const LITTLE_MAX = Number(littleMaxArg || 1898000);

const input = fs.readFileSync(inPath);
function p32(v) { const b = Buffer.alloc(4); b.writeUInt32BE(v >>> 0); return b; }
function arr32(a) { const b = Buffer.alloc(a.length * 4); for (let i=0;i<a.length;i++) b.writeUInt32BE(a[i] >>> 0, i*4); return b; }
const hdr = {
  magic: input.readUInt32BE(0), total_size: input.readUInt32BE(4), header_size: input.readUInt32BE(8),
  entry_size: input.readUInt32BE(12), entry_count: input.readUInt32BE(16), entries_offset: input.readUInt32BE(20),
  page_size: input.readUInt32BE(24), version: input.readUInt32BE(28),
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
  const h = { totalsize: be(4), off_struct: be(8), off_strings: be(12), off_rsvmap: be(16), version: be(20), last_comp_version: be(24), boot_cpuid: be(28), size_strings: be(32), size_struct: be(36) };
  const strings = fdt.subarray(h.off_strings, h.off_strings + h.size_strings);
  const getStr = off => { let e = off; while (e < strings.length && strings[e] !== 0) e++; return strings.subarray(off, e).toString('latin1'); };
  const placeholder = { name: '', props: [], children: [] };
  const stack = [placeholder];
  let p = h.off_struct, end = h.off_struct + h.size_struct;
  while (p < end) {
    const tok = be(p); p += 4;
    if (tok === 1) {
      let e = p; while (e < end && fdt[e] !== 0) e++;
      const name = fdt.subarray(p, e).toString('latin1');
      p = (e + 4) & ~3;
      const node = { name, props: [], children: [] };
      stack[stack.length - 1].children.push(node);
      stack.push(node);
    } else if (tok === 2) {
      if (stack.length <= 1) throw new Error('unbalanced END_NODE');
      stack.pop();
    } else if (tok === 3) {
      const len = be(p), nameoff = be(p + 4); p += 8;
      const data = Buffer.from(fdt.subarray(p, p + len));
      p = (p + len + 3) & ~3;
      stack[stack.length - 1].props.push({ name: getStr(nameoff), nameoff, data });
    } else if (tok === 4) {
    } else if (tok === 9) {
      break;
    } else throw new Error('unknown FDT token ' + tok + ' at ' + (p - 4));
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
      b.u32(3); b.u32(pr.data.length); b.u32(pr.nameoff); b.bytes(pr.data); b.pad4();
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

function findNode(root, path, create = false) {
  const parts = path.split('/').filter(Boolean);
  let n = root;
  for (const part of parts) {
    let c = n.children.find(x => x.name === part);
    if (!c) {
      if (!create) throw new Error('node not found: ' + path + ' (missing ' + part + ')');
      c = { name: part, props: [], children: [] };
      n.children.push(c);
    }
    n = c;
  }
  return n;
}
function getProp(node, name) {
  const p = node.props.find(x => x.name === name);
  if (!p) throw new Error('property not found: ' + name);
  return p;
}
function findPropInTree(root, path, name) {
  const node = findNode(root, path, false);
  return getProp(node, name);
}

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
const LITTLE_MIF_PERF = [
  LITTLE_MAX, 1014000, 1794000, 1014000, 1690000, 1014000, 1586000, 1014000,
  1482000, 1014000, 1352000, 1014000, 1248000, 1014000, 1144000, 845000,
  1014000, 845000, 902000, 676000, 839000, 676000, 757000, 546000,
  676000, 546000, 546000, 420000, 449000, 420000, 343000, 420000, 208000, 420000,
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
  { path: '/fragment@model/__overlay__/cpufreq/domain@0', prop: 'max-freq', data: p32(LITTLE_MAX), create: true },
  { path: '/fragment@model/__overlay__/cpufreq/domain@0/dm-constraints/mif-perf', prop: 'table', data: arr32(LITTLE_MIF_PERF), create: true },
];
const changeMap = new Map(changes.map(c => [c.path + ':' + c.prop, c.data]));

function cloneTree(n) {
  return { name: n.name, props: n.props.map(p => ({ name: p.name, nameoff: p.nameoff, data: Buffer.from(p.data) })), children: n.children.map(cloneTree) };
}
function verifyTree(orig, patched, path) {
  if (orig.name !== patched.name) throw new Error('node name changed at ' + path);
  const origProps = new Map(orig.props.map(p => [p.name, p]));
  const patchedProps = new Map(patched.props.map(p => [p.name, p]));
  for (const [name, a] of origProps) {
    const b = patchedProps.get(name);
    if (!b) throw new Error('property removed at ' + path + '/' + name);
    const key = path + ':' + name;
    if (!changeMap.has(key)) {
      if (a.nameoff !== b.nameoff || !a.data.equals(b.data)) throw new Error('unexpected prop change at ' + key);
    }
  }
  for (const [name, b] of patchedProps) {
    if (!origProps.has(name)) {
      const key = path + ':' + name;
      if (!changeMap.has(key)) throw new Error('unexpected added prop at ' + key);
      if (!b.data.equals(changeMap.get(key))) throw new Error('wrong added prop data at ' + key);
    }
  }
  const origChildren = new Map(orig.children.map(c => [c.name, c]));
  const patchedChildren = new Map(patched.children.map(c => [c.name, c]));
  for (const [name, a] of origChildren) {
    const b = patchedChildren.get(name);
    if (!b) throw new Error('node removed at ' + path + '/' + name);
    verifyTree(a, b, path + '/' + name);
  }
  for (const [name] of patchedChildren) {
    if (!origChildren.has(name)) {
      const child = patchedChildren.get(name);
      const childPath = path + '/' + name;
      const expectedPrefix = '/fragment@model/__overlay__/cpufreq/domain@0';
      if (!(childPath === expectedPrefix || childPath.startsWith(expectedPrefix + '/')))
        throw new Error('unexpected added node at ' + childPath);
      for (const pr of child.props) {
        const key = childPath + ':' + pr.name;
        if (!changeMap.has(key)) throw new Error('unexpected added prop at ' + key);
        if (!pr.data.equals(changeMap.get(key))) throw new Error('wrong added prop data at ' + key);
      }
      for (const cc of child.children) verifyNewNode(cc, childPath);
    }
  }
}
function verifyNewNode(node, parentPath) {
  const p = parentPath + '/' + node.name;
  for (const pr of node.props) {
    const key = p + ':' + pr.name;
    if (!changeMap.has(key)) throw new Error('unexpected added prop at ' + key);
    if (!pr.data.equals(changeMap.get(key))) throw new Error('wrong added prop data at ' + key);
  }
  for (const c of node.children) verifyNewNode(c, p);
}

const entries = [];
for (let i = 0; i < hdr.entry_count; i++) {
  const eo = hdr.entries_offset + i * hdr.entry_size;
  const dt_size = input.readUInt32BE(eo), dt_offset = input.readUInt32BE(eo + 4);
  const entryRaw = Buffer.from(input.subarray(eo, eo + hdr.entry_size));
  const parsed = parseFdt(input.subarray(dt_offset, dt_offset + dt_size));
  const origTree = cloneTree(parsed.root);
  const maxFreqNameoff = findPropInTree(parsed.root, '/fragment@model/__overlay__/cpufreq/domain@1', 'max-freq').nameoff;
  const tableNameoff = findPropInTree(parsed.root, '/fragment@model/__overlay__/cpufreq/domain@1/dm-constraints/mif-perf', 'table').nameoff;
  for (const c of changes) {
    const node = findNode(parsed.root, c.path, !!c.create);
    let pr = node.props.find(x => x.name === c.prop);
    if (!pr) {
      if (!c.create) throw new Error('property not found: ' + c.path + ':' + c.prop);
      const nameoff = c.prop === 'max-freq' ? maxFreqNameoff : tableNameoff;
      pr = { name: c.prop, nameoff, data: Buffer.alloc(0) };
      node.props.push(pr);
    }
    pr.data = Buffer.from(c.data);
  }
  verifyTree(origTree, parsed.root, '');
  const newFdt = serializeFdt(parsed);
  const reparsed = parseFdt(newFdt);
  verifyTree(origTree, reparsed.root, '');
  entries.push({ entryRaw, fdt: newFdt, oldSize: dt_size });
}

let off = hdr.entries_offset + hdr.entry_count * hdr.entry_size;
const out = Buffer.alloc(input.length);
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
out.writeUInt32BE(off, 4);
for (let i = 0; i < newEntries.length; i++) {
  newEntries[i].copy(out, hdr.entries_offset + i * hdr.entry_size);
  entries[i].fdt.copy(out, entries[i].fdtOffset);
}
for (let i = 0; i < hdr.entry_count; i++) {
  const eo = hdr.entries_offset + i * hdr.entry_size;
  const sz = out.readUInt32BE(eo), of = out.readUInt32BE(eo + 4);
  parseFdt(out.subarray(of, of + sz));
}
fs.writeFileSync(outPath, out);
console.log(JSON.stringify({
  input: inPath, output: outPath,
  bigMax: BIG_MAX, gpuMax: GPU_MAX, gpuLoad: GPU_LOAD, littleMax: LITTLE_MAX,
  oldTotalSize: hdr.total_size, newTotalSize: off,
  entries: entries.map((e, i) => ({ index: i, oldSize: e.oldSize, newSize: e.fdt.length, offset: e.fdtOffset })),
}, null, 2));
