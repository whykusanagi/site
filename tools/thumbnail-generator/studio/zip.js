// STORE only. JPEGs and PNGs are already compressed.
export async function zip(files) {
  const data = [],
    index = [];
  let offset = 0;
  const num = (n, size = 4) => Array.from({ length: size }, (_, i) => (n >>> (8 * i)) & 255);
  const two = (n) => num(n, 2);
  for (const [name, file] of files) {
    const bytes = new Uint8Array(await file.arrayBuffer()),
      key = new TextEncoder().encode(name);
    let crc = -1;
    for (const byte of bytes) {
      crc ^= byte;
      for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    const base = [
      ...two(20),
      0,
      0,
      0,
      0,
      0,
      0,
      33,
      0,
      ...num(~crc),
      ...num(bytes.length),
      ...num(bytes.length),
      ...two(key.length),
      0,
      0,
    ];
    const head = new Uint8Array([80, 75, 3, 4, ...base, ...key]);
    index.push(
      new Uint8Array([
        80,
        75,
        1,
        2,
        ...two(20),
        ...base,
        ...num(0),
        ...num(0),
        ...two(0),
        ...num(offset),
        ...key,
      ]),
    );
    data.push(head, file);
    offset += head.length + bytes.length;
  }
  return new Blob(
    [
      ...data,
      ...index,
      new Uint8Array([
        80,
        75,
        5,
        6,
        ...num(0),
        ...two(files.length),
        ...two(files.length),
        ...num(index.reduce((a, x) => a + x.length, 0)),
        ...num(offset),
        0,
        0,
      ]),
    ],
    { type: 'application/zip' },
  );
}
