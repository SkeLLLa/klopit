import { TREATY_DIVIDEND_RATE_MAP } from '../../../../core/tax/treaty-rates.js';
import { TAX_RATE } from '../../../../core/types.js';

import {
  docsSources,
  type DocsSourceKey,
} from '#lib/components/docs/grounding.js';
import { getLocale, type Locale } from '#lib/paraglide/runtime.js';

type SectionId =
  | 'rule'
  | 'rates'
  | 'missing'
  | 'withheld'
  | 'example'
  | 'up-to-19'
  | 'klopit';

interface Section {
  title: string;
  body: string[];
  items?: string[];
}

interface RatesTableContent {
  headers: [string, string, string];
  /** Limit of a treaty that applies only from a given year. */
  fromYear: (args: { rate: string; year: number; before: string }) => string;
  unverified: string;
  checkedTreaty: string;
  checkedPwc: string;
  uncheckedBefore: (year: number) => string;
}

interface TreatyRatesPageContent {
  metaTitle: string;
  metaDescription: string;
  pageTitle: string;
  h1: string;
  intro: string;
  sections: Record<SectionId, Section>;
  ratesTable: RatesTableContent;
  exampleTable: { headers: string[]; rows: string[][] };
  faqTitle: string;
  faqPairs: { q: string; a: string }[];
  relatedLinks: { label: string; href: string }[];
  sourcesTitle: string;
  disclaimer: string;
}

export interface TreatyRateRow {
  code: string;
  name: string;
  limit: string;
  /** Set when the rate was not checked against the treaty text. */
  unverified?: string | undefined;
  checked: string;
}

/**
 * Rates matched only to PwC Worldwide Tax Summaries, not to the treaty text.
 * The same list is in docs/HOW-IT-WORKS.md; a test compares the two.
 */
const PWC_ONLY = new Set(
  'BD DE ET GE IR IT KG KW LB MA MD ME MK NL PH SE SY TJ TR TW UZ ZW'.split(
    ' ',
  ),
);

/** First year of a newer treaty whose predecessor's rate was not checked. */
const UNCHECKED_BEFORE = new Map([
  ['GE', 2024],
  ['MY', 2024],
]);

const SOURCES = docsSources({
  keys: [
    'art30a',
    'mfTreaties',
    'kis709525',
    'kis574003',
    'nsa1171-22',
    'kis666421',
    'art45',
    'art11a',
    'irsInstructions',
    'pitzgForm',
  ],
});

/** Section order, with the sources of each paragraph and list item. */
const SECTIONS: {
  id: SectionId;
  body: DocsSourceKey[][];
  items?: DocsSourceKey[][];
}[] = [
  { id: 'rule', body: [['art30a', 'kis709525'], []] },
  { id: 'rates', body: [['mfTreaties'], []], items: [['art30a'], []] },
  {
    id: 'missing',
    body: [['art30a'], []],
    items: [[], [], ['mfTreaties']],
  },
  { id: 'withheld', body: [['irsInstructions'], ['art30a'], ['art45']] },
  { id: 'example', body: [[], []] },
  {
    id: 'up-to-19',
    body: [
      ['art30a', 'nsa1171-22', 'kis666421'],
      ['kis574003', 'kis709525'],
      [],
    ],
  },
  { id: 'klopit', body: [[]], items: [[], [], []] },
];

