import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Select } from './select';

describe('Select', () => {
  it('renders a native select with its options and props (and terminates)', () => {
    const html = renderToStaticMarkup(
      createElement(
        Select,
        { id: 'm', value: 'a', onChange: () => undefined },
        createElement('option', { value: 'a' }, 'A'),
      ),
    );
    expect(html).toMatch(/^<select [^>]*id="m"/);
    expect(html).toContain('<option value="a" selected="">A</option>');
    expect(html).toContain('</select>');
  });
});
