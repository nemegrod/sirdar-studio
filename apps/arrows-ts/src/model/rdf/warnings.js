// The warnings of the Turtle export, in the order of UX-E4
export const warningCases = [
  'several-domains',
  'several-ranges',
  'hidden-range',
  'no-predicate',
  'reserved-predicate',
  'reserved-setting',
  'no-key',
  'reserved-key',
  'no-range',
  'unusable-datatype',
  'unknown-prefix',
  'unknown-prefix-setting',
  'empty-node',
  'no-name',
  'same-iri',
  'several-kinds',
];

const settingNames = {
  subPropertyOf: 'Subproperty of',
  inverseOf: 'Inverse of',
};

export const itemText = ({ id, kind, text }) =>
  text ? `“${text}”` : `${kind} ${id}`;

const kindNames = { class: 'Class', individual: 'Individual' };
const kindAndId = ({ id, kind }) => `${kindNames[kind]} ${id}`;

const listText = (texts) =>
  texts.slice(0, -1).join(', ') + ' and ' + texts[texts.length - 1];

export const warningText = ({
  case: warningCase,
  items,
  name,
  value,
  property,
  setting,
  datatype,
  iri,
  kinds,
  statements,
  drawn,
  hidden,
}) => {
  const [item, otherItem] = items.map(itemText);
  switch (warningCase) {
    case 'several-domains':
    case 'several-ranges': {
      const side = warningCase === 'several-domains' ? 'domains' : 'ranges';
      const classes = statements.map((names) => names.join(' or ')).join('; ');
      return `“${property}”: the ${side} disagree: ${classes}. Each is exported separately, so all of them apply.`;
    }
    case 'hidden-range':
      return `${item}: the ranges of “${property}” disagree: ${drawn} is drawn and ${hidden} is hidden. Both are exported.`;
    case 'no-predicate':
      return `Arrow from ${item} to ${otherItem}: no predicate. Left out.`;
    case 'reserved-predicate':
      return `Arrow from ${item} to ${otherItem}: “${name}” is reserved. Left out.`;
    case 'reserved-setting':
      return `Property “${property}”: “${settingNames[setting]}” names “${name}”, which is reserved. The setting is left out.`;
    case 'no-key':
      return `${item}: a property without a key is left out.`;
    case 'reserved-key':
      return `${item}: the key “${name}” is reserved. Left out.`;
    case 'no-range':
      return `${item}: “${name}” has no range, since “${value}” is not an xsd: name.`;
    case 'unusable-datatype':
      return `${item}: “${name}” has the datatype “${datatype}”, which cannot be used. “${value}” is written as typed, as xsd:string.`;
    case 'unknown-prefix':
      return `${item}: “${name}” has an unknown prefix and is added to the base IRI.`;
    case 'unknown-prefix-setting':
      return `Property “${property}”: “${settingNames[setting]}” names “${name}”, which has an unknown prefix and is added to the base IRI.`;
    case 'empty-node':
      return `${kindAndId(
        items[0]
      )} is empty: no label, IRI, properties or arrows. Left out.`;
    case 'no-name':
      return `${kindAndId(
        items[0]
      )} has no label or IRI. Its IRI is made from the id.`;
    case 'same-iri':
      return `${items
        .map(itemText)
        .join(', ')}: same IRI <${iri}>. Their statements are combined.`;
    case 'several-kinds':
      return `<${iri}> is used as ${listText(kinds)}.`;
  }
};
