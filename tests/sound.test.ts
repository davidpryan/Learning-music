import { describe, it, expect } from 'vitest';
import { earTimbre, EAR_TIMBRES } from '../src/audio';
import { migrate, defaults } from '../src/store';

describe('varied ear sounds', () => {
  it('are off by default, and old saved progress keeps them off', () => {
    expect(defaults().profile.settings.earVariety).toBeFalsy();
    const old = { v: 1, profile: { xp: 120, settings: { timbre: 'piano', volume: 0.5 } }, skills: { a: { status: 'practiced' } } };
    const s = migrate(old);
    expect(s.profile.settings.earVariety).toBeFalsy(); expect(s.profile.xp).toBe(120); expect(s.profile.settings.volume).toBe(0.5); expect((s.skills as any).a.status).toBe('practiced');
  });
  it('stay piano when off, and only use the extra voices or the chosen instrument when on', () => {
    for (let i = 0; i < 50; i++) expect(earTimbre('piano', false)).toBe('piano');
    const seen = new Set<string>(); let k = 0; const r = () => ((k++ % 8) + 0.5) / 8;
    for (let i = 0; i < 40; i++) seen.add(earTimbre('piano', true, r));
    expect([...seen].sort()).toEqual(['piano', ...EAR_TIMBRES].sort());
  });
});