const contentByLocale: Record<Locale, TreatyRatesPageContent> = {
  en: {
    metaTitle: 'Foreign dividend tax credit in PIT-38 by country | kloPIT',
    metaDescription:
      'How much foreign dividend tax you can credit in PIT-38: a table of treaty limits by country, the 19% limit without a treaty rate, and an example in PLN.',
    pageTitle: 'Dividend tax credit by country',
    h1: 'How much foreign dividend tax can you credit in Poland?',
    intro:
      'Poland taxes foreign dividends at 19% and lets you deduct the tax paid abroad. The safe limit is the rate in the tax treaty with the company’s country: 15% for the US, 10% for the UK, and 19% where no treaty rate applies. You never credit more than was actually withheld.',
    sections: {
      'rule': {
        title: 'How is the credit calculated?',
        body: [
          'Take the lowest of three amounts: the tax withheld abroad, the dividend multiplied by the treaty rate, and 19% of the dividend. Subtract it from the Polish 19% tax and pay the difference with PIT-38. This is how the tax authority (KIS) reads the law; the courts have also accepted a limit of 19% whatever the treaty says.',
          'The limit applies to each dividend separately. Tax withheld above the limit on one dividend does not reduce the tax on another. It can usually be reclaimed from the foreign tax authority.',
        ],
      },
      'rates': {
        title: 'What is the limit for each country?',
        body: [
          'The table is built from the rates kloPIT calculates with. They are the treaty rates for ordinary individual investors. The lower rates that treaties give to large, mostly corporate, shareholdings are left out.',
          'Rates marked “unverified” were compared only with PwC Worldwide Tax Summaries, because the Ministry of Finance publishes those treaties as scans. Check the treaty text before you rely on them. The other rates were checked against the treaty texts in December 2026.',
        ],
        items: [
          'Thailand: the treaty allows 20%, but the credit still stops at the Polish 19%. For Greece the treaty rate itself is 19%.',
          'Georgia and Malaysia: the table shows the new treaties, which apply from 2024. We did not check the earlier rates. kloPIT uses the same figures for earlier years, so check the previous treaty for dividends paid before 2024.',
        ],
      },
      'missing': {
        title: 'What if a country is not in the table?',
        body: [
          'The limit is then 19% of the dividend, because no treaty rate lowers it. You still credit only the tax actually paid.',
          'Some countries that signed a treaty with Poland are left out on purpose:',
        ],
        items: [
          'Pakistan: in our reading of art. 10 of the treaty, the limits cover only companies that hold at least a third of the payer. An individual has no percentage limit.',
          'Malta: in our reading of art. 10, the 10% rate limits only Polish tax. Maltese tax is limited by the tax on the company’s profits, not by a percentage of the dividend.',
          'Algeria, Nigeria, Uruguay and Zambia: the treaties were signed but never entered into force.',
        ],
      },
      'withheld': {
        title: 'Is this the rate the foreign country withholds?',
        body: [
          'No. The table shows how much Poland lets you credit, not how much will be taken from your dividend. A country can withhold more or less than that. The US takes 30% by default and 15% once your broker has a valid W-8BEN.',
          'If less than the limit was withheld, you credit the amount withheld. If nothing was withheld, there is nothing to credit and you pay the full 19% in Poland.',
          'If you later get back tax that you credited in Poland, add it back in the return for the year of the refund (art. 45 ust. 3a).',
        ],
      },
      'example': {
        title: 'How much do you pay on PLN 1,000 from the US?',
        body: [
          'A US company paid a dividend of PLN 1,000 and PLN 300 was withheld, because the broker had no valid W-8BEN. All amounts are already converted to PLN.',
          'With the treaty limit, half of the US tax does not reduce the tax in Poland. That PLN 150 has to be reclaimed from the IRS.',
        ],
      },
      'up-to-19': {
        title: 'Can you credit up to 19% whatever the treaty says?',
        body: [
          'It is possible but disputed. Art. 30a ust. 9 of the PIT Act sets only the 19% limit and does not mention the treaty rate. The Supreme Administrative Court (NSA) followed this wording in judgment II FSK 1171/22 of 28 February 2023, and KIS accepted it in one reissued ruling.',
          'In other cases KIS still applies the treaty rate, on the basis of art. 30a ust. 2. It did so in December 2023 and again in September 2026. A judgment or ruling protects only the person it was issued for, so the 19% limit can end in a dispute.',
          'Payments in lieu of dividends, which you get while your shares are lent out, keep the treaty limit in kloPIT, because the judgments do not concern them.',
        ],
      },
      'klopit': {
        title: 'How does kloPIT apply these limits?',
        body: [
          'kloPIT picks the limit from the source country and the year of payment. The treaty limit is the default. To use 19%, change “Limit of the foreign dividend tax credit” on the Settings page; the choice is separate for each session.',
        ],
        items: [
          'The country comes from the ISIN or, for an ADR, from the issuer country in the IBKR statement. You can correct it under Country Mapping on the Data page.',
          'For a payment in lieu, the country is the state that withheld the tax. Country Mapping does not change it.',
          'If the country is unknown, up to 19% is credited, which may be too much. kloPIT shows a notice asking you to set the country.',
        ],
      },
    },
    ratesTable: {
      headers: ['Country', 'Credit limit', 'Checked against'],
      fromYear: ({ rate, year, before }) =>
        `${rate} for dividends paid from ${String(year)}, ${before} before`,
      unverified: 'unverified',
      checkedTreaty: 'Treaty text',
      checkedPwc: 'PwC only, not the treaty text',
      uncheckedBefore: (year) => `years before ${String(year)} not checked`,
    },
    exampleTable: {
      headers: ['Amount', 'Treaty limit, 15%', '19% limit'],
      rows: [
        ['Dividend', '1,000 PLN', '1,000 PLN'],
        ['Tax withheld in the US', '300 PLN', '300 PLN'],
        ['Polish tax, 19% (poz. 47)', '190 PLN', '190 PLN'],
        ['Credit (poz. 48)', '150 PLN', '190 PLN'],
        ['To pay in Poland (poz. 49)', '40 PLN', '0 PLN'],
        ['US tax not credited', '150 PLN', '110 PLN'],
      ],
    },
    faqTitle: 'Frequently asked questions',
    faqPairs: [
      {
        q: 'Which country’s limit applies to an ADR?',
        a: 'The country of the company that pays the dividend, not the country of the exchange where the ADR trades. For an ADR of a Japanese company bought in New York, the limit is 10%, not the 15% for the US.',
      },
      {
        q: 'Do I need PIT/ZG for foreign dividends?',
        a: 'No. Foreign dividends and the credit go into section G of PIT-38. PIT/ZG has no field for them, whatever the country.',
      },
      {
        q: 'Which NBP rate converts the tax withheld abroad?',
        a: 'The average NBP rate from the last business day before the day the tax was withheld. If the tax was taken on the day the dividend was paid, both amounts have the same rate.',
      },
    ],
    relatedLinks: [
      {
        label: 'US dividends: 15% or 19%?',
        href: '/docs/dividends/us-15-or-19',
      },
      { label: 'W-8BEN in IBKR', href: '/docs/ibkr/w8ben' },
      { label: 'Enter dividends and countries', href: '/data' },
      { label: 'Choose the credit limit', href: '/settings' },
    ],
    sourcesTitle: 'Sources',
    disclaimer:
      'Educational summary, not tax advice. If a lot depends on the limit, ask for an individual KIS ruling or consult a tax adviser.',
  },
  pl: {
    metaTitle: 'Stawki UPO dla dywidend: ile odliczysz w PIT-38? | kloPIT',
    metaDescription:
      'Ile podatku od zagranicznej dywidendy odliczysz w PIT-38: tabela limitów z umów podatkowych według krajów, limit 19% bez stawki z umowy i przykład liczbowy.',
    pageTitle: 'Odliczenie podatku od dywidend według krajów',
    h1: 'Ile podatku od zagranicznej dywidendy odliczysz w Polsce?',
    intro:
      'Dywidendy zagraniczne są w Polsce opodatkowane stawką 19%, a podatek zapłacony za granicą możesz odliczyć. Bezpieczny limit to stawka z umowy podatkowej (UPO) z krajem spółki: 15% dla USA, 10% dla Wielkiej Brytanii, a 19% tam, gdzie nie ma stawki z umowy. Nigdy nie odliczysz więcej, niż faktycznie pobrano.',
    sections: {
      'rule': {
        title: 'Jak obliczyć odliczenie?',
        body: [
          'Wybierz najniższą z trzech kwot: podatek pobrany za granicą, dywidendę pomnożoną przez stawkę z umowy oraz 19% dywidendy. Odejmij ją od polskiego podatku 19%, a różnicę zapłać na podstawie PIT-38. Tak rozumie przepisy Krajowa Informacja Skarbowa (KIS); sądy dopuszczały też limit 19% niezależnie od umowy.',
          'Limit dotyczy każdej dywidendy osobno. Podatek pobrany ponad limit od jednej dywidendy nie zmniejsza podatku od innej. Zwykle można go odzyskać od zagranicznego urzędu skarbowego.',
        ],
      },
      'rates': {
        title: 'Jaki limit obowiązuje dla poszczególnych krajów?',
        body: [
          'Tabela powstaje ze stawek, którymi liczy kloPIT. Są to stawki z umów dla zwykłych inwestorów indywidualnych. Pominęliśmy niższe stawki, które umowy przewidują przy dużych udziałach, głównie dla spółek.',
          'Stawki z oznaczeniem „niepotwierdzona” porównaliśmy tylko z opracowaniem PwC Worldwide Tax Summaries, bo Ministerstwo Finansów publikuje te umowy jako skany. Zanim na nich polegasz, sprawdź tekst umowy. Pozostałe stawki sprawdziliśmy z tekstami umów w grudniu 2026.',
        ],
        items: [
          'Tajlandia: umowa pozwala na 20%, ale odliczenie i tak kończy się na polskich 19%. W przypadku Grecji sama stawka z umowy wynosi 19%.',
          'Gruzja i Malezja: tabela pokazuje stawki z nowych umów, stosowanych od 2024 roku. Wcześniejszych stawek nie sprawdziliśmy. kloPIT stosuje te same wartości także do wcześniejszych lat, więc przy dywidendach wypłaconych przed 2024 rokiem sprawdź poprzednią umowę.',
        ],
      },
      'missing': {
        title: 'Co, jeśli kraju nie ma w tabeli?',
        body: [
          'Limit wynosi wtedy 19% dywidendy, bo nie obniża go żadna stawka z umowy. Nadal odliczasz tylko podatek faktycznie zapłacony.',
          'Niektóre kraje, które podpisały umowę z Polską, pominęliśmy celowo:',
        ],
        items: [
          'Pakistan: według naszego odczytania art. 10 umowy limity dotyczą tylko spółek, które mają co najmniej jedną trzecią udziałów w wypłacającym. Osoby fizycznej nie obejmuje żaden limit procentowy.',
          'Malta: według naszego odczytania art. 10 stawka 10% ogranicza tylko podatek polski. Podatek maltański jest ograniczony podatkiem od zysków spółki, a nie procentem dywidendy.',
          'Algieria, Nigeria, Urugwaj i Zambia: umowy podpisano, ale nigdy nie weszły w życie.',
        ],
      },
      'withheld': {
        title: 'Czy tyle podatku pobiera zagraniczne państwo?',
        body: [
          'Nie. Tabela pokazuje, ile możesz odliczyć w Polsce, a nie ile zostanie pobrane z dywidendy. Państwo może pobrać więcej lub mniej. USA pobierają domyślnie 30%, a 15% dopiero wtedy, gdy broker ma ważny formularz W-8BEN.',
          'Jeśli pobrano mniej, niż wynosi limit, odliczasz kwotę pobraną. Jeśli nie pobrano nic, nie ma czego odliczyć i płacisz w Polsce pełne 19%.',
          'Jeśli później odzyskasz podatek odliczony w Polsce, dolicz go w zeznaniu za rok, w którym otrzymasz zwrot (art. 45 ust. 3a).',
        ],
      },
      'example': {
        title: 'Ile zapłacisz od 1000 zł dywidendy z USA?',
        body: [
          'Spółka z USA wypłaciła 1000 zł dywidendy i pobrano od niej 300 zł podatku, bo broker nie miał ważnego formularza W-8BEN. Wszystkie kwoty są już przeliczone na złote.',
          'Przy limicie z umowy połowa amerykańskiego podatku nie zmniejsza podatku w Polsce. O zwrot tych 150 zł trzeba wystąpić do IRS.',
        ],
      },
      'up-to-19': {
        title: 'Czy można odliczyć do 19% niezależnie od umowy?',
        body: [
          'Można, ale jest to sporne. Art. 30a ust. 9 ustawy o PIT określa tylko limit 19% i nie wspomina o stawce z umowy. Naczelny Sąd Administracyjny (NSA) oparł się na tym brzmieniu w wyroku II FSK 1171/22 z 28 lutego 2023, a KIS przyjęła je w jednej ponownie wydanej interpretacji.',
          'W innych sprawach KIS nadal stosuje stawkę z umowy, powołując się na art. 30a ust. 2. Tak było w grudniu 2023 i ponownie we wrześniu 2026. Wyrok lub interpretacja chroni tylko osobę, której dotyczy, więc limit 19% może skończyć się sporem.',
          'Płatności zastępujące dywidendę (payment in lieu), otrzymywane za okres pożyczenia akcji, zachowują w kloPIT limit z umowy, bo wyroki ich nie dotyczą.',
        ],
      },
      'klopit': {
        title: 'Jak kloPIT stosuje te limity?',
        body: [
          'kloPIT dobiera limit według kraju źródła i roku wypłaty. Domyślnie obowiązuje limit z umowy. Aby stosować 19%, zmień „Limit odliczenia podatku zagranicznego od dywidend” na stronie Ustawienia; wybór jest osobny dla każdej sesji.',
        ],
        items: [
          'Kraj wynika z numeru ISIN, a w przypadku ADR z kraju emitenta podanego w wyciągu IBKR. Możesz go poprawić w sekcji Mapowanie krajów na stronie Dane.',
          'Dla płatności zastępującej dywidendę krajem jest państwo, które pobrało podatek. Mapowanie krajów tego nie zmienia.',
          'Jeśli kraj jest nieznany, odliczane jest do 19%, co może być kwotą za wysoką. kloPIT pokazuje wtedy uwagę z prośbą o ustawienie kraju.',
        ],
      },
    },
    ratesTable: {
      headers: ['Kraj', 'Limit odliczenia', 'Sprawdzono z'],
      fromYear: ({ rate, year, before }) =>
        `${rate} dla dywidend wypłaconych od ${String(year)} roku, wcześniej ${before}`,
      unverified: 'niepotwierdzona',
      checkedTreaty: 'Tekst umowy',
      checkedPwc: 'Tylko PwC, bez tekstu umowy',
      uncheckedBefore: (year) => `lat przed ${String(year)} nie sprawdzono`,
    },
    exampleTable: {
      headers: ['Kwota', 'Limit z umowy, 15%', 'Limit 19%'],
      rows: [
        ['Dywidenda', '1000 zł', '1000 zł'],
        ['Podatek pobrany w USA', '300 zł', '300 zł'],
        ['Polski podatek 19% (poz. 47)', '190 zł', '190 zł'],
        ['Odliczenie (poz. 48)', '150 zł', '190 zł'],
        ['Do zapłaty w Polsce (poz. 49)', '40 zł', '0 zł'],
        ['Nieodliczony podatek z USA', '150 zł', '110 zł'],
      ],
    },
    faqTitle: 'Najczęstsze pytania',
    faqPairs: [
      {
        q: 'Limit którego kraju stosuje się do ADR?',
        a: 'Kraju spółki, która wypłaca dywidendę, a nie kraju giełdy, na której notowany jest ADR. Dla ADR japońskiej spółki kupionego w Nowym Jorku limit wynosi 10%, a nie 15% jak dla USA.',
      },
      {
        q: 'Czy do dywidend zagranicznych potrzebny jest PIT/ZG?',
        a: 'Nie. Dywidendy zagraniczne i odliczenie wykazujesz w sekcji G PIT-38. PIT/ZG nie ma dla nich pozycji, niezależnie od kraju.',
      },
      {
        q: 'Jakim kursem NBP przeliczyć podatek pobrany za granicą?',
        a: 'Średnim kursem NBP z ostatniego dnia roboczego przed dniem pobrania podatku. Jeśli podatek pobrano w dniu wypłaty dywidendy, obie kwoty mają ten sam kurs.',
      },
    ],
    relatedLinks: [
      {
        label: 'Dywidendy USA: 15% czy 19%?',
        href: '/docs/dividends/us-15-or-19',
      },
      { label: 'W-8BEN w IBKR', href: '/docs/ibkr/w8ben' },
      { label: 'Wpisz dywidendy i kraje', href: '/data' },
      { label: 'Wybierz limit odliczenia', href: '/settings' },
    ],
    sourcesTitle: 'Źródła',
    disclaimer:
      'Opracowanie edukacyjne, nie porada podatkowa. Jeśli od limitu zależy duża kwota, wystąp o interpretację indywidualną KIS lub skonsultuj się z doradcą podatkowym.',
  },
  uk: {
    metaTitle: 'Дивіденди в PIT-38: ліміти договорів за країнами | kloPIT',
    metaDescription:
      'Скільки іноземного податку з дивідендів зарахувати в PIT-38: таблиця лімітів за податковими договорами, 19% без ставки договору та приклад у злотих.',
    pageTitle: 'Зарахування податку з дивідендів за країнами',
    h1: 'Скільки іноземного податку з дивідендів можна зарахувати в Польщі?',
    intro:
      'Польща оподатковує іноземні дивіденди за ставкою 19% і дозволяє відняти податок, сплачений за кордоном. Безпечний ліміт дорівнює ставці податкового договору з країною компанії: 15% для США, 10% для Великої Британії та 19% там, де ставки договору немає. Зарахувати більше, ніж фактично утримано, не можна.',
    sections: {
      'rule': {
        title: 'Як обчислити суму зарахування?',
        body: [
          'Візьміть найменшу з трьох сум: податок, утриманий за кордоном, дивіденд, помножений на ставку договору, та 19% дивіденду. Відніміть її від польського податку 19%, а різницю сплатіть за PIT-38. Так закон тлумачить податковий орган (KIS); суди допускали й ліміт 19% незалежно від договору.',
          'Ліміт діє для кожного дивіденду окремо. Податок, утриманий понад ліміт з одного дивіденду, не зменшує податок з іншого. Зазвичай його можна повернути через іноземний податковий орган.',
        ],
      },
      'rates': {
        title: 'Який ліміт діє для кожної країни?',
        body: [
          'Таблицю створено зі ставок, за якими рахує kloPIT. Це ставки договорів для звичайних приватних інвесторів. Нижчі ставки, які договори передбачають для великих часток, переважно для компаній, тут не наведено.',
          'Ставки з позначкою «не підтверджено» ми звірили лише з оглядом PwC Worldwide Tax Summaries, бо Міністерство фінансів Польщі публікує ці договори як скани. Перш ніж покладатися на них, перевірте текст договору. Решту ставок звірено з текстами договорів у грудні 2026 року.',
        ],
        items: [
          'Таїланд: договір дозволяє 20%, але зарахування все одно обмежене польськими 19%. Для Греції сама ставка договору становить 19%.',
          'Грузія та Малайзія: у таблиці наведено ставки нових договорів, які застосовуються з 2024 року. Попередніх ставок ми не перевіряли. kloPIT використовує ті самі значення і для попередніх років, тому для дивідендів, виплачених до 2024 року, перевірте попередній договір.',
        ],
      },
      'missing': {
        title: 'Що робити, якщо країни немає в таблиці?',
        body: [
          'Тоді ліміт становить 19% дивіденду, бо його не знижує жодна ставка договору. Зараховується, як і завжди, лише фактично сплачений податок.',
          'Деякі країни, що підписали договір з Польщею, ми не включили навмисно:',
        ],
        items: [
          'Пакистан: за нашим тлумаченням ст. 10 договору, обмеження стосуються лише компаній, яким належить щонайменше третина компанії-платника. Для фізичної особи відсоткового ліміту немає.',
          'Мальта: за нашим тлумаченням ст. 10, ставка 10% обмежує лише польський податок. Мальтійський податок обмежено податком на прибуток компанії, а не відсотком від дивіденду.',
          'Алжир, Нігерія, Уругвай і Замбія: договори підписано, але вони так і не набрали чинності.',
        ],
      },
      'withheld': {
        title: 'Чи саме стільки утримує іноземна держава?',
        body: [
          'Ні. Таблиця показує, скільки можна зарахувати в Польщі, а не скільки утримають з дивіденду. Держава може утримати більше або менше. США типово утримують 30%, а 15% лише тоді, коли брокер має чинну форму W-8BEN.',
          'Якщо утримано менше за ліміт, зараховується утримана сума. Якщо не утримано нічого, зараховувати нема чого, і в Польщі ви сплачуєте повні 19%.',
          'Якщо згодом вам повернуть податок, зарахований у Польщі, додайте його в декларації за рік повернення (ст. 45 ч. 3a).',
        ],
      },
      'example': {
        title: 'Скільки сплатити з 1000 злотих дивідендів зі США?',
        body: [
          'Компанія зі США виплатила 1000 злотих дивідендів, з яких утримано 300 злотих податку, бо брокер не мав чинної форми W-8BEN. Усі суми вже перераховано у злоті.',
          'За ліміту договору половина американського податку не зменшує податок у Польщі. Ці 150 злотих потрібно повертати через IRS.',
        ],
      },
      'up-to-19': {
        title: 'Чи можна зарахувати до 19% незалежно від договору?',
        body: [
          'Можна, але це спірно. Ст. 30a ч. 9 закону про PIT встановлює лише ліміт 19% і не згадує ставку договору. Вищий адміністративний суд Польщі (NSA) спирався на це формулювання в рішенні II FSK 1171/22 від 28 лютого 2023, а KIS погодилася з ним в одній повторно виданій інтерпретації.',
          'В інших справах KIS і далі застосовує ставку договору, посилаючись на ст. 30a ч. 2. Так було у грудні 2023 і знову у вересні 2026. Рішення або інтерпретація захищає лише того, кого стосується, тому ліміт 19% може призвести до спору.',
          'Для виплат замість дивідендів (payment in lieu), які надходять, поки ваші акції позичено, у kloPIT діє ліміт договору, бо рішення суду їх не стосуються.',
        ],
      },
      'klopit': {
        title: 'Як kloPIT застосовує ці ліміти?',
        body: [
          'kloPIT обирає ліміт за країною джерела та роком виплати. Типово діє ліміт договору. Щоб застосувати 19%, змініть «Ліміт зарахування іноземного податку з дивідендів» на сторінці Налаштування; вибір окремий для кожної сесії.',
        ],
        items: [
          'Країна визначається за ISIN, а для ADR за країною емітента у звіті IBKR. Її можна виправити в розділі «Країни» на сторінці Дані.',
          'Для виплати замість дивіденду країною є держава, яка утримала податок. Розділ «Країни» цього не змінює.',
          'Якщо країна невідома, зараховується до 19%, і це може бути забагато. Тоді kloPIT показує зауваження з проханням вказати країну.',
        ],
      },
    },
    ratesTable: {
      headers: ['Країна', 'Ліміт зарахування', 'Звірено з'],
      fromYear: ({ rate, year, before }) =>
        `${rate} для дивідендів, виплачених з ${String(year)} року, раніше ${before}`,
      unverified: 'не підтверджено',
      checkedTreaty: 'Текст договору',
      checkedPwc: 'Лише PwC, без тексту договору',
      uncheckedBefore: (year) => `роки до ${String(year)} не перевірено`,
    },
    exampleTable: {
      headers: ['Сума', 'Ліміт договору, 15%', 'Ліміт 19%'],
      rows: [
        ['Дивіденд', '1000 PLN', '1000 PLN'],
        ['Податок, утриманий у США', '300 PLN', '300 PLN'],
        ['Польський податок 19% (поз. 47)', '190 PLN', '190 PLN'],
        ['Зарахування (поз. 48)', '150 PLN', '190 PLN'],
        ['До сплати в Польщі (поз. 49)', '40 PLN', '0 PLN'],
        ['Незарахований податок США', '150 PLN', '110 PLN'],
      ],
    },
    faqTitle: 'Поширені запитання',
    faqPairs: [
      {
        q: 'Ліміт якої країни діє для ADR?',
        a: 'Країни компанії, яка виплачує дивіденд, а не країни біржі, де торгується ADR. Якщо купити в Нью-Йорку ADR японської компанії, ліміт становить 10%, а не 15%, як для США.',
      },
      {
        q: 'Чи потрібен PIT/ZG для іноземних дивідендів?',
        a: 'Ні. Іноземні дивіденди та зарахування вказуються в секції G PIT-38. У PIT/ZG для них немає позицій, незалежно від країни.',
      },
      {
        q: 'За яким курсом NBP перерахувати податок, утриманий за кордоном?',
        a: 'За середнім курсом NBP з останнього робочого дня перед днем утримання податку. Якщо податок утримано в день виплати дивіденду, обидві суми мають однаковий курс.',
      },
    ],
    relatedLinks: [
      {
        label: 'Дивіденди США: 15% чи 19%?',
        href: '/docs/dividends/us-15-or-19',
      },
      { label: 'W-8BEN в IBKR', href: '/docs/ibkr/w8ben' },
      { label: 'Ввести дивіденди та країни', href: '/data' },
      { label: 'Обрати ліміт зарахування', href: '/settings' },
    ],
    sourcesTitle: 'Джерела',
    disclaimer:
      'Освітній огляд, а не податкова консультація. Якщо від ліміту залежить значна сума, зверніться по індивідуальну інтерпретацію KIS або до податкового консультанта.',
  },
};

