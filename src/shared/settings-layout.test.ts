import { describe, expect, it } from 'vitest';
import { pairSizes } from './settings-layout';

describe('pairSizes', () => {
  it('lässt volle Abschnitte in ihrer Breite', () => {
    expect(pairSizes(['full', 'full'])).toEqual(['full', 'full']);
    expect(pairSizes([])).toEqual([]);
  });

  it('stellt zwei halbe Abschnitte nebeneinander', () => {
    expect(pairSizes(['full', 'half', 'half', 'full'])).toEqual(['full', 'half', 'half', 'full']);
  });

  it('macht einen halben Abschnitt ohne Partner vor einem vollen zum vollen', () => {
    expect(pairSizes(['half', 'full', 'half', 'half'])).toEqual(['full', 'full', 'half', 'half']);
  });

  it('macht den letzten halben Abschnitt zum vollen', () => {
    expect(pairSizes(['full', 'half'])).toEqual(['full', 'full']);
  });

  it('bei drei halben in Folge wird der dritte voll', () => {
    expect(pairSizes(['half', 'half', 'half'])).toEqual(['half', 'half', 'full']);
  });
});
