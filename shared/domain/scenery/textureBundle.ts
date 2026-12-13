/** One batch of scenery texture hashes, in request order. Each decoded KTX2 gets its own buffer for the loader. */
export const MAX_TEXTURE_BATCH = 32;

export function unpackTextureBundle(data: ArrayBuffer, count: number): ArrayBuffer[] {
  const lengths = new DataView(data);
  let offset = count * 4;
  if (offset > data.byteLength) throw Error('Incomplete scenery texture table');
  const files: ArrayBuffer[] = [];
  for (let i = 0; i < count; i++) {
    const length = lengths.getUint32(i * 4, true);
    if (!length || offset + length > data.byteLength) throw Error('Invalid scenery texture length');
    files.push(data.slice(offset, offset + length));
    offset += length;
  }
  if (offset !== data.byteLength) throw Error('Unexpected trailing scenery texture bytes');
  return files;
}
