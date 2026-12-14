import type { StudioThemeId } from '../types/studio';

export interface StudioThemePalette {
  id: StudioThemeId;
  name: string;
  isDarkChrome: boolean;
  outerBg: string;
  headerBg: string;
  chromeSurface: string;
  chromeBorder: string;
  chromeText: string;
  chromeMuted: string;
  chromeHoverBg: string;
  chromeInputBg: string;
  chromeActiveCard: string;
  chromeActiveBorder: string;
  chromeActiveText: string;
  toolbarBg: string;
  toolbarBorder: string;
  toolbarText: string;
  toolbarBtnBg: string;
  toolbarBtnBorder: string;
  toolbarBtnHover: string;
  canvasDeskBg: string;
  sheetBg: string;
  sheetBorder: string;
  sheetText: string;
  sheetMuted: string;
  accentBg: string;
  accentHoverBg: string;
  accentText: string;
}

export const STUDIO_THEMES: StudioThemePalette[] = [
  {
    id: 'espresso-cream',
    name: 'Espresso & Cream',
    isDarkChrome: true,
    outerBg: 'bg-[#261913]',
    headerBg: 'bg-[#1F140F]',
    chromeSurface: 'bg-[#2B1D16]',
    chromeBorder: 'border-[#463127]',
    chromeText: 'text-[#F5ECE0]',
    chromeMuted: 'text-[#C8B49D]',
    chromeHoverBg: 'hover:bg-[#3A271E]',
    chromeInputBg: 'bg-[#36241B]',
    chromeActiveCard: 'bg-[#3B281F]',
    chromeActiveBorder: 'border-[#D9B68C]',
    chromeActiveText: 'text-[#F7DFBE]',
    toolbarBg: 'bg-[#312119]',
    toolbarBorder: 'border-[#463127]',
    toolbarText: 'text-[#F3E7D7]',
    toolbarBtnBg: 'bg-[#3D2A20]',
    toolbarBtnBorder: 'border-[#573E31]',
    toolbarBtnHover: 'hover:bg-[#4B3428]',
    canvasDeskBg: 'bg-[#261913]',
    sheetBg: 'bg-[#FCF7EC]',
    sheetBorder: 'border-[#4A3429]',
    sheetText: 'text-[#241610]',
    sheetMuted: 'text-[#735A4B]',
    accentBg: 'bg-[#E9D7C0]',
    accentHoverBg: 'hover:bg-[#F5E7D4]',
    accentText: 'text-[#241610]',
  },
  {
    id: 'midnight-paper',
    name: 'Midnight & Paper',
    isDarkChrome: true,
    outerBg: 'bg-[#15181F]',
    headerBg: 'bg-[#111318]',
    chromeSurface: 'bg-[#1B1F27]',
    chromeBorder: 'border-[#2E3442]',
    chromeText: 'text-[#F3F2ED]',
    chromeMuted: 'text-[#9FA8B8]',
    chromeHoverBg: 'hover:bg-[#272D39]',
    chromeInputBg: 'bg-[#242934]',
    chromeActiveCard: 'bg-[#272D39]',
    chromeActiveBorder: 'border-[#8EB4FF]',
    chromeActiveText: 'text-[#C7DBFF]',
    toolbarBg: 'bg-[#20252F]',
    toolbarBorder: 'border-[#2E3442]',
    toolbarText: 'text-[#EFF0EB]',
    toolbarBtnBg: 'bg-[#2A303D]',
    toolbarBtnBorder: 'border-[#3B4354]',
    toolbarBtnHover: 'hover:bg-[#343C4C]',
    canvasDeskBg: 'bg-[#15181F]',
    sheetBg: 'bg-[#FAF9F5]',
    sheetBorder: 'border-[#2F3542]',
    sheetText: 'text-[#18181B]',
    sheetMuted: 'text-[#6B7280]',
    accentBg: 'bg-[#E8ECF4]',
    accentHoverBg: 'hover:bg-white',
    accentText: 'text-[#111318]',
  },
  {
    id: 'forest-parchment',
    name: 'Library Green',
    isDarkChrome: true,
    outerBg: 'bg-[#15221B]',
    headerBg: 'bg-[#101A14]',
    chromeSurface: 'bg-[#192920]',
    chromeBorder: 'border-[#2C4437]',
    chromeText: 'text-[#F2ECE0]',
    chromeMuted: 'text-[#AEC2B4]',
    chromeHoverBg: 'hover:bg-[#24392D]',
    chromeInputBg: 'bg-[#21352A]',
    chromeActiveCard: 'bg-[#243A2E]',
    chromeActiveBorder: 'border-[#D9C79E]',
    chromeActiveText: 'text-[#F3E5C2]',
    toolbarBg: 'bg-[#1D2F25]',
    toolbarBorder: 'border-[#2C4437]',
    toolbarText: 'text-[#EFE8D9]',
    toolbarBtnBg: 'bg-[#263C30]',
    toolbarBtnBorder: 'border-[#385746]',
    toolbarBtnHover: 'hover:bg-[#2F4A3B]',
    canvasDeskBg: 'bg-[#15221B]',
    sheetBg: 'bg-[#FCF9F0]',
    sheetBorder: 'border-[#2C4437]',
    sheetText: 'text-[#1B221D]',
    sheetMuted: 'text-[#5A6C60]',
    accentBg: 'bg-[#EAE0C8]',
    accentHoverBg: 'hover:bg-[#F5EEDF]',
    accentText: 'text-[#15221B]',
  },
  {
    id: 'daylight-paper',
    name: 'Daylight Paper',
    isDarkChrome: false,
    outerBg: 'bg-[#F3F2EE]',
    headerBg: 'bg-white',
    chromeSurface: 'bg-[#FAF9F6]',
    chromeBorder: 'border-zinc-200',
    chromeText: 'text-zinc-900',
    chromeMuted: 'text-zinc-500',
    chromeHoverBg: 'hover:bg-zinc-200/60',
    chromeInputBg: 'bg-white',
    chromeActiveCard: 'bg-white',
    chromeActiveBorder: 'border-[#1D4ED8]',
    chromeActiveText: 'text-[#1D4ED8]',
    toolbarBg: 'bg-[#FAF9F6]',
    toolbarBorder: 'border-zinc-200',
    toolbarText: 'text-zinc-800',
    toolbarBtnBg: 'bg-white',
    toolbarBtnBorder: 'border-zinc-200',
    toolbarBtnHover: 'hover:border-zinc-300',
    canvasDeskBg: 'bg-[#EFECE4]',
    sheetBg: 'bg-[#FFFDF9]',
    sheetBorder: 'border-zinc-200',
    sheetText: 'text-[#18181B]',
    sheetMuted: 'text-zinc-500',
    accentBg: 'bg-[#18181B]',
    accentHoverBg: 'hover:bg-zinc-800',
    accentText: 'text-white',
  },
];

export function getStudioTheme(id?: StudioThemeId | string): StudioThemePalette {
  return STUDIO_THEMES.find((t) => t.id === id) ?? STUDIO_THEMES[0];
}

export function getNextStudioThemeId(current: StudioThemeId): StudioThemeId {
  const idx = STUDIO_THEMES.findIndex((t) => t.id === current);
  if (idx === -1) return STUDIO_THEMES[0].id;
  return STUDIO_THEMES[(idx + 1) % STUDIO_THEMES.length].id;
}
