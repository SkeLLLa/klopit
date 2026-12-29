import { docsSources } from '#lib/components/docs/grounding.js';
import { getLocale, type Locale } from '#lib/paraglide/runtime.js';

interface DividendPageContent {
  metaTitle: string;
  metaDescription: string;
  pageTitle: string;
  updatedLabel: string;
  h1: string;
  intro: string;
  cta: string;
  readingsTitle: string;
  readings: [string, string];
  readingsNote: string;
  riskTitle: string;
  risks: [string, string, string, string];
  decisionTitle: string;
  decisionHeaders: [string, string, string, string, string];
  scenarios: {
    name: string;
    wht: string;
    taxTreaty: string;
    taxDomestic: string;
    action: string;
  }[];
  exampleTitle: string;
  exampleBody: string;
  exampleHeaders: [string, string, string];
  exampleRows: [string, string, string][];
  exampleConclusion: string;
  faqTitle: string;
  faqPairs: { q: string; a: string }[];
  relatedLinks: { label: string; href: string }[];
  sourcesTitle: string;
  howToName: string;
  howToSteps: string[];
}

const SOURCES = docsSources({
  keys: [
    'art30a',
    'art11a',
    'mfTreaties',
    'kis709525',
    'kis574003',
    'nsa1171-22',
    'kis666421',
    'art45',
    'irsInstructions',
  ],
});

