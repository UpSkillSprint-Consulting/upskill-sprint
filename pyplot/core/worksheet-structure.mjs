import {DataError} from './data-error.mjs';

// The mapping is from the new position to the previous position. Insertions
// have no previous position. A move's destination is its final position.
export function worksheetAxisEdit(size, {action, index, to}) {
  const within = (value, max) => Number.isSafeInteger(value) && value >= 0 && value <= max;
  if (!['insert', 'delete', 'move'].includes(action) ||
      !within(index, action === 'insert' ? size : size - 1) ||
      (action === 'move' ? !within(to, size - 1) || to === index : to !== undefined)) {
    throw new DataError('INVALID_WORKSHEET_EDIT', 'Choose a valid worksheet position and, for a move, a different destination.');
  }
  if (action === 'insert') {
    return {size: size + 1, previous: position => position === index ? -1 : position - Number(position > index)};
  }
  if (action === 'delete') {
    return {size: size - 1, previous: position => position + Number(position >= index)};
  }
  return {
    size,
    previous(position) {
      if (position === to) return index;
      if (index < to && position >= index && position < to) return position + 1;
      if (to < index && position > to && position <= index) return position - 1;
      return position;
    },
  };
}
