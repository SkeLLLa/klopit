import type { GroundingSource } from './grounding.js';

export type LegalSourceKind =
  | 'statute'
  | 'ruling'
  | 'guidance'
  /** A judgment read at a secondary publisher, not at the court's own portal. */
  | 'court-secondary';

export interface LegalSource extends GroundingSource {
  kind: LegalSourceKind;
}

/**
 * Legal sources shared by the app and docs pages. Labels are official Polish
 * names and are not translated. KIS keys carry the Eureka document id; rulings
 * read elsewhere carry their case number.
 */
export const LEGAL_SOURCES = [
  {
    key: 'art9',
    kind: 'statute',
    label: 'Ustawa o PIT, art. 9',
    href: 'https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-9',
  },
  {
    key: 'art11a',
    kind: 'statute',
    label: 'Ustawa o PIT, art. 11a',
    href: 'https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-11a',
  },
  {
    key: 'art17',
    kind: 'statute',
    label: 'Ustawa o PIT, art. 17',
    href: 'https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-17',
  },
  {
    key: 'art22',
    kind: 'statute',
    label: 'Ustawa o PIT, art. 22',
    href: 'https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-22',
  },
  {
    key: 'art23',
    kind: 'statute',
    label: 'Ustawa o PIT, art. 23',
    href: 'https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-23',
  },
  {
    key: 'art24',
    kind: 'statute',
    label: 'Ustawa o PIT, art. 24',
    href: 'https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-24',
  },
  {
    key: 'art30a',
    kind: 'statute',
    label: 'Ustawa o PIT, art. 30a',
    href: 'https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-30a',
  },
  {
    key: 'art30b',
    kind: 'statute',
    label: 'Ustawa o PIT, art. 30b',
    href: 'https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-30b',
  },
  {
    key: 'art30h',
    kind: 'statute',
    label: 'Ustawa o PIT, art. 30h',
    href: 'https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-30h',
  },
  {
    key: 'art45',
    kind: 'statute',
    label: 'Ustawa o PIT, art. 45',
    href: 'https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-45',
  },
  {
    key: 'art45c',
    kind: 'statute',
    label: 'Ustawa o PIT, art. 45c',
    href: 'https://lexlege.pb.pl/ustawa-o-podatku-dochodowym-od-osob-fizycznych/art-45c',
  },
  {
    key: 'op12',
    kind: 'statute',
    label: 'Ordynacja podatkowa, art. 12',
    href: 'https://lexlege.pb.pl/ordynacja-podatkowa/art-12',
  },
  {
    key: 'op63',
    kind: 'statute',
    label: 'Ordynacja podatkowa, art. 63',
    href: 'https://lexlege.pb.pl/ordynacja-podatkowa/art-63',
  },
  {
    key: 'op81',
    kind: 'statute',
    label: 'Ordynacja podatkowa, art. 81',
    href: 'https://lexlege.pb.pl/ordynacja-podatkowa/art-81',
  },
  {
    key: 'eu2025-2075',
    kind: 'statute',
    label:
      'Rozporządzenie (UE) 2025/2075 - cykl rozliczeniowy T+1 od 11.10.2027',
    href: 'https://eur-lex.europa.eu/eli/reg/2025/2075/oj',
  },
  {
    key: 'du2018-2244',
    kind: 'statute',
    label: 'Dz.U. 2018 poz. 2244 - ustawa z 9.11.2018, art. 38 ust. 1',
    href: 'https://api.sejm.gov.pl/eli/acts/DU/2018/2244/text.pdf',
  },
  {
    key: 'mfBrochure2026',
    kind: 'guidance',
    label: 'MF - broszura do PIT-38 za 2026 rok',
    href: 'https://podatki-arch.mf.gov.pl/media/11108/broszura-do-pit-38-za-2026-r-do-publikacji.pdf',
  },
  {
    key: 'mfForms',
    kind: 'guidance',
    label: 'MF - formularze PIT',
    href: 'https://podatki.gov.pl/podatki-osobiste/pit/formularze-pit',
  },
  {
    key: 'mfPit38Editions',
    kind: 'guidance',
    label: 'MF - PIT-38, wersje formularza według lat',
    href: 'https://www.gov.pl/web/finanse/pit-38',
  },
  {
    key: 'mfTreaties',
    kind: 'guidance',
    label: 'MF - wykaz umów o unikaniu podwójnego opodatkowania',
    href: 'https://podatki.gov.pl/podatkowa-wspolpraca-miedzynarodowa/wykaz-umow-o-unikaniu-podwojnego-opodatkowania',
  },
  {
    key: 'mfLosses',
    kind: 'guidance',
    label: 'MF - odliczenie straty',
    href: 'https://podatki.gov.pl/ulgi-i-odliczenia/odliczenie-straty-pit',
  },
  {
    key: 'kis716620',
    kind: 'ruling',
    label: 'KIS 0113-KDIPT2-3.4011.582.2026.1.JŚ (22.10.2026)',
    href: 'https://eureka.mf.gov.pl/informacje/podglad/716620',
  },
  {
    key: 'kis588488',
    kind: 'ruling',
    label: 'KIS 0112-KDIL2-1.4011.351.2024.1.JK (04.06.2024)',
    href: 'https://eureka.mf.gov.pl/informacje/podglad/588488',
  },
  {
    key: 'kis1149-2023',
    kind: 'ruling',
    label: 'KIS 0114-KDIP3-1.4011.1149.2023.1.AK (29.03.2024) - Inforlex',
    href: 'https://www.inforlex.pl/dok/tresc,FOB0000000000006577324,x.html',
  },
  {
    key: 'kis709525',
    kind: 'ruling',
    label: 'KIS 0114-KDIP3-1.4011.721.2026.2.PT (09.2026)',
    href: 'https://eureka.mf.gov.pl/informacje/podglad/709525',
  },
  {
    key: 'kis107-2025',
    kind: 'ruling',
    label: 'KIS 0111-KDIB2-1.4010.107.2025.1.AR (30.05.2025, CIT) - Inforlex',
    href: 'https://www.inforlex.pl/dok/tresc,FOB0000000000006969135,x.html',
  },
  {
    key: 'kis574003',
    kind: 'ruling',
    label: 'KIS 0113-KDIPT2-3.4011.763.2023.1.IR (15.12.2023)',
    href: 'https://eureka.mf.gov.pl/informacje/podglad/574003',
  },
  {
    key: 'kis666421',
    kind: 'ruling',
    label: 'KIS 0114-KDIP3-1.4011.876.2021.9.MK1 (06.11.2025)',
    href: 'https://eureka.mf.gov.pl/informacje/podglad/666421',
  },
  {
    key: 'kis715021',
    kind: 'ruling',
    label: 'KIS 0112-KDWL.4011.203.2026.1.JK (19.10.2026)',
    href: 'https://eureka.mf.gov.pl/informacje/podglad/715021',
  },
  {
    key: 'kis718309',
    kind: 'ruling',
    label: 'KIS 0114-KDIP3-1.4011.873.2026.1.PT (02.11.2026)',
    href: 'https://eureka.mf.gov.pl/informacje/podglad/718309',
  },
  {
    key: 'kis718771',
    kind: 'ruling',
    label: 'KIS 0112-KDWL.4011.240.2026.1.JK (10.11.2026)',
    href: 'https://eureka.mf.gov.pl/informacje/podglad/718771',
  },
  {
    key: 'kis702679',
    kind: 'ruling',
    label: 'KIS 0113-KDIPT2-3.4011.409.2026.1.SJ (24.07.2026)',
    href: 'https://eureka.mf.gov.pl/informacje/podglad/702679',
  },
  {
    key: 'kis496960',
    kind: 'ruling',
    label: 'KIS 0112-KDIL2-1.4011.88.2022.2.AMN (24.06.2022)',
    href: 'https://eureka.mf.gov.pl/informacje/podglad/496960',
  },
  {
    key: 'kis698271',
    kind: 'ruling',
    label: 'KIS 0112-KDIL2-1.4011.592.2026.1.JK (25.06.2026)',
    href: 'https://eureka.mf.gov.pl/informacje/podglad/698271',
  },
  {
    key: 'kis2-2025',
    kind: 'ruling',
    label: 'KIS 0112-KDWL.4011.2.2025.1.TW (15.05.2025) - Inforlex',
    href: 'https://www.inforlex.pl/dok/tresc,FOB0000000000006951381,x.html',
  },
  {
    key: 'nsa1171-22',
    kind: 'court-secondary',
    label: 'NSA II FSK 1171/22 (28.02.2023) - odczyt w Inforlex',
    href: 'https://www.inforlex.pl/dok/tresc,NSA.2023.001.100009430,Wyrok-NSA-z-dnia-28-lutego-2023-r-sygn-II-FSK-1171-22.html',
  },
] as const satisfies readonly LegalSource[];

export type LegalSourceKey = (typeof LEGAL_SOURCES)[number]['key'];

/** Sources for one page, in the given order (which sets the citation numbers). */
export function pickLegalSources(args: {
  keys: readonly LegalSourceKey[];
}): LegalSource[] {
  return args.keys.flatMap((key) =>
    LEGAL_SOURCES.filter((source) => source.key === key),
  );
}
