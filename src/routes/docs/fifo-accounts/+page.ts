import {
  docsSources,
  type DocsSourceKey,
} from '#lib/components/docs/grounding.js';
import { getLocale, type Locale } from '#lib/paraglide/runtime.js';

type SectionId = 'accounts' | 'lots' | 'transfer' | 'klopit' | 'draft';

interface Section {
  title: string;
  body: string[];
  items?: string[];
}

interface TableContent {
  headers: string[];
  rows: string[][];
}

interface FifoAccountsPageContent {
  metaTitle: string;
  metaDescription: string;
  pageTitle: string;
  h1: string;
  intro: string;
  sections: Record<SectionId, Section>;
  tables: Record<'accounts' | 'transfer', TableContent>;
  faqTitle: string;
  faqPairs: { q: string; a: string }[];
  relatedTitle: string;
  related: { href: string; label: string }[];
  sourcesTitle: string;
  disclaimer: string;
}

const SOURCES = docsSources({
  keys: ['art24', 'art17', 'art30b', 'kis698271', 'kis2-2025'],
});

/** Section order, with the sources of each paragraph and list item. */
const SECTIONS: {
  id: SectionId;
  body: DocsSourceKey[][];
  items?: DocsSourceKey[][];
}[] = [
  { id: 'accounts', body: [['art24', 'kis698271'], ['art30b']] },
  { id: 'lots', body: [['art24'], []], items: [['kis698271'], ['kis2-2025']] },
  { id: 'transfer', body: [['art17', 'art24'], [], []] },
  { id: 'klopit', body: [[]], items: [[], [], []] },
  { id: 'draft', body: [[]], items: [[], [], []] },
];

