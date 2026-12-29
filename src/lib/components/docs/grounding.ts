import { LEGAL_SOURCES, type LegalSourceKey } from './sources.js';

export interface GroundingSource {
  key: string;
  label: string;
  href: string;
  quote?: string | undefined;
}

export type GroundingLinkVariant =
  | 'inlineCitation'
  | 'sourceTile'
  | 'inlineText';

/** Sources only the docs pages cite, next to the shared legal registry. */
const DOCS_ONLY_SOURCES = [
  {
    key: 'trading7',
    label: 'Ustawa o obrocie instrumentami finansowymi, art. 7',
    href: 'https://lexlege.pb.pl/ustawa-o-obrocie-instrumentami-finansowymi/art-7',
  },
  {
    key: 'du2026-1098',
    label: 'Dz.U. 2026 poz. 1098 - ustawa o OKI',
    href: 'https://isap.sejm.gov.pl/isap.nsf/DocDetails.xsp?id=WDU20260001098',
  },
  {
    key: 'du2026-1585',
    label: 'Dz.U. 2026 poz. 1585 - zmiany w PIT od 2027 roku',
    href: 'https://isap.sejm.gov.pl/isap.nsf/DocDetails.xsp?id=WDU20260001585',
  },
  {
    key: 'kis706572',
    label: 'KIS 0114-KDIP3-1.4011.572.2026.1.MS2 (26.08.2026)',
    href: 'https://eureka.mf.gov.pl/informacje/podglad/706572',
  },
  {
    key: 'kis721570',
    label: 'KIS 0114-KDIP3-1.4011.935.2026.3.PT (19.11.2026)',
    href: 'https://eureka.mf.gov.pl/informacje/podglad/721570',
  },
  {
    key: 'mfPit38Guide',
    label: 'MF - PIT-38 za 2025 rok (Twój e-PIT)',
    href: 'https://podatki.gov.pl/twoj-e-pit-rozlicz-roczny-pit-online/pit-38-za-2025-rok',
  },
  {
    key: 'pitzgForm',
    label: 'MF - PIT/ZG',
    href: 'https://www.gov.pl/web/finanse/pitzg',
  },
  {
    key: 'oecdModel',
    label: 'OECD Model Tax Convention',
    href: 'https://www.oecd.org/en/topics/sub-issues/tax-treaties/model-tax-convention-on-income-and-on-capital.html',
  },
  {
    key: 'ibkrFees',
    label: 'IBKR - Other Fees',
    href: 'https://www.interactivebrokers.com/en/pricing/other-fees.php',
  },
  {
    key: 'irsW8ben',
    label: 'IRS - About Form W-8 BEN',
    href: 'https://www.irs.gov/forms-pubs/about-form-w-8-ben',
  },
  {
    key: 'irsInstructions',
    label: 'IRS - Instructions for Form W-8BEN',
    href: 'https://www.irs.gov/instructions/iw8ben',
  },
  {
    key: 'irsTreaty',
    label: 'IRS - Claiming tax treaty benefits',
    href: 'https://www.irs.gov/individuals/international-taxpayers/claiming-tax-treaty-benefits',
  },
] as const satisfies readonly GroundingSource[];

export type DocsSourceKey =
  | LegalSourceKey
  | (typeof DOCS_ONLY_SOURCES)[number]['key'];

/** Verbatim quotes, each read in the linked source. */
const QUOTES: Partial<Record<DocsSourceKey, string>> = {
  art9: '„nie może przekroczyć 50% wysokości tej straty”',
  art11a:
    '„z ostatniego dnia roboczego poprzedzającego dzień uzyskania przychodu”',
  art17: '„powstaje w momencie przeniesienia na nabywcę własności”',
  art30a:
    '„z dywidend i innych przychodów z tytułu udziału w zyskach osób prawnych”',
  art30b: '„podatek dochodowy wynosi 19% uzyskanego dochodu”',
  art30h: '„nadwyżka ponad 1 000 000 zł”',
  art45: '„do dnia 30 kwietnia roku następującego po roku podatkowym”',
  art45c: '„w wysokości nieprzekraczającej 1,5% podatku należnego”',
  op63: '„zaokrągla się do pełnych złotych”',
  op81: '„składa się wraz z pisemnym uzasadnieniem przyczyn korekty”',
  trading7:
    '„przenosi te papiery z chwilą dokonania odpowiedniego zapisu na rachunku”',
  mfPit38Editions: '„PIT-38 (18) za 2025 r. i za 2026 r.”',
  kis698271:
    '„Stosuje się tę zasadę odrębnie do każdego rachunku inwestycyjnego”',
  irsInstructions: '“claim a reduced rate of, or exemption from, withholding”',
};

/** Sources of one docs page, in citation-number order, with their quotes. */
export function docsSources(args: {
  keys: readonly DocsSourceKey[];
}): GroundingSource[] {
  const all: readonly (GroundingSource & { key: DocsSourceKey })[] = [
    ...LEGAL_SOURCES,
    ...DOCS_ONLY_SOURCES,
  ];
  return args.keys.flatMap((key) =>
    all
      .filter((source) => source.key === key)
      .map((source) => ({ ...source, quote: QUOTES[key] })),
  );
}
