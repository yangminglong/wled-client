import { describe, expect, it } from 'vitest';
import { isFavorList, playlistPayload, toPlaylistForm, type PlaylistForm } from './playlist';

const form = (fields: Partial<PlaylistForm> = {}): PlaylistForm => ({
  entries: [
    { ps: 2, dur: '12,5', tr: '0,7' },
    { ps: 5, dur: '30', tr: '1.2' },
  ],
  repeat: '3',
  end: 255,
  shuffle: true,
  ...fields,
});

describe('isFavorList', () => {
  it('erkennt nur das von der Firmware gesetzte favor-Flag', () => {
    expect(isFavorList(undefined)).toBe(false);
    expect(isFavorList({ ps: [1], dur: 0, transition: 7 })).toBe(false);
    expect(isFavorList({ ps: [1], dur: 0, transition: 7, favor: false })).toBe(false);
    expect(isFavorList({ ps: [1], dur: 0, transition: 7, favor: true })).toBe(true);
  });
});

describe('toPlaylistForm', () => {
  it('nutzt dieselben Ersatzwerte wie der Preset-Editor', () => {
    expect(toPlaylistForm(undefined, 4)).toEqual({
      entries: [{ ps: 4, dur: '30', tr: '0.7' }],
      repeat: '0',
      end: 0,
      shuffle: false,
    });
  });

  it('liest Arrays und Skalare und wiederholt den letzten Wert', () => {
    expect(toPlaylistForm({ ps: [1, 2, 3], dur: [10, 20], transition: 5, repeat: 2, end: 3, r: true }, 1)).toEqual({
      entries: [
        { ps: 1, dur: '1', tr: '0.5' },
        { ps: 2, dur: '2', tr: '0.5' },
        { ps: 3, dur: '2', tr: '0.5' },
      ],
      repeat: '2',
      end: 3,
      shuffle: true,
    });
  });
});

describe('playlistPayload', () => {
  it('speichert eine normale Playlist mit Dauer, Wiederholung und Ende', () => {
    expect(playlistPayload(form())).toEqual({
      ps: [2, 5],
      dur: [125, 300],
      transition: [7, 12],
      repeat: 3,
      end: 255,
      r: true,
    });
  });

  it('normalisiert Favor-Listen auf manuellen, endlosen Betrieb', () => {
    expect(playlistPayload(form(), true)).toEqual({
      ps: [2, 5],
      dur: [0, 0],
      transition: [7, 12],
      repeat: 0,
      r: false,
      favor: true,
    });
  });
});
