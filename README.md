# SerializeNumbers

Compact serialization for a multiset of integers in the range 1..300 (size 5..1000).
The encoded string uses ASCII only (full 0..127 range).

## Idea
- Sort the multiset for deterministic output.
- Encode each number with a prefix code:
  - `0` + 4 bits for 1..9 (5 bits total)
  - `10` + 7 bits for 10..99 (9 bits total)
  - `110` + 8 bits for 100..300 (11 bits total)
- Prepend a single `1` bit sentinel to preserve leading zeros in base conversion.
- Convert the bitstream to base-128 (7-bit) ASCII characters.

This guarantees the encoded length is at most half of the naive comma-separated string
for any valid input size and values.

## Run
```
node index.js
```
This writes `tests.json` with full test data and prints a brief summary.
