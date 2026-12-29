import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { supportedBrokers } from '../src/core/parsers/registry.js';
import { FAQ_ITEMS } from '../src/lib/constants/faq.js';
import { pit38Edition } from '../src/lib/utils/pit38-edition.js';

const SITE_URL = 'https://klopit.co.pl';
const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const agentSkillsDir = 'static/.well-known/agent-skills';
const agentSkillName = 'klopit-tax-calculator';
const agentSkillPath = `${agentSkillsDir}/${agentSkillName}/SKILL.md`;

/** Tax years whose PIT-38 edition was checked in the official form. */
const TAX_YEARS = [2021, 2022, 2023, 2024, 2025, 2026];

type JsonObject = Record<string, unknown>;
type Messages = Record<string, string>;

async function readJson<T>(path: string): Promise<T> {
  // Inputs are repo-owned JSON files (package.json, messages/*.json) with known shapes.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return JSON.parse(await readFile(resolve(rootDir, path), 'utf8')) as T;
}

async function writeJson(path: string, value: JsonObject): Promise<void> {
  const outputPath = resolve(rootDir, path);
  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(value, null, 2)}\n`);
}

function msg(messages: Messages, key: string): string {
  const value = messages[key];
  if (!value) {
    throw new Error(`Missing message key: ${key}`);
  }
  return stripHtmlTags(value);
}

function stripHtmlTags(value: string): string {
  let sanitized = value;
  let previous: string;

  do {
    previous = sanitized;
    sanitized = sanitized.replace(/<[^>]*>/g, '');
  } while (sanitized !== previous);

  return sanitized;
}

function readYamlString(frontmatter: string, key: string): string {
  const line = frontmatter
    .split('\n')
    .find((entry) => entry.startsWith(`${key}:`));
  const value = line?.slice(key.length + 1).trim();
  if (!value) {
    throw new Error(`Missing ${key} in ${agentSkillPath}`);
  }
  return value.replace(/^['"]|['"]$/g, '');
}

function readSkillMetadata(skillMarkdown: string): {
  name: string;
  description: string;
} {
  const frontmatter = /^---\n([\s\S]*?)\n---/.exec(skillMarkdown)?.[1];
  if (!frontmatter) {
    throw new Error(`Missing YAML frontmatter in ${agentSkillPath}`);
  }
  return {
    name: readYamlString(frontmatter, 'name'),
    description: readYamlString(frontmatter, 'description'),
  };
}

const [messages, pkg] = await Promise.all([
  readJson<Messages>('messages/en.json'),
  readJson<{ version: string }>('package.json'),
]);

const brokers = supportedBrokers();
const brokerNames = brokers.map((broker) => broker.name);

await writeJson('static/ai/summary.json', {
  '@context': 'https://schema.org',
  '@type': 'WebApplication',
  '@id': `${SITE_URL}/#webapplication`,
  'name': 'kloPIT',
  'alternateName': 'klopit',
  'url': `${SITE_URL}/`,
  'description': msg(messages, 'meta_description'),
  'applicationCategory': 'FinanceApplication',
  'applicationSubCategory': 'TaxPreparation',
  'operatingSystem': 'All',
  'browserRequirements': 'Requires JavaScript',
  'softwareVersion': pkg.version,
  'isAccessibleForFree': true,
  'license': 'https://www.gnu.org/licenses/agpl-3.0.html',
  'codeRepository': 'https://github.com/SkeLLLa/klopit',
  'offers': {
    '@type': 'Offer',
    'price': '0',
    'priceCurrency': 'PLN',
  },
  'availableLanguage': [
    { '@type': 'Language', 'name': 'English', 'alternateName': 'en' },
    { '@type': 'Language', 'name': 'Polish', 'alternateName': 'pl' },
    { '@type': 'Language', 'name': 'Ukrainian', 'alternateName': 'uk' },
  ],
  'audience': {
    '@type': 'Audience',
    'audienceType': 'Polish tax residents with foreign brokerage accounts',
  },
  'dataResidency': 'Browser IndexedDB; no server processing',
  'issueTracker': 'https://github.com/SkeLLLa/klopit/issues',
  'repository': 'https://github.com/SkeLLLa/klopit',
  'requiresAuth': false,
  'supportedBrokers': [...brokerNames, 'Manual entry'],
  // PIT-38 field numbers are mapped from edition (15), tax year 2021, on.
  'supportedYears': '2021+',
  'taxForm': 'PIT-38',
  'taxJurisdiction': 'Poland',
});

await writeJson('static/ai/faq.json', {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  '@id': `${SITE_URL}/docs/faq/#faq`,
  'name': 'kloPIT FAQ',
  'inLanguage': 'en',
  'url': `${SITE_URL}/docs/faq/`,
  'mainEntity': FAQ_ITEMS.map((faq) => ({
    '@type': 'Question',
    '@id': `${SITE_URL}/docs/faq/#${faq.id}`,
    'name': msg(messages, faq.questionKey),
    'acceptedAnswer': {
      '@type': 'Answer',
      'text': msg(messages, faq.answerKey),
    },
  })),
});

