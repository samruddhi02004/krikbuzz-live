import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, use } from 'react';

/**
 * The look comes from the hand-operated scoreboards at old Indian grounds: a painted
 * green board, numbers on tin plates, and paper scorebooks for everything below it.
 * Board colours stay the same in light and dark; only the paper changes.
 */
export const board = {
  bg: '#0E4836', edge: '#0A3528', plate: '#08291F', seam: '#041A13', line: '#2A6350',
  text: '#F6F4EA', soft: '#B9D2C6', bat: '#F5B72E',
};
const light = {
  dark: false, paper: '#F2F4EF', card: '#FFFFFF', sunk: '#E6EAE2', line: '#D5DBD0', ink: '#14211B', soft: '#53625A',
  green: '#0E6B4D', greenWash: '#DCEBE2', red: '#B4261E', redWash: '#F9E3E0', onAccent: '#FFFFFF',
  four: '#F5B72E', onFour: '#33240A', six: '#4B3BB3', onSix: '#FFFFFF', amberText: '#7A5200',
};
const dark: typeof light = {
  dark: true, paper: '#0D1512', card: '#16211C', sunk: '#1F2C26', line: '#2D3C35', ink: '#EDF2EC', soft: '#A3B3AA',
  green: '#5CC79C', greenWash: '#173A2D', red: '#FF8A7E', redWash: '#43201D', onAccent: '#0B1A14',
  four: '#F5B72E', onFour: '#33240A', six: '#A79BFF', onSix: '#17123F', amberText: '#F5C860',
};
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