const contentByLocale: Record<Locale, FifoAccountsPageContent> = {
  en: {
    metaTitle: 'FIFO across brokerage accounts in PIT-38 | kloPIT',
    metaDescription:
      'FIFO in PIT-38 runs separately for each securities account. See an example with two brokers, when you can choose the lots, and what a share transfer changes.',
    pageTitle: 'FIFO across accounts',
    h1: 'Does FIFO run per account, and what if I move shares?',
    intro:
      'FIFO runs separately for each securities account. A sale at one broker never uses up shares held at another, even if you bought those earlier. Moving shares between your own accounts is, in our reading, not a sale: the shares keep their original cost and purchase date and join the queue of the new account.',
    sections: {
      accounts: {
        title: 'Does FIFO run separately for each account?',
        body: [
          'Yes. Art. 24 ust. 10 of the PIT Act says that when you cannot tell which shares you sold, you sold the ones bought first, and that this rule applies separately to each securities account. Example: you hold 10 shares bought for PLN 100 each in account A and 10 of the same shares bought later for PLN 200 each in account B. You sell 10 from account B for PLN 250 each. Amounts are without commissions:',
          'Two accounts at the same broker are also two queues. The results of all accounts still go into one PIT-38, so a loss in one account reduces a gain in another in the same year.',
        ],
      },
      lots: {
        title: 'Can I choose which shares I sell?',
        body: [
          'FIFO is the rule for shares you cannot identify. If you can show which shares you sold and what they cost, their actual cost counts. The National Tax Information office (KIS) has confirmed this in individual rulings, which protect only the person who asked:',
          'kloPIT uses the actual lot only for IBI statements, where one document contains both the purchase and the sale. It does not read a lot you chose at Interactive Brokers or Schwab and applies FIFO there. If you chose other lots, the kloPIT result for that sale will not match your choice.',
        ],
        items: [
          '25 June 2026, a foreign broker: a taxpayer who picks specific lots in the broker’s system, and can document the choice, may use the cost of those lots instead of FIFO.',
          '15 May 2025, shares of a company listed in Warsaw: KIS accepted the actual price of shares bought in a block, although older shares of the same company were in the same account.',
        ],
      },
      transfer: {
        title: 'What happens when I move shares to another broker?',
        body: [
          'Tax arises on a sale for consideration. When you move shares between your own accounts, you remain the owner and receive nothing in return, so there is no income to report. The act does not say what happens to the FIFO order. This is our reading, and we found no ruling that settles it: the oldest shares of the source account move first, keep their cost and purchase date, and take their place in the new account by that date. If the brokers’ documents show which lots were moved, those lots move, not the oldest ones. kloPIT always moves the oldest shares first, so its result may then differ.',
          'Take the example above, but move the 10 shares from account A to account B before the sale. Account B now holds 20 shares, and the oldest are those bought for PLN 100. The sale of 10 shares gives:',
          'The transfer does not change the total gain, only its order. If you later sell the other 10 shares, bought for PLN 200, their higher cost counts then. Keep the purchase confirmations from the old broker, because the new one may not show the original price.',
        ],
      },
      klopit: {
        title: 'How do I enter several accounts in kloPIT?',
        body: [
          'kloPIT keeps a separate queue for each account and instrument. To get the right result:',
        ],
        items: [
          'Import the statements of all brokers into the same session and check the Account column on the Data page.',
          'If you moved shares, choose Data → Corporate Actions → Add transfer. Enter the date, the number of shares and both accounts. kloPIT does not import transfers from an IBKR statement; it only reports that it found them.',
          'If you bought the shares before your first imported statement, add them on the Carry-in tab with their cost and purchase date. Use the account that held them at the end of that year.',
        ],
      },
      draft: {
        title: 'When does a missing transfer make the form a draft?',
        body: [
          'kloPIT never moves shares between accounts by itself, because a guess could change your tax. The form stays a draft when:',
        ],
        items: [
          'an account sold more shares than it held. If another account held them, kloPIT suggests a transfer; otherwise it asks for the missing carry-in. Until then the missing shares have a cost of 0.',
          'you entered a transfer of more shares than the source account had, and then sold shares in the new account. Add the missing purchase in the source account.',
          'some rows have no account and assigning them could change the result. Set their account on the Data page.',
        ],
      },
    },
    tables: {
      accounts: {
        headers: ['Method', 'Proceeds', 'Cost', 'Gain'],
        rows: [
          ['Separate queue per account (correct)', '2,500', '2,000', '500'],
          ['One queue for both accounts (wrong)', '2,500', '1,000', '1,500'],
        ],
      },
      transfer: {
        headers: ['Situation', 'Proceeds', 'Cost', 'Gain'],
        rows: [
          ['Sale from account B, no transfer', '2,500', '2,000', '500'],
          ['Same sale after moving A to B', '2,500', '1,000', '1,500'],
        ],
      },
    },
    faqTitle: 'Common questions',
    faqPairs: [
      {
        q: 'Do I file a separate PIT-38 for each broker?',
        a: 'No. You add up the proceeds and costs from all accounts in one PIT-38. Only the FIFO order is kept separately for each account.',
      },
      {
        q: 'Does the purchase date change when shares reach a new broker?',
        a: 'In our reading, no. The purchase date and cost stay the same, and the transfer date matters only for when the shares can be sold from the new account.',
      },
      {
        q: 'I moved the shares in an earlier year. Do I need to enter the transfer?',
        a: 'Not if you start from the year-end position. Add the shares as a carry-in in the new account, with their original cost and purchase date. If you import the older statements instead, add the transfer as well.',
      },
    ],
    relatedTitle: 'Related pages',
    related: [
      { href: '/data', label: 'Data: accounts, carry-in and transfers' },
      {
        href: '/docs/trade-vs-settlement-date',
        label: 'Trade date or settlement date in PIT-38',
      },
      { href: '/docs/brokers', label: 'Supported brokers' },
      { href: '/docs/ibi', label: 'IBI: import of RSU and ESPP documents' },
      { href: '/docs/rsu-espp', label: 'Cost of RSU and ESPP shares' },
      {
        href: '/docs/prior-year-losses',
        label: 'Deducting a loss in later years',
      },
    ],
    sourcesTitle: 'Sources',
    disclaimer:
      'Educational overview, not tax advice. If a transfer affects a large amount, request an individual KIS ruling or ask a tax adviser.',
  },
  pl: {
    metaTitle: 'FIFO na kilku rachunkach maklerskich w PIT-38 | kloPIT',
    metaDescription:
      'FIFO w PIT-38 stosuje się odrębnie dla każdego rachunku. Przykład z dwoma brokerami, wybór konkretnych akcji do sprzedaży i skutki przeniesienia akcji.',
    pageTitle: 'FIFO na kilku rachunkach',
    h1: 'Czy FIFO liczy się osobno dla każdego rachunku i co się zmienia po przeniesieniu akcji?',
    intro:
      'FIFO stosuje się odrębnie dla każdego rachunku papierów wartościowych. Sprzedaż u jednego brokera nie zużywa akcji zapisanych u drugiego, nawet jeśli te kupiono wcześniej. Przeniesienie akcji między własnymi rachunkami nie jest, w naszej ocenie, sprzedażą: akcje zachowują pierwotny koszt i datę nabycia, a na nowym rachunku trafiają do jego kolejki FIFO.',
    sections: {
      accounts: {
        title: 'Czy FIFO stosuje się osobno dla każdego rachunku?',
        body: [
          'Tak. Zgodnie z art. 24 ust. 10 ustawy o PIT, jeśli nie da się ustalić, które papiery zostały sprzedane, przyjmuje się, że były to papiery nabyte najwcześniej. Zasadę tę stosuje się odrębnie dla każdego rachunku papierów wartościowych. Przykład: na rachunku A masz 10 akcji kupionych po 100 zł, a na rachunku B 10 takich samych akcji kupionych później po 200 zł. Sprzedajesz 10 akcji z rachunku B po 250 zł. Kwoty w złotych, bez prowizji:',
          'Dwa rachunki u tego samego brokera to również dwie kolejki. Wyniki ze wszystkich rachunków trafiają jednak do jednego PIT-38, więc strata na jednym rachunku pomniejsza dochód z drugiego w tym samym roku.',
        ],
      },
      lots: {
        title: 'Czy mogę wybrać, które akcje sprzedaję?',
        body: [
          'FIFO dotyczy papierów, których nie da się zidentyfikować. Jeśli potrafisz wykazać, które akcje zostały sprzedane i ile kosztowały, liczy się ich rzeczywisty koszt nabycia. Potwierdziła to Krajowa Informacja Skarbowa (KIS) w interpretacjach indywidualnych, które chronią tylko wnioskodawcę:',
          'kloPIT rozlicza konkretne pakiety tylko w dokumentach IBI, bo jeden dokument zawiera tam i zakup, i sprzedaż. Nie odczytuje pakietów wskazanych w Interactive Brokers ani Schwab i stosuje tam FIFO. Jeśli wskazano inne pakiety, wynik tej sprzedaży w kloPIT nie będzie zgodny z tym wyborem.',
        ],
        items: [
          '25 czerwca 2026 r., zagraniczny broker: podatnik, który wskazuje konkretne pakiety w systemie brokera i potrafi to udokumentować, może rozliczyć koszt tych pakietów zamiast stosować FIFO.',
          '15 maja 2025 r., akcje spółki notowanej na GPW: KIS zaakceptowała rzeczywistą cenę akcji kupionych w transakcji pakietowej, choć na tym samym rachunku były też starsze akcje tej spółki.',
        ],
      },
      transfer: {
        title: 'Co się dzieje po przeniesieniu akcji do innego brokera?',
        body: [
          'Podatek powstaje przy odpłatnym zbyciu. Gdy przenosisz akcje między własnymi rachunkami, nadal są Twoje i nic za nie nie otrzymujesz, więc nie ma przychodu do wykazania. Ustawa nie mówi, co dzieje się wtedy z kolejnością FIFO. Poniższa zasada to nasze odczytanie przepisów; nie znaleźliśmy interpretacji KIS, która by to rozstrzygała. Najpierw przenoszone są najstarsze akcje z rachunku źródłowego. Zachowują koszt i datę nabycia i według tej daty ustawiają się w kolejce na nowym rachunku. Jeśli z dokumentów brokerów wynika, które pakiety przeniesiono, przechodzą właśnie te pakiety, a nie najstarsze. kloPIT zawsze przenosi najpierw najstarsze akcje, więc jego wynik może się wtedy różnić.',
          'Wróćmy do przykładu, ale załóżmy, że przed sprzedażą 10 akcji przeniesiono z rachunku A na rachunek B. Na rachunku B jest teraz 20 akcji, a najstarsze są te kupione po 100 zł. Sprzedaż 10 akcji daje:',
          'Przeniesienie nie zmienia łącznego dochodu, tylko kolejność jego rozliczenia. Przy późniejszej sprzedaży pozostałych 10 akcji, kupionych po 200 zł, w kosztach znajdzie się ich wyższa cena. Zachowaj potwierdzenia zakupu od poprzedniego brokera, bo nowy może nie pokazywać pierwotnej ceny.',
        ],
      },
      klopit: {
        title: 'Jak rozliczyć kilka rachunków w kloPIT?',
        body: [
          'kloPIT prowadzi osobną kolejkę dla każdego rachunku i instrumentu. Aby wynik był prawidłowy:',
        ],
        items: [
          'Zaimportuj wyciągi od wszystkich brokerów do tej samej sesji i sprawdź kolumnę Rachunek na stronie Dane.',
          'Jeśli akcje były przenoszone, wybierz Dane → Zdarzenia korporacyjne → Dodaj przeniesienie. Podaj datę, liczbę akcji i oba rachunki. kloPIT nie importuje przeniesień z wyciągu IBKR, tylko informuje, że je znalazł.',
          'Akcje kupione przed okresem pierwszego zaimportowanego wyciągu dodaj w zakładce Pozycje z lat ubiegłych, z kosztem i datą nabycia. Wskaż rachunek, na którym były na koniec danego roku.',
        ],
      },
      draft: {
        title:
          'Kiedy z powodu brakującego przeniesienia formularz pozostaje wersją roboczą?',
        body: [
          'kloPIT nigdy sam nie przenosi akcji między rachunkami, bo błędne założenie mogłoby zmienić podatek. Formularz pozostaje wersją roboczą, gdy:',
        ],
        items: [
          'z rachunku sprzedano więcej akcji, niż na nim było. Jeśli miał je inny rachunek, kloPIT proponuje przeniesienie, a w przeciwnym razie prosi o brakującą pozycję z lat ubiegłych. Do tego czasu brakujące akcje mają koszt 0.',
          'wpisano przeniesienie większej liczby akcji, niż było na rachunku źródłowym, a potem sprzedano akcje z nowego rachunku. Dodaj brakujący zakup na rachunku źródłowym.',
          'część wierszy nie ma rachunku, a jego przypisanie mogłoby zmienić wynik. Uzupełnij rachunek na stronie Dane.',
        ],
      },
    },
    tables: {
      accounts: {
        headers: ['Sposób liczenia', 'Przychód', 'Koszt', 'Dochód'],
        rows: [
          [
            'Osobna kolejka dla każdego rachunku (prawidłowo)',
            '2500',
            '2000',
            '500',
          ],
          [
            'Wspólna kolejka dla obu rachunków (błędnie)',
            '2500',
            '1000',
            '1500',
          ],
        ],
      },
      transfer: {
        headers: ['Sytuacja', 'Przychód', 'Koszt', 'Dochód'],
        rows: [
          ['Sprzedaż z rachunku B bez przeniesienia', '2500', '2000', '500'],
          [
            'Ta sama sprzedaż po przeniesieniu akcji z A na B',
            '2500',
            '1000',
            '1500',
          ],
        ],
      },
    },
    faqTitle: 'Najczęstsze pytania',
    faqPairs: [
      {
        q: 'Czy dla każdego brokera składa się osobny PIT-38?',
        a: 'Nie. Przychody i koszty ze wszystkich rachunków sumuje się w jednym PIT-38. Osobno dla każdego rachunku ustala się tylko kolejność FIFO.',
      },
      {
        q: 'Czy po przeniesieniu do nowego brokera zmienia się data nabycia akcji?',
        a: 'W naszej ocenie nie. Data i koszt nabycia pozostają bez zmian, a data przeniesienia decyduje tylko o tym, od kiedy akcje można sprzedać z nowego rachunku.',
      },
      {
        q: 'Akcje przeniesiono w poprzednich latach. Czy trzeba wpisać przeniesienie?',
        a: 'Nie, jeśli zaczynasz od stanu na koniec roku. Dodaj wtedy akcje jako pozycję z lat ubiegłych na nowym rachunku, z pierwotnym kosztem i datą nabycia. Jeśli importujesz starsze wyciągi, dodaj także przeniesienie.',
      },
    ],
    relatedTitle: 'Powiązane strony',
    related: [
      {
        href: '/data',
        label: 'Dane: rachunki, pozycje z lat ubiegłych i przeniesienia',
      },
      {
        href: '/docs/trade-vs-settlement-date',
        label: 'Data transakcji czy rozrachunku w PIT-38',
      },
      { href: '/docs/brokers', label: 'Obsługiwani brokerzy' },
      { href: '/docs/ibi', label: 'IBI: import dokumentów RSU i ESPP' },
      { href: '/docs/rsu-espp', label: 'Koszt akcji z RSU i ESPP' },
      {
        href: '/docs/prior-year-losses',
        label: 'Odliczenie straty w kolejnych latach',
      },
    ],
    sourcesTitle: 'Źródła',
    disclaimer:
      'Opracowanie edukacyjne, nie porada podatkowa. Jeśli od przeniesienia zależy duża kwota, wystąp o interpretację indywidualną KIS lub skonsultuj się z doradcą podatkowym.',
  },
  uk: {
    metaTitle: 'FIFO на кількох брокерських рахунках у PIT-38 | kloPIT',
    metaDescription:
      'FIFO у PIT-38 застосовують окремо до кожного рахунку. Приклад із двома брокерами, вибір конкретних акцій для продажу та наслідки переведення акцій.',
    pageTitle: 'FIFO на кількох рахунках',
    h1: 'Чи рахують FIFO окремо для кожного рахунку і що робити після переведення акцій?',
    intro:
      'FIFO застосовують окремо до кожного рахунку цінних паперів. Продаж в одного брокера не списує акції, які зберігаються в іншого, навіть якщо їх куплено раніше. Переведення акцій між власними рахунками, на нашу думку, не є продажем: акції зберігають початкову вартість і дату придбання та стають у чергу FIFO нового рахунку.',
    sections: {
      accounts: {
        title: 'Чи застосовують FIFO окремо до кожного рахунку?',
        body: [
          'Так. Згідно зі ст. 24 ч. 10 закону про PIT, якщо неможливо встановити, які саме папери продано, вважається, що продано придбані найраніше. Це правило застосовують окремо до кожного рахунку цінних паперів. Приклад: на рахунку A у вас 10 акцій, куплених по 100 злотих, а на рахунку B 10 таких самих акцій, куплених пізніше по 200 злотих. Ви продаєте 10 акцій з рахунку B по 250 злотих. Суми в злотих, без комісій:',
          'Два рахунки в одного брокера також означають дві черги. Проте результати всіх рахунків потрапляють до одного PIT-38, тому збиток на одному рахунку зменшує прибуток на іншому в тому самому році.',
        ],
      },
      lots: {
        title: 'Чи можна вибрати, які акції продати?',
        body: [
          'FIFO стосується паперів, які неможливо ідентифікувати. Якщо ви можете довести, які акції продано і скільки вони коштували, враховується їхня фактична вартість придбання. Національна податкова інформація (KIS) підтвердила це в індивідуальних інтерпретаціях, які захищають лише заявника:',
          'kloPIT враховує конкретні лоти лише в документах IBI, де один документ містить і купівлю, і продаж. Лоти, вибрані в Interactive Brokers або Schwab, він не зчитує і застосовує там FIFO. Якщо ви вибрали інші лоти, результат цього продажу в kloPIT не відповідатиме вашому вибору.',
        ],
        items: [
          '25 червня 2026 року, іноземний брокер: платник, який вибирає конкретні лоти в системі брокера і може це підтвердити документами, має право врахувати вартість саме цих лотів замість FIFO.',
          '15 травня 2025 року, акції компанії з Варшавської біржі: KIS прийняла фактичну ціну акцій, куплених одним пакетом, хоча на тому самому рахунку були й давніші акції цієї компанії.',
        ],
      },
      transfer: {
        title: 'Що відбувається після переведення акцій до іншого брокера?',
        body: [
          'Податок виникає при оплатному відчуженні. Коли ви переводите акції між власними рахунками, вони залишаються вашими і ви нічого за них не отримуєте, тому доходу для декларування немає. Закон не визначає, що тоді відбувається з порядком FIFO. Подане нижче правило є нашим тлумаченням; ми не знайшли інтерпретації KIS, яка б вирішувала це питання. Першими переходять найстаріші акції рахунку-джерела. Вони зберігають вартість і дату придбання та за цією датою стають у чергу нового рахунку. Якщо з документів брокерів видно, які лоти переведено, переходять саме ці лоти, а не найстаріші. kloPIT завжди переводить спершу найстаріші акції, тому його результат тоді може відрізнятися.',
          'Повернімося до прикладу, але припустімо, що перед продажем 10 акцій переведено з рахунку A на рахунок B. Тепер на рахунку B 20 акцій, і найстаріші з них куплено по 100 злотих. Продаж 10 акцій дає:',
          'Переведення не змінює загального прибутку, лише порядок його врахування. Коли ви згодом продасте решту 10 акцій, куплених по 200 злотих, у витратах буде їхня вища ціна. Збережіть підтвердження купівлі від попереднього брокера, бо новий може не показувати початкової ціни.',
        ],
      },
      klopit: {
        title: 'Як врахувати кілька рахунків у kloPIT?',
        body: [
          'kloPIT веде окрему чергу для кожного рахунку й інструменту. Щоб результат був правильним:',
        ],
        items: [
          'Імпортуйте виписки всіх брокерів до однієї сесії та перевірте стовпець «Рахунок» на сторінці «Дані».',
          'Якщо ви переводили акції, виберіть Дані → Корпоративні дії → Додати переведення. Вкажіть дату, кількість акцій і обидва рахунки. kloPIT не імпортує переведення з виписки IBKR, а лише повідомляє, що знайшов їх.',
          'Акції, куплені до періоду першої імпортованої виписки, додайте на вкладці «Позиції минулих років» із вартістю та датою придбання. Вкажіть рахунок, на якому вони були на кінець відповідного року.',
        ],
      },
      draft: {
        title: 'Коли через відсутнє переведення форма лишається чернеткою?',
        body: [
          'kloPIT ніколи сам не переводить акції між рахунками, бо помилкове припущення могло б змінити податок. Форма залишається чернеткою, якщо:',
        ],
        items: [
          'з рахунку продано більше акцій, ніж на ньому було. Якщо вони були на іншому рахунку, kloPIT пропонує переведення, інакше просить додати відсутню позицію минулих років. До того часу вартість відсутніх акцій дорівнює 0.',
          'введено переведення більшої кількості акцій, ніж було на рахунку-джерелі, а потім продано акції з нового рахунку. Додайте відсутню купівлю на рахунку-джерелі.',
          'частина рядків не має рахунку, а його призначення могло б змінити результат. Вкажіть рахунок на сторінці «Дані».',
        ],
      },
    },
    tables: {
      accounts: {
        headers: ['Спосіб обчислення', 'Виручка', 'Витрати', 'Прибуток'],
        rows: [
          [
            'Окрема черга для кожного рахунку (правильно)',
            '2500',
            '2000',
            '500',
          ],
          [
            'Спільна черга для обох рахунків (неправильно)',
            '2500',
            '1000',
            '1500',
          ],
        ],
      },
      transfer: {
        headers: ['Ситуація', 'Виручка', 'Витрати', 'Прибуток'],
        rows: [
          ['Продаж з рахунку B без переведення', '2500', '2000', '500'],
          [
            'Той самий продаж після переведення акцій з A на B',
            '2500',
            '1000',
            '1500',
          ],
        ],
      },
    },
    faqTitle: 'Поширені запитання',
    faqPairs: [
      {
        q: 'Чи подавати окремий PIT-38 для кожного брокера?',
        a: 'Ні. Виручку й витрати з усіх рахунків підсумовують в одному PIT-38. Окремо для кожного рахунку визначають лише порядок FIFO.',
      },
      {
        q: 'Чи змінюється дата придбання акцій після переведення до нового брокера?',
        a: 'На нашу думку, ні. Дата й вартість придбання залишаються незмінними, а дата переведення визначає лише те, відколи акції можна продати з нового рахунку.',
      },
      {
        q: 'Акції переведено в попередні роки. Чи потрібно вводити переведення?',
        a: 'Ні, якщо ви починаєте зі стану на кінець року. Тоді додайте акції як позицію минулих років на новому рахунку з початковою вартістю та датою придбання. Якщо ви імпортуєте давніші виписки, додайте й переведення.',
      },
    ],
    relatedTitle: 'Пов’язані сторінки',
    related: [
      {
        href: '/data',
        label: 'Дані: рахунки, позиції минулих років і переведення',
      },
      {
        href: '/docs/trade-vs-settlement-date',
        label: 'Дата угоди чи дата розрахунку в PIT-38',
      },
      { href: '/docs/brokers', label: 'Підтримувані брокери' },
      { href: '/docs/ibi', label: 'IBI: імпорт документів RSU та ESPP' },
      { href: '/docs/rsu-espp', label: 'Вартість придбання акцій RSU та ESPP' },
      {
        href: '/docs/prior-year-losses',
        label: 'Відрахування збитку в наступні роки',
      },
    ],
    sourcesTitle: 'Джерела',
    disclaimer:
      'Освітній огляд, а не податкова консультація. Якщо від переведення залежить значна сума, зверніться по індивідуальну інтерпретацію KIS або до податкового консультанта.',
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