await writeJson('static/ai/service.json', {
  '@context': 'https://schema.org',
  '@type': 'Service',
  '@id': `${SITE_URL}/#service`,
  'name': 'kloPIT PIT-38 calculation service',
  'url': `${SITE_URL}/`,
  'serviceType': 'Tax calculation',
  'areaServed': {
    '@type': 'Country',
    'name': 'Poland',
  },
  'audience': {
    '@type': 'Audience',
    'audienceType': 'Polish tax residents with foreign brokerage accounts',
  },
  'provider': {
    '@type': 'Organization',
    '@id': `${SITE_URL}/#organization`,
    'name': 'kloPIT',
    'sameAs': 'https://github.com/SkeLLLa/klopit',
  },
  'offers': {
    '@type': 'Offer',
    'price': '0',
    'priceCurrency': 'PLN',
  },
  'availableLanguage': ['English', 'Polish', 'Ukrainian'],
  'dataResidency': 'Browser IndexedDB; no server processing',
  'legalBasis': [
    'Ustawa o PIT art. 30b ust. 1 (zyski kapitałowe, 19%)',
    'Ustawa o PIT art. 30b ust. 5a–5b (odliczenie podatku zapłaconego za granicą)',
    'Ustawa o PIT art. 30b ust. 6 (zeznanie PIT-38 według art. 45 ust. 1a pkt 1)',
    'Ustawa o PIT art. 45 ust. 1 i ust. 1a pkt 1 (termin 15 lutego – 30 kwietnia, odrębne zeznanie)',
    'Ustawa o PIT art. 30a ust. 1 pkt 3 (odsetki od środków na rachunku, ryczałt 19%)',
    'Ustawa o PIT art. 30a ust. 1 pkt 4 (dywidendy, ryczałt 19%)',
    'Ustawa o PIT art. 30a ust. 2 (stosowanie umów o unikaniu podwójnego opodatkowania; podstawa domyślnego limitu odliczenia według stawki z umowy)',
    'Ustawa o PIT art. 30a ust. 9 (odliczenie podatku zagranicznego od dywidend, limit 19%)',
    'Ustawa o PIT art. 17 ust. 1ab pkt 1 (przychód w dniu przeniesienia własności papierów)',
    'Ustawa o PIT art. 11a ust. 1–2 (kurs średni NBP z ostatniego dnia roboczego poprzedzającego dzień uzyskania przychodu lub poniesienia kosztu)',
    'Ustawa o PIT art. 24 ust. 10 (FIFO, odrębnie dla każdego rachunku papierów wartościowych)',
    'Ustawa o PIT art. 24 ust. 13–14 (krótka sprzedaż: dochód w dniu zwrotu lub odkupu pożyczonych papierów)',
    'Ustawa o PIT art. 9 ust. 3 (rozliczenie strat: do 50% rocznie albo jednorazowo do 5 mln zł)',
    'Ordynacja podatkowa art. 63 § 1 (zaokrąglanie podstawy i podatku do pełnych złotych)',
    'Ordynacja podatkowa art. 63 § 1a (zaokrąglanie w górę do pełnych groszy, tylko przychody z art. 30a ust. 1 pkt 1–3, np. odsetki)',
    'Double-tax treaty with the source country, usually art. 13 (capital gains)',
  ],
  'serviceOutput': ['PIT-38 field values', 'PIT/ZG country breakdown'],
  'supportedBrokers': brokers.map((broker) => ({
    '@type': 'Thing',
    'name': broker.name,
    'fileFormat': broker.fileExtensions.join(', '),
  })),
  'taxForms': [
    ...new Set(TAX_YEARS.map((year) => `PIT-38(${pit38Edition({ year })})`)),
    'PIT/ZG',
  ],
  'taxYears': TAX_YEARS,
  'taxRates': {
    capitalGains: '19%',
    creditInterest: '19%',
    dividends: '19%',
  },
});

const agentSkillBytes = await readFile(resolve(rootDir, agentSkillPath));
const agentSkillMetadata = readSkillMetadata(agentSkillBytes.toString('utf8'));
const agentSkillDigest = createHash('sha256')
  .update(agentSkillBytes)
  .digest('hex');

await writeJson(`${agentSkillsDir}/index.json`, {
  $schema: 'https://schemas.agentskills.io/discovery/0.2.0/schema.json',
  skills: [
    {
      name: agentSkillMetadata.name,
      type: 'skill-md',
      description: agentSkillMetadata.description,
      url: `/.well-known/agent-skills/${agentSkillMetadata.name}/SKILL.md`,
      digest: `sha256:${agentSkillDigest}`,
    },
  ],
});
