import {
  docsSources,
  type DocsSourceKey,
} from '#lib/components/docs/grounding.js';
import { getLocale, type Locale } from '#lib/paraglide/runtime.js';

type SectionId =
  | 'which-rule'
  | 'cost'
  | 'example'
  | 'taxed-income'
  | 'abroad'
  | 'klopit';

interface Section {
  title: string;
  body: string[];
  /** Shown after the first paragraph. */
  table?: { headers: string[]; rows: string[][] };
  items?: string[];
}

interface RsuEsppPageContent {
  metaTitle: string;
  metaDescription: string;
  pageTitle: string;
  h1: string;
  intro: string;
  cta: string;
  sections: Record<SectionId, Section>;
  faqTitle: string;
  faqPairs: { q: string; a: string }[];
  relatedTitle: string;
  relatedLinks: { label: string; href: string }[];
  sourcesTitle: string;
  disclaimer: string;
}

const SOURCES = docsSources({
  keys: [
    'art24',
    'art22',
    'art23',
    'art30b',
    'art11a',
    'kis718771',
    'mfTreaties',
    'op63',
  ],
});

/** Section order, with the sources of each paragraph and list item. */
const SECTIONS: {
  id: SectionId;
  body: DocsSourceKey[][];
  items?: DocsSourceKey[][];
}[] = [
  {
    id: 'which-rule',
    body: [[]],
    items: [['art22'], ['art24'], ['art24', 'mfTreaties'], []],
  },
  { id: 'cost', body: [['art30b'], ['art22', 'art23', 'art24']] },
  { id: 'example', body: [[], ['op63']] },
  {
    id: 'taxed-income',
    body: [['art22']],
    items: [[], ['art11a', 'kis718771'], []],
  },
  { id: 'abroad', body: [['kis718771'], ['kis718771']] },
  { id: 'klopit', body: [[]], items: [[], [], []] },
];

