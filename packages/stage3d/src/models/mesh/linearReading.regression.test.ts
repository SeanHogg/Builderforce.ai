import { afterEach, expect, it, vi } from 'vitest';
import { stepFile } from '../__fixtures__/modelFiles';
import { dataUriBytes } from './glbContainer';
import { parseStepTriangles } from './triangles';

afterEach(() => { vi.restoreAllMocks(); });

const uri = (payload: string): string => `data:application/octet-stream;base64,${payload}`;

it('reads base64 with blanks and with or without padding, and nothing else', () => {
  for (const payload of ['AQI=', 'AQI', 'AQ I=\n', ' AQI = '.replace(' = ', '= ')]) expect([...dataUriBytes(uri(payload))!.bytes]).toEqual([1, 2]);
  expect(dataUriBytes(uri(''))!.bytes).toHaveLength(0);
  for (const payload of ['AQI=x', 'A=QI', 'AQ!I', 'AQ===', 'AQIDB']) expect(dataUriBytes(uri(payload))).toBeNull();
});

it('regression: a long base64 text that ends wrongly is judged in one walk', () => {
  // Two million characters: a check that starts over at each blank would not come back within the test's own time.
  expect(dataUriBytes(uri(`${' '.repeat(2_000_000)}!`))).toBeNull();
  expect(dataUriBytes(uri(`AQI=${' '.repeat(2_000_000)}!`))).toBeNull();
});

it('reads STEP entries in any letter case, over several lines, and only numbered coordinate lists', () => {
  const split = "#1 = coordinates_list ('',3,((0,0,0),\r\n(1,0,0),(0,1,0))\n) ;\n#2=COMPLEX_TRIANGULATED_FACE_SET('',#1,$,$,((1,2,3),(3,2,1),(1,2,9)));";
  expect(parseStepTriangles(split).map(({ vertices }) => vertices[0])).toEqual([[0, 0, 0], [0, 1, 0]]);
  expect(parseStepTriangles(split.replace('#1 =', ''))).toEqual([]);
});

it.each(['#1=COORDINATES_LIST(', "#1=COORDINATES_LIST('',3,((0,0,0)));#2=TRIANGULATED_FACE_SET("])('regression: entries that never close are searched for an end once: %s', (start) => {
  const searches = (entries: number): number => {
    const indexOf = vi.spyOn(String.prototype, 'indexOf');
    const triangles = parseStepTriangles(start + '#3=COORDINATES_LIST( #4=TRIANGULATED_FACE_SET( '.repeat(entries));
    const calls = indexOf.mock.calls.filter(([word]) => word === ';').length;
    indexOf.mockRestore();
    expect(triangles).toEqual([]);
    return calls;
  };
  expect(searches(10_000)).toBe(searches(10));
});

it('regression: STEP reading stops at the first triangle over the limit', () => {
  const file = new TextDecoder().decode(stepFile()).replace('((1,2,3))', `(${Array.from({ length: 50 }, () => '(1,2,3)').join(',')})`);
  expect(parseStepTriangles(file)).toHaveLength(50);
  expect(parseStepTriangles(file, 50)).toHaveLength(50);
  expect(parseStepTriangles(file, 10)).toHaveLength(11);
});
