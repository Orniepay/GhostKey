import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Validates: Requirements 16.8, 18.4, 18.7
// No color value may appear outside src/styles/tokens.css.

const NAMED_COLORS: readonly string[] = (
  'aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown ' +
  'burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan ' +
  'darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid ' +
  'darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet ' +
  'deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ' +
  'ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki ' +
  'lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow ' +
  'lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray ' +
  'lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine ' +
  'mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise ' +
  'mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab ' +
  'orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru ' +
  'pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown ' +
  'seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan ' +
  'teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen'
).split(' ');

const NAMED_COLOR_SET: ReadonlySet<string> = new Set(NAMED_COLORS);
const HEX = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{4}|[0-9a-fA-F]{3})(?![0-9a-zA-Z_-])/g;
const COLOR_FUNCTION = /\b(?:rgb|rgba|hsl|hsla)\s*\(/gi;
const WORD = /[A-Za-z]+(?:-[A-Za-z]+)*/g;

export type FileKind = 'css' | 'tsx';

/** Replaces comments with spaces so line numbers stay stable. */
function stripComments(source: string, kind: FileKind): string {
  const blank = (match: string): string => match.replace(/[^\n]/g, ' ');
  if (kind === 'css') return source.replace(/\/\*[\s\S]*?\*\//g, blank);
  // TSX: keep string contents, skip comment markers that sit inside strings.
  return source.replace(
    /('(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`)|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g,
    (match, str: string | undefined) => (str !== undefined ? match : blank(match)),
  );
}

function namedColorsIn(value: string): string[] {
  const found: string[] = [];
  const withoutVars = value.replace(/var\([^)]*\)/g, ' ').replace(/url\([^)]*\)/g, ' ');
  for (const word of withoutVars.match(WORD) ?? []) {
    if (NAMED_COLOR_SET.has(word.toLowerCase())) found.push(word);
  }
  return found;
}

/** Returns one message per color value found. Empty means clean. */
export function findColorViolations(source: string, kind: FileKind): string[] {
  const text = stripComments(source, kind);
  const violations: string[] = [];
  for (const match of text.match(HEX) ?? []) violations.push(`hex ${match}`);
  for (const match of text.match(COLOR_FUNCTION) ?? []) violations.push(`function ${match.trim()}`);

  if (kind === 'css') {
    // Named colors only count in declaration values (after a colon, before ; or }).
    const declaration = /(-{0,2}[A-Za-z][\w-]*)\s*:\s*([^;{}]*)/g;
    for (const m of text.matchAll(declaration)) {
      for (const word of namedColorsIn(m[2] ?? '')) violations.push(`name ${word}`);
    }
  } else {
    // TSX: a string that is only a color name, or a color name in a style value.
    const strings = /'((?:\\.|[^'\\\n])*)'|"((?:\\.|[^"\\\n])*)"|`((?:\\.|[^`\\])*)`/g;
    for (const m of text.matchAll(strings)) {
      const content = (m[1] ?? m[2] ?? m[3] ?? '').trim();
      if (NAMED_COLOR_SET.has(content.toLowerCase())) violations.push(`name ${content}`);
    }
  }
  return violations;
}

const SRC_ROOT = fileURLToPath(new URL('..', import.meta.url));
const TOKENS_FILE = join(SRC_ROOT, 'styles', 'tokens.css');

function listFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...listFiles(full));
    else if (/\.(css|tsx)$/.test(entry.name)) files.push(full);
  }
  return files;
}

function isScanned(file: string): boolean {
  return file !== TOKENS_FILE && !/\.test\.tsx?$/.test(file);
}

describe('color source check', () => {
  it('flags hex, rgb(), hsl() and named colors in CSS', () => {
    const bad = 'a { color: #fff; background: rgba(0, 0, 0, 0.5); border-color: HSL(1 2% 3%); outline: 1px solid red; }';
    expect(findColorViolations(bad, 'css')).toHaveLength(4);
  });

  it('flags colors in TSX strings', () => {
    const bad = "const a = { color: '#abcdef', fill: 'white', stroke: \"rgb(1,2,3)\" };";
    expect(findColorViolations(bad, 'tsx')).toHaveLength(3);
  });

  it('ignores comments', () => {
    const css = '/* #fff red rgb(0,0,0) */ a { color: var(--text); }';
    const tsx = "// #fff red\n/* rgb(0,0,0) */ const a = 'ok';";
    expect(findColorViolations(css, 'css')).toEqual([]);
    expect(findColorViolations(tsx, 'tsx')).toEqual([]);
  });

  it('ignores strings and names that are not colors', () => {
    const css = '.red-box { background: url(white.png) var(--red); font-family: system-ui; } #main { margin: 0; }';
    const tsx = "const label = 'Red alert'; const id = 'tan-line'; const href = '#top';";
    expect(findColorViolations(css, 'css')).toEqual([]);
    expect(findColorViolations(tsx, 'tsx')).toEqual([]);
  });

  it('finds at least one project file to scan', () => {
    expect(listFiles(SRC_ROOT).filter(isScanned).length).toBeGreaterThan(0);
  });

  it('uses no color value outside tokens.css', () => {
    const problems: string[] = [];
    for (const file of listFiles(SRC_ROOT).filter(isScanned)) {
      const kind: FileKind = file.endsWith('.css') ? 'css' : 'tsx';
      for (const v of findColorViolations(readFileSync(file, 'utf8'), kind)) {
        problems.push(`${relative(SRC_ROOT, file)}: ${v}`);
      }
    }
    expect(problems).toEqual([]);
  });
});
