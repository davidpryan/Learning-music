#!/usr/bin/env python3
"""Write src/content/library-pd.ts from the converted Mutopia sources and the table below.
Usage: gen.py <dir of converted .json files> <output .ts>   (see convert.sh; pieces ly2txt.py cannot read go through ly2midi.sh and mid2txt.py into library-memory.ts)"""
import json, sys
OUT = sys.argv[1].rstrip('/') + '/'
BASE = 'https://github.com/MutopiaProject/MutopiaProject/tree/master/ftp/'
# file -> (id, title, composer, style, level, default tempo in beats per minute)
T = {
 'Anonymous__GoodKingWenceslas@0': None,  # converter put the parts in the wrong octave
 'Anonymous__Leoni@0': ('leoni', 'Leoni (hymn tune)', 'Traditional Hebrew melody', 'hymn', 7, 80),
 'Anonymous__dundee@0': ('dundee', 'Dundee (hymn tune)', 'Scottish Psalter, 1615', 'hymn', 7, 80),
 'Anonymous__es_ist_ein_ros@0': None,  # failed the library check
 'Anonymous__lanative@0': ('la-native', 'La Native', 'Anonymous', 'dance', 6, 60),
 'Anonymous__lesgraces@0': None,  # failed the library check
 'Anonymous__mit_freuden_zart@0': ('mit-freuden-zart', 'Mit Freuden zart (hymn tune)', 'Bohemian Brethren, 1566', 'hymn', 7, 60),
 'Anonymous__new_britain@0': ('new-britain', 'Amazing Grace (four-part setting)', 'Traditional (Virginia Harmony, 1831)', 'hymn', 6, 80),
 'Anonymous__spirit-of-god-bellow-falls@0': ('spirit-of-god', 'The Spirit of God (Bellows Falls)', 'Anonymous', 'hymn', 6, 96),
 'Anonymous__von_himmel_hoch@0': ('von-himmel-hoch', 'From Heaven Above (Vom Himmel hoch)', 'Geistliche Lieder, Leipzig, 1539', 'carol', 7, 76),
 'BachJS__BWV779__bach-invention-08@0': ('bach-invention-8', 'Invention No. 8 in F', 'Johann Sebastian Bach', 'classical', 7, 88),
 'BachJS__BWVAnh113__anna-magdalena-03@0': ('bach-anh113', 'Minuet in F, BWV Anh. 113', 'Anna Magdalena Bach Notebook', 'classical', 7, 100),
 'BachJS__BWVAnh114__anna-magdalena-04@0': ('petzold-minuet-g', 'Minuet in G, BWV Anh. 114 (complete)', 'Christian Petzold', 'classical', 6, 100),
 'BachJS__BWVAnh115__anna-magdalena-05@0': ('petzold-minuet-gm', 'Minuet in G minor, BWV Anh. 115', 'Christian Petzold', 'classical', 7, 100),
 'BachJS__BWVAnh116__anna-magdalena-07@0': ('bach-anh116', 'Minuet in G, BWV Anh. 116', 'Anna Magdalena Bach Notebook', 'classical', 7, 100),
 'BachJS__BWVAnh117b__BWV-117b@0': ('bach-anh117', 'Polonaise in F, BWV Anh. 117', 'Anna Magdalena Bach Notebook', 'classical', 7, 88),
 'BachJS__BWVAnh119__BWV-119@0': ('bach-anh119', 'Polonaise in G minor, BWV Anh. 119', 'Anna Magdalena Bach Notebook', 'classical', 7, 88),
 'BachJS__BWVAnh121__BWV-121@0': ('bach-anh121', 'Minuet in C minor, BWV Anh. 121', 'Anna Magdalena Bach Notebook', 'classical', 7, 96),
 'BachJS__BWVAnh126__anna-magdalena-22@0': ('bach-musette', 'Musette in D, BWV Anh. 126', 'Anna Magdalena Bach Notebook', 'classical', 7, 100),
 'BachJS__BWVAnh127__BWV-127@0': None,  # failed the library check
 'BeethovenLv__WoO55__prelude_WoO55@0': None,
 'BurgmullerJFF__O100__25EF-03@0': ('burgmuller-pastorale', 'La Pastorale, Op. 100 No. 3', 'Friedrich Burgmüller', 'classical', 7, 60),
 'BurgmullerJFF__O100__25EF-04@0': ('burgmuller-reunion', 'La Petite Réunion, Op. 100 No. 4', 'Friedrich Burgmüller', 'classical', 7, 112),
 'BurgmullerJFF__O100__25EF-06@0': ('burgmuller-progres', 'Progrès, Op. 100 No. 6', 'Friedrich Burgmüller', 'classical', 7, 112),
 'BurgmullerJFF__O100__25EF-07@0': ('burgmuller-courant', 'Le Courant Limpide, Op. 100 No. 7', 'Friedrich Burgmüller', 'classical', 7, 120),
 'BurgmullerJFF__O100__25EF-09@0': ('burgmuller-chasse', 'La Chasse, Op. 100 No. 9', 'Friedrich Burgmüller', 'classical', 7, 80),
 'BurgmullerJFF__O100__25EF-12@0': ('burgmuller-adieu', "L'Adieu, Op. 100 No. 12", 'Friedrich Burgmüller', 'classical', 7, 120),
 'ClementiM__O36__sonatina-1@0': ('clementi-36-1-i', 'Sonatina in C, Op. 36 No. 1: Spiritoso', 'Muzio Clementi', 'classical', 7, 66),
 'ClementiM__O36__sonatina-1@1': ('clementi-36-1-ii', 'Sonatina in C, Op. 36 No. 1: Andante', 'Muzio Clementi', 'classical', 7, 72),
 'ClementiM__O36__sonatina-1@2': ('clementi-36-1-iii', 'Sonatina in C, Op. 36 No. 1: Vivace', 'Muzio Clementi', 'classical', 7, 60),
 'HandelGF__Aylesford__10-menuetii@0': ('handel-aylesford-menuet-d', 'Menuet in D (Aylesford Pieces)', 'George Frideric Handel', 'classical', 7, 84),
 'HandelGF__Aylesford__12-menuet@0': ('handel-aylesford-menuet', 'Menuet (Aylesford Pieces)', 'George Frideric Handel', 'classical', 7, 84),
 'HandelGF__Aylesford__15-menuetii@0': ('handel-aylesford-menuet-fm', 'Menuet in F minor (Aylesford Pieces)', 'George Frideric Handel', 'classical', 7, 72),
 'HandelGF__Aylesford__19-menuet@0': ('handel-aylesford-menuet-am', 'Menuet in A minor (Aylesford Pieces)', 'George Frideric Handel', 'classical', 7, 84),
 'HandelGF__Aylesford__08-preludio@0': ('handel-aylesford-preludio', 'Preludio in D minor (Aylesford Pieces)', 'George Frideric Handel', 'classical', 7, 88),
 'HandelGF__HWV585__sonatina-in-b-flat-major@1': ('handel-sonatina-bb', 'Sonatina in B flat, HWV 585', 'George Frideric Handel', 'classical', 7, 100),
 'HandelGF__antioch@0': None,  # Antioch (Joy to the World) arrangement attribution is uncertain; the melody is already in the library
 'KuhlauF__O20__sonatine-1-allegro@0': None,  # failed the library check
 'MozartWA__KV2__menuet_k2@0': ('mozart-k2', 'Minuet in F, K. 2', 'Wolfgang Amadeus Mozart', 'classical', 7, 96),
 'TchaikovskyPI__O39__16OldFrenchSong@0': ('tchaikovsky-old-french-song', 'Old French Song, Op. 39 No. 16', 'Pyotr Ilyich Tchaikovsky', 'classical', 7, 60),
 'Traditional__AAMULLAVARHAIN@0': ('aamulla-varhain', 'Aamulla varhain (Early in the Morning)', 'Finnish folk song', 'folk', 5, 96),
 'Traditional__Greensleaves@0': ('greensleeves', 'Greensleeves', 'Traditional English', 'folk', 6, 100),
 'Traditional__SINIVALKOINEN@0': ('sininen-valkoinen', 'Taivas on sininen ja valkoinen', 'Finnish folk song', 'folk', 5, 96),
 'Traditional__StColumba@0': ('st-columba', 'St Columba (hymn tune)', 'Traditional Irish', 'hymn', 6, 84),
 'Traditional__crusaders_hymn@0': ('crusaders-hymn', "Fairest Lord Jesus (Crusader's Hymn)", 'Silesian folk song, arr. R. S. Willis', 'hymn', 7, 60),
 'Traditional__first_noel@0': ('first-noel', 'The First Nowell', 'Traditional English carol', 'carol', 6, 100),
 'Traditional__greensleeves@0': ('greensleeves-hymn', 'What Child Is This (Greensleeves, four-part)', 'Traditional English', 'carol', 7, 56),
 'Traditional__soldiers-joy@0': ('soldiers-joy', "Soldier's Joy", 'Traditional fiddle tune', 'folk', 7, 100),
 'Traditional__terra_beata@0': None,  # 1915 arrangement; keep the library to clearly old material
 'Traditional__tryggare_kan_ingen_vara@0': ('tryggare', 'Children of the Heavenly Father (Tryggare kan ingen vara)', 'Swedish folk melody, arr. O. Ahnfelt', 'hymn', 6, 84),
 'Traditional__veniemma@0': ('veni-emmanuel', 'O Come, O Come, Emmanuel', '15th-century French, arr. T. Helmore', 'carol', 7, 72),
}
for n in [x for x in range(1, 20) if x not in (9, 12)]:  # 9 and 12 failed the library check
    T['CzernyC__Op_821__Czerny_Op_821_No_%03d@0' % n] = ('czerny-821-%d' % n, 'Eight-Measure Exercise No. %d, Op. 821' % n, 'Carl Czerny', 'study', 7, 100)
