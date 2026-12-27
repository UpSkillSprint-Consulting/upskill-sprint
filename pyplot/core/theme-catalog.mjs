export const DEFAULT_THEME_ID = 'qat-professional';

// Ordered ramps run low to high. Diverging ramps have a neutral midpoint.
const palettes = Object.freeze([
  {
    id: 'qat-standard', name: 'QAT Standard', kind: 'categorical',
    colors: ['#126581', '#A9431E', '#287448', '#72529D', '#9D345B', '#7C6018', '#406A91', '#5D676C'],
  },
  {
    id: 'tableau-inspired', name: 'Tableau Inspired', kind: 'categorical',
    colors: ['#386E9E', '#A85A24', '#408071', '#8F4565', '#735F2C', '#6D5896', '#A3443A', '#60757D'],
  },
  {
    id: 'seaborn-deep', name: 'Seaborn Deep', kind: 'categorical',
    colors: ['#446C9F', '#AD582F', '#477A54', '#A64759', '#765990', '#805D50', '#9C527C', '#4C7882'],
  },
  {
    id: 'colour-blind-friendly', name: 'Colour-Blind Friendly', kind: 'categorical',
    colors: ['#0072B2', '#E69F00', '#009E73', '#CC79A7', '#56B4E9', '#D55E00', '#F0E442', '#303030'],
  },
  {
    id: 'pastel', name: 'Pastel', kind: 'categorical',
    colors: ['#93B9E1', '#E9AB87', '#99CDB1', '#C2ACDD', '#E3A8BE', '#E1C587', '#83C6C4', '#B6BAC8'],
  },
  {
    id: 'dark-and-bold', name: 'Dark and Bold', kind: 'categorical',
    colors: ['#65B7E8', '#F5A35F', '#58D59B', '#BAA1F3', '#F487A2', '#E5CD68', '#42CCD8', '#C0AB8E'],
  },
  {
    id: 'earth-tones', name: 'Earth Tones', kind: 'categorical',
    colors: ['#586E38', '#A04E2F', '#416F72', '#886225', '#805670', '#715744', '#9C723A', '#5E6776'],
  },
  {
    id: 'ocean', name: 'Ocean', kind: 'sequential',
    colors: ['#EDF8F9', '#BDE8E8', '#7FCFCE', '#46A9BA', '#267F9D', '#1B557A', '#122D54'],
  },
  {
    id: 'viridis', name: 'Viridis', kind: 'sequential',
    colors: ['#440154', '#443983', '#31688E', '#21918C', '#35B779', '#90D743', '#FDE725'],
  },
  {
    id: 'plasma', name: 'Plasma', kind: 'sequential',
    colors: ['#0D0887', '#5C01A6', '#9C179E', '#CC4778', '#ED7953', '#FDB42F', '#F0F921'],
  },
  {
    id: 'inferno', name: 'Inferno', kind: 'sequential',
    colors: ['#000004', '#320A5E', '#781C6D', '#BC3754', '#ED6925', '#FBB61A', '#FCFFA4'],
  },
  {
    id: 'cividis', name: 'Cividis', kind: 'sequential',
    colors: ['#00224E', '#283D6D', '#575D6D', '#7D7C78', '#A59C74', '#D0C16B', '#FEE838'],
  },
  {
    id: 'cool-to-warm', name: 'Cool to Warm', kind: 'diverging',
    colors: ['#254C87', '#477DB6', '#83ACD4', '#C6DAEA', '#F5F3EF', '#F0CEBC', '#DC9B7D', '#B9634E', '#873A36'],
  },
  {
    id: 'grayscale', name: 'Grayscale', kind: 'sequential',
    colors: ['#F5F5F5', '#D9D9D9', '#B5B5B5', '#909090', '#6A6A6A', '#444444', '#222222'],
  },
  {
    id: 'neon', name: 'Neon', kind: 'categorical',
    colors: ['#46E6F2', '#FF72B8', '#B8F65C', '#BE9BFF', '#FFB857', '#85B9FF', '#FF8175', '#65F3BE'],
  },
].map(palette => Object.freeze({ ...palette, colors: Object.freeze(palette.colors) })));

