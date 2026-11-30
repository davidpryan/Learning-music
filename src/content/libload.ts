// The door to the piece library from the main bundle. The library's data is a separate download, fetched the
// first time a screen needs it (the Library, the Play tab's count, a piece looked up by id); nothing here imports it directly.
import { useEffect, useState } from 'react';
import type { LibPiece } from './library';

type Lib = typeof import('./library');
let lib: Lib | null = null, pending: Promise<Lib> | null = null;
/** Load the library (once). */
export const loadLibrary = (): Promise<Lib> => (pending ??= import('./library').then((m) => (lib = m)).catch((e) => { pending = null; throw e; }));
/** The library once loaded, else null. */
export const libraryNow = (): Lib | null => lib;
/** A piece by id, once the library has loaded (undefined before then, as for an unknown id). */
export const pieceById = (id: string): LibPiece | undefined => lib?.pieceById(id);
/** A piece by id, loading the library first if need be. */
export const pieceByIdAsync = async (id: string): Promise<LibPiece | undefined> => (await loadLibrary()).pieceById(id);
/** The library in a component: null while it downloads, then the module. With `want` false it is not fetched. */
export function useLibrary(want = true): Lib | null {
  const [m, setM] = useState<Lib | null>(lib);
  useEffect(() => { if (want && !m) { let live = true; loadLibrary().then((x) => { if (live) setM(x); }, () => {}); return () => { live = false; }; } }, [want]);
  return m;
}
