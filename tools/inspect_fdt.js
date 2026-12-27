const fs = require('fs');
const buf = fs.readFileSync(process.argv[2]);
const u32 = o => buf.readUInt32BE(o);
const hdr = { magic: u32(0), total_size: u32(4), header_size: u32(8), entry_size: u32(12), entry_count: u32(16), entries_offset: u32(20), page_size: u32(24), version: u32(28) };
console.log('TABLE', { magic: '0x'+hdr.magic.toString(16), total_size: hdr.total_size, entry_count: hdr.entry_count });

function parseFdt(fdt, tag) {
  const be = o => fdt.readUInt32BE(o);
  const offStruct = be(8), offStrings = be(12);
  const sizeStruct = be(36), sizeStrings = be(32);
  const strings = fdt.subarray(offStrings, offStrings + sizeStrings);
  const getStr = noff => {
    let e = noff; while (e < strings.length && strings[e] !== 0) e++;
    return strings.subarray(noff, e).toString();
  };
  let p = offStruct, end = offStruct + sizeStruct;
  const stack = [];
  const wantPath = /(^|\/)(fragment@16\/__overlay__|fragment@model\/__overlay__\/(cpufreq|cpufreq-ufc)(\/.*)?|cpufreq(\/.*)?|cpufreq-ufc(\/.*)?|mali@11500000)$/;
  while (p < end) {
    const tok = be(p); p += 4;
    if (tok === 1) {
      let e = p; while (e < end && fdt[e] !== 0) e++;
      const name = fdt.subarray(p, e).toString() || '/';
      p = (e + 4) & ~3;
      const parent = stack.length ? stack[stack.length - 1] : null;
      const path = parent ? (parent.path === '/' ? '/' + name : parent.path + '/' + name) : '/';
      stack.push({ path, name, props: [] });
    } else if (tok === 2) {
      const node = stack.pop();
      const path = node.path.replace(/^\/+/, '/');
      if (node.props.some(p => /max-freq|min-freq/.test(p.name)) || wantPath.test(path)) {
        console.log(`\n[${tag}] ${path}`);
        for (const pr of node.props) {
          let val;
          if (/max-freq|min-freq/.test(pr.name) && pr.data.length === 4) val = String(pr.data.readUInt32BE(0));
          else if (/gpu_max_clock|gpu_dvfs_table_size|gpu_temp_throttling_level_num/.test(pr.name)) {
            if (pr.data.length === 4) val = String(pr.data.readUInt32BE(0));
            else val = '[' + Array.from({length: pr.data.length}, (_, i) => pr.data[i]).join(',') + ']';
          } else if (/table|gpu_dvfs_table|gpu_temp_throttling/.test(pr.name)) {
            const nums = []; for (let i=0; i+4<=pr.data.length; i+=4) nums.push(pr.data.readUInt32BE(i));
            val = '[' + nums.join(', ') + ']';
          } else val = pr.data.toString('hex').slice(0, 120);
          console.log(`  ${pr.name} = ${val.slice(0, 2200)}`);
        }
      }
    } else if (tok === 3) {
      const len = be(p), nameoff = be(p + 4); p += 8;
      const name = getStr(nameoff);
      const data = fdt.subarray(p, p + len);
      p = (p + len + 3) & ~3;
      if (stack.length) stack[stack.length - 1].props.push({ name, data });
    } else if (tok === 4) {
    } else if (tok === 9) break;
    else { console.log('bad token', tok); break; }
  }
}

for (let i = 0; i < hdr.entry_count; i++) {
  const eo = hdr.entries_offset + i * hdr.entry_size;
  const size = u32(eo + 4) ? u32(eo) : u32(eo);
  const dt_size = u32(eo), dt_offset = u32(eo + 4);
  console.log(`\n===== ENTRY ${i} size=${dt_size} offset=${dt_offset} =====`);
  parseFdt(buf.subarray(dt_offset, dt_offset + dt_size), 'e' + i);
}
