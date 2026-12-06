import { expect, it } from 'vitest';
import { es } from './es-MX';
import { en } from './en';
it('E1-3: both languages contain exactly the same nonempty keys', () => {
  expect(Object.keys(es).sort()).toEqual(Object.keys(en).sort());
  expect(Object.values(en).every((v) => v.length > 0)).toBe(true);
});
