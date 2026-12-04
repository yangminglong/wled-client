import type { WledPlaylist } from './types';

export interface PlaylistEntryForm {
  ps: number;
  dur: string;
  tr: string;
}

export interface PlaylistForm {
  entries: PlaylistEntryForm[];
  repeat: string;
  end: number;
  shuffle: boolean;
}

const at = (v: number[] | number | undefined, i: number, fallback: number): number =>
  Array.isArray(v) ? (v[i] ?? v[v.length - 1] ?? fallback) : (v ?? fallback);

export const isFavorList = (pl: WledPlaylist | undefined): boolean => pl?.favor === true;

export function toPlaylistForm(pl: WledPlaylist | undefined, firstPreset: number): PlaylistForm {
  if (!pl) return { entries: [{ ps: firstPreset, dur: '30', tr: '0.7' }], repeat: '0', end: 0, shuffle: false };
  return {
    entries: pl.ps.map((ps, i) => ({ ps, dur: String(at(pl.dur, i, 100) / 10), tr: String(at(pl.transition, i, 7) / 10) })),
    repeat: String(pl.repeat ?? 0),
    end: pl.end ?? 0,
    shuffle: !!pl.r,
  };
}

/** Baut den playlist-Zweig eines Preset-Speicherbefehls wie die WLED-Weboberfläche. */
export function playlistPayload(form: PlaylistForm, favor = false): WledPlaylist {
  const secs = (v: string) => Math.max(0, Math.round((Number(v.replace(',', '.')) || 0) * 10));
  const ps = form.entries.map((e) => e.ps);
  const payload: WledPlaylist = {
    ps,
    dur: favor ? ps.map(() => 0) : form.entries.map((e) => secs(e.dur)),
    transition: form.entries.map((e) => secs(e.tr)),
    repeat: favor ? 0 : Math.max(0, Math.round(Number(form.repeat) || 0)),
    r: favor ? false : form.shuffle,
  };
  if (favor) payload.favor = true;
  else payload.end = form.end;
  return payload;
}
