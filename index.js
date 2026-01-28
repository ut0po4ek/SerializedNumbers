/* eslint-disable no-console */
'use strict';

const BASE = 128n;
const BASE_MASK = 127n;

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

function encodeNumber(n) {
  assert(Number.isInteger(n), `Invalid number (not integer): ${n}`);
  assert(n >= 1 && n <= 300, `Number out of range 1..300: ${n}`);
  if (n <= 9) {
    // 0 + 4 bits (0..8)
    return { code: BigInt(n - 1), len: 5 };
  }
  if (n <= 99) {
    // 10 + 7 bits (0..89)
    return { code: BigInt(256 + (n - 10)), len: 9 };
  }
  // 110 + 8 bits (0..200)
  return { code: BigInt(1536 + (n - 100)), len: 11 };
}

function bigIntToBase128(num) {
  assert(num > 0n, 'Encoding expects positive BigInt');
  const chars = [];
  let n = num;
  while (n > 0n) {
    const digit = Number(n & BASE_MASK);
    chars.push(String.fromCharCode(digit));
    n >>= 7n;
  }
  chars.reverse();
  return chars.join('');
}

function base128ToBigInt(str) {
  assert(typeof str === 'string' && str.length > 0, 'Encoded string is empty');
  let n = 0n;
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i);
    assert(code >= 0 && code <= 127, `Non-ASCII char code: ${code}`);
    n = (n << 7n) + BigInt(code);
  }
  return n;
}

function serialize(values) {
  assert(Array.isArray(values), 'Input must be an array');
  assert(values.length >= 5 && values.length <= 1000, 'Array length must be 5..1000');

  const nums = values.slice().sort((a, b) => a - b);

  let bits = 1n; // sentinel to preserve leading zeros
  for (const n of nums) {
    const { code, len } = encodeNumber(n);
    bits = (bits << BigInt(len)) | code;
  }

  return bigIntToBase128(bits);
}

function deserialize(encoded) {
  const bits = base128ToBigInt(encoded);
  const bin = bits.toString(2);
  assert(bin[0] === '1', 'Missing sentinel bit');
  const data = bin.slice(1);

  const out = [];
  let i = 0;
  while (i < data.length) {
    const b0 = data[i];
    if (b0 === '0') {
      assert(i + 5 <= data.length, 'Truncated 1-digit code');
      const val = parseInt(data.slice(i + 1, i + 5), 2);
      assert(val <= 8, 'Invalid 1-digit code value');
      out.push(val + 1);
      i += 5;
      continue;
    }

    // b0 === '1'
    assert(i + 2 <= data.length, 'Truncated prefix after leading 1');
    const b1 = data[i + 1];
    if (b1 === '0') {
      assert(i + 9 <= data.length, 'Truncated 2-digit code');
      const val = parseInt(data.slice(i + 2, i + 9), 2);
      assert(val <= 89, 'Invalid 2-digit code value');
      out.push(val + 10);
      i += 9;
      continue;
    }

    // prefix 11
    assert(i + 3 <= data.length, 'Truncated prefix after 11');
    const b2 = data[i + 2];
    assert(b2 === '0', 'Invalid 111 prefix');
    assert(i + 11 <= data.length, 'Truncated 3-digit code');
    const val = parseInt(data.slice(i + 3, i + 11), 2);
    assert(val <= 200, 'Invalid 3-digit code value');
    out.push(val + 100);
    i += 11;
  }

  assert(out.length >= 5 && out.length <= 1000, 'Decoded length must be 5..1000');
  return out;
}

function naiveSerialize(values) {
  const nums = values.slice().sort((a, b) => a - b);
  return nums.join(',');
}

function compressionRatio(values) {
  const naive = naiveSerialize(values);
  const packed = serialize(values);
  return packed.length / naive.length;
}

function escapeAscii(str) {
  let out = '';
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i);
    if (code >= 32 && code <= 126 && code !== 34 && code !== 92) {
      out += String.fromCharCode(code);
    } else if (code === 34) {
      out += '\\"';
    } else if (code === 92) {
      out += '\\\\';
    } else {
      out += `\\x${code.toString(16).padStart(2, '0')}`;
    }
  }
  return `"${out}"`;
}

function makeRandomSet(size, seed) {
  let x = seed >>> 0;
  const out = [];
  for (let i = 0; i < size; i += 1) {
    // xorshift32 for deterministic tests
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    const n = (x >>> 0) % 300 + 1;
    out.push(n);
  }
  return out;
}

function runTests() {
  const tests = [];

  tests.push({ name: 'simple-1-5', values: [1, 2, 3, 4, 5] });
  tests.push({ name: 'simple-mixed', values: [300, 1, 1, 1, 1] });
  tests.push({ name: 'all-1-digit', values: Array.from({ length: 9 }, (_, i) => i + 1) });
  tests.push({ name: 'all-2-digit', values: Array.from({ length: 90 }, (_, i) => i + 10) });
  tests.push({ name: 'all-3-digit', values: Array.from({ length: 201 }, (_, i) => i + 100) });

  const triple = [];
  for (let i = 1; i <= 300; i += 1) {
    triple.push(i, i, i);
  }
  tests.push({ name: 'each-number-3x', values: triple });

  tests.push({ name: 'random-50', values: makeRandomSet(50, 12345) });
  tests.push({ name: 'random-100', values: makeRandomSet(100, 23456) });
  tests.push({ name: 'random-500', values: makeRandomSet(500, 34567) });
  tests.push({ name: 'random-1000', values: makeRandomSet(1000, 45678) });

  const results = [];
  for (const t of tests) {
    const encoded = serialize(t.values);
    const decoded = deserialize(encoded);
    const sorted = t.values.slice().sort((a, b) => a - b);
    assert(JSON.stringify(decoded) === JSON.stringify(sorted), `Round-trip failed: ${t.name}`);

    const naive = naiveSerialize(t.values);
    const ratio = encoded.length / naive.length;
    assert(ratio <= 0.5, `Compression ratio > 0.5: ${t.name} => ${ratio}`);

    results.push({
      name: t.name,
      naive,
      compressed: encoded,
      compressedEscaped: escapeAscii(encoded),
      ratio: Number(ratio.toFixed(4)),
      naiveLength: naive.length,
      compressedLength: encoded.length,
    });
  }

  const out = { generatedAt: new Date().toISOString(), results };
  const fs = require('fs');
  fs.writeFileSync('tests.json', JSON.stringify(out, null, 2));

  console.log('OK. Tests written to tests.json');
  for (const r of results) {
    console.log(`${r.name}: ratio=${r.ratio} (naive=${r.naiveLength}, compressed=${r.compressedLength})`);
  }
}

if (require.main === module) {
  runTests();
}

module.exports = {
  serialize,
  deserialize,
  naiveSerialize,
  compressionRatio,
};
