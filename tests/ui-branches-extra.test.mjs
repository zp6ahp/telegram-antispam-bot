import test, { afterEach } from 'node:test';
import { React, render, fireEvent, cleanup, createChecker } from './ui-interactive-helpers.mjs';
import { Card, Toggle, Field, TextInput, NumberInput, TextArea, Select, StatCard } from '../components/ui.js';
import OverviewToggles from '../components/overview/OverviewToggles.js';
import { sanitizeSettings } from '../lib/settings.js';

afterEach(() => cleanup());
const { check, assertDone } = createChecker();

test('ui.js primitives: optional props and change handlers', () => {
  // Card без заголовка и действий.
  let r = render(React.createElement(Card, { className: 'extra' }, 'body'));
  check('Card: no head', r.container.querySelector('.card.extra') && !r.container.querySelector('.card-head') && r.container.textContent.includes('body'));
  cleanup();
  // Card с действиями без заголовка и с подзаголовком.
  r = render(React.createElement(Card, { actions: React.createElement('button', null, 'act'), subtitle: 'sub' }, 'x'));
  check('Card: actions without title', r.container.querySelector('.card-actions') && r.container.querySelector('.card-sub') && !r.container.querySelector('.card-title'));
  cleanup();

  let toggled = null;
  const ref = { current: null };
  r = render(React.createElement('div', null,
    React.createElement(Toggle, { label: 'T', hint: 'H', checked: true, onChange: (v) => { toggled = v; } }),
    React.createElement(Toggle, { label: 'D', checked: false, disabled: true, onChange: () => {} }),
    React.createElement(Field, { label: 'L', hint: 'FH' }, 'child'),
    React.createElement(TextInput, { value: null, onChange: () => {}, mono: true, placeholder: 'ph' }),
    React.createElement(NumberInput, { value: 3, min: 1, max: 10, suffix: 'sec', onChange: (v) => { toggled = v; } }),
    React.createElement(TextArea, { value: 'v', onChange: () => {}, mono: true, placeholder: 'tp', rows: 2, textareaRef: ref, onSelect: () => {} }),
    React.createElement(Select, { value: 'en', onChange: () => {}, options: [{ value: 'en', label: 'EN' }, { value: 'ru', label: 'RU' }] }),
    React.createElement(StatCard, { icon: 'i', label: 'lbl', value: 0, tone: 'ok' })
  ));
  check('Toggle/Field/TextInput/NumberInput/TextArea/Select render', r.container.querySelector('.is-disabled') && r.container.querySelector('.toggle-hint') &&
    r.container.querySelector('.field-hint') && r.container.querySelector('.input.mono') && r.container.querySelector('.num-suffix') &&
    ref.current && ref.current.tagName === 'TEXTAREA' && r.container.querySelectorAll('option').length === 2 && r.container.querySelector('.tone-ok'));
  const checkbox = r.container.querySelector('input[type=checkbox]');
  fireEvent.click(checkbox);
  check('Toggle: onChange reports checked', toggled === false, String(toggled));
  const num = r.container.querySelector('input[type=number]');
  fireEvent.change(num, { target: { value: '7' } });
  fireEvent.change(num, { target: { value: '' } });
  check('NumberInput: numeric and empty changes', toggled === '', String(toggled));
  const sel = r.container.querySelector('select');
  fireEvent.change(sel, { target: { value: 'ru' } });
  cleanup();

  // NumberInput без suffix и TextArea без mono/placeholder.
  r = render(React.createElement('div', null,
    React.createElement(NumberInput, { value: 1, onChange: () => {} }),
    React.createElement(TextArea, { value: 'x', onChange: () => {} })
  ));
  check('NumberInput/TextArea default branches', !r.container.querySelector('.num-suffix') && !r.container.querySelector('.input.mono'));
  cleanup();
  assertDone();
});

test('OverviewToggles: language select and toggles call setField', () => {
  const draft = sanitizeSettings({});
  const changed = [];
  const r = render(React.createElement(OverviewToggles, { draft, setField: (k, v) => changed.push([k, v]) }));
  const sel = r.container.querySelector('select');
  fireEvent.change(sel, { target: { value: 'es' } });
  const checkboxes = r.container.querySelectorAll('input[type=checkbox]');
  fireEvent.click(checkboxes[0]);
  check('OverviewToggles: handlers report fields', changed.some(([k]) => k === 'language') && changed.some(([k]) => k === 'enabled'), JSON.stringify(changed));
  cleanup();
  assertDone();
});