const contentByLocale: Record<Locale, DividendPageContent> = {
  en: {
    metaTitle: 'US dividends in PIT-38 - 15% or 19%? IB trap | kloPIT',
    metaDescription:
      'US dividends in PIT-38: crediting tax up to the 15% treaty rate or up to 19%, what KIS and the Supreme Administrative Court say, and what to do with excess tax.',
    pageTitle: 'US dividends in PIT-38',
    updatedLabel: 'Last updated: December 29, 2026',
    h1: 'US dividends in PIT-38: 15% or 19%?',
    intro:
      'Short answer: Poland taxes US dividends at a flat 19% and credits the tax withheld in the US. The safe limit of the credit is 15%, the rate in the Poland-US tax treaty. The Supreme Administrative Court (NSA) has allowed a credit up to 19%, but the tax authority still disputes it. kloPIT uses 15% unless you change the setting.',
    cta: 'Enter a dividend and calculate PIT-38',
    readingsTitle: 'Two readings of the credit limit',
    readings: [
      'Treaty rate (15% for the US), the default. Art. 30a ust. 2 applies tax treaties to the flat tax, so tax withheld above the treaty rate is not credited. KIS applied this in 2023 and again in September 2026.',
      'Up to 19%. Art. 30a ust. 9 allows a deduction of the tax paid abroad, up to 19% of the dividend, and does not mention the treaty rate. The NSA followed this wording in judgments II FSK 1171/22 (28 February 2023) and II FSK 1302/22 (24 June 2025). After the second one KIS reissued its ruling in that case and accepted the taxpayer’s view.',
    ],
    readingsNote:
      'Choose the limit for each session on the Settings page. It applies to each dividend separately.',
    riskTitle: 'If you choose the 19% limit',
    risks: [
      'Expect a dispute. In September 2026 KIS still applied the treaty rate in another case, although the applicant cited both judgments. A judgment or ruling protects only the person it was issued for.',
      'Tax above the treaty rate can usually be reclaimed abroad. For US dividends that means a refund from the IRS.',
      'If you get back tax that you credited in Poland, add it back in the return for the year of the refund (art. 45 ust. 3a).',
      'The setting covers ordinary dividends. Payments in lieu of dividends, paid while your shares are lent out, keep the treaty rate, because neither judgment concerns them.',
    ],
    decisionTitle: 'Decision matrix for a 100 PLN gross dividend',
    decisionHeaders: [
      'Scenario',
      'Broker WHT',
      'Polish tax to pay, 15% limit',
      'Polish tax to pay, 19% limit',
      'What to do',
    ],
    scenarios: [
      {
        name: 'W-8BEN filed',
        wht: '15 PLN',
        taxTreaty: '4 PLN',
        taxDomestic: '4 PLN',
        action: 'standard case, both limits give the same result',
      },
      {
        name: 'No W-8BEN',
        wht: '30 PLN',
        taxTreaty: '4 PLN',
        taxDomestic: '0 PLN',
        action:
          'file W-8BEN; reclaim the excess from the IRS if the amount justifies it',
      },
      {
        name: 'Broker withheld 19%',
        wht: '19 PLN',
        taxTreaty: '4 PLN',
        taxDomestic: '0 PLN',
        action: 'check with the broker why the rate was not 15%',
      },
      {
        name: 'US REIT or unusual distribution',
        wht: 'often 30 PLN',
        taxTreaty: '4 PLN',
        taxDomestic: '0 PLN',
        action: 'check the distribution type and rate in the statement',
      },
    ],
    exampleTitle: 'Numerical example: Interactive Brokers withheld 19%',
    exampleBody:
      'An investor received a 100 USD dividend from a US company. The broker withheld 19% WHT, and the NBP rate from the previous business day was 4.1234 PLN/USD.',
    exampleHeaders: ['Step', 'Value', 'Source / formula'],
    exampleRows: [
      ['Gross USD', '100.00 USD', 'broker statement'],
      ['WHT 19%', '19.00 USD', 'broker statement'],
      [
        'NBP USD/PLN rate from the previous business day',
        '4.1234 PLN',
        'NBP table A',
      ],
      ['Gross PLN', '412.34 PLN', '100 x 4.1234'],
      ['WHT in PLN', '78.34 PLN', '19 x 4.1234'],
      ['Polish tax 19%', '78.34 PLN', '412.34 x 0.19'],
      ['Treaty credit limit 15%', '61.85 PLN', '412.34 x 0.15'],
      ['Excess WHT', '16.49 PLN', '78.34 - 61.85'],
      ['Polish tax to pay, 15% limit', '16.49 PLN', '78.34 - 61.85'],
      ['Polish tax to pay, 19% limit', '0.00 PLN', '78.34 - 78.34'],
    ],
    exampleConclusion:
      'With the treaty limit, PIT-38 still shows a Polish top-up although 19% was withheld abroad. With the 19% limit there is nothing left to pay, at the price of a possible dispute. In section G, poz. 47 (78.34) and poz. 48 (61.85 with the treaty limit) are entered in złoty and grosze. Only the difference in poz. 49 is rounded to full PLN, here to 16.',
    faqTitle: 'Frequently asked questions',
    faqPairs: [
      {
        q: 'Do I pay tax twice on US dividends?',
        a: 'No. Article 30a section 9 of the Polish PIT Act lets you credit the tax paid in the US. With a valid W-8BEN 15% is withheld in the US, and you pay the missing 4 percentage points in Poland.',
      },
      {
        q: 'What if the broker withheld 19% instead of 15%?',
        a: 'With the treaty limit you credit 15%, and the other 4 percentage points do not reduce Polish tax. With the 19% limit you credit all of it, but the tax authority may dispute that. Either way, ask the broker why the treaty rate was not applied.',
      },
      {
        q: 'Do I need PIT/ZG for US dividends?',
        a: "No. Foreign dividends are taxed under art. 30a and settled in PIT-38 section G, including the foreign tax credit. PIT/ZG has no field for dividends: its part C.3 covers only income under art. 30b, such as share sales. The source country still matters for the treaty credit cap. It is the issuer's residence, so for US companies it is the USA, not the country of the exchange where the shares trade.",
      },
      {
        q: 'How do I convert a USD dividend to PLN?',
        a: 'Use the NBP average exchange rate, table A, from the last business day before the dividend income date. The same rule applies to the gross dividend and the tax withheld abroad.',
      },
      {
        q: 'What is W-8BEN for?',
        a: 'W-8BEN confirms that you are not a US tax resident. Once filed, the broker can apply the 15% treaty rate instead of the default 30% US withholding for non-residents.',
      },
    ],
    relatedLinks: [
      { label: 'PIT/ZG and dividends', href: '/docs/pit-zg' },
      { label: 'W-8BEN in IBKR', href: '/docs/ibkr/w8ben' },
      { label: 'PIT-38 FAQ', href: '/docs/faq' },
    ],
    sourcesTitle: 'Legal basis and sources',
    howToName: 'How to report a US dividend in PIT-38',
    howToSteps: [
      'Download the broker statement.',
      'Check the WHT withheld in the US.',
      'Convert the gross USD amount to PLN with the NBP rate from the previous business day.',
      'Calculate 19% Polish tax on the gross PLN amount.',
      'Calculate the credit limit: 15% of the gross PLN amount, or 19% if you follow the court judgments.',
      'Do not credit tax above the chosen limit.',
      'Enter the values in section G of PIT-38. Dividends do not need a PIT/ZG attachment.',
    ],
  },
  pl: {
    metaTitle: 'Dywidendy USA w PIT-38 - 15% czy 19%? IB trap | kloPIT',
    metaDescription:
      'Dywidendy USA w PIT-38: odliczenie do stawki 15% z umowy albo do 19%, stanowisko KIS i wyroki NSA, przykład liczbowy i co zrobić z nadwyżką podatku.',
    pageTitle: 'Dywidendy USA w PIT-38',
    updatedLabel: 'Ostatnia aktualizacja: 29 grudnia 2026',
    h1: 'Dywidendy USA w PIT-38: 15% czy 19%?',
    intro:
      'Krótka odpowiedź: Polska pobiera od dywidend z USA 19% zryczałtowanego podatku i odlicza podatek pobrany w USA. Bezpieczny limit odliczenia to 15%, czyli stawka z umowy Polska-USA. Naczelny Sąd Administracyjny (NSA) dopuścił odliczenie do 19%, ale organ podatkowy nadal to kwestionuje. kloPIT stosuje 15%, chyba że zmienisz ustawienie.',
    cta: 'Wpisz dywidendę i policz PIT-38',
    readingsTitle: 'Dwa sposoby rozumienia limitu',
    readings: [
      'Stawka z umowy (15% dla USA), opcja domyślna. Art. 30a ust. 2 nakazuje stosować umowy podatkowe do podatku zryczałtowanego, więc podatek pobrany ponad stawkę z umowy nie jest odliczany. Tak KIS uznała w 2023 roku i ponownie we wrześniu 2026.',
      'Do 19%. Art. 30a ust. 9 pozwala odliczyć podatek zapłacony za granicą do 19% dywidendy i nie wspomina o stawce z umowy. NSA oparł się na tym brzmieniu w wyrokach II FSK 1171/22 (28 lutego 2023) i II FSK 1302/22 (24 czerwca 2025). Po drugim z nich KIS wydała w tej sprawie nową interpretację i przyznała rację podatnikowi.',
    ],
    readingsNote:
      'Limit wybierasz dla każdej sesji na stronie Ustawienia. Jest stosowany do każdej dywidendy osobno.',
    riskTitle: 'Jeśli wybierzesz limit 19%',
    risks: [
      'Licz się ze sporem. We wrześniu 2026 KIS w innej sprawie nadal zastosowała stawkę z umowy, mimo że wnioskodawca powołał oba wyroki. Wyrok lub interpretacja chroni tylko osobę, której dotyczy.',
      'Podatek pobrany ponad stawkę z umowy zwykle można odzyskać za granicą. Dla dywidend z USA oznacza to zwrot z IRS.',
      'Jeśli odzyskasz podatek odliczony w Polsce, dolicz go w zeznaniu za rok, w którym otrzymasz zwrot (art. 45 ust. 3a).',
      'Ustawienie dotyczy zwykłych dywidend. Płatności zastępujące dywidendę (payment in lieu), otrzymywane za okres pożyczenia akcji, zachowują stawkę z umowy, bo żaden z wyroków ich nie dotyczy.',
    ],
    decisionTitle: 'Macierz decyzji dla 100 PLN dywidendy brutto',
    decisionHeaders: [
      'Scenariusz',
      'WHT brokera',
      'Do zapłaty w Polsce, limit 15%',
      'Do zapłaty w Polsce, limit 19%',
      'Co zrobić',
    ],
    scenarios: [
      {
        name: 'W-8BEN złożone',
        wht: '15 PLN',
        taxTreaty: '4 PLN',
        taxDomestic: '4 PLN',
        action: 'wariant standardowy, oba limity dają ten sam wynik',
      },
      {
        name: 'Brak W-8BEN',
        wht: '30 PLN',
        taxTreaty: '4 PLN',
        taxDomestic: '0 PLN',
        action: 'złóż W-8BEN; odzyskaj nadwyżkę z IRS, jeśli to opłacalne',
      },
      {
        name: 'Broker pobrał 19%',
        wht: '19 PLN',
        taxTreaty: '4 PLN',
        taxDomestic: '0 PLN',
        action: 'wyjaśnij z brokerem, dlaczego nie zastosował 15%',
      },
      {
        name: 'US REIT lub nietypowa dywidenda',
        wht: 'często 30 PLN',
        taxTreaty: '4 PLN',
        taxDomestic: '0 PLN',
        action: 'sprawdź typ wypłaty i stawkę na statement',
      },
    ],
    exampleTitle: 'Przykład liczbowy: Interactive Brokers pobrał 19%',
    exampleBody:
      'Inwestor otrzymał 100 USD dywidendy od spółki z USA. Broker pobrał 19% WHT, a kurs NBP z poprzedniego dnia roboczego wynosił 4,1234 PLN/USD.',
    exampleHeaders: ['Krok', 'Wartość', 'Źródło / wzór'],
    exampleRows: [
      ['Brutto USD', '100,00 USD', 'statement brokera'],
      ['WHT 19%', '19,00 USD', 'statement brokera'],
      [
        'Kurs NBP USD/PLN z poprzedniego dnia roboczego',
        '4,1234 PLN',
        'tabela A NBP',
      ],
      ['Brutto PLN', '412,34 PLN', '100 x 4,1234'],
      ['WHT w PLN', '78,34 PLN', '19 x 4,1234'],
      ['Polski podatek 19%', '78,34 PLN', '412,34 x 0,19'],
      ['Limit UPO 15%', '61,85 PLN', '412,34 x 0,15'],
      ['Nadwyżka WHT', '16,49 PLN', '78,34 - 61,85'],
      ['Polski podatek do dopłaty, limit 15%', '16,49 PLN', '78,34 - 61,85'],
      ['Polski podatek do dopłaty, limit 19%', '0,00 PLN', '78,34 - 78,34'],
    ],
    exampleConclusion:
      'Przy limicie z umowy PIT-38 nadal pokazuje dopłatę, choć za granicą pobrano 19%. Przy limicie 19% nie ma dopłaty, ale możliwy jest spór. W sekcji G poz. 47 (78,34) i poz. 48 (61,85 przy limicie z umowy) wpisuje się w złotych i groszach. Do pełnych złotych zaokrągla się tylko różnicę w poz. 49, tutaj do 16.',
    faqTitle: 'Najczęstsze pytania',
    faqPairs: [
      {
        q: 'Czy płacę dwa razy podatek od dywidend USA?',
        a: 'Nie. Art. 30a ust. 9 ustawy o PIT pozwala odliczyć podatek zapłacony w USA. Przy prawidłowym W-8BEN w USA pobierane jest 15%, a w Polsce dopłacasz brakujące 4 pp.',
      },
      {
        q: 'Co jeśli broker pobrał 19% zamiast 15%?',
        a: 'Przy limicie z umowy odliczasz 15%, a pozostałe 4 pp nie zmniejszają polskiego podatku. Przy limicie 19% odliczasz całość, ale organ podatkowy może to zakwestionować. W obu przypadkach zapytaj brokera, dlaczego nie zastosował stawki z umowy.',
      },
      {
        q: 'Czy potrzebuję PIT/ZG przy dywidendach USA?',
        a: 'Nie. Dywidendy zagraniczne są opodatkowane na podstawie art. 30a i rozliczane w sekcji G PIT-38, łącznie z odliczeniem podatku zapłaconego za granicą. PIT/ZG nie ma pozycji na dywidendy: jego część C.3 dotyczy wyłącznie dochodów z art. 30b, np. ze zbycia akcji. Kraj źródła nadal ma znaczenie dla limitu odliczenia z umowy. Jest nim rezydencja emitenta, więc dla amerykańskich spółek to USA, a nie kraj giełdy notowania.',
      },
      {
        q: 'Jak przeliczyć dywidendę USD na PLN?',
        a: 'Stosujesz średni kurs NBP tabela A z ostatniego dnia roboczego poprzedzającego datę uzyskania dywidendy. Ta sama zasada dotyczy brutto dywidendy i podatku pobranego za granicą.',
      },
      {
        q: 'Po co jest W-8BEN?',
        a: 'W-8BEN potwierdza, że nie jesteś rezydentem podatkowym USA. Po jego złożeniu broker może zastosować stawkę 15% z umowy zamiast domyślnego podatku 30% pobieranego w USA od nierezydentów.',
      },
    ],
    relatedLinks: [
      { label: 'PIT/ZG a dywidendy', href: '/docs/pit-zg' },
      { label: 'W-8BEN w IBKR', href: '/docs/ibkr/w8ben' },
      { label: 'FAQ PIT-38', href: '/docs/faq' },
    ],
    sourcesTitle: 'Podstawa prawna i źródła',
    howToName: 'Jak rozliczyć dywidendę USA w PIT-38',
    howToSteps: [
      'Pobierz statement z brokera.',
      'Sprawdź WHT pobrany w USA.',
      'Przelicz brutto USD na PLN kursem NBP z dnia poprzedzającego.',
      'Oblicz 19% polskiego podatku od brutto PLN.',
      'Oblicz limit odliczenia: 15% brutto PLN albo 19%, jeśli opierasz się na wyrokach NSA.',
      'Nie odliczaj podatku ponad wybrany limit.',
      'Wpisz wartości w sekcji G PIT-38. Dywidendy nie wymagają załącznika PIT/ZG.',
    ],
  },
  uk: {
    metaTitle: 'Дивіденди США в PIT-38 - 15% чи 19%? Пастка IB | kloPIT',
    metaDescription:
      'Дивіденди США в PIT-38: зарахування до ставки 15% за угодою або до 19%, позиція KIS і рішення суду NSA, числовий приклад і що робити з надлишком податку.',
    pageTitle: 'Дивіденди США в PIT-38',
    updatedLabel: 'Останнє оновлення: 29 грудня 2026',
    h1: 'Дивіденди США в PIT-38: 15% чи 19%?',
    intro:
      'Коротко: Польща оподатковує дивіденди зі США за фіксованою ставкою 19% і зараховує податок, утриманий у США. Безпечний ліміт зарахування становить 15%, тобто ставку угоди Польща-США. Вищий адміністративний суд Польщі (NSA) дозволив зарахування до 19%, але податковий орган досі це заперечує. kloPIT застосовує 15%, якщо ви не зміните налаштування.',
    cta: 'Введіть дивіденд і розрахуйте PIT-38',
    readingsTitle: 'Два тлумачення ліміту зарахування',
    readings: [
      'Ставка угоди (15% для США), типовий варіант. Ст. 30a ч. 2 поширює податкові угоди на фіксований податок, тому податок понад ставку угоди не зараховується. Так KIS вирішила у 2023 році й знову у вересні 2026.',
      'До 19%. Ст. 30a ч. 9 дозволяє відняти податок, сплачений за кордоном, до 19% дивіденду і не згадує ставку угоди. NSA спирався на це формулювання в рішеннях II FSK 1171/22 (28 лютого 2023) та II FSK 1302/22 (24 червня 2025). Після другого рішення KIS видала в цій справі нову інтерпретацію і погодилася з платником.',
    ],
    readingsNote:
      'Ліміт обирається для кожної сесії на сторінці Налаштування. Він застосовується до кожного дивіденду окремо.',
    riskTitle: 'Якщо ви оберете ліміт 19%',
    risks: [
      'Будьте готові до спору. У вересні 2026 KIS в іншій справі знову застосувала ставку угоди, хоча заявник посилався на обидва рішення. Рішення або інтерпретація захищає лише того, кого стосується.',
      'Податок понад ставку угоди зазвичай можна повернути за кордоном. Для дивідендів зі США це означає повернення від IRS.',
      'Якщо вам повернуть податок, зарахований у Польщі, додайте його в декларації за рік повернення (ст. 45 ч. 3a).',
      'Налаштування стосується звичайних дивідендів. Виплати замість дивідендів (payment in lieu), які надходять, поки ваші акції позичено, зберігають ставку угоди, бо жодне з рішень їх не стосується.',
    ],
    decisionTitle: 'Матриця рішень для 100 PLN валової дивіденди',
    decisionHeaders: [
      'Сценарій',
      'WHT брокера',
      'До сплати в Польщі, ліміт 15%',
      'До сплати в Польщі, ліміт 19%',
      'Що зробити',
    ],
    scenarios: [
      {
        name: 'W-8BEN подано',
        wht: '15 PLN',
        taxTreaty: '4 PLN',
        taxDomestic: '4 PLN',
        action: 'стандартний варіант, обидва ліміти дають однаковий результат',
      },
      {
        name: 'Немає W-8BEN',
        wht: '30 PLN',
        taxTreaty: '4 PLN',
        taxDomestic: '0 PLN',
        action:
          'подайте W-8BEN; поверніть надлишок від IRS, якщо сума цього варта',
      },
      {
        name: 'Брокер утримав 19%',
        wht: '19 PLN',
        taxTreaty: '4 PLN',
        taxDomestic: '0 PLN',
        action: 'з’ясуйте з брокером, чому не застосовано 15%',
      },
      {
        name: 'US REIT або нетипова виплата',
        wht: 'часто 30 PLN',
        taxTreaty: '4 PLN',
        taxDomestic: '0 PLN',
        action: 'перевірте тип виплати і ставку у звіті брокера',
      },
    ],
    exampleTitle: 'Числовий приклад: Interactive Brokers утримав 19%',
    exampleBody:
      'Інвестор отримав 100 USD дивідендів від компанії зі США. Брокер утримав 19% WHT, а курс NBP з попереднього робочого дня становив 4,1234 PLN/USD.',
    exampleHeaders: ['Крок', 'Значення', 'Джерело / формула'],
    exampleRows: [
      ['Валова сума USD', '100,00 USD', 'звіт брокера'],
      ['WHT 19%', '19,00 USD', 'звіт брокера'],
      [
        'Курс NBP USD/PLN з попереднього робочого дня',
        '4,1234 PLN',
        'таблиця A NBP',
      ],
      ['Валова сума PLN', '412,34 PLN', '100 x 4,1234'],
      ['WHT у PLN', '78,34 PLN', '19 x 4,1234'],
      ['Польський податок 19%', '78,34 PLN', '412,34 x 0,19'],
      ['Ліміт угоди 15%', '61,85 PLN', '412,34 x 0,15'],
      ['Надлишок WHT', '16,49 PLN', '78,34 - 61,85'],
      ['Польський податок до доплати, ліміт 15%', '16,49 PLN', '78,34 - 61,85'],
      ['Польський податок до доплати, ліміт 19%', '0,00 PLN', '78,34 - 78,34'],
    ],
    exampleConclusion:
      'За ліміту угоди PIT-38 усе одно показує доплату, хоча за кордоном утримано 19%. За ліміту 19% доплати немає, але можливий спір. У секції G поз. 47 (78,34) і поз. 48 (61,85 за ліміту угоди) вказуються у злотих і грошах. До повних злотих округлюється лише різниця в поз. 49, тут до 16.',
    faqTitle: 'Поширені запитання',
    faqPairs: [
      {
        q: 'Чи сплачую я податок двічі з дивідендів США?',
        a: 'Ні. Ст. 30a ч. 9 польського закону про PIT дозволяє зарахувати податок, сплачений у США. З чинною W-8BEN у США утримують 15%, а в Польщі ви доплачуєте решту 4 процентні пункти.',
      },
      {
        q: 'Що якщо брокер утримав 19% замість 15%?',
        a: 'За ліміту угоди зараховується 15%, а решта 4 процентні пункти не зменшують польський податок. За ліміту 19% зараховується вся сума, але податковий орган може це заперечити. У будь-якому разі запитайте брокера, чому не застосовано ставку угоди.',
      },
      {
        q: 'Чи потрібен PIT/ZG для дивідендів США?',
        a: 'Ні. Іноземні дивіденди оподатковуються за ст. 30a і декларуються в секції G PIT-38 разом із зарахуванням податку, сплаченого за кордоном. У PIT/ZG немає позицій для дивідендів: частина C.3 стосується лише доходів за ст. 30b, зокрема від продажу акцій. Країна джерела все одно важлива для ліміту зарахування за договором. Це резидентство емітента, тому для американських компаній це США, а не країна біржі торгів.',
      },
      {
        q: 'Як перерахувати дивіденд USD у PLN?',
        a: 'Застосовується середній курс NBP, таблиця A, з останнього робочого дня перед датою отримання доходу. Те саме правило діє для валової дивіденди і податку, утриманого за кордоном.',
      },
      {
        q: 'Для чого потрібна W-8BEN?',
        a: 'W-8BEN підтверджує, що ви не є податковим резидентом США. Після подання форми брокер може застосувати ставку 15% за угодою замість стандартних 30%, які США утримують з нерезидентів.',
      },
    ],
    relatedLinks: [
      { label: 'PIT/ZG і дивіденди', href: '/docs/pit-zg' },
      { label: 'W-8BEN в IBKR', href: '/docs/ibkr/w8ben' },
      { label: 'FAQ PIT-38', href: '/docs/faq' },
    ],
    sourcesTitle: 'Правова основа і джерела',
    howToName: 'Як розрахувати дивіденд США в PIT-38',
    howToSteps: [
      'Завантажте звіт брокера.',
      'Перевірте WHT, утриманий у США.',
      'Перерахуйте валову суму USD у PLN за курсом NBP з попереднього робочого дня.',
      'Розрахуйте польський податок 19% від валової суми PLN.',
      'Розрахуйте ліміт зарахування: 15% від валової суми PLN або 19%, якщо спираєтеся на рішення суду.',
      'Не зараховуйте податок понад обраний ліміт.',
      'Внесіть значення до секції G PIT-38. Додаток PIT/ZG для дивідендів не потрібен.',
    ],
  },
};

export const load = () => {
  const content = contentByLocale[getLocale()];

  return {
    content,
    sources: SOURCES,
    meta: {
      title: content.metaTitle,
      description: content.metaDescription,
      ogType: 'article',
      datePublished: '2026-04-27',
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
        {
          '@type': 'HowTo',
          'name': content.howToName,
          'step': content.howToSteps.map((text, index) => ({
            '@type': 'HowToStep',
            'position': index + 1,
            text,
          })),
        },
      ],
    },
  };
};