const colorDefaults = {
  light: { paper: '#FFFFFF', plot: '#FFFFFF', text: '#202832', mutedText: '#4E5B68', axis: '#5E6B78', grid: '#DCE2E8' },
  dark: { paper: '#151D27', plot: '#1D2734', text: '#EDF3FA', mutedText: '#B7C3D0', axis: '#A3B2C2', grid: '#384757' },
};
const typographyDefaults = { family: 'system-ui, sans-serif', size: 12, titleSize: 17 };
const markDefaults = { lineWidth: 2, markerSize: 7 };
const paletteDefaults = { categorical: 'qat-standard', sequential: 'viridis', diverging: 'cool-to-warm' };

function defineTheme({ id, name, colorScheme = 'light', colors, typography, marks, paletteIds }) {
  return Object.freeze({
    id,
    name,
    colorScheme,
    colors: Object.freeze({ ...colorDefaults[colorScheme], ...colors }),
    typography: Object.freeze({ ...typographyDefaults, ...typography }),
    marks: Object.freeze({ ...markDefaults, ...marks }),
    paletteIds: Object.freeze({ ...paletteDefaults, ...paletteIds }),
  });
}

const themes = Object.freeze([
  {
    id: DEFAULT_THEME_ID, name: 'QAT Professional',
    colors: { paper: '#F7FAFC', text: '#1B3447', grid: '#D5E3EA' },
  },
  {
    id: 'minitab-classic', name: 'Minitab Classic',
    colors: { paper: '#F4F2ED', text: '#263640', grid: '#DCDDD7' },
    typography: { family: 'Arial, sans-serif' },
  },
  {
    id: 'seaborn-statistical', name: 'Seaborn Statistical',
    colors: { plot: '#EFF2F7', axis: '#616978', grid: '#FFFFFF' },
    paletteIds: { categorical: 'seaborn-deep' },
  },
  {
    id: 'scientific-publication', name: 'Scientific Publication',
    colors: { text: '#181818', mutedText: '#4E4E4E', axis: '#3F3F3F', grid: '#E7E7E7' },
    typography: { family: 'Georgia, serif', titleSize: 16 },
    marks: { lineWidth: 1.5, markerSize: 6 },
    paletteIds: { categorical: 'colour-blind-friendly', sequential: 'grayscale' },
  },
  {
    id: 'dark-analytics', name: 'Dark Analytics', colorScheme: 'dark',
    colors: { paper: '#111824', plot: '#192435' },
    paletteIds: { categorical: 'dark-and-bold', sequential: 'plasma' },
  },
  {
    id: 'minimal-monochrome', name: 'Minimal Monochrome',
    colors: { text: '#1A1A1A', mutedText: '#4E4E4E', axis: '#616161', grid: '#EEEEEE' },
    marks: { lineWidth: 1.25, markerSize: 5 },
    paletteIds: { sequential: 'grayscale' },
  },
  {
    id: 'tableau-inspired', name: 'Tableau Inspired',
    colors: { paper: '#FAFBFC', text: '#22354C', axis: '#5B6978', grid: '#E3E9EF' },
    paletteIds: { categorical: 'tableau-inspired' },
  },
  {
    id: 'excel-modern', name: 'Excel Modern',
    colors: { paper: '#F5F9F6', text: '#20392D', grid: '#DCE6DD' },
    typography: { family: 'Calibri, Arial, sans-serif' },
    paletteIds: { categorical: 'tableau-inspired' },
  },
  {
    id: 'engineering-blueprint', name: 'Engineering Blueprint', colorScheme: 'dark',
    colors: { paper: '#0C263D', plot: '#12354F', text: '#F0F9FF', axis: '#9FC2DA', grid: '#315A73' },
    typography: { family: 'ui-monospace, monospace' },
    paletteIds: { categorical: 'dark-and-bold', sequential: 'ocean' },
  },
  {
    id: 'high-contrast', name: 'High Contrast',
    colors: { text: '#000000', mutedText: '#2F2F2F', axis: '#343434', grid: '#A6A6A6' },
    typography: { size: 14, titleSize: 20 },
    marks: { lineWidth: 3, markerSize: 9 },
    paletteIds: { categorical: 'colour-blind-friendly', sequential: 'cividis' },
  },
  {
    id: 'colour-blind-accessible', name: 'Colour-Blind Accessible',
    colors: { text: '#182537', grid: '#D6DFE9' },
    marks: { lineWidth: 2.5, markerSize: 8 },
    paletteIds: { categorical: 'colour-blind-friendly', sequential: 'cividis' },
  },
  {
    id: 'nature-inspired', name: 'Nature Inspired',
    colors: { paper: '#F2F6ED', plot: '#FCFDF9', text: '#293D29', mutedText: '#455847', grid: '#D6E2D1' },
    paletteIds: { categorical: 'earth-tones' },
  },
  {
    id: 'ieee-technical', name: 'IEEE Technical',
    colors: { text: '#182831', axis: '#344B55', grid: '#DCE3E6' },
    typography: { family: 'Arial, sans-serif', size: 11, titleSize: 15 },
    marks: { lineWidth: 1.5, markerSize: 5 },
    paletteIds: { sequential: 'grayscale' },
  },
  {
    id: 'economist-inspired', name: 'Economist Inspired',
    colors: { paper: '#F6EEE5', plot: '#FAF4ED', text: '#24374B', grid: '#D6CEC3' },
    typography: { family: 'Georgia, serif', titleSize: 19 },
    paletteIds: { categorical: 'tableau-inspired' },
  },
  {
    id: 'financial-terminal', name: 'Financial Terminal', colorScheme: 'dark',
    colors: { paper: '#121611', plot: '#1A2119', text: '#ECF3E7', mutedText: '#ADC2A7', grid: '#344332' },
    typography: { family: 'ui-monospace, monospace', size: 11, titleSize: 15 },
    paletteIds: { categorical: 'dark-and-bold', sequential: 'inferno' },
  },
  {
    id: 'corporate-executive', name: 'Corporate Executive',
    colors: { paper: '#F5F7FA', text: '#182E49', axis: '#576A82', grid: '#DDE5EF' },
    typography: { titleSize: 20 },
    paletteIds: { categorical: 'tableau-inspired' },
  },
  {
    id: 'pastel-statistical', name: 'Pastel Statistical',
    colors: { paper: '#F9F5FA', plot: '#FDFBFE', text: '#3C3154', grid: '#E7DEED' },
    marks: { lineWidth: 2.5, markerSize: 8 },
    paletteIds: { categorical: 'pastel', sequential: 'plasma' },
  },
  {
    id: 'industrial-safety', name: 'Industrial Safety',
    colors: { paper: '#FFF5DC', text: '#2E251A', axis: '#69552B', grid: '#E9DBB4' },
    typography: { size: 13, titleSize: 19 },
    marks: { lineWidth: 3, markerSize: 8 },
    paletteIds: { categorical: 'colour-blind-friendly', sequential: 'inferno' },
  },
  {
    id: 'earth-and-mineral', name: 'Earth and Mineral',
    colors: { paper: '#F3EAE0', plot: '#FBF6EE', text: '#403129', mutedText: '#5B4B40', grid: '#DFD1C1' },
    typography: { family: 'Georgia, serif' },
    paletteIds: { categorical: 'earth-tones', sequential: 'cividis' },
  },
  {
    id: 'modern-editorial', name: 'Modern Editorial',
    colors: { paper: '#FAF8F6', text: '#352A32', axis: '#61515E', grid: '#E7E0E4' },
    typography: { family: 'Georgia, serif', titleSize: 22 },
    paletteIds: { categorical: 'seaborn-deep' },
  },
  {
    id: 'ocean-analytics', name: 'Ocean Analytics',
    colors: { paper: '#EDF7F9', plot: '#F7FCFD', text: '#153C4C', mutedText: '#375D69', grid: '#D1E8EC' },
    paletteIds: { sequential: 'ocean' },
  },
  {
    id: 'matplotlib-classic', name: 'Matplotlib Classic',
    colors: { text: '#1F2931', axis: '#3D4954', grid: '#D6DDE3' },
    typography: { family: 'Arial, sans-serif', titleSize: 16 },
    paletteIds: { categorical: 'seaborn-deep' },
  },
  {
    id: 'ggplot-inspired', name: 'ggplot Inspired',
    colors: { plot: '#E7E9EB', text: '#242C36', grid: '#FFFFFF' },
    paletteIds: { categorical: 'seaborn-deep' },
  },
  {
    id: 'neon-data-science', name: 'Neon Data Science', colorScheme: 'dark',
    colors: { paper: '#18142A', plot: '#211A36', text: '#F4EEFF', grid: '#46395C' },
    typography: { family: 'ui-monospace, monospace', titleSize: 18 },
    marks: { lineWidth: 2.5, markerSize: 8 },
    paletteIds: { categorical: 'neon', sequential: 'plasma' },
  },
  {
    id: 'arctic-report', name: 'Arctic Report',
    colors: { paper: '#EFF7FC', plot: '#F9FDFF', text: '#173A50', grid: '#CFE2EF' },
    paletteIds: { categorical: 'tableau-inspired', sequential: 'ocean' },
  },
  {
    id: 'ink-on-ivory', name: 'Ink on Ivory',
    colors: { paper: '#F5EEDF', plot: '#FFFCF4', text: '#322A21', grid: '#DFD4BD' },
    typography: { family: 'Georgia, serif', size: 13, titleSize: 18 },
    paletteIds: { categorical: 'earth-tones', sequential: 'grayscale' },
  },
  {
    id: 'spectrum-report', name: 'Spectrum Report',
    colors: { paper: '#EEF0FF', plot: '#FFFFFF', text: '#28264C', grid: '#DCDDF3' },
    marks: { lineWidth: 2.5, markerSize: 8 },
    paletteIds: { categorical: 'colour-blind-friendly', sequential: 'viridis' },
  },
  {
    id: 'rose-quartz', name: 'Rose Quartz',
    colors: { paper: '#F8EDF0', plot: '#FFFAFC', text: '#4B2637', mutedText: '#674454', grid: '#EED7E0' },
    typography: { titleSize: 20 },
    paletteIds: { categorical: 'seaborn-deep', sequential: 'plasma' },
  },
  {
    id: 'copper-foundry', name: 'Copper Foundry', colorScheme: 'dark',
    colors: { paper: '#261D19', plot: '#372821', text: '#FFF1E4', mutedText: '#DFC4AC', grid: '#594035' },
    paletteIds: { categorical: 'dark-and-bold', sequential: 'inferno' },
  },
  {
    id: 'midnight-laboratory', name: 'Midnight Laboratory', colorScheme: 'dark',
    colors: { paper: '#111A2D', plot: '#1B2840', text: '#F1F5FF', mutedText: '#CBD6F1', grid: '#344765' },
    paletteIds: { categorical: 'pastel', sequential: 'viridis' },
  },
  {
    id: 'evergreen-night', name: 'Evergreen Night', colorScheme: 'dark',
    colors: { paper: '#10241F', plot: '#18322A', text: '#EAF9F0', mutedText: '#B8D8CA', grid: '#315348' },
    paletteIds: { categorical: 'dark-and-bold', sequential: 'cividis' },
  },
  {
    id: 'projector-dark', name: 'Projector Dark', colorScheme: 'dark',
    colors: { paper: '#151515', plot: '#212121', text: '#FFFFFF', mutedText: '#DDDDDD', axis: '#ABABAB', grid: '#555555' },
    typography: { size: 15, titleSize: 23 },
    marks: { lineWidth: 3, markerSize: 9 },
    paletteIds: { categorical: 'dark-and-bold', sequential: 'cividis' },
  },
].map(defineTheme));

// The standard theme on a dark page. It is not a choice of its own: saved results keep the standard theme.
export const DARK_STANDARD_THEME = defineTheme({
  id: DEFAULT_THEME_ID, name: 'QAT Professional', colorScheme: 'dark',
  colors: { paper: '#172438', plot: '#1D2C44', text: '#F1F5F9', mutedText: '#CBD5E1', axis: '#8FA1BA', grid: '#35475F' },
  paletteIds: { categorical: 'dark-and-bold' },
});

const themesById = new Map(themes.map(theme => [theme.id, theme]));
const palettesById = new Map(palettes.map(palette => [palette.id, palette]));

export function listThemes() {
  return themes;
}

export function getTheme(id) {
  return themesById.get(id) ?? null;
}

export function listPalettes(kind) {
  return kind === undefined ? palettes : Object.freeze(palettes.filter(palette => palette.kind === kind));
}

export function getPalette(id) {
  return palettesById.get(id) ?? null;
}
