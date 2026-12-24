import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, use } from 'react';

/**
 * Royal blue and saffron, the colours Indian cricket is watched in. The score sits on number
 * plates like the ones on a hand-operated scoreboard. The blue header stays the same in light
 * and dark; the surfaces below it change. Saffron always means runs, red always means a wicket.
 */
export const board = {
  bg: '#16389E', gradient: ['#2350CC', '#122C80'] as const, plate: '#0A1A52', seam: '#050E30', line: '#4A6BCB', chip: '#3A5CC4',
  text: '#FFFFFF', soft: '#D0DBFA', bat: '#FFC04D', live: '#FF7468',
};
const light = {
  dark: false, paper: '#F2F5FB', card: '#FFFFFF', sunk: '#E4E9F5', line: '#D2DAEA', ink: '#101A33', soft: '#526080',
  accent: '#1D49C6', accentWash: '#E0E8FD', red: '#C4231A', redWash: '#FCE6E4', onAccent: '#FFFFFF',
  four: '#FFB733', onFour: '#3A2500', six: '#7A3FD1', onSix: '#FFFFFF',
};
const dark: typeof light = {
  dark: true, paper: '#0B1020', card: '#151C31', sunk: '#1E2741', line: '#303C5E', ink: '#EEF2FC', soft: '#A6B2D0',
  accent: '#8FAEFF', accentWash: '#1F2D5A', red: '#FF8D84', redWash: '#44202A', onAccent: '#0B1638',
  four: '#FFB733', onFour: '#3A2500', six: '#BE9BFF', onSix: '#241046',
};
export const marks = { wicket: { bg: '#C4231A', fg: '#FFFFFF' }, four: { bg: '#FFB733', fg: '#3A2500' }, six: { bg: '#E4D5FF', fg: '#3C1580' } };

/** Shirt colours, for the round team badges. */
const teams: Record<string, { bg: string; fg: string }> = {
  mum: { bg: '#0B8FD6', fg: '#FFFFFF' }, che: { bg: '#FFD23F', fg: '#3A2D00' }, del: { bg: '#E5484D', fg: '#FFFFFF' }, blr: { bg: '#2B2B36', fg: '#FFC857' },
};
export const teamColor = (id: string) => teams[id] ?? { bg: '#526080', fg: '#FFFFFF' };
const people = ['#1D49C6', '#A8327D', '#B4500F', '#6A3FC0', '#0B6E99', '#A62B2B'];
export const personColor = (id: string) => people[[...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7) % people.length];

export type Theme = typeof light;
export const themes = { light, dark };
export const ThemeContext = createContext<Theme>(light);
export const useTheme = () => use(ThemeContext);

export type ThemeChoice = 'system' | 'light' | 'dark';
export const ThemeChoiceContext = createContext<{ choice: ThemeChoice; setChoice(c: ThemeChoice): void }>({ choice: 'system', setChoice() {} });
const KEY = 'krikbuzz.theme';
export const loadChoice = async () => ((await AsyncStorage.getItem(KEY).catch(() => null)) as ThemeChoice | null) ?? 'system';
export const saveChoice = (c: ThemeChoice) => AsyncStorage.setItem(KEY, c).catch(() => {});

export const font = {
  body: 'Barlow_400Regular', medium: 'Barlow_500Medium', bold: 'Barlow_600SemiBold',
  num: 'BarlowCondensed_600SemiBold', numBold: 'BarlowCondensed_700Bold',
};
export const MAX_WIDTH = 640;
