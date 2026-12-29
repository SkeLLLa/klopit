import {
  docsSources,
  type DocsSourceKey,
} from '#lib/components/docs/grounding.js';
import { getLocale, type Locale } from '#lib/paraglide/runtime.js';

type SectionId =
  | 'rule'
  | 'rulings'
  | 'settings'
  | 'estimates'
  | 'year-end'
  | 'switching'
  | 'correcting'
  | 'pit-8c';

interface Section {
  title: string;
  body: string[];
  items?: string[];
}

interface TableContent {
  headers: string[];
  rows: string[][];
}

interface TradeSettlementPageContent {
  metaTitle: string;
  metaDescription: string;
  pageTitle: string;
  h1: string;
  intro: string;
  sections: Record<SectionId, Section>;
  tables: Record<'settings' | 'estimates' | 'year-end', TableContent>;
  sourcesTitle: string;
  disclaimer: string;
  itemListName: string;
  faqPairs: { q: string; a: string }[];
}

const SOURCES = docsSources({
  keys: [
    'art17',
    'art11a',
    'art24',
    'trading7',
    'kis588488',
    'kis1149-2023',
    'kis716620',
    'eu2025-2075',
    'op81',
  ],
});

/** Section order, with the sources of each paragraph and list item. */
const SECTIONS: {
  id: SectionId;
  body: DocsSourceKey[][];
  items?: DocsSourceKey[][];
}[] = [
  { id: 'rule', body: [['art17', 'art11a'], [], ['art24']] },
  {
    id: 'rulings',
    body: [['art17']],
    items: [['kis588488', 'trading7'], ['kis1149-2023'], ['kis716620']],
  },
  { id: 'settings', body: [[]] },
  { id: 'estimates', body: [[], ['eu2025-2075']], items: [[], [], []] },
  { id: 'year-end', body: [[]], items: [[], [], []] },
  { id: 'switching', body: [[]], items: [[], [], []] },
  { id: 'correcting', body: [['op81'], ['op81']] },
  { id: 'pit-8c', body: [['kis588488']] },
];

