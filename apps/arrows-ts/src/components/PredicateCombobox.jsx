import React, { Component } from 'react';
import { nameToIri } from '../model/rdf/names';
import { choosePredicate } from '../model/rdf/predicates';

// The texts that depend on what the arrows are drawn between (UX-Q3)
export const predicateListTexts = (kind, groups) => {
  // The axioms or owl:sameAs are always there
  const nothingElse = groups.length <= 1;
  return kind === 'classes'
    ? {
        emptyLine: nothingElse
          ? 'No object properties yet. Type a name to add one.'
          : undefined,
        newNameText: (name) => `New object property “${name}”`,
      }
    : {
        emptyLine: nothingElse
          ? 'No predicates yet. Type a name to use one.'
          : undefined,
        newNameText: (name) => `Use “${name}” as predicate`,
      };
};

const refusalText = (name) =>
  `“${name}” cannot be used. From rdf, rdfs, owl and xsd, only the names in the list are allowed.`;

const styles = {
  root: { display: 'flex', flexDirection: 'column', minHeight: 0 },
  fixed: { flexShrink: 0 },
  list: {
    position: 'relative',
    minHeight: 0,
    maxHeight: 240,
    marginTop: 6,
    overflowY: 'auto',
  },
  title: { padding: '6px 8px 2px', fontSize: '0.85em', color: '#666' },
  row: { padding: '4px 8px', cursor: 'pointer', overflowWrap: 'anywhere' },
  highlighted: { backgroundColor: '#d4e8f7' },
  detail: { color: '#666', fontSize: '0.9em' },
  floating: {
    position: 'absolute',
    top: '100%',
    left: 0,
    right: 0,
    zIndex: 10,
    paddingBottom: 6,
    background: 'white',
    border: '1px solid rgba(34, 36, 38, 0.15)',
    borderRadius: 4,
    boxShadow: '0 2px 8px rgba(34, 36, 38, 0.15)',
  },
  line: { flexShrink: 0, padding: '6px 8px 0', color: '#666' },
  error: {
    flexShrink: 0,
    padding: '6px 8px 0',
    color: '#9f3a38',
    overflowWrap: 'anywhere',
  },
};

let instances = 0;

// An input with a filtered list of predicates. With autoFocus the list is open
// from the start, and closing it is left to the owner; otherwise it opens on a
// click, on typing and on Up or Down, and with openOnMount also at once. A group
// has `names`, or `entries: {id, text, detail}[]`, whose rows have two lines and
// whose choice gives the id. A floating list covers what is below it, so that
// nothing moves when it closes.
export class PredicateCombobox extends Component {
  id = `predicate-combobox-${++instances}`;
  state = this.unedited(!!(this.props.autoFocus || this.props.openOnMount));

  // The highlighted row is kept as an index in getRows()
  unedited(open) {
    const { value = '', highlight = value } = this.props;
    const index = this.getRows('').findIndex(({ name }) => name === highlight);
    return {
      open,
      text: value,
      edited: false,
      highlighted: index === -1 ? null : index,
      error: null,
    };
  }

  componentDidMount() {
    if (this.props.autoFocus || this.props.openOnMount) {
      this.input.focus({ preventScroll: true });
    }
  }

  componentDidUpdate(prevProps, prevState) {
    if (prevProps.value !== this.props.value) {
      this.setState(this.unedited(this.state.open));
    }
    const { open, highlighted } = this.state;
    if (highlighted !== prevState.highlighted || open !== prevState.open) {
      this.showHighlighted();
    }
  }

