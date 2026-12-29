import {
  docsSources,
  type DocsSourceKey,
} from '#lib/components/docs/grounding.js';
import { getLocale, type Locale } from '#lib/paraglide/runtime.js';

type SectionId =
  | 'methods'
  | 'example'
  | 'choice'
  | 'rest'
  | 'window'
  | 'income'
  | 'klopit';

interface Section {
  title: string;
  body: string[];
  items?: string[];
}

interface TableContent {
  headers: string[];
  rows: string[][];
}

interface PriorYearLossesPageContent {
  metaTitle: string;
  metaDescription: string;
  pageTitle: string;
  h1: string;
  intro: string;
  sections: Record<SectionId, Section>;
  tables: Record<'methods' | 'example' | 'window', TableContent>;
  appLink: string;
  faqTitle: string;
  faqPairs: { q: string; a: string }[];
  relatedTitle: string;
  related: { path: string; label: string }[];
  sourcesTitle: string;
  disclaimer: string;
}

const SOURCES = docsSources({
  keys: ['art9', 'mfLosses', 'kis715021', 'du2018-2244', 'art30a', 'art30b'],
});

/** Section order, with the sources of each paragraph and list item. */
const SECTIONS: {
  id: SectionId;
  body: DocsSourceKey[][];
  items?: DocsSourceKey[][];
}[] = [
  { id: 'methods', body: [['art9'], ['mfLosses']] },
  { id: 'example', body: [[], []] },
  { id: 'choice', body: [['kis715021'], []], items: [[], [], []] },
  { id: 'rest', body: [['art9']], items: [[], ['mfLosses'], ['mfLosses']] },
  { id: 'window', body: [['art9'], ['du2018-2244']] },
  {
    id: 'income',
    body: [['art9', 'mfLosses']],
    items: [['art30a'], ['art9', 'art30b']],
  },
  { id: 'klopit', body: [[]], items: [[], [], [], ['kis715021']] },
];

