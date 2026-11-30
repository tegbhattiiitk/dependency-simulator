// Minimal RFC-4180-ish CSV parser. Values stay strings; callers convert.

export function parseCSV(text) {
  const rows = [];
  let field = '';
  let row = [];
  let inQuotes = false;
  let i = 0;
  const len = text.length;

  while (i < len) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
        } else {
          inQuotes = false;
          i += 1;
        }
      } else {
        field += c;
        i += 1;
      }
      continue;
    }

    if (c === '"') {
      inQuotes = true;
      i += 1;
    } else if (c === ',') {
      row.push(field);
      field = '';
      i += 1;
    } else if (c === '\r') {
      i += 1;
    } else if (c === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      i += 1;
    } else {
      field += c;
      i += 1;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  const headerRow = rows[0] || [];
  const dataRows = rows
    .slice(1)
    .map((cells) => {
      const values = {};
      headerRow.forEach((h, ci) => {
        values[h] = cells[ci] !== undefined ? cells[ci] : '';
      });
      return values;
    })
    .filter((values) => Object.values(values).some((v) => v !== ''));

  return { headers: headerRow, rows: dataRows };
}