const contentByLocale: Record<Locale, TradeSettlementPageContent> = {
  en: {
    metaTitle: 'Trade date vs settlement date in PIT-38 | kloPIT',
    metaDescription:
      'Which date sets the NBP rate and tax year of a share sale in PIT-38: what KIS ruled in 2024 and 2026, T+1 and T+2 estimates, and sales at the end of December.',
    pageTitle: 'Trade date vs settlement date',
    h1: 'Trade date vs settlement date: when does PIT-38 income arise?',
    intro:
      'Income from selling shares arises when ownership passes to the buyer. For exchange trades this is normally the settlement date, not the trade date. New kloPIT sessions therefore use the settlement date for both the NBP rate and the tax year.',
    sections: {
      'rule': {
        title: 'The rule',
        body: [
          'Under art. 17 ust. 1ab pkt 1 of the PIT Act, a sale counts when ownership is transferred. Proceeds, cost and both commissions are converted at the NBP rate from the last business day before the settlement date, and the sale belongs to the year in which it settles.',
          'FIFO order, splits and transfers still follow the execution time. RSU and ESPP lots keep their own acquisition date, because a vest is not a market trade. For shares carried in from earlier years, enter the settlement date of the purchase as the acquisition date.',
          'A short sale counts when the borrowed shares are returned (art. 24 ust. 13). kloPIT takes the settlement date of the purchase that closes the short.',
        ],
      },
      'rulings': {
        title: 'What the tax authority has ruled',
        body: [
          'Individual rulings protect only the person who asked for them, but they show how KIS (the national tax information office) reads the statute. The test is the transfer of ownership. With a foreign custodian, the exact moment is a question of fact.',
        ],
        items: [
          '4 June 2024, shares on the Warsaw exchange: sold on 29 December 2023, settled on 3 January 2024. KIS held that this was income of 2024 and rejected the taxpayer’s view that it belonged to 2023.',
          '29 March 2024, US shares: KIS accepted the settlement date, but said it did not analyse US settlement cycles.',
          '22 October 2026: KIS accepted the settlement date for converting revenue and costs of shares, ETFs and bonds, and the trade date for derivatives.',
        ],
      },
      'settings': {
        title: 'The setting in kloPIT',
        body: [
          'Each session has its own setting on the Settings page. Sessions created before this option existed keep the date they used, so their results do not change until you switch.',
        ],
      },
      'estimates': {
        title: 'How the settlement date is found',
        body: [
          'kloPIT uses the settlement date on the trade when there is one. Otherwise it estimates the date from the trade currency, which stands in for the market:',
          'EU markets move to T+1 on 11 October 2027 under Regulation (EU) 2025/2075.',
        ],
        items: [
          'To correct an estimate, open the trade on Data → Trades and enter the settlement date from your trade confirmation. It cannot be earlier than the trade day.',
          'The standard IBKR Activity Statement has no settlement date per trade. If your file has a “Settle Date” or “Settlement Date” column in the Trades section, kloPIT reads it.',
          'Closures of single exchanges are not modelled. kloPIT shows a notice when an estimate falls close to the end of a year, because one day can then change the tax year. Check those trades against your confirmations.',
        ],
      },
      'year-end': {
        title: 'Sales at the end of December',
        body: [
          'A sale executed in the last days of December can settle in January. It then belongs to the next tax year. Examples of kloPIT’s estimates:',
        ],
        items: [
          'Import the statement of the previous year too. An annual statement lists trades by execution date, so sales from the last days of the previous December are missing from this year’s file, although they can be this year’s income.',
          'Sales executed this December that settle in January are listed as belonging to the next year. They are not in this year’s form.',
          'If you sell to realise a loss in a given year, check the settlement date, not only the trade date.',
        ],
      },
      'switching': {
        title: 'Moving from the trade date to the settlement date',
        body: [
          'If last year’s return used the trade date, sales from the end of last December may already be in it. Under the settlement date they would count again this year. kloPIT therefore asks whether you already declared them, and the form stays a draft until you answer:',
        ],
        items: [
          'Already declared last year: the sales are left out of this year’s result and listed. The shares sold are still used up in FIFO.',
          'Count them this year: they are included now. If last year’s return also contains them, that return has to be corrected.',
          'The opposite gap also exists: with the settlement date last year and the trade date this year, a sale can fall into neither year. kloPIT compares the two sessions and lets you choose the year in which it counts.',
        ],
      },
      'correcting': {
        title: 'Correcting last year’s return',
        body: [
          'The strictly correct route is to correct last year’s return so that it no longer contains those sales, and then declare them in the year they settled (art. 81 of the Tax Ordinance). Leaving them where they were declared avoids double counting, but the year and the rate then follow the trade date.',
          'Since 1 October 2026, a correction that shows an overpayment above PLN 10,000 must include a written justification (art. 81 § 2b).',
        ],
      },
      'pit-8c': {
        title: 'Polish brokers and PIT-8C',
        body: [
          'For trades covered by a PIT-8C, use the figures from that form. In the 2024 ruling the broker issued no PIT-8C for 2023, because the December sale had not yet settled. kloPIT does not import PIT-8C.',
        ],
      },
    },
    tables: {
      'settings': {
        headers: ['Option', 'NBP rate', 'Tax year', 'When to use it'],
        rows: [
          [
            'Settlement date',
            'Day before settlement',
            'Year of settlement',
            'Default in new sessions. It follows the statute as KIS applies it.',
          ],
          [
            'Trade date',
            'Day before the trade',
            'Year of the trade',
            'Only if your broker’s terms transfer ownership on the trade day, or to stay consistent with returns already filed. KIS rejected it in 2024 for shares on the Warsaw exchange, and we found no ruling that accepts it as a rule.',
          ],
          [
            'Settlement date for the rate only',
            'Day before settlement',
            'Year of the trade',
            'Shown only in older sessions that used the former T+2 switch. No position we found supports this mix, so choose one of the other two.',
          ],
        ],
      },
      'estimates': {
        headers: ['Currency', 'Settlement cycle', 'Days skipped'],
        rows: [
          [
            'USD',
            'T+3 before 5 September 2017, T+2 before 28 May 2024, T+1 from that day',
            'Weekends, US settlement holidays',
          ],
          [
            'EUR, PLN, CZK, DKK, HUF, RON, SEK',
            'T+3 before 6 October 2014, T+2 before 11 October 2027, T+1 from that day',
            'Weekends, closing days of the euro payment system (TARGET)',
          ],
          ['CAD', 'T+2 before 27 May 2024, T+1 from that day', 'Weekends only'],
          ['Other currencies', 'T+2', 'Weekends only'],
        ],
      },
      'year-end': {
        headers: ['Currency', 'Trade date', 'Settlement date', 'Tax year'],
        rows: [
          ['PLN', '29 December 2023', '3 January 2024', '2024'],
          ['USD', '30 December 2026', '31 December 2026', '2026'],
          ['USD', '31 December 2026', '4 January 2027', '2027'],
          ['EUR', '29 December 2026', '31 December 2026', '2026'],
          ['EUR', '30 December 2026', '4 January 2027', '2027'],
        ],
      },
    },
    sourcesTitle: 'Sources',
    disclaimer:
      'Educational summary, not tax advice. If a lot depends on the date, ask for an individual KIS ruling or consult a tax adviser.',
    itemListName: 'Date options for securities trades in kloPIT',
    faqPairs: [
      {
        q: 'Does kloPIT use the trade date or the settlement date?',
        a: 'New sessions use the settlement date for both the NBP rate and the tax year. Older sessions keep the trade date until you change it on the Settings page. If the former T+2 switch was on, only the year follows the trade date, and the rate follows an estimated T+2 date.',
      },
      {
        q: 'Can a share sale from 30 or 31 December belong to the next tax year?',
        a: 'Yes. If the sale settles in January, it is income of the new year. KIS ruled so in 2024 for a sale executed on 29 December 2023 and settled on 3 January 2024.',
      },
      {
        q: 'What if my broker does not show a settlement date?',
        a: 'kloPIT estimates it from the trade currency: T+1 for US dollars since 28 May 2024 and Canadian dollars since 27 May 2024, and T+2 for most other currencies. You can enter the exact date on the trade.',
      },
    ],
  },
  pl: {
    metaTitle: 'Data transakcji czy rozrachunku w PIT-38 | kloPIT',
    metaDescription:
      'Która data decyduje o kursie NBP i roku podatkowym sprzedaży akcji w PIT-38: interpretacje KIS z 2024 i 2026 roku, szacowanie T+1 i T+2, sprzedaż pod koniec grudnia.',
    pageTitle: 'Data transakcji a data rozrachunku',
    h1: 'Data transakcji a data rozrachunku: kiedy powstaje przychód w PIT-38?',
    intro:
      'Przychód ze sprzedaży akcji powstaje w chwili przeniesienia własności na nabywcę. W transakcjach giełdowych jest to zwykle data rozrachunku, a nie data transakcji. Dlatego nowe sesje kloPIT stosują datę rozrachunku zarówno do kursu NBP, jak i do roku podatkowego.',
    sections: {
      'rule': {
        title: 'Zasada',
        body: [
          'Zgodnie z art. 17 ust. 1ab pkt 1 ustawy o PIT o przychodzie decyduje przeniesienie własności. Przychód, koszt i obie prowizje są przeliczane kursem NBP z ostatniego dnia roboczego przed datą rozrachunku, a sprzedaż należy do roku, w którym została rozliczona.',
          'Kolejność FIFO, splity i transfery nadal wynikają z czasu wykonania transakcji. Pakiety RSU i ESPP zachowują własną datę nabycia, bo przyznanie akcji nie jest transakcją giełdową. Dla akcji z lat ubiegłych jako datę nabycia wpisz datę rozrachunku zakupu.',
          'Krótka sprzedaż jest rozliczana w dniu zwrotu pożyczonych akcji (art. 24 ust. 13). kloPIT przyjmuje datę rozrachunku zakupu, który zamyka pozycję.',
        ],
      },
      'rulings': {
        title: 'Co orzekł organ podatkowy',
        body: [
          'Interpretacja indywidualna chroni tylko osobę, która o nią wystąpiła, ale pokazuje, jak Krajowa Informacja Skarbowa (KIS) rozumie przepis. Decyduje przeniesienie własności. Gdy akcje przechowuje zagraniczny depozytariusz, dokładna chwila jest kwestią faktów.',
        ],
        items: [
          '4 czerwca 2024, akcje notowane na GPW: sprzedaż 29 grudnia 2023, rozliczenie 3 stycznia 2024. KIS uznała, że to dochód roku 2024, i odrzuciła stanowisko podatnika, który chciał go wykazać za 2023 rok.',
          '29 marca 2024, akcje amerykańskie: KIS zaakceptowała datę rozrachunku, ale zastrzegła, że nie analizuje amerykańskich cykli rozliczeniowych.',
          '22 października 2026: KIS zaakceptowała datę rozrachunku przy przeliczaniu przychodów i kosztów z akcji, ETF-ów i obligacji, a datę transakcji dla instrumentów pochodnych.',
        ],
      },
      'settings': {
        title: 'Ustawienie w kloPIT',
        body: [
          'Każda sesja ma własne ustawienie na stronie Ustawienia. Sesje utworzone przed wprowadzeniem tej opcji zachowują dotychczasową datę, więc ich wyniki nie zmienią się, dopóki nie przełączysz ustawienia.',
        ],
      },
      'estimates': {
        title: 'Jak ustalana jest data rozrachunku',
        body: [
          'kloPIT używa daty rozrachunku zapisanej przy transakcji, jeśli ją zna. W przeciwnym razie szacuje ją na podstawie waluty transakcji, która zastępuje informację o rynku:',
          'Rynki UE przechodzą na T+1 od 11 października 2027 na podstawie rozporządzenia (UE) 2025/2075.',
        ],
        items: [
          'Aby poprawić szacunek, otwórz transakcję w Dane → Transakcje i wpisz datę rozrachunku z potwierdzenia transakcji. Nie może być wcześniejsza niż dzień transakcji.',
          'Standardowy Activity Statement z IBKR nie zawiera daty rozrachunku poszczególnych transakcji. Jeśli Twój plik ma w sekcji Trades kolumnę „Settle Date” lub „Settlement Date”, kloPIT ją odczyta.',
          'Dni wolne pojedynczych giełd nie są uwzględniane. Gdy szacunek wypada blisko końca roku, kloPIT pokazuje uwagę, bo jeden dzień może wtedy zmienić rok podatkowy. Porównaj te transakcje z potwierdzeniami.',
        ],
      },
      'year-end': {
        title: 'Sprzedaż pod koniec grudnia',
        body: [
          'Sprzedaż wykonana w ostatnich dniach grudnia może zostać rozliczona w styczniu. Należy wtedy do następnego roku podatkowego. Przykłady szacunków kloPIT:',
        ],
        items: [
          'Zaimportuj także statement z poprzedniego roku. Roczny statement zawiera transakcje według daty wykonania, więc w tegorocznym pliku brakuje sprzedaży z ostatnich dni poprzedniego grudnia, choć mogą być tegorocznym przychodem.',
          'Sprzedaże wykonane w tym grudniu i rozliczone w styczniu są wymienione jako należące do następnego roku. Nie ma ich w tegorocznym formularzu.',
          'Jeśli sprzedajesz, aby zrealizować stratę w danym roku, sprawdź datę rozrachunku, a nie tylko datę transakcji.',
        ],
      },
      'switching': {
        title: 'Przejście z daty transakcji na datę rozrachunku',
        body: [
          'Jeśli zeszłoroczne zeznanie opierało się na dacie transakcji, sprzedaże z końca grudnia mogły już się w nim znaleźć. Według daty rozrachunku zostałyby policzone drugi raz w tym roku. Dlatego kloPIT pyta, czy zostały już wykazane, a formularz pozostaje wersją roboczą do czasu odpowiedzi:',
        ],
        items: [
          'Wykazane w zeszłym roku: sprzedaże nie wchodzą do tegorocznego wyniku i są wymienione na liście. Sprzedane akcje nadal są zużywane w FIFO.',
          'Licz w tym roku: sprzedaże wchodzą do tegorocznego wyniku. Jeśli są też w zeszłorocznym zeznaniu, trzeba je skorygować.',
          'Istnieje też luka odwrotna: przy dacie rozrachunku w zeszłym roku i dacie transakcji w tym roku sprzedaż może nie trafić do żadnego z nich. kloPIT porównuje obie sesje i pozwala wybrać rok, w którym sprzedaż się liczy.',
        ],
      },
      'correcting': {
        title: 'Korekta zeszłorocznego zeznania',
        body: [
          'Ściśle poprawna droga to skorygować zeszłoroczne zeznanie, tak aby nie zawierało tych sprzedaży, a następnie wykazać je w roku rozliczenia (art. 81 Ordynacji podatkowej). Pozostawienie ich tam, gdzie zostały wykazane, zapobiega podwójnemu liczeniu, ale rok i kurs wynikają wtedy z daty transakcji.',
          'Od 1 października 2026 korekta, z której wynika nadpłata większa niż 10 000 zł, wymaga pisemnego uzasadnienia (art. 81 § 2b).',
        ],
      },
      'pit-8c': {
        title: 'Polscy brokerzy i PIT-8C',
        body: [
          'Dla transakcji objętych PIT-8C użyj kwot z tego formularza. W sprawie z 2024 roku biuro maklerskie nie wystawiło PIT-8C za 2023 rok, bo grudniowa sprzedaż nie była jeszcze rozliczona. kloPIT nie importuje PIT-8C.',
        ],
      },
    },
    tables: {
      'settings': {
        headers: ['Opcja', 'Kurs NBP', 'Rok podatkowy', 'Kiedy stosować'],
        rows: [
          [
            'Data rozrachunku',
            'Dzień przed rozrachunkiem',
            'Rok rozrachunku',
            'Domyślna w nowych sesjach. Odpowiada przepisowi w rozumieniu KIS.',
          ],
          [
            'Data transakcji',
            'Dzień przed transakcją',
            'Rok transakcji',
            'Tylko gdy regulamin brokera przenosi własność w dniu transakcji albo dla spójności ze złożonymi już zeznaniami. W 2024 roku KIS odrzuciła ją dla akcji z GPW, a nie znaleźliśmy interpretacji, która przyjmuje ją jako zasadę.',
          ],
          [
            'Data rozrachunku tylko dla kursu',
            'Dzień przed rozrachunkiem',
            'Rok transakcji',
            'Widoczna tylko w starszych sesjach z dawnym przełącznikiem T+2. Nie znaleźliśmy stanowiska, które wspiera takie połączenie, więc wybierz jedną z dwóch pozostałych opcji.',
          ],
        ],
      },
      'estimates': {
        headers: ['Waluta', 'Cykl rozliczeniowy', 'Pomijane dni'],
        rows: [
          [
            'USD',
            'T+3 przed 5 września 2017, T+2 przed 28 maja 2024, od tego dnia T+1',
            'Weekendy, dni bez rozliczeń w USA',
          ],
          [
            'EUR, PLN, CZK, DKK, HUF, RON, SEK',
            'T+3 przed 6 października 2014, T+2 przed 11 października 2027, od tego dnia T+1',
            'Weekendy, dni zamknięcia systemu płatności euro (TARGET)',
          ],
          ['CAD', 'T+2 przed 27 maja 2024, od tego dnia T+1', 'Tylko weekendy'],
          ['Inne waluty', 'T+2', 'Tylko weekendy'],
        ],
      },
      'year-end': {
        headers: [
          'Waluta',
          'Data transakcji',
          'Data rozrachunku',
          'Rok podatkowy',
        ],
        rows: [
          ['PLN', '29 grudnia 2023', '3 stycznia 2024', '2024'],
          ['USD', '30 grudnia 2026', '31 grudnia 2026', '2026'],
          ['USD', '31 grudnia 2026', '4 stycznia 2027', '2027'],
          ['EUR', '29 grudnia 2026', '31 grudnia 2026', '2026'],
          ['EUR', '30 grudnia 2026', '4 stycznia 2027', '2027'],
        ],
      },
    },
    sourcesTitle: 'Źródła',
    disclaimer:
      'Opracowanie edukacyjne, nie porada podatkowa. Jeśli od daty zależy duża kwota, wystąp o interpretację indywidualną KIS lub skonsultuj się z doradcą podatkowym.',
    itemListName: 'Opcje daty transakcji papierami wartościowymi w kloPIT',
    faqPairs: [
      {
        q: 'Czy kloPIT używa daty transakcji czy daty rozrachunku?',
        a: 'Nowe sesje używają daty rozrachunku zarówno do kursu NBP, jak i do roku podatkowego. Starsze sesje zachowują datę transakcji, dopóki nie zmienisz jej na stronie Ustawienia. Jeśli dawny przełącznik T+2 był włączony, według daty transakcji ustalany jest tylko rok, a kurs według szacowanej daty T+2.',
      },
      {
        q: 'Czy sprzedaż akcji z 30 lub 31 grudnia może należeć do następnego roku podatkowego?',
        a: 'Tak. Jeśli sprzedaż zostanie rozliczona w styczniu, jest przychodem nowego roku. Tak orzekła KIS w 2024 roku w sprawie sprzedaży z 29 grudnia 2023, rozliczonej 3 stycznia 2024.',
      },
      {
        q: 'Co zrobić, jeśli broker nie podaje daty rozrachunku?',
        a: 'kloPIT szacuje ją na podstawie waluty transakcji: T+1 dla dolara amerykańskiego od 28 maja 2024 i kanadyjskiego od 27 maja 2024, a T+2 dla większości innych walut. Dokładną datę możesz wpisać przy transakcji.',
      },
    ],
  },
  uk: {
    metaTitle: 'Дата угоди чи дата розрахунку в PIT-38 | kloPIT',
    metaDescription:
      'Яка дата визначає курс NBP і податковий рік продажу акцій у PIT-38: інтерпретації KIS 2024 і 2026 років, оцінка T+1 і T+2, продаж наприкінці грудня.',
    pageTitle: 'Дата угоди і дата розрахунку',
    h1: 'Дата угоди чи дата розрахунку: коли виникає дохід у PIT-38?',
    intro:
      'Дохід від продажу акцій виникає в момент переходу права власності до покупця. Для біржових угод це зазвичай дата розрахунку, а не дата угоди. Тому нові сесії kloPIT застосовують дату розрахунку і до курсу NBP, і до податкового року.',
    sections: {
      'rule': {
        title: 'Правило',
        body: [
          'Згідно зі ст. 17 ч. 1ab п. 1 закону про PIT дохід визначається моментом переходу права власності. Виручка, вартість та обидві комісії перераховуються за курсом NBP з останнього робочого дня перед датою розрахунку, а продаж належить до року, в якому його розраховано.',
          'Порядок FIFO, спліти й перекази, як і раніше, визначає час виконання угоди. Лоти RSU та ESPP зберігають власну дату набуття, бо вестинг не є біржовою угодою. Для акцій з минулих років вкажіть датою набуття дату розрахунку купівлі.',
          'Короткий продаж враховується в день повернення позичених акцій (ст. 24 ч. 13). kloPIT бере дату розрахунку купівлі, яка закриває позицію.',
        ],
      },
      'rulings': {
        title: 'Що вирішив податковий орган',
        body: [
          'Індивідуальна інтерпретація захищає лише того, хто її отримав, але показує, як Національна податкова інформація (KIS) розуміє закон. Вирішальним є перехід права власності. Якщо акції зберігає іноземний депозитарій, точний момент є питанням фактів.',
        ],
        items: [
          '4 червня 2024, акції на Варшавській біржі: продаж 29 грудня 2023, розрахунок 3 січня 2024. KIS визнала це доходом 2024 року і відхилила позицію платника, який хотів задекларувати його за 2023 рік.',
          '29 березня 2024, акції США: KIS прийняла дату розрахунку, але зазначила, що не аналізує американські цикли розрахунків.',
          '22 жовтня 2026: KIS прийняла дату розрахунку для перерахунку доходів і витрат за акціями, ETF та облігаціями, а дату угоди для похідних інструментів.',
        ],
      },
      'settings': {
        title: 'Налаштування в kloPIT',
        body: [
          'Кожна сесія має власне налаштування на сторінці Налаштування. Сесії, створені до появи цієї опції, зберігають попередню дату, тому їхні результати не зміняться, доки ви її не перемкнете.',
        ],
      },
      'estimates': {
        title: 'Як визначається дата розрахунку',
        body: [
          'kloPIT використовує дату розрахунку, вказану в угоді, якщо вона є. Інакше дата оцінюється за валютою угоди, яка замінює інформацію про ринок:',
          'Ринки ЄС переходять на T+1 з 11 жовтня 2027 згідно з Регламентом (ЄС) 2025/2075.',
        ],
        items: [
          'Щоб виправити оцінку, відкрийте угоду в Дані → Угоди та введіть дату розрахунку з підтвердження угоди. Вона не може бути раніше дня угоди.',
          'Стандартний Activity Statement від IBKR не містить дати розрахунку окремих угод. Якщо у вашому файлі в секції Trades є стовпець «Settle Date» або «Settlement Date», kloPIT його прочитає.',
          'Вихідні окремих бірж не враховуються. Коли оцінка припадає близько до кінця року, kloPIT показує примітку, бо один день може тоді змінити податковий рік. Звірте такі угоди з підтвердженнями.',
        ],
      },
      'year-end': {
        title: 'Продаж наприкінці грудня',
        body: [
          'Продаж, виконаний в останні дні грудня, може бути розрахований у січні. Тоді він належить до наступного податкового року. Приклади оцінок kloPIT:',
        ],
        items: [
          'Імпортуйте також звіт за попередній рік. Річний звіт містить угоди за датою виконання, тому в цьогорічному файлі немає продажів з останніх днів попереднього грудня, хоча вони можуть бути цьогорічним доходом.',
          'Продажі, виконані цього грудня та розраховані в січні, показано як такі, що належать до наступного року. У цьогорічній формі їх немає.',
          'Якщо ви продаєте, щоб зафіксувати збиток у певному році, перевірте дату розрахунку, а не лише дату угоди.',
        ],
      },
      'switching': {
        title: 'Перехід з дати угоди на дату розрахунку',
        body: [
          'Якщо торішня декларація ґрунтувалася на даті угоди, продажі з кінця грудня могли вже потрапити до неї. За датою розрахунку їх було б пораховано вдруге цього року. Тому kloPIT запитує, чи ви їх уже задекларували, а форма залишається чернеткою, доки ви не відповісте:',
        ],
        items: [
          'Уже задекларовано торік: продажі не входять до цьогорічного результату і показані списком. Продані акції все одно списуються за FIFO.',
          'Врахувати цього року: продажі входять до цьогорічного результату. Якщо вони є і в торішній декларації, її треба виправити.',
          'Є і протилежна прогалина: якщо торік діяла дата розрахунку, а цього року дата угоди, продаж може не потрапити до жодного року. kloPIT порівнює обидві сесії та дає змогу обрати рік, у якому враховано продаж.',
        ],
      },
      'correcting': {
        title: 'Виправлення торішньої декларації',
        body: [
          'Строго правильний шлях: виправити торішню декларацію, щоб вона не містила цих продажів, а потім задекларувати їх у році розрахунку (ст. 81 закону Ordynacja podatkowa). Якщо залишити їх там, де їх задекларовано, подвійного обліку не буде, але рік і курс тоді відповідають даті угоди.',
          'З 1 жовтня 2026 виправлення, з якого випливає переплата понад 10 000 PLN, потребує письмового обґрунтування (ст. 81 § 2b).',
        ],
      },
      'pit-8c': {
        title: 'Польські брокери та PIT-8C',
        body: [
          'Для угод, охоплених PIT-8C, використовуйте суми з цієї форми. У справі 2024 року брокер не видав PIT-8C за 2023 рік, бо грудневий продаж ще не було розраховано. kloPIT не імпортує PIT-8C.',
        ],
      },
    },
    tables: {
      'settings': {
        headers: ['Опція', 'Курс NBP', 'Податковий рік', 'Коли обирати'],
        rows: [
          [
            'Дата розрахунку',
            'День перед розрахунком',
            'Рік розрахунку',
            'Типова в нових сесіях. Відповідає закону в розумінні KIS.',
          ],
          [
            'Дата угоди',
            'День перед угодою',
            'Рік угоди',
            'Лише якщо за умовами брокера право власності переходить у день угоди або для узгодженості з уже поданими деклараціями. У 2024 році KIS відхилила її для акцій Варшавської біржі, а інтерпретації, яка приймає її як правило, ми не знайшли.',
          ],
          [
            'Дата розрахунку лише для курсу',
            'День перед розрахунком',
            'Рік угоди',
            'Видно лише в старіших сесіях із колишнім перемикачем T+2. Ми не знайшли позиції, яка підтримує таке поєднання, тому оберіть одну з двох інших опцій.',
          ],
        ],
      },
      'estimates': {
        headers: ['Валюта', 'Цикл розрахунків', 'Пропущені дні'],
        rows: [
          [
            'USD',
            'T+3 до 5 вересня 2017, T+2 до 28 травня 2024, від цього дня T+1',
            'Вихідні, дні без розрахунків у США',
          ],
          [
            'EUR, PLN, CZK, DKK, HUF, RON, SEK',
            'T+3 до 6 жовтня 2014, T+2 до 11 жовтня 2027, від цього дня T+1',
            'Вихідні, дні закриття платіжної системи євро (TARGET)',
          ],
          ['CAD', 'T+2 до 27 травня 2024, від цього дня T+1', 'Лише вихідні'],
          ['Інші валюти', 'T+2', 'Лише вихідні'],
        ],
      },
      'year-end': {
        headers: ['Валюта', 'Дата угоди', 'Дата розрахунку', 'Податковий рік'],
        rows: [
          ['PLN', '29 грудня 2023', '3 січня 2024', '2024'],
          ['USD', '30 грудня 2026', '31 грудня 2026', '2026'],
          ['USD', '31 грудня 2026', '4 січня 2027', '2027'],
          ['EUR', '29 грудня 2026', '31 грудня 2026', '2026'],
          ['EUR', '30 грудня 2026', '4 січня 2027', '2027'],
        ],
      },
    },
    sourcesTitle: 'Джерела',
    disclaimer:
      'Освітній огляд, а не податкова консультація. Якщо від дати залежить значна сума, зверніться по індивідуальну інтерпретацію KIS або до податкового консультанта.',
    itemListName: 'Варіанти дати для угод із цінними паперами в kloPIT',
    faqPairs: [
      {
        q: 'kloPIT використовує дату угоди чи дату розрахунку?',
        a: 'Нові сесії використовують дату розрахунку і для курсу NBP, і для податкового року. Старіші сесії зберігають дату угоди, доки ви не зміните її на сторінці Налаштування. Якщо колишній перемикач T+2 було ввімкнено, за датою угоди визначається лише рік, а курс за орієнтовною датою T+2.',
      },
      {
        q: 'Чи може продаж акцій 30 або 31 грудня належати до наступного податкового року?',
        a: 'Так. Якщо продаж розраховано в січні, це дохід нового року. Так KIS вирішила у 2024 році щодо продажу від 29 грудня 2023, розрахованого 3 січня 2024.',
      },
      {
        q: 'Що робити, якщо брокер не вказує дату розрахунку?',
        a: 'kloPIT оцінює її за валютою угоди: T+1 для долара США з 28 травня 2024 і канадського долара з 27 травня 2024, а T+2 для більшості інших валют. Точну дату можна ввести в угоді.',
      },
    ],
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
      datePublished: '2026-05-01',
      dateModified: '2026-12-29',
      jsonLd: [
        {
          '@type': 'ItemList',
          'name': content.itemListName,
          'itemListElement': content.tables.settings.rows.map(
            ([option, , , when], index) => ({
              '@type': 'ListItem',
              'position': index + 1,
              'name': option,
              'description': when,
            }),
          ),
        },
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
