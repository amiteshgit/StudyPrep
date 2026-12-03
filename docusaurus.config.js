// @ts-check
import { themes as prismThemes } from 'prism-react-renderer';

/** @type {import('@docusaurus/types').Config} */
const config = {
  title: 'StudyPrep',
  tagline: 'Backend interview preparation with simple explanations, diagrams, and code',
  favicon: 'img/favicon.svg',

  // GitHub Pages settings (repo: amiteshgit/StudyPrep)
  url: 'https://amiteshgit.github.io',
  baseUrl: '/StudyPrep/',
  organizationName: 'amiteshgit',
  projectName: 'StudyPrep',
  trailingSlash: false,

  onBrokenLinks: 'throw',
  markdown: {
    mermaid: true,
    hooks: { onBrokenMarkdownLinks: 'warn' },
  },

  themes: [
    '@docusaurus/theme-mermaid',
    [
      // Offline search: the index is built with the site, no external service
      '@easyops-cn/docusaurus-search-local',
      /** @type {import('@easyops-cn/docusaurus-search-local').PluginOptions} */
      ({
        hashed: true,
        language: ['en'],
        indexDocs: true,
        indexBlog: false,
        indexPages: false,
        docsRouteBasePath: '/',
        highlightSearchTermsOnTargetPage: true,
        explicitSearchResultPath: true,
        searchResultLimits: 10,
        searchResultContextMaxLength: 60,
        searchBarShortcutHint: false,   // Ctrl+K still works, the label just takes navbar space
      }),
    ],
  ],

  i18n: { defaultLocale: 'en', locales: ['en'] },

  presets: [
    [
      'classic',
      /** @type {import('@docusaurus/preset-classic').Options} */
      ({
        docs: {
          // Docs-only site: lessons live at the root, no blog
          routeBasePath: '/',
          sidebarPath: './sidebars.js',
        },
        blog: false,
        theme: { customCss: './src/css/custom.css' },
      }),
    ],
  ],

  plugins: [
    [
      '@docusaurus/plugin-client-redirects',
      {
        redirects: [
          // TLS moved from the IAM section into Networking
          { from: '/iam/tls', to: '/networking/tls' },
          // The original Kubernetes page was retired
          { from: '/kubernetes/original', to: '/kubernetes' },
        ],
      },
    ],
  ],

  themeConfig:
    /** @type {import('@docusaurus/preset-classic').ThemeConfig} */
    ({
      colorMode: { respectPrefersColorScheme: true },
      navbar: {
        title: 'StudyPrep',
        logo: { alt: 'StudyPrep logo', src: 'img/favicon.svg' },
        items: [
          {
            type: 'dropdown',
            label: 'Java & Spring',
            position: 'left',
            items: [
              { label: 'Java', to: '/java-interview' },
              { label: 'Spring Boot', to: '/spring-boot-interview' },
            ],
          },
          {
            type: 'dropdown',
            label: 'Networking',
            position: 'left',
            items: [
              { label: 'Overview', to: '/networking' },
              { label: '1. DNS', to: '/networking/dns' },
              { label: '2. TCP', to: '/networking/tcp' },
              { label: '3. UDP and QUIC', to: '/networking/udp-and-quic' },
              { label: '4. TLS and Certificates', to: '/networking/tls' },
              { label: '5. HTTP', to: '/networking/http' },
              { label: '6. Load Balancers', to: '/networking/load-balancers' },
              { label: '7. API Gateways', to: '/networking/api-gateways' },
              { label: '8. Service Mesh', to: '/networking/service-mesh' },
            ],
          },
          {
            type: 'dropdown',
            label: 'Security',
            position: 'left',
            items: [
              { label: 'Overview', to: '/security' },
              { type: 'html', value: '<span class="navbar-dropdown-header">IAM</span>' },
              { label: '1. IAM Basics', to: '/iam' },
              { label: '2. OAuth 2.0 in Depth', to: '/iam/oauth' },
              { type: 'html', value: '<span class="navbar-dropdown-header">Vulnerability Remediation</span>' },
              { label: '1. Automated Remediation', to: '/vulnerability-remediation' },
              { label: '2. Version and Patch Updates', to: '/vulnerability-remediation/version-updates' },
            ],
          },
          { to: '/kubernetes', label: 'Kubernetes', position: 'left' },
          {
            type: 'dropdown',
            label: 'Microservices',
            position: 'left',
            items: [
              { label: 'Overview', to: '/microservices' },
              { label: '1. Resilience Patterns', to: '/microservices/resilience-patterns' },
              { label: '2. Kafka', to: '/microservices/kafka' },
              { label: '3. Observability', to: '/microservices/observability' },
            ],
          },
          {
            type: 'dropdown',
            label: 'System Design',
            position: 'left',
            items: [
              { label: 'Overview', to: '/system-design' },
              { label: '1. Building Blocks', to: '/system-design/building-blocks' },
              { label: '2. Distributed Systems', to: '/system-design/distributed-systems' },
              { label: '3. Transactions Across Services', to: '/system-design/distributed-transactions' },
              { label: '4. URL Shortener', to: '/system-design/url-shortener' },
              { label: '5. Rate Limiter', to: '/system-design/rate-limiter' },
              { label: '6. Chat System', to: '/system-design/chat-system' },
              { label: '7. News Feed', to: '/system-design/news-feed' },
              { label: '8. Notification System', to: '/system-design/notification-system' },
              { label: '9. Video Streaming', to: '/system-design/video-streaming' },
              { type: 'html', value: '<span class="navbar-dropdown-header">System Design Q&amp;A</span>' },
              { label: '1. How Would You...', to: '/system-design-questions' },
              { label: '2. Complex Designs', to: '/system-design-questions/complex-designs' },
            ],
          },
          {
            type: 'dropdown',
            label: 'DSA',
            position: 'left',
            items: [
              { label: 'Overview', to: '/dsa' },
              { label: '1. Arrays and Strings', to: '/dsa/arrays-and-strings' },
              { label: '2. Searching, Lists, Design', to: '/dsa/search-lists-design' },
              { label: '3. Heaps and Stacks', to: '/dsa/heaps-and-stacks' },
              { label: '4. Trees and Graphs', to: '/dsa/trees-and-graphs' },
              { label: '5. Dynamic Programming', to: '/dsa/dynamic-programming' },
            ],
          },
          { to: '/ai-engineering', label: 'AI Engineering', position: 'left' },
          { type: 'search', position: 'right' },
          {
            href: 'https://github.com/amiteshgit/StudyPrep',
            position: 'right',
            className: 'header-github-link',
            'aria-label': 'GitHub repository',
          },
        ],
      },
      docs: { sidebar: { hideable: true, autoCollapseCategories: true } },
      footer: {
        style: 'light',
        copyright: `StudyPrep. Built with Docusaurus.`,
      },
      prism: {
        theme: prismThemes.github,
        darkTheme: prismThemes.dracula,
        additionalLanguages: ['java', 'bash', 'yaml', 'properties', 'sql', 'json'],
      },
    }),
};

export default config;
