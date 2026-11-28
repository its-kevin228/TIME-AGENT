const SEGMENTS: Record<string, string> = {
  a: 'M16 2H84L92 10L84 18H16L8 10Z',
  b: 'M94 14L100 20V78L94 84L86 76V22Z',
  c: 'M94 94L100 100V158L94 164L86 156V102Z',
  d: 'M16 162H84L92 170L84 178H16L8 170Z',
  e: 'M6 94L14 102V156L6 164L0 158V100Z',
  f: 'M6 14L14 22V76L6 84L0 78V20Z',
  g: 'M16 82H84L92 90L84 98H16L8 90Z',
};
const DIGITS: Record<string, string> = {
  '0': 'abcdef', '1': 'bc', '2': 'abdeg', '3': 'abcdg', '4': 'bcfg',
  '5': 'acdfg', '6': 'acdefg', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg', '-': 'g',
};

/** Vector LED segments keep the face crisp at every size, including offline. */
function createDisplay(name: string, length: number): (value: string) => void {
  const element = document.querySelector<HTMLElement>(`[data-led="${name}"]`)!;
  element.innerHTML = Array.from({ length }, () => `<svg class="led-digit" viewBox="0 0 100 180" aria-hidden="true">${Object.entries(SEGMENTS).map(([segment, path]) => `<path class="led-bed" d="${path}"/><path class="led-lit" data-segment="${segment}" d="${path}"/>`).join('')}</svg>`).join('');
  const digits = Array.from(element.querySelectorAll<SVGSVGElement>('.led-digit'));
  let previous = '';
  return value => {
    if (value === previous) return;
    digits.forEach((digit, index) => {
      if (value[index] === previous[index]) return;
      const character = value[index] ?? '-';
      digit.dataset.digit = character;
      for (const segment of digit.querySelectorAll<SVGPathElement>('.led-lit')) {
        segment.classList.toggle('is-lit', (DIGITS[character] ?? '').includes(segment.dataset.segment!));
      }
    });
    element.dataset.value = value;
    previous = value;
  };
}

export function setupLEDClock(): (now: Date, format: 12 | 24) => void {
  const hours = createDisplay('hours', 2);
  const minutes = createDisplay('minutes', 2);
  const seconds = createDisplay('seconds', 2);
  const day = createDisplay('day', 2);
  const month = createDisplay('month', 2);
  const pad = (value: number): string => String(value).padStart(2, '0');
  return (now, format) => {
    hours(pad(format === 12 ? now.getHours() % 12 || 12 : now.getHours()));
    minutes(pad(now.getMinutes()));
    seconds(pad(now.getSeconds()));
    day(pad(now.getDate()));
    month(pad(now.getMonth() + 1));
  };
}
