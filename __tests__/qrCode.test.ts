import {createQrMatrix} from '../src/qrCode';

test('creates a QR matrix for a LAN setup URL', () => {
  const matrix = createQrMatrix('http://192.168.1.10:8787/');

  expect(matrix).toHaveLength(25);
  expect(matrix?.every(row => row.length === 25)).toBe(true);
  expect(matrix?.[0]?.slice(0, 7)).toEqual([
    true,
    true,
    true,
    true,
    true,
    true,
    true,
  ]);
  expect(matrix?.[1]?.slice(1, 6)).toEqual([
    false,
    false,
    false,
    false,
    false,
  ]);
  expect(matrix?.[2]?.slice(2, 5)).toEqual([true, true, true]);
  expect(matrix?.[0]?.slice(-7)).toEqual([
    true,
    true,
    true,
    true,
    true,
    true,
    true,
  ]);
  expect(matrix?.at(-7)?.slice(0, 7)).toEqual(new Array(7).fill(true));
  expect(matrix?.at(-1)?.slice(0, 7)).toEqual(new Array(7).fill(true));
});

test('returns no QR matrix when the URL exceeds supported length', () => {
  expect(createQrMatrix('x'.repeat(33))).toBeNull();
});
