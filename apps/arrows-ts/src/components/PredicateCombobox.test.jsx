import { fireEvent, render, screen } from '@testing-library/react';
import { xsdTypes } from '../model/rdf/literals';
import { PredicateCombobox } from './PredicateCombobox';

const groups = [{ title: 'Object properties', names: ['hasPart', 'Part'] }];
const rdf = { baseIri: 'http://example.org/', prefixes: [] };

it.each(['Part', 'part'])(
  'chooses the name typed in full, not a longer one before it: %s',
  (text) => {
    const onChoose = vi.fn();
    render(
      <PredicateCombobox
        autoFocus
        label="Predicate"
        groups={groups}
        rdf={rdf}
        newNameText={(name) => `New ${name}`}
        onChoose={onChoose}
      />
    );
    const input = screen.getByRole('combobox');
    fireEvent.change(input, { target: { value: text } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onChoose).toHaveBeenCalledWith('Part');
  }
);

it.each([
  ['string', 'xsd:string'],
  ['Token', 'xsd:token'],
])('chooses the type typed without its prefix: %s', (text, type) => {
  const onChoose = vi.fn();
  render(
    <PredicateCombobox
      autoFocus
      label="Range"
      groups={[{ title: 'XSD datatypes', names: xsdTypes }]}
      rdf={rdf}
      shortPrefix="xsd:"
      onChoose={onChoose}
    />
  );
  const input = screen.getByRole('combobox');
  fireEvent.change(input, { target: { value: text } });
  expect(screen.getAllByRole('option')[0].textContent).toBe(type);
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(onChoose).toHaveBeenCalledWith(type);
});
