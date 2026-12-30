// Gera um arquivo .xlsx formatado, sem depender de biblioteca externa.
// Um .xlsx é um ZIP com alguns arquivos XML dentro.
{
  const NAVY = 'FF092150';
  const BAND = 'FFE6F3F8';
  const LINE = 'FFC3CEDB';
  const FORMATS = { text: 0, date: 164, time: 165, datetime: 166 };
  const STATUS_COLORS = {
    Pendente: { fill: 'FFFFEFC2', ink: 'FF5C4300' },
    Confirmado: { fill: 'FFD9F2E3', ink: 'FF0F5130' },
    Cancelado: { fill: 'FFE4E8ED', ink: 'FF45556F' }
  };

  // Estilos fixos: 0 padrão, 1 título, 2 subtítulo, 3 cabeçalho. Depois vêm os das células.
  const styles = [
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>',
    '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center"/></xf>',
    '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>',
    '<xf numFmtId="0" fontId="3" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>'
  ];
  const styleIds = {};
  const addStyle = (key, format, font, fill, center) => {
    styleIds[key] = styles.length;
    styles.push(`<xf numFmtId="${format}" fontId="${font}" fillId="${fill}" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment ${center ? 'horizontal="center"' : 'horizontal="left" indent="1"'} vertical="center" wrapText="1"/></xf>`);
  };
  for (const band of [0, 1]) {
    for (const [type, format] of Object.entries(FORMATS)) {
      for (const center of [false, true]) addStyle(`${type}|${center}|${band}`, format, 0, band ? 3 : 0, center);
    }
  }
  Object.keys(STATUS_COLORS).forEach((status, i) => addStyle(status, 0, 4 + i, 4 + i, true));

  const solid = color => `<fill><patternFill patternType="solid"><fgColor rgb="${color}"/><bgColor indexed="64"/></patternFill></fill>`;
  const font = (size, color, bold) => `<font>${bold ? '<b/>' : ''}<sz val="${size}"/><color rgb="${color}"/><name val="Calibri"/><family val="2"/></font>`;
  const side = name => `<${name} style="thin"><color rgb="${LINE}"/></${name}>`;
  const statusColors = Object.values(STATUS_COLORS);
  const MAIN = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

  const stylesXml = `${HEAD}<styleSheet ${MAIN}>`
    + '<numFmts count="3"><numFmt numFmtId="164" formatCode="[$-416]ddd\\,\\ dd/mm/yyyy"/><numFmt numFmtId="165" formatCode="hh:mm"/><numFmt numFmtId="166" formatCode="dd/mm/yyyy\\ hh:mm"/></numFmts>'
    + `<fonts count="${4 + statusColors.length}">${font(11, 'FF0D1F3C')}${font(16, NAVY, true)}${font(11, 'FF45556F')}${font(11, 'FFFFFFFF', true)}${statusColors.map(c => font(11, c.ink, true)).join('')}</fonts>`
    + `<fills count="${4 + statusColors.length}"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${solid(NAVY)}${solid(BAND)}${statusColors.map(c => solid(c.fill)).join('')}</fills>`
    + `<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>${['left', 'right', 'top', 'bottom'].map(side).join('')}<diagonal/></border></borders>`
    + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
    + `<cellXfs count="${styles.length}">${styles.join('')}</cellXfs>`
    + '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

  // Texto entra sempre como texto: nada digitado no formulário vira fórmula.
  const escapeXml = value => String(value)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const columnName = index => String.fromCharCode(65 + index); // até 26 colunas

  // O Excel conta os dias a partir de 30/12/1899. A entrada é "AAAA-MM-DD" ou "AAAA-MM-DD HH:MM".
  function serial(type, value) {
    const minutes = time => { const [h, m] = time.split(':').map(Number); return (h * 60 + m) / 1440; };
    if (type === 'time') return minutes(value);
    const [day, time] = value.split(' ');
    return Date.parse(`${day}T00:00:00Z`) / 86400000 + 25569 + (time ? minutes(time) : 0);
  }

  function cellXml(ref, column, value, band) {
    const type = column.type || 'text';
    const status = type === 'status';
    const style = status ? styleIds[value] : styleIds[`${type}|${Boolean(column.center)}|${band}`];
    if (value === '' || value == null) return `<c r="${ref}" s="${style}"/>`;
    if (type === 'text' || status) {
      return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
    }
    return `<c r="${ref}" s="${style}"><v>${serial(type, value)}</v></c>`;
  }

  function sheetXml({ title, subtitle, columns, rows, groupBy }) {
    const last = columnName(columns.length - 1);
    const text = (ref, style, value) => `<c r="${ref}" s="${style}" t="inlineStr"><is><t>${escapeXml(value)}</t></is></c>`;
    let band = 1;
    const body = rows.map((row, i) => {
      if (i === 0 || row[groupBy] !== rows[i - 1][groupBy]) band = 1 - band; // alterna a cor a cada dia
      const number = i + 4;
      const lines = Math.max(...columns.map((column, c) =>
        (column.type ? 1 : Math.ceil(String(row[c] ?? '').length / (column.width - 3)) || 1)));
      return `<row r="${number}" ht="${lines * 15 + 7}" customHeight="1">${columns.map((column, c) => cellXml(`${columnName(c)}${number}`, column, row[c], band)).join('')}</row>`;
    }).join('');

    return `${HEAD}<worksheet ${MAIN}><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>`
      + '<sheetViews><sheetView showGridLines="0" workbookViewId="0"><pane ySplit="3" topLeftCell="A4" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A4" sqref="A4"/></sheetView></sheetViews>'
      + '<sheetFormatPr defaultRowHeight="15"/>'
      + `<cols>${columns.map((column, c) => `<col min="${c + 1}" max="${c + 1}" width="${column.width}" customWidth="1"/>`).join('')}</cols>`
      + `<sheetData><row r="1" ht="28" customHeight="1">${text('A1', 1, title)}</row><row r="2" ht="20" customHeight="1">${text('A2', 2, subtitle)}</row>`
      + `<row r="3" ht="32" customHeight="1">${columns.map((column, c) => text(`${columnName(c)}3`, 3, column.title)).join('')}</row>${body}</sheetData>`
      + `<autoFilter ref="A3:${last}${rows.length + 3}"/>`
      + '<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.6" header="0.3" footer="0.3"/>'
      + '<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>'
      + '<headerFooter><oddFooter>&amp;CPágina &amp;P de &amp;N</oddFooter></headerFooter></worksheet>';
  }

  // ZIP sem compressão
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc32 = bytes => {
    let crc = 0xFFFFFFFF;
    for (const byte of bytes) crc = crcTable[(crc ^ byte) & 0xFF] ^ (crc >>> 8);
    return (crc ^ 0xFFFFFFFF) >>> 0;
  };

  function zip(files) {
    const encoder = new TextEncoder();
    const parts = [];
    const directory = [];
    let offset = 0;
    const record = (signature, length, fields) => {
      const view = new DataView(new ArrayBuffer(length));
      view.setUint32(0, signature, true);
      fields.forEach(([position, size, value]) => view[`setUint${size}`](position, value, true));
      return new Uint8Array(view.buffer);
    };
    Object.entries(files).forEach(([path, content]) => {
      const name = encoder.encode(path);
      const data = encoder.encode(content);
      const crc = crc32(data);
      // 33 = 01/01/1980, a data mínima aceita no formato ZIP
      const local = record(0x04034B50, 30, [[4, 16, 20], [12, 16, 33], [14, 32, crc], [18, 32, data.length], [22, 32, data.length], [26, 16, name.length]]);
      const central = record(0x02014B50, 46, [[4, 16, 20], [6, 16, 20], [14, 16, 33], [16, 32, crc], [20, 32, data.length], [24, 32, data.length], [28, 16, name.length], [42, 32, offset]]);
      parts.push(local, name, data);
      directory.push(central, name);
      offset += local.length + name.length + data.length;
    });
    const count = Object.keys(files).length;
    const size = directory.reduce((sum, part) => sum + part.length, 0);
    const end = record(0x06054B50, 22, [[8, 16, count], [10, 16, count], [12, 32, size], [16, 32, offset]]);
    return new Blob([...parts, ...directory, end], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }

  // table: { sheet, title, subtitle, columns: [{ title, width, type, center }], rows, groupBy }
  window.createXlsx = table => {
    const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    const PACKAGE = 'http://schemas.openxmlformats.org/package/2006';
    const TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
    const last = columnName(table.columns.length - 1);
    return zip({
      '[Content_Types].xml': `${HEAD}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${TYPE}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${TYPE}.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${TYPE}.styles+xml"/></Types>`,
      '_rels/.rels': `${HEAD}<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
      'xl/workbook.xml': `${HEAD}<workbook ${MAIN} xmlns:r="${REL}"><sheets><sheet name="${escapeXml(table.sheet)}" sheetId="1" r:id="rId1"/></sheets><definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'${escapeXml(table.sheet)}'!$A$3:$${last}$${table.rows.length + 3}</definedName><definedName name="_xlnm.Print_Titles" localSheetId="0">'${escapeXml(table.sheet)}'!$3:$3</definedName></definedNames></workbook>`,
      'xl/_rels/workbook.xml.rels': `${HEAD}<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
      'xl/styles.xml': stylesXml,
      'xl/worksheets/sheet1.xml': sheetXml(table)
    });
  };
}