KEYFIX = {'bach-anh119': 'Gm'}

def esc(s): return s.replace('\\', '\\\\').replace("'", "\\'")

def main(dst):
    out = ['// Generated by a script from the Mutopia Project LilyPond sources (only files their typesetters placed in the',
           '// public domain). Do not edit by hand: re-run the converter. See library.ts for how each entry is checked.',
           "import type { PdEntry } from './library';", '', 'export const PD_PIECES: PdEntry[] = [']
    seen = set()
    for f, meta in T.items():
        if meta is None: continue
        try: d = json.load(open(OUT + f + '.json'))
        except FileNotFoundError: continue
        if 'error' in d: continue
        pid, title, comp, style, level, tdef = meta
        if pid in seen: continue
        seen.add(pid)
        t = d['time']; unit = 1.5 if t[1] == 8 and t[0] % 3 == 0 else 2 if t[1] == 2 else 1
        tempo = tdef
        key = KEYFIX.get(pid, d['key'])
        path = f.split('@')[0].replace('__', '/')
        dirpath = '/'.join(path.split('/'))
        notes = 'Converted by script from the Mutopia Project edition'
        src_h = d['header'].get('source')
        if src_h: notes += ' (typeset from: %s)' % src_h
        notes += '. Bar lengths, range and key checked by the library test.'
        if 'voice notes dropped' in d['warn']: notes += ' Where inner voices move separately, only notes that start with the main voice are kept.'
        if d['lead']: notes += ' Starts with a pickup.'
        rh = d['staves'][0]; lh = d['staves'][1] if len(d['staves']) > 1 else None
        clefs = d['clefs']
        out.append("  { id: '%s', title: '%s', composer: '%s', style: '%s', level: %d, key: '%s', time: [%d, %d], tempo: %d, source: '%s', notes: '%s',%s\n    rh: '%s',%s },"
                   % (pid, esc(title), esc(comp), style, level, key, t[0], t[1], tempo, BASE + dirpath, esc(notes),
                      (" clefs: ['%s', '%s']," % tuple(clefs)) if len(clefs) == 2 and clefs != ['treble', 'bass'] else (" clefs: ['%s']," % clefs[0]) if len(clefs) == 1 and clefs[0] != 'treble' else '',
                      rh, ("\n    lh: '%s'," % lh) if lh else ''))
    out.append('];')
    open(dst, 'w').write('\n'.join(out) + '\n')
    print(len(seen), 'pieces')

main(sys.argv[2])