const percent = (rate: number) => `${String(Math.round(rate * 100))}%`;

/** One row per entry of the map the calculation uses, sorted by country name. */
function rateRows(args: {
  locale: Locale;
  table: RatesTableContent;
}): TreatyRateRow[] {
  const { locale, table } = args;
  const names = new Intl.DisplayNames([locale], { type: 'region' });
  return [...TREATY_DIVIDEND_RATE_MAP]
    .map(([code, { rate, fromYear }]) => {
      const pwcOnly = PWC_ONLY.has(code);
      const newSince = UNCHECKED_BEFORE.get(code);
      const checked = pwcOnly ? table.checkedPwc : table.checkedTreaty;
      return {
        code,
        name: names.of(code) ?? code,
        limit:
          fromYear === undefined
            ? percent(rate)
            : table.fromYear({
                rate: percent(rate),
                year: fromYear,
                before: percent(TAX_RATE),
              }),
        unverified: pwcOnly ? table.unverified : undefined,
        checked:
          newSince === undefined
            ? checked
            : `${checked}; ${table.uncheckedBefore(newSince)}`,
      };
    })
    .toSorted((a, b) => a.name.localeCompare(b.name, locale));
}

export const load = () => {
  const locale = getLocale();
  const content = contentByLocale[locale];

  return {
    content: {
      ...content,
      // `load` data must not hold the label functions.
      ratesTable: {
        headers: content.ratesTable.headers,
        rows: rateRows({ locale, table: content.ratesTable }),
      },
    },
    sources: SOURCES,
    sections: SECTIONS,
    meta: {
      title: content.metaTitle,
      description: content.metaDescription,
      ogType: 'article',
      datePublished: '2026-12-29',
      dateModified: '2026-12-29',
      jsonLd: [
        {
          '@type': 'FAQPage',
          'mainEntity': content.faqPairs.map((pair) => ({
            '@type': 'Question',
            'name': pair.q,
            'acceptedAnswer': {
              '@type': 'Answer',
              'text': pair.a,
            },
          })),
        },
      ],
    },
  };
};
