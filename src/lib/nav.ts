export interface NavItem {
  labelKey: string;
  href: string;
  icon: string;
  children?: NavItem[] | undefined;
}

export interface NavSection {
  labelKey: string;
  items: NavItem[];
}

export const navigation: NavSection[] = [
  {
    labelKey: 'section_main',
    items: [
      { labelKey: 'nav_home', href: '/', icon: 'House' },
      {
        labelKey: 'nav_docs',
        href: '/docs',
        icon: 'FolderOpen',
        children: [
          {
            labelKey: 'nav_docs_pit38',
            href: '/docs/pit-38',
            icon: 'BookOpen',
          },
          {
            labelKey: 'nav_docs_pitzg',
            href: '/docs/pit-zg',
            icon: 'BookOpen',
          },
          {
            labelKey: 'nav_docs_brokers',
            href: '/docs/brokers',
            icon: 'FileText',
          },
          {
            labelKey: 'nav_docs_div_usa',
            href: '/docs/dividends/us-15-or-19',
            icon: 'FileText',
          },
          {
            labelKey: 'nav_docs_treaty_rates',
            href: '/docs/dividends/treaty-rates',
            icon: 'FileText',
          },
          {
            labelKey: 'nav_docs_trade_settlement',
            href: '/docs/trade-vs-settlement-date',
            icon: 'FileText',
          },
          {
            labelKey: 'nav_docs_fifo_accounts',
            href: '/docs/fifo-accounts',
            icon: 'FileText',
          },
          {
            labelKey: 'nav_docs_loss_deduction',
            href: '/docs/prior-year-losses',
            icon: 'FileText',
          },
          {
            labelKey: 'nav_docs_rsu_espp',
            href: '/docs/rsu-espp',
            icon: 'FileText',
          },
          {
            labelKey: 'nav_docs_ib',
            href: '/docs/ibkr',
            icon: 'FileText',
            children: [
              {
                labelKey: 'nav_docs_ibkr_w8ben',
                href: '/docs/ibkr/w8ben',
                icon: 'FileText',
              },
            ],
          },
          {
            labelKey: 'nav_docs_ibi',
            href: '/docs/ibi',
            icon: 'FileText',
            children: [
              {
                labelKey: 'nav_docs_ibi_espp',
                href: '/docs/ibi/espp',
                icon: 'FileText',
              },
              {
                labelKey: 'nav_docs_ibi_rsu',
                href: '/docs/ibi/rsu',
                icon: 'FileText',
              },
            ],
          },
          {
            labelKey: 'nav_docs_schwab',
            href: '/docs/schwab',
            icon: 'FileText',
          },
          {
            labelKey: 'nav_docs_revolut',
            href: '/docs/revolut',
            icon: 'FileText',
          },
          {
            labelKey: 'nav_docs_alternatives',
            href: '/docs/alternatives',
            icon: 'FileText',
          },
          {
            labelKey: 'nav_faq',
            href: '/docs/faq',
            icon: 'HelpCircle',
          },
        ],
      },
    ],
  },
  {
    labelKey: 'section_workspace',
    items: [
      { labelKey: 'nav_data', href: '/data', icon: 'Table' },
      {
        labelKey: 'nav_prior_losses',
        href: '/prior-losses',
        icon: 'TrendingDown',
      },
      { labelKey: 'nav_tax_form', href: '/tax-form', icon: 'FileText' },
      { labelKey: 'nav_dashboard', href: '/dashboard', icon: 'BarChart3' },
      { labelKey: 'nav_rates', href: '/rates', icon: 'ArrowLeftRight' },
    ],
  },
  {
    labelKey: 'section_other',
    items: [
      { labelKey: 'nav_settings', href: '/settings', icon: 'Settings' },
      { labelKey: 'nav_support', href: '/support', icon: 'Heart' },
      { labelKey: 'nav_about', href: '/about', icon: 'Info' },
    ],
  },
];