  // The names that match the text, and last the text itself if it is not listed
  getRows(text) {
    const { groups, rdf, newNameText, shortPrefix } = this.props;
    const query = text.trim();
    const { iri } = nameToIri(query, rdf);
    const isSame = (name) => iri !== null && nameToIri(name, rdf).iri === iri;

    const contains = (value) =>
      value.toLowerCase().includes(query.toLowerCase());
    const rows = groups.flatMap(({ title, names, entries }) =>
      entries
        ? entries
            .filter(({ text, detail }) => contains(text) || contains(detail))
            .map(({ id, text, detail }) => ({ id, name: text, detail }))
        : names
            .filter((name) => contains(name) || isSame(name))
            .map((name) => ({ title, name, same: isSame(name) }))
    );
    if (newNameText && iri !== null && !rows.some(({ same }) => same)) {
      rows.push({ name: query, isNew: true });
    }
    // With shortPrefix, the name typed without it comes first: `string` is
    // then xsd:string and not the longer xsd:normalizedString before it
    if (shortPrefix) {
      const exact = (shortPrefix + query).toLowerCase();
      const isExact = ({ name }) => name.toLowerCase() === exact;
      rows.sort((a, b) => isExact(b) - isExact(a));
    }
    return rows;
  }

  getCurrentRows() {
    return this.getRows(this.state.edited ? this.state.text : '');
  }

  showHighlighted() {
    if (this.list && this.highlightedRow) {
      const { offsetTop, offsetHeight } = this.highlightedRow;
      const { scrollTop, clientHeight } = this.list;
      if (offsetTop < scrollTop) {
        this.list.scrollTop = offsetTop;
      } else if (offsetTop + offsetHeight > scrollTop + clientHeight) {
        this.list.scrollTop = offsetTop + offsetHeight - clientHeight;
      }
    }
  }

  handleChange = ({ target: { value: text } }) => {
    if (text.trim() === '') {
      this.setState({
        ...this.unedited(true),
        text,
        edited: true,
        // Enter in the emptied input then clears the value
        ...(this.props.onClear && { highlighted: null }),
      });
      return;
    }
    // A name typed in full comes before a longer name that contains it, first in
    // the same case and then in any case
    const rows = this.getRows(text);
    const query = text.trim().toLowerCase();
    const isInAnyCase = ({ name, isNew }) =>
      !isNew && name.toLowerCase() === query;
    const full = rows.find(({ same }) => same) || rows.find(isInAnyCase);
    this.setState({
      open: true,
      text,
      edited: true,
      highlighted: full ? rows.indexOf(full) : rows.length ? 0 : null,
      error: null,
    });
  };

  handleClick = () => {
    if (!this.state.open) {
      this.setState(this.unedited(true));
      this.input.select();
    }
  };

  handleBlur = () => {
    if (!this.props.autoFocus) {
      this.setState(this.unedited(false));
    }
  };

  handleKeyDown = (event) => {
    if (event.nativeEvent.isComposing) return;

    const { open, highlighted } = this.state;
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp': {
        event.preventDefault();
        if (!open) {
          this.setState(this.unedited(true));
          return;
        }
        const { length } = this.getCurrentRows();
        const down = event.key === 'ArrowDown';
        const from = highlighted === null ? (down ? -1 : length) : highlighted;
        this.setState({
          highlighted:
            length === 0 ? null : (from + (down ? 1 : -1) + length) % length,
        });
        break;
      }

      case 'Enter': {
        event.preventDefault();
        const row = this.getCurrentRows()[highlighted];
        const { edited, text } = this.state;
        if (open && row) {
          this.choose(row);
        } else if (open && this.props.onClear && edited && text.trim() === '') {
          this.clear();
        }
        break;
      }

