export function createQrMatrix(text: string): boolean[][] | null {
  const bytes = Array.from(text).map(character =>
    character.charCodeAt(0) & 0xff,
  );
  if (bytes.length > 32) {
    return null;
  }

  const version = bytes.length <= 17 ? 1 : 2;
  const size = version === 1 ? 21 : 25;
  const dataCapacity = version === 1 ? 19 : 34;
  const eccCapacity = version === 1 ? 7 : 10;
  const bits: number[] = [];

  pushBits(bits, 0x4, 4);
  pushBits(bits, bytes.length, 8);
  bytes.forEach(byte => pushBits(bits, byte, 8));
  pushBits(bits, 0, Math.min(4, dataCapacity * 8 - bits.length));
  while (bits.length % 8 !== 0) {
    bits.push(0);
  }

  const data = new Array<number>(dataCapacity).fill(0);
  for (let index = 0; index < data.length * 8; index += 8) {
    let value = 0;
    for (let offset = 0; offset < 8; offset += 1) {
      value = (value << 1) | (bits[index + offset] ?? 0);
    }
    data[index / 8] = value;
  }
  let padIndex = Math.ceil(bits.length / 8);
  let pad = 0xec;
  for (let index = padIndex; index < data.length; index += 1) {
    data[index] = pad;
    pad = pad === 0xec ? 0x11 : 0xec;
  }

  const ecc = reedSolomonRemainder(data, eccCapacity);
  const codewords = [...data, ...ecc];
  const matrix: number[][] = Array.from({length: size}, () =>
    new Array<number>(size).fill(-1),
  );

  drawFinder(matrix, 0, 0);
  drawFinder(matrix, size - 7, 0);
  drawFinder(matrix, 0, size - 7);
  if (version === 2) {
    drawAlignment(matrix, 18, 18);
  }
  drawTiming(matrix);
  drawFormat(matrix, maskFormatBits(0));

  let bitIndex = 0;
  let upward = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) {
      right -= 1;
    }
    for (let vertical = 0; vertical < size; vertical += 1) {
      const row = upward ? size - 1 - vertical : vertical;
      for (let columnOffset = 0; columnOffset < 2; columnOffset += 1) {
        const col = right - columnOffset;
        if (matrix[row][col] !== -1) {
          continue;
        }
        const codewordIndex = Math.floor(bitIndex / 8);
        const bitOffset = 7 - (bitIndex % 8);
        const bit = codewordIndex < codewords.length
          ? (codewords[codewordIndex] >> bitOffset) & 1
          : 0;
        const mask = (row + col) % 2 === 0 ? 1 : 0;
        matrix[row][col] = bit ^ mask;
        bitIndex += 1;
      }
    }
    upward = !upward;
  }

  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      if (matrix[row][col] === -1) {
        matrix[row][col] = (row + col) % 2 === 0 ? 1 : 0;
      }
    }
  }

  return matrix.map(row => row.map(value => value === 1));
}

function pushBits(bits: number[], value: number, count: number): void {
  for (let offset = count - 1; offset >= 0; offset -= 1) {
    bits.push((value >> offset) & 1);
  }
}

function drawFinder(matrix: number[][], left: number, top: number): void {
  const size = matrix.length;
  for (let row = top - 1; row <= top + 7; row += 1) {
    for (let col = left - 1; col <= left + 7; col += 1) {
      if (row >= 0 && row < size && col >= 0 && col < size) {
        matrix[row][col] = 0;
      }
    }
  }
  for (let row = 0; row < 7; row += 1) {
    for (let col = 0; col < 7; col += 1) {
      const dark =
        row === 0 || row === 6 || col === 0 || col === 6 ||
        (row >= 2 && row <= 4 && col >= 2 && col <= 4);
      matrix[top + row][left + col] = dark ? 1 : 0;
    }
  }
}

function drawAlignment(matrix: number[][], centerRow: number, centerCol: number): void {
  for (let row = centerRow - 2; row <= centerRow + 2; row += 1) {
    for (let col = centerCol - 2; col <= centerCol + 2; col += 1) {
      const distance = Math.max(
        Math.abs(row - centerRow),
        Math.abs(col - centerCol),
      );
      matrix[row][col] = distance !== 1 ? 1 : 0;
    }
  }
}

function drawTiming(matrix: number[][]): void {
  for (let index = 8; index < matrix.length - 8; index += 1) {
    const dark = index % 2 === 0;
    matrix[6][index] = dark ? 1 : 0;
    matrix[index][6] = dark ? 1 : 0;
  }
}

function drawFormat(matrix: number[][], format: number): void {
  const size = matrix.length;
  const bits = Array.from({length: 15}, (_, index) => (format >> index) & 1);
  for (let index = 0; index <= 5; index += 1) {
    matrix[index][8] = bits[index];
  }
  matrix[7][8] = bits[6];
  matrix[8][8] = bits[7];
  matrix[8][7] = bits[8];
  for (let index = 9; index < 15; index += 1) {
    matrix[8][14 - index] = bits[index];
  }
  for (let index = 0; index < 8; index += 1) {
    matrix[8][size - 1 - index] = bits[index];
  }
  for (let index = 8; index < 15; index += 1) {
    matrix[size - 15 + index][8] = bits[index];
  }
  matrix[size - 8][8] = 1;
}

function maskFormatBits(mask: number): number {
  const formatData = 1 << 3 | mask;
  let remainder = formatData << 10;
  const generator = 0x537;
  for (let bit = 14; bit >= 10; bit -= 1) {
    if (((remainder >> bit) & 1) !== 0) {
      remainder ^= generator << (bit - 10);
    }
  }
  return ((formatData << 10) | remainder) ^ 0x5412;
}

function reedSolomonRemainder(data: number[], degree: number): number[] {
  const result = [...data, ...new Array<number>(degree).fill(0)];
  const generator = reedSolomonGenerator(degree);
  for (let index = 0; index < data.length; index += 1) {
    const factor = result[index];
    if (factor === 0) {
      continue;
    }
    for (let offset = 0; offset < generator.length; offset += 1) {
      result[index + offset] ^= gfMultiply(generator[offset], factor);
    }
  }
  return result.slice(data.length);
}

function reedSolomonGenerator(degree: number): number[] {
  let result = [1];
  for (let index = 0; index < degree; index += 1) {
    const next = new Array<number>(result.length + 1).fill(0);
    for (let position = 0; position < result.length; position += 1) {
      next[position] ^= result[position];
      next[position + 1] ^= gfMultiply(result[position], gfPow(2, index));
    }
    result = next;
  }
  return result;
}

function gfMultiply(left: number, right: number): number {
  let product = 0;
  for (let bit = 0; bit < 8; bit += 1) {
    if (((right >> bit) & 1) !== 0) {
      product ^= left;
    }
    left = (left & 0x80) !== 0 ? ((left << 1) ^ 0x11d) : left << 1;
  }
  return product & 0xff;
}

function gfPow(base: number, exponent: number): number {
  let result = 1;
  while (exponent > 0) {
    if ((exponent & 1) !== 0) {
      result = gfMultiply(result, base);
    }
    base = gfMultiply(base, base);
    exponent >>= 1;
  }
  return result;
}
