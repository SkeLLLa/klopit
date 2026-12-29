import { FAQ_ITEMS } from '#lib/constants/faq.js';
import { faqMessages } from '#lib/faq-messages.js';
import { m } from '#lib/paraglide/messages.js';
import { getLocale, type Locale } from '#lib/paraglide/runtime.js';

const SITE_URL = 'https://klopit.co.pl';

function localizedUrl(pathname: string, locale: Locale): string {
  const path = pathname.endsWith('/') ? pathname : `${pathname}/`;
  return `${SITE_URL}${locale === 'en' ? path : `/${locale}${path}`}`;
}

export const load = () => {
  const locale = getLocale();
  const pageUrl = localizedUrl('/docs/faq/', locale);

  return {
    meta: {
      title: m.page_faq_meta_title(),
      description: m.page_faq_meta_description(),
      datePublished: '2026-04-12',
      dateModified: '2026-12-29',
      jsonLd: {
        '@type': 'FAQPage',
        '@id': `${pageUrl}#faq`,
        'url': pageUrl,
        'name': m.page_faq_meta_title(),
        'description': m.page_faq_meta_description(),
        'inLanguage': locale,
        'mainEntity': FAQ_ITEMS.map((faq) => ({
          '@type': 'Question',
          'name': faqMessages[faq.questionKey](),
          'acceptedAnswer': {
            '@type': 'Answer',
            'text': faqMessages[faq.answerKey](),
          },
        })),
      },
    },
  };
};