const contentByLocale: Record<Locale, PriorYearLossesPageContent> = {
  en: {
    metaTitle: 'Prior-year losses in PIT-38: 50% or all at once? | kloPIT',
    metaDescription:
      'How to deduct a loss on shares from earlier years in PIT-38: up to 50% a year or once up to PLN 5 million, the five-year limit, and worked examples.',
    pageTitle: 'Prior-year losses',
    h1: 'Prior-year losses in PIT-38: deduct 50% or all at once?',
    intro:
      'You choose for each loss. You can deduct up to 50% of it in any one year, or deduct it once, up to PLN 5,000,000, and the rest under the 50% limit. Either way you have five tax years after the year of the loss, and only income from the same source counts.',
    sections: {
      methods: {
        title: 'What are the two ways to deduct a loss?',
        body: [
          'Art. 9 ust. 3 of the PIT Act gives two methods. The 50% limit is always counted from the original loss, not from what is left of it.',
          'Both limits apply to each loss year separately. In the Ministry of Finance’s example, losses of PLN 8,000,000 from 2024 and PLN 6,000,000 from 2025 allow a deduction of up to PLN 10,000,000 in the 2026 return, PLN 5,000,000 from each.',
        ],
      },
      example: {
        title: 'How much tax does each method save?',
        body: [
          'You lost PLN 100,000 on shares in 2025 and earned PLN 100,000 on shares in 2026:',
          'With the 50% method, the other PLN 50,000 can reduce your income in 2027 to 2030.',
        ],
      },
      choice: {
        title: 'Which method should you choose?',
        body: [
          'In October 2026 KIS (the national tax information office) confirmed that a taxpayer may deduct all the remaining losses of 2021 to 2025 at once in the 2026 return, where they do not exceed PLN 5,000,000. An individual ruling protects only the person who asked for it.',
          'Comparing the two limits shows when each is better:',
        ],
        items: [
          'If this year’s income is at most half of the loss, both methods give the same deduction.',
          'If the income is higher and the loss is at most PLN 10,000,000, the one-off deduction never gives less, and you save the tax sooner. Whatever is left fits within the 50% limit of a single later year.',
          'If the loss is above PLN 10,000,000, half of it is more than PLN 5,000,000, so the 50% method can give more in one year.',
        ],
      },
      rest: {
        title: 'What happens to the rest after a one-off deduction?',
        body: [
          'It is not lost. You deduct it in the remaining years of the five-year period, up to 50% of the original loss a year. The one-off deduction can be used only once for each loss.',
        ],
        items: [
          'A loss of PLN 8,000,000: at most PLN 5,000,000 at once. The remaining PLN 3,000,000 is below the yearly limit of PLN 4,000,000, so one more year with enough income is sufficient.',
          'A loss of PLN 200,000, of which PLN 60,000 was deducted earlier: the one-off deduction can take the whole remaining PLN 140,000. The 50% method would allow PLN 100,000.',
          'A deduction of up to 50% of the loss in an earlier year does not use up the one-off right, as the Ministry of Finance example above shows. kloPIT applies this rule.',
        ],
      },
      window: {
        title:
          'How long can you deduct a loss, and what about losses before 2019?',
        body: [
          'You have the five consecutive tax years after the year of the loss. A year without income is not added at the end, and what you do not deduct in time is lost.',
          'The one-off method covers losses from 2019 on (art. 38 ust. 1 of the act of 9 November 2018, Dz.U. 2018 poz. 2244). Older losses could be deducted only by the 50% method, and the last of them expired with 2023. Every loss you can still deduct in the 2026 return allows both methods.',
        ],
      },
      income: {
        title: 'Which income can a loss on shares reduce?',
        body: [
          'Only income from the same source. In PIT-38 this is the income in section C: from selling shares, ETFs, bonds and derivatives. It does not matter which broker the loss came from. The deduction cannot exceed that income.',
        ],
        items: [
          'Dividends and interest: no. The 19% flat-rate tax is charged on the full amount received.',
          'Cryptocurrencies: no. Their income is taxed separately from securities, and crypto losses are excluded from the art. 9 ust. 3 deduction.',
        ],
      },
      klopit: {
        title: 'How do you enter a loss in kloPIT?',
        body: [
          'Add one row for each loss year on the Prior-year losses page and choose the method. The default is 50%, because the one-off deduction can be used only once and that decision is yours. The deduction appears in section D of the form, with a breakdown by loss year.',
        ],
        items: [
          'Total loss reported: copy it from the PIT-38 of the loss year. It is in poz. 29 from the 2025 return on, and in poz. 27 in the returns for 2021 to 2024.',
          'Already deducted: add up what you deducted from this loss in earlier returns. kloPIT does not copy it from last year’s session.',
          'If an earlier return already deducted more than half of this loss at once, tick “One-off already used in an earlier return”.',
          'kloPIT starts with the oldest loss and deducts as much as the limits and the income allow. The law lets you choose the years and amounts, so if you want to keep a loss for later, leave it out of this year’s session.',
        ],
      },
    },
    tables: {
      methods: {
        headers: ['Method', 'Most in one year', 'The rest', 'Legal basis'],
        rows: [
          [
            'Up to 50% a year',
            '50% of the original loss',
            'In the other years, up to 50% a year',
            'art. 9 ust. 3 pkt 1',
          ],
          [
            'One-off',
            'PLN 5,000,000, once per loss',
            'In the other years, up to 50% a year',
            'art. 9 ust. 3 pkt 2',
          ],
        ],
      },
      example: {
        headers: ['2026 return', 'Up to 50% a year', 'One-off'],
        rows: [
          ['Income', 'PLN 100,000', 'PLN 100,000'],
          ['Loss deducted', 'PLN 50,000', 'PLN 100,000'],
          ['Tax base', 'PLN 50,000', 'PLN 0'],
          ['19% tax', 'PLN 9,500', 'PLN 0'],
          ['Loss left for later years', 'PLN 50,000', 'PLN 0'],
        ],
      },
      window: {
        headers: ['Loss from', 'Deductible in returns for', 'Methods'],
        rows: [
          ['2018', '2019–2023', '50% only'],
          ['2019', '2020–2024', '50% or one-off'],
          ['2020', '2021–2025', '50% or one-off'],
          ['2021', '2022–2026', '50% or one-off'],
          ['2022', '2023–2027', '50% or one-off'],
          ['2023', '2024–2028', '50% or one-off'],
          ['2024', '2025–2029', '50% or one-off'],
          ['2025', '2026–2030', '50% or one-off'],
        ],
      },
    },
    appLink: 'Enter prior-year losses in kloPIT',
    faqTitle: 'Frequently asked questions',
    faqPairs: [
      {
        q: 'Can I deduct losses from several years in one return?',
        a: 'Yes. Each loss has its own limit and its own method, so you can deduct one loss at once and another by the 50% method. Together they cannot exceed this year’s income from the same source.',
      },
      {
        q: 'What if I have no income from selling shares this year?',
        a: 'Then there is nothing to deduct from. The loss stays available for the remaining years, but the five-year period is not extended.',
      },
      {
        q: 'Do I need to attach documents to deduct a loss?',
        a: 'No. According to the Ministry of Finance no extra documents are needed, because the amount of the loss follows from the annual returns you filed.',
      },
    ],
    relatedTitle: 'Related guides',
    related: [
      { path: '/docs/pit-38', label: 'PIT-38 guide' },
      {
        path: '/docs/trade-vs-settlement-date',
        label: 'Which year does a loss from the end of December belong to?',
      },
      { path: '/docs/fifo-accounts', label: 'FIFO across brokerage accounts' },
    ],
    sourcesTitle: 'Sources',
    disclaimer:
      'Educational summary, not tax advice. If the amount is large, ask for an individual KIS ruling or consult a tax adviser.',
  },
  pl: {
    metaTitle: 'Strata z lat ubiegłych w PIT-38: 50% czy całość? | kloPIT',
    metaDescription:
      'Jak odliczyć w PIT-38 stratę na akcjach z lat ubiegłych: do 50% rocznie albo jednorazowo do 5 mln zł, limit pięciu lat i przykłady z wyliczeniem podatku.',
    pageTitle: 'Straty z lat ubiegłych',
    h1: 'Strata z lat ubiegłych w PIT-38: odliczyć 50% czy całość od razu?',
    intro:
      'Sposób wybierasz osobno dla każdej straty. Możesz odliczać do 50% jej wysokości w jednym roku albo odliczyć ją jednorazowo do kwoty 5 000 000 zł, a resztę rozliczyć z limitem 50%. W obu przypadkach masz na to pięć kolejnych lat podatkowych i odliczasz stratę wyłącznie od dochodu z tego samego źródła.',
    sections: {
      methods: {
        title: 'Jakie są dwa sposoby odliczenia straty?',
        body: [
          'Art. 9 ust. 3 ustawy o PIT przewiduje dwie metody. Limit 50% zawsze liczy się od pierwotnej wysokości straty, a nie od tego, co z niej zostało.',
          'Oba limity stosuje się osobno do straty z każdego roku. W przykładzie Ministerstwa Finansów straty 8 000 000 zł za 2024 rok i 6 000 000 zł za 2025 rok pozwalają odliczyć w zeznaniu za 2026 rok maksymalnie 10 000 000 zł, po 5 000 000 zł z każdej.',
        ],
      },
      example: {
        title: 'Ile podatku oszczędzasz każdą z metod?',
        body: [
          'W 2025 roku masz 100 000 zł straty na akcjach, a w 2026 roku 100 000 zł dochodu z akcji:',
          'Przy metodzie 50% pozostałe 50 000 zł możesz odliczyć od dochodu w latach 2027–2030.',
        ],
      },
      choice: {
        title: 'Którą metodę wybrać?',
        body: [
          'W październiku 2026 roku Krajowa Informacja Skarbowa (KIS) potwierdziła, że podatnik może w zeznaniu za 2026 rok odliczyć od razu wszystkie nierozliczone straty z lat 2021–2025, jeżeli nie przekraczają 5 000 000 zł. Interpretacja indywidualna chroni tylko osobę, która o nią wystąpiła.',
          'Z porównania obu limitów wynika, kiedy która metoda jest korzystniejsza:',
        ],
        items: [
          'Jeśli tegoroczny dochód nie przekracza połowy straty, obie metody dają takie samo odliczenie.',
          'Jeśli dochód jest wyższy, a strata wynosi najwyżej 10 000 000 zł, odliczenie jednorazowe nigdy nie jest niższe, a podatek oszczędzasz wcześniej. To, co zostanie, zmieści się w limicie 50% jednego z kolejnych lat.',
          'Jeśli strata przekracza 10 000 000 zł, jej połowa to więcej niż 5 000 000 zł, więc metoda 50% może dać wyższe odliczenie w jednym roku.',
        ],
      },
      rest: {
        title: 'Co z resztą straty po jednorazowym odliczeniu?',
        body: [
          'Nie przepada. Odliczasz ją w pozostałych latach pięcioletniego okresu, w każdym roku do 50% pierwotnej straty. Z jednorazowego odliczenia danej straty można skorzystać tylko raz.',
        ],
        items: [
          'Strata 8 000 000 zł: jednorazowo najwyżej 5 000 000 zł. Pozostałe 3 000 000 zł mieści się w rocznym limicie 4 000 000 zł, więc wystarczy jeszcze jeden rok z odpowiednio wysokim dochodem.',
          'Strata 200 000 zł, z której odliczono wcześniej 60 000 zł: jednorazowo można odliczyć całe pozostałe 140 000 zł. Metoda 50% pozwoliłaby na 100 000 zł.',
          'Wcześniejsze odliczenie do 50% straty nie odbiera prawa do odliczenia jednorazowego, co pokazuje powyższy przykład Ministerstwa Finansów. Tak liczy kloPIT.',
        ],
      },
      window: {
        title:
          'Jak długo można odliczać stratę i co ze stratami sprzed 2019 roku?',
        body: [
          'Masz na to pięć kolejnych lat podatkowych po roku, w którym powstała strata. Rok bez dochodu nie wydłuża tego okresu, a kwota nieodliczona w terminie przepada.',
          'Metoda jednorazowa dotyczy strat powstałych od 2019 roku (art. 38 ust. 1 ustawy z 9 listopada 2018 r., Dz.U. 2018 poz. 2244). Starsze straty można było odliczać tylko metodą 50%, a termin dla ostatnich z nich minął z końcem 2023 roku. Każdą stratę, którą da się jeszcze odliczyć w zeznaniu za 2026 rok, można rozliczyć dowolną z dwóch metod.',
        ],
      },
      income: {
        title: 'Od jakiego dochodu można odliczyć stratę na akcjach?',
        body: [
          'Tylko od dochodu z tego samego źródła. W PIT-38 jest to dochód z części C: ze sprzedaży akcji, ETF-ów i obligacji oraz z instrumentów pochodnych. Nie ma znaczenia, u którego brokera powstała strata. Odliczenie nie może być wyższe niż ten dochód.',
        ],
        items: [
          'Dywidendy i odsetki: nie. Zryczałtowany podatek 19% pobiera się od całego przychodu.',
          'Kryptowaluty: nie. Dochód z nich opodatkowany jest oddzielnie od papierów wartościowych, a strat z kryptowalut nie odlicza się na podstawie art. 9 ust. 3.',
        ],
      },
      klopit: {
        title: 'Jak wpisać stratę w kloPIT?',
        body: [
          'Na stronie Straty z lat ubiegłych dodaj osobny wiersz dla każdego roku straty i wybierz metodę. Domyślna jest metoda 50%, bo z jednorazowego odliczenia można skorzystać tylko raz i decyzja należy do Ciebie. Odliczenie trafia do części D formularza, z podziałem na lata strat.',
        ],
        items: [
          'Wykazana strata: przepisz ją z PIT-38 za rok, w którym powstała. W zeznaniach za 2025 rok i lata późniejsze jest to poz. 29, a w zeznaniach za lata 2021–2024 poz. 27.',
          'Już odliczone: zsumuj kwoty tej straty odliczone we wcześniejszych zeznaniach. kloPIT nie przenosi ich z zeszłorocznej sesji.',
          'Jeśli we wcześniejszym zeznaniu odliczono od razu ponad połowę tej straty, zaznacz „Jednorazowe odliczenie już wykorzystane we wcześniejszym zeznaniu”.',
          'kloPIT zaczyna od najstarszej straty i odlicza tyle, na ile pozwalają limity i dochód. Przepisy pozwalają samodzielnie wybrać lata i kwoty, więc jeśli chcesz zostawić stratę na później, nie wpisuj jej w tegorocznej sesji.',
        ],
      },
    },
    tables: {
      methods: {
        headers: [
          'Metoda',
          'Najwięcej w jednym roku',
          'Reszta',
          'Podstawa prawna',
        ],
        rows: [
          [
            'Do 50% rocznie',
            '50% pierwotnej straty',
            'W pozostałych latach, do 50% rocznie',
            'art. 9 ust. 3 pkt 1',
          ],
          [
            'Jednorazowo',
            '5 000 000 zł, raz dla danej straty',
            'W pozostałych latach, do 50% rocznie',
            'art. 9 ust. 3 pkt 2',
          ],
        ],
      },
      example: {
        headers: ['Zeznanie za 2026 rok', 'Do 50% rocznie', 'Jednorazowo'],
        rows: [
          ['Dochód', '100 000 zł', '100 000 zł'],
          ['Odliczona strata', '50 000 zł', '100 000 zł'],
          ['Podstawa opodatkowania', '50 000 zł', '0 zł'],
          ['Podatek 19%', '9 500 zł', '0 zł'],
          ['Strata na kolejne lata', '50 000 zł', '0 zł'],
        ],
      },
      window: {
        headers: ['Strata z roku', 'Do odliczenia w zeznaniach za', 'Metody'],
        rows: [
          ['2018', '2019–2023', 'tylko 50%'],
          ['2019', '2020–2024', '50% lub jednorazowo'],
          ['2020', '2021–2025', '50% lub jednorazowo'],
          ['2021', '2022–2026', '50% lub jednorazowo'],
          ['2022', '2023–2027', '50% lub jednorazowo'],
          ['2023', '2024–2028', '50% lub jednorazowo'],
          ['2024', '2025–2029', '50% lub jednorazowo'],
          ['2025', '2026–2030', '50% lub jednorazowo'],
        ],
      },
    },
    appLink: 'Wpisz straty z lat ubiegłych w kloPIT',
    faqTitle: 'Najczęstsze pytania',
    faqPairs: [
      {
        q: 'Czy w jednym zeznaniu można odliczyć straty z kilku lat?',
        a: 'Tak. Każda strata ma własny limit i własną metodę, więc jedną możesz odliczyć od razu, a drugą metodą 50%. Łącznie nie mogą przekroczyć tegorocznego dochodu z tego samego źródła.',
      },
      {
        q: 'Co, jeśli w tym roku nie mam dochodu ze sprzedaży akcji?',
        a: 'Wtedy nie ma od czego odliczyć straty. Możesz ją rozliczyć w pozostałych latach, ale pięcioletni okres się nie wydłuża.',
      },
      {
        q: 'Czy do odliczenia straty trzeba dołączyć dokumenty?',
        a: 'Nie. Według Ministerstwa Finansów dodatkowe dokumenty nie są potrzebne, bo wysokość straty wynika ze złożonych zeznań rocznych.',
      },
    ],
    relatedTitle: 'Powiązane poradniki',
    related: [
      { path: '/docs/pit-38', label: 'Przewodnik po PIT-38' },
      {
        path: '/docs/trade-vs-settlement-date',
        label: 'Do którego roku należy strata z końca grudnia?',
      },
      { path: '/docs/fifo-accounts', label: 'FIFO na kilku rachunkach' },
    ],
    sourcesTitle: 'Źródła',
    disclaimer:
      'Opracowanie edukacyjne, nie porada podatkowa. Przy dużych kwotach wystąp o interpretację indywidualną KIS lub skonsultuj się z doradcą podatkowym.',
  },
  uk: {
    metaTitle: 'Збитки минулих років у PIT-38: 50% чи все? | kloPIT',
    metaDescription:
      'Як відрахувати в PIT-38 збиток від акцій за минулі роки: до 50% на рік або одноразово до 5 млн злотих, строк п’ять років і приклади з розрахунком податку.',
    pageTitle: 'Збитки минулих років',
    h1: 'Збитки минулих років у PIT-38: відрахувати 50% чи все одразу?',
    intro:
      'Спосіб ви обираєте окремо для кожного збитку. Можна відраховувати до 50% його суми за один рік або відрахувати його одноразово в межах 5 000 000 PLN, а решту з лімітом 50%. В обох випадках на це є п’ять податкових років після року збитку, і зменшити можна лише дохід із того самого джерела.',
    sections: {
      methods: {
        title: 'Які є два способи відрахувати збиток?',
        body: [
          'Ст. 9 ч. 3 закону про PIT передбачає два методи. Ліміт 50% завжди рахують від початкової суми збитку, а не від залишку.',
          'Обидва ліміти діють окремо для збитку кожного року. У прикладі Міністерства фінансів збитки 8 000 000 PLN за 2024 рік і 6 000 000 PLN за 2025 рік дають змогу відрахувати в декларації за 2026 рік щонайбільше 10 000 000 PLN, по 5 000 000 PLN з кожного.',
        ],
      },
      example: {
        title: 'Скільки податку заощаджує кожен метод?',
        body: [
          'У 2025 році ви втратили на акціях 100 000 PLN, а у 2026 році отримали 100 000 PLN доходу від акцій:',
          'За методом 50% решту 50 000 PLN можна відрахувати від доходу у 2027–2030 роках.',
        ],
      },
      choice: {
        title: 'Який метод обрати?',
        body: [
          'У жовтні 2026 року Національна податкова інформація (KIS) підтвердила, що платник може в декларації за 2026 рік відрахувати одразу всі невикористані збитки 2021–2025 років, якщо вони не перевищують 5 000 000 PLN. Індивідуальна інтерпретація захищає лише того, хто її отримав.',
          'Порівняння двох лімітів показує, коли який метод вигідніший:',
        ],
        items: [
          'Якщо цьогорічний дохід не перевищує половини збитку, обидва методи дають однакове відрахування.',
          'Якщо дохід вищий, а збиток не перевищує 10 000 000 PLN, одноразове відрахування ніколи не буде меншим, а податок ви заощадите раніше. Залишок вміститься в ліміт 50% одного з наступних років.',
          'Якщо збиток понад 10 000 000 PLN, його половина більша за 5 000 000 PLN, тому метод 50% може дати більше відрахування за один рік.',
        ],
      },
      rest: {
        title: 'Що буде із залишком після одноразового відрахування?',
        body: [
          'Він не втрачається. Його відраховують у решті років п’ятирічного періоду, щороку до 50% початкового збитку. Одноразове відрахування можна застосувати до кожного збитку лише один раз.',
        ],
        items: [
          'Збиток 8 000 000 PLN: одноразово щонайбільше 5 000 000 PLN. Решта, 3 000 000 PLN, менша за річний ліміт 4 000 000 PLN, тож вистачить ще одного року з достатнім доходом.',
          'Збиток 200 000 PLN, з якого раніше відраховано 60 000 PLN: одноразово можна відрахувати весь залишок, 140 000 PLN. Метод 50% дозволив би 100 000 PLN.',
          'Попереднє відрахування в межах 50% збитку не позбавляє права на одноразове відрахування, як показує наведений вище приклад Міністерства фінансів. Саме так рахує kloPIT.',
        ],
      },
      window: {
        title:
          'Як довго можна відраховувати збиток і що зі збитками до 2019 року?',
        body: [
          'На це є п’ять податкових років поспіль після року, в якому виник збиток. Рік без доходу не продовжує цього строку, а невідрахована вчасно сума втрачається.',
          'Одноразовий метод діє для збитків, починаючи з 2019 року (ст. 38 ч. 1 закону від 9 листопада 2018 року, Dz.U. 2018 poz. 2244). Старіші збитки можна було відраховувати лише за методом 50%, і строк для останніх із них сплив наприкінці 2023 року. Для кожного збитку, який ще можна відрахувати в декларації за 2026 рік, доступні обидва методи.',
        ],
      },
      income: {
        title: 'Який дохід можна зменшити на збиток від акцій?',
        body: [
          'Лише дохід із того самого джерела. У PIT-38 це дохід із секції C: від продажу акцій, ETF та облігацій і від похідних інструментів. Не має значення, у якого брокера виник збиток. Відрахування не може перевищувати цей дохід.',
        ],
        items: [
          'Дивіденди та відсотки: ні. Податок за фіксованою ставкою 19% сплачують з усієї отриманої суми.',
          'Криптовалюти: ні. Дохід від них оподатковують окремо від цінних паперів, а збитки від криптовалют не відраховують за ст. 9 ч. 3.',
        ],
      },
      klopit: {
        title: 'Як внести збиток у kloPIT?',
        body: [
          'На сторінці «Збитки минулих років» додайте окремий рядок для кожного року збитку й оберіть метод. За замовчуванням діє метод 50%, бо одноразове відрахування можна використати лише раз і це рішення за вами. Відрахування потрапляє до секції D форми з розбивкою за роками збитків.',
        ],
        items: [
          'Заявлений збиток: перепишіть його з PIT-38 за рік, у якому він виник. У деклараціях за 2025 рік і пізніші роки це поз. 29, а в деклараціях за 2021–2024 роки поз. 27.',
          'Вже відраховано: додайте всі суми цього збитку, відраховані в попередніх деклараціях. kloPIT не переносить їх із торішньої сесії.',
          'Якщо в попередній декларації вже відрахували одразу понад половину цього збитку, позначте «Одноразове відрахування вже використано в попередній декларації».',
          'kloPIT починає з найстарішого збитку й відраховує стільки, скільки дозволяють ліміти та дохід. Закон дає змогу самостійно обирати роки й суми, тож якщо хочете залишити збиток на потім, не вносьте його до цьогорічної сесії.',
        ],
      },
    },
    tables: {
      methods: {
        headers: [
          'Метод',
          'Найбільше за один рік',
          'Решта',
          'Правова підстава',
        ],
        rows: [
          [
            'До 50% на рік',
            '50% початкового збитку',
            'В інші роки, до 50% на рік',
            'ст. 9 ч. 3 п. 1',
          ],
          [
            'Одноразово',
            '5 000 000 PLN, один раз для кожного збитку',
            'В інші роки, до 50% на рік',
            'ст. 9 ч. 3 п. 2',
          ],
        ],
      },
      example: {
        headers: ['Декларація за 2026 рік', 'До 50% на рік', 'Одноразово'],
        rows: [
          ['Дохід', '100 000 PLN', '100 000 PLN'],
          ['Відрахований збиток', '50 000 PLN', '100 000 PLN'],
          ['База оподаткування', '50 000 PLN', '0 PLN'],
          ['Податок 19%', '9 500 PLN', '0 PLN'],
          ['Збиток на наступні роки', '50 000 PLN', '0 PLN'],
        ],
      },
      window: {
        headers: [
          'Збиток за рік',
          'Можна відрахувати в деклараціях за',
          'Методи',
        ],
        rows: [
          ['2018', '2019–2023', 'лише 50%'],
          ['2019', '2020–2024', '50% або одноразово'],
          ['2020', '2021–2025', '50% або одноразово'],
          ['2021', '2022–2026', '50% або одноразово'],
          ['2022', '2023–2027', '50% або одноразово'],
          ['2023', '2024–2028', '50% або одноразово'],
          ['2024', '2025–2029', '50% або одноразово'],
          ['2025', '2026–2030', '50% або одноразово'],
        ],
      },
    },
    appLink: 'Внести збитки минулих років у kloPIT',
    faqTitle: 'Поширені запитання',
    faqPairs: [
      {
        q: 'Чи можна в одній декларації відрахувати збитки за кілька років?',
        a: 'Так. Кожен збиток має власний ліміт і власний метод, тож один можна відрахувати одразу, а інший за методом 50%. Разом вони не можуть перевищувати цьогорічний дохід із того самого джерела.',
      },
      {
        q: 'Що робити, якщо цього року немає доходу від продажу акцій?',
        a: 'Тоді відраховувати немає від чого. Збиток можна використати в решті років, але п’ятирічний строк не продовжується.',
      },
      {
        q: 'Чи треба додавати документи, щоб відрахувати збиток?',
        a: 'Ні. За роз’ясненням Міністерства фінансів, додаткові документи не потрібні, бо сума збитку випливає з поданих річних декларацій.',
      },
    ],
    relatedTitle: 'Пов’язані гіди',
    related: [
      { path: '/docs/pit-38', label: 'Гід PIT-38' },
      {
        path: '/docs/trade-vs-settlement-date',
        label: 'До якого року належить збиток із кінця грудня?',
      },
      { path: '/docs/fifo-accounts', label: 'FIFO на кількох рахунках' },
    ],
    sourcesTitle: 'Джерела',
    disclaimer:
      'Освітній огляд, а не податкова консультація. Якщо йдеться про значну суму, зверніться по індивідуальну інтерпретацію KIS або до податкового консультанта.',
  },
};

export const load = () => {
  const content = contentByLocale[getLocale()];

  return {
    content,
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
