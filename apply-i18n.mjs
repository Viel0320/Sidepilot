import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const localesDir = '_locales';

// Dialog-only keys retired with the standalone Site rules dialog. The three
// siteBlacklistMode* keys are intentionally kept — the bookmark dialog reuses them.
const removeKeys = [
  'siteBlacklistMenu',
  'siteBlacklistTitle',
  'siteBlacklistDomain',
  'siteBlacklistDomainPlaceholder',
  'siteBlacklistMode',
  'siteBlacklistHint',
  'siteBlacklistConfirmAdd',
  'siteBlacklistSaving',
  'siteBlacklistRuleSaved',
  'siteBlacklistRuleDeleted',
  'siteBlacklistEmpty',
  'siteBlacklistInvalidDomain'
];

// New keys for the bookmark dialog's open-mode picker.
const additions = {
  en: { openMode: 'Open mode', sidePanel: 'Open in side panel' },
  zh_CN: { openMode: '打开方式', sidePanel: '在侧边栏打开' },
  zh_HK: { openMode: '開啟方式', sidePanel: '在側邊欄開啟' },
  zh_TW: { openMode: '開啟方式', sidePanel: '在側邊欄開啟' },
  ja: { openMode: '開き方', sidePanel: 'サイドパネルで開く' },
  fr: { openMode: 'Mode d’ouverture', sidePanel: 'Ouvrir dans le panneau latéral' },
  de: { openMode: 'Öffnungsmodus', sidePanel: 'In der Seitenleiste öffnen' },
  ru: { openMode: 'Режим открытия', sidePanel: 'Открывать на боковой панели' },
  es: { openMode: 'Modo de apertura', sidePanel: 'Abrir en el panel lateral' },
  pt_PT: { openMode: 'Modo de abertura', sidePanel: 'Abrir no painel lateral' }
};

for (const locale of readdirSync(localesDir)) {
  const file = join(localesDir, locale, 'messages.json');
  if (!existsSync(file)) continue;

  const json = JSON.parse(readFileSync(file, 'utf8'));
  for (const key of removeKeys) delete json[key];

  const add = additions[locale] || additions.en;
  json.bookmarkOpenMode = { message: add.openMode };
  json.bookmarkOpenModeSidePanel = { message: add.sidePanel };

  writeFileSync(file, `${JSON.stringify(json, null, 2)}\n`, 'utf8');
  console.log(`updated ${locale}`);
}
