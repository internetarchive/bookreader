import { html, fixtureSync, fixtureCleanup } from '@open-wc/testing-helpers';
import '@/src/plugins/plugin.text_selection.js';
import '@/src/util/TextSelectionManager.js';

afterEach(() => {
  fixtureCleanup();
});

describe('<br-menu-option> icons', () => {
  const render = async (icon) => {
    const el = fixtureSync(html`<br-menu-option icon=${icon} label="Option"></br-menu-option>`);
    await el.updateComplete;
    return el;
  };

  test.each(['share', 'edit-pencil', 'ellipses'])('shows the %s icon', async (icon) => {
    const el = await render(icon);
    expect(el.querySelectorAll('.br-select-menu__icon svg')).toHaveLength(1);
  });

  test('shows no icon for an unknown icon name', async () => {
    const el = await render('not-an-icon');
    expect(el.querySelector('.br-select-menu__icon')).toBeNull();
  });

  test('the three icons are three different glyphs', async () => {
    const paths = [];
    for (const icon of ['share', 'edit-pencil', 'ellipses']) {
      const el = await render(icon);
      paths.push(el.querySelector('.br-select-menu__icon svg').innerHTML);
    }
    expect(new Set(paths).size).toEqual(3);
  });
});