      case 'Escape':
      case 'Tab':
        this.setState(this.unedited(false));
        this.props.onCancel?.();
        break;
    }
  };

  clear() {
    this.setState(this.unedited(false));
    if (this.props.value) {
      this.props.onClear();
    }
  }

  choose({ id, name: text }) {
    const { groups, rdf, onChoose, onRefused, refuse } = this.props;
    if (id !== undefined) {
      this.setState(this.unedited(false));
      onChoose(id);
      return;
    }
    const { name, refused } = choosePredicate(text, groups, rdf);
    const error = refused
      ? refusalText(text)
      : name !== undefined && refuse?.(name);
    if (error) {
      this.setState({ error });
      onRefused?.(error);
    } else {
      this.setState(this.unedited(false));
      onChoose(name);
    }
  }

  renderRow(row, index) {
    const { id, name, detail, isNew } = row;
    const highlighted = index === this.state.highlighted;
    return (
      <div
        key={isNew ? 'new' : id ?? name}
        id={`${this.id}-${index}`}
        role="option"
        aria-selected={highlighted}
        ref={highlighted ? (element) => (this.highlightedRow = element) : null}
        // Rows can also move under a pointer that is still
        onMouseMove={({ movementX, movementY }) => {
          if (movementX !== 0 || movementY !== 0) {
            this.setState({ highlighted: index });
          }
        }}
        onClick={() => this.choose(row)}
        style={{ ...styles.row, ...(highlighted && styles.highlighted) }}
      >
        {isNew ? this.props.newNameText(name) : name}
        {detail === undefined ? null : (
          <div style={styles.detail}>{detail}</div>
        )}
      </div>
    );
  }

  renderList() {
    const rows = this.getCurrentRows();
    const titles = this.props.groups
      .map(({ title }) => title)
      .filter((title) => title && rows.some((row) => row.title === title));
    const renderRows = (isIncluded) =>
      rows.map((row, i) => (isIncluded(row) ? this.renderRow(row, i) : null));

    return (
      <div
        id={`${this.id}-list`}
        role="listbox"
        aria-label={this.props.label}
        ref={(element) => (this.list = element)}
        // Keeps the focus in the input
        onMouseDown={(event) => event.preventDefault()}
        style={styles.list}
      >
        {titles.map((title) => (
          <div key={title} role="group" aria-label={title}>
            <div aria-hidden="true" style={styles.title}>
              {title}
            </div>
            {renderRows((row) => row.title === title)}
          </div>
        ))}
        {renderRows(({ title }) => !title)}
      </div>
    );
  }

  render() {
    const { label, placeholder, emptyLine, noMatchText, value } = this.props;
    const { onClear, floating, groups } = this.props;
    const clearable = onClear && !!value;
    const { open, edited, text, highlighted, error } = this.state;
    const noMatch =
      noMatchText &&
      edited &&
      groups.length > 0 &&
      text.trim() !== '' &&
      this.getCurrentRows().length === 0;
    const list = open ? (
      <>
        {this.renderList()}
        {noMatch ? <div style={styles.line}>{noMatchText}</div> : null}
        {emptyLine ? <div style={styles.line}>{emptyLine}</div> : null}
      </>
    ) : null;
    return (
      <div
        style={{ ...styles.root, ...(floating && { position: 'relative' }) }}
      >
        <div
          className={`ui fluid ${clearable ? 'action' : ''} input ${
            error ? 'error' : ''
          }`}
          style={styles.fixed}
        >
          <input
            type="text"
            role="combobox"
            aria-label={label}
            aria-autocomplete="list"
            aria-expanded={open}
            aria-controls={open ? `${this.id}-list` : undefined}
            aria-activedescendant={
              open && highlighted !== null
                ? `${this.id}-${highlighted}`
                : undefined
            }
            aria-invalid={!!error}
            aria-describedby={error ? `${this.id}-error` : undefined}
            autoComplete="off"
            spellCheck={false}
            placeholder={placeholder}
            value={text}
            ref={(element) => (this.input = element)}
            onChange={this.handleChange}
            onClick={this.handleClick}
            onBlur={this.handleBlur}
            onKeyDown={this.handleKeyDown}
          />
          {clearable ? (
            <button
              type="button"
              className="ui icon button"
              aria-label={`Clear ${label}`}
              title={`Clear ${label}`}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                this.clear();
                this.input.focus();
              }}
            >
              <i aria-hidden="true" className="close icon" />
            </button>
          ) : null}
        </div>
        {error ? (
          <div id={`${this.id}-error`} style={styles.error}>
            {error}
          </div>
        ) : null}
        {floating && list ? <div style={styles.floating}>{list}</div> : list}
      </div>
    );
  }
}