const contentByLocale: Record<Locale, RsuEsppPageContent> = {
  en: {
    metaTitle: 'RSU and ESPP cost basis in PIT-38 | kloPIT',
    metaDescription:
      'Your cost when you sell RSU or ESPP shares: taxed at vesting or from a qualifying plan, with an example in PLN and what to check in PIT-11.',
    pageTitle: 'RSU and ESPP cost',
    h1: 'What is my cost when I sell RSU or ESPP shares in PIT-38?',
    intro:
      'It depends on how the shares were taxed when you received them. If they were taxed then, for example on your PIT-11, the cost is the price paid plus the income already taxed. If the plan meets art. 24 ust. 11–12b of the PIT Act, there was no income and the cost is only the price paid: zero for RSU.',
    cta: 'Choose the regime for your shares',
    sections: {
      'which-rule': {
        title: 'How do I tell which rule applies to my shares?',
        body: [
          'Check two things: the PIT-11 for the year in which you received the shares, and the terms of the plan. kloPIT calls the two cases “Taxed at acquisition” and “Qualifying”. These are names used in the app, not terms from the Act.',
        ],
        items: [
          'Taxed at acquisition: the value of the shares, or the ESPP discount, was counted as your income when you received them. You will find it in the PIT-11, on your payslip or in the annual statement from a foreign employer.',
          'Qualifying: a joint-stock company created the plan as a remuneration system under a resolution of its general meeting. You are paid by that company or its subsidiary, under an employment contract or for personally performed services, and you acquire shares of that company or its parent. Income then arises only when you sell.',
          'The company whose shares you receive must also have its registered office or management in the EU, the EEA or a country with a double tax treaty with Poland, such as the US.',
          'A PIT-11 without this income does not prove that the plan qualifies. The plan itself has to meet the conditions, so ask your employer for the general meeting resolution and the plan terms.',
        ],
      },
      'cost': {
        title: 'What is the cost under each rule?',
        body: [
          'In both cases you report the sale in PIT-38 and pay 19% on the gain. The cost differs:',
          'Commissions are added to the cost under both rules. Income already taxed counts as cost under art. 22 ust. 1d applied together with art. 23 ust. 1 pkt 38. For a qualifying plan, art. 24 ust. 11a refers to art. 23 ust. 1 pkt 38, that is, to what you spent on the shares.',
        ],
        table: {
          headers: [
            'Rule',
            'Income when you receive the shares',
            'Cost of RSU',
            'Cost of ESPP',
          ],
          rows: [
            [
              'Taxed at acquisition',
              'Market value minus the price paid',
              'Income taxed at vesting',
              'Price paid plus the taxed discount',
            ],
            ['Qualifying', 'None', '0', 'Price paid'],
          ],
        },
      },
      'example': {
        title: 'How much tax is due on the sale of 10 shares?',
        body: [
          'The numbers are illustrative and leave out commissions. You receive 10 shares worth USD 100 each. At an NBP rate of 4.00 that is PLN 4,000. You sell them at USD 120 and a rate of 4.10, for PLN 4,920. In the ESPP rows you paid USD 85 per share, PLN 3,400 in total.',
          'This is only the tax on the sale. In the “taxed at acquisition” rows, PLN 4,000 (RSU) or PLN 600 (ESPP discount) was already taxed when you received the shares. The tax base and the tax are rounded to full złoty.',
        ],
        table: {
          headers: ['Shares and rule', 'Cost', 'Gain', '19% tax'],
          rows: [
            ['RSU, taxed at acquisition', 'PLN 4,000', 'PLN 920', 'PLN 175'],
            ['RSU, qualifying', 'PLN 0', 'PLN 4,920', 'PLN 935'],
            ['ESPP, taxed at acquisition', 'PLN 4,000', 'PLN 920', 'PLN 175'],
            ['ESPP, qualifying', 'PLN 3,400', 'PLN 1,520', 'PLN 289'],
          ],
        },
      },
      'taxed-income': {
        title: 'Where do I find the income that was already taxed?',
        body: [
          'You need the amount in PLN that was actually taxed, and only for the shares in the given lot.',
        ],
        items: [
          'Start with the PIT-11 and your payslips. The PIT-11 can show this income together with your salary; if so, ask payroll for the amount of each vest or purchase.',
          'If you leave the amount empty, kloPIT calculates it from the market value: (value per share − price paid) × number of shares × the NBP rate from the last business day before the vest or purchase. KIS (the national tax information office) accepted this rate for RSU in November 2026. The settlement date option does not change it.',
          'If some shares were sold or withheld to pay tax at vesting, kloPIT imports only the remaining ones from Schwab. Enter only the income that falls on those shares. With 10 shares vested and 6 left, that is 6/10 of the taxed amount.',
        ],
      },
      'abroad': {
        title: 'What if the shares were taxed abroad?',
        body: [
          'In a ruling of 10 November 2026, KIS agreed that the cost of RSU shares is the employment income taxed in Canada or Germany at vesting, even though it was not taxed in Poland. The case concerned a person who lived outside Poland at every vest and sold the shares after moving to Poland.',
          'The applicant argued that the cost is the same whether or not the plan meets art. 24 ust. 11. KIS found the whole position correct without adding its own reasoning. An individual ruling protects only the person who asked for it. To follow it in kloPIT, choose “Taxed at acquisition” and enter the income taxed abroad, converted to PLN.',
        ],
      },
      'klopit': {
        title: 'How do I set this in kloPIT?',
        body: [
          'You choose the rule yourself. There is no default, because a broker statement does not say how the shares were taxed. If you sell shares without a choice, kloPIT counts only the price paid and marks the cost as missing. The form stays a draft and its values cannot be copied.',
        ],
        items: [
          'On Data → Trades, set the regime for each RSU or ESPP lot, or for all lots of a symbol at once.',
          'A Charles Schwab file contains the market value per share, so kloPIT can calculate the taxed income. IBI Capital statements do not contain it, so enter the taxed income yourself.',
          'Shares from earlier years that are not in your files belong on Data → Carry-in. Enter the vest or purchase date and the full cost, including the income already taxed. Confirm a cost of 0 only for shares from a qualifying plan that you got for free.',
        ],
      },
    },
    faqTitle: 'Frequently asked questions',
    faqPairs: [
      {
        q: 'Is the cost of RSU shares always zero?',
        a: 'No. It is zero only when the plan meets art. 24 ust. 11–12b of the PIT Act and nothing was taxed at vesting. If the vest was taxed, the cost is the income taxed at that time.',
      },
      {
        q: 'Do I pay tax twice on the same RSU shares?',
        a: 'Not on the same amount. If the vest was taxed, that income is your cost, so PIT-38 covers only the change in value since then. In a qualifying plan the whole gain is taxed once, when you sell.',
      },
      {
        q: 'Can I have a loss on RSU or ESPP shares?',
        a: 'Yes, if you sell for less than your cost in PLN. If the 10 RSU shares from the example were taxed at vesting and sold at USD 90 and a rate of 4.10, you would get PLN 3,690 against a cost of PLN 4,000. The loss is PLN 310.',
      },
      {
        q: 'Nothing was taxed, but I cannot confirm that the plan qualifies. What should I do?',
        a: 'Do not choose “Qualifying” just to clear the warning. First find out whether you should have declared income when you received the shares: ask your employer or a tax adviser, or apply for an individual KIS ruling. kloPIT cannot decide this for you.',
      },
    ],
    relatedTitle: 'Related pages',
    relatedLinks: [
      { label: 'IBI Capital: ESPP import', href: '/docs/ibi/espp' },
      { label: 'IBI Capital: RSU import', href: '/docs/ibi/rsu' },
      { label: 'Charles Schwab import', href: '/docs/schwab' },
      {
        label: 'Trade date vs settlement date',
        href: '/docs/trade-vs-settlement-date',
      },
      { href: '/docs/fifo-accounts', label: 'FIFO across brokerage accounts' },
      {
        href: '/docs/prior-year-losses',
        label: 'Deducting a loss in later years',
      },
    ],
    sourcesTitle: 'Sources',
    disclaimer:
      'Educational summary, not tax advice. If you are not sure which rule covers your plan, ask for an individual KIS ruling or consult a tax adviser.',
  },
  pl: {
    metaTitle: 'Koszt akcji z RSU i ESPP w PIT-38 | kloPIT',
    metaDescription:
      'Jaki koszt wykazać przy sprzedaży akcji z RSU lub ESPP? Akcje opodatkowane przy nabyciu i program z art. 24 ust. 11 ustawy o PIT, przykład w złotych i PIT-11.',
    pageTitle: 'Koszt akcji z RSU i ESPP',
    h1: 'Jaki jest koszt akcji z RSU lub ESPP przy sprzedaży w PIT-38?',
    intro:
      'To zależy od tego, jak opodatkowano akcje przy otrzymaniu. Jeśli powstał wtedy przychód, np. wykazany w PIT-11, kosztem jest zapłacona cena powiększona o ten przychód. Jeśli program spełnia warunki art. 24 ust. 11–12b ustawy o PIT, przy nabyciu przychodu nie ma, a kosztem jest tylko zapłacona cena, czyli zero przy RSU.',
    cta: 'Wybierz reżim dla swoich akcji',
    sections: {
      'which-rule': {
        title: 'Jak sprawdzić, która zasada dotyczy moich akcji?',
        body: [
          'Sprawdź PIT-11 za rok, w którym otrzymano akcje, oraz warunki programu. W kloPIT te dwa przypadki noszą nazwy „Opodatkowany przy nabyciu” i „Kwalifikowany”. To nazwy z aplikacji, a nie pojęcia ustawowe.',
        ],
        items: [
          'Opodatkowany przy nabyciu: wartość akcji albo rabat z ESPP doliczono do Twojego przychodu w chwili ich otrzymania. Znajdziesz go w PIT-11, na pasku wynagrodzenia albo w rocznej informacji od zagranicznego pracodawcy.',
          'Kwalifikowany: spółka akcyjna utworzyła program jako system wynagradzania na podstawie uchwały walnego zgromadzenia. Wynagrodzenie z umowy o pracę lub z działalności wykonywanej osobiście wypłaca Ci ta spółka albo jej spółka zależna, a Ty nabywasz akcje tej spółki lub jej spółki dominującej. Przychód powstaje wtedy dopiero przy sprzedaży akcji.',
          'Spółka, której akcje otrzymujesz, musi też mieć siedzibę lub zarząd w UE, EOG albo w państwie, z którym Polska zawarła umowę o unikaniu podwójnego opodatkowania, np. w USA.',
          'Brak tego przychodu w PIT-11 nie dowodzi, że program jest kwalifikowany. Warunki musi spełniać sam program, dlatego poproś pracodawcę o uchwałę walnego zgromadzenia i regulamin programu.',
        ],
      },
      'cost': {
        title: 'Jaki jest koszt według każdej z zasad?',
        body: [
          'W obu przypadkach sprzedaż wykazujesz w PIT-38 i płacisz 19% od dochodu. Różni się koszt:',
          'Prowizje powiększają koszt w obu przypadkach. Opodatkowany już przychód jest kosztem na podstawie art. 22 ust. 1d w związku z art. 23 ust. 1 pkt 38. Przy programie kwalifikowanym art. 24 ust. 11a odsyła do art. 23 ust. 1 pkt 38, czyli do wydatków na nabycie akcji.',
        ],
        table: {
          headers: [
            'Zasada',
            'Przychód przy otrzymaniu akcji',
            'Koszt akcji z RSU',
            'Koszt akcji z ESPP',
          ],
          rows: [
            [
              'Opodatkowany przy nabyciu',
              'Wartość rynkowa minus zapłacona cena',
              'Przychód opodatkowany przy vestingu',
              'Zapłacona cena plus opodatkowany rabat',
            ],
            ['Kwalifikowany', 'Brak', '0', 'Zapłacona cena'],
          ],
        },
      },
      'example': {
        title: 'Ile podatku zapłacę od sprzedaży 10 akcji?',
        body: [
          'Liczby są przykładowe i nie uwzględniają prowizji. Otrzymujesz 10 akcji o wartości 100 USD każda, co przy kursie NBP 4,00 daje 4000 zł. Sprzedajesz je po 120 USD przy kursie 4,10, czyli za 4920 zł. W wierszach ESPP zapłacona cena to 85 USD za akcję, łącznie 3400 zł.',
          'To tylko podatek od sprzedaży. W wierszach „opodatkowany przy nabyciu” kwotę 4000 zł (RSU) lub 600 zł (rabat z ESPP) opodatkowano już przy otrzymaniu akcji. Podstawę opodatkowania i podatek zaokrągla się do pełnych złotych.',
        ],
        table: {
          headers: ['Akcje i zasada', 'Koszt', 'Dochód', 'Podatek 19%'],
          rows: [
            ['RSU, opodatkowane przy nabyciu', '4000 zł', '920 zł', '175 zł'],
            ['RSU, program kwalifikowany', '0 zł', '4920 zł', '935 zł'],
            ['ESPP, opodatkowane przy nabyciu', '4000 zł', '920 zł', '175 zł'],
            ['ESPP, program kwalifikowany', '3400 zł', '1520 zł', '289 zł'],
          ],
        },
      },
      'taxed-income': {
        title: 'Skąd wziąć kwotę opodatkowanego już przychodu?',
        body: [
          'Potrzebna jest kwota w złotych, którą faktycznie opodatkowano, i to tylko w części dotyczącej akcji z danego pakietu.',
        ],
        items: [
          'Zacznij od PIT-11 i pasków wynagrodzenia. W PIT-11 ten przychód może być połączony z pensją. Poproś wtedy dział płac o kwotę dla każdego vestingu lub zakupu.',
          'Jeśli zostawisz to pole puste, kloPIT wyliczy przychód z wartości rynkowej: (wartość akcji − zapłacona cena) × liczba akcji × kurs NBP z ostatniego dnia roboczego przed vestingiem lub zakupem. Krajowa Informacja Skarbowa (KIS) zaakceptowała taki kurs dla RSU w listopadzie 2026 roku. Opcja daty rozrachunku go nie zmienia.',
          'Jeśli przy vestingu część akcji sprzedano lub zatrzymano na poczet podatku, kloPIT importuje ze Schwab tylko pozostałe. Wpisz wyłącznie przychód, który przypada na te akcje. Gdy z 10 akcji zostało 6, będzie to 6/10 opodatkowanej kwoty.',
        ],
      },
      'abroad': {
        title: 'Co, jeśli akcje opodatkowano za granicą?',
        body: [
          'W interpretacji z 10 listopada 2026 roku KIS potwierdziła, że kosztem akcji z RSU jest przychód ze stosunku pracy opodatkowany przy vestingu w Kanadzie lub w Niemczech, choć nie podlegał on opodatkowaniu w Polsce. Sprawa dotyczyła osoby, która przy każdym vestingu mieszkała poza Polską, a akcje sprzedała po przeprowadzce do Polski.',
          'Wnioskodawca twierdził, że koszt jest taki sam bez względu na to, czy program spełnia warunki art. 24 ust. 11. KIS uznała całe stanowisko za prawidłowe i odstąpiła od uzasadnienia. Interpretacja indywidualna chroni tylko osobę, która o nią wystąpiła. Aby zastosować to podejście w kloPIT, wybierz „Opodatkowany przy nabyciu” i wpisz przychód opodatkowany za granicą w przeliczeniu na złote.',
        ],
      },
      'klopit': {
        title: 'Jak ustawić to w kloPIT?',
        body: [
          'Zasadę wybierasz samodzielnie. Nie ma wartości domyślnej, bo z wyciągu od brokera nie wynika, jak opodatkowano akcje. Jeśli sprzedasz akcje bez wybranego reżimu, kloPIT uwzględni tylko zapłaconą cenę i oznaczy koszt jako brakujący. Formularz pozostanie wersją roboczą, a jego wartości nie da się skopiować.',
        ],
        items: [
          'W Dane → Transakcje ustaw reżim dla każdego pakietu RSU lub ESPP albo od razu dla wszystkich pakietów danego symbolu.',
          'Plik z Charles Schwab zawiera wartość rynkową akcji, więc kloPIT może wyliczyć opodatkowany przychód. W wyciągach IBI Capital jej nie ma, dlatego opodatkowany przychód wpisz samodzielnie.',
          'Akcje z poprzednich lat, których nie ma w Twoich plikach, dodaj w Dane → Pozycje z lat ubiegłych. Podaj datę vestingu lub zakupu i pełny koszt, razem z opodatkowanym już przychodem. Koszt 0 potwierdź tylko dla akcji z programu kwalifikowanego otrzymanych nieodpłatnie.',
        ],
      },
    },
    faqTitle: 'Najczęstsze pytania',
    faqPairs: [
      {
        q: 'Czy koszt akcji z RSU zawsze wynosi zero?',
        a: 'Nie. Koszt wynosi zero tylko wtedy, gdy program spełnia warunki art. 24 ust. 11–12b ustawy o PIT, a przy vestingu niczego nie opodatkowano. Jeśli vesting był opodatkowany, kosztem jest opodatkowany wtedy przychód.',
      },
      {
        q: 'Czy od tych samych akcji z RSU płacę podatek dwa razy?',
        a: 'Nie od tej samej kwoty. Jeśli vesting był opodatkowany, ten przychód jest kosztem, więc PIT-38 obejmuje tylko późniejszą zmianę wartości akcji. W programie kwalifikowanym cały dochód jest opodatkowany raz, przy sprzedaży.',
      },
      {
        q: 'Czy na akcjach z RSU lub ESPP można mieć stratę?',
        a: 'Tak, jeśli sprzedasz je poniżej kosztu w złotych. Gdyby 10 akcji z RSU z przykładu opodatkowano przy vestingu, a potem sprzedano po 90 USD przy kursie 4,10, przychód wyniósłby 3690 zł przy koszcie 4000 zł. Strata to 310 zł.',
      },
      {
        q: 'Niczego nie opodatkowano, ale nie mam pewności, że program jest kwalifikowany. Co zrobić?',
        a: 'Nie wybieraj opcji „Kwalifikowany” tylko po to, żeby usunąć ostrzeżenie. Najpierw ustal, czy przy otrzymaniu akcji należało wykazać przychód: zapytaj pracodawcę lub doradcę podatkowego albo wystąp o interpretację indywidualną KIS. kloPIT nie rozstrzygnie tego za Ciebie.',
      },
    ],
    relatedTitle: 'Powiązane strony',
    relatedLinks: [
      { label: 'IBI Capital: import ESPP', href: '/docs/ibi/espp' },
      { label: 'IBI Capital: import RSU', href: '/docs/ibi/rsu' },
      { label: 'Import z Charles Schwab', href: '/docs/schwab' },
      {
        label: 'Data transakcji a data rozrachunku',
        href: '/docs/trade-vs-settlement-date',
      },
      { href: '/docs/fifo-accounts', label: 'FIFO na kilku rachunkach' },
      {
        href: '/docs/prior-year-losses',
        label: 'Odliczenie straty w kolejnych latach',
      },
    ],
    sourcesTitle: 'Źródła',
    disclaimer:
      'Opracowanie edukacyjne, nie porada podatkowa. Jeśli nie masz pewności, która zasada dotyczy Twojego programu, wystąp o interpretację indywidualną KIS lub skonsultuj się z doradcą podatkowym.',
  },
  uk: {
    metaTitle: 'Вартість придбання акцій RSU та ESPP у PIT-38 | kloPIT',
    metaDescription:
      'Яку вартість придбання вказати під час продажу акцій RSU або ESPP: оподатковані при набутті та з програми за ст. 24 ч. 11, приклад у PLN, що шукати в PIT-11.',
    pageTitle: 'Вартість придбання акцій RSU та ESPP',
    h1: 'Яку вартість придбання вказати в PIT-38 під час продажу акцій RSU або ESPP?',
    intro:
      'Це залежить від того, як акції оподаткували, коли ви їх отримали. Якщо тоді виник дохід, наприклад зазначений у PIT-11, вартістю придбання є сплачена ціна плюс цей дохід. Якщо програма відповідає умовам ст. 24 ч. 11–12b закону про PIT, під час набуття доходу немає, а вартістю придбання є лише сплачена ціна, тобто нуль для RSU.',
    cta: 'Обрати режим для своїх акцій',
    sections: {
      'which-rule': {
        title: 'Як дізнатися, яке правило діє для моїх акцій?',
        body: [
          'Перевірте PIT-11 за рік, у якому ви отримали акції, та умови програми. У kloPIT ці два випадки називаються «Оподатковано при набутті» та «Кваліфікований». Це назви із застосунку, а не терміни закону.',
        ],
        items: [
          'Оподатковано при набутті: ринкову вартість акцій або знижку ESPP додали до вашого доходу, коли ви їх отримали. Цю суму шукайте в PIT-11, у розрахунковому листі або в річній довідці від іноземного роботодавця.',
          'Кваліфікований: акціонерне товариство створило програму як систему винагороди на підставі рішення загальних зборів. Вам платить це товариство або його дочірня компанія за трудовим договором чи за особисто виконувану діяльність, а ви набуваєте акції цього товариства або його материнської компанії. Тоді дохід виникає лише під час продажу акцій.',
          'Компанія, акції якої ви отримуєте, також повинна мати місцезнаходження або правління в ЄС, ЄЕЗ чи в країні, з якою Польща уклала договір про уникнення подвійного оподаткування, наприклад у США.',
          'Якщо цього доходу немає в PIT-11, це ще не доводить, що програма кваліфікована. Умовам має відповідати сама програма, тому попросіть у роботодавця рішення загальних зборів і правила програми.',
        ],
      },
      'cost': {
        title: 'Яка вартість придбання за кожним із правил?',
        body: [
          'В обох випадках ви декларуєте продаж у PIT-38 і сплачуєте 19% із прибутку. Відрізняється вартість придбання:',
          'Комісії збільшують витрати в обох випадках. Уже оподаткований дохід входить до вартості придбання на підставі ст. 22 ч. 1d у поєднанні зі ст. 23 ч. 1 п. 38. Для кваліфікованої програми ст. 24 ч. 11a відсилає до ст. 23 ч. 1 п. 38, тобто до витрат на придбання акцій.',
        ],
        table: {
          headers: [
            'Правило',
            'Дохід під час отримання акцій',
            'Вартість придбання акцій RSU',
            'Вартість придбання акцій ESPP',
          ],
          rows: [
            [
              'Оподатковано при набутті',
              'Ринкова вартість мінус сплачена ціна',
              'Дохід, оподаткований під час вестингу',
              'Сплачена ціна плюс оподаткована знижка',
            ],
            ['Кваліфікований', 'Немає', '0', 'Сплачена ціна'],
          ],
        },
      },
      'example': {
        title: 'Скільки податку сплатити з продажу 10 акцій?',
        body: [
          'Числа умовні, без комісій. Ви отримуєте 10 акцій вартістю 100 USD кожна. За курсом NBP 4,00 це 4000 PLN. Ви продаєте їх по 120 USD за курсом 4,10, тобто за 4920 PLN. У рядках ESPP ви заплатили 85 USD за акцію, разом 3400 PLN.',
          'Це лише податок із продажу. У рядках «оподатковано при набутті» 4000 PLN (RSU) або 600 PLN (знижка ESPP) уже оподаткували, коли ви отримали акції. Базу оподаткування і податок округлюють до повних злотих.',
        ],
        table: {
          headers: [
            'Акції та правило',
            'Вартість придбання',
            'Прибуток',
            'Податок 19%',
          ],
          rows: [
            ['RSU, оподатковано при набутті', '4000 PLN', '920 PLN', '175 PLN'],
            ['RSU, кваліфікований', '0 PLN', '4920 PLN', '935 PLN'],
            [
              'ESPP, оподатковано при набутті',
              '4000 PLN',
              '920 PLN',
              '175 PLN',
            ],
            ['ESPP, кваліфікований', '3400 PLN', '1520 PLN', '289 PLN'],
          ],
        },
      },
      'taxed-income': {
        title: 'Де взяти суму вже оподаткованого доходу?',
        body: [
          'Потрібна сума у злотих, яку фактично оподаткували, і лише за акції з цього лота.',
        ],
        items: [
          'Почніть із PIT-11 і розрахункових листів. У PIT-11 цей дохід може бути об’єднаний із зарплатою. Тоді попросіть бухгалтерію вказати суму для кожного вестингу чи купівлі.',
          'Якщо залишити це поле порожнім, kloPIT розрахує дохід із ринкової вартості: (ринкова вартість акції − сплачена ціна) × кількість акцій × курс NBP з останнього робочого дня перед вестингом або купівлею. Національна податкова інформація (KIS) погодилася з таким курсом для RSU в листопаді 2026 року. Опція дати розрахунку його не змінює.',
          'Якщо під час вестингу частину акцій продали або утримали в рахунок податку, kloPIT імпортує зі Schwab лише решту. Вкажіть тільки дохід, який припадає на ці акції. Якщо з 10 акцій залишилося 6, це 6/10 оподаткованої суми.',
        ],
      },
      'abroad': {
        title: 'Що робити, якщо акції оподаткували за кордоном?',
        body: [
          'В інтерпретації від 10 листопада 2026 року KIS підтвердила, що вартістю придбання акцій RSU є дохід від трудових відносин, оподаткований під час вестингу в Канаді або Німеччині, хоча в Польщі він не оподатковувався. Справа стосувалася особи, яка під час кожного вестингу жила за межами Польщі, а акції продала після переїзду до Польщі.',
          'Заявник стверджував, що вартість придбання однакова незалежно від того, чи відповідає програма умовам ст. 24 ч. 11. KIS визнала всю позицію правильною і не навела власного обґрунтування. Індивідуальна інтерпретація захищає лише того, хто її отримав. Щоб застосувати цей підхід у kloPIT, оберіть «Оподатковано при набутті» і вкажіть дохід, оподаткований за кордоном, у перерахунку на злоті.',
        ],
      },
      'klopit': {
        title: 'Як налаштувати це в kloPIT?',
        body: [
          'Правило ви обираєте самі. Значення за замовчуванням немає, бо з виписки брокера не видно, як оподаткували акції. Якщо продати акції без обраного режиму, kloPIT врахує лише сплачену ціну й позначить вартість придбання як відсутню. Форма залишиться чернеткою, а її значення не можна буде скопіювати.',
        ],
        items: [
          'У Дані → Угоди встановіть режим для кожного лота RSU або ESPP чи одразу для всіх лотів одного символу.',
          'Файл Charles Schwab містить ринкову вартість акції, тому kloPIT може розрахувати оподаткований дохід. У виписках IBI Capital її немає, тому введіть оподаткований дохід самостійно.',
          'Акції з попередніх років, яких немає у ваших файлах, додайте в Дані → Позиції минулих років. Вкажіть дату вестингу або купівлі та повну вартість придбання разом з уже оподаткованим доходом. Вартість придбання 0 підтверджуйте лише для акцій кваліфікованої програми, отриманих безоплатно.',
        ],
      },
    },
    faqTitle: 'Поширені запитання',
    faqPairs: [
      {
        q: 'Чи вартість придбання акцій RSU завжди дорівнює нулю?',
        a: 'Ні. Вона дорівнює нулю лише тоді, коли програма відповідає умовам ст. 24 ч. 11–12b закону про PIT і під час вестингу нічого не оподаткували. Якщо вестинг оподаткували, вартістю придбання є оподаткований тоді дохід.',
      },
      {
        q: 'Чи сплачую я податок двічі за ті самі акції RSU?',
        a: 'Не з тієї самої суми. Якщо вестинг оподаткували, цей дохід є вашою вартістю придбання, тому PIT-38 охоплює лише подальшу зміну ціни акцій. У кваліфікованій програмі весь прибуток оподатковується один раз, під час продажу.',
      },
      {
        q: 'Чи можна мати збиток на акціях RSU або ESPP?',
        a: 'Так, якщо продати їх дешевше, ніж становить вартість придбання у злотих. Якби 10 акцій RSU з прикладу оподаткували під час вестингу, а потім продали по 90 USD за курсом 4,10, ви отримали б 3690 PLN при вартості придбання 4000 PLN. Збиток становить 310 PLN.',
      },
      {
        q: 'Нічого не оподаткували, але я не можу підтвердити, що програма кваліфікована. Що робити?',
        a: 'Не обирайте «Кваліфікований» лише для того, щоб прибрати попередження. Спершу з’ясуйте, чи треба було задекларувати дохід під час отримання акцій: запитайте роботодавця чи податкового консультанта або зверніться по індивідуальну інтерпретацію KIS. kloPIT не може вирішити це за вас.',
      },
    ],
    relatedTitle: 'Пов’язані сторінки',
    relatedLinks: [
      { label: 'IBI Capital: імпорт ESPP', href: '/docs/ibi/espp' },
      { label: 'IBI Capital: імпорт RSU', href: '/docs/ibi/rsu' },
      { label: 'Імпорт із Charles Schwab', href: '/docs/schwab' },
      {
        label: 'Дата угоди чи дата розрахунку',
        href: '/docs/trade-vs-settlement-date',
      },
      { href: '/docs/fifo-accounts', label: 'FIFO на кількох рахунках' },
      {
        href: '/docs/prior-year-losses',
        label: 'Відрахування збитку в наступні роки',
      },
    ],
    sourcesTitle: 'Джерела',
    disclaimer:
      'Освітній огляд, а не податкова консультація. Якщо ви не впевнені, яке правило стосується вашої програми, зверніться по індивідуальну інтерпретацію KIS або до податкового консультанта.',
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
